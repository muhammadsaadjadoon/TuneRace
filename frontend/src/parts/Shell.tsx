import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Activity, Bell, BookOpen, ChartSpline, CircleAlert, CircleCheck, ClipboardList, Flag, FlaskConical, LayoutDashboard, LogOut, Menu, Moon, PackageCheck, PanelLeftClose, PanelLeftOpen, Plus, Search, Send, SlidersHorizontal, Sun, Table2, Trophy, UserRound, type LucideIcon } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ago, api, plural, type Notice, type Race } from '../api'
import { useSession } from '../session'
import Find from './Find'
import { Avatar, useOutside } from './ui'

const PAGES: Record<string, string> = { '': 'Dashboard', races: 'Races', deliveries: 'Deliveries', lab: 'Search lab', handbook: 'Handbook', settings: 'Account', new: 'New race' }
export const SECTIONS: [string, string, LucideIcon][] = [['', 'Result', Trophy], ['convergence', 'Convergence', ChartSpline], ['trials', 'Trials', Table2], ['settings', 'Settings map', SlidersHorizontal], ['plan', 'Production plan', ClipboardList], ['use', 'Use the winner', Send]]
const Tab = ({ to, icon: Icon, children, end }: { to: string; icon: LucideIcon; children: string; end?: boolean }) => <NavLink to={to} end={end} title={children}><Icon size={20} strokeWidth={1.8} /><span>{children}</span></NavLink>

/** The second row of side tabs: everything about the open race. */
function RaceTabs({ race }: { race: Race }) {
  const { races } = useSession(), go = useNavigate(), sub = useLocation().pathname.split('/')[3] ?? '', s = race.summary, bar = useRef<HTMLElement>(null)
  useEffect(() => { const a = bar.current?.querySelector<HTMLElement>('.active'); if (a && bar.current) bar.current.scrollLeft = a.offsetLeft - bar.current.offsetLeft - 40 }, [sub])
  const more: Record<string, string> = s ? { '': `${plural(s.trials, 'trial')}`, convergence: `${s.budget} steps each`, trials: 'Every attempt', settings: 'What matters', plan: 'What to use when', use: race.used ? `${plural(race.used, 'row')} scored` : 'Score new rows' } : {}
  return (
    <aside className="race-tabs" aria-label="Race">
      <label><span>Open race</span><select value={race.id} onChange={(e) => { const r = races.find((x) => x.id === e.target.value)!; go(`/races/${r.id}${r.status === 'done' && sub ? `/${sub}` : ''}`) }}>{races.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
      <nav ref={bar} aria-label="Race pages">{race.status === 'done' ? SECTIONS.map(([k, t, I]) => <NavLink key={k} to={`/races/${race.id}${k ? `/${k}` : ''}`} end><I size={19} strokeWidth={1.8} /><span>{t}<small>{more[k]}</small></span></NavLink>) : <NavLink to={`/races/${race.id}`} end><Activity size={19} /><span>{race.status === 'running' ? 'Live' : 'Race'}<small>{race.status === 'running' ? `${race.progress}% done` : 'Not finished'}</small></span></NavLink>}</nav>
      <dl><div><dt>Model</dt><dd>{race.model}</dd></div><div><dt>Target</dt><dd>{race.target.replaceAll('_', ' ')}</dd></div><div><dt>File</dt><dd title={race.file}>{race.file}</dd></div></dl>
    </aside>
  )
}

export default function Shell() {
  const { user, setUser, toast, dark, setDark, races } = useSession(), go = useNavigate(), { pathname } = useLocation()
  const [small, setSmall] = useState(() => { try { return localStorage.getItem('tunerace-side') === 'small' } catch { return false } }), [drawer, setDrawer] = useState(false), [find, setFind] = useState(false), [seenPath, setSeenPath] = useState(pathname)
  const [me, setMe] = useState(false), [bell, setBell] = useState(false), [notes, setNotes] = useState<Notice[]>([])
  if (seenPath !== pathname) { setSeenPath(pathname); setDrawer(false); setMe(false); setBell(false) }
  const meRef = useOutside(me, useCallback(() => setMe(false), [])), bellRef = useOutside(bell, useCallback(() => setBell(false), []))
  const load = useCallback(() => { api.notices().then(setNotes, () => undefined) }, [])
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t) }, [load, pathname, races])
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setFind(true) } }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [])
  const fold = () => { setSmall(!small); try { localStorage.setItem('tunerace-side', small ? 'wide' : 'small') } catch { /* storage can be blocked */ } }
  const leave = async () => { try { await api.logout() } catch { /* the cookie is gone either way */ } setUser(null); go('/login') }
  const [, part = '', id = '', sub = ''] = pathname.split('/'), open = part === 'races' && id ? races.find((r) => r.id === id) : undefined, fresh = notes.filter((n) => !n.seen).length, running = races.filter((r) => r.status === 'running')
  const showBell = () => { setBell(!bell); if (!bell && fresh) { api.seen().then(() => setTimeout(load, 1500), () => toast('Could not update the notifications.', true)) } }
  let title: ReactNode = PAGES[part] ?? 'Page'
  if (open) title = sub ? SECTIONS.find(([k]) => k === sub)?.[1] : open.name
  else if (part === 'deliveries' && id) title = `Delivery ${id}`
  return (
    <div className={`app ${small ? 'small' : ''} ${drawer ? 'drawer' : ''} ${open ? 'with-race' : ''}`}>
      <a href="#main" className="skip">Skip to content</a>
      <aside className="side" aria-label="Sidebar">
        <div className="side-top"><Link to="/" className="brand"><img src="/logo.svg" width={36} height={36} alt="" /><span>TuneRace</span></Link></div>
        <Link to="/new" className="start" title="New race"><Plus size={20} /><span>New race</span></Link>
        <nav aria-label="Main"><Tab to="/" end icon={LayoutDashboard}>Dashboard</Tab><Tab to="/races" icon={Flag}>Races</Tab><Tab to="/deliveries" icon={PackageCheck}>Deliveries</Tab><hr /><Tab to="/lab" icon={FlaskConical}>Search lab</Tab><Tab to="/handbook" icon={BookOpen}>Handbook</Tab><hr /><Tab to="/settings" icon={UserRound}>Account</Tab></nav>
        {running.map((r) => <Link key={r.id} to={`/races/${r.id}`} className="now" title={`${r.name}, ${r.progress}%`}><span><strong>{r.name}</strong><small>{r.progress}%</small></span><progress max={100} value={r.progress} aria-label={`Progress of ${r.name}`} /></Link>)}
        <button type="button" className="fold" aria-label={small ? 'Open the sidebar' : 'Fold the sidebar'} onClick={fold}>{small ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}<span>Fold</span></button>
        <div ref={meRef} className="me"><button type="button" aria-expanded={me} aria-label="Account menu" onClick={() => setMe(!me)}><Avatar user={user!} /><span><strong>{user!.name}</strong><small>{user!.guest ? 'Guest, kept for 7 days' : user!.role || user!.email}</small></span></button>
          {me && <div className="menu up">{user!.guest && <Link to="/register" className="btn main">Keep my work</Link>}<Link to="/settings"><UserRound size={17} />Account</Link><button type="button" onClick={leave}><LogOut size={17} />Sign out</button></div>}</div>
      </aside>
      <button type="button" className="shade" aria-label="Close the menu" tabIndex={-1} onClick={() => setDrawer(false)} />
      {open && <RaceTabs race={open} />}
      <div className="stage">
        <header className="top">
          <button type="button" className="icon burger" aria-label="Open the menu" onClick={() => setDrawer(true)}><Menu size={22} /></button>
          <div className="title">{(open || id) && <Link to={open && sub ? `/races/${id}` : `/${part}`}>{open && sub ? open.name : PAGES[part]}</Link>}<h1>{title}</h1></div>
          <button type="button" className="search" onClick={() => setFind(true)}><Search size={17} /><span>Search</span><kbd>Ctrl K</kbd></button>
          <button type="button" className="icon" aria-label={dark ? 'Use light colours' : 'Use dark colours'} onClick={() => setDark(!dark)}>{dark ? <Sun size={20} /> : <Moon size={20} />}</button>
          <div ref={bellRef} className="bell"><button type="button" className="icon" aria-label={fresh ? `Notifications, ${fresh} new` : 'Notifications'} aria-expanded={bell} onClick={showBell}><Bell size={20} />{fresh > 0 && <b>{fresh > 9 ? '9+' : fresh}</b>}</button>
            {bell && <div className="menu notices"><h2>Notifications</h2>{notes.length ? notes.slice(0, 8).map((n) => <Link key={n.id} to={`/races/${n.race_id}`} className={`${n.kind} ${n.seen ? '' : 'new'}`}>{n.kind === 'done' ? <CircleCheck size={19} /> : <CircleAlert size={19} />}<span><strong>{n.race}</strong>{n.text}<small>{ago(n.created)}</small></span></Link>) : <p>Finished races appear here.</p>}</div>}</div>
        </header>
        <main id="main" key={part + id}><Outlet /></main>
      </div>
      {find && <Find onClose={() => setFind(false)} />}
    </div>
  )
}
