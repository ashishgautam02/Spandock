const assert = require('node:assert/strict')
const { once } = require('node:events')
const http = require('node:http')
const { test } = require('node:test')
const { setSendFunction, formatTraceparent } = require('@spandock/core')
const nodeSdk = require('@spandock/node')
const { init, spandock, flush } = nodeSdk
assert.equal(nodeSdk.fluxory, spandock, 'legacy tracker alias stays available')

const spans = []
setSendFunction(async (url, body) => {
  if (url.endsWith('/api/spans')) spans.push(...JSON.parse(body))
})
init({ serviceName: 'review-api', batchSize: 1, enabled: true, dashboard: false, sampleRate: 1 })

test('isolates overlapping root traces and preserves error status', async () => {
  let release
  const gate = new Promise(resolve => { release = resolve })
  const first = spandock.trace('first', async () => {
    await gate
    await spandock.trace('nested', () => {})
  })

  await spandock.trace('independent', () => {})
  release()
  await first
  await assert.rejects(spandock.trace('throws', () => { throw new Error('expected') }), /expected/)
  const manual = spandock.startSpan('manual')
  manual.setStatus('error', 'manual error').end()

  const byName = name => spans.find(span => span.operationName === name)
  assert.equal(byName('first').serviceName, 'review-api')
  assert.notEqual(byName('first').traceId, byName('independent').traceId)
  assert.equal(byName('independent').parentSpanId, undefined)
  assert.equal(byName('nested').parentSpanId, byName('first').spanId)
  assert.equal(byName('throws').status, 'error')
  assert.equal(byName('throws').statusMessage, 'expected')
  assert.equal(byName('manual').status, 'error')
})

test('keeps async HTTP handlers on their inbound trace and propagates sampling', async t => {
  const server = http.createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })

  let unblock
  let notifyStarted
  const gate = new Promise(resolve => { unblock = resolve })
  const started = new Promise(resolve => { notifyStarted = resolve })
  server.on('request', async function (req, res) {
    if (req.url === '/first') {
      notifyStarted()
      await gate
    }
    await spandock.trace(`handler:${req.url}`, () => {})
    res.end(this === server ? 'listener context preserved' : 'unexpected listener context')
  })

  const base = `http://127.0.0.1:${server.address().port}`
  const firstTrace = 'a'.repeat(32)
  const secondTrace = 'b'.repeat(32)
  const parent = 'f'.repeat(16)
  const request = (path, traceId, sampled = true) => fetch(`${base}${path}`, {
    headers: { traceparent: formatTraceparent(traceId, parent, sampled) },
  })
  const first = request('/first', firstTrace)
  try {
    await started
    const second = await request('/second', secondTrace)
    assert.equal(await second.text(), 'listener context preserved')
  } finally {
    unblock()
  }
  assert.equal(await (await first).text(), 'listener context preserved')
  const dropped = await request('/dropped', 'c'.repeat(32), false)
  assert.match(dropped.headers.get('traceparent'), /-00$/)
  await dropped.text()
  flush()

  for (const [path, traceId] of [['/first', firstTrace], ['/second', secondTrace]]) {
    const serverSpan = spans.find(span => span.operationName === `GET ${path}` && span.kind === 'server')
    const handler = spans.find(span => span.operationName === `handler:${path}`)
    assert.equal(serverSpan.traceId, traceId)
    assert.equal(serverSpan.parentSpanId, parent)
    assert.equal(handler.traceId, traceId)
    assert.equal(handler.parentSpanId, serverSpan.spanId)
  }
  assert.equal(spans.some(span => span.operationName.endsWith('/dropped')), false)
})
