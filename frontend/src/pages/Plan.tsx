import { useMemo, useState } from 'react'
import { fine, METHODS, num, ORDER, pct, type Result } from '../api'
import { advice, plan } from '../words'
import { Climb, type Line } from '../parts/charts'
import { Card, Key } from '../parts/ui'

const MIN = [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 30, 60, 120, 240], HOURS = [0.25, 0.5, 1, 2, 4, 8, 12, 24, 48, 72, 168]
const span = (h: number) => (h < 1 ? `${num(h * 60)} minutes` : h < 48 ? `${num(h)} ${h === 1 ? 'hour' : 'hours'}` : `${num(h / 24)} days`), mins = (m: number) => (m < 1 ? `${num(m * 60)} seconds` : m < 60 ? `${num(m)} ${m === 1 ? 'minute' : 'minutes'}` : `${num(m / 60)} ${m === 60 ? 'hour' : 'hours'}`)
const Slider = ({ label, text, value, max, onChange }: { label: string; text: string; value: number; max: number; onChange: (v: number) => void }) => <label className="slider"><span>{label}<b>{text}</b></span><input type="range" min={0} max={max} value={value} aria-valuetext={text} style={{ '--v': pct(value / max) } as React.CSSProperties} onChange={(e) => onChange(Number(e.target.value))} /></label>

export default function PlanPage({ r }: { r: Result }) {
  const [m, setM] = useState(6), [h, setH] = useState(4), [w, setW] = useState(0), workers = w + 1, ps = plan(r, MIN[m], workers, HOURS[h]), a = advice(ps, r, workers), capped = ps.filter((p) => p.capped)
  const lines = useMemo<Line[]>(() => { const end = Math.max(1, Math.floor((HOURS[h] * 60) / MIN[m] + 1e-9)), steps = [...new Set(Array.from({ length: 50 }, (_, i) => Math.max(1, Math.round((end * (i + 1)) / 50))))]; return ORDER.map((q) => ({ m: q, pts: steps.map((s) => { const p = plan(r, MIN[m], w + 1, (s * MIN[m]) / 60).find((x) => x.m === q)!; return { x: (s * MIN[m]) / 60, mid: p.reach } }) })) }, [r, m, h, w])
  return (
    <div className="stack"><div className="grid main-side flip">
      <Card title="Your situation"><Slider label="One trial takes" text={mins(MIN[m])} value={m} max={MIN.length - 1} onChange={setM} /><Slider label="Time you have" text={span(HOURS[h])} value={h} max={HOURS.length - 1} onChange={setH} /><Slider label="Trials at the same time" text={num(workers)} value={w} max={15} onChange={setW} /><p className="muted">The answer is read from the {num(r.trials.length)} trials of this race. It assumes that your real model behaves in a similar way.</p></Card>
      <div className="stack">{a ? <section className={`verdict small m-${a.pick}`} role="status"><div><div><span className="muted">Use this</span><h2>{a.title}</h2><p>{a.text}</p></div></div></section> : <p className="alert">Not even one trial fits into this time.</p>}
        {ps.length > 0 && <Card className="flush"><div className="table-box"><table className="list"><thead><tr><th scope="col">Search</th><th scope="col" className="r">Trials</th><th scope="col" className="r">{r.metric_label}</th><th scope="col">Share of the gain</th></tr></thead><tbody>{ps.map((p) => <tr key={p.m} className={a?.pick === p.m ? 'on' : ''}><th scope="row"><Key m={p.m} long /></th><td className="r">{num(p.trials)}</td><td className="r">{fine(p.loss)}</td><td><div className={`bar-cell m-${p.m}`}><i><b style={{ width: pct(Math.min(1, p.reach), 1) }} /></i><strong>{pct(p.reach)}</strong></div></td></tr>)}</tbody></table></div>{capped.length > 0 && <p className="foot">{capped.map((p) => METHODS[p.m].name).join(', ')}: this is more than the race tested, so the value is the last one that was measured.</p>}</Card>}</div></div>
      {lines[0].pts.length > 1 && <Card title="While the time passes" text={`Share of the possible gain with ${num(workers)} ${workers === 1 ? 'trial' : 'trials'} at the same time.`}><Climb lines={lines} limits={[0, 1]} height={320} xName="Hours" xText={(v) => num(v, v < 1 && v > 0 ? 2 : v < 10 && v % 1 ? 1 : 0)} yText={(v) => pct(v)} /></Card>}
      <Card title="For production"><div className="grid three inner">{RULES.map(([q, t]) => <div key={t}><h3>{t}</h3><p>{q}</p></div>)}</div></Card></div>
  )
}
const RULES: [string, string][] = [
  ['Measure the usual settings first. If tuning cannot beat them on new rows, stop.', 'Begin with the defaults'], ['Ten to twenty random trials are cheap, run side by side, and show if the ranges make sense.', 'Open with chance'], ['When one trial takes minutes or more and few run at once, let the Bayesian search choose the rest.', 'Then let it learn'],
  ['If the best value sits at the edge of its range, widen the range before you spend more trials.', 'Watch the edges'], ['Set a number of trials before you start, and stop when the last ten brought nothing.', 'Agree on an end'], ['The best of many trials looks too good. Judge the winner once, on rows that no trial has seen.', 'Keep a final test'],
]
