import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { api, type Race, type User } from './api'
import { SessionContext } from './session'
import Shell from './parts/Shell'
import SignIn from './pages/SignIn'
import Dashboard from './pages/Dashboard'
import Races from './pages/Races'
import NewRace from './pages/NewRace'
import RacePage from './pages/Race'
import Report from './pages/Report'
import Deliveries from './pages/Deliveries'
import DeliveryPage from './pages/Delivery'
import Lab from './pages/Lab'
import Handbook from './pages/Handbook'
import Settings from './pages/Settings'

const TITLES: Record<string, string> = { '/login': 'Sign in', '/register': 'Create account', '/': 'Dashboard', '/races': 'Races', '/new': 'New race', '/deliveries': 'Deliveries', '/lab': 'Search lab', '/handbook': 'Handbook', '/settings': 'Account' }

/** After signing in, go back to the page the person wanted. */
function GoBack() {
  const from = (useLocation().state as { from?: string } | null)?.from
  return <Navigate to={from ?? '/'} replace />
}

export default function App() {
  const [user, setUser] = useState<User | null>(null), [ready, setReady] = useState(false), [offline, setOffline] = useState(''), [races, setRaces] = useState<Race[]>([])
  const [notes, setNotes] = useState<{ id: number; text: string; bad: boolean }[]>([]), [dark, setDarkState] = useState(() => document.documentElement.dataset.theme === 'dark')
  const { pathname, search } = useLocation()
  const toast = useCallback((text: string, bad = false) => {
    const id = Date.now() + Math.random()
    setNotes((n) => [...n.slice(-2), { id, text, bad }])
    setTimeout(() => setNotes((n) => n.filter((x) => x.id !== id)), bad ? 7000 : 3200)
  }, [])
  const setDark = useCallback((on: boolean) => {
    document.documentElement.dataset.theme = on ? 'dark' : 'light'
    try { localStorage.setItem('tunerace-theme', on ? 'dark' : 'light') } catch { /* storage can be blocked */ }
    setDarkState(on)
  }, [])
  const refresh = useCallback(() => { api.races().then(setRaces, () => undefined) }, [])
  useEffect(() => {
    api.me().then((r) => { setUser(r.user); setReady(true) }, (e: Error) => { setOffline(e.message); setReady(true) })
    const out = () => setUser(null)
    window.addEventListener('tunerace-signed-out', out)
    return () => window.removeEventListener('tunerace-signed-out', out)
  }, [])
  const id = user?.id
  useEffect(() => { if (id) refresh(); else setRaces([]) }, [id, refresh])
  const running = races.some((p) => p.status === 'running')
  useEffect(() => { if (!running) return; const t = setInterval(refresh, 1500); return () => clearInterval(t) }, [running, refresh])
  useEffect(() => { window.scrollTo(0, 0); if (TITLES[pathname]) document.title = `${TITLES[pathname]} | TuneRace` }, [pathname])
  const session = useMemo(() => ({ user, setUser, toast, dark, setDark, races, refresh }), [user, toast, dark, setDark, races, refresh])
  const gate = !ready ? <p className="opening" role="status"><img src="/logo.svg" width={54} height={54} alt="" />Opening TuneRace</p> : user ? <Outlet /> : <Navigate to="/login" replace state={{ from: pathname + search }} />
  const signed = ready && user && !user.guest
  return (
    <SessionContext.Provider value={session}>
      {offline && <p className="alert" role="alert">{offline}</p>}
      <Routes>
        <Route path="/login" element={signed ? <GoBack /> : <SignIn key="in" mode="login" />} />
        <Route path="/register" element={signed ? <GoBack /> : <SignIn key="up" mode="register" />} />
        <Route element={gate}>
          <Route path="/races/:id/report" element={<Report />} />
          <Route element={<Shell />}>
            <Route path="/" element={<Dashboard />} /><Route path="/races" element={<Races />} /><Route path="/new" element={<NewRace />} /><Route path="/races/:id/:tab?" element={<RacePage />} />
            <Route path="/deliveries" element={<Deliveries />} /><Route path="/deliveries/:id" element={<DeliveryPage />} /><Route path="/lab" element={<Lab />} /><Route path="/handbook" element={<Handbook />} /><Route path="/settings" element={<Settings />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <div className="toasts" aria-live="polite">{notes.map((n) => <p key={n.id} className={n.bad ? 'bad' : ''}>{n.text}</p>)}</div>
    </SessionContext.Provider>
  )
}
