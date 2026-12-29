import { api, request } from '#lib/api'
import { observeRevision } from '#lib/catalog'
import type { GameOffer } from './game-service'
import { nextOfferExpiry } from '#lib/offer-expiry'

export interface WishlistDeal {
  appId: number
  name: string
  interested: string[]
  inCatalog: boolean
  syncedAt: string | null
  offers: { offer: GameOffer; compatible: boolean; fresh: boolean }[]
}
export interface DealPage {
  items: WishlistDeal[]
  total: number
  pageSize: number
  stores: string[]
  currency: string
  country: string
}
export interface PriceSettings {
  revision: number
  enabled: boolean
  discordDm: boolean
  discordLinkRevision: number | null
  timeZoneId: string
  country: string
  currency: string
  quietFrom: number | null
  quietUntil: number | null
  targets: { appId: number; name?: string | null; amount: number }[]
}
export interface PriceWatch {
  currentCountry: string
  currentCurrency: string
  settings: PriceSettings
  discord: {
    status: 'unavailable' | 'unlinked' | 'changed' | 'blocked' | 'retrying' | 'failed' | 'queued' | 'ready'
    accountSuffix: string | null
    lastSentAt: string | null
    subscribed: boolean
  }
  inbox: {
    appId: number
    name: string
    store: string
    country: string
    currency: string
    amount: number
    createdAt: string
    observedAt: string
    expiry: string | null
  }[]
}
export type SaveSettings = (settings: PriceSettings, onError?: (message: string) => void) => Promise<boolean>

const endpoint = '/api/wishlist-deals'
export const wishlist = {
  async deals(params: URLSearchParams, signal: AbortSignal) {
    let serverTime = NaN
    const page = await request<DealPage>(endpoint + '?' + params, { signal }, fetch, response => {
      if (!signal.aborted) observeRevision(response)
      serverTime = Date.parse(response.headers.get('Date') ?? '')
    })
    const expiries = page.items.flatMap(item => item.offers.map(row => row.offer.expiry))
    return { page, expiry: nextOfferExpiry(expiries, serverTime) }
  },
  read: (signal: AbortSignal) => api.get<PriceWatch>(endpoint + '/alerts', signal),
  save: (settings: PriceSettings) => api.put<PriceWatch>(endpoint + '/alerts', settings),
  disableDiscord: () => api.delete(endpoint + '/alerts/discord'),
}
export function money(amount: number, currency: string) {
  // Steam and targets use hundredths even when the currency normally rounds
  // to a whole unit. Keep a fractional target distinguishable from its neighbor.
  return new Intl.NumberFormat(undefined, { style: 'currency', currency,
    minimumFractionDigits: amount % 100 ? 2 : undefined }).format(amount / 100)
}

export function targetAmount(value: string) {
  // Use the entered digits directly. Number inputs can otherwise round very
  // small fractions into a valid step before the price reaches the API.
  const parts = /^(\d*)(?:\.(\d{1,2}))?$/.exec(value)
  if (!value || !parts) return null
  const hundredths = Number(parts[1] + (parts[2] ?? '').padEnd(2, '0'))
  return hundredths <= 100_000_000 ? hundredths : null
}

export function clock(minutes: number) {
  return [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, '0')).join(':')
}

export function minutes(time: string) {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}
