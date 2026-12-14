<p align="center">
  <img src="./assets/logo.svg" width="48" height="48" alt="SpanDock" />
</p>

<h1 align="center">SpanDock</h1>

<p align="center">
  Zero-config observability for Node.js and browser applications.<br/>
  Auto-instruments your stack. Correlates traces end-to-end. Ships with a live dashboard.
</p>

<p align="center">
  <a href="http://razorpay.me/@ashishgautam1058"><img src="https://img.shields.io/badge/Buy%20me%20a%20coffee-%E2%98%95-orange?style=flat-square" alt="Buy me a coffee" /></a>
  &nbsp;
  <a href="https://www.npmjs.com/package/@spandock/node"><img src="https://img.shields.io/npm/v/@spandock%2Fnode?label=%40spandock%2Fnode&color=black&style=flat-square" alt="@spandock/node on npm" /></a>
  <a href="https://www.npmjs.com/package/@spandock/client"><img src="https://img.shields.io/npm/v/@spandock%2Fclient?label=%40spandock%2Fclient&color=black&style=flat-square" alt="@spandock/client on npm" /></a>
  <a href="https://www.npmjs.com/package/@spandock/dashboard"><img src="https://img.shields.io/npm/v/@spandock%2Fdashboard?label=%40spandock%2Fdashboard&color=black&style=flat-square" alt="@spandock/dashboard on npm" /></a>
  <img src="https://img.shields.io/badge/license-MIT-black?style=flat-square" alt="MIT" />
</p>

---

## What it does

**spandock** auto-patches your HTTP calls, database queries, cache hits, message queues, and browser interactions — then correlates them into end-to-end traces using the W3C `traceparent` header. No manual span wiring required.

The dashboard connects over WebSocket and renders a live topology graph, trace waterfall, log viewer, and span detail view — all in real time.

> **Package page:** `spandock` is the documentation and package-selection page. Installing it does not install or run instrumentation. Choose the scoped SDK packages below for your application.

## Choose your packages

Install only the SDKs that run in your application. The dashboard is the collector and UI that receives their telemetry. `@spandock/core` is installed automatically as an SDK dependency; you do not need to add it yourself.

| Your stack | Install | What it does |
| ---------- | ------- | ------------ |
| Node.js backend only | `npm install @spandock/node @spandock/dashboard` | Instruments supported Node.js libraries and runs the collector/dashboard. |
| Browser app only | `npm install @spandock/client` | Instruments browser requests and interactions. Send its data to a SpanDock dashboard or collector. |
| Node.js backend and browser app | `npm install @spandock/node @spandock/client @spandock/dashboard` | Correlates browser and backend spans in one dashboard. |
| Dashboard/collector only | `npm install @spandock/dashboard` | Receives telemetry from SDKs running elsewhere and serves the dashboard. |

### What happens to a trace

The Node SDK patches supported server libraries when it loads. The browser SDK patches browser networking and records configured interactions. Both send spans to the dashboard collector; the W3C `traceparent` header connects browser requests to backend work. The dashboard streams the received spans to its UI. The collector can run in the Node process or as a separate `npx spandock` process.

### Stack examples

**Node.js API (Express, databases, queues, or other supported libraries):**

```bash
npm install @spandock/node @spandock/dashboard
npx spandock
```

Load the SDK before your app imports the instrumented libraries:

```js
// app.js — first line
require('@spandock/node')
```

Or set `SPANDOCK_DASHBOARD=true` and start your app to run the collector/dashboard in the same process.

**Browser app only (React, Vue, or another browser app):**

```bash
npm install @spandock/client
```

Initialize it in browser code and point it at a reachable collector:

```js
import { init } from '@spandock/client'

init({ collectorUrl: 'https://telemetry.example.com' })
```

**Full stack (browser app plus Node.js API):** install all three packages. Configure the server with `SPANDOCK_DASHBOARD=true`, `SPANDOCK_BROWSER_KEY`, and the exact frontend origin in `SPANDOCK_CORS_ORIGIN` when the collector is cross-origin. Keep `SPANDOCK_API_KEY` server-side; the browser key is intentionally public and only permits span ingestion.

```bash
npm install @spandock/node @spandock/client @spandock/dashboard
```

```js
// server.js — load before instrumented libraries
require('@spandock/node')
```

```js
// Browser entry point
import { init } from '@spandock/client'

init({
  collectorUrl: 'https://telemetry.example.com',
  apiKey: 'browser-ingestion-key',
  tracePropagationOrigins: ['https://api.example.com'],
})
```

For a browser-only deployment, provision the dashboard/collector separately. For a full-stack deployment, the Node service can host it or both SDKs can send to a dedicated dashboard service.

## Packages

| Package                | Purpose                                                                        |
| ---------------------- | ------------------------------------------------------------------------------ |
| `@spandock/core`      | Shared types, trace ID generation, context propagation, transport              |
| `@spandock/node`      | Node.js auto-instrumentation (HTTP, Express, databases, queues)                |
| `@spandock/client`    | Browser auto-instrumentation (fetch, XHR, clicks, navigation)                  |
| `@spandock/dashboard` | Live dashboard with collector, topology graph, trace waterfall, and log viewer |

### Migrating from `@fluxory/*`

Replace the old package dependencies with the SpanDock names:

```bash
npm uninstall @fluxory/core @fluxory/node @fluxory/client @fluxory/dashboard
npm install @spandock/node @spandock/client @spandock/dashboard
```

Update package imports to `@spandock/node`, `@spandock/client`, and `@spandock/core`. Existing `fluxory` tracker usage and `FLUXORY_*` environment variables continue to work during migration.

## Quick start

### Backend

```bash
npm install @spandock/node @spandock/dashboard
```

```js
// First line of your app
require('@spandock/node')
```

Start the dashboard:

```bash
npx spandock
```

Or auto-start it from your app — one env var, no separate process:

```bash
SPANDOCK_DASHBOARD=true node app.js
```

Open `http://127.0.0.1:4000`. Traces appear as your app handles requests.

### Frontend

```bash
npm install @spandock/client
```

**Option A — env vars (recommended for Next.js):**

```env
NEXT_PUBLIC_SPANDOCK_COLLECTOR_URL=http://127.0.0.1:4000
NEXT_PUBLIC_SPANDOCK_API_KEY=your-browser-ingestion-key
```

```js
import '@spandock/client'
// That's it — auto-initializes from env vars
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

The browser SDK sends `traceparent` to same-origin APIs by default. For a cross-origin API, add its origin to `tracePropagationOrigins` and allow the `traceparent` request header in that API’s CORS configuration.

### Full stack

Set `SPANDOCK_CORS_ORIGIN` to the exact origin serving your frontend when it differs from the collector. This example assumes the page is served from `http://127.0.0.1:3000`.

```bash
SPANDOCK_DASHBOARD=true SPANDOCK_API_KEY=my-secret-key SPANDOCK_BROWSER_KEY=browser-ingestion-key SPANDOCK_CORS_ORIGIN=http://127.0.0.1:3000 node server.js
```

```js
// client-side
import { init } from '@spandock/client'
init({ collectorUrl: 'http://127.0.0.1:4000', apiKey: 'browser-ingestion-key' })
```

`SPANDOCK_BROWSER_KEY` permits span ingestion only and is visible to anyone who can load your frontend. Keep `SPANDOCK_API_KEY` in server-side configuration. For a same-origin collector proxy, use a relative `collectorUrl` such as `/telemetry`.

## Auto-instrumented technologies

### Node.js (`@spandock/node`)

| Category             | Technologies                                                                 |
| -------------------- | ---------------------------------------------------------------------------- |
| **HTTP**       | `http` / `https` (outgoing requests)                                     |
| **Frameworks** | Express, Next.js (middleware, actions, routes)                               |
| **Databases**  | PostgreSQL (`pg`), MySQL (`mysql2`), MongoDB, Prisma, Sequelize, TypeORM |
| **Cache**      | Redis (`ioredis` / `redis`)                                              |
| **Queues**     | RabbitMQ (`amqplib`), Kafka (`kafkajs`)                                  |
| **RPC**        | gRPC (`@grpc/grpc-js`)                                                     |
| **API**        | GraphQL (`graphql`)                                                        |
| **Logs**       | stdout / stderr capture                                                      |

### Browser (`@spandock/client`)

| Category               | Technologies                         |
| ---------------------- | ------------------------------------ |
| **HTTP**         | `fetch`, `XMLHttpRequest`, Axios |
| **Interactions** | Click tracking, route navigation     |

## Custom tracing

For anything not auto-instrumented, use the tracker API:

```ts
import { spandock } from '@spandock/node' // or '@spandock/client'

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

## Dashboard

The dashboard is a standalone server with a built-in UI:

```bash
npx spandock
```

**Features:**

- **Service map** — live topology graph of all services, databases, caches, and queues with animated request flow
- **Trace explorer** — filterable trace list with status, latency, and service badges
- **Waterfall view** — drill into individual traces with full span timing
- **Execution flow** — visual request path across services
- **Span detail** — attributes, events, timing, and parent-child relationships
- **Log viewer** — real-time log stream with service/level filtering and search
- **Stats bar** — traces, spans/sec, error rate, and avg latency at a glance
- **Settings** — configurable retention, max traces/logs, and sample rate
- **Real-time** — all data pushed over WebSocket, no polling

## Configuration

New installations should use the `SPANDOCK_*` and `NEXT_PUBLIC_SPANDOCK_*` variables below. Existing `FLUXORY_*` variables and the `fluxory` JavaScript API alias are still accepted for migration; SpanDock-named settings take precedence when both are set.

All configuration is through environment variables. No config files needed.

### Core

| Variable              | Default   | Description                                                 |
| --------------------- | --------- | ----------------------------------------------------------- |
| `SPANDOCK_PORT`      | `4000`  | Dashboard and collector port                                |
| `SPANDOCK_HOST`      | `127.0.0.1` | Dashboard and collector bind address |
| `SPANDOCK_API_KEY`   | —        | Server-side key for span and log ingestion |
| `SPANDOCK_BROWSER_KEY` | —      | Browser key for span ingestion |
| `SPANDOCK_DASHBOARD` | `false` | Auto-start dashboard from`@spandock/node`                  |
| `SPANDOCK_DB_PATH`   | —        | SQLite file path for persistence (omit for in-memory only)  |

### Auth

| Variable                | Default  | Description                                             |
| ----------------------- | -------- | ------------------------------------------------------- |
| `SPANDOCK_DASH_USER`   | —       | Dashboard login username (both required to enable auth) |
| `SPANDOCK_DASH_PASS`   | —       | Dashboard login password                                |
| `SPANDOCK_SESSION_TTL` | `1440` | Session lifetime in minutes (default 24h)               |

### Client (Browser / Next.js)

| Variable | Default | Description |
|---|---|---|
| `NEXT_PUBLIC_SPANDOCK_COLLECTOR_URL` | `http://127.0.0.1:4000` | Collector endpoint |
| `NEXT_PUBLIC_SPANDOCK_API_KEY` | — | Browser ingestion key matching `SPANDOCK_BROWSER_KEY` |
| `NEXT_PUBLIC_SPANDOCK_SERVICE_NAME` | auto-detected | Service name shown in dashboard |
| `NEXT_PUBLIC_SPANDOCK_ENABLED` | `true` | Set `false` to disable in certain environments |
| `NEXT_PUBLIC_SPANDOCK_DEBUG` | `false` | Enable debug logging in browser console |
| `NEXT_PUBLIC_SPANDOCK_SAMPLE_RATE` | `1.0` | Trace sampling rate (0.0 to 1.0) |

These variables require a bundler that replaces static `process.env` references. For Vite projects using `import.meta.env`, pass those values to `init()`.

### Security

| Variable                | Default   | Description                                                       |
| ----------------------- | --------- | ----------------------------------------------------------------- |
| `SPANDOCK_RATE_LIMIT`  | `10000` | Ingestion requests per minute per IP                              |
| `SPANDOCK_TRUST_PROXY` | `false` | Trust`X-Forwarded-For` (enable behind a reverse proxy)          |
| `SPANDOCK_CORS_ORIGIN` | —        | Allowed cross-origin site for dashboard and collector API requests |

### Programmatic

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

## Security

The dashboard binds to loopback by default. Set both dashboard login variables when exposing it through a reverse proxy or a network bind address.

- **Timing-safe auth** — password and API key comparisons use `crypto.timingSafeEqual`
- **Brute-force protection** — login locked after 10 failed attempts per IP (15-minute window)
- **Session management** — tokens expire after 24h (configurable), with a logout endpoint
- **Body size limits** — 2MB max on all POST endpoints
- **Input validation** — payloads validated for type, structure, required fields, and batch size (max 1000 items)
- **Rate limiting** — per-IP sliding window on ingestion (10K/min) and dashboard API (600/min)
- **Security headers** — CSP, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy
- **CORS** — same-origin by default, with one explicit cross-origin site allowed via `SPANDOCK_CORS_ORIGIN`
- **Proxy trust** — `X-Forwarded-For` only honored when explicitly enabled
- **Audit logging** — login attempts, API key rejections, and data clears logged with timestamps and IPs

## Persistence

Set `SPANDOCK_DB_PATH` to persist spans, logs, and settings to SQLite. Data survives server restarts.

```bash
SPANDOCK_DB_PATH=./spandock.db npx spandock
```

Uses [sql.js](https://github.com/sql-js/sql.js) (SQLite compiled to WebAssembly) — zero native dependencies, works everywhere Node.js runs.

Without it, everything is in-memory — fast, ephemeral, zero setup.

## Architecture

```
  Your app                         Dashboard (port 4000)
 ┌────────────────┐               ┌──────────────────────┐
 │  @spandock/node │── spans ─────>│  Collector            │
 │  (auto-patch)  │── logs ──────>│    ↓                  │
 └────────────────┘               │  SpanStore            │
                                  │    ↓          ↓       │
  Browser                         │  WebSocket   SQLite   │
 ┌────────────────┐               │    ↓                  │
 │ @spandock/client│── spans ─────>│  React SPA            │
 │  (auto-patch)  │── logs ──────>│  (live dashboard)     │
 └────────────────┘               └──────────────────────┘
```

## How it works

1. **Auto-patching** — On import, spandock monkey-patches supported libraries to create spans automatically
2. **Context propagation** — The `traceparent` header carries trace and span IDs and the sampling decision across service boundaries
3. **Batched transport** — Spans are buffered and sent in configurable batches (non-blocking)
4. **API key auth** — Ingestion endpoints validate the `X-API-Key` header
5. **Live streaming** — The dashboard receives spans over WebSocket and updates the UI in real time
6. **Persistence** — Optional SQLite write-through keeps data across restarts
7. **Correlation** — Parent-child span relationships are reconstructed to build end-to-end trace views

## Project structure

```
spandock/
├── packages/
│   ├── core/          Shared types, transport, trace IDs
│   ├── node/          Node.js auto-instrumentation + auto-start
│   ├── client/        Browser auto-instrumentation
│   └── dashboard/     Dashboard server + React UI + persistence
├── package.json       Workspace root
└── README.md
```

## Development

```bash
git clone https://github.com/ashishgautam02/spandock.git
cd spandock
npm install
npm run build
npm run typecheck
npm test
```

Run the dashboard in dev mode (hot reload):

```bash
npm run dev:dashboard
```

## Upcoming Features

> spandock is just getting started. Here's what's on the roadmap.

|                                                                                                                                         | Feature                          | Description                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------- |
| 🔔                                                                                                                                      | **Alerts & Notifications** | Threshold and anomaly alerts via Slack, email, and webhooks                        |
| 👥                                                                                                                                      | **Team Auth & SSO**        | Multi-user access with roles, OIDC, and SAML support                               |
| 📊                                                                                                                                      | **Custom Dashboards**      | Save filtered views, pin charts, build your own layouts                            |
| :brain:                                                                                                                                 | **AI Insights**            | Anomaly detection, automatic root cause analysis, smart error grouping             |
| ⏱                                                                                                                                      | **Performance Budgets**    | Set latency and error-rate thresholds per endpoint — fail CI builds when exceeded |
| 🎥                                                                                                                                      | **Session Replay**         | Record browser sessions tied to traces — see what the user saw                    |
| 🌐                                                                                                                                      | **Multi-Project**          | Monitor multiple apps and environments from a single dashboard                     |
| 📈                                                                                                                                      | **API Analytics**          | Endpoint-level p50/p95/p99 latencies, throughput trends, slow query ranking        |
| 📡                                                                                                                                      | **Uptime Monitoring**      | Synthetic health checks with public status pages                                   |
| 📤                                                                                                                                      | **Export**                 | Trace and log export to CSV, JSON, and OpenTelemetry format                        |
| ☁️                                                                                                                                    | **Cloud-Hosted Collector** | Managed ingestion — no self-hosting required                                      |
| :octocat: | **Git Integration**        | Link traces to deploys and commits from GitHub and GitLab                          |
| 🛡                                                                                                                                      | **Compliance Tools**       | PII redaction rules, data masking, audit trail export                              |
| 🗺                                                                                                                                      | **Multi-Region**           | Geo-distributed collectors with data residency controls                            |
| 🤖                                                                                                                                      | **Slack Bot**              | Query traces and get summaries directly in your channels                           |
| :map:                                                                                                                                   | **Source Maps**            | Link client-side errors back to original source code                               |

Want to see a feature ship sooner? [Open an issue](https://github.com/ashishgautam02/spandock/issues) or upvote an existing one.

## License

MIT

---

<p align="center">
  Built with care by <a href="https://github.com/ashishgautam02">Ashish Gautam</a>
</p>

Coffee cost just a Dollar here.
