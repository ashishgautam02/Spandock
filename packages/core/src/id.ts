const HEX = '0123456789abcdef'

function randomHex(length: number): string {
  let result = ''
  const bytes = typeof crypto !== 'undefined' && crypto.getRandomValues
    ? crypto.getRandomValues(new Uint8Array(length / 2))
    : null

  if (bytes) {
    for (let i = 0; i < bytes.length; i++) {
      result += HEX[bytes[i] >> 4] + HEX[bytes[i] & 0xf]
    }
  } else {
    for (let i = 0; i < length; i++) {
      result += HEX[Math.floor(Math.random() * 16)]
    }
  }
  return result
}

export function generateTraceId(): string {
  return randomHex(32)
}

export function generateSpanId(): string {
  return randomHex(16)
}

export function parseTraceparent(header: string): { traceId: string; spanId: string; sampled: boolean } | null {
  const match = /^00-([a-f0-9]{32})-([a-f0-9]{16})-([a-f0-9]{2})$/.exec(header)
  if (!match || /^0+$/.test(match[1]) || /^0+$/.test(match[2])) return null
  return { traceId: match[1], spanId: match[2], sampled: (Number.parseInt(match[3], 16) & 1) === 1 }
}

export function shouldSampleTrace(traceId: string, sampleRate: number): boolean {
  if (sampleRate >= 1) return true
  if (!(sampleRate > 0)) return false

  // Hash the full ID so the same trace makes the same decision in every process.
  let hash = 2166136261
  for (let i = 0; i < traceId.length; i++) {
    hash = Math.imul(hash ^ traceId.charCodeAt(i), 16777619)
  }
  return (hash >>> 0) / 0x100000000 < sampleRate
}

export function formatTraceparent(traceId: string, spanId: string, sampled = true): string {
  return `00-${traceId}-${spanId}-${sampled ? '01' : '00'}`
}

export function shortId(id: string): string {
  return id.slice(0, 8)
}

const TRACESTATE_KEY_RE = /^[a-z0-9_\-*/]+(?:@[a-z0-9_\-*/]+)?$/

export function parseTracestate(header: string | null | undefined): string | undefined {
  if (!header) return undefined
  const members = header.split(',').map((m) => m.trim()).filter(Boolean)
  if (members.length === 0) return undefined
  for (const member of members) {
    const eq = member.indexOf('=')
    if (eq <= 0 || eq === member.length - 1) return undefined
    if (!TRACESTATE_KEY_RE.test(member.slice(0, eq))) return undefined
  }
  return members.join(',')
}

export function formatTracestate(existing: string | null | undefined, member: string): string {
  const members = existing ? existing.split(',').map((m) => m.trim()).filter(Boolean) : []
  return [member, ...members].slice(0, 20).join(',')
}
