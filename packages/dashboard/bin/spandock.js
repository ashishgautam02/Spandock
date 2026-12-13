#!/usr/bin/env node

const BANNER = `
  ╭──────────────────────────────────╮
  │                                  │
  │   ⚡ spandock                     │
  │   live observability dashboard   │
  │                                  │
  ╰──────────────────────────────────╯
`

console.log(BANNER)
require('../dist/server/index.js')
