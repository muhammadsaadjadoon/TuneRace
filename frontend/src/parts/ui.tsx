import { useEffect, useRef, useState, type ReactNode } from 'react'
import { FileUp, X } from 'lucide-react'
import { METHODS, type Method, type User } from '../api'

export function useWidth<T extends HTMLElement>(first = 600): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null), [w, setW] = useState(first)
  useEffect(() => {
    if (!ref.current) return
    const o = new ResizeObserver(([e]) => { if (e.contentRect.width > 0) setW(Math.round(e.contentRect.width)) })
    o.observe(ref.current)
    return () => o.disconnect()
  }, [])
  return [ref, w]
}

export function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const f = (e: PointerEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) close() }
    window.addEventListener('pointerdown', f)
    window.addEventListener('keydown', f)
    return () => { window.removeEventListener('pointerdown', f); window.removeEventListener('keydown', f) }
  }, [open, close])
  return ref
}

export function Card({ title, text, aside, children, className = '' }: { title?: ReactNode; text?: ReactNode; aside?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || aside) && <header className="card-head"><div>{title && <h2>{title}</h2>}{text && <p>{text}</p>}</div>{aside}</header>}
      {children}
    </section>
  )
}

export function Seg<T extends string>({ value, options, onPick, name }: { value: T; options: [T, string][]; onPick: (v: T) => void; name: string }) {
  return <div className="seg" role="group" aria-label={name}>{options.map(([v, s]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onPick(v)}>{s}</button>)}</div>
}

export const Key = ({ m, long = false }: { m: Method; long?: boolean }) => <span className={`key m-${m}`}><i />{long ? METHODS[m].name : METHODS[m].short}</span>

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal?.() }, [])
  return (
    <dialog ref={ref} className="dialog" aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose() }}>
      <div><header><h2>{title}</h2><button type="button" className="icon" aria-label="Close" onClick={onClose}><X size={20} /></button></header>{children}</div>
    </dialog>
  )
}

export function Drop({ busy, text, onFile, small = false }: { busy: string; text: string; onFile: (f: File) => void; small?: boolean }) {
  const [over, setOver] = useState(false)
  return (
    <label className={`drop ${over ? 'over' : ''} ${small ? 'small' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f && !busy) onFile(f) }}>
      <input type="file" accept=".csv,.tsv,.txt,.xlsx,.xlsm,.parquet,.pq" disabled={!!busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = '' }} />
      <span className="drop-icon"><FileUp size={24} /></span><strong>{busy || 'Choose a file or drop it here'}</strong><span>{text}</span>
    </label>
  )
}

export function Avatar({ user, size = 36 }: { user: User; size?: number }) {
  const letters = user.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()
  return <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38 }}>{user.avatar ? <img src={user.avatar} alt="" /> : letters}</span>
}

export const Empty = ({ icon, title, text, children }: { icon: ReactNode; title: string; text: string; children?: ReactNode }) => <div className="empty"><span>{icon}</span><h2>{title}</h2><p>{text}</p>{children && <div className="row">{children}</div>}</div>
export const Loading = ({ rows = 3 }: { rows?: number }) => <div className="skeleton" role="status" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <i key={i} />)}</div>

