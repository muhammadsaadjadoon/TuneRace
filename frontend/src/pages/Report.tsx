import { useEffect, useState } from 'react'
import { ArrowLeft, Printer } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { api, day, fine, METHODS, nice, num, ORDER, pct, secs, val, type FullRace } from '../api'
import { needed, payoff, remarks, winner } from '../words'
import { Climb } from '../parts/charts'
import { Key, Loading } from '../parts/ui'

export default function Report() {
  const { id = '' } = useParams(), [p, setP] = useState<FullRace | null>(null), [error, setError] = useState('')
  useEffect(() => { api.race(id).then((x) => { setP(x); document.title = `${x.name}, search report` }, (e: Error) => setError(e.message)) }, [id])
  if (error || (p && !p.result)) return <p className="alert">{error || 'The race is not finished.'} <Link to={`/races/${id}`}>Back</Link></p>
  if (!p) return <Loading rows={6} />
  const r = p.result!, w = winner(r), n = needed(r), y = payoff(r), f = r.methods, top = r.maps.share.map((s, i) => [s, r.params[i].label] as const).sort((a, b) => b[0] - a[0])
  return (
    <div className="report"><div className="report-bar"><Link to={`/races/${id}`} className="btn"><ArrowLeft size={17} />Back</Link><button type="button" className="btn main" onClick={() => window.print()}><Printer size={17} />Print or save as PDF</button></div>
      <article><header><span className="brand"><img src="/logo.svg" width={30} height={30} alt="" /><span>TuneRace</span></span><span>{day(p.created)}</span></header><h1>{p.name}</h1><p className="lead">{w.title}. {w.text}</p>
        <section><h2>The task</h2><p>{r.model_label}, {r.params.length} settings, {r.inputs} inputs, target “{nice(r.target)}”. Every search had {r.budget} trials. Random and Bayesian search ran {r.runs} times. One trial used {num(r.rows.trial)} rows and three folds. The final test has {num(r.rows.test)} rows{r.by_time ? ', the newest ones' : ''}.</p></section>
        <section><h2>Convergence</h2><Climb lines={ORDER.map((m) => ({ m, pts: f[m].curve.map((s, i) => ({ x: i + 1, mid: s.reach })) }))} limits={[0, 1]} height={300} whole xName="Trials" xText={(v) => num(v)} yText={(v) => pct(v)} mark={{ y: 0.9, text: '90%' }} /><p>Share of the possible gain. 0% is a typical random guess ({fine(r.guess)}), 100% the best of all trials ({fine(r.best)}). {n.big} {n.text}</p></section>
        <section><h2>Efficiency</h2><div className="table-box"><table className="list"><thead><tr><th scope="col">Search</th><th scope="col" className="r">{r.metric_label}</th><th scope="col" className="r">Trials to 80%</th><th scope="col" className="r">Trials to 90%</th><th scope="col" className="r">Efficiency</th><th scope="col" className="r">Time of one run</th></tr></thead><tbody>{ORDER.map((m) => <tr key={m}><th scope="row"><Key m={m} long /></th><td className="r">{fine(f[m].final)}</td><td className="r">{f[m].to80 ?? 'not reached'}</td><td className="r">{f[m].to90 ?? 'not reached'}</td><td className="r">{pct(f[m].area)}</td><td className="r">{secs(f[m].seconds)}</td></tr>)}</tbody></table></div></section>
        <section><h2>{y.title}</h2><p>{y.text}</p><table className="settings-list"><thead><tr><th scope="col">Setting</th><th scope="col" className="r">Usual</th><th scope="col" className="r">Winner, {METHODS[r.champion.m].name}</th></tr></thead><tbody>{r.params.map((q) => <tr key={q.name}><th scope="row">{q.label}</th><td className="r">{val(q.usual)}</td><td className="r strong">{val(r.champion.v[q.name])}</td></tr>)}</tbody></table><p>The most important setting was {top[0][1].toLowerCase()}. It explains {pct(top[0][0])} of the differences between the trials.</p></section>
        <section><h2>Good to know</h2><ul className="ticks plain">{remarks(r).map((t) => <li key={t}>{t}</li>)}</ul></section></article></div>
  )
}
