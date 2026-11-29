import { useEffect, useMemo, useState } from 'react'
import { KeyRound, TriangleAlert } from 'lucide-react'
import { api, logActivity } from '../../lib/db'
import useAdminStore from '../../store/adminStore'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import { CheckField, TextArea, TextField } from '../ui/Field'

const DAILY_LIMIT = 100
const DEFAULT_SUBJECT = 'Your AFAQ member account'
const DEFAULT_INTRO = 'You now have a member account on the AFAQ website, where you can see your points, your department, upcoming events and notices for members.'
const DEFAULT_NOTE = 'You will be asked to choose your own password right after signing in. Do not share this email.'

/**
 * Send unique temporary portal passwords in bulk, with an editable email
 * (including an optional platform-guide link) and batching controls for
 * Resend's 100 emails/day free tier.
 */
export default function BulkTempPasswordModal({ open, members = [], adminMemberIds = new Set(), onClose, onDone }) {
  const addToast = useAdminStore(s => s.addToast)
  const [subject, setSubject] = useState(DEFAULT_SUBJECT)
  const [intro, setIntro] = useState(DEFAULT_INTRO)
  const [guideUrl, setGuideUrl] = useState('')
  const [note, setNote] = useState(DEFAULT_NOTE)
  const [skipInvited, setSkipInvited] = useState(true)
  const [maxCount, setMaxCount] = useState(String(DAILY_LIMIT))
  const [sending, setSending] = useState(false)
  const [progress, setProgress] = useState(null) // { done, total, sent, failed }
  const [error, setError] = useState(null)

  const eligible = useMemo(() => {
    return members.filter(m => {
      if ((m.status || 'active') === 'suspended') return false
      if (!m.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.email.trim())) return false
      if (adminMemberIds.has(m.id)) return false
      return true
    })
  }, [members, adminMemberIds])

  const alreadyInvitedCount = useMemo(
    () => eligible.filter(m => !!m.portal_invited_at).length,
    [eligible]
  )

  const pool = useMemo(
    () => (skipInvited ? eligible.filter(m => !m.portal_invited_at) : eligible),
    [eligible, skipInvited]
  )

  const limitNum = Number(maxCount)
  const limitOk = Number.isInteger(limitNum) && limitNum >= 1 && limitNum <= DAILY_LIMIT
  const targets = useMemo(
    () => (limitOk ? pool.slice(0, limitNum) : []),
    [pool, limitNum, limitOk]
  )

  useEffect(() => {
    if (!open) return
    setError(null)
    setProgress(null)
    setSending(false)
    setSkipInvited(alreadyInvitedCount > 0 && alreadyInvitedCount < eligible.length)
    setMaxCount(String(Math.min(DAILY_LIMIT, Math.max(1, eligible.length))))
  }, [open, alreadyInvitedCount, eligible.length])

  const send = async () => {
    if (!targets.length) { setError('No eligible members to send to.'); return }
    if (!subject.trim()) { setError('Enter an email subject.'); return }
    if (guideUrl.trim()) {
      try {
        const u = new URL(guideUrl.trim())
        if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error()
      } catch {
        setError('Guide link must start with https:// or http://.')
        return
      }
    }

    setError(null)
    setSending(true)
    let sent = 0
    let failed = 0
    let hitRateLimit = false
    setProgress({ done: 0, total: targets.length, sent: 0, failed: 0 })

    for (let i = 0; i < targets.length; i += 20) {
      const batch = targets.slice(i, i + 20)
      const { ok, data, message } = await api('/api/portal/temp-password/bulk', {
        method: 'POST',
        body: {
          member_ids: batch.map(m => m.id),
          subject: subject.trim(),
          intro: intro.trim(),
          note: note.trim(),
          guide_url: guideUrl.trim() || undefined,
        },
      })
      if (!ok) {
        addToast(message || 'The passwords were not sent.', 'error')
        break
      }
      sent += data.sent
      failed += data.results.length - data.sent
      setProgress({ done: Math.min(i + batch.length, targets.length), total: targets.length, sent, failed })
      if (data.rateLimited) {
        hitRateLimit = true
        break
      }
    }

    setSending(false)
    if (hitRateLimit) {
      addToast(`Stopped after reaching the daily email limit. Sent ${sent} password${sent === 1 ? '' : 's'}; send the rest tomorrow.`, 'error')
    } else if (sent) {
      addToast(`Temporary password emailed to ${sent} member${sent === 1 ? '' : 's'}${failed ? `; ${failed} skipped or failed` : ''}.`, failed ? 'error' : 'success')
    } else if (failed) {
      addToast('No temporary password could be sent. Check the email addresses.', 'error')
    }

    if (sent) {
      logActivity('updated', 'members', null, { portal_temp_passwords: sent })
      onDone?.()
    }
    if (!hitRateLimit && sent) onClose()
  }

  return (
    <Modal
      open={open}
      onClose={sending ? () => {} : onClose}
      size="lg"
      title="Send member portal passwords"
      description="Each member receives their email, a unique temporary password, and a sign-in button."
      footer={
        <>
          <Button onClick={onClose} disabled={sending} data-dialog-dismiss="true">Cancel</Button>
          <Button
            variant="primary"
            icon={KeyRound}
            onClick={send}
            busy={sending}
            busyLabel={progress ? `Sending ${progress.done}/${progress.total}…` : 'Sending…'}
            disabled={!targets.length || !limitOk}
          >
            Send to {targets.length} member{targets.length === 1 ? '' : 's'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="p-3.5 rounded-xl space-y-3" style={{ background: 'var(--adm-board-sunk)', border: '1px solid var(--adm-trace)' }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs" style={{ color: 'var(--adm-silk-dim)' }}>
              <strong>{eligible.length}</strong> eligible member{eligible.length === 1 ? '' : 's'}
              {members.length > eligible.length && (
                <span style={{ color: 'var(--adm-silk-faint)' }}> ({members.length - eligible.length} suspended, admin, or without email skipped)</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs" style={{ color: 'var(--adm-silk-faint)' }} htmlFor="bulk-pw-limit">
                Max this run:
              </label>
              <input
                id="bulk-pw-limit"
                type="number"
                inputMode="numeric"
                min={1}
                max={DAILY_LIMIT}
                step={1}
                className="adm-input adm-data text-center"
                style={{ width: 72, height: 32 }}
                value={maxCount}
                onChange={e => setMaxCount(e.target.value)}
                disabled={sending}
              />
            </div>
          </div>

          {alreadyInvitedCount > 0 && (
            <CheckField
              label={`Skip ${alreadyInvitedCount} already sent a password or invite`}
              description="Recommended when splitting sends across multiple days on the 100 emails/day Resend free plan."
              checked={skipInvited}
              onChange={setSkipInvited}
              disabled={sending}
            />
          )}

          {pool.length > DAILY_LIMIT && (
            <p className="flex items-start gap-2 text-xs" style={{ color: 'var(--adm-signal)' }}>
              <TriangleAlert size={14} className="shrink-0 mt-0.5" />
              <span>
                {pool.length} members are waiting, and Resend’s free plan allows {DAILY_LIMIT} emails/day.
                This run will send the first {targets.length}; run it again tomorrow with “Skip already sent” checked for the rest.
              </span>
            </p>
          )}
        </div>

        <TextField
          label="Email subject"
          required
          value={subject}
          onChange={e => setSubject(e.target.value)}
          disabled={sending}
        />

        <TextArea
          label="Message"
          rows={3}
          value={intro}
          onChange={e => setIntro(e.target.value)}
          hint="Appears above the member's email and temporary password."
          disabled={sending}
        />

        <TextField
          label="Platform guide link (optional)"
          value={guideUrl}
          onChange={e => setGuideUrl(e.target.value)}
          placeholder="https://afaq.club/learn/how-to-use-portal"
          hint="If set, adds a “How to use the platform” link right below the temporary password."
          disabled={sending}
        />

        <TextArea
          label="Closing note"
          rows={2}
          value={note}
          onChange={e => setNote(e.target.value)}
          disabled={sending}
        />

        {error && <p className="text-xs" style={{ color: 'var(--adm-fault)' }}>{error}</p>}
      </div>
    </Modal>
  )
}
