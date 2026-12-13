import { endSpan } from '@spandock/core'
import { startClientSpan } from '../span'
import { getTransport, getClientConfig } from '../config'

let attached = false

export function patchErrors(): void {
  if (attached || typeof window === 'undefined') return
  attached = true

  window.addEventListener('error', (event) => {
    const config = getClientConfig()
    if (!config?.enabled) return

    const message = event.message || 'window-error'
    const span = startClientSpan({
      operationName: `error: ${message}`,
      kind: 'internal',
      serviceType: 'browser',
      attributes: {
        'exception.type': event.error?.name ?? 'Error',
        'exception.message': message,
        'exception.stacktrace': (event.error?.stack ?? '').slice(0, 2000),
        'page.url': window.location.href,
      },
    })
    endSpan(span, 'error', message)
    getTransport()?.add(span)
  })

  window.addEventListener('unhandledrejection', (event) => {
    const config = getClientConfig()
    if (!config?.enabled) return

    const reason = event.reason
    const message = reason instanceof Error ? reason.message : String(reason)
    const span = startClientSpan({
      operationName: 'unhandledrejection',
      kind: 'internal',
      serviceType: 'browser',
      attributes: {
        'exception.type': reason instanceof Error ? reason.name : typeof reason,
        'exception.message': message,
        'exception.stacktrace': (reason instanceof Error ? reason.stack ?? '' : '').slice(0, 2000),
        'page.url': window.location.href,
      },
    })
    endSpan(span, 'error', message)
    getTransport()?.add(span)
  })
}
