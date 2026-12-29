import { api } from './api'
import { matchSteamLabel } from './jobs'

export const taskLabels = {
  libraries: 'Steam Library Import',
  prices: 'Store Price Update',
  availability: 'Platform & Storefront Availability',
  'steam-igdb': matchSteamLabel,
  metadata: 'Game Detail Refresh',
  wishlists: 'Steam Wishlist Sync',
  'steam-match-review': 'Auto-Ignore Games with No Steam Matches',
} as const

export const frequencyLabels = { once: 'One Time', hours: 'Every Few Hours', daily: 'Daily', weekly: 'Weekly' } as const

interface TaskOptions {
  kind: keyof typeof taskLabels
  steamIds?: string[]
  appIds?: number[]
  batchSize?: number
  missingOnly?: boolean
  gameId?: string
}

export interface ScheduleRequest {
  task: TaskOptions
  frequency: keyof typeof frequencyLabels
  intervalHours?: number
  timeZoneId: string
  localRunAt: string
}

interface TaskProgress {
  phase: string
  progress: number
  message: string
}

export interface ScheduledTask {
  id: string
  task: TaskOptions
  frequency: keyof typeof frequencyLabels
  intervalHours: number | null
  timeZoneId: string
  enabled: boolean
  nextRunAt: string | null
  lastQueuedAt: string | null
  lastProgress: TaskProgress | null
}

const endpoint = '/api/scheduled-tasks'
const taskPath = (id: string) => `${endpoint}/${encodeURIComponent(id)}`

export const scheduledTasks = {
  list: (signal?: AbortSignal) => api.get<ScheduledTask[]>(endpoint, signal),
  create: (request: ScheduleRequest) => api.post<ScheduledTask>(endpoint, request),
  edit: (id: string, request: ScheduleRequest) => api.put<ScheduledTask>(taskPath(id), request),
  setEnabled: (id: string, enabled: boolean) => api.post<ScheduledTask>(`${taskPath(id)}/enabled`, { enabled }),
  delete: (id: string) => api.delete(taskPath(id)),
}
