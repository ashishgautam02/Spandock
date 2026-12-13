import { type SpanDockConfig, type DeepPartial, DEFAULT_CONFIG, SpanTransport, setConfig } from '@spandock/core'

let transport: SpanTransport | null = null
let clientConfig: SpanDockConfig | null = null

function env(read: () => string | undefined): string | undefined {
  try {
    return read()
  } catch {
    return undefined
  }
}

export function initClient(opts?: DeepPartial<SpanDockConfig>): SpanDockConfig {
  const sampleRate = Number.parseFloat(env(() => process.env.NEXT_PUBLIC_SPANDOCK_SAMPLE_RATE ?? process.env.NEXT_PUBLIC_FLUXORY_SAMPLE_RATE ?? process.env.SPANDOCK_SAMPLE_RATE ?? process.env.FLUXORY_SAMPLE_RATE) ?? '')
  const config: SpanDockConfig = {
    ...DEFAULT_CONFIG,
    serviceName: opts?.serviceName ?? (env(() => process.env.NEXT_PUBLIC_SPANDOCK_SERVICE_NAME ?? process.env.NEXT_PUBLIC_FLUXORY_SERVICE_NAME ?? process.env.SPANDOCK_SERVICE_NAME ?? process.env.FLUXORY_SERVICE_NAME) || detectAppName()),
    serviceType: 'browser',
    collectorUrl: opts?.collectorUrl ?? (env(() => process.env.NEXT_PUBLIC_SPANDOCK_COLLECTOR_URL ?? process.env.NEXT_PUBLIC_FLUXORY_COLLECTOR_URL ?? process.env.SPANDOCK_COLLECTOR_URL ?? process.env.FLUXORY_COLLECTOR_URL) || DEFAULT_CONFIG.collectorUrl),
    apiKey: opts?.apiKey ?? env(() => process.env.NEXT_PUBLIC_SPANDOCK_API_KEY ?? process.env.NEXT_PUBLIC_FLUXORY_API_KEY ?? process.env.SPANDOCK_API_KEY ?? process.env.FLUXORY_API_KEY) ?? '',
    batchSize: opts?.batchSize ?? 20,
    flushInterval: opts?.flushInterval ?? 3000,
    enabled: opts?.enabled ?? (env(() => process.env.NEXT_PUBLIC_SPANDOCK_ENABLED ?? process.env.NEXT_PUBLIC_FLUXORY_ENABLED ?? process.env.SPANDOCK_ENABLED ?? process.env.FLUXORY_ENABLED) !== 'false'),
    debug: opts?.debug ?? (env(() => process.env.NEXT_PUBLIC_SPANDOCK_DEBUG ?? process.env.NEXT_PUBLIC_FLUXORY_DEBUG ?? process.env.SPANDOCK_DEBUG ?? process.env.FLUXORY_DEBUG) === 'true'),
    sampleRate: opts?.sampleRate ?? (sampleRate >= 0 && sampleRate <= 1 ? sampleRate : DEFAULT_CONFIG.sampleRate),
    environment: opts?.environment ?? env(() => process.env.NEXT_PUBLIC_SPANDOCK_ENVIRONMENT ?? process.env.NEXT_PUBLIC_FLUXORY_ENVIRONMENT ?? process.env.SPANDOCK_ENVIRONMENT ?? process.env.FLUXORY_ENVIRONMENT) ?? '',
    deployment: opts?.deployment ?? env(() => process.env.NEXT_PUBLIC_SPANDOCK_DEPLOYMENT ?? process.env.NEXT_PUBLIC_FLUXORY_DEPLOYMENT ?? process.env.SPANDOCK_DEPLOYMENT ?? process.env.FLUXORY_DEPLOYMENT) ?? '',
    project: opts?.project ?? env(() => process.env.NEXT_PUBLIC_SPANDOCK_PROJECT ?? process.env.NEXT_PUBLIC_FLUXORY_PROJECT ?? process.env.SPANDOCK_PROJECT ?? process.env.FLUXORY_PROJECT) ?? '',
    version: opts?.version ?? env(() => process.env.NEXT_PUBLIC_SPANDOCK_VERSION ?? process.env.NEXT_PUBLIC_FLUXORY_VERSION ?? process.env.SPANDOCK_VERSION ?? process.env.FLUXORY_VERSION) ?? '',
    redactHeaders: (opts?.redactHeaders as string[] | undefined) ?? DEFAULT_CONFIG.redactHeaders,
    tracePropagationOrigins: opts?.tracePropagationOrigins?.filter((origin): origin is string => typeof origin === 'string'),
  }

  if (typeof window === 'undefined') return config
  if (!clientConfig) {
    window.addEventListener('beforeunload', () => transport?.flush())
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') transport?.flush()
    })
  }

  transport?.destroy()
  clientConfig = config
  setConfig(config)
  transport = new SpanTransport(config)
  if (config.debug) {
    console.log(`[spandock] client initialized: ${config.serviceName} → ${config.collectorUrl}`)
  }

  return config
}

export function getTransport(): SpanTransport | null {
  return transport
}

export function getClientConfig(): SpanDockConfig | null {
  return clientConfig
}

function detectAppName(): string {
  if (typeof document !== 'undefined' && document.title) {
    return document.title.slice(0, 40).toLowerCase().replace(/\s+/g, '-') || 'web-app'
  }
  return 'web-app'
}
