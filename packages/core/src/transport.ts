import type { Span, SpanDockConfig, LogEntry } from './types'
import { shouldSampleTrace } from './id'

type SendFn = (url: string, body: string) => Promise<void>

let customSend: SendFn | null = null

export function setSendFunction(fn: SendFn): void {
  customSend = fn
}

let activeApiKey = ''

export function setApiKey(key: string): void {
  activeApiKey = key
}

async function defaultSend(url: string, body: string, apiKey: string): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (apiKey) headers['X-API-Key'] = apiKey

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body,
    keepalive: typeof window !== 'undefined',
  })
  await response.body?.cancel()
  if (!response.ok) throw new Error(`Collector returned HTTP ${response.status}`)
}

export class SpanTransport {
  private buffer: Span[] = []
  private timer: ReturnType<typeof setTimeout> | null = null
  private config: SpanDockConfig

  constructor(config: SpanDockConfig) {
    this.config = config
  }

  add(span: Span): void {
    if (!this.config.enabled) return
    if (!(span.sampled ?? shouldSampleTrace(span.traceId, this.config.sampleRate))) return

    this.buffer.push(span)

    if (this.buffer.length >= this.config.batchSize) {
      this.flush()
    } else if (!this.timer) {
      this.timer = setTimeout(() => this.flush(), this.config.flushInterval)
    }
  }

  flush(): Promise<void> {
    if (!this.buffer.length) return Promise.resolve()

    const batch = this.buffer.splice(0)
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }

    return sendBatch(this.config, 'spans', batch)
  }

  destroy(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    void this.flush()
  }
}

export class LogTransport {
  private buffer: LogEntry[] = []
  private timer: ReturnType<typeof setTimeout> | null = null
  private config: SpanDockConfig

  constructor(config: SpanDockConfig) {
    this.config = config
  }

  add(log: LogEntry): void {
    if (!this.config.enabled) return
    this.buffer.push(log)

    if (this.buffer.length >= this.config.batchSize) {
      this.flush()
    } else if (!this.timer) {
      this.timer = setTimeout(() => this.flush(), this.config.flushInterval)
    }
  }

  flush(): Promise<void> {
    if (!this.buffer.length) return Promise.resolve()
    const batch = this.buffer.splice(0)
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    return sendBatch(this.config, 'logs', batch)
  }

  destroy(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    void this.flush()
  }
}

function sendBatch(config: SpanDockConfig, kind: 'spans' | 'logs', batch: Span[] | LogEntry[]): Promise<void> {
  function report(error: unknown): void {
    if (!config.debug) return
    const message = error instanceof Error ? error.message.split('\n')[0] : 'Unknown transport error'
    console.warn(`[spandock] could not send ${kind}: ${message}`)
  }
  try {
    const url = `${config.collectorUrl.replace(/\/+$/, '')}/api/${kind}`
    const body = JSON.stringify(batch)
    return sendWithRetry(url, body, config).catch(report)
  } catch (error) {
    report(error)
    return Promise.resolve()
  }
}

async function sendWithRetry(url: string, body: string, config: SpanDockConfig): Promise<void> {
  const maxAttempts = 3
  let delay = 500
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const send = customSend ? customSend(url, body) : defaultSend(url, body, config.apiKey || activeApiKey)
      await send
      return
    } catch (error) {
      if (attempt === maxAttempts) throw error
      if (config.debug) console.warn(`[spandock] send failed (attempt ${attempt}/${maxAttempts}), retrying in ${delay}ms`)
      await new Promise((resolve) => setTimeout(resolve, delay))
      delay = Math.min(delay * 2, 10000)
    }
  }
}
