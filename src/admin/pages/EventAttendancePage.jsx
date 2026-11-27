import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Camera, Check, ClipboardCheck, Printer, RefreshCw } from 'lucide-react'
import { read, readAll, supabase } from '../lib/db'
import { formatDate, formatDateTime } from '../lib/format'
import { parseEventPass } from '../../lib/eventPass'
import PageHeader from '../components/ui/PageHeader'
import Panel, { PanelHead } from '../components/ui/Panel'
import Button from '../components/ui/Button'
import Badge from '../components/ui/Badge'
import CameraScanner from '../components/ui/CameraScanner'
import EmptyState, { ErrorState } from '../components/ui/EmptyState'

const eventQuery = () => supabase.from('events').select('id, title_en, date', { count: 'exact' }).order('date', { ascending: false }).order('id')

// Read the complete roster for printing, including registrations beyond the
// first API page. Refresh a visible door station to pick up other staff's marks.
function useList(build, live = false) {
  const [result, setResult] = useState(null)
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    let active = true, loading = false
    const load = async () => {
      if (loading) return
      loading = true
      const next = await readAll(build)
      loading = false
      if (active) setResult(next)
    }
    load()
    const refreshVisible = () => { if (!document.hidden) load() }
    const timer = live && window.setInterval(refreshVisible, 30000)
    if (live) window.addEventListener('focus', refreshVisible)
    return () => {
      active = false
      if (live) { window.clearInterval(timer); window.removeEventListener('focus', refreshVisible) }
    }
  }, [build, revision, live])
  return [result, () => setRevision(n => n + 1)]
}

export default function EventAttendancePage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [events, retry] = useList(eventQuery)
  const event = events?.data?.find(e => String(e.id) === id)

  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Operate" title="Event attendance" description="Scan an entry pass at the door, or mark names from a paper roster."
        actions={<Button icon={ArrowLeft} onClick={() => navigate(`/admin/registrations${event ? `?event=${event.id}` : ''}`)}>Registrations</Button>} />
      {!events ? <p role="status">Loading events…</p>
        : !events.ok ? <ErrorState message={events.message} onRetry={retry} />
        : <label className="block max-w-lg text-sm font-semibold">Event
          <select className="adm-input mt-1" value={event?.id ?? ''} onChange={e => navigate(e.target.value ? `/admin/events/${e.target.value}/check-in` : '/admin/registrations/attendance')}>
            <option value="">Choose an event…</option>
            {events.data.map(e => <option key={e.id} value={e.id}>{e.title_en} · {formatDate(e.date)}</option>)}
          </select>
        </label>}
      {event ? <EventRoster key={event.id} event={event} /> : events?.ok && <Panel><EmptyState compact icon={ClipboardCheck}
        title={id ? 'Event not found' : events.data.length ? 'Choose an event to open its roster' : 'No events yet'} /></Panel>}
    </div>
  )
}

function EventRoster({ event }) {
  const query = useCallback(() => supabase.from('event_registrations')
    .select('id, full_name, email, attendance:event_attendance(checked_in_at)', { count: 'exact' })
    .eq('event_id', event.id).eq('status', 'approved').order('full_name').order('id'), [event.id])
  const [roster, refresh] = useList(query, true)
  const [camera, setCamera] = useState(false)
  const [search, setSearch] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [marks, setMarks] = useState({})
  const [busy, setBusy] = useState({})
  const pending = useRef(new Set())
  const rows = roster?.data || []
  const stamp = r => marks[r.id] || (Array.isArray(r.attendance) ? r.attendance[0] : r.attendance)?.checked_in_at
  const present = rows.filter(stamp).length
  const term = search.trim().toLowerCase()
  const visible = rows.filter(r => !term || [r.full_name, r.email, `#${r.id}`].some(v => v?.toLowerCase().includes(term)))

  const checkIn = async args => {
    const key = args.p_registration_id ?? args.p_pass_token
    if (pending.current.has(key)) return
    pending.current.add(key)
    setBusy(current => ({ ...current, [key]: true }))
    const { ok, data, message } = await read(supabase.rpc('admin_event_check_in', { p_event_id: event.id, ...args }))
    pending.current.delete(key)
    setBusy(current => { const next = { ...current }; delete next[key]; return next })
    if (!ok) { setFeedback({ tone: 'fault', text: message }); return }
    if (data?.status !== 'present' && data?.status !== 'already_present') {
      setFeedback({ tone: 'fault', text: 'No approved registration matches this pass for this event.' }); return
    }
    setMarks(current => ({ ...current, [data.registration_id]: data.checked_in_at }))
    if (!rows.some(r => r.id === data.registration_id)) refresh()
    const duplicate = data.status === 'already_present'
    setFeedback({ tone: duplicate ? 'wait' : 'ok', text: duplicate
      ? `${data.name} was already checked in at ${formatDateTime(data.checked_in_at)}.`
      : `${data.name} is now present.` })
  }

  const scan = text => {
    const pass = parseEventPass(text)
    if (pass) checkIn(pass)
    else setFeedback({ tone: 'fault', text: 'Unrecognized QR code. Use the event entry pass from email or Portal → Events.' })
  }

  if (!roster) return <p role="status">Loading the approved roster…</p>
  if (!roster.ok) return <Panel><ErrorState message={roster.message} onRetry={refresh} /></Panel>
  return (
    <>
      <Panel>
        <PanelHead title="Scan an entry pass" description="Use this device’s camera or a USB QR scanner."
          action={<Button icon={Camera} aria-expanded={camera} onClick={() => setCamera(v => !v)}>{camera ? 'Stop camera' : 'Start camera'}</Button>} />
        <div className="p-4 space-y-3">
          {camera && <div className="max-w-md"><CameraScanner onScan={scan} /></div>}
          <form className="flex flex-wrap items-center gap-2" onSubmit={e => {
            e.preventDefault(); const input = e.currentTarget.elements.pass; scan(input.value); input.value = ''; input.focus()
          }}>
            <input name="pass" aria-label="Entry pass code" className="adm-input flex-1 min-w-40 max-w-md" autoComplete="off" placeholder="Scan or paste the pass code" required />
            <Button type="submit">Check pass</Button>
          </form>
          <div role="status" className="text-sm font-semibold" style={{ color: feedback && `var(--adm-${feedback.tone})` }}>{feedback?.text}</div>
        </div>
      </Panel>
      <Panel>
        <PanelHead title="Approved roster" description={`${present} of ${rows.length} present`}
          action={<Button icon={Printer} disabled={!rows.length} onClick={() => window.print()}>Print roster</Button>} />
        <div className="flex flex-wrap items-center gap-2 p-4">
          <input type="search" className="adm-input flex-1 min-w-40 max-w-md" aria-label="Search roster" placeholder="Search by name, email or registration #" value={search} onChange={e => setSearch(e.target.value)} />
          <Button size="sm" icon={RefreshCw} onClick={refresh}>Refresh</Button>
        </div>
        {!visible.length ? <EmptyState compact icon={ClipboardCheck} title={rows.length ? 'No matches' : 'No approved registrations yet'}
          description={rows.length ? 'Try the name or registration number on the paper roster.' : 'Approve registrations to add names here.'} />
          : <div className="overflow-x-auto"><table className="adm-table">
            <thead><tr><th scope="col">Registrant</th><th scope="col">Reg. #</th><th scope="col">Attendance</th></tr></thead>
            <tbody>{visible.map(r => <tr key={r.id}>
              <td><strong>{r.full_name}</strong><small className="block">{r.email}</small></td><td>#{r.id}</td>
              <td>{stamp(r) ? <><Badge tone="ok">Present</Badge><small className="block">{formatDateTime(stamp(r))}</small></>
                : <Button size="sm" icon={Check} busy={!!busy[r.id]} busyLabel="Saving…" aria-label={`Mark ${r.full_name} present`} onClick={() => checkIn({ p_registration_id: r.id })}>Mark present</Button>}</td>
            </tr>)}</tbody>
          </table></div>}
      </Panel>
      <PaperRoster event={event} rows={rows} stamp={stamp} />
    </>
  )
}

function PaperRoster({ event, rows, stamp }) {
  useEffect(() => {
    document.body.classList.add('adm-print-mode')
    return () => document.body.classList.remove('adm-print-mode')
  }, [])
  return createPortal(<div className="adm-print-root adm-attendance-paper" dir="ltr">
    <h1>{event.title_en} · Attendance</h1>
    <p>{formatDate(event.date)} · {rows.length} approved · Tick each person present, then enter the marks under Event attendance.</p>
    <table><thead><tr><th scope="col">Reg. #</th><th scope="col">Name</th><th scope="col">Present</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.id}><td>#{r.id}</td><td>{r.full_name}</td><td><span className="adm-paper-check">{stamp(r) ? '✓' : ''}</span></td></tr>)}</tbody>
    </table>
  </div>, document.body)
}
