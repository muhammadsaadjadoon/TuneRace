import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Code, Copy, FlaskConical, PencilLine, Upload } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { api, fine, nice, num, pct, val, type Delivery, type Field, type FullRace } from '../api'
import { useSession } from '../session'
import { Card, Drop, Loading } from '../parts/ui'
import { DeliveryTable } from './Deliveries'

const WAYS = [['file', 'File', Upload], ['example', 'Test rows', FlaskConical], ['form', 'One row', PencilLine], ['api', 'Program', Code]] as const

export default function Use({ race, onChange }: { race: FullRace; onChange: () => void }) {
  const { toast } = useSession(), go = useNavigate(), r = race.result!, [way, setWay] = useState<(typeof WAYS)[number][0]>('file'), [busy, setBusy] = useState(''), [list, setList] = useState<Delivery[] | null>(null)
  const load = useCallback(() => { api.deliveries(race.id).then(setList, () => undefined) }, [race.id])
  useEffect(load, [load])
  const send = async (work: () => Promise<Delivery>, what: string) => { setBusy(what); try { const b = await work(); onChange(); toast(`${num(b.rows)} rows scored.`); go(`/deliveries/${b.id}`) } catch (e) { toast((e as Error).message, true); setBusy('') } }
  return (
    <div className="stack">
      <Card title={`${r.model_label} with the winning settings`} text={r.params.map((p) => `${p.label} ${val(r.champion.v[p.name])}`).join(', ')}><div className="ways" role="tablist" aria-label="Way">{WAYS.map(([v, s, I]) => <button key={v} type="button" role="tab" aria-selected={way === v} onClick={() => setWay(v)}><I size={18} />{s}</button>)}</div>
        {way === 'file' ? <Drop small busy={busy} text={`The same columns as the training table. If “${r.target}” is filled in, the result is checked, too.`} onFile={(f) => send(() => api.score(race.id, f), `Scoring ${f.name}`)} />
          : way === 'example' ? <div className="ask"><p>Take the next 400 rows of the final test. Their true values are known, so you see at once how good the winner is.</p><button type="button" className="btn main" disabled={!!busy} onClick={() => send(() => api.example(race.id), 'Scoring')}>{busy || 'Score 400 test rows'}</button></div>
            : way === 'form' ? <OneRow race={race} /> : <ApiHelp race={race} />}</Card>
      <Card title="Scored so far" className="flush">{list ? <DeliveryTable list={list} /> : <Loading />}</Card>
    </div>
  )
}

function OneRow({ race }: { race: FullRace }) {
  const { toast } = useSession(), [fields, setFields] = useState<Field[] | null>(null), [v, setV] = useState<Record<string, string>>({}), [out, setOut] = useState<Record<string, string | number> | null>(null)
  useEffect(() => { api.form(race.id).then((f) => { setFields(f); setV(Object.fromEntries(f.map((x) => [x.name, String(x.value)]))) }, (e: Error) => toast(e.message, true)) }, [race.id, toast])
  const send = async (e: FormEvent) => { e.preventDefault(); try { setOut(await api.one(race.id, Object.fromEntries(fields!.map((f) => [f.name, v[f.name] === '' ? null : f.kind === 'number' ? Number(v[f.name]) : v[f.name]])))) } catch (x) { toast((x as Error).message, true) } }
  if (!fields) return <Loading />
  return (
    <form onSubmit={send} className="one"><div className="fields three">{fields.map((f) => <label key={f.name} className="field"><span>{nice(f.name)}</span>{f.kind === 'number' ? <input type="number" step="any" value={v[f.name]} onChange={(e) => setV({ ...v, [f.name]: e.target.value })} /> : <><input list={`o-${f.name}`} value={v[f.name]} onChange={(e) => setV({ ...v, [f.name]: e.target.value })} /><datalist id={`o-${f.name}`}>{f.options.map((o) => <option key={o} value={o} />)}</datalist></>}</label>)}</div>
      <div className="answer" role="status">{out ? <><span>{nice(race.target)}</span><strong>{typeof out.prediction === 'number' ? fine(out.prediction) : out.prediction}</strong><dl>{Object.entries(out).filter(([k]) => k !== 'prediction').map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{pct(x as number, 1)}</dd></div>)}</dl></> : <p className="muted">The fields start with typical values. Nothing is stored.</p>}<button className="btn main">Predict</button></div></form>
  )
}

function ApiHelp({ race }: { race: FullRace }) {
  const { toast } = useSession(), code = `import requests\n\nr = requests.post(\n    "${location.origin}/api/v1/races/${race.id}/score",\n    headers={"Authorization": "Bearer YOUR_KEY"},\n    json={"rows": [{"column": "value"}]},\n)\nprint(r.json()["results"])`
  return <div className="ask"><p>Other programs send rows and get predictions back. Every row needs the input columns of the training table.</p><pre tabIndex={0}>{code}</pre><div className="row"><button type="button" className="btn main" onClick={() => { navigator.clipboard?.writeText(code).then(() => toast('Copied.'), () => toast('Copying is blocked. Select the text instead.', true)) }}><Copy size={17} />Copy</button><Link to="/settings?tab=api" className="btn">Get a key</Link><a href={`/api/races/${race.id}/tuned_model.py`} className="btn" download>Train it without TuneRace</a></div></div>
}
