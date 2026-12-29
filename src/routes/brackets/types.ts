export interface Layout {
  name: string
  size: number
  rounds: string[]
}

export interface Summary extends Layout {
  id: string
  template: boolean
  completed: number
  champion: string | null
  pickDeadline?: string | null
}

export interface Match {
  number: number
  round: number
  position: number
  first: string | null
  second: string | null
  firstFrom: number | null
  secondFrom: number | null
  winner: string | null
}

export interface Sheet {
  revision: number
  matches: Match[]
}

export interface Picks extends Sheet {
  migrationPending?: boolean
}

export interface Bracket extends Layout, Sheet {
  id: string
  teams: string[]
  discordEnabled: boolean
  pickDeadline?: string | null
  picksLocked: boolean
  corrections: {
    match: number
    revision: number
    at: string
    previous: string
    winner: string | null
    cleared: { match: number; winner: string }[]
  }[]
}

export interface Standing {
  name: string
  rank: number
  points: number
  picked: number
  mine: boolean
}

export function roundNames(size: number) {
  const count = Math.ceil(Math.log2(size))
  return Array.from({ length: count }, (_, i) => {
    const remaining = 2 ** (count - i)
    if (remaining === 2) return 'Final'
    if (remaining === 4) return 'Semifinals'
    if (remaining === 8) return 'Quarterfinals'
    return i === 0 && remaining > size ? 'Play-In' : `Round of ${remaining}`
  })
}
