// Email, the portal and printed event badges use one pass per registration.
const PREFIX = 'afaq:event:'
const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i

export function eventPassPayload(reg) {
  if (reg.pass_token) return PREFIX + reg.pass_token
  // Registrations predating pass tokens may already have a badge or email.
  return JSON.stringify({ id: reg.id, event: reg.event?.title_en || '', name: reg.full_name, email: reg.email })
}

export function parseEventPass(text) {
  const value = String(text).trim()
  if (value.startsWith(PREFIX) && UUID.test(value.slice(PREFIX.length))) {
    return { p_pass_token: value.slice(PREFIX.length) }
  }
  try {
    const pass = JSON.parse(value)
    if (Number.isSafeInteger(pass?.id) && pass.id > 0 && typeof pass.name === 'string' &&
        typeof pass.event === 'string' && typeof pass.email === 'string' && pass.email.trim()) {
      return { p_registration_id: pass.id, p_legacy_email: pass.email }
    }
  } catch { /* Not an event pass. */ }
  return null
}
