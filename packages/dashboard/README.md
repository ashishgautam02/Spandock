<p align="center">
  <a href="https://www.npmjs.com/package/@spandock/dashboard"><img src="https://img.shields.io/npm/v/@spandock/dashboard?label=@spandock/dashboard&color=black&style=flat-square" alt="@spandock/dashboard on npm" /></a>
  <img src="https://img.shields.io/badge/license-MIT-black?style=flat-square" alt="MIT" />
  <a href="http://razorpay.me/@ashishgautam1058"><img src="https://img.shields.io/badge/Buy%20me%20a%20coffee-%E2%98%95-orange?style=flat-square" alt="Buy me a coffee" /></a>
</p>

# SpanDock Dashboard

Live observability dashboard for [spandock](https://github.com/ashishgautam02/spandock). A standalone collector with a built-in React UI that renders spans and logs in real time over WebSocket.

## Install

```bash
npm install @spandock/dashboard
```

## Usage

```bash
npx spandock
```

Opens at `http://127.0.0.1:4000`. It receives spans from `@spandock/node` and `@spandock/client` over HTTP and streams updates to the browser over WebSocket.

## Features

- **Service map** — live topology graph of services, databases, caches, and queues
- **Trace explorer** — filterable trace list with status, latency, and service badges
- **Waterfall view** — drill into individual traces with full span timing
- **Execution flow** — visual request path across services
- **Span detail** — attributes, events, timing, and parent-child relationships
- **Log viewer** — real-time log stream with service/level filtering and search
- **Stats bar** — traces, spans/sec, error rate, and avg latency
- **Settings** — configurable retention, max traces/logs, and sample rate
- **Real-time** — all data pushed over WebSocket, no polling

## Configuration

| Variable | Default | Description |
|---|---|---|
| `SPANDOCK_PORT` | `4000` | Collector and dashboard port |
| `SPANDOCK_HOST` | `127.0.0.1` | Bind address |
| `SPANDOCK_API_KEY` | — | Server-side key for span/log ingestion |
| `SPANDOCK_BROWSER_KEY` | — | Browser key for span ingestion |
| `SPANDOCK_DB_PATH` | — | SQLite file path for persistence (omit for in-memory) |
| `SPANDOCK_DASH_USER` | — | Dashboard login username (both required for auth) |
| `SPANDOCK_DASH_PASS` | — | Dashboard login password |
| `SPANDOCK_CORS_ORIGIN` | — | Allowed cross-origin site |

### Persistence

```bash
SPANDOCK_DB_PATH=./spandock.db npx spandock
```

Persists spans, logs, and settings to SQLite via [sql.js](https://github.com/sql-js/sql.js) (WASM, zero native deps). Without it, everything is in-memory.

See the [main readme](https://github.com/ashishgautam02/spandock) for full security and configuration details.

## License

MIT
