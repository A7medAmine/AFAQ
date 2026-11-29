import { useEffect, useMemo, useState } from 'react'
import { Check } from 'lucide-react'
import { logActivity, run, supabase } from '../../lib/db'
import { toDateInput } from '../../lib/format'
import { CARD_STATUSES, GENDERS, MEMBER_STATUSES } from '../../lib/hr'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import { CheckField, SelectField, TextArea, TextField } from '../ui/Field'
import { normalizePhone, normalizeStudentId } from '../../../lib/contactFormats'
import joinEn from '../../../locales/en/join.json'

const DEPARTMENT_OPTIONS = Object.entries(joinEn.departments).map(([value, label]) => ({ value, label }))
const YEAR_OPTIONS = Object.entries(joinEn.years).map(([value, label]) => ({ value, label }))
const INTEREST_OPTIONS = Object.entries(joinEn.interestOptions).map(([value, label]) => ({ value, label }))
const SKILL_OPTIONS = Object.entries(joinEn.skillOptions).map(([value, label]) => ({ value, label }))

const blank = () => ({
  full_name: '',
  student_id: '',
  email: '',
  phone: '',
  department: '',
  study_year: '',
  interests: [],
  skills: [],
  team: '',
  status: 'active',
  card_status: 'active',
  joined_at: toDateInput(),
  left_at: '',
  birth_date: '',
  gender: '',
  notes: '',
  email_opt_out: false,
})

const fromMember = m => ({
  full_name: m.full_name || '',
  student_id: m.student_id || '',
  email: m.email || '',
  phone: m.phone || '',
  department: m.department || '',
  study_year: m.study_year || '',
  interests: Array.isArray(m.interests) ? m.interests : [],
  skills: Array.isArray(m.skills) ? m.skills : [],
  team: m.team || '',
  status: m.status || 'active',
  card_status: m.card_status || 'active',
  joined_at: m.joined_at || '',
  left_at: m.left_at || '',
  birth_date: m.birth_date || '',
  gender: m.gender || '',
  notes: m.notes || '',
  email_opt_out: !!m.email_opt_out,
})

/**
 * One form for adding and editing a member.
 * Adding a member is kept streamlined to the same fields as the club `/join`
 * form; editing an existing member also exposes HR lifecycle fields.
 * The member number is assigned by the database on insert and never edited.
 */
export default function MemberFormModal({ open, member, teams = [], onClose, onSaved }) {
  const editing = !!member
  const [form, setForm] = useState(blank)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setForm(member ? fromMember(member) : blank())
      setErrors({})
    }
  }, [open, member])

  const set = (key, value) => {
    setForm(f => ({ ...f, [key]: value }))
    setErrors(e => ({ ...e, [key]: undefined }))
  }

  const toggleItem = (key, value) => {
    setForm(f => ({
      ...f,
      [key]: f[key].includes(value) ? f[key].filter(v => v !== value) : [...f[key], value],
    }))
  }

  // Preserve any legacy/custom department, year, interest, or skill when editing.
  const departmentOptions = useMemo(() => {
    if (!form.department || DEPARTMENT_OPTIONS.some(o => o.value === form.department)) return DEPARTMENT_OPTIONS
    return [...DEPARTMENT_OPTIONS, { value: form.department, label: form.department }]
  }, [form.department])

  const yearOptions = useMemo(() => {
    if (!form.study_year || YEAR_OPTIONS.some(o => o.value === form.study_year)) return YEAR_OPTIONS
    return [...YEAR_OPTIONS, { value: form.study_year, label: form.study_year }]
  }, [form.study_year])

  const interestOptions = useMemo(() => {
    const known = new Set(INTEREST_OPTIONS.map(o => o.value))
    const extras = form.interests.filter(v => !known.has(v)).map(v => ({ value: v, label: v }))
    return extras.length ? [...INTEREST_OPTIONS, ...extras] : INTEREST_OPTIONS
  }, [form.interests])

  const skillOptions = useMemo(() => {
    const known = new Set(SKILL_OPTIONS.map(o => o.value))
    const extras = form.skills.filter(v => !known.has(v)).map(v => ({ value: v, label: v }))
    return extras.length ? [...SKILL_OPTIONS, ...extras] : SKILL_OPTIONS
  }, [form.skills])

  const submit = async () => {
    const next = {}
    if (!form.full_name.trim()) next.full_name = 'Enter the member’s full name.'
    if (!form.email.trim()) next.email = 'Enter an email address.'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = 'That is not a valid email address.'
    if (editing && form.left_at && form.joined_at && form.left_at < form.joined_at) {
      next.left_at = 'The leaving date is before the joining date.'
    }
    if (Object.keys(next).length) { setErrors(next); return }

    const text = v => v.trim() || null
    const payload = {
      full_name: form.full_name.trim(),
      email: form.email.trim().toLowerCase(),
      phone: text(normalizePhone(form.phone)),
      student_id: text(normalizeStudentId(form.student_id)),
      department: form.department || null,
      study_year: form.study_year || null,
      interests: form.interests,
      skills: form.skills,
      status: editing ? form.status : 'active',
      joined_at: editing ? (form.joined_at || null) : toDateInput(),
      ...(editing ? {
        team: text(form.team),
        left_at: form.left_at || null,
        birth_date: form.birth_date || null,
        gender: form.gender || null,
        notes: text(form.notes),
        email_opt_out: form.email_opt_out,
        card_status: form.card_status,
        updated_at: new Date().toISOString(),
      } : {}),
    }

    setSaving(true)
    const { ok, data } = editing
      ? await run(
          supabase.from('members').update(payload).eq('id', member.id).select('*').single(),
          { success: 'Changes saved.', failure: 'The changes did not save.' }
        )
      : await run(
          supabase.from('members').insert(payload).select('*').single(),
          { success: `${payload.full_name} added to the club.`, failure: 'The member was not added.' }
        )
    setSaving(false)
    if (!ok) return
    logActivity(editing ? 'updated' : 'created', 'members', data.id, { name: data.full_name })
    onSaved(data)
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={editing ? `Edit ${member.full_name}` : 'Add a member'}
      description={editing
        ? `Member number ${member.member_code || '—'} stays the same, so printed cards keep working.`
        : 'Add a member who joined in person using the same details as the club join form.'}
      footer={
        <>
          <Button onClick={onClose} data-dialog-dismiss="true">Cancel</Button>
          <Button variant="primary" onClick={submit} busy={saving} busyLabel="Saving…">
            {editing ? 'Save changes' : 'Add member'}
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        <Section title="Personal">
          <TextField
            label="Full name"
            required
            value={form.full_name}
            error={errors.full_name}
            onChange={e => set('full_name', e.target.value)}
            placeholder="Ahmed Mansouri"
          />
          <TextField
            label="Student ID"
            value={form.student_id}
            onChange={e => set('student_id', e.target.value)}
            placeholder="202331045123"
          />
          <TextField
            label="Email"
            type="email"
            required
            value={form.email}
            error={errors.email}
            onChange={e => set('email', e.target.value)}
            placeholder="ahmed@univ-bouira.dz"
          />
          <TextField
            label="Phone"
            value={form.phone}
            onChange={e => set('phone', e.target.value)}
            placeholder="06XX XX XX XX"
          />
        </Section>

        <Section title="Academic">
          <SelectField
            label="Department"
            value={form.department}
            onChange={e => set('department', e.target.value)}
          >
            <option value="">Select department…</option>
            {departmentOptions.map(d => (
              <option key={d.value} value={d.value}>{d.label}</option>
            ))}
          </SelectField>
          <SelectField
            label="Study year"
            value={form.study_year}
            onChange={e => set('study_year', e.target.value)}
          >
            <option value="">Select year…</option>
            {yearOptions.map(y => (
              <option key={y.value} value={y.value}>{y.label}</option>
            ))}
          </SelectField>
        </Section>

        <Section title="Interests & skills">
          <ChipGroup
            label="Areas of interest"
            options={interestOptions}
            selected={form.interests}
            onToggle={v => toggleItem('interests', v)}
          />
          <ChipGroup
            label="Skills"
            options={skillOptions}
            selected={form.skills}
            onToggle={v => toggleItem('skills', v)}
          />
        </Section>

        {editing && (
          <>
            <Section title="Membership">
              <TextField label="Team" value={form.team} onChange={e => set('team', e.target.value)}
                placeholder="Robotics" list="member-teams" hint="The cell or team they work in." />
              <datalist id="member-teams">{teams.map(t => <option key={t} value={t} />)}</datalist>
              <SelectField label="Status" value={form.status} onChange={e => set('status', e.target.value)}
                hint="Only active members’ cards verify.">
                {MEMBER_STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
              </SelectField>
              <TextField label="Joined on" type="date" value={form.joined_at} onChange={e => set('joined_at', e.target.value)} />
              <TextField label="Left on" type="date" value={form.left_at} error={errors.left_at}
                onChange={e => set('left_at', e.target.value)} />
              <SelectField label="Card" value={form.card_status} onChange={e => set('card_status', e.target.value)}
                hint="Mark a card lost to stop it verifying.">
                {CARD_STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
              </SelectField>
            </Section>

            <Section title="HR details">
              <TextField label="Date of birth" type="date" value={form.birth_date} onChange={e => set('birth_date', e.target.value)} />
              <SelectField label="Gender" value={form.gender} onChange={e => set('gender', e.target.value)}>
                {GENDERS.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}
              </SelectField>
              <TextArea label="Internal notes" value={form.notes} onChange={e => set('notes', e.target.value)}
                hint="Only admins see this." className="sm:col-span-2" />
              <div className="sm:col-span-2">
                <CheckField
                  label="No notification emails"
                  description="Leave this member out when announcements and events are emailed to members."
                  checked={form.email_opt_out}
                  onChange={v => set('email_opt_out', v)}
                />
              </div>
            </Section>
          </>
        )}
      </div>
    </Modal>
  )
}

function ChipGroup({ label, options, selected, onToggle }) {
  return (
    <div className="sm:col-span-2">
      <span className="adm-label">{label}</span>
      <div className="flex flex-wrap gap-2 mt-1">
        {options.map(opt => {
          const active = selected.includes(opt.value)
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onToggle(opt.value)}
              aria-pressed={active}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors"
              style={{
                border: `1px solid ${active ? 'var(--adm-signal)' : 'var(--adm-trace)'}`,
                background: active ? 'color-mix(in srgb, var(--adm-signal) 16%, transparent)' : 'var(--adm-board-sunk)',
                color: active ? 'var(--adm-silk)' : 'var(--adm-silk-dim)',
              }}
            >
              {active && <Check size={12} />}
              {opt.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function Section({ title, children }) {
  return (
    <fieldset>
      <legend className="adm-label mb-3" style={{ color: 'var(--adm-silk-faint)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
        {title}
      </legend>
      <div className="grid sm:grid-cols-2 gap-4">{children}</div>
    </fieldset>
  )
}
