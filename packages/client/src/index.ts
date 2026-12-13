import { type DeepPartial, type SpanDockConfig, createTracker, setContext, endSpan, type Span } from '@spandock/core'
import { initClient, getTransport } from './config'
import { patchFetch } from './interceptors/fetch'
import { patchXHR } from './interceptors/xhr'
import { patchClicks } from './interceptors/clicks'
import { patchNavigation } from './interceptors/navigation'
import { patchAxios } from './interceptors/axios'
import { patchErrors } from './interceptors/errors'
import { startClientSpan } from './span'
import { getSessionId, getSessionSpanId } from './session'

export { initClient } from './config'

export const spandock = createTracker(() => getTransport())
/** @deprecated Use spandock. */
export const fluxory = spandock
export type { SpanDockTracker, FluxoryTracker, TrackerSpan, TraceOptions } from '@spandock/core'

let initialized = false
let rootSpan: Span | null = null

function endRoot(): void {
  if (!rootSpan || rootSpan.endTime !== undefined) return
  endSpan(rootSpan, 'ok')
  getTransport()?.add(rootSpan)
  getTransport()?.flush()
  rootSpan = null
}

function installRootLifecycle(): void {
  const root = startClientSpan({
    operationName: 'page_load',
    kind: 'internal',
    serviceType: 'browser',
    context: { traceId: getSessionId(), spanId: getSessionSpanId() },
    attributes: {
      'page.url': window.location.pathname,
      'page.title': document.title.slice(0, 120),
    },
  })
  rootSpan = root
  setContext({ traceId: root.traceId, spanId: root.spanId, traceState: root.traceState })

  window.addEventListener('beforeunload', endRoot)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') endRoot()
  })
}

export function init(opts?: DeepPartial<SpanDockConfig>): void {
  if (typeof window === 'undefined' || (initialized && opts === undefined)) return
  initClient(opts)
  if (initialized) return
  initialized = true
  installRootLifecycle()
  patchFetch()
  patchXHR()
  patchClicks()
  patchNavigation()
  patchAxios()
  patchErrors()
}

if (typeof window !== 'undefined') {
  init()
}
