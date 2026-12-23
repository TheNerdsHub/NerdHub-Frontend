import { api } from './api'

export const taskLabels = {
  libraries: 'Steam library import',
  prices: 'Steam price update',
  metadata: 'Game detail refresh',
  wishlists: 'Steam wishlist sync',
  'steam-match-review': 'Auto-ignore games with no Steam matches',
} as const

export const frequencyLabels = { once: 'One time', hours: 'Every few hours', daily: 'Daily', weekly: 'Weekly' } as const

interface TaskOptions {
  kind: keyof typeof taskLabels
  steamIds?: string[]
  appIds?: number[]
  batchSize?: number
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
