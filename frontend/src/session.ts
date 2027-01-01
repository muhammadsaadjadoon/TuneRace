import { createContext, useContext } from 'react'
import type { Race, User } from './api'

export interface Session {
  user: User | null
  setUser: (u: User | null) => void
  toast: (text: string, bad?: boolean) => void
  dark: boolean
  setDark: (on: boolean) => void
  races: Race[]
  refresh: () => void
}
export const SessionContext = createContext<Session | null>(null)
export function useSession(): Session {
  const s = useContext(SessionContext)
  if (!s) throw new Error('useSession must be used inside the app')
  return s
}
