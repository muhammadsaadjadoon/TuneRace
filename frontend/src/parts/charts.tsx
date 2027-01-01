import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { fine, METHODS, num, ORDER, pct, secs, val, type LiveTrial, type Method, type Result, type Trial } from '../api'
import { useWidth } from './ui'

/** Round axis steps that cover a range. */
export function ticks(a: number, b: number, n = 4): number[] {
  const raw = (b - a || Math.abs(a) || 1) / n, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= raw)!
  const out = []; for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + s * 1e-9; v += s) out.push(Number(v.toPrecision(12)))
  return out
}
const spread = <T extends { y: number }>(list: T[], gap: number, bottom: number): T[] => {
  const s = [...list].sort((a, b) => a.y - b.y)
  for (let i = 1; i < s.length; i++) s[i].y = Math.max(s[i].y, s[i - 1].y + gap)
  if (s.length) s[s.length - 1].y = Math.min(s[s.length - 1].y, bottom)
  for (let i = s.length - 2; i >= 0; i--) s[i].y = Math.min(s[i].y, s[i + 1].y - gap)
  return s
}

export interface Line { m: Method; pts: { x: number; mid: number; low?: number; high?: number }[] }
/** Lines with their ranges. Names stand at the ends, and the pointer reads all lines at once. */
export function Climb({ lines, height = 380, xName, xText, yText, yAxis = yText, limits, mark, whole = false }: { lines: Line[]; height?: number; xName: string; xText: (v: number) => string; yText: (v: number) => string; yAxis?: (v: number) => string; whole?: boolean; limits?: [number, number]; mark?: { y: number; text: string } }) {
  const [ref, w] = useWidth<HTMLDivElement>(720), [hit, setHit] = useState<number | null>(null), L = 62, R = w < 520 ? 14 : 92, T = 14, B = 46, all = lines.flatMap((l) => l.pts.flatMap((p) => [p.low ?? p.mid, p.high ?? p.mid])), x1 = Math.max(...lines.flatMap((l) => l.pts.map((p) => p.x))), x0 = Math.min(...lines.flatMap((l) => l.pts.map((p) => p.x)))
  const [lo, hi] = limits ?? [Math.min(...all), Math.max(...all)], x = (v: number) => L + ((v - x0) / (x1 - x0 || 1)) * (w - L - R), y = (v: number) => { const q = (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo || 1); return T + (1 - q) * (height - T - B) }
  const at = (l: Line, v: number) => { const f = l.pts.filter((p) => p.x <= v + 1e-9); return f[f.length - 1] }
  const path = (p: Line['pts'], k: 'mid' | 'low' | 'high') => p.map((q, i) => `${i ? `L${x(q.x)} ` : `M${x(q.x)} `}${y(q[k] ?? q.mid)}`).join('')
  const ends = spread(lines.map((l) => ({ m: l.m, x: x(l.pts[l.pts.length - 1].x), y: y(l.pts[l.pts.length - 1].mid) })), 18, height - B)
  const move = (e: React.PointerEvent<SVGSVGElement>) => { const q = e.clientX - e.currentTarget.getBoundingClientRect().left, v = x0 + ((q - L) / (w - L - R)) * (x1 - x0), known = [...new Set(lines.flatMap((l) => l.pts.map((p) => p.x)))]; setHit(known.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a))) }
  return (
    <div ref={ref} className="plot"><svg width={w} height={height} role="img" aria-label={`${xName}. ${lines.map((l) => `${METHODS[l.m].name} ends at ${yText(l.pts[l.pts.length - 1].mid)}`).join(', ')}`} onPointerMove={move} onPointerLeave={() => setHit(null)}>
      {ticks(lo, hi).map((v) => <g key={v}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} className="rule" /><text x={L - 10} y={y(v) + 4} textAnchor="end">{yAxis(v)}</text></g>)}
      {(whole ? counts(x0, x1, w < 520 ? 4 : 8) : ticks(x0, x1, w < 520 ? 3 : 6)).map((v) => <text key={v} x={x(v)} y={height - B + 20} textAnchor="middle">{xText(v)}</text>)}<text x={(L + w - R) / 2} y={height - 5} textAnchor="middle" className="axis">{xName}</text>
      {mark && <g><line x1={L} x2={w - R} y1={y(mark.y)} y2={y(mark.y)} className="mark" /><text x={L + 6} y={y(mark.y) - 7} className="axis">{mark.text}</text></g>}
      {lines.map((l) => l.pts[0].low !== undefined && <path key={l.m} className={`band m-${l.m}`} d={`${path(l.pts, 'high')}${path([...l.pts].reverse(), 'low').replace('M', 'L')}Z`} />)}
      {lines.map((l) => <path key={l.m} className={`line m-${l.m}`} d={path(l.pts, 'mid')} />)}
      {ends.map((e) => <g key={e.m}>{R > 20 && <text x={w - R + 12} y={e.y + 4} className={`name m-${e.m}`}>{METHODS[e.m].short}</text>}</g>)}{lines.map((l) => { const e = l.pts[l.pts.length - 1]; return <circle key={l.m} cx={x(e.x)} cy={y(e.mid)} r={5} className={`dot m-${l.m}`} /> })}
      {hit !== null && <><line x1={x(hit)} x2={x(hit)} y1={T} y2={height - B} className="cursor" />{lines.map((l) => { const p = at(l, hit); return p && <circle key={l.m} cx={x(hit)} cy={y(p.mid)} r={5} className={`dot m-${l.m}`} /> })}</>}</svg>
      {hit !== null && <div className={`tip ${x(hit) > w * 0.55 ? 'left' : ''}`} style={{ left: x(hit), top: T + 60 }}><b>{xText(hit)}</b>{lines.map((l) => { const p = at(l, hit); return p && <span key={l.m} className={`key m-${l.m}`}><i />{METHODS[l.m].short}<em>{yText(p.mid)}</em></span> })}</div>}</div>
  )
}

/** The race itself: how much of the possible gain each search has after k trials. */
export function Lanes({ reach, budget, labels }: { reach: Record<Method, number[]>; budget: number; labels?: Partial<Record<Method, string>> }) {
  const [k, setK] = useState(budget), [on, setOn] = useState(false), timer = useRef(0)
  useEffect(() => { if (!on) return; timer.current = window.setInterval(() => setK((v) => { if (v >= budget) { setOn(false); return v } return v + 1 }), Math.max(90, 3200 / budget)); return () => clearInterval(timer.current) }, [on, budget])
  const at = (m: Method) => reach[m][Math.min(k, reach[m].length) - 1] ?? 0
  return (
    <div className="lanes"><div className="lane-head" aria-hidden><span>Random guess</span><span>Best found by anyone</span></div>
      {ORDER.map((m) => <div key={m} className={`lane m-${m}`}><strong>{METHODS[m].short}</strong><div className="track" role="img" aria-label={`${METHODS[m].name}: ${pct(at(m))} of the possible gain after ${k} trials`}>{[25, 50, 75].map((t) => <s key={t} style={{ left: `${t}%` }} />)}<i style={{ width: pct(Math.min(1, at(m)), 2) }} /><b style={{ left: pct(Math.min(1, at(m)), 2) }} /></div><em>{pct(at(m))}</em>{labels?.[m] && <small>{labels[m]}</small>}</div>)}
      <div className="lane-foot"><button type="button" className="btn square" aria-label={on ? 'Pause' : 'Play the race'} onClick={() => { if (!on && k >= budget) setK(1); setOn(!on) }}>{on ? <Pause size={18} /> : <Play size={18} />}</button><input type="range" min={1} max={budget} value={k} aria-label="Number of trials" style={{ '--v': pct((k - 1) / (budget - 1 || 1)) } as React.CSSProperties} onChange={(e) => { setOn(false); setK(Number(e.target.value)) }} /><output>after {k} {k === 1 ? 'trial' : 'trials'}</output></div></div>
  )
}

export function Mini({ reach }: { reach: Record<Method, number[]> }) {
  const n = Math.max(...ORDER.map((m) => reach[m].length)), p = (v: number[]) => v.map((q, i) => `${i ? 'L' : 'M'}${3 + (i / (n - 1)) * 90} ${41 - Math.min(1, q) * 36}`).join('')
  return <svg className="mini" viewBox="0 0 96 44" aria-hidden>{ORDER.map((m) => <path key={m} d={p(reach[m])} className={`line m-${m}`} />)}</svg>
}

/** Every trial as a dot: when it happened and how good it was. */
export function Dots({ trials, height = 320, pick, onPick, total }: { trials: (LiveTrial | Trial)[]; height?: number; pick?: number; onPick?: (id: number) => void; total?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>(720), [hit, setHit] = useState<number | null>(null), good = trials.filter((t) => t.loss !== null) as Trial[], L = 62, R = 14, T = 12, B = 44
  const s = good.map((t) => t.loss).sort((a, b) => a - b), lo = s[0] ?? 0, q3 = s[Math.floor(s.length * 0.9)] ?? 1, hi = s.length > 12 ? q3 + (q3 - lo) * 0.25 : s[s.length - 1] ?? 1, n = Math.max(total ?? 0, ...trials.map((t) => t.id), 2), x = (i: number) => L + ((i - 1) / (n - 1)) * (w - L - R), y = (v: number) => T + (1 - (Math.min(v, hi) - lo) / (hi - lo || 1)) * (height - T - B)
  let best = Infinity; const line = [...good].sort((a, b) => a.id - b.id).filter((t) => t.loss < best && ((best = t.loss), true)), h = good.find((t) => t.id === hit)
  return (
    <div ref={ref} className="plot"><svg width={w} height={height} role="img" aria-label={`${good.length} trials, the best has ${s.length ? fine(lo) : 'no result yet'}`} onPointerLeave={() => setHit(null)}>
      {s.length > 1 && ticks(lo, hi, 3).map((v) => <g key={v}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} className="rule" /><text x={L - 10} y={y(v) + 4} textAnchor="end">{tick(v)}</text></g>)}<text x={(L + w - R) / 2} y={height - 6} textAnchor="middle" className="axis">Trials in the order they finished</text>{counts(1, n, w < 520 ? 4 : 7).map((v) => <text key={v} x={x(v)} y={height - B + 20} textAnchor="middle">{num(v)}</text>)}
      {line.length > 0 && <path className="best" d={line.map((t, i) => `${i ? `H${x(t.id)}V` : `M${x(t.id)} `}${y(t.loss)}`).join('') + `H${x(Math.max(...trials.map((t) => t.id)))}`} />}
      {good.map((t) => <circle key={t.id} cx={x(t.id)} cy={y(t.loss)} r={t.id === pick ? 8 : 4.5} className={`dot m-${t.m} ${t.id === pick ? 'chosen' : ''} ${t.loss > hi ? 'far' : ''}`} onPointerEnter={() => setHit(t.id)} onClick={() => onPick?.(t.id)} />)}</svg>
      {h && <div className={`tip ${x(h.id) > w * 0.6 ? 'left' : ''}`} style={{ left: x(h.id), top: y(h.loss) }}><b>{fine(h.loss)}</b><span>{METHODS[h.m].name}, trial {h.i}{h.m !== 'grid' && `, run ${h.run + 1}`}</span>{Object.entries(h.v).map(([k, v]) => <span key={k}>{k}<em>{val(v)}</em></span>)}</div>}</div>
  )
}

/** One setting against the loss: every trial, and the shape that was learned from all of them. */
export function Slice({ r, j, height = 250 }: { r: Result; j: number; height?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>(420), p = r.params[j], L = 56, R = 12, T = 10, B = 30, s = r.trials.map((t) => t.loss).sort((a, b) => a - b), lo = s[0], top = s[Math.floor(s.length * 0.85)], hi = top + (top - lo) * 0.1, x = (u: number) => L + u * (w - L - R), y = (v: number) => T + (1 - (Math.min(v, hi) - lo) / (hi - lo || 1)) * (height - T - B), won = r.trials.find((t) => t.id === r.champion.trial)!, place = w < 420 ? [0, 10, 20] : [0, 5, 10, 15, 20]
  return <div ref={ref} className="plot"><svg width={w} height={height} role="img" aria-label={`${p.label}: the learned loss goes from ${fine(r.maps.lines[j][0])} at ${val(p.low)} to ${fine(r.maps.lines[j][20])} at ${val(p.high)}. The winner uses ${val(won.v[p.name])}.`}>{ticks(lo, hi, 3).map((v) => <g key={v}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} className="rule" /><text x={L - 8} y={y(v) + 4} textAnchor="end">{tick(v)}</text></g>)}{place.map((i) => <text key={i} x={x(i / 20)} y={height - 8} textAnchor={i === 0 ? 'start' : i === 20 ? 'end' : 'middle'}>{val(r.maps.steps[j][i])}</text>)}
    {r.trials.map((t) => <circle key={t.id} cx={x(t.u[j])} cy={y(t.loss)} r={3.2} className={`dot quiet m-${t.m}`} />)}<path className="shape" d={r.maps.lines[j].map((v, i) => `${i ? 'L' : 'M'}${x(i / 20)} ${y(v)}`).join('')} /><circle cx={x(won.u[j])} cy={y(won.loss)} r={7} className="won" /></svg></div>
}

/** The two most important settings together. Dark means a small loss. */
export function Heat({ r }: { r: Result }) {
  const [ref, w] = useWidth<HTMLDivElement>(520), [hit, setHit] = useState<[number, number] | null>(null), { heat, pair: [a, b], ticks: [ta, tb] } = r.maps, L = 62, B = 46, n = heat.length, H = Math.min(430, Math.max(260, w * 0.72)), cw = (w - L - 4) / n, ch = (H - B - 4) / n, flat = heat.flat(), lo = Math.min(...flat), hi = Math.max(...flat), won = r.trials.find((t) => t.id === r.champion.trial)!, show = [0, 3, 6, 9, 12]
  return <div ref={ref} className="plot heat"><svg width={w} height={H} role="img" aria-label={`Loss for ${r.params[a].label} and ${r.params[b].label}, from ${fine(lo)} to ${fine(hi)}`} onPointerLeave={() => setHit(null)}>{heat.map((row, i) => row.map((v, j) => <rect key={`${i}-${j}`} x={L + j * cw} y={4 + (n - 1 - i) * ch} width={cw - 1.5} height={ch - 1.5} rx={3} style={{ '--v': 1 - (v - lo) / (hi - lo || 1) } as React.CSSProperties} onPointerEnter={() => setHit([i, j])} />))}
    {show.map((i) => <g key={i}><text x={L + (i + 0.5) * cw} y={H - B + 18} textAnchor="middle">{val(Number(ta[i].toPrecision(2)))}</text><text x={L - 8} y={4 + (n - 0.5 - i) * ch + 4} textAnchor="end">{val(Number(tb[i].toPrecision(2)))}</text></g>)}<text x={L + (w - L) / 2} y={H - 6} textAnchor="middle" className="axis">{r.params[a].label}</text><circle cx={L + won.u[a] * (w - L - 4)} cy={4 + (1 - won.u[b]) * (H - B - 4)} r={8} className="won" /></svg>
    {hit && <p className={`tip ${hit[1] > n / 2 ? 'left' : ''}`} style={{ left: L + (hit[1] + 0.5) * cw, top: 4 + (n - 0.5 - hit[0]) * ch }}><b>about {fine(heat[hit[0]][hit[1]])}</b><span>{r.params[a].label}<em>{val(ta[hit[1]])}</em></span><span>{r.params[b].label}<em>{val(tb[hit[0]])}</em></span></p>}</div>
}

/** All settings of all trials as lines. The best tenth keeps its colour. */
export function Threads({ r, pick, onPick }: { r: Result; pick?: number; onPick: (id: number) => void }) {
  const [ref, w] = useWidth<HTMLDivElement>(900), H = 300, T = 34, B = 24, P = 46, k = r.params.length, x = (j: number) => P + (j / k) * (w - 2 * P), y = (u: number) => T + (1 - u) * (H - T - B), s = [...r.trials].sort((a, b) => a.loss - b.loss), cut = s[Math.floor(s.length / 10)].loss, lo = s[0].loss, hi = s[Math.floor(s.length * 0.9)].loss, end = (t: Trial) => y(1 - Math.min(1, (t.loss - lo) / (hi - lo || 1)))
  const path = (t: Trial) => t.u.map((u, j) => `${j ? 'L' : 'M'}${x(j)} ${y(u)}`).join('') + `L${x(k)} ${end(t)}`
  return <div className="table-box"><div ref={ref} className="plot threads" style={{ minWidth: 720 }}><svg width={w} height={H} role="img" aria-label="Settings of all trials. The best tenth is coloured.">{[...s].reverse().map((t) => <path key={t.id} d={path(t)} className={`thread ${t.loss <= cut ? `top m-${t.m}` : ''} ${t.id === pick ? `chosen m-${t.m}` : ''}`} onClick={() => onPick(t.id)} />)}{r.params.map((p, j) => <g key={p.name}><line x1={x(j)} x2={x(j)} y1={T} y2={H - B} className="pole" /><text x={x(j)} y={16} textAnchor={j ? 'middle' : 'start'} dx={j ? 0 : -P + 4} className="axis">{p.label}</text><text x={x(j) + 7} y={T + 8}>{val(p.high)}</text><text x={x(j) + 7} y={H - B}>{val(p.low)}</text></g>)}<line x1={x(k)} x2={x(k)} y1={T} y2={H - B} className="pole" /><text x={x(k) + P - 4} y={16} textAnchor="end" className="axis">{r.metric_label}</text><text x={x(k) + 7} y={T + 8}>best</text></svg></div></div>
}

/** Which values of a setting were tried at all. */
export function Tried({ r, j }: { r: Result; j: number }) {
  return <div className="tried">{ORDER.map((m) => { const t = r.trials.filter((q) => q.m === m && q.run === 0), n = new Set(t.map((q) => q.v[r.params[j].name])).size; return <div key={m} className={`m-${m}`}><span>{METHODS[m].short}</span><p role="img" aria-label={`${METHODS[m].name} tried ${n} different values`}>{t.map((q) => <i key={q.id} style={{ left: pct(q.u[j], 2) }} />)}</p><em>{num(n)}</em></div> })}</div>
}

/** A number on an axis, with no more digits than it needs. */
export const tick = (v: number) => num(v, 0) === num(v, 4).replace(/\.0+$/, '') ? num(v) : v.toLocaleString('en-US', { maximumFractionDigits: 4 })
/** Whole steps, for counting things. */
export const counts = (a: number, b: number, n = 6) => { const s = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((k) => (b - a) / k <= n) ?? 2000, out = [a]; for (let v = Math.floor(a / s) * s + s; v <= b; v += s) if (v - a >= s * 0.5) out.push(v); return out }

export const clockText = (v: number) => (v === 0 ? '0' : secs(v))
