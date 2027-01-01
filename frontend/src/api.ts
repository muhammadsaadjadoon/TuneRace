export type Method = 'grid' | 'random' | 'bayes'
export type Task = 'binary' | 'classes' | 'number'
export interface User { id: number; name: string; email: string | null; role: string; avatar: string | null; guest: boolean; key: string | null; since: string }
export type Values = Record<string, number | string | null>
export interface Trial { id: number; m: Method; run: number; i: number; v: Values; u: number[]; loss: number; sd: number; sec: number; think: number; broken: boolean }
export interface LiveTrial { id: number; m: Method; run: number; i: number; v: Values; loss: number | null; sec: number }
export interface Step { mid: number; low: number; high: number; reach: number }
export interface Numbers { curve: Step[]; trials: number; final: number; reach: number; area: number; to80: number | null; to90: number | null; sec: number; think: number; seconds: number }
export interface Param { name: string; label: string; low: number; high: number; log: boolean; whole: boolean; about: string; levels: number; usual: number | string | null }
export interface Gain { gain: number; low: number; high: number }
export interface Result {
  target: string; task: Task; classes: string[]; metric: string; metric_label: string; model: string; model_label: string; time: string | null; by_time: boolean; rows: { race: number; trial: number; test: number }; inputs: number; budget: number; runs: number; first: number
  params: Param[]; trials: Trial[]; guess: number; best: number; methods: Record<Method, Numbers>; paths: Record<'random' | 'bayes', number[][]>
  duel: { wins: number; wins_half: number; half: number; needed: number | null; pool: number; grid_wins: number; ends: number[] }
  start: { loss: number; test: number; v: Values }; tests: Record<Method, { trial: number; run: number; promised: number; test: number }[]>; champion: { trial: number; m: Method; v: Values; loss: number; test: number; against: Gain }
  maps: { share: number[]; steps: number[][]; lines: number[][]; pair: [number, number]; ticks: [number[], number[]]; heat: number[][] }; notes: string[]
}
export interface Summary { target: string; model: string; metric: string; task: Task; budget: number; runs: number; trials: number; guess: number; best: number; reach: Record<Method, number[]>; area: Record<Method, number>; final: Record<Method, number>; needed: number | null; pool: number; wins: number; start: number; test: number; against: Gain; champion: Method; seconds: Record<Method, number> }
export interface Race { id: string; name: string; file: string; status: 'running' | 'done' | 'failed'; progress: number; step: string; summary: Summary | null; model: string; target: string; used: number; created: string }
export interface Setup { target: string; model: string; metric: string; time: string | null; leave: string[]; size: Size; ranges: Record<string, [number, number]> }
export interface FullRace extends Race { setup: Setup; result: Result | null }
export type Size = 'quick' | 'normal' | 'thorough'
export interface Column { name: string; kind: 'date' | 'text' | 'number'; unique: number; missing: number; values: { value: string; count: number; share: number }[]; task: Task | null }
export interface Dataset { id: string; name: string; rows: number; columns: Column[]; preview: (string | null)[][]; suggested: { target: string | null; time: string | null } }
export interface Sample { id: string; title: string; about: string; text: string; rows: number; source: string; metric: string; model: string }
export interface Options { models: { id: string; label: string; params: Omit<Param, 'levels' | 'usual'>[] }[]; metrics: { id: string; label: string; tasks: Task[] }[] }
export interface Delivery { id: number; race_id: string; race: string; source: 'file' | 'example' | 'api'; name: string; rows: number; info: { loss?: number; known?: number; metric?: string; mean?: number; low?: number; high?: number; counts?: Record<string, number> }; created: string }
export interface FullDelivery extends Delivery { target: string; columns: string[]; rows_shown: (string | number | null)[][] }
export interface Notice { id: number; race_id: string | null; race: string | null; kind: 'done' | 'failed'; text: string; seen: boolean; created: string }
export interface Field { name: string; kind: 'number' | 'text'; value: string | number; options: string[] }

export class ApiError extends Error {
  readonly status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let r: Response
  const form = body instanceof FormData
  try {
    r = await fetch(path, { method, credentials: 'same-origin', headers: { 'X-TuneRace': '1', ...(body && !form ? { 'Content-Type': 'application/json' } : {}) }, body: form ? body : body ? JSON.stringify(body) : undefined })
  } catch { throw new ApiError('TuneRace is not answering. Check that the program is still running.', 0) }
  if (r.status === 204) return undefined as T
  const data = await r.json().catch(() => null)
  if (!r.ok) {
    if (r.status === 401 && !path.startsWith('/api/auth')) window.dispatchEvent(new Event('tunerace-signed-out'))
    const d = data?.detail
    throw new ApiError(typeof d === 'string' ? d : Array.isArray(d) ? String(d[0]?.msg ?? '').replace(/^Value error, /, '') || 'Check your entries.' : 'Something went wrong. Try again.', r.status)
  }
  return data as T
}
const file = (f: File) => { const d = new FormData(); d.append('file', f); return d }

export const api = {
  me: () => call<{ user: User | null }>('/api/me'),
  register: (b: { name: string; email: string; password: string }) => call<{ user: User }>('/api/auth/register', 'POST', b),
  login: (b: { email: string; password: string }) => call<{ user: User }>('/api/auth/login', 'POST', b),
  guest: () => call<{ user: User }>('/api/auth/guest', 'POST'),
  logout: () => call<void>('/api/auth/logout', 'POST'),
  profile: (b: { name?: string; role?: string; avatar?: string }) => call<{ user: User }>('/api/me', 'PATCH', b),
  password: (b: { current: string; new: string }) => call<void>('/api/me/password', 'POST', b),
  remove: (password: string) => call<void>('/api/me/delete', 'POST', { password }),
  key: () => call<{ key: string; user: User }>('/api/me/key', 'POST'),
  dropKey: () => call<{ user: User }>('/api/me/key', 'DELETE'),
  samples: () => call<Sample[]>('/api/samples'),
  options: () => call<Options>('/api/options'),
  sample: (id: string) => call<Dataset>(`/api/datasets/sample/${id}`, 'POST'),
  upload: (f: File) => call<Dataset>('/api/datasets', 'POST', file(f)),
  races: () => call<Race[]>('/api/races'),
  race: (id: string) => call<FullRace>(`/api/races/${id}`),
  live: (id: string, after: number) => call<{ status: Race['status']; progress: number; step: string; trials: LiveTrial[] }>(`/api/races/${id}/live?after=${after}`),
  create: (b: Setup & { dataset_id: string; name: string }) => call<Race>('/api/races', 'POST', b),
  rename: (id: string, name: string) => call<Race>(`/api/races/${id}`, 'PATCH', { name }),
  stop: (id: string) => call<void>(`/api/races/${id}/stop`, 'POST'),
  rerun: (id: string) => call<Race>(`/api/races/${id}/rerun`, 'POST'),
  deleteRace: (id: string) => call<void>(`/api/races/${id}`, 'DELETE'),
  overview: () => call<{ races: Race[]; deliveries: Delivery[] }>('/api/overview'),
  notices: () => call<Notice[]>('/api/notices'),
  seen: () => call<void>('/api/notices/seen', 'POST'),
  deliveries: (race = '') => call<Delivery[]>(`/api/deliveries${race ? `?race=${race}` : ''}`),
  delivery: (id: number, skip = 0) => call<FullDelivery>(`/api/deliveries/${id}?skip=${skip}`),
  deleteDelivery: (id: number) => call<void>(`/api/deliveries/${id}`, 'DELETE'),
  score: (id: string, f: File) => call<Delivery>(`/api/races/${id}/score`, 'POST', file(f)),
  example: (id: string) => call<Delivery>(`/api/races/${id}/example`, 'POST'),
  form: (id: string) => call<Field[]>(`/api/races/${id}/form`),
  one: (id: string, values: Values) => call<Record<string, string | number>>(`/api/races/${id}/one`, 'POST', { values }),
}

export const ORDER: Method[] = ['grid', 'random', 'bayes']
export const METHODS: Record<Method, { name: string; short: string; what: string }> = {
  grid: { name: 'Grid search', short: 'Grid', what: 'Tries every combination of a few fixed levels.' },
  random: { name: 'Random search', short: 'Random', what: 'Draws every setting by chance from its whole range.' },
  bayes: { name: 'Bayesian optimization', short: 'Bayesian', what: 'Learns from all earlier trials where the next one is most promising.' },
}
export const num = (v: number, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
export const pct = (v: number, d = 0) => `${num(v * 100, d)}%`
/** A loss with a sensible number of digits for its size. */
export const fine = (v: number) => num(v, Math.abs(v) >= 1000 ? 0 : Math.abs(v) >= 100 ? 1 : Math.abs(v) >= 10 ? 2 : 4)
/** The value of a setting. */
export const val = (v: number | string | null | undefined) => (v === null || v === undefined ? 'no limit' : typeof v === 'string' ? v : v !== 0 && Math.abs(v) < 0.001 ? v.toExponential(1) : Number(v.toPrecision(3)).toLocaleString('en-US', { maximumFractionDigits: 6 }))
export const secs = (s: number) => (s < 1 ? `${num(s, 2)} s` : s < 90 ? `${num(s, s < 10 ? 1 : 0)} s` : s < 5400 ? `${num(s / 60, 1)} min` : `${num(s / 3600, 1)} h`)
export const day = (s: string) => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
export function ago(s: string) {
  const m = (Date.now() - new Date(s).getTime()) / 60000
  return m < 1 ? 'just now' : m < 60 ? `${Math.floor(m)} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : day(s)
}
/** A label inside a sentence. Short forms such as RMSE and L2 keep their capitals. */
export const low = (s: string) => (/^(.?[A-Z0-9]{2}|1 )/.test(s) ? s : s[0].toLowerCase() + s.slice(1))
export const list = (v: string[]) => (v.length < 2 ? v.join('') : `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}`)
export const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`
export const nice = (s: string) => s.replaceAll('_', ' ')
