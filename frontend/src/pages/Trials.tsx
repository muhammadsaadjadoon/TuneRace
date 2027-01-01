import { useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Trophy } from 'lucide-react'
import { fine, METHODS, num, ORDER, secs, val, type Method, type Result, type Trial } from '../api'
import { Dots, Threads } from '../parts/charts'
import { Card, Key, Seg } from '../parts/ui'

const SIZE = 25
type By = 'id' | 'loss' | 'sec'
export default function Trials({ r, id }: { r: Result; id: string }) {
  const [m, setM] = useState<Method | 'all'>('all'), [by, setBy] = useState<By>('loss'), [at, setAt] = useState(0), [pick, setPick] = useState(r.champion.trial), list = r.trials.filter((t) => m === 'all' || t.m === m).sort((a, b) => a[by] - b[by] || a.id - b.id), t = r.trials.find((x) => x.id === pick)!, rank = (x: Trial) => r.trials.filter((q) => q.loss < x.loss).length + 1
  const head = (k: By, children: string) => <th key={k} scope="col" className="r" aria-sort={by === k ? 'ascending' : undefined}><button type="button" onClick={() => { setBy(k); setAt(0) }}>{children}{by === k && ' ↑'}</button></th>
  return (
    <div className="stack">
      <div className="grid wide-left"><Card title={`${num(r.trials.length)} trials`} text="Choose a dot to see its settings." aside={<div className="legend">{ORDER.map((x) => <Key key={x} m={x} />)}</div>}><Dots trials={r.trials} pick={pick} onPick={setPick} height={340} /></Card>
        <Card title={`Trial ${t.id}`} text={`${METHODS[t.m].name}, step ${t.i}${t.m === 'grid' ? '' : ` of run ${t.run + 1}`}`} aside={t.id === r.champion.trial && <span className="tag"><Trophy size={15} />Winner</span>}><div className="duo"><div><span>{r.metric_label}</span><strong>{t.broken ? 'broken' : fine(t.loss)}</strong></div><div><span>Place</span><strong>{num(rank(t))}</strong></div></div><dl className="facts">{r.params.map((p) => <div key={p.name}><dt>{p.label}</dt><dd>{val(t.v[p.name])}</dd></div>)}<div><dt>Spread over 3 folds</dt><dd>±{fine(t.sd)}</dd></div><div><dt>Computing time</dt><dd>{secs(t.sec)}</dd></div></dl></Card></div>
      <Card title="All settings at once" text="One line is one trial. The best tenth has the colour of its search. Lines that bundle show a setting that matters."><Threads r={r} pick={pick} onPick={setPick} /></Card>
      <Card title="Table" aside={<div className="row"><Seg value={m} options={[['all', 'All'], ...ORDER.map((x) => [x, METHODS[x].short] as [Method, string])]} onPick={(v) => { setM(v); setAt(0) }} name="Search" /><a href={`/api/races/${id}/trials.csv`} className="btn" download><Download size={17} />CSV</a></div>} className="flush"><div className="table-box"><table className="list"><thead><tr>{head('id', 'Trial')}<th scope="col">Search</th>{r.params.map((p) => <th key={p.name} scope="col" className="r">{p.label}</th>)}{head('loss', r.metric_label)}{head('sec', 'Time')}</tr></thead><tbody>{list.slice(at, at + SIZE).map((x) => <tr key={x.id} className={`go ${x.id === pick ? 'on' : ''}`} onClick={() => setPick(x.id)}><td className="r"><button type="button" aria-label={`Show trial ${x.id}`}>{x.id}</button></td><td><Key m={x.m} /></td>{r.params.map((p) => <td key={p.name} className="r">{val(x.v[p.name])}</td>)}<td className="r strong">{x.broken ? 'broken' : fine(x.loss)}</td><td className="r">{secs(x.sec)}</td></tr>)}</tbody></table></div>
        {list.length > SIZE && <footer className="pager"><span className="muted">{num(at + 1)} to {num(Math.min(list.length, at + SIZE))} of {num(list.length)}</span><div className="row"><button type="button" className="btn square" aria-label="Earlier trials" disabled={!at} onClick={() => setAt(at - SIZE)}><ChevronLeft size={18} /></button><button type="button" className="btn square" aria-label="Later trials" disabled={at + SIZE >= list.length} onClick={() => setAt(at + SIZE)}><ChevronRight size={18} /></button></div></footer>}</Card>
    </div>
  )
}
