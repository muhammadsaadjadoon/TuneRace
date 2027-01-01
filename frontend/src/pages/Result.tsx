import type { ReactNode } from 'react'
import { ArrowRight, Check, Equal, Trophy } from 'lucide-react'
import { Link } from 'react-router-dom'
import { fine, low, METHODS, num, ORDER, pct, secs, val, type Result } from '../api'
import { needed, payoff, remarks, winner } from '../words'
import { Lanes } from '../parts/charts'
import { Card, Key } from '../parts/ui'

export default function ResultPage({ r, id, actions }: { r: Result; id: string; actions: ReactNode }) {
  const w = winner(r), n = needed(r), p = payoff(r), c = r.champion, f = r.methods
  return (
    <div className="stack">
      <section className={`verdict ${w.sure ? `m-${w.lead}` : 'open'}`}><div><span className="cup">{w.sure ? <Trophy size={26} /> : <Equal size={26} />}</span><div><h2>{w.title}</h2><p>{w.text}</p></div></div>{actions}</section>
      <div className="grid wide-left"><Card title="The race" text={`100% is the best result of all ${num(r.trials.length)} trials: ${fine(r.best)}. 0% is a typical random guess: ${fine(r.guess)}.`}><Lanes reach={{ grid: f.grid.curve.map((s) => s.reach), random: f.random.curve.map((s) => s.reach), bayes: f.bayes.curve.map((s) => s.reach) }} budget={r.budget} labels={{ grid: fine(f.grid.final), random: fine(f.random.final), bayes: fine(f.bayes.final) }} /></Card>
        <Card className="big-number"><strong>{n.big}</strong><p>{n.text}</p><Link to={`/races/${id}/convergence`} className="more">See the convergence</Link></Card></div>
      <Card title="Efficiency" className="flush"><div className="table-box"><table className="list"><thead><tr><th scope="col">Search</th><th scope="col" className="r">Best {low(r.metric_label)}</th><th scope="col" className="r">Trials to 90%</th><th scope="col" className="r">Efficiency</th><th scope="col" className="r">Time of one run</th><th scope="col" className="r">On new rows</th></tr></thead><tbody>{ORDER.map((m) => { const q = f[m], t = r.tests[m]; return <tr key={m}><th scope="row"><Key m={m} long /></th><td className={`r ${m === w.lead ? 'strong' : ''}`}>{fine(q.final)}</td><td className="r">{q.to90 ?? 'not reached'}</td><td className="r">{pct(q.area)}</td><td className="r">{secs(q.seconds)}</td><td className="r">{fine(t.reduce((a, x) => a + x.test, 0) / t.length)}</td></tr> })}</tbody></table></div><p className="foot">Efficiency is the average height of the curve over all {r.budget} steps. Good early trials count as much as a good end.</p></Card>
      <div className="grid two"><Card title={p.title}><p>{p.text}</p><div className="duo"><div><span>Usual settings</span><strong>{fine(r.start.test)}</strong></div><div className={p.good ? 'good' : ''}><span>Winner</span><strong>{fine(c.test)}</strong></div></div><Link to={`/races/${id}/use`} className={`btn ${p.good ? 'main' : ''}`}>Use the winner<ArrowRight size={17} /></Link></Card>
        <Card title="The winning settings" text={`Found by ${METHODS[c.m].name}, trial ${r.trials.find((t) => t.id === c.trial)!.i}.`}><table className="settings-list"><thead><tr><th scope="col">Setting</th><th scope="col" className="r">Usual</th><th scope="col" className="r">Winner</th></tr></thead><tbody>{r.params.map((q) => <tr key={q.name}><th scope="row">{q.label}</th><td className="r">{val(q.usual)}</td><td className="r strong">{val(c.v[q.name])}</td></tr>)}</tbody></table></Card></div>
        <Card title="Good to know"><ul className="ticks">{remarks(r).map((t) => <li key={t}><Check size={17} />{t}</li>)}</ul></Card>
    </div>
  )
}
