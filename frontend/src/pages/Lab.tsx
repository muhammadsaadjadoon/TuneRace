import { useEffect, useMemo, useState } from 'react'
import { Pause, Play, RotateCcw, StepForward } from 'lucide-react'
import { METHODS, num, ORDER, pct, type Method } from '../api'
import { believe } from '../gp'
import { Card, Key, Seg, useWidth } from '../parts/ui'

const HILLS: Record<string, [string, (x: number) => number]> = { one: ['One hill', (x) => Math.exp(-((x - 0.63) ** 2) / 0.022) * 0.9], many: ['Many hills', (x) => 0.42 + 0.3 * Math.sin(13 * x + 1) * (0.45 + x * 0.8) + 0.14 * Math.sin(31 * x)], trap: ['A hidden peak', (x) => 0.5 * Math.exp(-((x - 0.28) ** 2) / 0.03) + 0.92 * Math.exp(-((x - 0.845) ** 2) / 0.0022)] }
const N = 12, AT = Array.from({ length: 201 }, (_, i) => i / 200)
const dice = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }

/** All twelve places that a search visits, in order. */
export function visits(m: Method, f: (x: number) => number, seed: number): number[] {
  const d = dice(seed * 7919 + 17); d()
  if (m === 'grid') return Array.from({ length: N }, (_, i) => (i + 0.5) / N)
  const xs = Array.from({ length: m === 'random' ? N : 3 }, () => d())
  while (xs.length < N) { const g = believe(xs, xs.map(f), AT).gain; xs.push(AT[g.indexOf(Math.max(...g))]) }
  return xs
}

export default function Lab() {
  const [hill, setHill] = useState('many'), [m, setM] = useState<Method>('bayes'), [seed, setSeed] = useState(4), [k, setK] = useState(8), [on, setOn] = useState(false), [ref, w] = useWidth<HTMLDivElement>(900), f = HILLS[hill][1]
  const all = useMemo(() => Object.fromEntries(ORDER.map((q) => [q, visits(q, f, seed)])) as Record<Method, number[]>, [f, seed]), xs = all[m].slice(0, k), ys = xs.map(f), b = m === 'bayes' && xs.length > 1 ? believe(xs, ys, AT) : null, top = Math.max(...AT.map(f)), best = (q: Method) => Math.max(...all[q].slice(0, k).map(f)) / top
  useEffect(() => { if (!on) return; const t = setInterval(() => setK((v) => { if (v >= N) { setOn(false); return v } return v + 1 }), 750); return () => clearInterval(t) }, [on])
  const H = 380, E = 64, L = 14, x = (v: number) => L + v * (w - 2 * L), y = (v: number) => 18 + (1 - (Math.min(1.15, Math.max(-0.15, v)) + 0.15) / 1.3) * (H - 40), path = (v: number[]) => v.map((q, i) => `${i ? 'L' : 'M'}${x(AT[i]).toFixed(1)} ${y(q).toFixed(1)}`).join(''), gain = b ? Math.max(...b.gain, 1e-9) : 1, next = b && k < N ? all.bayes[k] : null
  return (
    <div className="stack">
      <Card title="Find the highest point with 12 tries" text="The thin line is the truth. A search cannot see it. It only learns the height where it looks." aside={<Seg value={m} options={ORDER.map((q) => [q, METHODS[q].short])} onPick={setM} name="Search" />}>
        <div ref={ref} className={`plot lab m-${m}`}><svg width={w} height={H + (b ? E : 0)} role="img" aria-label={`${METHODS[m].name} after ${k} tries has reached ${pct(best(m))} of the highest point.`}>
          {b && <path className="band" d={`${path(b.mean.map((q, i) => q + 1.64 * b.sd[i]))}${[...AT.keys()].reverse().map((i) => `L${x(AT[i]).toFixed(1)} ${y(b.mean[i] - 1.64 * b.sd[i]).toFixed(1)}`).join('')}Z`} />}<path className="truth" d={path(AT.map(f))} />{b && <path className="line" d={path(b.mean)} />}
          {xs.map((v, i) => <g key={i}><line x1={x(v)} x2={x(v)} y1={y(f(v))} y2={H - 14} className="stem" /><circle cx={x(v)} cy={y(f(v))} r={f(v) === Math.max(...ys) ? 9 : 6} className={`dot ${f(v) === Math.max(...ys) ? 'top' : ''}`} /><text x={x(v)} y={y(f(v)) - 14} textAnchor="middle">{i + 1}</text></g>)}
          {b && <g><path className="gain" d={`M${x(0)} ${H + E - 4}${AT.map((v, i) => `L${x(v).toFixed(1)} ${(H + E - 4 - (b.gain[i] / gain) * (E - 18)).toFixed(1)}`).join('')}L${x(1)} ${H + E - 4}Z`} /><text x={L} y={H + 8} className="axis">Expected improvement</text>{next !== null && <line x1={x(next)} x2={x(next)} y1={18} y2={H + E - 4} className="next" />}</g>}</svg></div>
        <div className="lab-bar"><button type="button" className="btn main" onClick={() => { if (!on && k >= N) setK(1); setOn(!on) }}>{on ? <Pause size={17} /> : <Play size={17} />}{on ? 'Pause' : 'Play'}</button><button type="button" className="btn" disabled={k >= N} onClick={() => { setOn(false); setK(k + 1) }}><StepForward size={17} />Next try</button><button type="button" className="btn" onClick={() => { setOn(false); setK(1); setSeed(seed + 1) }}><RotateCcw size={17} />New luck</button><span>{k} of {N} tries</span><label className="inline">Landscape<select value={hill} onChange={(e) => { setHill(e.target.value); setK(8); setOn(false) }}>{Object.entries(HILLS).map(([q, [s]]) => <option key={q} value={q}>{s}</option>)}</select></label></div></Card>
      <div className="grid wide-left"><Card title={`After ${k} ${k === 1 ? 'try' : 'tries'}`}><div className="lanes flat">{ORDER.map((q) => <div key={q} className={`lane m-${q}`}><strong>{METHODS[q].short}</strong><div className="track"><i style={{ width: pct(Math.max(0, best(q)), 1) }} /><b style={{ left: pct(Math.max(0, best(q)), 1) }} /></div><em>{pct(best(q))}</em></div>)}</div><p className="foot">Height of the best try, compared with the highest point.</p></Card>
        <Card title={<Key m={m} long />}><p>{{ grid: 'The places are fixed before the first try. If the peak lies between two of them, the grid never sees it.', random: 'Every try is independent. It cannot be fooled by a bad start, but it also learns nothing from a good one.', bayes: 'The line is its belief, the shaded area its doubt. It looks where the height could still beat the best one: near good places, and where it knows little.' }[m]}</p><p className="muted">Draw of luck {num(seed)}</p></Card></div>
    </div>
  )
}
