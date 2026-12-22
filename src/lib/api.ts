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

function send(endpoint: string, options?: RequestInit) {
  const headers = new Headers(options?.headers)
  if (typeof options?.body === 'string') headers.set('Content-Type', 'application/json')
  return fetch(`${getApiRoot()}${endpoint}`, { ...options, headers })
}

async function requireSuccess(response: Response, endpoint: string, method: string) {
  if (response.ok) return
  if (response.status === 401 || response.headers.has('X-NerdHub-CSRF')) csrfToken = undefined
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

async function request<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const response = await send(endpoint, options)
  await requireSuccess(response, endpoint, options?.method ?? 'GET')
  return response.json()
}

export const api = {
  getSession,
  get: <T>(endpoint: string, signal?: AbortSignal) => request<T>(endpoint, { signal }),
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
  async postEmpty(endpoint: string, data?: unknown): Promise<void> {
    const response = await write(endpoint, { method: 'POST', body: JSON.stringify(data) })
    await requireSuccess(response, endpoint, 'POST')
  },
  async delete(endpoint: string): Promise<void> {
    const response = await write(endpoint, { method: 'DELETE' })
    await requireSuccess(response, endpoint, 'DELETE')
  },
}
