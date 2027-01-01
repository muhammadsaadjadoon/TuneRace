import { useEffect, useState } from 'react'
import { PackageCheck } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { ago, api, fine, num, pct, type Delivery } from '../api'
import { useSession } from '../session'
import { Card, Empty, Loading } from '../parts/ui'

export const SOURCE = { file: 'File', example: 'Test rows', api: 'Program' }
export const summary = (b: Delivery) => (b.info.counts ? Object.entries(b.info.counts).slice(0, 2).map(([k, n]) => `${k} ${pct(n / b.rows)}`).join(', ') : `${fine(b.info.mean ?? 0)} on average`)

export function DeliveryTable({ list, race = false }: { list: Delivery[]; race?: boolean }) {
  const go = useNavigate()
  if (!list.length) return <Empty icon={<PackageCheck size={26} />} title="Nothing scored yet" text="Rows that a winner scores appear here." />
  return <div className="table-box"><table className="list"><thead><tr><th scope="col">Delivery</th><th scope="col">From</th><th scope="col" className="r">Rows</th><th scope="col">Predictions</th><th scope="col" className="r">Checked result</th></tr></thead><tbody>{list.map((b) => <tr key={b.id} className="go" onClick={() => go(`/deliveries/${b.id}`)}><th scope="row"><Link to={`/deliveries/${b.id}`} onClick={(e) => e.stopPropagation()}>{b.name}</Link><small>{race && `${b.race}, `}{ago(b.created)}</small></th><td>{SOURCE[b.source]}</td><td className="r">{num(b.rows)}</td><td>{summary(b)}</td><td className="r">{b.info.loss === undefined ? <span className="muted">truth not known</span> : <>{fine(b.info.loss)}<small>{b.info.metric}</small></>}</td></tr>)}</tbody></table></div>
}

export default function Deliveries() {
  const { races } = useSession(), [race, setRace] = useState(''), [list, setList] = useState<Delivery[] | null>(null), [error, setError] = useState(''), ready = races.filter((r) => r.status === 'done')
  useEffect(() => { api.deliveries(race).then(setList, (e: Error) => setError(e.message)) }, [race])
  return <><div className="toolbar"><span className="muted grow">Rows that the winners have scored.</span>{ready.length > 1 && <select aria-label="Race" value={race} onChange={(e) => { setList(null); setRace(e.target.value) }}><option value="">All races</option>{ready.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>}{ready[0] && <Link to={`/races/${race || ready[0].id}/use`} className="btn main">Score new rows</Link>}</div>{error && <p className="alert" role="alert">{error}</p>}<Card className="flush">{list ? <DeliveryTable list={list} race /> : <Loading rows={4} />}</Card></>
}
