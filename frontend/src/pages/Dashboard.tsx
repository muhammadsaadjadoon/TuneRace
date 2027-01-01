import { useEffect, useState } from 'react'
import { ArrowRight, PackageCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api, fine, METHODS, num, ORDER, plural, type Delivery, type Race, type Sample } from '../api'
import { useSession } from '../session'
import { Lanes } from '../parts/charts'
import { Card, Empty, Loading } from '../parts/ui'
import { DeliveryTable } from './Deliveries'
import { RaceTable } from './Races'

export default function Dashboard() {
  const { user, races } = useSession(), [d, setD] = useState<{ races: Race[]; deliveries: Delivery[] } | null>(null), [samples, setSamples] = useState<Sample[]>([]), [error, setError] = useState(''), [which, setWhich] = useState('')
  useEffect(() => { api.overview().then(setD, (e: Error) => setError(e.message)) }, [races])
  useEffect(() => { api.samples().then(setSamples, () => undefined) }, [])
  if (error) return <p className="alert" role="alert">{error}</p>
  if (!d) return <Loading rows={4} />
  if (!d.races.length) return (
    <><section className="hello"><h2>{user!.guest ? 'Welcome' : `Welcome, ${user!.name.split(' ')[0]}`}</h2><p>Every model has settings. Three ways to find good ones will race on your data: a grid, pure chance, and a search that learns.</p><Link to="/new" className="btn main big">Use my own table<ArrowRight size={18} /></Link></section>
      <h2 className="part">Or start with real data</h2><div className="starters">{samples.map((s) => <Link key={s.id} to={`/new?sample=${s.id}`}><strong>{s.about}</strong><span>{s.text}</span><small>{num(s.rows)} rows. {s.source}.</small><em>Open {s.title.toLowerCase()}<ArrowRight size={17} /></em></Link>)}</div>
      <div className="three-ways">{ORDER.map((m) => <div key={m} className={`m-${m}`}><i /><h3>{METHODS[m].name}</h3><p>{METHODS[m].what}</p></div>)}</div></>
  )
  const ready = d.races.filter((r) => r.summary), r = ready.find((x) => x.id === which) ?? ready[0], s = r?.summary, wins = ready.filter((x) => ORDER.every((m) => x.summary!.final.bayes <= x.summary!.final[m])).length, paid = ready.filter((x) => x.summary!.against.low > 0).length
  return (
    <>
      <dl className="strip"><div><dt>Finished races</dt><dd>{num(ready.length)}</dd></div><div><dt>Trials run</dt><dd>{num(ready.reduce((a, x) => a + x.summary!.trials, 0))}</dd></div><div><dt>Bayesian search ahead</dt><dd>{num(wins)}<small>of {num(ready.length)}</small></dd></div><div><dt>Tuning clearly paid off</dt><dd>{num(paid)}<small>of {num(ready.length)}</small></dd></div><div><dt>Rows scored</dt><dd>{num(d.races.reduce((a, x) => a + x.used, 0))}</dd></div></dl>
      {s ? <Card title={r.name} text={`${r.model}, ${plural(s.budget, 'trial')} for each search. 100% is the best result that any search found.`} aside={<div className="row">{ready.length > 1 && <select aria-label="Race" value={r.id} onChange={(e) => setWhich(e.target.value)}>{ready.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}<Link to={`/races/${r.id}`} className="btn">Open<ArrowRight size={17} /></Link></div>}><Lanes key={r.id} reach={s.reach} budget={s.budget} labels={{ grid: fine(s.final.grid), random: fine(s.final.random), bayes: fine(s.final.bayes) }} /></Card> : <Card><Empty icon={<PackageCheck size={26} />} title="Your first race is running" text="Its result appears here. Open it to watch every trial live.">{d.races[0] && <Link to={`/races/${d.races[0].id}`} className="btn main">Open the race</Link>}</Empty></Card>}
      <Card title="Races" aside={<Link to="/races" className="more">See all</Link>} className="flush"><RaceTable list={d.races.slice(0, 5)} /></Card>
      {d.deliveries.length > 0 && <Card title="Deliveries" aside={<Link to="/deliveries" className="more">See all</Link>} className="flush"><DeliveryTable list={d.deliveries} race /></Card>}
    </>
  )
}
