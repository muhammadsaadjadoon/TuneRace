import { useEffect, useState } from 'react'
import { Flag, Plus, Search } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { ago, fine, num, ORDER, pct, type Race } from '../api'
import { useSession } from '../session'
import { Mini } from '../parts/charts'
import { Card, Empty, Key } from '../parts/ui'

export function RaceTable({ list }: { list: Race[] }) {
  const go = useNavigate()
  return (
    <div className="table-box"><table className="list"><thead><tr><th scope="col">Race</th><th scope="col">Model</th><th scope="col">Progress of the searches</th><th scope="col">Ahead</th><th scope="col" className="r">Usual settings</th><th scope="col" className="r">Winner</th></tr></thead>
      <tbody>{list.map((p) => { const s = p.summary, lead = s && ORDER.reduce((a, b) => (s.final[b] < s.final[a] ? b : a)); return <tr key={p.id} className="go" onClick={() => go(`/races/${p.id}`)}><th scope="row"><Link to={`/races/${p.id}`} onClick={(e) => e.stopPropagation()}>{p.name}</Link><small>{ago(p.created)}</small></th><td>{p.model}<small>predicts {p.target.replaceAll('_', ' ')}</small></td>
        {p.status === 'done' && s && lead ? <><td><Mini reach={s.reach} /></td><td><Key m={lead} /></td><td className="r">{fine(s.start)}<small>{s.metric}</small></td><td className="r strong">{fine(s.test)}<small className={s.against.low > 0 ? 'good' : ''}>{s.against.low > 0 ? `${pct(s.against.gain / s.start, 1)} better` : s.against.high < 0 ? 'worse' : 'no clear gain'}</small></td></>
          : <td colSpan={4}>{p.status === 'running' ? <div className="running-row"><progress max={100} value={p.progress} aria-label="Progress" /><small>{p.step}</small></div> : <span className="bad-text">{p.step}</span>}</td>}</tr> })}</tbody></table></div>
  )
}

export default function Races() {
  const { races, refresh } = useSession(), [q, setQ] = useState(''), found = races.filter((p) => `${p.name} ${p.model} ${p.target}`.toLowerCase().includes(q.toLowerCase()))
  useEffect(refresh, [refresh])
  if (!races.length) return <Card><Empty icon={<Flag size={28} />} title="No races yet" text="A race needs a table, a column to predict, and a model."><Link to="/new" className="btn main">Start the first race</Link></Empty></Card>
  return <><div className="toolbar"><label className="find-in"><Search size={17} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a race" aria-label="Find a race" /></label><span className="muted">{num(found.length)} of {num(races.length)}</span><div className="legend">{ORDER.map((m) => <Key key={m} m={m} />)}</div><Link to="/new" className="btn main"><Plus size={18} />New race</Link></div><Card className="flush">{found.length ? <RaceTable list={found} /> : <Empty icon={<Search size={26} />} title="No race has this name" text="Try another word." />}</Card></>
}
