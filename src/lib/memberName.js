/** The member's chosen greeting, or the first word of their registered name. */
export const displayName = me => me?.preferred_name || (me?.full_name || '').split(/\s+/)[0] || ''

/** Up to two capital letters from a name, for avatars without a photo. */
export const initials = name => (name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase()
