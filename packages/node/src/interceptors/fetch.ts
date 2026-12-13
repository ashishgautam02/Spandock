import { startSpan, endSpan, formatTraceHeaders, getContext, createSpanFromTraceparent } from '@spandock/core'
import { getTransport, getNodeConfig } from '../config'

let patched = false

function isCollectorUrl(url: string, collectorUrl: string): boolean {
  try {
    const base = new URL(collectorUrl)
    const request = new URL(url, base)
    return request.origin === base.origin
  } catch {
    return false
  }
}

function extractPath(url: string): string {
  try {
    return new URL(url).pathname
  } catch {
    return url
  }
}

function requestMethod(input: RequestInfo | URL, init?: RequestInit): string {
  const explicit = init?.method ?? (typeof input === 'object' && 'method' in input ? (input as Request).method : undefined)
  return (explicit ?? 'GET').toUpperCase()
}

export function patchFetch(): void {
  if (patched) return
  patched = true
  if (typeof globalThis.fetch !== 'function') return

  const originalFetch = globalThis.fetch.bind(globalThis)

  globalThis.fetch = async function spandockFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const config = getNodeConfig()
    if (!config?.enabled) return originalFetch(input, init)

    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const method = requestMethod(input, init)

    if (isCollectorUrl(url, config.collectorUrl)) {
      return originalFetch(input, init)
    }

    const headers = new Headers(init?.headers)
    const existingTraceparent = headers.get('traceparent')
    const parentContext = existingTraceparent
      ? createSpanFromTraceparent(existingTraceparent, headers.get('tracestate'))
      : getContext()

    const span = startSpan({
      operationName: `${method} ${extractPath(url)}`,
      kind: 'client',
      serviceType: 'external',
      parentContext,
      attributes: {
        'http.method': method,
        'http.url': url,
        'component': 'fetch',
      },
    })

    const traceHeaders = formatTraceHeaders(span)
    if (!headers.has('traceparent')) {
      headers.set('traceparent', traceHeaders.traceparent)
      headers.set('tracestate', traceHeaders.tracestate)
    }

    try {
      const response = await originalFetch(input, { ...init, headers })
      span.attributes['http.status_code'] = response.status
      endSpan(span, response.ok ? 'ok' : 'error')
      getTransport()?.add(span)
      return response
    } catch (err) {
      endSpan(span, 'error', err instanceof Error ? err.message : 'fetch failed')
      getTransport()?.add(span)
      throw err
    }
  }
}
