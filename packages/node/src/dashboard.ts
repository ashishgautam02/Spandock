import { spawn } from 'node:child_process'
import type { SpanDockConfig } from '@spandock/core'
import { getNodeConfig } from './config'
import { loadModule } from './load-module'

async function checkPort(url: URL): Promise<boolean> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1000) })
    await response.body?.cancel()
    return true
  } catch {
    return false
  }
}

function findDashboardBin(): string | null {
  try {
    return loadModule.resolve('@spandock/dashboard/bin/spandock.js')
  } catch {
    return null
  }
}

export async function maybeStartDashboard(config: SpanDockConfig): Promise<void> {
  if (!config.dashboard || !config.enabled) return
  const target = new URL(config.collectorUrl)
  if (target.protocol !== 'http:' || target.pathname !== '/' ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)) return

  const alive = await checkPort(new URL('/api/auth/status', target))
  if (getNodeConfig() !== config) return
  if (alive) {
    if (config.debug) console.log(`[spandock] dashboard already running at ${config.collectorUrl}`)
    return
  }

  const bin = findDashboardBin()
  if (!bin) {
    if (config.debug) console.log('[spandock] @spandock/dashboard not installed, skipping auto-start')
    return
  }

  const env = {
    ...process.env,
    SPANDOCK_PORT: target.port || '80',
    SPANDOCK_HOST: process.env.SPANDOCK_HOST ?? process.env.FLUXORY_HOST ?? (target.hostname === '[::1]' ? '::1' : '127.0.0.1'),
    SPANDOCK_API_KEY: config.apiKey,
  }

  const child = spawn(process.execPath, [bin], {
    detached: true,
    stdio: 'ignore',
    env,
  })
  child.once('error', (error) => {
    if (config.debug) console.warn(`[spandock] dashboard could not start: ${error.message}`)
  })
  child.unref()

  if (config.debug) console.log(`[spandock] started dashboard (pid ${child.pid}) at ${config.collectorUrl}`)
}
