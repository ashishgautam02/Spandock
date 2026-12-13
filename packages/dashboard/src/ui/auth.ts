const SESSION_KEY = 'spandock_token'
const LEGACY_SESSION_KEY = 'fluxory_token'

export function getSessionToken(): string | null {
  const current = sessionStorage.getItem(SESSION_KEY)
  if (current) return current

  const legacy = sessionStorage.getItem(LEGACY_SESSION_KEY)
  if (legacy) sessionStorage.setItem(SESSION_KEY, legacy)
  return legacy
}

export function setSessionToken(token: string): void {
  sessionStorage.setItem(SESSION_KEY, token)
  sessionStorage.removeItem(LEGACY_SESSION_KEY)
}

export function clearSessionToken(): void {
  sessionStorage.removeItem(SESSION_KEY)
  sessionStorage.removeItem(LEGACY_SESSION_KEY)
}
