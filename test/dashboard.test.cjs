const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { test } = require('node:test')

test('dashboard reconciles child-first spans, applies sampling, and scopes browser ingestion', { timeout: 10000 }, async t => {
  const browserOrigin = 'https://app.example'
  const child = spawn(process.execPath, [require.resolve('@spandock/dashboard/bin/spandock.js')], {
    env: {
      ...process.env,
      FLUXORY_PORT: '0',
      FLUXORY_HOST: '',
      FLUXORY_DB_PATH: '',
      FLUXORY_DASH_USER: '',
      FLUXORY_DASH_PASS: '',
      FLUXORY_API_KEY: 'backend-test-key',
      FLUXORY_BROWSER_KEY: 'browser-test-key',
      FLUXORY_CORS_ORIGIN: browserOrigin,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = once(child, 'exit')
      child.kill()
      await stopped
    }
  })
  const base = await new Promise((resolve, reject) => {
    let output = ''
    let errors = ''
    child.stderr.on('data', data => { errors += data })
    child.stdout.on('data', data => {
      output += data
      const address = output.match(/Dashboard:\s+(http:\/\/127\.0\.0\.1:\d+)\s/)
      if (address) resolve(address[1])
    })
    child.once('error', reject)
    child.once('exit', code => reject(new Error(`Dashboard exited with code ${code}: ${errors}`)))
  })
  const send = (route, body, apiKey = 'browser-test-key', method = 'POST') => fetch(`${base}/api/${route}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, origin: browserOrigin },
    body: JSON.stringify(body),
  })
  const startTime = Date.now() - 1000
  const span = {
    traceId: 'a'.repeat(32), serviceType: 'server', kind: 'server', status: 'ok',
    operationName: 'GET /', attributes: {}, events: [],
  }
  const first = { ...span, spanId: 'b'.repeat(16), serviceName: 'web', startTime, duration: 5 }
  const second = { ...span, spanId: 'c'.repeat(16), parentSpanId: first.spanId, serviceName: 'api', startTime: startTime + 10, duration: 20 }
  const response = await send('spans', [second])
  assert.equal(response.headers.get('access-control-allow-origin'), browserOrigin)
  assert.deepEqual(await response.json(), { accepted: 1 })
  assert.deepEqual(await (await send('spans', [first, second])).json(), { accepted: 1 })
  const trace = await (await fetch(`${base}/api/traces/${span.traceId}`)).json()
  assert.equal(trace.startTime, startTime)
  assert.equal(trace.duration, 30)
  assert.equal(trace.spans.length, 2)
  const topology = await (await fetch(`${base}/api/topology`)).json()
  assert.equal(topology.edges.length, 1)
  assert.equal(topology.edges[0].requestCount, 1)
  assert.equal(topology.edges[0].source, 'web')
  assert.equal(topology.edges[0].target, 'api')

  const log = { message: 'test', serviceName: 'api', serviceType: 'server', level: 'info', timestamp: startTime }
  assert.equal((await send('logs', [log])).status, 403)
  assert.equal((await send('logs', [log], 'backend-test-key')).status, 200)
  assert.equal((await send('settings', { sampleRate: 0 }, '', 'PUT')).status, 200)
  assert.deepEqual(await (await send('spans', [{ ...first, traceId: 'd'.repeat(32) }])).json(), { accepted: 0 })
})
