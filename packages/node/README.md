<p align="center">
  <a href="https://www.npmjs.com/package/@spandock/node"><img src="https://img.shields.io/npm/v/@spandock/node?label=@spandock/node&color=black&style=flat-square" alt="@spandock/node on npm" /></a>
  <img src="https://img.shields.io/badge/license-MIT-black?style=flat-square" alt="MIT" />
  <a href="http://razorpay.me/@ashishgautam1058"><img src="https://img.shields.io/badge/Buy%20me%20a%20coffee-%E2%98%95-orange?style=flat-square" alt="Buy me a coffee" /></a>
</p>

# SpanDock Node

Zero-config Node.js auto-instrumentation for [spandock](https://github.com/ashishgautam02/spandock). One import patches your HTTP calls, databases, caches, and queues, then correlates them into end-to-end traces via the W3C `traceparent` header.

## Install

```bash
npm install @spandock/node @spandock/dashboard
```

## Quick start

```js
// First line of your app
require('@spandock/node')
```

Then start the dashboard and open `http://127.0.0.1:4000`:

```bash
npx spandock
```

Or auto-start the dashboard from your app — one env var, no separate process:

```bash
SPANDOCK_DASHBOARD=true node app.js
```

## What's instrumented

| Category | Technologies |
|---|---|
| **HTTP** | `http` / `https` (outgoing requests) |
| **Frameworks** | Express, Next.js (middleware, actions, routes) |
| **Databases** | PostgreSQL (`pg`), MySQL (`mysql2`), MongoDB, Prisma, Sequelize, TypeORM |
| **Cache** | Redis (`ioredis` / `redis`) |
| **Queues** | RabbitMQ (`amqplib`), Kafka (`kafkajs`) |
| **RPC** | gRPC (`@grpc/grpc-js`) |
| **API** | GraphQL (`graphql`) |
| **Logs** | stdout / stderr capture |

## Custom tracing

For anything not auto-instrumented, use the tracker API:

```js
import { spandock } from '@spandock/node'

// Wrap async operations
const user = await spandock.trace('load-user', async (span) => {
  span.setAttribute('userId', id)
  const result = await loadUser(id)
  span.setStatus('ok')
  return result
})

// Manual spans
const span = spandock.startSpan('process-batch', { kind: 'internal' })
try {
  await processBatch(items)
  span.setStatus('ok')
} finally {
  span.end()
}

// Fire-and-forget events
spandock.event('cache-miss', { key: 'users:123' })
```

## Configuration

```js
const { init } = require('@spandock/node')

init({
  serviceName: 'api-gateway',
  collectorUrl: 'http://127.0.0.1:4000',
  apiKey: 'my-secret-key',
  dashboard: true,
  sampleRate: 0.5,
  debug: false,
})
```

| Variable | Default | Description |
|---|---|---|
| `SPANDOCK_COLLECTOR_URL` | `http://127.0.0.1:4000` | Collector endpoint |
| `SPANDOCK_SERVICE_NAME` | auto-detected | Service name shown in dashboard |
| `SPANDOCK_API_KEY` | — | Server-side key for span/log ingestion |
| `SPANDOCK_DASHBOARD` | `false` | Auto-start the dashboard from this process |
| `SPANDOCK_ENABLED` | `true` | Set `false` to disable instrumentation |
| `SPANDOCK_DEBUG` | `false` | Enable debug logging |

See the [main readme](https://github.com/ashishgautam02/spandock) for full documentation.

## License

MIT
