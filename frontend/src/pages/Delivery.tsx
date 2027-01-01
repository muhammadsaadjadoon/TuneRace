import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Inbox, Trash2 } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ago, api, fine, nice, num, pct, type FullDelivery } from '../api'
import { useSession } from '../session'
import { Card, Dialog, Empty, Loading } from '../parts/ui'
import { SOURCE } from './Deliveries'

const SIZE = 50
export default function DeliveryPage() {
  const id = Number(useParams().id), { toast, refresh } = useSession(), go = useNavigate(), [b, setB] = useState<FullDelivery | null>(null), [error, setError] = useState(''), [skip, setSkip] = useState(0), [ask, setAsk] = useState(false)
  useEffect(() => { api.delivery(id, skip).then(setB, (e: Error) => setError(e.message)) }, [id, skip])
  if (error) return <Card><Empty icon={<Inbox size={26} />} title="This delivery cannot be opened" text={error}><Link to="/deliveries" className="btn main">All deliveries</Link></Empty></Card>
  if (!b) return <Loading rows={5} />
  const remove = async () => { try { await api.deleteDelivery(id); refresh(); go('/deliveries'); toast('Delivery deleted.') } catch (e) { toast((e as Error).message, true) } }, i = b.info
  return (
    <><div className="toolbar"><p className="file-line"><strong>{b.name}</strong><Link to={`/races/${b.race_id}`}>{b.race}</Link>, {SOURCE[b.source].toLowerCase()}, {ago(b.created)}</p><a className="btn main" href={`/api/deliveries/${id}/rows.csv`} download><Download size={17} />Download</a><button type="button" className="btn square" aria-label="Delete this delivery" onClick={() => setAsk(true)}><Trash2 size={18} /></button></div>
      <dl className="strip"><div><dt>Rows</dt><dd>{num(b.rows)}</dd></div>{i.counts ? Object.entries(i.counts).slice(0, 3).map(([k, n]) => <div key={k}><dt>Predicted {k}</dt><dd>{pct(n / b.rows)}<small>{num(n)}</small></dd></div>) : <><div><dt>Average {nice(b.target)}</dt><dd>{fine(i.mean ?? 0)}</dd></div><div><dt>From, to</dt><dd>{fine(i.low ?? 0)}<small>to {fine(i.high ?? 0)}</small></dd></div></>}<div><dt>{i.metric ?? 'Checked result'}</dt><dd>{i.loss === undefined ? <small>truth not known</small> : fine(i.loss)}</dd></div></dl>
      <Card className="flush"><div className="table-box"><table className="list tight"><thead><tr><th scope="col" className="r">Row</th>{b.columns.map((c) => <th key={c} scope="col">{nice(c)}</th>)}</tr></thead><tbody>{b.rows_shown.map((r, n) => <tr key={n}><td className="r muted">{num(skip + n + 1)}</td>{r.map((v, j) => <td key={j} className={j === 0 ? 'strong' : ''}>{typeof v === 'number' ? (b.columns[j].startsWith('chance of') ? pct(v, 1) : fine(v)) : v ?? ''}</td>)}</tr>)}</tbody></table></div>{b.rows > SIZE && <footer className="pager"><span className="muted">{num(skip + 1)} to {num(Math.min(b.rows, skip + SIZE))} of {num(b.rows)}</span><div className="row"><button type="button" className="btn square" aria-label="Earlier rows" disabled={!skip} onClick={() => setSkip(skip - SIZE)}><ChevronLeft size={18} /></button><button type="button" className="btn square" aria-label="Later rows" disabled={skip + SIZE >= b.rows} onClick={() => setSkip(skip + SIZE)}><ChevronRight size={18} /></button></div></footer>}</Card>
      {ask && <Dialog title="Delete this delivery?" onClose={() => setAsk(false)}><p>{num(b.rows)} scored rows will be gone.</p><div className="row"><button type="button" className="btn danger" onClick={remove}>Delete</button><button type="button" className="btn" onClick={() => setAsk(false)}>Keep it</button></div></Dialog>}</>
  )
}
