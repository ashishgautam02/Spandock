import type { Span, Trace, Topology, TopologyNode, TopologyEdge, DashboardStats, LogEntry, SpanDockSettings } from '@spandock/core'
import type { Persistence } from './persistence'

const DEFAULT_SETTINGS: SpanDockSettings = {
  retentionMinutes: 1440,
  maxTraces: 10_000,
  maxLogs: 50_000,
  sampleRate: 1.0,
}

const STATS_WINDOW_MS = 60_000

interface TraceIndex {
  spansById: Map<string, Span>
  pendingChildren: Map<string, Span[]>
  endTime?: number
}

export class SpanStore {
  private traces = new Map<string, Trace>()
  private traceIndexes = new Map<string, TraceIndex>()
  private topologyNodes = new Map<string, TopologyNode>()
  private topologyEdges = new Map<string, TopologyEdge>()
  private recentSpanTimestamps: number[] = []
  private logs: LogEntry[] = []
  private settings: SpanDockSettings = { ...DEFAULT_SETTINGS }
  private retentionTimer: ReturnType<typeof setInterval> | null = null
  private persistence: Persistence | null = null
  private totalSpans = 0
  private errorCount = 0
  private totalLatency = 0
  private latencyCount = 0

  constructor(persistence?: Persistence) {
    this.persistence = persistence ?? null
    this.retentionTimer = setInterval(() => this.applyRetention(), 30_000)
  }

  async restore(): Promise<void> {
    if (!this.persistence) return
    await this.persistence.ready

    const savedSettings = this.persistence.loadSettings()
    if (savedSettings) this.settings = savedSettings

    const spans = this.persistence.loadSpans()
    for (const span of spans) this.addSpan(span, true)

    const logs = this.persistence.loadLogs()
    for (const log of logs) this.addLog(log, true)
  }

  addSpan(span: Span, fromDb = false): boolean {
    let index = this.traceIndexes.get(span.traceId)
    if (index?.spansById.has(span.spanId)) return false
    if (!fromDb) this.persistence?.saveSpan(span)

    let trace = this.traces.get(span.traceId)
    if (!trace || !index) {
      trace = {
        id: span.traceId,
        spans: [],
        startTime: span.startTime,
        services: [],
        hasError: false,
      }
      this.traces.set(span.traceId, trace)
      index = { spansById: new Map(), pendingChildren: new Map() }
      this.traceIndexes.set(span.traceId, index)
      this.evict()
    }

    trace.spans.push(span)
    index.spansById.set(span.spanId, span)
    this.totalSpans++
    if (span.status === 'error') {
      trace.hasError = true
      this.errorCount++
    }
    if (span.duration != null) {
      this.totalLatency += span.duration
      this.latencyCount++
    }
    trace.startTime = Math.min(trace.startTime, span.startTime)
    if (!trace.services.includes(span.serviceName)) {
      trace.services.push(span.serviceName)
    }

    if (!span.parentSpanId) {
      trace.rootSpan = span
    }

    if (span.duration != null) {
      const end = span.startTime + span.duration
      index.endTime = Math.max(index.endTime ?? end, end)
    }
    if (index.endTime !== undefined) {
      trace.duration = index.endTime - trace.startTime
    }

    this.updateTopology(span, index)
    if (!fromDb) this.recentSpanTimestamps.push(Date.now())
    return true
  }

  private updateTopology(span: Span, index: TraceIndex): void {
    const nodeId = span.serviceName
    const existing = this.topologyNodes.get(nodeId)

    if (existing) {
      existing.requestCount++
      if (span.status === 'error') existing.errorCount++
      if (span.duration != null) {
        existing.avgLatency = existing.avgLatency + (span.duration - existing.avgLatency) / existing.requestCount
      }
      existing.lastSeen = Date.now()
    } else {
      this.topologyNodes.set(nodeId, {
        id: nodeId,
        serviceName: span.serviceName,
        serviceType: span.serviceType,
        requestCount: 1,
        errorCount: span.status === 'error' ? 1 : 0,
        avgLatency: span.duration ?? 0,
        lastSeen: Date.now(),
      })
    }

    const children = index.pendingChildren.get(span.spanId)
    if (children) {
      for (const child of children) this.updateEdge(span, child)
      index.pendingChildren.delete(span.spanId)
    }

    if (span.parentSpanId && span.parentSpanId !== span.spanId) {
      const parent = index.spansById.get(span.parentSpanId)
      if (parent) {
        this.updateEdge(parent, span)
      } else {
        const pending = index.pendingChildren.get(span.parentSpanId)
        if (pending) pending.push(span)
        else index.pendingChildren.set(span.parentSpanId, [span])
      }
    }
  }

  private updateEdge(parent: Span, child: Span): void {
    if (parent.serviceName === child.serviceName) return
    const id = `${parent.serviceName}→${child.serviceName}`
    const edge = this.topologyEdges.get(id)
    if (edge) {
      edge.requestCount++
      if (child.status === 'error') edge.errorCount++
      if (child.duration != null) {
        edge.avgLatency += (child.duration - edge.avgLatency) / edge.requestCount
      }
      edge.lastSeen = Date.now()
    } else {
      this.topologyEdges.set(id, {
        id,
        source: parent.serviceName,
        target: child.serviceName,
        requestCount: 1,
        errorCount: child.status === 'error' ? 1 : 0,
        avgLatency: child.duration ?? 0,
        lastSeen: Date.now(),
      })
    }
  }

  private evict(): void {
    while (this.traces.size > this.settings.maxTraces) {
      const oldest = this.traces.keys().next().value
      if (oldest === undefined) break
      this.removeTrace(oldest)
    }
  }

  private removeTrace(traceId: string): void {
    const trace = this.traces.get(traceId)
    if (trace) {
      for (const span of trace.spans) {
        this.totalSpans--
        if (span.status === 'error') this.errorCount--
        if (span.duration != null) {
          this.totalLatency -= span.duration
          this.latencyCount--
        }
      }
    }
    this.traces.delete(traceId)
    this.traceIndexes.delete(traceId)
  }

  addLog(log: LogEntry, fromDb = false): void {
    if (!fromDb) this.persistence?.saveLog(log)
    this.logs.push(log)
    while (this.logs.length > this.settings.maxLogs) {
      this.logs.shift()
    }
  }

  getLogs(opts?: { service?: string; level?: string; limit?: number; search?: string }): LogEntry[] {
    let result = this.logs
    if (opts?.service) {
      result = result.filter(l => l.serviceName === opts.service)
    }
    if (opts?.level) {
      result = result.filter(l => l.level === opts.level)
    }
    if (opts?.search) {
      const q = opts.search.toLowerCase()
      result = result.filter(l => l.message.toLowerCase().includes(q))
    }
    const limit = opts?.limit ?? 200
    return result.slice(-limit).reverse()
  }

  getSettings(): SpanDockSettings {
    return { ...this.settings }
  }

  updateSettings(patch: Partial<SpanDockSettings>): SpanDockSettings {
    if (patch.retentionMinutes != null) this.settings.retentionMinutes = Math.max(1, patch.retentionMinutes)
    if (patch.maxTraces != null) this.settings.maxTraces = Math.max(100, patch.maxTraces)
    if (patch.maxLogs != null) this.settings.maxLogs = Math.max(100, patch.maxLogs)
    if (patch.sampleRate != null) this.settings.sampleRate = Math.max(0, Math.min(1, patch.sampleRate))
    this.persistence?.saveSettings(this.settings)
    this.evict()
    return this.getSettings()
  }

  private applyRetention(): void {
    const cutoff = Date.now() - this.settings.retentionMinutes * 60_000
    const expired: string[] = []
    for (const [id, trace] of this.traces) {
      if (trace.startTime < cutoff) expired.push(id)
    }
    for (const id of expired) this.removeTrace(id)

    const logCutIdx = this.logs.findIndex(l => l.timestamp >= cutoff)
    if (logCutIdx > 0) this.logs.splice(0, logCutIdx)
    else if (logCutIdx === -1 && this.logs.length > 0 && this.logs[0].timestamp < cutoff) this.logs = []

    this.persistence?.applyRetention(cutoff, this.settings.maxLogs)
  }

  getTraces(limit = 50, offset = 0): Trace[] {
    const ids = Array.from(this.traces.keys()).reverse().slice(offset, offset + limit)
    return ids.map(id => this.traces.get(id)!).filter(Boolean)
  }

  getTrace(traceId: string): Trace | undefined {
    return this.traces.get(traceId)
  }

  getTopology(): Topology {
    return {
      nodes: Array.from(this.topologyNodes.values()),
      edges: Array.from(this.topologyEdges.values()),
    }
  }

  getStats(): DashboardStats {
    const now = Date.now()
    this.recentSpanTimestamps = this.recentSpanTimestamps.filter(t => now - t < STATS_WINDOW_MS)

    return {
      totalTraces: this.traces.size,
      totalSpans: this.totalSpans,
      activeServices: this.topologyNodes.size,
      errorRate: this.totalSpans > 0 ? (this.errorCount / this.totalSpans) * 100 : 0,
      avgLatency: this.latencyCount > 0 ? this.totalLatency / this.latencyCount : 0,
      spansPerSecond: this.recentSpanTimestamps.length / (STATS_WINDOW_MS / 1000),
    }
  }

  clear(): void {
    this.traces.clear()
    this.traceIndexes.clear()
    this.topologyNodes.clear()
    this.topologyEdges.clear()
    this.recentSpanTimestamps = []
    this.logs = []
    this.totalSpans = 0
    this.errorCount = 0
    this.totalLatency = 0
    this.latencyCount = 0
    this.persistence?.clear()
  }

  async destroy(): Promise<void> {
    if (this.retentionTimer) {
      clearInterval(this.retentionTimer)
      this.retentionTimer = null
    }
    await this.persistence?.destroy()
  }

  getServiceNames(): string[] {
    return Array.from(this.topologyNodes.keys())
  }
}
