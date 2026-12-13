import { endSpan, formatTraceparent, getContext } from '@spandock/core'
import { startClientSpan } from '../span'
import { getTransport, getClientConfig } from '../config'
import { canPropagateTrace, extractPath, isCollectorUrl } from './http-url'

let patched = false

export function patchFetch(): void {
  if (patched || typeof window === 'undefined' || typeof window.fetch !== 'function') return
  patched = true

  const originalFetch = window.fetch.bind(window)

  window.fetch = async function spandockFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const config = getClientConfig()
    if (!config?.enabled) return originalFetch(input, init)

    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const method = init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')

    if (isCollectorUrl(url, config.collectorUrl)) {
      return originalFetch(input, init)
    }

    const span = startClientSpan({
      operationName: `${method.toUpperCase()} ${extractPath(url)}`,
      kind: 'client',
      serviceType: 'external',
      parentContext: getContext(),
      attributes: {
        'http.method': method.toUpperCase(),
        'http.url': url,
        'component': 'fetch',
      },
    })

    try {
      const request = typeof input === 'object' && 'headers' in input ? input : undefined
      let options = init
      if ((init?.mode ?? request?.mode) !== 'no-cors' && canPropagateTrace(url, config.tracePropagationOrigins)) {
        const headers = new Headers(init?.headers ?? request?.headers)
        if (!headers.has('traceparent')) {
          headers.set('traceparent', formatTraceparent(span.traceId, span.spanId, span.sampled))
          options = { ...init, headers }
        }
      }
      const response = await originalFetch(input, options)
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
