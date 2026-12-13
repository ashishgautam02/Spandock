import { startSpan, type Span, type SpanKind, type ServiceType, type SpanContext } from '@spandock/core'
import { getSessionAttributes } from './session'

interface StartClientSpanOpts {
  operationName: string
  kind: SpanKind
  serviceType?: ServiceType
  parentContext?: SpanContext | null
  context?: SpanContext
  attributes?: Record<string, string | number | boolean>
}

export function startClientSpan(opts: StartClientSpanOpts): Span {
  return startSpan({
    ...opts,
    attributes: { ...getSessionAttributes(), ...opts.attributes },
  })
}
