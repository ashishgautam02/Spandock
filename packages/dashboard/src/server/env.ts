export function readEnv(name: string): string | undefined {
  const legacyName = name.replace(/^SPANDOCK_/, 'FLUXORY_')
  return process.env[name] ?? process.env[legacyName]
}
