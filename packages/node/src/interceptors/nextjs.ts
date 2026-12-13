import {
  startSpan, endSpan, runWithContext,
  createSpanFromTraceparent, formatTraceparent,
} from '@spandock/core'
import { getTransport, getNodeConfig } from '../config'

export function withSpanDockMiddleware(middleware: Function) {
  return async function spandockMiddleware(request: { headers: { get?: Function }; method?: string; url?: string; nextUrl?: { pathname?: string } }, ...rest: unknown[]) {
    const config = getNodeConfig()
    if (!config?.enabled) return middleware(request, ...rest)

    const traceparent = request.headers.get?.('traceparent') ?? null
    const ctx = createSpanFromTraceparent(traceparent)

    const pathname = request.nextUrl?.pathname ?? new URL(request.url ?? '/', 'http://localhost').pathname

    const span = startSpan({
      operationName: `middleware:${pathname}`,
      kind: 'server',
      serviceType: 'server',
      context: ctx,
      attributes: {
        'http.method': request.method ?? 'GET',
        'http.route': pathname,
        'next.runtime': 'edge',
        'component': 'next-middleware',
      },
    })

    try {
      const response = await runWithContext(span, () => middleware(request, ...rest))

      if (response?.status) {
        span.attributes['http.status_code'] = response.status
      }
      if (response?.headers?.set) {
        response.headers.set('traceparent', formatTraceparent(span.traceId, span.spanId, span.sampled))
      }

      endSpan(span, (response?.status ?? 200) < 400 ? 'ok' : 'error')
      getTransport()?.add(span)
      return response
    } catch (err) {
      endSpan(span, 'error', err instanceof Error ? err.message : String(err))
      getTransport()?.add(span)
      throw err
    }
  }
}

export function withSpanDockAction<T extends (...args: unknown[]) => Promise<unknown>>(
  name: string,
  action: T,
): T {
  return (async (...args: unknown[]) => {
    const config = getNodeConfig()
    if (!config?.enabled) return action(...args)

    const span = startSpan({
      operationName: `action:${name}`,
      kind: 'server',
      serviceType: 'server',
      attributes: {
        'next.action': name,
        'component': 'next-server-action',
      },
    })

    try {
      const result = await runWithContext(span, () => action(...args))
      endSpan(span, 'ok')
      getTransport()?.add(span)
      return result
    } catch (err) {
      endSpan(span, 'error', err instanceof Error ? err.message : String(err))
      getTransport()?.add(span)
      throw err
    }
  }) as T
}

export function withSpanDockRoute(handler: Function) {
  return async function spandockRoute(request: { headers: { get?: Function }; method?: string; url?: string }, context?: unknown) {
    const config = getNodeConfig()
    if (!config?.enabled) return handler(request, context)

    const traceparent = request.headers.get?.('traceparent') ?? null
    const ctx = createSpanFromTraceparent(traceparent)

    const url = request.url ? new URL(request.url).pathname : '/api/unknown'

    const span = startSpan({
      operationName: `${request.method ?? 'GET'} ${url}`,
      kind: 'server',
      serviceType: 'server',
      context: ctx,
      attributes: {
        'http.method': request.method ?? 'GET',
        'http.route': url,
        'component': 'next-route-handler',
      },
    })

    try {
      const response = await runWithContext(span, () => handler(request, context))

      if (response?.status) {
        span.attributes['http.status_code'] = response.status
      }

      endSpan(span, (response?.status ?? 200) < 400 ? 'ok' : 'error')
      getTransport()?.add(span)
      return response
    } catch (err) {
      endSpan(span, 'error', err instanceof Error ? err.message : String(err))
      getTransport()?.add(span)
      throw err
    }
  }
}

/** @deprecated Use withSpanDockMiddleware. */
export const withFluxoryMiddleware = withSpanDockMiddleware
/** @deprecated Use withSpanDockAction. */
export const withFluxoryAction = withSpanDockAction
/** @deprecated Use withSpanDockRoute. */
export const withFluxoryRoute = withSpanDockRoute
