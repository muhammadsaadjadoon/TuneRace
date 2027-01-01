import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, METHODS, num, ORDER, pct, type Dataset, type Options, type Sample, type Size } from '../api'
import { useSession } from '../session'
import { Card, Drop, Loading } from '../parts/ui'

const SIZES: [Size, string, number, number, string][] = [['quick', 'Quick', 16, 3, '4,000'], ['normal', 'Normal', 24, 4, '8,000'], ['thorough', 'Thorough', 40, 6, '16,000']]
const KINDS = { binary: 'Two outcomes', classes: 'Several classes', number: 'A number' }
const FIRST = { binary: 'logloss', classes: 'logloss', number: 'rmse' }

export default function NewRace() {
  const { refresh } = useSession(), go = useNavigate(), [query] = useSearchParams(), asked = useRef('')
  const [samples, setSamples] = useState<Sample[]>([]), [options, setOptions] = useState<Options | null>(null), [d, setD] = useState<Dataset | null>(null), [busy, setBusy] = useState(''), [error, setError] = useState('')
  const [name, setName] = useState(''), [target, setTarget] = useState(''), [time, setTime] = useState(''), [leave, setLeave] = useState<string[]>([]), [model, setModel] = useState('boost'), [metric, setMetric] = useState('logloss'), [size, setSize] = useState<Size>('quick'), [ranges, setRanges] = useState<Record<string, [string, string]>>({})
  const open = useCallback(async (work: () => Promise<Dataset>, what: string, title: string, m = 'boost') => {
    setBusy(what); setError('')
    try { const x = await work(), t = x.suggested.target ?? ''; setD(x); setName(title); setTarget(t); setTime(x.suggested.time ?? ''); setMetric(FIRST[x.columns.find((c) => c.name === t)?.task ?? 'binary']); setLeave([]); setModel(m); setRanges({}) } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }, [])
  const sample = useCallback((s: Sample) => open(() => api.sample(s.id), `Opening ${s.title.toLowerCase()}`, s.title, s.model), [open])
  useEffect(() => { api.options().then(setOptions, (e: Error) => setError(e.message)); api.samples().then((all) => { setSamples(all); const s = all.find((x) => x.id === query.get('sample')); if (s && asked.current !== s.id) { asked.current = s.id; sample(s) } }, () => undefined) }, [query, sample])
  const upload = (f: File) => open(() => api.upload(f), `Reading ${f.name}`, f.name.replace(/\.[^.]+$/, '').replaceAll(/[_-]+/g, ' '))
  if (!d) return (
    <>{error && <p className="alert" role="alert">{error}</p>}
      <div className="grid two"><Card title="Your table" text="One row for each case, one column with what the model should predict."><Drop busy={busy} text="CSV, Excel or Parquet, up to 100 MB" onFile={upload} /><p className="muted">At least 400 rows. Missing values and text columns are fine. The file stays on this computer.</p></Card>
        <Card title="Or real example data"><ul className="examples">{samples.map((s) => <li key={s.id}><button type="button" disabled={!!busy} onClick={() => sample(s)}><span><strong>{s.about}</strong><small>{s.text} {num(s.rows)} rows. {s.source}.</small></span><ArrowRight size={18} /></button></li>)}</ul></Card></div></>
  )
  if (!options) return <Loading rows={4} />
  const col = d.columns.find((c) => c.name === target), task = col?.task, metrics = options.metrics.filter((m) => task && m.tasks.includes(task)), params = options.models.find((m) => m.id === model)!.params, [, , budget, runs] = SIZES.find((s) => s[0] === size)!
  const start = async () => {
    setBusy('Checking your choices'); setError('')
    const changed = Object.fromEntries(Object.entries(ranges).map(([k, [a, b]]) => [k, [Number(a), Number(b)] as [number, number]]))
    try { const r = await api.create({ dataset_id: d.id, name: name.trim() || d.name, target, time: time || null, leave, model, metric, size, ranges: changed }); refresh(); go(`/races/${r.id}`) } catch (e) { setError((e as Error).message); setBusy(''); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  }
  return (
    <>{error && <p className="alert" role="alert">{error}</p>}
      <div className="toolbar"><p className="file-line"><strong>{d.name}</strong>{num(d.rows)} rows, {num(d.columns.length)} columns</p><button type="button" className="btn" onClick={() => setD(null)}><ArrowLeft size={17} />Other file</button></div>
      <div className="grid main-side"><div className="stack">
        <Card title="What should the model predict?"><div className="fields"><label className="field"><span>Target</span><select value={target} onChange={(e) => { setTarget(e.target.value); setMetric(FIRST[d.columns.find((c) => c.name === e.target.value)!.task!]) }}><option value="" disabled>Choose a column</option>{d.columns.filter((c) => c.task).map((c) => <option key={c.name}>{c.name}</option>)}</select>{col && task && <small>{KINDS[task]}{col.values.length > 0 && `: ${col.values.slice(0, 4).map((v) => `${v.value} ${pct(v.share)}`).join(', ')}`}</small>}</label>
          <label className="field"><span>Measure to improve</span><select value={metric} onChange={(e) => setMetric(e.target.value)}>{metrics.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select><small>Smaller is better for all of them.</small></label>
          <label className="field"><span>Order of time</span><select value={time} onChange={(e) => setTime(e.target.value)}><option value="">No time column</option>{d.columns.filter((c) => c.kind === 'date').map((c) => <option key={c.name}>{c.name}</option>)}</select><small>With time, the newest 25% of the rows are the final test.</small></label></div>
          <h3>Inputs</h3><p className="muted">Switch off columns that are only known after the outcome.</p><div className="chips">{d.columns.filter((c) => c.name !== target && c.name !== time).map((c) => { const on = !leave.includes(c.name); return <button key={c.name} type="button" aria-pressed={on} onClick={() => setLeave(on ? [...leave, c.name] : leave.filter((x) => x !== c.name))}>{c.name}</button> })}</div></Card>
        <Card title="Model and its settings" text="The searches may use every value between these limits."><div className="models" role="group" aria-label="Model">{options.models.map((m) => <button key={m.id} type="button" aria-pressed={m.id === model} onClick={() => { setModel(m.id); setRanges({}) }}><strong>{m.label}</strong><small>{m.params.length} settings</small></button>)}</div>
          <div className="table-box"><table className="list ranges"><thead><tr><th scope="col">Setting</th><th scope="col">From</th><th scope="col">To</th></tr></thead><tbody>{params.map((p) => { const [a, b] = ranges[p.name] ?? [String(p.low), String(p.high)], set = (v: [string, string]) => setRanges({ ...ranges, [p.name]: v }); return <tr key={p.name}><th scope="row">{p.label}<small>{p.about}</small></th><td><input type="number" step="any" min={p.low} max={p.high} value={a} aria-label={`${p.label}, from`} onChange={(e) => set([e.target.value, b])} /></td><td><input type="number" step="any" min={p.low} max={p.high} value={b} aria-label={`${p.label}, to`} onChange={(e) => set([a, e.target.value])} /></td></tr> })}</tbody></table></div>{Object.keys(ranges).length > 0 && <button type="button" className="btn" onClick={() => setRanges({})}>Back to the full ranges</button>}</Card>
        <Card title="First rows" className="flush"><div className="table-box"><table className="list tight"><thead><tr>{d.columns.map((c) => <th key={c.name} scope="col">{c.name}</th>)}</tr></thead><tbody>{d.preview.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{v ?? ''}</td>)}</tr>)}</tbody></table></div></Card></div>
        <Card title="Race" className="sticky"><label className="field"><span>Name</span><input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></label>
          <fieldset className="sizes"><legend>Length</legend>{SIZES.map(([k, s, b, q, rows]) => <label key={k}><input type="radio" name="size" checked={size === k} onChange={() => setSize(k)} /><span><strong>{s}</strong><small>{b} trials, {q} runs, up to {rows} rows each</small></span></label>)}</fieldset>
          <ul className="entries">{ORDER.map((m) => <li key={m} className={`m-${m}`}><i />{METHODS[m].name}<b>{m === 'grid' ? `up to ${budget}` : `${runs} × ${budget}`}</b></li>)}</ul><p className="muted">Chance plays a role in two of the searches, so they run several times.</p>
          <button type="button" className="btn main big" disabled={!!busy || !task} onClick={start}>{busy || 'Start the race'}{!busy && <ArrowRight size={18} />}</button></Card></div></>
  )
}
