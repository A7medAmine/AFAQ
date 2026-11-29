export const ROLES = {
  OWNER: 'owner',
  SUPER_ADMIN: 'super_admin',
  EVENT_MANAGER: 'event_manager',
  MEDIA_MANAGER: 'media_manager',
  PROJECT_MANAGER: 'project_manager',
  TREASURER: 'treasurer',
}

export const PERMISSIONS = {
  [ROLES.SUPER_ADMIN]: [
    'admin_users.manage',
    'events.manage',
    'events.registrations.manage',
    'membership.manage',
    'projects.manage',
    'tutorials.manage',
    'gallery.manage',
    'messages.view',
    'announcements.manage',
    'links.manage',
    'email.send',
    'ai_knowledge.manage',
    'activity.view',
    'settings.manage',
    'inventory.manage',
    'needs.manage',
    'polls.manage',
    'tasks.manage',
    'finance.manage',
    'applications.review',
    'hr.manage',
    'points.manage',
    'department.view',
    'media.manage',
  ],
  [ROLES.EVENT_MANAGER]: [
    'events.manage',
    'events.registrations.manage',
    'membership.manage',
    'tutorials.manage',
    'announcements.manage',
    'links.manage',
    'email.send',
    'messages.view',
    'inventory.manage',
    'needs.manage',
    'polls.manage',
    'tasks.manage',
    'applications.review',
  ],
  [ROLES.MEDIA_MANAGER]: [
    'media.manage',
    'gallery.manage',
    'announcements.manage',
    'links.manage',
    'polls.manage',
    'email.send',
    'messages.view',
    'applications.review',
  ],
  [ROLES.PROJECT_MANAGER]: [
    'projects.manage',
    'tutorials.manage',
    'announcements.manage',
    'email.send',
    'messages.view',
    'tasks.manage',
    'applications.review',
  ],
  [ROLES.TREASURER]: [
    'finance.manage',
    'messages.view',
    'applications.review',
  ],
}

/** Every permission a role can be given, in the order the role editor lists them. */
export const PERMISSION_OPTIONS = [
  { value: 'events.manage', label: 'Events', description: 'Create and edit events' },
  { value: 'events.registrations.manage', label: 'Registrations', description: 'Event sign-ups and badges' },
  { value: 'applications.review', label: 'Review queue', description: 'Review membership applications' },
  { value: 'membership.manage', label: 'Members', description: 'Applications, members, cards and review teams' },
  { value: 'hr.manage', label: 'HR', description: 'Departments, their heads and Hero of the Month awards' },
  { value: 'points.manage', label: 'Points', description: 'Give, take away and reset member points' },
  { value: 'department.view', label: 'My department', description: 'Members and points of the departments they head' },
  { value: 'messages.view', label: 'Messages', description: 'Read contact messages' },
  { value: 'tasks.manage', label: 'Tasks', description: 'Assign tasks to members' },
  { value: 'inventory.manage', label: 'Inventory', description: 'Inventory, shelves and borrowing' },
  { value: 'needs.manage', label: 'Needs lists', description: 'Needs lists and departments' },
  { value: 'finance.manage', label: 'Finance', description: 'Income, expenses and budgets' },
  { value: 'media.manage', label: 'Media planner', description: 'Social media plan, captions and the frame studio' },
  { value: 'projects.manage', label: 'Projects', description: 'Publish projects' },
  { value: 'tutorials.manage', label: 'Tutorials', description: 'Write tutorials and workshop materials' },
  { value: 'gallery.manage', label: 'Gallery', description: 'Albums and photos' },
  { value: 'announcements.manage', label: 'Announcements', description: 'Publish announcements' },
  { value: 'links.manage', label: 'Links page', description: 'The public links page' },
  { value: 'polls.manage', label: 'Polls', description: 'Create polls and read their answers' },
  { value: 'email.send', label: 'Email', description: 'Send email campaigns' },
  { value: 'admin_users.manage', label: 'Admins', description: 'Admin accounts and roles' },
  { value: 'ai_knowledge.manage', label: 'AI knowledge', description: 'What the chatbot answers from' },
  { value: 'activity.view', label: 'Activity', description: 'The activity log' },
  { value: 'settings.manage', label: 'Settings', description: 'Console settings' },
]

/**
 * Roles saved with their own permission list (admin_roles.permissions), by
 * name. The store fills this in when the signed-in admin's profile loads; a
 * role that isn't here falls back to the built-in PERMISSIONS map.
 */
const stored = new Map()

export function registerRolePermissions(name, permissions) {
  if (!name) return
  if (Array.isArray(permissions)) stored.set(name, permissions)
  else stored.delete(name)
}

/** What a role may do: its saved list, else the built-in one. */
export function permissionsOf(role) {
  if (!role) return []
  const name = typeof role === 'string' ? role : role.name
  if (typeof role === 'object' && Array.isArray(role.permissions)) return role.permissions
  return stored.get(name) || PERMISSIONS[name] || []
}

/** The owner and super admins pass every permission check. */
export const isTopRole = role => role === ROLES.OWNER || role === ROLES.SUPER_ADMIN

export function hasPermission(userRole, permission) {
  if (!userRole) return false
  if (isTopRole(userRole)) return true
  return permissionsOf(userRole).includes(permission)
}

/**
 * Single source of truth for console navigation. The sidebar, the command
 * palette, the breadcrumb and the route guards all read this — they used to
 * each keep their own copy and drift apart.
 *
 * `group` sorts the rail into bands by what the work is about, so a long
 * list reads as a handful of short ones. Overview sits above them all.
 */
export const NAV_ITEMS = [
  { label: 'Overview', path: '/admin', icon: 'Gauge', group: 'home', end: true, permission: null },

  { label: 'Events', path: '/admin/events', icon: 'Calendar', group: 'events', permission: 'events.manage' },
  { label: 'Registrations', path: '/admin/registrations', icon: 'ClipboardCheck', group: 'events', permission: 'events.registrations.manage' },

  { label: 'My department', path: '/admin/department', icon: 'Building2', group: 'people', permission: 'department.view' },
  { label: 'Assessment', path: '/admin/assessment', icon: 'ClipboardCheck', group: 'people', permission: 'department.view' },
  { label: 'HR', path: '/admin/hr', icon: 'HeartHandshake', group: 'people', permission: 'hr.manage' },
  { label: 'Points', path: '/admin/points', icon: 'Trophy', group: 'people', permission: 'points.manage' },
  { label: 'Review queue', path: '/admin/review', icon: 'Inbox', group: 'people', permission: 'applications.review' },
  { label: 'Applications', path: '/admin/applications', icon: 'UserCheck', group: 'people', permission: 'membership.manage' },
  { label: 'Members', path: '/admin/members', icon: 'IdCard', group: 'people', permission: 'membership.manage' },
  { label: 'Review teams', path: '/admin/teams', icon: 'Network', group: 'people', permission: 'membership.manage' },

  { label: 'Messages', path: '/admin/messages', icon: 'Mail', group: 'work', permission: 'messages.view' },
  { label: 'Tasks', path: '/admin/tasks', icon: 'ListChecks', group: 'work', permission: 'tasks.manage' },

  { label: 'Inventory', path: '/admin/inventory', icon: 'Boxes', group: 'resources', permission: 'inventory.manage' },
  { label: 'Borrowing', path: '/admin/borrowing', icon: 'ArrowLeftRight', group: 'resources', permission: 'inventory.manage' },
  { label: 'Needs lists', path: '/admin/needs', icon: 'ClipboardList', group: 'resources', permission: 'needs.manage' },
  { label: 'Finance', path: '/admin/finance', icon: 'Wallet', group: 'resources', permission: 'finance.manage' },

  { label: 'Media planner', path: '/admin/media', icon: 'Clapperboard', group: 'publish', end: true, permission: 'media.manage' },
  { label: 'Frame studio', path: '/admin/media/studio', icon: 'Frame', group: 'publish', permission: 'media.manage' },
  { label: 'Projects', path: '/admin/projects', icon: 'CircuitBoard', group: 'publish', permission: 'projects.manage' },
  { label: 'Tutorials', path: '/admin/tutorials', icon: 'GraduationCap', group: 'publish', permission: 'tutorials.manage' },
  { label: 'Gallery', path: '/admin/gallery', icon: 'Images', group: 'publish', permission: 'gallery.manage' },
  { label: 'Announcements', path: '/admin/announcements', icon: 'Megaphone', group: 'publish', permission: 'announcements.manage' },
  { label: 'Member notices', path: '/admin/notices', icon: 'BellRing', group: 'people', permission: 'announcements.manage' },
  { label: 'Links page', path: '/admin/links', icon: 'Link2', group: 'publish', permission: 'links.manage' },
  { label: 'Polls', path: '/admin/polls', icon: 'Vote', group: 'publish', permission: 'polls.manage' },
  { label: 'Student Voice', path: '/admin/student-voice', icon: 'Megaphone', group: 'publish', permission: 'polls.manage' },
  { label: 'QR codes', path: '/admin/qr', icon: 'QrCode', group: 'publish', permission: null },
  { label: 'Email', path: '/admin/email', icon: 'Send', group: 'publish', permission: 'email.send' },

  { label: 'Admins', path: '/admin/admins', icon: 'Shield', group: 'console', permission: 'admin_users.manage' },
  { label: 'AI knowledge', path: '/admin/ai-knowledge', icon: 'Brain', group: 'console', permission: 'ai_knowledge.manage' },
  { label: 'Activity', path: '/admin/activity', icon: 'ScrollText', group: 'console', permission: 'activity.view' },
  { label: 'Settings', path: '/admin/settings', icon: 'SlidersHorizontal', group: 'console', permission: 'settings.manage' },
]

/** `label: null` renders the band without a heading and keeps it always open. */
export const NAV_GROUPS = [
  { id: 'home', label: null },
  { id: 'events', label: 'Events' },
  { id: 'people', label: 'People' },
  { id: 'work', label: 'Inbox & tasks' },
  { id: 'resources', label: 'Resources' },
  { id: 'publish', label: 'Publish' },
  { id: 'console', label: 'Console' },
]

/** Permissions an admin holds through what they do rather than their role. */
export function extraPermissions({ headsDepartment } = {}) {
  return headsDepartment ? ['department.view'] : []
}

export function navItemsFor(role, extra = []) {
  return NAV_ITEMS.filter(item => !item.permission || hasPermission(role, item.permission) || extra.includes(item.permission))
}

/** Longest matching nav path wins, so /admin never shadows /admin/events. */
export function navItemForPath(pathname) {
  return NAV_ITEMS.filter(item => (item.end ? pathname === item.path : pathname.startsWith(item.path)))
    .sort((a, b) => b.path.length - a.path.length)[0] || null
}
