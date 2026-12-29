export function getApiRoot() {
  const runtime = typeof window === 'undefined' ? undefined : window.__API_ROOT__
  return (runtime || import.meta.env?.VITE_API_ROOT || '').replace(/\/+$/, '')
}

export class HttpError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export interface PageResult<T> {
  items: T[]
  total: number | null
  unfilteredTotal?: number | null
  hasMore: boolean
}

type SessionData = { csrfToken: string | null }
let csrfToken: string | null | undefined
let loadingToken: Promise<SessionData> | undefined

async function getSession<T extends SessionData>(signal?: AbortSignal) {
  const session = await request<T>('/api/session', { signal })
  csrfToken = session.csrfToken
  return session
}

async function write(endpoint: string, options: RequestInit): Promise<Response> {
  if (csrfToken === undefined) {
    loadingToken ??= getSession().finally(() => { loadingToken = undefined })
    await loadingToken
  }
  const headers = new Headers(options.headers)
  if (csrfToken) headers.set('X-CSRF-TOKEN', csrfToken)
  return send(endpoint, { ...options, headers })
}

function send(endpoint: string, options?: RequestInit, fetcher = fetch) {
  const headers = new Headers(options?.headers)
  if (typeof options?.body === 'string') headers.set('Content-Type', 'application/json')
  return fetcher(`${getApiRoot()}${endpoint}`, { ...options, headers })
}

async function requireSuccess(response: Response, endpoint: string, method: string) {
  if (response.ok) return
  if (response.status === 401 || response.headers.has('X-NerdHub-CSRF')) csrfToken = undefined
  if (response.status === 401 && typeof window !== 'undefined') window.dispatchEvent?.(new Event('nerdhub:unauthorized'))
  const type = response.headers.get('content-type') ?? ''
  let message: string | undefined
  if (type.includes('json')) {
    const payload = await response.json().catch(() => undefined) as
      { detail?: string; title?: string; message?: string; errors?: Record<string, string[]> } | string | undefined
    message = typeof payload === 'string' ? payload : payload?.detail ?? payload?.message
      ?? Object.values(payload?.errors ?? {}).flat()[0] ?? payload?.title
  } else if (type.startsWith('text/plain')) {
    message = (await response.text()).slice(0, 300)
  }
  throw new HttpError(response.status, message || `${method} ${endpoint} failed (${response.status})`)
}

export async function request<T>(endpoint: string, options?: RequestInit, fetcher = fetch,
  received?: (response: Response) => void): Promise<T> {
  const response = await send(endpoint, options, fetcher)
  await requireSuccess(response, endpoint, options?.method ?? 'GET')
  received?.(response)
  return response.json()
}

export const api = {
  getSession,
  get: <T>(endpoint: string, signal?: AbortSignal) => request<T>(endpoint, { signal }),
  async conditional<T>(endpoint: string, tag?: string, signal?: AbortSignal) {
    const response = await send(endpoint, { signal, headers: tag ? { 'If-None-Match': tag } : {} })
    if (response.status === 304 && tag) return { data: null, tag }
    await requireSuccess(response, endpoint, 'GET')
    return { data: await response.json() as T, tag: response.headers.get('ETag') ?? undefined }
  },
  async post<T>(endpoint: string, data?: unknown): Promise<T> {
    const body = data instanceof FormData ? data : JSON.stringify(data)
    const response = await write(endpoint, { method: 'POST', body })
    await requireSuccess(response, endpoint, 'POST')
    return response.json()
  },
  async put<T>(endpoint: string, data: unknown): Promise<T> {
    const response = await write(endpoint, { method: 'PUT', body: JSON.stringify(data) })
    await requireSuccess(response, endpoint, 'PUT')
    return response.json()
  },
  async patch<T>(endpoint: string, data: unknown): Promise<T> {
    const response = await write(endpoint, { method: 'PATCH', body: JSON.stringify(data) })
    await requireSuccess(response, endpoint, 'PATCH')
    return response.json()
  },
  async postEmpty(endpoint: string, data?: unknown): Promise<void> {
    const response = await write(endpoint, { method: 'POST', body: JSON.stringify(data) })
    await requireSuccess(response, endpoint, 'POST')
  },
  async putEmpty(endpoint: string, data: unknown): Promise<void> {
    const response = await write(endpoint, { method: 'PUT', body: JSON.stringify(data) })
    await requireSuccess(response, endpoint, 'PUT')
  },
  async delete(endpoint: string): Promise<void> {
    const response = await write(endpoint, { method: 'DELETE' })
    await requireSuccess(response, endpoint, 'DELETE')
  },
}
