import { api } from './api'
import type { GameOffer } from './game-service'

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

const endpoint = '/api/wishlist-deals'
export const wishlist = {
  deals: (params: URLSearchParams, signal: AbortSignal) => api.get<DealPage>(endpoint + '?' + params, signal),
  read: (signal: AbortSignal) => api.get<PriceWatch>(endpoint + '/alerts', signal),
  save: (settings: PriceSettings) => api.put<PriceWatch>(endpoint + '/alerts', settings),
}
export function money(amount: number, currency: string) {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount / 100)
}

export function clock(minutes: number) {
  return [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, '0')).join(':')
}

export function minutes(time: string) {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}
