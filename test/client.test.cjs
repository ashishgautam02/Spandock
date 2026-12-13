const assert = require('node:assert/strict')
const { test } = require('node:test')
const { setSendFunction } = require('@spandock/core')

test('browser instrumentation preserves requests and controls propagation', async () => {
  const requests = []
  const spans = []
  setSendFunction(async (_url, body) => { spans.push(...JSON.parse(body)) })
  class MockXHR extends EventTarget {
    status = 0
    open() {}
    setRequestHeader() {}
    send() {
      this.dispatchEvent(new Event('error'))
      this.dispatchEvent(new Event('loadend'))
    }
  }
  global.window = {
    location: new URL('https://app.example/'),
    addEventListener() {},
    XMLHttpRequest: MockXHR,
    async fetch(input, init) {
      const request = new Request(input, init)
      requests.push(request)
      return new Response(null, { status: 204 })
    },
  }
  global.document = { title: 'App', addEventListener() {} }
  global.history = { pushState() {}, replaceState() {} }
  process.env.NEXT_PUBLIC_FLUXORY_SAMPLE_RATE = '0'
  const clientSdk = require('@spandock/client')
  const { init, spandock } = clientSdk
  assert.equal(clientSdk.fluxory, spandock, 'legacy tracker alias stays available')
  const api = 'https://api.example'
  const app = window.location.origin
  await window.fetch(`${app}/env-sample`)
  assert.match(requests.at(-1).headers.get('traceparent'), /-00$/)
  assert.equal(spans.length, 0)

  init({ collectorUrl: app, serviceName: 'review-web', batchSize: 1, sampleRate: 1, tracePropagationOrigins: [api] })
  const input = new Request(`${app}/orders`, {
    method: 'POST',
    headers: { 'x-example': 'preserve' },
    body: 'example body',
  })
  await window.fetch(input)
  const original = requests.at(-1)
  assert.equal(original.headers.get('x-example'), 'preserve')
  assert.match(original.headers.get('traceparent'), /^00-/)
  assert.equal(await original.text(), 'example body')
  assert.equal(spans.at(-1).serviceName, 'review-web')

  await window.fetch(`${api}/orders`)
  assert.match(requests.at(-1).headers.get('traceparent'), /^00-/)
  await window.fetch('https://third-party.example/orders')
  assert.equal(requests.at(-1).headers.has('traceparent'), false)
  await window.fetch(`${api}/image`, { mode: 'no-cors' })
  assert.equal(requests.at(-1).headers.has('traceparent'), false)
  await window.fetch(`${app}/headers`, { headers: { traceparent: 'caller-provided' } })
  assert.equal(requests.at(-1).headers.get('traceparent'), 'caller-provided')
  for (const route of ['spans', 'logs']) {
    const count = spans.length
    await window.fetch(`${app}/api/${route}`)
    assert.equal(spans.length, count)
  }

  const xhr = new window.XMLHttpRequest()
  xhr.open('GET', '/retry')
  xhr.send()
  xhr.open('GET', '/retry')
  xhr.send()
  assert.equal(spans.filter(span => span.operationName === 'GET /retry').length, 2)

  await spandock.trace('browser root', async parent => {
    await Promise.resolve()
    await spandock.trace('explicit child', () => {}, { parentContext: parent })
  })
  const parent = spans.find(span => span.operationName === 'browser root')
  const child = spans.find(span => span.operationName === 'explicit child')
  assert.equal(child.traceId, parent.traceId)
  assert.equal(child.parentSpanId, parent.spanId)
})
