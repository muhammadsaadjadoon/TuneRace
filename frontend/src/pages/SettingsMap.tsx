import { useState } from 'react'
import { list, low, num, pct, val, type Result } from '../api'
import { Heat, Slice, Tried } from '../parts/charts'
import { Card } from '../parts/ui'

export default function SettingsMap({ r }: { r: Result }) {
  const s = r.maps.share, rank = r.params.map((_, j) => j).sort((a, b) => s[b] - s[a]), [j, setJ] = useState(rank[0]), most = Math.max(...s, 0.001), together = Math.max(0, 1 - s.reduce((a, b) => a + b, 0)), p = r.params[j], won = r.trials.find((t) => t.id === r.champion.trial)!, weak = rank.filter((k) => s[k] < 0.05)
  return (
    <div className="stack">
      <div className="grid wide-left"><Card title="What matters" text="Share of the changes in the result that each setting explains alone."><ul className="weights">{rank.map((k) => <li key={k}><button type="button" aria-pressed={k === j} onClick={() => setJ(k)}><span>{r.params[k].label}<small>{r.params[k].about}</small></span><i><b style={{ width: pct(s[k] / most, 1) }} /></i><em>{pct(s[k])}</em></button></li>)}</ul><p className="foot">{together > 0.02 && `${pct(together)} come from settings that work together. `}{weak.length > 0 && `${list(weak.map((k) => r.params[k].label))} hardly ${weak.length === 1 ? 'matters' : 'matter'} here.`} Learned from {num(r.trials.length)} trials by a small forest, so these are estimates.</p></Card>
        <Card title={p.label} text={`The winner uses ${val(won.v[p.name])}, usual is ${val(p.usual)}.`}><Slice r={r} j={j} /><p className="foot">Dots are trials, the line is the learned average, and the ring is the winner.</p></Card></div>
      <div className="grid two"><Card title={`${r.params[r.maps.pair[0]].label} and ${low(r.params[r.maps.pair[1]].label)}`} text={`Across: ${low(r.params[r.maps.pair[0]].label)}. Up: ${low(r.params[r.maps.pair[1]].label)}. Stronger colour is better.`}><Heat r={r} /></Card>
        <Card title={`Values that were tried: ${low(p.label)}`} text="One run of each search, from the smallest to the largest allowed value."><Tried r={r} j={j} /><p>{p.levels === 1 ? `The grid had no trials left for this setting and kept one value.` : `The grid tested only ${num(p.levels)} values of this setting, again and again.`} Random search almost never repeats a value. That helps when only a few settings matter.</p><div className="chips">{r.params.map((q, k) => <button key={q.name} type="button" aria-pressed={k === j} onClick={() => setJ(k)}>{q.label}</button>)}</div></Card></div>
    </div>
  )
}
