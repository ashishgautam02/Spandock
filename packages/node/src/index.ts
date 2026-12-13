import { type DeepPartial, type SpanDockConfig, createTracker } from '@spandock/core'
import { initNode, getTransport, getLogTransport, getNodeConfig } from './config'
import { maybeStartDashboard } from './dashboard'
import { patchHttp } from './interceptors/http'
import { patchFetch } from './interceptors/fetch'
import { patchMongoDB } from './interceptors/mongodb'
import { patchRedis } from './interceptors/redis'
import { patchPg } from './interceptors/pg'
import { patchMySQL } from './interceptors/mysql'
import { patchPrisma } from './interceptors/prisma'
import { patchSequelize } from './interceptors/sequelize'
import { patchTypeORM } from './interceptors/typeorm'
import { patchGrpc } from './interceptors/grpc'
import { patchGraphQL } from './interceptors/graphql'
import { patchRabbitMQ } from './interceptors/rabbitmq'
import { patchKafka } from './interceptors/kafka'
import { patchStdout } from './interceptors/stdout'

export { expressMiddleware } from './interceptors/express'
export { withSpanDockMiddleware, withSpanDockAction, withSpanDockRoute, withFluxoryMiddleware, withFluxoryAction, withFluxoryRoute } from './interceptors/nextjs'
export { initNode, flush } from './config'

export const spandock = createTracker(
  () => getTransport(),
  () => getLogTransport(),
  () => {
    const cfg = getNodeConfig()
    return { serviceName: cfg?.serviceName ?? 'node-service', serviceType: cfg?.serviceType ?? 'server' }
  },
)
/** @deprecated Use spandock. */
export const fluxory = spandock
export type { SpanDockTracker, FluxoryTracker, TrackerSpan, TraceOptions } from '@spandock/core'

let initialized = false

export function init(opts?: DeepPartial<SpanDockConfig>): void {
  if (initialized && opts === undefined) return
  const config = initNode(opts)
  if (!initialized) patchInterceptors()
  queueMicrotask(() => {
    if (getNodeConfig() === config) maybeStartDashboard(config).catch(() => {})
  })
}

function patchInterceptors(): void {
  initialized = true

  patchHttp()
  patchFetch()
  patchMongoDB()
  patchRedis()
  patchPg()
  patchMySQL()
  patchPrisma()
  patchSequelize()
  patchTypeORM()
  patchGrpc()
  patchGraphQL()
  patchRabbitMQ()
  patchKafka()
  patchStdout()
}

init()
