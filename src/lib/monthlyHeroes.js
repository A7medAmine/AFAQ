import { useEffect, useMemo, useReducer, useState } from 'react'

/** Format the award month supplied by the database, independently of the viewer's time zone. */
export function monthLabel(month, language = 'en') {
  if (!month) return ''
  const locale = { ar: 'ar-DZ', fr: 'fr-FR' }[language.split('-')[0]] || 'en-GB'
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${month}-01T00:00:00Z`))
}

/** Recheck grants, removals and the club's month rollover while the page is visible. */
export function useHeroMonth(client, rpc, scope) {
  const [result, setResult] = useState(null)
  const [revision, reload] = useReducer(n => n + 1, 0)
  // Signing back in creates a fresh query, even when the member ID is the same.
  const query = useMemo(() => ({ client, rpc, scope, revision }), [client, rpc, scope, revision])
  useEffect(() => {
    if (!query.scope) return
    const controller = new AbortController()
    let pending = false
    const refresh = async () => {
      if (document.hidden || pending) return
      pending = true
      try {
        const { data, error } = await query.client.rpc(query.rpc).abortSignal(controller.signal)
        if (!controller.signal.aborted) setResult({ query, data, error })
      } catch (error) {
        if (!controller.signal.aborted) setResult({ query, data: null, error })
      } finally { pending = false }
    }
    refresh()
    const timer = window.setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [query])
  const current = result?.query === query ? result : null
  return { data: current?.data, error: current?.error, reload }
}
