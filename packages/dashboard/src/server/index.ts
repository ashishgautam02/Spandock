import http from 'http'
import fs from 'fs'
import path from 'path'
import { URL } from 'url'
import type { Span, LogEntry } from '@spandock/core'
import { readEnv } from './env'
import { SpanStore } from './store'
import { WsBroadcaster } from './ws'
import { Collector } from './collector'
import { RateLimiter } from './rate-limiter'
import { Persistence } from './persistence'
import {
  readBody, timingSafeEqual, LoginLimiter, SessionStore,
  setSecurityHeaders, getClientIp, validateSpans, validateLogs, auditLog,
} from './security'

const PORT = parseInt(readEnv('SPANDOCK_PORT') ?? '4000', 10)
const HOST = readEnv('SPANDOCK_HOST') || '127.0.0.1'
const UI_DIR = path.resolve(__dirname, '../ui')
const TRUST_PROXY = readEnv('SPANDOCK_TRUST_PROXY') === 'true'
const CORS_ORIGIN = readEnv('SPANDOCK_CORS_ORIGIN') ?? ''

const AUTH_USER = readEnv('SPANDOCK_DASH_USER') ?? ''
const AUTH_PASS = readEnv('SPANDOCK_DASH_PASS') ?? ''
const AUTH_ENABLED = AUTH_USER.length > 0 && AUTH_PASS.length > 0
const API_KEY = readEnv('SPANDOCK_API_KEY') ?? ''
const BROWSER_KEY = readEnv('SPANDOCK_BROWSER_KEY') ?? ''
const API_KEY_ENABLED = Boolean(API_KEY || BROWSER_KEY)

const sessionStore = new SessionStore()
const loginLimiter = new LoginLimiter()

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
}

function getBearerToken(req: http.IncomingMessage): string | null {
  const auth = req.headers['authorization']
  if (auth?.startsWith('Bearer ')) return auth.slice(7)
  return null
}

function isAuthed(req: http.IncomingMessage): boolean {
  if (!AUTH_ENABLED) return true
  const token = getBearerToken(req)
  return token != null && sessionStore.has(token)
}

const DB_PATH = readEnv('SPANDOCK_DB_PATH') ?? ''
const INGESTION_ROUTES = new Set(['/api/spans', '/api/logs'])
const rateLimiter = new RateLimiter()
const apiLimiter = new RateLimiter(600)

const persistence = DB_PATH ? new Persistence(DB_PATH) : undefined
const store = new SpanStore(persistence)

function setCorsHeaders(req: http.IncomingMessage, res: http.ServerResponse): void {
  if (CORS_ORIGIN && req.headers.origin === CORS_ORIGIN) {
    res.setHeader('Access-Control-Allow-Origin', CORS_ORIGIN)
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key')
  res.setHeader('Vary', 'Origin')
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`)
  const clientIp = getClientIp(req, TRUST_PROXY)

  const isIngestion = INGESTION_ROUTES.has(url.pathname)

  setSecurityHeaders(res)
  setCorsHeaders(req, res)

  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }
  const isStaticAsset = !url.pathname.startsWith('/api/')
  const isAuthRoute = url.pathname === '/api/auth/login' || url.pathname === '/api/auth/status' || url.pathname === '/api/auth/logout'

  // Rate limit all API reads (not ingestion, not static, not auth)
  if (!(isIngestion && req.method === 'POST') && !isStaticAsset && !isAuthRoute) {
    if (!apiLimiter.allow(clientIp)) {
      res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '60' })
      res.end(JSON.stringify({ error: 'Rate limit exceeded' }))
      return
    }
  }

  // --- Auth endpoints ---

  if (req.method === 'POST' && url.pathname === '/api/auth/login') {
    if (!loginLimiter.allow(clientIp)) {
      auditLog('login_blocked', { ip: clientIp, reason: 'rate_limit' })
      res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '900' })
      res.end(JSON.stringify({ error: 'Too many login attempts. Try again later.' }))
      return
    }

    try {
      const body = await readBody(req, 4096)
      const { username, password } = JSON.parse(body)
      if (typeof username !== 'string' || typeof password !== 'string') {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: 'Invalid request' }))
        return
      }
      if (timingSafeEqual(username, AUTH_USER) && timingSafeEqual(password, AUTH_PASS)) {
        const token = sessionStore.create()
        auditLog('login_success', { ip: clientIp })
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ token }))
      } else {
        auditLog('login_failed', { ip: clientIp })
        res.writeHead(401, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: 'Invalid credentials' }))
      }
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Invalid request' }))
    }
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/auth/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ authRequired: AUTH_ENABLED, authenticated: isAuthed(req) }))
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
    const token = getBearerToken(req)
    if (token) sessionStore.delete(token)
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ ok: true }))
    return
  }

  // --- Ingestion endpoints ---

  if (isIngestion && req.method === 'POST') {
    if (API_KEY_ENABLED) {
      const provided = req.headers['x-api-key']
      const valid = typeof provided === 'string' && (
        (Boolean(API_KEY) && timingSafeEqual(provided, API_KEY)) ||
        (url.pathname === '/api/spans' && Boolean(BROWSER_KEY) && timingSafeEqual(provided, BROWSER_KEY))
      )
      if (!valid) {
        auditLog('apikey_rejected', { ip: clientIp, path: url.pathname })
        res.writeHead(403, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: 'Invalid API key' }))
        return
      }
    }
    if (!rateLimiter.allow(clientIp)) {
      res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '60' })
      res.end(JSON.stringify({ error: 'Rate limit exceeded' }))
      return
    }
  }

  // --- Auth gate for dashboard API ---

  if (!(isIngestion && req.method === 'POST') && !isStaticAsset && !isAuthed(req)) {
    res.writeHead(401, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'Unauthorized' }))
    return
  }

  // --- API routes ---

  if (req.method === 'POST' && url.pathname === '/api/spans') {
    try {
      const body = await readBody(req)
      const parsed = JSON.parse(body)
      const { valid, error } = validateSpans(parsed)
      if (!valid) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error }))
        return
      }
      const spans: Span[] = parsed
      const accepted = collector.ingest(spans)
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ accepted }))
    } catch (e) {
      const msg = e instanceof Error && e.message === 'Payload too large' ? 'Payload too large' : 'Invalid JSON'
      const code = msg === 'Payload too large' ? 413 : 400
      res.writeHead(code, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: msg }))
    }
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/traces') {
    const limit = Math.min(Math.max(1, parseInt(url.searchParams.get('limit') ?? '50', 10) || 50), 200)
    const offset = Math.max(0, parseInt(url.searchParams.get('offset') ?? '0', 10) || 0)
    const traces = store.getTraces(limit, offset)
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(traces))
    return
  }

  if (req.method === 'GET' && url.pathname.startsWith('/api/traces/')) {
    const traceId = url.pathname.split('/')[3]
    if (!traceId || traceId.length > 128) {
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Invalid trace ID' }))
      return
    }
    const trace = store.getTrace(traceId)
    if (trace) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(trace))
    } else {
      res.writeHead(404, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Trace not found' }))
    }
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/topology') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(store.getTopology()))
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/stats') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(store.getStats()))
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/logs') {
    try {
      const body = await readBody(req)
      const parsed = JSON.parse(body)
      const { valid, error } = validateLogs(parsed)
      if (!valid) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error }))
        return
      }
      const logs: LogEntry[] = parsed
      collector.ingestLogs(logs)
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ accepted: logs.length }))
    } catch (e) {
      const msg = e instanceof Error && e.message === 'Payload too large' ? 'Payload too large' : 'Invalid JSON'
      const code = msg === 'Payload too large' ? 413 : 400
      res.writeHead(code, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: msg }))
    }
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/logs') {
    const service = url.searchParams.get('service') ?? undefined
    const level = url.searchParams.get('level') ?? undefined
    const search = url.searchParams.get('search') ?? undefined
    const limit = Math.min(Math.max(1, parseInt(url.searchParams.get('limit') ?? '200', 10) || 200), 1000)
    const logs = store.getLogs({ service, level, search, limit })
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(logs))
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/settings') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(store.getSettings()))
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/metrics') {
    const stats = store.getStats()
    const settings = store.getSettings()
    const lines = [
      '# HELP spandock_traces Current number of traces in memory.',
      '# TYPE spandock_traces gauge',
      `spandock_traces ${stats.totalTraces}`,
      '# TYPE spandock_spans gauge',
      `spandock_spans ${stats.totalSpans}`,
      '# TYPE spandock_services gauge',
      `spandock_services ${stats.activeServices}`,
      '# TYPE spandock_error_rate gauge',
      `spandock_error_rate ${stats.errorRate.toFixed(2)}`,
      '# TYPE spandock_avg_latency_ms gauge',
      `spandock_avg_latency_ms ${stats.avgLatency.toFixed(2)}`,
      '# TYPE spandock_spans_per_second gauge',
      `spandock_spans_per_second ${stats.spansPerSecond.toFixed(2)}`,
      '# TYPE spandock_sample_rate gauge',
      `spandock_sample_rate ${settings.sampleRate}`,
    ]
    res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4' })
    res.end(lines.join('\n') + '\n')
    return
  }

  if (req.method === 'PUT' && url.pathname === '/api/settings') {
    try {
      const body = await readBody(req, 4096)
      const patch = JSON.parse(body)
      const updated = store.updateSettings(patch)
      broadcaster.broadcastSettings(updated)
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(updated))
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Invalid JSON' }))
    }
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/services') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(store.getServiceNames()))
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/clear') {
    auditLog('data_cleared', { ip: clientIp })
    store.clear()
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ cleared: true }))
    return
  }

  serveStatic(url.pathname, res)
})

function serveStatic(pathname: string, res: http.ServerResponse): void {
  if (pathname.includes('\0')) {
    res.writeHead(400)
    res.end('Bad request')
    return
  }

  const filePath = pathname === '/' ? '/index.html' : pathname
  const fullPath = path.resolve(UI_DIR, '.' + filePath)
  const rel = path.relative(UI_DIR, fullPath)

  if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) {
    res.writeHead(403)
    res.end('Forbidden')
    return
  }

  if (!fs.existsSync(fullPath)) {
    const indexPath = path.join(UI_DIR, 'index.html')
    if (fs.existsSync(indexPath)) {
      res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-cache' })
      res.end(fs.readFileSync(indexPath))
      return
    }
    res.writeHead(404)
    res.end('Not found')
    return
  }

  const ext = path.extname(fullPath)
  const mime = MIME_TYPES[ext] ?? 'application/octet-stream'
  const isHtml = ext === '.html'
  res.writeHead(200, {
    'Content-Type': mime,
    'Cache-Control': isHtml ? 'no-cache' : 'public, max-age=31536000, immutable',
  })
  fs.createReadStream(fullPath).pipe(res)
}

const broadcaster = new WsBroadcaster(server, store, (req) => {
  if (!AUTH_ENABLED) return true
  const wsUrl = new URL(req.url ?? '/', `http://localhost:${PORT}`)
  const token = wsUrl.searchParams.get('token')
  return token != null && sessionStore.has(token)
})
const collector = new Collector(store, broadcaster)

async function start(): Promise<void> {
  await store.restore()

  server.listen(PORT, HOST, () => {
    const host = HOST.includes(':') ? `[${HOST}]` : HOST
    const address = server.address()
    const port = address && typeof address === 'object' ? address.port : PORT
    console.log(`  Dashboard:  http://${host}:${port}`)
    console.log(`  Collector:  http://${host}:${port}/api/spans`)
    console.log(`  WebSocket:  ws://${host}:${port}/ws`)
    if (DB_PATH) console.log(`  Database:   ${DB_PATH}`)
    if (AUTH_ENABLED) console.log(`  Auth:       dashboard login enabled`)
    if (API_KEY_ENABLED) console.log(`  API Key:    ingestion key required`)
    if (TRUST_PROXY) console.log(`  Proxy:      trusting X-Forwarded-For`)
    console.log()
    console.log('  Waiting for spans...')
    console.log()
  })
}

start()

let shuttingDown = false

async function shutdown(): Promise<void> {
  if (shuttingDown) return
  shuttingDown = true
  collector.destroy()
  await store.destroy()
  rateLimiter.destroy()
  apiLimiter.destroy()
  loginLimiter.destroy()
  sessionStore.destroy()
  server.close()
  process.exit(0)
}

process.on('SIGTERM', () => { void shutdown() })
process.on('SIGINT', () => { void shutdown() })
