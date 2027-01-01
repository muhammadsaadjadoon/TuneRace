import { useEffect, useState, type FormEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api, METHODS, ORDER, type User } from '../api'
import { useSession } from '../session'

const SHOWN = { grid: [0, 0, 22, 22, 48, 48, 48, 71, 71, 71, 71, 78], random: [0, 14, 30, 30, 52, 52, 66, 66, 66, 74, 74, 83], bayes: [0, 14, 30, 30, 52, 73, 84, 90, 94, 96, 98, 100] }

export default function SignIn({ mode }: { mode: 'login' | 'register' }) {
  const { user, setUser } = useSession(), go = useNavigate(), state = useLocation().state as { from?: string } | null, [k, setK] = useState(0)
  const [f, setF] = useState({ name: '', email: '', password: '' }), [error, setError] = useState(''), [busy, setBusy] = useState(false), [see, setSee] = useState(false), up = mode === 'register', keep = up && user?.guest
  useEffect(() => { if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setK(11); return } const t = setInterval(() => setK((v) => Math.min(11, v + 1)), 380); return () => clearInterval(t) }, [])
  const set = (n: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [n]: e.target.value })
  const run = async (work: () => Promise<{ user: User }>) => { setBusy(true); setError(''); try { const r = await work(); setUser(r.user); go(state?.from ?? '/', { replace: true }) } catch (e) { setError((e as Error).message); setBusy(false) } }
  const send = (e: FormEvent) => { e.preventDefault(); run(() => (up ? api.register(f) : api.login(f))) }
  return (
    <main className="signin">
      <section aria-hidden><div className="demo">{ORDER.map((m) => <div key={m} className={`m-${m}`}><span>{METHODS[m].name}</span><p><i style={{ width: `${SHOWN[m][k]}%` }} /><b style={{ left: `${SHOWN[m][k]}%` }} /></p></div>)}</div><p>Same model. Same rows. Same number of trials.</p></section>
      <form onSubmit={send}>
        <span className="brand"><img src="/logo.svg" width={40} height={40} alt="" /><span>TuneRace</span></span><h1>{keep ? 'Keep your work' : up ? 'Create your account' : 'Sign in'}</h1><p className="muted">{keep ? 'Your races move into the new account.' : up ? 'It stays on this computer. No email is sent.' : 'Find the best settings for your model, and the best way to search for them.'}</p>
        {up && <label className="field"><span>Name</span><input value={f.name} onChange={set('name')} autoComplete="name" required maxLength={80} /></label>}
        <label className="field"><span>Email</span><input type="email" value={f.email} onChange={set('email')} autoComplete="email" required /></label>
        <div className="field"><label htmlFor="pw">Password</label><span className="with-icon"><input id="pw" type={see ? 'text' : 'password'} value={f.password} onChange={set('password')} autoComplete={up ? 'new-password' : 'current-password'} required minLength={up ? 8 : 1} /><button type="button" className="icon" aria-label={see ? 'Hide password' : 'Show password'} onClick={() => setSee(!see)}>{see ? <EyeOff size={18} /> : <Eye size={18} />}</button></span>{up && <small>At least 8 characters</small>}</div>
        {error && <p className="alert" role="alert">{error}</p>}
        <button className="btn main big" disabled={busy}>{up ? 'Create account' : 'Sign in'}</button>{!user && <button type="button" className="btn big" disabled={busy} onClick={() => run(api.guest)}>Continue as a guest</button>}
        <p className="muted">{up ? <>You have an account? <Link to="/login" state={state}>Sign in</Link></> : <>New here? <Link to="/register" state={state}>Create an account</Link></>}</p><small>© 2027 Muhammad Saad Jadoon. All rights reserved.</small></form>
    </main>
  )
}
