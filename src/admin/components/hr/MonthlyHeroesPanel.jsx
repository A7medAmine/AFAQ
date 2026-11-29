import { useState } from 'react'
import { Crown, X } from 'lucide-react'
import { monthLabel, useHeroMonth } from '../../../lib/monthlyHeroes'
import { describeError, logActivity, run, supabase } from '../../lib/db'
import useAdminStore from '../../store/adminStore'
import Button, { IconButton } from '../ui/Button'
import { ErrorState } from '../ui/EmptyState'
import Panel, { PanelHead } from '../ui/Panel'
import SearchPicker from '../ui/SearchPicker'

const memberLabel = m => <>{m.name} <span className="adm-data text-xs" style={{ color: 'var(--adm-silk-dim)' }}>{m.member_code}</span></>

export default function MonthlyHeroesPanel() {
  const userId = useAdminStore(s => s.adminProfile?.user_id)
  const { data, error, reload } = useHeroMonth(supabase, 'admin_monthly_heroes', userId)
  return (
    <Panel className="mb-5">
      <PanelHead eyebrow={data ? monthLabel(data.month) : 'Recognition'} title="Hero of the Month"
        description="Heroes appear on the homepage and receive a crowned avatar frame, a member card, and a shareable award poster for the month." />
      {error ? <ErrorState message={describeError(error)} onRetry={reload} /> : !data ? (
        <p className="p-4 text-sm" role="status">Loading this month's members…</p>
      ) : <AwardEditor key={data.month} data={data} reload={reload} />}
    </Panel>
  )
}

function AwardEditor({ data: { month, members }, reload }) {
  const [pickedId, setPickedId] = useState(null)
  const [busy, setBusy] = useState(null)
  const heroes = members.filter(m => m.awarded)
  const options = members.filter(m => m.active && !m.awarded)
  const picked = options.find(m => m.id === pickedId)

  const change = async (member, awarded) => {
    setBusy(member.id)
    const { ok } = await run(supabase.rpc('set_monthly_hero', {
      p_member_id: member.id, p_month: `${month}-01`, p_awarded: awarded,
    }), { success: awarded ? `${member.name} is now a Hero of the Month.` : `Award removed for ${member.name}.` })
    if (ok) logActivity(awarded ? 'created' : 'deleted', 'monthly_heroes', member.id, { name: member.name, month })
    setBusy(null)
    reload()
  }

  return (
    <div className="grid gap-5 p-4 md:grid-cols-2">
      <div>
        <p className="adm-label">This month's heroes</p>
        {heroes.length ? <ul className="space-y-1.5">{heroes.map(m => (
          <li key={m.id} className="flex items-center gap-2 text-sm">
            <Crown size={16} aria-hidden="true" style={{ color: 'var(--adm-wait)' }} />
            <span className="min-w-0 flex-1">{memberLabel(m)}{!m.active && ' · Inactive (hidden)'}</span>
            <IconButton icon={X} label={`Remove award for ${m.name}`} disabled={busy !== null} onClick={() => change(m, false)} />
          </li>
        ))}</ul> : <p className="text-sm" style={{ color: 'var(--adm-silk-dim)' }}>No heroes named yet.</p>}
      </div>
      <div>
        <SearchPicker label="Award an active member" placeholder="Search by name or member code" options={options}
          value={picked} onChange={m => setPickedId(m?.id ?? null)} getKey={m => m.id} getCode={m => m.member_code}
          getSearchText={m => `${m.name} ${m.member_code || ''}`} renderOption={memberLabel} emptyText="No eligible members match." />
        <Button className="mt-2" variant="primary" icon={Crown} disabled={!picked || busy !== null}
          busy={!!picked && busy === picked.id} busyLabel="Awarding…" onClick={() => change(picked, true)}>Award hero</Button>
      </div>
    </div>
  )
}
