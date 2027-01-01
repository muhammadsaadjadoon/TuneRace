import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Search } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useSession } from '../session'
import { SECTIONS } from './Shell'

const PAGES: [string, string, string][] = [['Dashboard', '/', 'overview home start'], ['Races', '/races', 'list all'], ['New race', '/new', 'create upload file'], ['Deliveries', '/deliveries', 'predictions scored rows'], ['Search lab', '/lab', 'demo learn try playground'], ['Handbook', '/handbook', 'learn help grid random bayesian'], ['Account', '/settings', 'profile password api key colours delete']]

/** Ctrl+K: go anywhere by typing a few letters. */
export default function Find({ onClose }: { onClose: () => void }) {
  const { races, dark, setDark } = useSession(), go = useNavigate(), ref = useRef<HTMLDialogElement>(null), [q, setQ] = useState(''), [at, setAt] = useState(0)
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal?.() }, [])
  const all = [...PAGES.map(([name, to, more]) => ({ name, sub: 'Page', more, run: () => go(to) })), ...races.flatMap((p) => (p.status === 'done' ? SECTIONS : SECTIONS.slice(0, 1)).map(([k, s]) => ({ name: k ? `${p.name}: ${s}` : p.name, sub: 'Race', more: s, run: () => go(`/races/${p.id}${k ? `/${k}` : ''}`) }))), { name: dark ? 'Use light colours' : 'Use dark colours', sub: 'Action', more: 'theme', run: () => setDark(!dark) }]
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), found = all.filter((x) => words.every((w) => `${x.name} ${x.more}`.toLowerCase().includes(w))).slice(0, 9), pick = (i: number) => { const x = found[i]; if (x) { onClose(); x.run() } }
  return (
    <dialog ref={ref} className="find" aria-label="Search" onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose() }}><div>
      <label><Search size={20} /><input autoFocus value={q} placeholder="Search pages and races" aria-label="Search pages and races" role="combobox" aria-expanded aria-controls="found" aria-activedescendant={found[at] ? `f${at}` : undefined} onChange={(e) => { setQ(e.target.value); setAt(0) }}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(found.length - 1, at + 1)) } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(0, at - 1)) } else if (e.key === 'Enter') { e.preventDefault(); pick(at) } }} /><kbd>Esc</kbd></label>
      <ul id="found" role="listbox">{found.map((x, i) => <li key={x.name + x.sub} id={`f${i}`} role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => pick(i)}><span>{x.name}</span><small>{x.sub}</small><ArrowRight size={16} /></li>)}{!found.length && <li className="none">Nothing matches “{q}”.</li>}</ul></div></dialog>
  )
}
