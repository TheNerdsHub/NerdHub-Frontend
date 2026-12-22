import { getApiRoot } from './api'

export function getProxyImageUrl(originalUrl: string): string {
  if (!originalUrl) return ''
  if (originalUrl.startsWith('/api/')) return `${getApiRoot()}${originalUrl}`
  if (!/^https?:\/\//i.test(originalUrl)) return originalUrl

  const proxyBase = (typeof window === 'undefined' ? undefined : window.__IMGPROXY_URL__)
    || import.meta.env.VITE_IMGPROXY_URL

  // Without a configured proxy, serve the original URL directly
  if (!proxyBase) {
    return originalUrl
  }

  const encoded = btoa(originalUrl)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

  return `${proxyBase}/unsafe/format:avif/${encoded}`
}
