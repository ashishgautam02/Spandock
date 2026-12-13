import { AsyncLocalStorage } from 'node:async_hooks'
import { readFileSync } from 'node:fs'
import { type SpanDockConfig, type DeepPartial, type SpanContext, DEFAULT_CONFIG, SpanTransport, LogTransport, setConfig, setContextStorage } from '@spandock/core'

let transport: SpanTransport | null = null
let logTransport: LogTransport | null = null
let nodeConfig: SpanDockConfig | null = null
const contextStorage = new AsyncLocalStorage<SpanContext | null>()

function readEnv(name: string): string | undefined {
  const legacyName = name.replace(/^SPANDOCK_/, 'FLUXORY_')
  return process.env[name] ?? process.env[legacyName]
}

export function initNode(opts?: DeepPartial<SpanDockConfig>): SpanDockConfig {
  const port = readEnv('SPANDOCK_PORT')
  const config: SpanDockConfig = {
    ...DEFAULT_CONFIG,
    serviceName: opts?.serviceName ?? readEnv('SPANDOCK_SERVICE_NAME') ?? detectServiceName(),
    serviceType: opts?.serviceType ?? 'server',
    collectorUrl: opts?.collectorUrl ?? readEnv('SPANDOCK_COLLECTOR_URL') ??
      (port ? `http://127.0.0.1:${port}` : DEFAULT_CONFIG.collectorUrl),
    apiKey: opts?.apiKey ?? readEnv('SPANDOCK_API_KEY') ?? '',
    dashboard: opts?.dashboard ?? readEnv('SPANDOCK_DASHBOARD') === 'true',
    batchSize: opts?.batchSize ?? DEFAULT_CONFIG.batchSize,
    flushInterval: opts?.flushInterval ?? DEFAULT_CONFIG.flushInterval,
    enabled: opts?.enabled ?? readEnv('SPANDOCK_ENABLED') !== 'false',
    debug: opts?.debug ?? readEnv('SPANDOCK_DEBUG') === 'true',
    sampleRate: opts?.sampleRate ?? DEFAULT_CONFIG.sampleRate,
    environment: opts?.environment ?? readEnv('SPANDOCK_ENVIRONMENT') ?? readEnv('SPANDOCK_ENV') ?? '',
    deployment: opts?.deployment ?? readEnv('SPANDOCK_DEPLOYMENT') ?? '',
    project: opts?.project ?? readEnv('SPANDOCK_PROJECT') ?? '',
    version: opts?.version ?? readEnv('SPANDOCK_VERSION') ?? '',
    redactHeaders: (opts?.redactHeaders as string[] | undefined) ?? DEFAULT_CONFIG.redactHeaders,
  }

  if (!nodeConfig) {
    setContextStorage(contextStorage)
    process.on('beforeExit', () => { void flushAsync() })
    process.once('SIGTERM', () => shutdown(143))
    process.once('SIGINT', () => shutdown(130))
  }
  void flushAsync()
  nodeConfig = config
  setConfig(config)
  transport = new SpanTransport(config)
  logTransport = new LogTransport(config)

  if (config.debug) {
    console.log(`[spandock] initialized: ${config.serviceName} → ${config.collectorUrl}`)
  }

  return config
}

export function flush(): void {
  void flushAsync()
}

export async function flushAsync(): Promise<void> {
  await Promise.all([transport?.flush(), logTransport?.flush()])
}

let shuttingDown = false

function shutdown(code: number): void {
  if (shuttingDown) return
  shuttingDown = true
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, 1500))
  void Promise.race([flushAsync(), timeout]).finally(() => {
    process.exit(code)
  })
}

export function getTransport(): SpanTransport | null {
  return transport
}

export function getLogTransport(): LogTransport | null {
  return logTransport
}

export function getNodeConfig(): SpanDockConfig | null {
  return nodeConfig
}

function detectServiceName(): string {
  try {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
    return pkg.name ?? 'node-service'
  } catch {
    return 'node-service'
  }
}
