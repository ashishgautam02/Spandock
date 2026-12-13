<p align="center">
  <a href="https://www.npmjs.com/package/@spandock/client"><img src="https://img.shields.io/npm/v/@spandock/client?label=@spandock/client&color=black&style=flat-square" alt="@spandock/client on npm" /></a>
  <img src="https://img.shields.io/badge/license-MIT-black?style=flat-square" alt="MIT" />
  <a href="http://razorpay.me/@ashishgautam1058"><img src="https://img.shields.io/badge/Buy%20me%20a%20coffee-%E2%98%95-orange?style=flat-square" alt="Buy me a coffee" /></a>
</p>

# SpanDock Client

Zero-config browser auto-instrumentation for [spandock](https://github.com/ashishgautam02/spandock). One import patches network calls and user interactions, then correlates them with backend traces via the W3C `traceparent` header.

## Install

```bash
npm install @spandock/client
```

## Quick start

**Option A — env vars (recommended for Next.js):**

```env
NEXT_PUBLIC_SPANDOCK_COLLECTOR_URL=http://127.0.0.1:4000
NEXT_PUBLIC_SPANDOCK_API_KEY=your-browser-ingestion-key
```

```js
import '@spandock/client'
// Auto-initializes from env vars
```

**Option B — programmatic:**

```js
import { init } from '@spandock/client'

init({
  collectorUrl: 'http://127.0.0.1:4000',
  apiKey: 'your-browser-ingestion-key',
  tracePropagationOrigins: ['http://127.0.0.1:3001'],
})
```

## What's instrumented

| Category | Technologies |
|---|---|
| **HTTP** | `fetch`, `XMLHttpRequest`, Axios |
| **Interactions** | Click tracking, route navigation |

## Custom tracing

```js
import { spandock } from '@spandock/client'

const order = await spandock.trace('checkout', async (span) => {
  span.setAttribute('cartSize', items.length)
  return await submitOrder(items)
})
```

After an `await`, pass `parentContext` explicitly to keep a child span on the right trace:

```js
await spandock.trace('confirmation', () => showConfirmation(), { parentContext: span })
```

## Trace propagation

The SDK sends `traceparent` to same-origin APIs by default. For a cross-origin API, add its origin to `tracePropagationOrigins` and allow the `traceparent` request header in that API's CORS config.

## Configuration

| Variable | Default | Description |
|---|---|---|
| `NEXT_PUBLIC_SPANDOCK_COLLECTOR_URL` | `http://127.0.0.1:4000` | Collector endpoint |
| `NEXT_PUBLIC_SPANDOCK_API_KEY` | — | Browser ingestion key |
| `NEXT_PUBLIC_SPANDOCK_SERVICE_NAME` | auto-detected | Service name shown in dashboard |
| `NEXT_PUBLIC_SPANDOCK_ENABLED` | `true` | Set `false` to disable instrumentation |
| `NEXT_PUBLIC_SPANDOCK_DEBUG` | `false` | Enable debug logging |
| `NEXT_PUBLIC_SPANDOCK_SAMPLE_RATE` | `1.0` | Trace sampling rate (0.0–1.0) |

See the [main readme](https://github.com/ashishgautam02/spandock) for full documentation.

## License

MIT
