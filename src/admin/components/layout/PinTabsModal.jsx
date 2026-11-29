import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Pin, PinOff, Search, X } from 'lucide-react'
import Modal from '../ui/Modal'
import useAdminStore from '../../store/adminStore'
import { NAV_GROUPS, extraPermissions, navItemsFor } from '../../lib/permissions'
import { navIconFor } from '../../lib/navIcons'

export default function PinTabsModal() {
  const open = useAdminStore(s => s.pinTabsOpen)
  const setOpen = useAdminStore(s => s.setPinTabsOpen)
  const pinnedTabs = useAdminStore(s => s.pinnedTabs)
  const setPinnedTabs = useAdminStore(s => s.setPinnedTabs)
  const addToast = useAdminStore(s => s.addToast)
  const role = useAdminStore(s => s.role())
  const headsDepartment = useAdminStore(s => s.headsDepartment())

  const [draft, setDraft] = useState([])
  const [query, setQuery] = useState('')
  const [saving, setSaving] = useState(false)

  const available = useMemo(
    () => navItemsFor(role, extraPermissions({ headsDepartment })),
    [role, headsDepartment]
  )

  const byPath = useMemo(() => {
    const map = new Map()
    for (const item of available) map.set(item.path, item)
    return map
  }, [available])

  useEffect(() => {
    if (!open) return
    setDraft(pinnedTabs.filter(path => byPath.has(path)))
    setQuery('')
  }, [open, pinnedTabs, byPath])

  const pinnedItems = useMemo(
    () => draft.map(path => byPath.get(path)).filter(Boolean),
    [draft, byPath]
  )

  const pinnedSet = useMemo(() => new Set(draft), [draft])

  const filteredGroups = useMemo(() => {
    const term = query.trim().toLowerCase()
    const matching = available.filter(
      item => !term || item.label.toLowerCase().includes(term) || item.path.toLowerCase().includes(term)
    )
    return NAV_GROUPS
      .map(group => ({
        ...group,
        label: group.label || 'General',
        items: matching.filter(item => item.group === group.id),
      }))
      .filter(group => group.items.length > 0)
  }, [available, query])

  const toggle = path => {
    setDraft(prev => (prev.includes(path) ? prev.filter(p => p !== path) : [...prev, path]))
  }

  const move = (index, delta) => {
    const target = index + delta
    if (target < 0 || target >= draft.length) return
    setDraft(prev => {
      const next = [...prev]
      const [item] = next.splice(index, 1)
      next.splice(target, 0, item)
      return next
    })
  }

  const handleSave = async () => {
    setSaving(true)
    const ok = await setPinnedTabs(draft)
    setSaving(false)
    if (ok) {
      addToast('Pinned tabs updated.')
      setOpen(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !saving && setOpen(false)}
      title="Customize pinned tabs"
      description="Pin the screens you use most to the top of your sidebar and arrange their order."
      size="lg"
      footer={(
        <>
          <button type="button" onClick={() => setOpen(false)} disabled={saving} className="adm-btn adm-btn-ghost">
            Cancel
          </button>
          <button type="button" onClick={handleSave} disabled={saving} className="adm-btn adm-btn-primary">
            {saving ? 'Saving…' : 'Save pinned tabs'}
          </button>
        </>
      )}
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Pinned order */}
        <section className="flex flex-col min-w-0">
          <div className="flex items-center justify-between mb-2.5">
            <span className="adm-eyebrow">Pinned ({pinnedItems.length})</span>
            {pinnedItems.length > 0 && (
              <button
                type="button"
                onClick={() => setDraft([])}
                className="text-xs font-medium transition-colors"
                style={{ color: 'var(--adm-silk-faint)' }}
              >
                Clear all
              </button>
            )}
          </div>

          <div
            className="rounded-xl p-2 space-y-1 min-h-[220px] max-h-[360px] overflow-y-auto adm-scroll"
            style={{ background: 'var(--adm-board-sunk)', border: '1px solid var(--adm-trace)' }}
          >
            {pinnedItems.length === 0 ? (
              <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center px-4">
                <Pin size={20} style={{ color: 'var(--adm-silk-faint)' }} />
                <p className="text-sm font-medium mt-2" style={{ color: 'var(--adm-silk-dim)' }}>
                  No pinned tabs yet
                </p>
                <p className="text-xs mt-1" style={{ color: 'var(--adm-silk-faint)' }}>
                  Select any tab from the list to pin it here.
                </p>
              </div>
            ) : (
              pinnedItems.map((item, idx) => {
                const Icon = navIconFor(item.icon)
                return (
                  <div
                    key={item.path}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-lg"
                    style={{ background: 'var(--adm-panel)', border: '1px solid var(--adm-trace)' }}
                  >
                    <Icon size={16} className="shrink-0" style={{ color: 'var(--adm-signal)' }} />
                    <span className="text-sm font-medium flex-1 adm-truncate" style={{ color: 'var(--adm-silk)' }}>
                      {item.label}
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => move(idx, -1)}
                        disabled={idx === 0}
                        className="adm-icon-btn"
                        style={{ width: 28, height: 28 }}
                        aria-label={`Move ${item.label} up`}
                        title="Move up"
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => move(idx, 1)}
                        disabled={idx === pinnedItems.length - 1}
                        className="adm-icon-btn"
                        style={{ width: 28, height: 28 }}
                        aria-label={`Move ${item.label} down`}
                        title="Move down"
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggle(item.path)}
                        className="adm-icon-btn"
                        style={{ width: 28, height: 28, color: 'var(--adm-fault)' }}
                        aria-label={`Unpin ${item.label}`}
                        title="Unpin"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </section>

        {/* Available tabs */}
        <section className="flex flex-col min-w-0">
          <div className="flex items-center justify-between mb-2.5">
            <span className="adm-eyebrow">Available tabs ({available.length})</span>
          </div>

          <div className="relative mb-2.5">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--adm-silk-faint)' }}
            />
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Filter tabs…"
              className="adm-input w-full"
              style={{ paddingLeft: 34, height: 38 }}
            />
          </div>

          <div
            className="rounded-xl p-2 space-y-3 max-h-[312px] overflow-y-auto adm-scroll"
            style={{ background: 'var(--adm-board-sunk)', border: '1px solid var(--adm-trace)' }}
          >
            {filteredGroups.length === 0 ? (
              <p className="text-sm text-center py-8" style={{ color: 'var(--adm-silk-faint)' }}>
                No tabs match “{query}”.
              </p>
            ) : (
              filteredGroups.map(group => (
                <div key={group.id}>
                  <p className="adm-eyebrow px-2 mb-1">{group.label}</p>
                  <div className="space-y-1">
                    {group.items.map(item => {
                      const Icon = navIconFor(item.icon)
                      const isPinned = pinnedSet.has(item.path)
                      return (
                        <button
                          key={item.path}
                          type="button"
                          onClick={() => toggle(item.path)}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors"
                          style={{
                            background: isPinned ? 'var(--adm-signal-wash)' : 'var(--adm-panel)',
                            border: `1px solid ${isPinned ? 'var(--adm-signal)' : 'var(--adm-trace)'}`,
                            color: isPinned ? 'var(--adm-signal)' : 'var(--adm-silk)',
                          }}
                        >
                          <Icon size={16} className="shrink-0" />
                          <span className="text-sm font-medium flex-1 adm-truncate">{item.label}</span>
                          <span className="inline-flex items-center gap-1 text-xs font-medium shrink-0">
                            {isPinned ? (
                              <>
                                <PinOff size={13} /> Pinned
                              </>
                            ) : (
                              <>
                                <Pin size={13} /> Pin
                              </>
                            )}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </Modal>
  )
}
