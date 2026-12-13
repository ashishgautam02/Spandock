import type { IncomingMessage, ServerResponse } from 'node:http'
import { instrumentRequest } from './http'

type Request = IncomingMessage & { originalUrl?: string; path?: string; protocol?: string }
type NextFn = (err?: unknown) => void

export function expressMiddleware() {
  return function spandockMiddleware(req: Request, res: ServerResponse, next: NextFn): void {
    instrumentRequest(req, res, req.protocol ?? 'http', next, req.path ?? req.originalUrl ?? req.url)
  }
}
