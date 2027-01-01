import { useState } from 'react'
import { fine, low, METHODS, num, ORDER, pct, secs, type Result } from '../api'
import { clock } from '../words'
import { Climb, clockText, tick, type Line } from '../parts/charts'
import { Card, Key, Seg } from '../parts/ui'

export default function Convergence({ r }: { r: Result }) {
  const [by, setBy] = useState<'trials' | 'time'>('trials'), [as, setAs] = useState<'reach' | 'loss'>('reach'), f = r.methods, d = r.duel, turn = (l: number) => (as === 'loss' ? l : r.guess > r.best ? Math.max(0, (r.guess - l) / (r.guess - r.best)) : 1)
  const axis = as === 'reach' ? (v: number) => pct(v) : tick
  const times = Object.fromEntries(ORDER.map((m) => [m, clock(r, m)])) as Record<(typeof ORDER)[number], number[]>
  const lines: Line[] = ORDER.map((m) => ({ m, pts: f[m].curve.map((s, i) => ({ x: by === 'trials' ? i + 1 : times[m][i], mid: turn(s.mid), low: turn(s.low), high: turn(s.high) })) })), text = as === 'reach' ? (v: number) => pct(v) : fine, flat = lines.flatMap((l) => l.pts.map((p) => p.mid))
  return (
    <div className="stack">
      <Card title={as === 'reach' ? 'Share of the possible gain' : `Best ${low(r.metric_label)} so far`} text={as === 'reach' ? 'Higher is better. 0% is a typical random guess, 100% the best of all trials.' : 'Lower is better.'} aside={<div className="row"><Seg value={as} options={[['reach', 'Gain'], ['loss', r.metric_label]]} onPick={setAs} name="Height" /><Seg value={by} options={[['trials', 'By trials'], ['time', 'By computing time']]} onPick={setBy} name="Width" /></div>}>
        <Climb lines={lines} height={430} limits={as === 'reach' ? [0, 1] : [Math.min(...flat) - (Math.max(...flat) - Math.min(...flat)) * 0.06, Math.max(...flat)]} xName={by === 'trials' ? 'Trials' : 'Computing time of one run on one core'} xText={by === 'trials' ? (v) => num(v) : clockText} whole={by === 'trials'} yText={text} yAxis={axis} mark={as === 'reach' ? { y: 0.9, text: '90%' } : undefined} />
        <p className="foot">Grid and random: the exact average over every possible order of their trials, with the middle 80%. Bayesian: the average of {r.runs} runs, from the worst to the best. {r.budget > f.grid.trials && `The grid ends after ${f.grid.trials} trials, because no finer grid fits into ${r.budget}.`}</p></Card>
      <div className="grid three">{ORDER.map((m) => <Card key={m} className={`score m-${m}`}><Key m={m} long /><dl className="facts"><div><dt>80% of the gain after</dt><dd>{f[m].to80 ? `${f[m].to80} trials` : 'not reached'}</dd></div><div><dt>90% of the gain after</dt><dd>{f[m].to90 ? `${f[m].to90} trials` : 'not reached'}</dd></div><div><dt>Efficiency</dt><dd>{pct(f[m].area)}</dd></div><div><dt>One trial takes</dt><dd>{secs(f[m].sec)}</dd></div></dl></Card>)}</div>
      <div className="grid two"><Card title="Bayesian against random"><p>Each Bayesian run is compared with every random search of the same size that the {num(d.pool)} random trials allow.</p><div className="odds"><div><span>After {d.half} trials</span><div className="split"><i style={{ width: pct(d.wins_half, 1) }} /></div><b>{pct(d.wins_half)}</b></div><div><span>After {r.budget} trials</span><div className="split"><i style={{ width: pct(d.wins, 1) }} /></div><b>{pct(d.wins)}</b></div></div><p className="foot">How often the Bayesian search is ahead. 50% would be a draw.</p></Card>
        <Card title="Each run by itself" text={`Best ${low(r.metric_label)} at the end. The first ${r.first} trials of a Bayesian run are the same as in the random run.`}><table className="settings-list"><thead><tr><th scope="col">Run</th><th scope="col" className="r">{METHODS.random.short}</th><th scope="col" className="r">{METHODS.bayes.short}</th></tr></thead><tbody>{r.paths.bayes.map((b, i) => { const q = r.paths.random[i], x = b[b.length - 1], y = q[q.length - 1]; return <tr key={i}><th scope="row">{i + 1}</th><td className={`r ${y < x ? 'strong' : ''}`}>{fine(y)}</td><td className={`r ${x < y ? 'strong' : ''}`}>{fine(x)}</td></tr> })}</tbody></table></Card></div>
    </div>
  )
}
