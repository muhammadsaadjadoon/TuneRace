import { readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from '../App'
import { fine, low, ORDER, type FullRace, type LiveTrial, type Race, type Result, type User } from '../api'
import { believe, phi } from '../gp'
import { visits } from '../pages/Lab'
import { counts, tick, ticks } from '../parts/charts'
import { advice, bestOf, clock, needed, payoff, plan, winner } from '../words'

const r = JSON.parse(readFileSync('src/test/race.json', 'utf8')) as Result, m = r.methods
const user: User = { id: 1, name: 'Saad Jadoon', email: 's@example.com', role: '', avatar: null, guest: false, key: null, since: '2027-01-01T00:00:00Z' }
const by = <T,>(f: (k: (typeof ORDER)[number]) => T) => Object.fromEntries(ORDER.map((k) => [k, f(k)])) as Record<(typeof ORDER)[number], T>
const race: Race = { id: 'r1', name: 'Houses', file: 'houses.csv', status: 'done', progress: 100, step: 'Finished', model: 'Boosted trees', target: 'price_thousand', used: 0, created: '2027-01-01T10:00:00Z',
  summary: { target: r.target, model: r.model_label, metric: r.metric_label, task: r.task, budget: r.budget, runs: r.runs, trials: r.trials.length, guess: r.guess, best: r.best, reach: by((k) => m[k].curve.map((s) => s.reach)), area: by((k) => m[k].area), final: by((k) => m[k].final), needed: r.duel.needed, pool: r.duel.pool, wins: r.duel.wins, start: r.start.test, test: r.champion.test, against: r.champion.against, champion: r.champion.m, seconds: by((k) => m[k].seconds) } }
const full: FullRace = { ...race, setup: { target: r.target, model: 'boost', metric: 'rmse', time: null, leave: [], size: 'quick', ranges: {} }, result: r }
const delivery = { id: 3, race_id: 'r1', race: 'Houses', source: 'example', name: 'Test rows 1 to 400', rows: 400, info: { mean: 206.5, low: 30, high: 500, loss: 48.1, metric: 'RMSE' }, created: '2027-01-01T10:00:00Z' }
let me: User | null, sent: [string, string, unknown][], running: boolean

beforeEach(() => {
  me = user; sent = []; running = false
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} }); window.scrollTo = () => undefined
  vi.stubGlobal('fetch', async (url: string, o: RequestInit = {}) => {
    const method = o.method ?? 'GET', body = typeof o.body === 'string' ? JSON.parse(o.body) : undefined, reply = (v: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(v), { status })
    if (method !== 'GET') { sent.push([method, url, body]); expect((o.headers as Record<string, string>)['X-TuneRace']).toBe('1') }
    if (url === '/api/me') return reply({ user: me })
    if (url === '/api/auth/login') return reply({ detail: 'Email or password is not correct.' }, 401)
    if (url === '/api/auth/guest') { me = { ...user, guest: true }; return reply({ user: me }) }
    if (url.startsWith('/api/notices')) return method === 'POST' ? reply(null, 204) : reply([])
    if (url === '/api/options') return reply({ models: [{ id: 'boost', label: 'Boosted trees', params: r.params }], metrics: [{ id: 'rmse', label: 'RMSE', tasks: ['number'] }, { id: 'logloss', label: 'Log loss', tasks: ['binary'] }] })
    if (url === '/api/samples') return reply([{ id: 'houses', title: 'House prices', about: 'What is a house worth?', text: 'Districts.', rows: 20640, source: 'Real', metric: 'rmse', model: 'boost' }])
    if (url === '/api/datasets/sample/houses') return reply({ id: 'd1', name: 'houses.parquet', rows: 20640, columns: [{ name: 'rooms', kind: 'number', unique: 900, missing: 0, values: [], task: 'number' }, { name: 'price_thousand', kind: 'number', unique: 3000, missing: 0, values: [], task: 'number' }], preview: [['4', '206']], suggested: { target: 'price_thousand', time: null } }, 201)
    if (url === '/api/races') return method === 'POST' ? reply({ ...race, status: 'running' }, 201) : reply([running ? { ...race, status: 'running', progress: 40, summary: null } : race])
    if (url === '/api/races/r1') return reply(running ? { ...full, status: 'running', progress: 40, result: null } : full)
    if (url.startsWith('/api/races/r1/live')) { const n = Number(url.split('=')[1]); return reply({ status: 'running', progress: 40, step: '30 trials', trials: (r.trials as LiveTrial[]).slice(n, 30) }) }
    if (url === '/api/races/r1/stop') return reply(null, 204)
    if (url === '/api/races/r1/form') return reply([{ name: 'rooms', kind: 'number', value: 4, options: [] }])
    if (url === '/api/races/r1/one') return reply({ prediction: 231.5 })
    if (url === '/api/races/r1/example') return reply(delivery, 201)
    if (url === '/api/overview') return reply({ races: [race], deliveries: [delivery] })
    if (url.startsWith('/api/deliveries/3')) return reply({ ...delivery, target: 'price_thousand', columns: ['prediction', 'rooms'], rows_shown: [[231.5, '4']] })
    if (url.startsWith('/api/deliveries')) return reply([delivery])
    return reply({ detail: 'Not found' }, 404)
  })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)

test('the browser computes the same averages as the server', () => {
  expect(bestOf([3, 1, 2], 1)).toBeCloseTo(2); expect(bestOf([3, 1, 2], 2)).toBeCloseTo(4 / 3); expect(bestOf([3, 1, 2], 3)).toBeCloseTo(1)
  const pool = r.trials.filter((t) => t.m === 'random').map((t) => t.loss)
  for (const k of [1, 7, r.budget]) expect(bestOf(pool, k)).toBeCloseTo(m.random.curve[k - 1].mid, 3)
  const ps = plan(r, 1, 1, r.budget / 60)
  for (const p of ps) expect(p.loss).toBeCloseTo(m[p.m].final, 3)
  expect(clock(r, 'bayes').at(-1)!).toBeCloseTo(m.bayes.seconds, 1)
})

test('advice follows from time and computers', () => {
  expect(plan(r, 60, 4, 0.5)).toEqual([])
  expect(advice(plan(r, 60, 16, 3), r, 16)!.pick).toBe('random')
  const many = plan(r, 1, 1, 5); expect(many.every((p) => p.capped || p.trials <= r.duel.pool)).toBe(true)
  for (const w of [1, 2, 5]) for (const q of plan(r, 1, w, 0.3)) expect(q.reach).toBeLessThanOrEqual(1 + 1e-9)
})

test('the words on the pages follow from the numbers', () => {
  const w = winner(r); expect(m[w.lead].final).toBe(Math.min(...ORDER.map((k) => m[k].final)))
  const tie = winner({ ...r, duel: { ...r.duel, wins: 0.5 }, methods: { ...m, bayes: { ...m.bayes, final: 0 } } }); expect(tie.title).toBe('No search clearly won')
  expect(payoff({ ...r, champion: { ...r.champion, against: { gain: 1, low: 0.2, high: 2 } } }).good).toBe(true)
  expect(payoff({ ...r, champion: { ...r.champion, against: { gain: 1, low: -0.2, high: 2 } } }).title).toContain('just as good')
  expect(needed({ ...r, duel: { ...r.duel, needed: null } }).big).toMatch(/^>/)
  expect(low('RMSE')).toBe('RMSE'); expect(low('L2 penalty')).toBe('L2 penalty'); expect(low('Log loss')).toBe('log loss'); expect(low('1 − AUC')).toBe('1 − AUC')
})

test('axes have round steps', () => {
  expect(ticks(0, 1)).toEqual([0, 0.25, 0.5, 0.75, 1]); expect(counts(1, 16)).toEqual([1, 5, 10, 15]); expect(counts(1, 24).every(Number.isInteger)).toBe(true); expect(tick(80)).toBe('80'); expect(tick(0.25)).toBe('0.25')
})

test('the lab search learns', () => {
  expect(phi(0)).toBeCloseTo(0.5, 6); expect(phi(1.96)).toBeCloseTo(0.975, 4)
  const b = believe([0.2, 0.8], [1, 0], [0.2, 0.5]); expect(b.mean[0]).toBeCloseTo(1, 2); expect(b.sd[0]).toBeLessThan(b.sd[1] / 10)
  const f = (x: number) => Math.exp(-((x - 0.63) ** 2) / 0.022), best = (k: 'random' | 'bayes', s: number) => Math.max(...visits(k, f, s).map(f)), seeds = Array.from({ length: 20 }, (_, i) => i), mean = (k: 'random' | 'bayes') => seeds.reduce((a, s) => a + best(k, s), 0) / 20
  expect(mean('bayes')).toBeGreaterThan(0.98); expect(mean('bayes')).toBeGreaterThan(mean('random'))
})

test('signed out people see the sign-in form, and a wrong password says so', async () => {
  me = null; open('/')
  await userEvent.type(await screen.findByLabelText('Email'), 'a@example.com'); await userEvent.type(screen.getByLabelText('Password'), 'wrong'); await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect((await screen.findByRole('alert')).textContent).toContain('not correct')
  await userEvent.click(screen.getByRole('button', { name: 'Continue as a guest' })); await screen.findByText('Finished races')
})

test('every side tab opens its page', async () => {
  open('/races/r1'); await screen.findByText('The winning settings')
  const pages = screen.getByRole('navigation', { name: 'Race pages' })
  for (const [tab, text] of [['Convergence', 'Share of the possible gain'], ['Trials', 'All settings at once'], ['Settings map', /Share of the changes/], ['Production plan', 'Your situation'], ['Use the winner', 'Scored so far']] as [string, string | RegExp][]) { await userEvent.click(within(pages).getByRole('link', { name: new RegExp(`^${tab}`) })); await screen.findByText(text) }
  const main = screen.getByRole('navigation', { name: 'Main' })
  for (const t of ['Races', 'Deliveries', 'Search lab', 'Handbook', 'Account', 'Dashboard']) { await userEvent.click(within(main).getByRole('link', { name: t })); await screen.findByRole('heading', { level: 1, name: t }) }
})

test('a new race sends the chosen ranges', async () => {
  open('/new'); await userEvent.click(await screen.findByRole('button', { name: /What is a house worth/ }))
  fireEvent.change(await screen.findByLabelText('Learning rate, to'), { target: { value: '0.3' } }); await userEvent.click(screen.getByLabelText(/Normal/)); await userEvent.click(screen.getByRole('button', { name: 'Start the race' }))
  await waitFor(() => expect(sent.at(-1)).toEqual(['POST', '/api/races', { dataset_id: 'd1', name: 'House prices', target: 'price_thousand', time: null, leave: [], model: 'boost', metric: 'rmse', size: 'normal', ranges: { learning_rate: [0.005, 0.3] } }]))
})

test('a running race shows its trials and can be stopped', async () => {
  running = true; open('/races/r1'); await screen.findByText('The race is on')
  const best = Math.min(...r.trials.slice(0, 30).filter((t) => t.m === 'grid').map((t) => t.loss)); await waitFor(() => expect(screen.getAllByText(fine(best)).length).toBeGreaterThan(0))
  await userEvent.click(screen.getByRole('button', { name: 'Stop' })); await waitFor(() => expect(sent.at(-1)![1]).toBe('/api/races/r1/stop'))
})

test('the winner predicts one row', async () => {
  open('/races/r1/use'); await userEvent.click(await screen.findByRole('tab', { name: 'One row' })); await userEvent.click(await screen.findByRole('button', { name: 'Predict' })); await screen.findByText('231.5')
  expect(sent.at(-1)).toEqual(['POST', '/api/races/r1/one', { values: { rooms: 4 } }])
})
