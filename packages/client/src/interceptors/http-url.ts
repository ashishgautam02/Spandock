export function isCollectorUrl(url: string, collectorUrl: string): boolean {
  try {
    const base = new URL(collectorUrl, window.location.href)
    const request = new URL(url, window.location.href)
    const path = base.pathname.replace(/\/+$/, '')
    return request.origin === base.origin
      && (request.pathname === `${path}/api/spans` || request.pathname === `${path}/api/logs`)
  } catch {
    return false
  }
}

export function canPropagateTrace(url: string, origins: readonly string[] = []): boolean {
  try {
    const { origin, protocol } = new URL(url, window.location.href)
    return (protocol === 'http:' || protocol === 'https:')
      && (origin === window.location.origin || origins.includes(origin))
  } catch {
    return false
  }
}

export function extractPath(url: string): string {
  try {
    return new URL(url, window.location.href).pathname
  } catch {
    return url
  }
}
