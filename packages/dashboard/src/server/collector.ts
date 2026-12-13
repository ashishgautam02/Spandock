import { shouldSampleTrace, type Span, type LogEntry } from '@spandock/core'
import type { SpanStore } from './store'
import type { WsBroadcaster } from './ws'

const TOPOLOGY_THROTTLE_MS = 1000

export class Collector {
  private store: SpanStore
  private broadcaster: WsBroadcaster
  private statsTimer: ReturnType<typeof setInterval> | null = null
  private lastTopologyBroadcast = 0

  constructor(store: SpanStore, broadcaster: WsBroadcaster) {
    this.store = store
    this.broadcaster = broadcaster

    this.statsTimer = setInterval(() => {
      this.broadcaster.broadcastStats()
    }, 2000)
  }

  ingest(spans: Span[]): number {
    const { sampleRate } = this.store.getSettings()
    let accepted = 0
    for (const span of spans) {
      if (!shouldSampleTrace(span.traceId, sampleRate) || !this.store.addSpan(span)) continue
      this.broadcaster.broadcastSpan(span)
      accepted++
    }
    if (accepted) this.throttledTopology()
    return accepted
  }

  ingestLogs(logs: LogEntry[]): void {
    for (const log of logs) {
      this.store.addLog(log)
      this.broadcaster.broadcastLog(log)
    }
  }

  private throttledTopology(): void {
    const now = Date.now()
    if (now - this.lastTopologyBroadcast < TOPOLOGY_THROTTLE_MS) return
    this.lastTopologyBroadcast = now
    this.broadcaster.broadcastTopology()
  }

  destroy(): void {
    if (this.statsTimer) {
      clearInterval(this.statsTimer)
      this.statsTimer = null
    }
  }
}
