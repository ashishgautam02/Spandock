import { errorMonitor } from 'node:events'
import http from 'node:http'
import https from 'node:https'
import { syncBuiltinESMExports } from 'node:module'
import {
  startSpan, endSpan, runWithContext,
  createSpanFromTraceparent, formatTraceHeaders, type Span,
} from '@spandock/core'
import { getTransport, getNodeConfig } from '../config'

let patched = false
const requestSpans = new WeakMap<http.IncomingMessage, Span>()

function patchClientRequest(mod: typeof http | typeof https, protocol: string): void {
  const originalRequest = mod.request
  const originalGet = mod.get

  mod.request = function patchedRequest(this: unknown, ...args: unknown[]): http.ClientRequest {
    const req = (originalRequest as Function).apply(this, args) as http.ClientRequest
    if (!getNodeConfig()?.enabled) return req

    const span = startSpan({
      operationName: `${req.method} ${req.path}`,
      kind: 'client',
      serviceType: 'external',
      attributes: {
        'http.method': req.method,
        'http.url': `${protocol}://${req.getHeader('host') ?? 'unknown'}${req.path}`,
        'http.scheme': protocol,
      },
    })

    if (!req.headersSent && !req.hasHeader('traceparent')) {
      const headers = formatTraceHeaders(span)
      req.setHeader('traceparent', headers.traceparent)
      req.setHeader('tracestate', headers.tracestate)
    }

    req.once('response', (res) => {
      if (span.endTime !== undefined) return
      span.attributes['http.status_code'] = res.statusCode ?? 0
      endSpan(span, (res.statusCode ?? 500) < 400 ? 'ok' : 'error')
      getTransport()?.add(span)
    })

    // Observe errors without changing how EventEmitter handles unhandled errors.
    req.once(errorMonitor, (err: Error) => {
      if (span.endTime !== undefined) return
      endSpan(span, 'error', err.message)
      getTransport()?.add(span)
    })

    return req
  } as typeof http.request

  mod.get = function patchedGet(this: unknown, ...args: unknown[]): http.ClientRequest {
    if (!getNodeConfig()?.enabled) return (originalGet as Function).apply(this, args)
    const req = (mod.request as Function).apply(this, args) as http.ClientRequest
    req.end()
    return req
  } as typeof http.get
}

export function instrumentRequest<T>(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  protocol: string,
  handle: () => T,
  route?: string,
): T {
  if (!getNodeConfig()?.enabled) return handle()
  const existing = requestSpans.get(req)
  if (existing) {
    if (route !== undefined) existing.attributes['http.route'] = route
    return handle()
  }

  const requestRoute = route ?? req.url ?? '/'
  const header = req.headers.traceparent
  const tracestate = req.headers.tracestate
  const context = createSpanFromTraceparent(
    typeof header === 'string' ? header : null,
    typeof tracestate === 'string' ? tracestate : null,
  )
  const span = startSpan({
    operationName: `${req.method ?? 'GET'} ${requestRoute}`,
    kind: 'server',
    context,
    attributes: {
      'http.method': req.method ?? 'GET',
      'http.url': req.url ?? '/',
      'http.route': requestRoute,
      'http.scheme': protocol,
    },
  })
  requestSpans.set(req, span)
  if (!res.headersSent && !res.hasHeader('traceparent')) {
    const headers = formatTraceHeaders(span)
    res.setHeader('traceparent', headers.traceparent)
    res.setHeader('tracestate', headers.tracestate)
  }

  function complete(): void {
    res.removeListener('finish', complete)
    res.removeListener('close', complete)
    span.attributes['http.status_code'] = res.statusCode
    const aborted = !res.writableFinished
    endSpan(span, aborted || res.statusCode >= 400 ? 'error' : 'ok', aborted ? 'Response closed before completion' : undefined)
    getTransport()?.add(span)
  }

  res.once('finish', complete)
  res.once('close', complete)
  return runWithContext(context, handle)
}

function patchIncomingRequest(prototype: http.Server | https.Server, protocol: string): void {
  const originalEmit = prototype.emit
  prototype.emit = function patchedEmit(this: http.Server, event: string | symbol, ...args: unknown[]): boolean {
    if (event !== 'request') return Reflect.apply(originalEmit, this, [event, ...args])
    const [req, res] = args as [http.IncomingMessage, http.ServerResponse]
    return instrumentRequest(req, res, protocol, () => Reflect.apply(originalEmit, this, [event, ...args]))
  }
}

export function patchHttp(): void {
  if (patched) return
  patched = true
  patchClientRequest(http, 'http')
  patchClientRequest(https, 'https')
  patchIncomingRequest(http.Server.prototype, 'http')
  patchIncomingRequest(https.Server.prototype, 'https')
  syncBuiltinESMExports()
}
