import { endSpan, formatTraceparent, type Span } from '@spandock/core'
import { startClientSpan } from '../span'
import { getTransport, getClientConfig } from '../config'
import { canPropagateTrace, extractPath, isCollectorUrl } from './http-url'

type Headers = Record<string, unknown> & {
  has?: (name: string) => boolean
  set?: (name: string, value: string) => void
}

interface RequestConfig {
  method?: string
  url?: string
  baseURL?: string
  allowAbsoluteUrls?: boolean
  headers?: Headers
  _spandockSpan?: Span
}

interface AxiosResult {
  config?: RequestConfig
  status?: number
}

interface AxiosInstance {
  interceptors?: {
    request?: { use: (callback: (config: RequestConfig) => RequestConfig) => void }
    response?: { use: (onResponse: (response: AxiosResult) => AxiosResult, onError: (error: unknown) => never) => void }
  }
  create?: (...args: unknown[]) => AxiosInstance
}

let patched = false

export function patchAxios(): void {
  if (patched) return
  patched = true

  try {
    const axios: AxiosInstance = require('axios')
    patchAxiosInstance(axios)

    const originalCreate = axios.create
    if (originalCreate) {
      axios.create = function patchedCreate(...args: unknown[]) {
        const instance = originalCreate.apply(this, args)
        patchAxiosInstance(instance)
        return instance
      }
    }
  } catch {}
}

function patchAxiosInstance(instance: AxiosInstance): void {
  const { request, response } = instance.interceptors ?? {}
  if (!request || !response) return

  request.use(config => {
    const spandockConfig = getClientConfig()
    if (!spandockConfig?.enabled) return config

    const path = config.url ?? '/'
    const absolute = /^([a-z][a-z\d+.-]*:)?\/\//i.test(path)
    const url = config.baseURL && (!absolute || config.allowAbsoluteUrls === false)
      ? `${config.baseURL.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
      : path

    if (isCollectorUrl(url, spandockConfig.collectorUrl)) return config

    const method = (config.method ?? 'GET').toUpperCase()
    const span = startClientSpan({
      operationName: `${method} ${extractPath(url)}`,
      kind: 'client',
      serviceType: 'external',
      attributes: {
        'http.method': method,
        'http.url': url,
        'component': 'axios',
        ...(config.baseURL ? { 'http.base_url': config.baseURL } : {}),
      },
    })

    if (canPropagateTrace(url, spandockConfig.tracePropagationOrigins)) {
      const headers = config.headers ?? (config.headers = {})
      const hasTraceparent = typeof headers.has === 'function'
        ? headers.has('traceparent')
        : Object.keys(headers).some(name => name.toLowerCase() === 'traceparent')
      if (!hasTraceparent) {
        const traceparent = formatTraceparent(span.traceId, span.spanId, span.sampled)
        if (typeof headers.set === 'function') headers.set('traceparent', traceparent)
        else headers.traceparent = traceparent
      }
    }
    config._spandockSpan = span
    return config
  })

  response.use(
    result => {
      const span = result.config?._spandockSpan
      if (span) {
        span.attributes['http.status_code'] = result.status ?? 0
        endSpan(span, (result.status ?? 200) < 400 ? 'ok' : 'error')
        getTransport()?.add(span)
      }
      return result
    },
    error => {
      const failure = error as { config?: RequestConfig; response?: AxiosResult; message?: string } | null | undefined
      const span = failure?.config?._spandockSpan
      if (span) {
        if (failure?.response?.status) span.attributes['http.status_code'] = failure.response.status
        endSpan(span, 'error', failure?.message ?? 'Axios request failed')
        getTransport()?.add(span)
      }
      throw error
    },
  )
}
