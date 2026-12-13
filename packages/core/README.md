<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-black?style=flat-square" alt="MIT" />
  <a href="http://razorpay.me/@ashishgautam1058"><img src="https://img.shields.io/badge/Buy%20me%20a%20coffee-%E2%98%95-orange?style=flat-square" alt="Buy me a coffee" /></a>
</p>

# SpanDock Core

Shared internals for the [spandock](https://github.com/ashishgautam02/spandock) observability suite.

Provides the building blocks used by `@spandock/node` and `@spandock/client`:

- **Trace & span ID generation** — W3C `traceparent` parsing and formatting
- **Context propagation** — async context storage and cross-boundary correlation
- **Batched transport** — non-blocking span/log buffering with sampling
- **Shared types** — spans, traces, topology, logs, and settings

You don't need to install this directly — it ships as a dependency of the SDK packages.

## License

MIT
