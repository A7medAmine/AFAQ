import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Minus, PackageCheck, PackageMinus, PackageX, Plus, ScrollText, Trash2, User } from 'lucide-react'
import { logActivity, read, supabase } from '../lib/db'
import useAdminStore from '../store/adminStore'
import PageHeader, { FilterTabs } from '../components/ui/PageHeader'
import DataTable from '../components/ui/DataTable'
import Drawer, { DetailRow } from '../components/ui/Drawer'
import EmptyState, { ErrorState } from '../components/ui/EmptyState'
import Panel from '../components/ui/Panel'
import Button, { IconButton } from '../components/ui/Button'
import ExportMenu from '../components/ui/ExportMenu'
import { StatusBadge } from '../components/ui/Badge'
import { CheckField, TextArea, TextField } from '../components/ui/Field'
import SearchPicker from '../components/ui/SearchPicker'
import { formatDate, formatDateTime } from '../lib/format'

const TABS = [
  { value: 'checkout', label: 'Check out' },
  { value: 'return', label: 'Return' },
  { value: 'history', label: 'History' },
]

const kindLabel = record => (record.kind === 'issue' ? 'Handed out' : 'Loan')

// A due date picked as "YYYY-MM-DD" means the end of that day locally —
// `new Date('YYYY-MM-DD')` is UTC midnight and flagged loans overdue early.
function endOfDay(dateString) {
  return new Date(`${dateString}T23:59:59`).toISOString()
}

function isOverdue(record, now = Date.now()) {
  return record.status === 'active' && record.expected_return_at && new Date(record.expected_return_at).getTime() < now
}

function txStatus(records) {
  if (records.some(r => r.computedStatus === 'overdue')) return 'overdue'
  if (records.some(r => r.status === 'active')) return 'active'
  if (records.every(r => r.status === 'consumed')) return 'consumed'
  if (records.some(r => r.status === 'consumed' || r.status === 'partially_consumed')) return 'partially_consumed'
  return 'returned'
}

function formatItemsSummary(records) {
  if (!records.length) return '—'
  const first = records[0]
  const qty = first.quantity ?? 1
  const lead = `${qty > 1 ? `${qty} × ` : ''}${first.item?.name || 'Item'}`
  if (records.length === 1) return lead
  return `${lead} + ${records.length - 1} more`
}

/**
 * Group individual `borrow_records` rows into checkout transactions per person.
 * Records created together share `batch_id`; older rows without one stay
 * separate so unrelated loans are never merged.
 */
function groupTransactions(records) {
  const groups = new Map()
  for (const r of records) {
    const key = r.batch_id || `legacy:${r.id}`
    let list = groups.get(key)
    if (!list) {
      list = []
      groups.set(key, list)
    }
    list.push(r)
  }

  const transactions = []
  for (const [id, recs] of groups) {
    const first = recs[0]
    const borrowerName = first.member?.full_name || first.borrower_name || '—'
    const memberCode = first.member?.member_code || null
    const loanRecs = recs.filter(r => r.kind !== 'issue')
    const issueRecs = recs.filter(r => r.kind === 'issue')
    const activeRecords = recs.filter(r => r.status === 'active' && r.item)
    const totalUnits = recs.reduce((s, r) => s + (r.quantity ?? 1), 0)
    const expectedReturnAt = recs.find(r => r.expected_return_at)?.expected_return_at || null

    let returnedAt = null
    if (loanRecs.length > 0 && loanRecs.every(r => r.status !== 'active')) {
      const timestamps = loanRecs.map(r => r.returned_at).filter(Boolean).sort()
      returnedAt = timestamps.length ? timestamps[timestamps.length - 1] : null
    }

    const kindSummary = loanRecs.length && issueRecs.length
      ? 'Mixed'
      : issueRecs.length
        ? 'Handed out'
        : 'Loan'

    const itemsSearchText = recs
      .map(r => [r.item?.name, r.item?.asset_code].filter(Boolean).join(' '))
      .join(' ')

    transactions.push({
      id,
      batchId: first.batch_id || null,
      records: recs,
      activeRecords,
      member: first.member || null,
      memberId: first.member_id || null,
      borrowerName,
      memberCode,
      purpose: first.purpose || '',
      noteOut: first.condition_note_out || '',
      checkedOutAt: first.checked_out_at,
      expectedReturnAt,
      returnedAt,
      loanCount: loanRecs.length,
      issueCount: issueRecs.length,
      totalItems: recs.length,
      totalUnits,
      computedStatus: txStatus(recs),
      kindSummary,
      itemsSummary: formatItemsSummary(recs),
      itemsSearchText,
      searchText: [borrowerName, memberCode, first.purpose, itemsSearchText].filter(Boolean).join(' '),
    })
  }
  return transactions
}

export default function BorrowingPage() {
  const [tab, setTab] = useState('checkout')
  const [returnTxId, setReturnTxId] = useState(null)
  const [rows, setRows] = useState([])
  const [items, setItems] = useState([])
  const [members, setMembers] = useState([])
  const [state, setState] = useState({ loading: true, error: null })

  const load = useCallback(async () => {
    setState(s => ({ ...s, error: null }))
    const [records, itemList, memberList] = await Promise.all([
      read(
        supabase
          .from('borrow_records')
          .select('*, item:inventory_items(id, name, asset_code, category, location, status, quantity, on_loan, tracking_mode), member:members(full_name, member_code)')
          .order('checked_out_at', { ascending: false })
      ),
      read(
        supabase.from('inventory_items')
          .select('id, name, asset_code, category, location, status, quantity, on_loan, tracking_mode')
          .neq('status', 'retired')
          .order('name')
      ),
      read(supabase.from('members').select('id, full_name, member_code, email, department').order('full_name')),
    ])
    const failed = [records, itemList, memberList].find(r => !r.ok)
    if (failed) { setState({ loading: false, error: failed.message }); return }
    setRows(records.data || [])
    setItems(itemList.data || [])
    setMembers(memberList.data || [])
    setState({ loading: false, error: null })
  }, [])

  useEffect(() => { load() }, [load])

  const withOverdue = useMemo(() => {
    const now = Date.now()
    return rows.map(r => ({ ...r, computedStatus: isOverdue(r, now) ? 'overdue' : r.status }))
  }, [rows])

  const transactions = useMemo(() => groupTransactions(withOverdue), [withOverdue])
  const activeLoans = useMemo(() => withOverdue.filter(r => r.status === 'active' && r.item), [withOverdue])
  const activeTransactions = useMemo(
    () => transactions.filter(tx => tx.activeRecords.length > 0),
    [transactions]
  )
  const overdueTxCount = activeTransactions.filter(tx => tx.computedStatus === 'overdue').length

  const openReturnFor = txId => {
    setReturnTxId(txId)
    setTab('return')
  }

  return (
    <div>
      <PageHeader
        eyebrow="Operate"
        title="Borrowing"
        description="Lend tools that come back, or hand out parts that get used in a build. Every checkout is recorded as a transaction linked to a member."
        actions={tab === 'history' && (
          <ExportMenu
            filename={`borrowing-history-${new Date().toISOString().slice(0, 10)}`}
            title="Borrowing transactions"
            subtitle={formatDateTime(new Date())}
            headers={['Member', 'Member code', 'Items', 'Total units', 'Type', 'For', 'Checked out', 'Due', 'Returned', 'Status']}
            rows={transactions.map(tx => [
              tx.borrowerName,
              tx.memberCode || '',
              tx.records.map(r => `${(r.quantity ?? 1) > 1 ? `${r.quantity} × ` : ''}${r.item?.name || 'Item'}`).join(', '),
              tx.totalUnits,
              tx.kindSummary,
              tx.purpose || '',
              formatDateTime(tx.checkedOutAt),
              tx.expectedReturnAt ? formatDate(tx.expectedReturnAt) : '',
              tx.returnedAt ? formatDateTime(tx.returnedAt) : '',
              tx.computedStatus,
            ])}
            statusColumnIndex={9}
            disabled={!transactions.length}
          />
        )}
      />

      <div className="flex flex-wrap items-center gap-4 mb-6">
        <FilterTabs
          options={TABS.map(t => ({ ...t }))}
          value={tab}
          onChange={next => {
            if (next !== 'return') setReturnTxId(null)
            setTab(next)
          }}
          label="Section"
        />
        {activeTransactions.length > 0 && (
          <span className="text-xs" style={{ color: overdueTxCount ? 'var(--adm-fault)' : 'var(--adm-silk-faint)' }}>
            {activeTransactions.length} active {activeTransactions.length === 1 ? 'transaction' : 'transactions'} ({activeLoans.length} {activeLoans.length === 1 ? 'item' : 'items'})
            {overdueTxCount > 0 ? `, ${overdueTxCount} overdue` : ''}
          </span>
        )}
      </div>

      {state.error ? (
        <Panel><ErrorState message={state.error} onRetry={load} /></Panel>
      ) : (
        <>
          {tab === 'checkout' && <CheckOutForm items={items} members={members} loading={state.loading} onDone={load} />}
          {tab === 'return' && (
            <ReturnForm
              loans={activeLoans}
              items={items}
              loading={state.loading}
              initialTxId={returnTxId}
              onClearInitial={() => setReturnTxId(null)}
              onDone={load}
            />
          )}
          {tab === 'history' && (
            <HistoryTable
              transactions={transactions}
              loading={state.loading}
              onReturnTransaction={openReturnFor}
            />
          )}
        </>
      )}
    </div>
  )
}

/** Units on the shelf right now — the rest are out on loan. */
const available = item => (item.quantity ?? 1) - (item.on_loan || 0)

const UNAVAILABLE = { borrowed: 'all out', out_of_stock: 'out of stock', repair: 'in repair', retired: 'retired' }

function ItemOption({ item }) {
  const total = item.quantity ?? 1
  return (
    <span className="min-w-0 block">
      <span className="block text-sm font-semibold adm-truncate">{item.name}</span>
      <span className="adm-data block text-[11px] adm-truncate" style={{ color: 'var(--adm-silk-faint)' }}>
        {[
          item.asset_code,
          total > 1 ? `${available(item)} of ${total} available` : null,
          item.category,
          item.location,
        ].filter(Boolean).join(' · ')}
      </span>
    </span>
  )
}

function MemberOption({ member }) {
  return (
    <span className="min-w-0 block">
      <span className="block text-sm font-semibold adm-truncate">{member.full_name}</span>
      <span className="adm-data block text-[11px] adm-truncate" style={{ color: 'var(--adm-silk-faint)' }}>
        {[member.member_code, member.department].filter(Boolean).join(' · ')}
      </span>
    </span>
  )
}

const itemKey = i => i.id
const itemCode = i => i.asset_code
const itemText = i => [i.name, i.asset_code, i.category, i.location].join(' ')
const memberKey = m => m.id
const memberCode = m => m.member_code
const memberText = m => [m.full_name, m.member_code, m.email, m.department].join(' ')

// One basket line per item. The item itself comes from the latest list, so
// counts stay right after a reload.
const defaultKind = item => (item.tracking_mode === 'consumable' ? 'issue' : 'loan')

const LINE_KINDS = [
  { value: 'loan', label: 'Lend' },
  { value: 'issue', label: 'Hand out' },
]

function CheckOutForm({ items, members, loading, onDone }) {
  const addToast = useAdminStore(s => s.addToast)
  const [lines, setLines] = useState([]) // { itemId, qty: string, kind }
  const [borrower, setBorrower] = useState(null)
  const [expectedReturn, setExpectedReturn] = useState('')
  const [note, setNote] = useState('')
  const [purpose, setPurpose] = useState('')
  const [shortId, setShortId] = useState(null) // line the database said ran out
  const [busy, setBusy] = useState(false)

  const byId = useMemo(() => new Map(items.map(i => [i.id, i])), [items])
  const basket = lines.map(l => {
    const item = byId.get(l.itemId)
    const max = item ? available(item) : 0
    const n = Number(l.qty)
    return { ...l, item, max, n, ok: !!item && Number.isInteger(n) && n >= 1 && n <= max }
  })
  const allOk = !!borrower && basket.length > 0 && basket.every(l => l.ok)
  const units = basket.reduce((s, l) => s + (l.ok ? l.n : 0), 0)
  const lending = basket.filter(l => l.kind === 'loan')
  const handing = basket.filter(l => l.kind === 'issue')
  const allKind = lending.length && !handing.length ? 'loan' : handing.length && !lending.length ? 'issue' : null

  // Available items first so the suggestions lead with what can go out.
  const sortedItems = useMemo(
    () => [...items].sort((a, b) => (a.status === 'available' ? 0 : 1) - (b.status === 'available' ? 0 : 1)),
    [items]
  )

  const setLine = (itemId, changes) => setLines(ls => ls.map(l => (l.itemId === itemId ? { ...l, ...changes } : l)))
  const removeLine = itemId => setLines(ls => ls.filter(l => l.itemId !== itemId))

  // A scan of something already in the basket adds one more of it.
  const add = item => {
    if (!item) return
    setShortId(null)
    const line = lines.find(l => l.itemId === item.id)
    if (!line) { setLines(ls => [...ls, { itemId: item.id, qty: '1', kind: defaultKind(item) }]); return }
    const next = (Number(line.qty) || 0) + 1
    if (next > available(item)) { addToast(`All ${available(item)} ${item.name} on the shelf are already in the basket.`, 'error'); return }
    setLine(item.id, { qty: String(next) })
  }

  const reset = () => {
    setLines([]); setBorrower(null); setExpectedReturn(''); setNote(''); setPurpose(''); setShortId(null)
  }

  const submit = async e => {
    e.preventDefault()
    if (!borrower) { addToast('Select the member borrowing these items.', 'error'); return }
    if (!basket.length) { addToast('Scan or pick at least one item.', 'error'); return }
    const bad = basket.find(l => !l.ok)
    if (bad) { addToast(`${bad.item?.name || 'An item'}: between 1 and ${bad.max}.`, 'error'); return }
    setBusy(true)

    // One database step for the whole basket: every line goes out and is
    // recorded under one batch_id, or none does — so the same last unit can't
    // go out twice and a failure never leaves half a checkout behind.
    const { error } = await supabase.rpc('inventory_checkout', {
      p_lines: basket.map(l => ({ item_id: l.itemId, quantity: l.n, kind: l.kind })),
      p_member: borrower.id,
      p_borrower: borrower.full_name,
      p_purpose: purpose.trim() || null,
      p_due: lending.length && expectedReturn ? endOfDay(expectedReturn) : null,
      p_note: note.trim() || null,
    })
    setBusy(false)
    if (error) {
      const short = /not_enough:(\d+)/.exec(error.message || '')
      if (short) {
        const item = byId.get(Number(short[1]))
        setShortId(Number(short[1]))
        addToast(`Not enough ${item?.name || 'of one item'} left — nothing was checked out.`, 'error')
        onDone()
      } else {
        addToast('The checkout was not recorded.', 'error')
      }
      return
    }

    for (const l of basket) {
      logActivity(l.kind === 'issue' ? 'issued' : 'checked_out', 'inventory_items', l.itemId, {
        name: l.item.name, quantity: l.n, borrower: borrower.full_name, member_id: borrower.id, purpose: purpose.trim() || undefined,
      })
    }
    const parts = [
      lending.length ? `${lending.length} lent` : null,
      handing.length ? `${handing.length} handed out` : null,
    ].filter(Boolean).join(', ')
    const to = ` to ${borrower.full_name}`
    addToast(basket.length === 1
      ? `${units > 1 ? `${units} × ` : ''}${basket[0].item.name} ${basket[0].kind === 'issue' ? 'handed out' : 'checked out'}${to}.`
      : `${basket.length} items checked out (${parts})${to}.`)
    reset()
    onDone()
  }

  return (
    <form onSubmit={submit} className="grid lg:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
      <Panel className="p-5 sm:p-6 space-y-4">
        <SearchPicker
          label="Scan or search items"
          placeholder={loading ? 'Loading inventory…' : 'Scan a label, or type a name or asset code…'}
          options={sortedItems}
          value={null}
          onChange={add}
          getKey={itemKey}
          getCode={itemCode}
          getSearchText={itemText}
          renderOption={i => <ItemOption item={i} />}
          isDisabled={i => (i.status !== 'available' ? UNAVAILABLE[i.status] || i.status : null)}
          onRejected={(i, reason) => addToast(`${i.name} can't go out — ${reason}.`, 'error')}
          emptyText="No item matches. Add it from Inventory first."
          autoFocus
        />

        {basket.length > 0 ? (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
              <span className="text-[12.5px]" style={{ color: 'var(--adm-silk-faint)' }}>
                {basket.length} {basket.length === 1 ? 'item' : 'items'} · {units} {units === 1 ? 'unit' : 'units'}
              </span>
              {basket.length > 1 && (
                <div className="flex items-center gap-2">
                  <span className="text-[12px]" style={{ color: 'var(--adm-silk-faint)' }}>All:</span>
                  <FilterTabs
                    options={LINE_KINDS}
                    value={allKind}
                    onChange={k => setLines(ls => ls.map(l => ({ ...l, kind: k })))}
                    label="Set every item"
                  />
                </div>
              )}
            </div>
            <ul className="rounded-xl" style={{ border: '1px solid var(--adm-trace)' }}>
              {basket.map((l, i) => (
                <BasketLine
                  key={l.itemId}
                  line={l}
                  first={i === 0}
                  short={shortId === l.itemId}
                  onQty={qty => { setShortId(null); setLine(l.itemId, { qty }) }}
                  onKind={kind => setLine(l.itemId, { kind })}
                  onRemove={() => removeLine(l.itemId)}
                />
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-[13px] py-6 px-4 text-center rounded-xl" style={{ color: 'var(--adm-silk-faint)', border: '1px dashed var(--adm-trace)' }}>
            The basket is empty. Scan each item's label — scan it again to add one more.
          </p>
        )}
      </Panel>

      <Panel className="p-5 sm:p-6 space-y-4">
        <div>
          <SearchPicker
            label="Member"
            required
            placeholder="Scan a card, or search by name, email or code…"
            options={members}
            value={borrower}
            onChange={setBorrower}
            getKey={memberKey}
            getCode={memberCode}
            getSearchText={memberText}
            renderOption={m => <MemberOption member={m} />}
            emptyText="No member matches. Add them in Members first."
          />
          {!borrower && (
            <p className="mt-1.5 text-xs" style={{ color: 'var(--adm-silk-faint)' }}>
              Required — every loan transaction must be linked to a club member.
            </p>
          )}
        </div>
        <TextField
          label="For (optional)"
          value={purpose}
          onChange={e => setPurpose(e.target.value)}
          placeholder="Line-follower robot, Arduino workshop…"
          hint="The project or event. Applies to every item in this transaction."
        />
        {lending.length > 0 && (
          <TextField
            label="Expected return date"
            type="date"
            value={expectedReturn}
            min={new Date().toISOString().slice(0, 10)}
            onChange={e => setExpectedReturn(e.target.value)}
            hint={handing.length ? 'For the lent items only.' : undefined}
          />
        )}
        <TextArea label="Notes" value={note} onChange={e => setNote(e.target.value)}
          placeholder={lending.length ? 'Working, minor scuff on the case…' : 'Optional'} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" icon={PackageMinus} busy={busy} busyLabel="Checking out…" disabled={!allOk}>
            {checkoutLabel(lending.length, handing.length)}
          </Button>
          {(basket.length > 0 || borrower) && <Button variant="ghost" onClick={reset} disabled={busy}>Clear</Button>}
        </div>
      </Panel>
    </form>
  )
}

function checkoutLabel(lent, handed) {
  if (!lent && !handed) return 'Check out'
  if (!handed) return lent > 1 ? `Lend ${lent} items` : 'Lend'
  if (!lent) return handed > 1 ? `Hand out ${handed} items` : 'Hand out'
  return `Check out ${lent + handed} items`
}

function BasketLine({ line, first, short, onQty, onKind, onRemove }) {
  const { item, max, n, ok } = line
  if (!item) return null
  const step = d => onQty(String(Math.min(max, Math.max(1, (Number.isInteger(n) ? n : 1) + d))))
  return (
    <li className="flex flex-wrap items-center gap-3 p-3" style={first ? undefined : { borderTop: '1px solid var(--adm-trace)' }}>
      <span className="min-w-0 flex-1 basis-48 block">
        <span className="block text-sm font-semibold adm-truncate">{item.name}</span>
        <span className="adm-data block text-[11px] adm-truncate" style={{ color: short || !ok ? 'var(--adm-fault)' : 'var(--adm-silk-faint)' }}>
          {short
            ? `Only ${max} left now. Lower the count or remove it.`
            : !ok
              ? `Between 1 and ${max}`
              : [item.asset_code, `${max} on the shelf`, item.location].filter(Boolean).join(' · ')}
        </span>
      </span>
      <FilterTabs options={LINE_KINDS} value={line.kind} onChange={onKind} label={`${item.name}: lend or hand out`} />
      <div className="flex items-center gap-1">
        <IconButton icon={Minus} label="One less" size={14} tabIndex={-1} onClick={() => step(-1)} disabled={n <= 1} />
        <input
          className="adm-input adm-data text-center"
          style={{ width: 60 }}
          type="number"
          inputMode="numeric"
          aria-label={`How many ${item.name}`}
          aria-invalid={!ok || undefined}
          min={1}
          max={max}
          step={1}
          value={line.qty}
          onChange={e => onQty(e.target.value)}
          onFocus={e => e.target.select()}
        />
        <IconButton icon={Plus} label="One more" size={14} tabIndex={-1} onClick={() => step(1)} disabled={n >= max} />
      </div>
      <IconButton icon={Trash2} label={`Remove ${item.name}`} danger size={15} onClick={onRemove} />
    </li>
  )
}

const txKey = tx => tx.id
const txCode = tx => tx.memberCode || tx.records[0]?.item?.asset_code
const txText = tx => tx.searchText

function TxOption({ tx }) {
  return (
    <span className="flex items-center gap-3 min-w-0">
      <span className="min-w-0 flex-1 block">
        <span className="flex items-center gap-2 min-w-0">
          <span className="text-sm font-semibold adm-truncate">{tx.borrowerName}</span>
          {tx.memberCode && (
            <span className="adm-data text-[11px] shrink-0" style={{ color: 'var(--adm-silk-faint)' }}>
              {tx.memberCode}
            </span>
          )}
        </span>
        <span className="adm-data block text-[11px] adm-truncate" style={{ color: 'var(--adm-silk-faint)' }}>
          {[
            `${tx.activeRecords.length} ${tx.activeRecords.length === 1 ? 'item' : 'items'}`,
            tx.itemsSummary,
            tx.expectedReturnAt ? `due ${formatDate(tx.expectedReturnAt)}` : null,
          ].filter(Boolean).join(' · ')}
        </span>
      </span>
      {tx.computedStatus === 'overdue' && <StatusBadge status="overdue" />}
    </span>
  )
}

function ReturnForm({ loans, items, loading, initialTxId, onClearInitial, onDone }) {
  const addToast = useAdminStore(s => s.addToast)
  const [selectedTx, setSelectedTx] = useState(null)
  // Per-record return state: { [recordId]: { checked: boolean, back: string, kept: boolean } }
  const [lineState, setLineState] = useState({})
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  // Group open loans by transaction & person, plus any stray orphan units.
  const txOptions = useMemo(() => {
    const grouped = groupTransactions(loans)
    const openByItem = new Map()
    for (const l of loans) openByItem.set(l.item_id, (openByItem.get(l.item_id) || 0) + (l.quantity ?? 1))

    const orphans = items
      .map(i => ({ i, stray: (i.on_loan || 0) - (openByItem.get(i.id) || 0) }))
      .filter(({ stray }) => stray > 0)
      .map(({ i, stray }) => {
        const rec = { id: `orphan:${i.id}`, orphan: true, item_id: i.id, item: i, quantity: stray, status: 'active', computedStatus: 'active' }
        return {
          id: `orphan:${i.id}`,
          orphan: true,
          records: [rec],
          activeRecords: [rec],
          borrowerName: `${i.name} (untracked loan)`,
          memberCode: i.asset_code || null,
          purpose: 'No open loan record',
          checkedOutAt: null,
          expectedReturnAt: null,
          totalItems: 1,
          totalUnits: stray,
          computedStatus: 'active',
          itemsSummary: `${stray > 1 ? `${stray} × ` : ''}${i.name}`,
          searchText: [i.name, i.asset_code, 'orphan untracked'].filter(Boolean).join(' '),
        }
      })

    // Sort overdue first, then most recent checkout
    return [...grouped, ...orphans].sort((a, b) => {
      const ao = a.computedStatus === 'overdue' ? 0 : 1
      const bo = b.computedStatus === 'overdue' ? 0 : 1
      if (ao !== bo) return ao - bo
      return new Date(b.checkedOutAt || 0).getTime() - new Date(a.checkedOutAt || 0).getTime()
    })
  }, [loans, items])

  const selectTx = useCallback(tx => {
    setSelectedTx(tx)
    setNote('')
    if (!tx) { setLineState({}); return }
    const next = {}
    for (const r of tx.activeRecords) {
      next[r.id] = { checked: true, back: String(r.quantity ?? 1), kept: false }
    }
    setLineState(next)
  }, [])

  // Pre-select transaction if navigated from History drawer
  useEffect(() => {
    if (!initialTxId || !txOptions.length) return
    const match = txOptions.find(t => t.id === initialTxId)
    if (match) {
      selectTx(match)
      onClearInitial?.()
    }
  }, [initialTxId, txOptions, selectTx, onClearInitial])

  const updateLine = (id, changes) => {
    setLineState(prev => ({ ...prev, [id]: { ...prev[id], ...changes } }))
  }

  const lines = useMemo(() => {
    if (!selectedTx) return []
    return selectedTx.activeRecords.map(r => {
      const st = lineState[r.id] || { checked: true, back: String(r.quantity ?? 1), kept: false }
      const total = r.quantity ?? 1
      const returned = total > 1 ? Number(st.back) : st.kept ? 0 : 1
      const backOk = Number.isInteger(returned) && returned >= 0 && returned <= total
      const used = backOk ? total - returned : 0
      return { record: r, ...st, total, returned, used, backOk }
    })
  }, [selectedTx, lineState])

  const checkedLines = lines.filter(l => l.checked)
  const allValid = checkedLines.length > 0 && checkedLines.every(l => l.backOk)
  const anyUsed = checkedLines.some(l => l.used > 0)

  const submit = async e => {
    e.preventDefault()
    if (!selectedTx) { addToast('Pick a transaction to return.', 'error'); return }
    if (!checkedLines.length) { addToast('Select at least one item to return.', 'error'); return }
    const bad = checkedLines.find(l => !l.backOk)
    if (bad) { addToast(`${bad.record.item?.name || 'Item'}: enter between 0 and ${bad.total}.`, 'error'); return }

    setBusy(true)
    const nowIso = new Date().toISOString()
    const trimmedNote = note.trim() || null
    let failedCount = 0

    for (const l of checkedLines) {
      const { record, total, returned, used } = l
      if (!record.orphan) {
        const { error } = await supabase.from('borrow_records').update({
          status: used === 0 ? 'returned' : returned === 0 ? 'consumed' : 'partially_consumed',
          consumed_quantity: used,
          returned_at: nowIso,
          condition_note_in: trimmedNote,
        }).eq('id', record.id)
        if (error) { failedCount++; continue }
      }
      const { error: itemErr } = await supabase.rpc('inventory_settle', {
        p_item: record.item_id,
        p_returned: returned,
        p_used: used,
      })
      if (itemErr) failedCount++
      const name = record.item?.name || 'Item'
      logActivity(used ? 'settled' : 'returned', 'inventory_items', record.item_id, {
        name, quantity: total, returned, used, borrower: selectedTx.borrowerName,
      })
    }

    setBusy(false)
    if (failedCount > 0) {
      addToast(`${failedCount} ${failedCount === 1 ? 'item' : 'items'} could not be updated.`, 'error')
    } else if (checkedLines.length === 1) {
      const l = checkedLines[0]
      const name = l.record.item?.name || 'Item'
      if (l.used === 0) addToast(`${l.total > 1 ? `${l.total} × ` : ''}${name} marked returned.`)
      else if (l.returned === 0) addToast(`${l.total > 1 ? `${l.total} × ` : ''}${name} marked used up.`)
      else addToast(`${name}: ${l.returned} back on the shelf, ${l.used} used up.`)
    } else {
      addToast(`Settled ${checkedLines.length} items from ${selectedTx.borrowerName}.`)
    }

    selectTx(null)
    onDone()
  }

  return (
    <div className="space-y-5">
      <Panel className="p-5 sm:p-6">
        <div className="max-w-xl">
          <SearchPicker
            label="Find transaction or person"
            placeholder={loading ? 'Loading active loans…' : 'Search by member name, code, item, or asset code…'}
            options={txOptions}
            value={selectedTx}
            onChange={selectTx}
            getKey={txKey}
            getCode={txCode}
            getSearchText={txText}
            renderOption={tx => <TxOption tx={tx} />}
            emptyText={txOptions.length ? 'No active loan matches.' : 'Nothing is checked out right now.'}
            limit={20}
            autoFocus
          />
        </div>

        {!selectedTx && txOptions.length > 0 && (
          <div className="mt-5">
            <p className="adm-eyebrow mb-2.5">Active transactions ({txOptions.length})</p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {txOptions.map(tx => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => selectTx(tx)}
                  className="text-left p-3.5 rounded-xl transition-colors"
                  style={{
                    border: `1px solid ${tx.computedStatus === 'overdue' ? 'var(--adm-fault)' : 'var(--adm-trace)'}`,
                    background: 'var(--adm-board-sunk)',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold adm-truncate">{tx.borrowerName}</span>
                    <StatusBadge status={tx.computedStatus} />
                  </div>
                  <p className="adm-data text-[11px] mt-1 adm-truncate" style={{ color: 'var(--adm-silk-faint)' }}>
                    {[tx.memberCode, `${tx.activeRecords.length} ${tx.activeRecords.length === 1 ? 'item' : 'items'}`].filter(Boolean).join(' · ')}
                  </p>
                  <p className="text-xs mt-2 adm-truncate" style={{ color: 'var(--adm-silk-dim)' }}>
                    {tx.itemsSummary}
                  </p>
                  {(tx.expectedReturnAt || tx.purpose) && (
                    <p className="text-[11px] mt-1 adm-truncate" style={{ color: 'var(--adm-silk-faint)' }}>
                      {[tx.purpose, tx.expectedReturnAt ? `Due ${formatDate(tx.expectedReturnAt)}` : null].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {!selectedTx && !loading && txOptions.length === 0 && (
          <div className="mt-5">
            <EmptyState icon={PackageCheck} title="All items are back" description="No active loans right now." />
          </div>
        )}
      </Panel>

      {selectedTx && (
        <Panel className="p-5 sm:p-6">
          <form onSubmit={submit} className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4" style={{ borderBottom: '1px solid var(--adm-trace)' }}>
              <div>
                <div className="flex items-center gap-2.5">
                  <User size={16} style={{ color: 'var(--adm-silk-faint)' }} />
                  <h3 className="text-base font-semibold">{selectedTx.borrowerName}</h3>
                  {selectedTx.memberCode && (
                    <span className="adm-data text-xs" style={{ color: 'var(--adm-silk-faint)' }}>{selectedTx.memberCode}</span>
                  )}
                  <StatusBadge status={selectedTx.computedStatus} />
                </div>
                <p className="text-xs mt-1" style={{ color: 'var(--adm-silk-faint)' }}>
                  {[
                    selectedTx.checkedOutAt ? `Checked out ${formatDateTime(selectedTx.checkedOutAt)}` : null,
                    selectedTx.expectedReturnAt ? `Due ${formatDate(selectedTx.expectedReturnAt)}` : null,
                    selectedTx.purpose ? `For: ${selectedTx.purpose}` : null,
                  ].filter(Boolean).join(' · ')}
                </p>
              </div>
              <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => selectTx(null)} disabled={busy}>
                All transactions
              </Button>
            </div>

            <ul className="rounded-xl" style={{ border: '1px solid var(--adm-trace)' }}>
              {lines.map(({ record, checked, back, kept, total, returned, used, backOk }, idx) => (
                <li
                  key={record.id}
                  className="p-3.5 flex flex-wrap items-center gap-3"
                  style={idx === 0 ? undefined : { borderTop: '1px solid var(--adm-trace)', opacity: checked ? 1 : 0.55 }}
                >
                  <input
                    type="checkbox"
                    className="adm-check"
                    aria-label={`Include ${record.item?.name}`}
                    checked={checked}
                    onChange={e => updateLine(record.id, { checked: e.target.checked })}
                  />
                  <div className="min-w-0 flex-1 basis-48">
                    <span className="block text-sm font-semibold adm-truncate">
                      {total > 1 ? `${total} × ` : ''}{record.item?.name}
                    </span>
                    <span className="adm-data block text-[11px]" style={{ color: !backOk && checked ? 'var(--adm-fault)' : 'var(--adm-silk-faint)' }}>
                      {[
                        record.item?.asset_code,
                        record.orphan ? 'no open loan record' : null,
                        checked && total > 1 && backOk && used > 0 ? `${returned} back, ${used} used up` : null,
                      ].filter(Boolean).join(' · ') || '1 unit'}
                    </span>
                  </div>

                  {checked && total > 1 && (
                    <div className="flex items-center gap-2">
                      <label className="text-xs" style={{ color: 'var(--adm-silk-faint)' }} htmlFor={`back-${record.id}`}>
                        Returned:
                      </label>
                      <input
                        id={`back-${record.id}`}
                        className="adm-input adm-data text-center"
                        style={{ width: 68 }}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={total}
                        step={1}
                        value={back}
                        aria-invalid={!backOk || undefined}
                        onChange={e => updateLine(record.id, { back: e.target.value })}
                      />
                    </div>
                  )}

                  {checked && total === 1 && (
                    <CheckField
                      label="Not coming back"
                      checked={kept}
                      onChange={v => updateLine(record.id, { kept: v })}
                    />
                  )}
                </li>
              ))}
            </ul>

            <div className="max-w-lg space-y-4">
              <TextArea
                label="Return condition notes"
                value={note}
                onChange={e => setNote(e.target.value)}
                placeholder="Returned in good condition…"
              />
              <Button
                type="submit"
                variant="primary"
                icon={anyUsed ? PackageX : PackageCheck}
                busy={busy}
                busyLabel="Saving…"
                disabled={!allValid}
              >
                {checkedLines.length === 1
                  ? (checkedLines[0].used === 0 ? 'Mark returned' : checkedLines[0].returned === 0 ? 'Mark used up' : `Return ${checkedLines[0].returned}, ${checkedLines[0].used} used up`)
                  : `Return ${checkedLines.length} items`}
              </Button>
            </div>
          </form>
        </Panel>
      )}
    </div>
  )
}

const HISTORY_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'loan', label: 'Loans' },
  { value: 'issue', label: 'Handed out' },
]

function HistoryTable({ transactions, loading, onReturnTransaction }) {
  const [filter, setFilter] = useState('all')
  const [selectedId, setSelectedId] = useState(null)

  const shown = useMemo(() => {
    if (filter === 'all') return transactions
    if (filter === 'active') return transactions.filter(tx => tx.activeRecords.length > 0)
    if (filter === 'loan') return transactions.filter(tx => tx.loanCount > 0)
    return transactions.filter(tx => tx.issueCount > 0)
  }, [transactions, filter])

  const selectedTx = useMemo(
    () => transactions.find(tx => tx.id === selectedId) || null,
    [transactions, selectedId]
  )

  const columns = useMemo(() => [
    {
      header: 'Member',
      id: 'borrower',
      accessorFn: tx => [tx.borrowerName, tx.memberCode].filter(Boolean).join(' '),
      cell: ({ row }) => (
        <span className="min-w-0 block">
          <span className="block text-sm font-semibold adm-truncate" style={{ maxWidth: 180 }}>
            {row.original.borrowerName}
          </span>
          {row.original.memberCode && (
            <span className="adm-data block text-[11px]" style={{ color: 'var(--adm-silk-faint)' }}>
              {row.original.memberCode}
            </span>
          )}
        </span>
      ),
    },
    {
      header: 'Items',
      id: 'items',
      accessorFn: tx => tx.itemsSearchText,
      cell: ({ row }) => {
        const tx = row.original
        return (
          <span className="min-w-0 block">
            <span className="block text-sm font-semibold adm-truncate" style={{ maxWidth: 240 }}>
              {tx.itemsSummary}
            </span>
            <span className="adm-data block text-[11px]" style={{ color: 'var(--adm-silk-faint)' }}>
              {tx.totalItems} {tx.totalItems === 1 ? 'item' : 'items'} · {tx.totalUnits} {tx.totalUnits === 1 ? 'unit' : 'units'}
            </span>
          </span>
        )
      },
    },
    {
      header: 'Type',
      id: 'kind',
      accessorFn: tx => tx.kindSummary,
      cell: ({ row }) => (
        <span className="text-[13px]" style={{ color: 'var(--adm-silk-dim)' }}>{row.original.kindSummary}</span>
      ),
    },
    {
      header: 'For',
      accessorKey: 'purpose',
      cell: ({ row }) => (
        <span className="text-[13px] block adm-truncate" style={{ color: 'var(--adm-silk-dim)', maxWidth: 160 }}>
          {row.original.purpose || '—'}
        </span>
      ),
    },
    {
      header: 'Checked out',
      accessorKey: 'checkedOutAt',
      cell: ({ row }) => (
        <span className="adm-data text-[12px]">{formatDateTime(row.original.checkedOutAt)}</span>
      ),
    },
    {
      header: 'Due',
      accessorKey: 'expectedReturnAt',
      cell: ({ row }) => (
        <span className="adm-data text-[12px]">{row.original.expectedReturnAt ? formatDate(row.original.expectedReturnAt) : '—'}</span>
      ),
    },
    {
      header: 'Status',
      accessorKey: 'computedStatus',
      cell: ({ row }) => <StatusBadge status={row.original.computedStatus} />,
    },
  ], [])

  return (
    <>
      <DataTable
        columns={columns}
        data={shown}
        loading={loading}
        getRowId={tx => tx.id}
        onRowClick={tx => setSelectedId(tx.id)}
        toolbar={<FilterTabs options={HISTORY_FILTERS} value={filter} onChange={setFilter} label="Transaction filter" />}
        searchPlaceholder="Search by member, code, item, or project…"
        emptyState={<EmptyState icon={ScrollText} title="No transactions yet" description="Check out items to a member to start the log." />}
      />

      <Drawer
        open={!!selectedTx}
        onClose={() => setSelectedId(null)}
        title={selectedTx?.borrowerName || 'Transaction'}
        subtitle={selectedTx ? [selectedTx.memberCode, formatDateTime(selectedTx.checkedOutAt)].filter(Boolean).join(' · ') : undefined}
        badge={selectedTx && <StatusBadge status={selectedTx.computedStatus} />}
        width={520}
        footer={selectedTx?.activeRecords.length > 0 && (
          <Button
            variant="primary"
            icon={PackageCheck}
            onClick={() => {
              const id = selectedTx.id
              setSelectedId(null)
              onReturnTransaction(id)
            }}
          >
            Return items ({selectedTx.activeRecords.length})
          </Button>
        )}
      >
        {selectedTx && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-4">
              <DetailRow label="Type">{selectedTx.kindSummary}</DetailRow>
              <DetailRow label="For">{selectedTx.purpose || '—'}</DetailRow>
              <DetailRow label="Due" mono>{selectedTx.expectedReturnAt ? formatDate(selectedTx.expectedReturnAt) : '—'}</DetailRow>
              <DetailRow label="Returned" mono>{selectedTx.returnedAt ? formatDateTime(selectedTx.returnedAt) : '—'}</DetailRow>
            </div>

            {selectedTx.noteOut && <DetailRow label="Checkout notes">{selectedTx.noteOut}</DetailRow>}

            <div>
              <p className="adm-eyebrow mb-2">Items in transaction ({selectedTx.totalItems})</p>
              <ul className="rounded-xl" style={{ border: '1px solid var(--adm-trace)' }}>
                {selectedTx.records.map((r, i) => (
                  <li
                    key={r.id}
                    className="p-3 flex items-start justify-between gap-3"
                    style={i === 0 ? undefined : { borderTop: '1px solid var(--adm-trace)' }}
                  >
                    <div className="min-w-0">
                      <span className="block text-sm font-semibold adm-truncate">
                        {(r.quantity ?? 1) > 1 ? `${r.quantity} × ` : ''}{r.item?.name || '—'}
                      </span>
                      <span className="adm-data block text-[11px]" style={{ color: 'var(--adm-silk-faint)' }}>
                        {[
                          r.item?.asset_code,
                          kindLabel(r),
                          r.kind !== 'issue' && r.consumed_quantity > 0 ? `${r.consumed_quantity} used up` : null,
                          r.returned_at ? `returned ${formatDateTime(r.returned_at)}` : null,
                        ].filter(Boolean).join(' · ')}
                      </span>
                      {r.condition_note_in && (
                        <p className="text-xs mt-1" style={{ color: 'var(--adm-silk-dim)' }}>
                          Note: {r.condition_note_in}
                        </p>
                      )}
                    </div>
                    <StatusBadge status={r.computedStatus} />
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Drawer>
    </>
  )
}
