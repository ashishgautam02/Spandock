import { endSpan, formatTraceparent, getContext } from '@spandock/core'
import { startClientSpan } from '../span'
import { getTransport, getClientConfig } from '../config'
import { canPropagateTrace, extractPath, isCollectorUrl } from './http-url'

let patched = false

export function patchXHR(): void {
  if (patched || typeof window === 'undefined' || !window.XMLHttpRequest) return
  patched = true

  const OriginalXHR = window.XMLHttpRequest
  const originalOpen = OriginalXHR.prototype.open
  const originalSend = OriginalXHR.prototype.send
  const originalSetRequestHeader = OriginalXHR.prototype.setRequestHeader
  const requests = new WeakMap<XMLHttpRequest, { method: string; url: string; hasTraceparent: boolean }>()

  OriginalXHR.prototype.open = function spandockOpen(
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    ...rest: unknown[]
  ): void {
    Reflect.apply(originalOpen, this, [method, url, ...rest])
    requests.set(this, { method, url: String(url), hasTraceparent: false })
  }

  OriginalXHR.prototype.setRequestHeader = function (name, value) {
    originalSetRequestHeader.call(this, name, value)
    const request = requests.get(this)
    if (request && name.toLowerCase() === 'traceparent') request.hasTraceparent = true
  }

  OriginalXHR.prototype.send = function spandockSend(
    this: XMLHttpRequest,
    body?: Document | XMLHttpRequestBodyInit | null,
  ): void {
    const config = getClientConfig()
    const request = requests.get(this)
    if (!config?.enabled || !request) {
      return originalSend.call(this, body)
    }

    const { url } = request
    if (isCollectorUrl(url, config.collectorUrl)) {
      return originalSend.call(this, body)
    }

    const method = request.method.toUpperCase()
    const span = startClientSpan({
      operationName: `${method} ${extractPath(url)}`,
      kind: 'client',
      serviceType: 'external',
      parentContext: getContext(),
      attributes: {
        'http.method': method,
        'http.url': url,
        'component': 'xhr',
      },
    })

    if (!request.hasTraceparent && canPropagateTrace(url, config.tracePropagationOrigins)) {
      try {
        originalSetRequestHeader.call(this, 'traceparent', formatTraceparent(span.traceId, span.spanId, span.sampled))
      } catch {}
    }

    const onLoadEnd = () => {
      span.attributes['http.status_code'] = this.status
      endSpan(span, this.status > 0 && this.status < 400 ? 'ok' : 'error')
      getTransport()?.add(span)
    }
    this.addEventListener('loadend', onLoadEnd, { once: true })
    try {
      return originalSend.call(this, body)
    } catch (error) {
      this.removeEventListener('loadend', onLoadEnd)
      if (span.endTime === undefined) {
        endSpan(span, 'error', error instanceof Error ? error.message : String(error))
        getTransport()?.add(span)
      }
      throw error
    }
  }
}
