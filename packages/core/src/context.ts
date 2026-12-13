import { generateTraceId, generateSpanId, formatTraceparent, parseTraceparent, parseTracestate, formatTracestate, shouldSampleTrace } from './id'
import type { Span, SpanKind, SpanStatus, ServiceType, SpanDockConfig, SpanEvent } from './types'

let activeConfig: SpanDockConfig | null = null

export function setConfig(config: SpanDockConfig): void {
  activeConfig = config
}

export function getConfig(): SpanDockConfig | null {
  return activeConfig
}

export interface SpanContext {
  traceId: string
  spanId: string
  parentSpanId?: string
  sampled?: boolean
  traceState?: string
}

let currentContext: SpanContext | null = null
let contextStorage: ContextStorage | undefined

interface ContextStorage {
  getStore(): SpanContext | null | undefined
  enterWith(context: SpanContext | null): void
  run<T>(context: SpanContext | null, callback: () => T): T
}

export function setContextStorage(storage: ContextStorage): void {
  contextStorage = storage
}

export function getContext(): SpanContext | null {
  return contextStorage ? contextStorage.getStore() ?? null : currentContext
}

export function setContext(ctx: SpanContext | null): void {
  if (contextStorage) contextStorage.enterWith(ctx)
  else currentContext = ctx
}

export function runWithContext<T>(context: SpanContext | null, callback: () => T): T {
  if (contextStorage) return contextStorage.run(context, callback)

  const previous = currentContext
  currentContext = context
  try {
    return callback()
  } finally {
    currentContext = previous
  }
}

export function createSpanFromTraceparent(header: string | null | undefined, tracestate?: string | null | undefined): SpanContext {
  const traceState = parseTracestate(tracestate)
  if (header) {
    const parsed = parseTraceparent(header)
    if (parsed) {
      return {
        traceId: parsed.traceId,
        spanId: generateSpanId(),
        parentSpanId: parsed.spanId,
        sampled: parsed.sampled,
        traceState,
      }
    }
  }
  return {
    traceId: generateTraceId(),
    spanId: generateSpanId(),
    traceState,
  }
}

export function startSpan(opts: {
  operationName: string
  kind: SpanKind
  serviceName?: string
  serviceType?: ServiceType
  parentContext?: SpanContext | null
  context?: SpanContext
  attributes?: Record<string, string | number | boolean>
}): Span {
  const config = activeConfig
  const parent = opts.parentContext === undefined ? getContext() : opts.parentContext
  const traceId = opts.context?.traceId ?? parent?.traceId ?? generateTraceId()
  const inherited = opts.context ? opts.context.sampled : parent?.sampled
  const traceState = opts.context?.traceState ?? parent?.traceState

  const attributes: Record<string, string | number | boolean> = { ...(opts.attributes ?? {}) }
  if (config?.environment) attributes['deployment.environment'] = config.environment
  if (config?.deployment) attributes['deployment.name'] = config.deployment
  if (config?.project) attributes['service.project'] = config.project
  if (config?.version) attributes['service.version'] = config.version

  return {
    traceId,
    spanId: opts.context?.spanId ?? generateSpanId(),
    parentSpanId: opts.context ? opts.context.parentSpanId : parent?.spanId,
    sampled: inherited ?? (config ? shouldSampleTrace(traceId, config.sampleRate) : undefined),
    traceState,
    operationName: opts.operationName,
    serviceName: opts.serviceName ?? config?.serviceName ?? 'unknown',
    serviceType: opts.serviceType ?? config?.serviceType ?? 'server',
    kind: opts.kind,
    startTime: Date.now(),
    status: 'unset',
    attributes,
    events: [],
  }

}

export function endSpan(span: Span, status: SpanStatus = 'ok', message?: string): Span {
  span.endTime = Date.now()
  span.duration = span.endTime - span.startTime
  span.status = status
  if (message) span.statusMessage = message
  return span
}

export function addSpanEvent(span: Span, name: string, attributes?: Record<string, string | number | boolean>): void {
  const event: SpanEvent = { name, timestamp: Date.now() }
  if (attributes) event.attributes = attributes
  span.events.push(event)
}

export function getTraceparentHeader(): string | null {
  const ctx = getContext()
  if (!ctx) return null
  return formatTraceparent(ctx.traceId, ctx.spanId, ctx.sampled)
}

export function formatTraceHeaders(span: Span): { traceparent: string; tracestate: string } {
  return {
    traceparent: formatTraceparent(span.traceId, span.spanId, span.sampled),
    tracestate: formatTracestate(span.traceState, `spandock=${span.spanId}`),
  }
}
