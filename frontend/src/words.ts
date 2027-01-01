import { fine, low, METHODS, num, ORDER, pct, plural, secs, val, type Method, type Result } from './api'

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length

/** Who found the best settings, and could luck explain it? */
export function winner(r: Result): { lead: Method; sure: boolean; title: string; text: string } {
  const f = r.methods, lead = ORDER.reduce((a, b) => (f[b].final < f[a].final ? b : a)), d = r.duel, overGrid = mean(d.ends.map((e) => (e < f.grid.final ? 1 : e === f.grid.final ? 0.5 : 0)))
  const sure = lead === 'bayes' ? d.wins >= 0.8 && overGrid >= 0.8 : lead === 'random' ? 1 - d.wins >= 0.8 && 1 - d.grid_wins >= 0.8 : d.grid_wins >= 0.8 && 1 - overGrid >= 0.8
  const chance = `${lead === 'bayes' ? 'It' : 'Bayesian optimization'} beat a random search of the same size in ${pct(d.wins)} of all pairings.`
  if (!sure && lead === 'bayes' && d.wins >= 0.8) return { lead, sure, title: 'No search clearly won', text: `Bayesian optimization is clearly ahead of random search, but the grid came about as far.` }
  if (!sure) return { lead, sure, title: 'No search clearly won', text: `${METHODS[lead].name} is ahead, but luck could explain it. ${chance}` }
  return { lead, sure, title: `${METHODS[lead].name} won`, text: lead === 'grid' ? `Its levels happened to fit this problem. ${chance}` : chance }
}

export function needed(r: Result): { big: string; text: string } {
  const d = r.duel, n = d.needed
  if (n === null) return { big: `>${num(d.pool)}`, text: `random trials would be needed to match ${r.budget} Bayesian ones. All ${num(d.pool)} random trials of this race together did not get there.` }
  return { big: num(n), text: n > r.budget ? `random trials are needed to match ${r.budget} Bayesian ones.` : `random trials were enough to match ${r.budget} Bayesian ones.` }
}

export function payoff(r: Result): { good: boolean; title: string; text: string } {
  const a = r.champion.against, t = `${r.metric_label} on ${num(r.rows.test)} new rows: ${fine(r.champion.test)} with the winner, ${fine(r.start.test)} with the usual settings.`
  if (a.low > 0) return { good: true, title: `Tuning made the model ${pct(a.gain / r.start.test, a.gain / r.start.test < 0.1 ? 1 : 0)} better`, text: `${t} This is more than luck.` }
  if (a.high < 0) return { good: false, title: 'Keep the usual settings', text: `${t} The winner is worse, and this is more than luck.${r.rows.trial < r.rows.race ? ` Its settings were chosen with ${num(r.rows.trial)} rows, but the final model learned from ${num(r.rows.race)}. Race again with more rows for each trial.` : ''}` }
  return { good: false, title: 'The usual settings are just as good', text: `${t} The difference could be luck.` }
}

/** What a person should know before using the result. */
export function remarks(r: Result): string[] {
  const out: string[] = [], won = r.trials.find((t) => t.id === r.champion.trial)!, b = r.methods.bayes, share = b.think / b.seconds
  r.params.forEach((p, i) => { const end = won.u[i] < 0.5 ? p.whole && p.low === 1 : !p.log && p.high === 1; if (!end && (won.u[i] <= 0.03 || won.u[i] >= 0.97)) out.push(`${p.label}: the winner uses ${val(won.v[p.name])}, the ${won.u[i] < 0.5 ? 'smallest' : 'largest'} value that was allowed. The best value may be outside this range.`) })
  if (b.sec > 1.3 * r.methods.random.sec) out.push(`The Bayesian search liked slow settings. One of its trials took ${secs(b.sec)} on average, a random one ${secs(r.methods.random.sec)}. Compare them by time, too.`)
  out.push(`Choosing the next trial took the Bayesian search ${share < 0.01 ? 'less than 1%' : pct(share)} of its computing time.`)
  const worse = (r.champion.test - r.champion.loss) / r.champion.loss
  if (Math.abs(worse) > 0.05) out.push(`The race promised ${fine(r.champion.loss)}, the new rows gave ${fine(r.champion.test)}. ${worse > 0 ? (r.by_time ? 'The newest rows are harder than the older ones.' : 'The best of many trials always looks a little too good.') : 'The final model learned from more rows than each trial did, and luck plays a part.'}`)
  if (r.runs < 5) out.push(`The Bayesian search ran only ${r.runs} times. A thorough race gives a firmer answer.`)
  const broken = r.trials.filter((t) => t.broken).length
  if (broken) out.push(`${plural(broken, 'trial')} broke the model and counted as the worst result.`)
  return [...out, ...r.notes]
}

/** Exact chance of every sorted value to be the best of k draws without putting back. */
export function bestOf(pool: number[], k: number): number {
  const s = [...pool].sort((a, b) => a - b), n = s.length
  let rest = 1, sum = 0
  for (let i = 0; i <= n - k; i++) { sum += (rest * k) / (n - i) * s[i]; rest *= 1 - k / (n - i) }
  return sum
}

export interface Plan { m: Method; trials: number; reach: number; loss: number; capped: boolean }
/** What each search would reach with this time and these computers, read from the trials of the race. */
export function plan(r: Result, minutesPerTrial: number, workers: number, hours: number): Plan[] {
  const depth = Math.floor((hours * 60) / minutesPerTrial + 1e-9), all = depth * workers, reach = (l: number) => (r.guess > r.best ? Math.max(0, (r.guess - l) / (r.guess - r.best)) : 1)
  if (depth < 1) return []
  return ORDER.map((m) => {
    if (m === 'bayes') {
      const d = Math.min(depth, r.budget), w = Math.min(workers, r.runs), loss = bestOf(r.paths.bayes.map((p) => p[d - 1]), w)
      return { m, trials: all, loss, reach: reach(loss), capped: depth > r.budget || workers > r.runs }
    }
    const pool = r.trials.filter((t) => t.m === m).map((t) => t.loss), k = Math.min(all, pool.length), loss = bestOf(pool, k)
    return { m, trials: all, loss, reach: reach(loss), capped: all > pool.length }
  })
}

export function advice(ps: Plan[], r: Result, workers: number): { pick: Method; title: string; text: string } | null {
  if (!ps.length) return null
  const of = Object.fromEntries(ps.map((p) => [p.m, p])) as Record<Method, Plan>, b = of.bayes, s = of.random, best = ps.reduce((a, p) => (p.reach > a.reach ? p : a))
  if (b.trials / workers < r.first) return { pick: 'random', title: 'Random search', text: `One computer manages fewer than ${r.first} trials in this time. The Bayesian search needs that many before it starts to learn.` }
  if (b.reach - s.reach > 0.02) return { pick: 'bayes', title: workers > 1 ? `Bayesian optimization, ${workers} separate runs` : 'Bayesian optimization', text: `It reaches ${pct(b.reach)} of the possible gain, random search ${pct(s.reach)}.` }
  return { pick: 'random', title: 'Random search', text: `It reaches ${pct(s.reach)} of the possible gain, and the Bayesian search ${pct(b.reach)}. Random search is simpler, never waits for other trials, and can be stopped and continued at any time.${best.m === 'grid' && best.reach - s.reach > 0.02 ? ` The grid reaches ${pct(best.reach)} here, but only because its levels happen to fit. On another problem they may not.` : ''}` }
}

export const modelWord = (r: { model_label: string }) => low(r.model_label)

/** Average computing time until trial k. */
export function clock(r: Result, m: Method): number[] {
  const t = r.trials.filter((x) => x.m === m), runs = m === 'grid' ? 1 : r.runs
  if (m !== 'bayes') return r.methods[m].curve.map((_, i) => (i + 1) * r.methods[m].sec)
  let sum = 0
  return r.methods.bayes.curve.map((_, i) => (sum += t.filter((x) => x.i === i + 1).reduce((a, x) => a + x.sec + x.think, 0) / runs))
}
