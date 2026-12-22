import { getApiRoot } from './api'

const builtInSources = /^https:\/\/(?:[\w.-]+\.steamstatic\.com\/|steamcdn-a\.akamaihd\.net\/|images\.igdb\.com\/igdb\/image\/upload\/)/i

export function getProxyImageUrl(originalUrl: string): string {
  if (!originalUrl) return ''
  if (originalUrl.startsWith('/api/')) return `${getApiRoot()}${originalUrl}`
  if (!/^https?:\/\//i.test(originalUrl)) return originalUrl

  const proxyBase = ((typeof window === 'undefined' ? undefined : window.__IMGPROXY_URL__)
    ?? import.meta.env?.VITE_IMGPROXY_URL)?.replace(/\/+$/, '')

  if (!proxyBase || !URL.canParse(originalUrl) || (proxyBase === '/images' && !builtInSources.test(originalUrl))) {
    return originalUrl
  }

  const encoded = btoa(new URL(originalUrl).href)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

  return `${proxyBase}/unsafe/format:avif/${encoded}`
}
