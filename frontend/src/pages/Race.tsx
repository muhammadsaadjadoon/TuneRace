import { useCallback, useEffect, useRef, useState } from 'react'
import { Ellipsis, FileText, Square, TriangleAlert } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, fine, METHODS, num, ORDER, secs, val, type FullRace, type LiveTrial } from '../api'
import { useSession } from '../session'
import { Dots } from '../parts/charts'
import { Card, Dialog, Empty, Key, Loading, useOutside } from '../parts/ui'
import { SECTIONS } from '../parts/Shell'
import ResultPage from './Result'
import Convergence from './Convergence'
import Trials from './Trials'
import SettingsMap from './SettingsMap'
import PlanPage from './Plan'
import Use from './Use'

export default function RacePage() {
  const { id = '', tab = '' } = useParams(), { toast, refresh } = useSession(), go = useNavigate(), [r, setR] = useState<FullRace | null>(null), [error, setError] = useState(''), [menu, setMenu] = useState(false), [ask, setAsk] = useState<'' | 'rename' | 'delete'>(''), [name, setName] = useState('')
  const box = useOutside(menu, useCallback(() => setMenu(false), [])), load = useCallback(() => api.race(id).then(setR, (e: Error) => setError(e.message)), [id])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (r) document.title = `${tab ? `${SECTIONS.find(([k]) => k === tab)?.[1]}, ` : ''}${r.name} | TuneRace` }, [r, tab])
  const ended = useCallback(() => { load(); refresh() }, [load, refresh])
  if (error) return <Card><Empty icon={<FileText size={26} />} title="This race cannot be opened" text={error}><Link to="/races" className="btn main">All races</Link></Empty></Card>
  if (!r) return <Loading rows={5} />
  const run = async (work: () => Promise<unknown>, after?: () => void) => { try { await work(); after?.() } catch (e) { toast((e as Error).message, true) } }, again = () => run(() => api.rerun(id), () => { setMenu(false); ended() }), q = r.result
  const actions = <div className="row">{q && <Link to={`/races/${id}/report`} className="btn"><FileText size={17} />Report</Link>}<div ref={box} className="bell"><button type="button" className="btn square" aria-label="More actions" aria-expanded={menu} onClick={() => setMenu(!menu)}><Ellipsis size={19} /></button>{menu && <div className="menu"><button type="button" onClick={() => { setName(r.name); setAsk('rename'); setMenu(false) }}>Rename</button>{q && <><a href={`/api/races/${id}/tuned_model.py`} download>Download Python script</a><a href={`/api/races/${id}/trials.csv`} download>Download all trials</a></>}<a href={`/api/races/${id}/data.csv`} download>Download the table</a>{r.status !== 'running' && <button type="button" onClick={again}>Race again</button>}<button type="button" className="bad-text" onClick={() => { setAsk('delete'); setMenu(false) }}>Delete</button></div>}</div></div>
  return (
    <>
      {r.status === 'running' ? <Live key={r.id} race={r} onEnd={ended} /> : r.status === 'failed' ? <Card aside={actions} title={r.name}><Empty icon={<TriangleAlert size={26} />} title="This race has no result" text={r.step}><button type="button" className="btn main" onClick={again}>Race again</button></Empty></Card>
        : q && (tab === 'convergence' ? <Convergence r={q} /> : tab === 'trials' ? <Trials r={q} id={id} /> : tab === 'settings' ? <SettingsMap r={q} /> : tab === 'plan' ? <PlanPage r={q} /> : tab === 'use' ? <Use race={r} onChange={ended} /> : <ResultPage r={q} id={id} actions={actions} />)}
      {ask === 'rename' && <Dialog title="Rename race" onClose={() => setAsk('')}><form onSubmit={(e) => { e.preventDefault(); run(() => api.rename(id, name), () => { setAsk(''); ended() }) }}><label className="field"><span>Name</span><input value={name} maxLength={120} required onChange={(e) => setName(e.target.value)} /></label><button className="btn main">Save</button></form></Dialog>}
      {ask === 'delete' && <Dialog title="Delete this race?" onClose={() => setAsk('')}><p>All trials, the winning model, and {num(r.used)} scored rows will be gone. This cannot be undone.</p><div className="row"><button type="button" className="btn danger" onClick={() => run(() => api.deleteRace(id), () => { refresh(); go('/races'); toast('Race deleted.') })}>Delete</button><button type="button" className="btn" onClick={() => setAsk('')}>Keep it</button></div></Dialog>}
    </>
  )
}

function Live({ race, onEnd }: { race: FullRace; onEnd: () => void }) {
  const { toast } = useSession(), [trials, setTrials] = useState<LiveTrial[]>([]), [now, setNow] = useState({ progress: race.progress, step: race.step }), [stopping, setStopping] = useState(false), count = useRef(0)
  useEffect(() => {
    let on = true, t = 0
    const look = async () => {
      try { const v = await api.live(race.id, count.current); if (!on) return; if (v.trials.length) { count.current += v.trials.length; setTrials((a) => [...a, ...v.trials]) } setNow({ progress: v.progress, step: v.step }); if (v.status !== 'running') { onEnd(); return } } catch { /* try again */ }
      if (on) t = window.setTimeout(look, 700)
    }
    look()
    return () => { on = false; clearTimeout(t) }
  }, [race.id, onEnd])
  const best = (m: string) => trials.filter((t) => t.m === m && t.loss !== null).reduce<LiveTrial | null>((a, t) => (!a || t.loss! < a.loss! ? t : a), null), lead = ORDER.map(best).filter(Boolean).sort((a, b) => a!.loss! - b!.loss!)[0]
  return (
    <div className="stack"><Card title="The race is on" text={now.step} aside={<button type="button" className="btn" disabled={stopping} onClick={() => { setStopping(true); api.stop(race.id).catch((e: Error) => { toast(e.message, true); setStopping(false) }) }}><Square size={15} />{stopping ? 'Stopping after this trial' : 'Stop'}</button>}><progress max={100} value={now.progress} aria-label="Progress" />
      <div className="heads">{ORDER.map((m) => { const b = best(m), n = trials.filter((t) => t.m === m).length; return <div key={m} className={`m-${m} ${lead?.m === m ? 'lead' : ''}`}><Key m={m} long /><strong>{b ? fine(b.loss!) : 'waiting'}</strong><small>{num(n)} {n === 1 ? 'trial' : 'trials'}{lead?.m === m && ', best so far'}</small></div> })}</div></Card>
      <div className="grid wide-left"><Card title="Every trial" text="Lower is better. The line is the best result so far.">{trials.length > 1 ? <Dots trials={trials} height={360} /> : <p className="waiting">The first trials are running.</p>}</Card>
        <Card title="Latest trials"><ol className="ticker" aria-live="off">{trials.slice(-7).reverse().map((t) => <li key={t.id} className={`m-${t.m}`}><Key m={t.m} /><b>{t.loss === null ? 'broken' : fine(t.loss)}</b><small>{Object.values(t.v).map((v) => val(v)).join(', ')}</small><small>{secs(t.sec)}</small></li>)}</ol>{!trials.length && <p className="muted">{METHODS.bayes.name} starts with a few random trials, then it begins to choose.</p>}</Card></div></div>
  )
}
