// =====================================================
// ROLES & PERMISSIONS
// One source of truth. Screens ask "can I do X?",
// never "is this user a PMO?".
// =====================================================

export const ROLES = {
    SITE_INCHARGE: 'site_incharge',
    PC: 'pc',
    PMO: 'pmo',
};

// Whatever spellings your API may return, mapped to one value.
const ROLE_ALIASES = {
    'site_incharge': ROLES.SITE_INCHARGE,
    'site-incharge': ROLES.SITE_INCHARGE,
    'site incharge': ROLES.SITE_INCHARGE,
    'siteincharge': ROLES.SITE_INCHARGE,
    'site_in_charge': ROLES.SITE_INCHARGE,
    'incharge': ROLES.SITE_INCHARGE,

    'pc': ROLES.PC,
    'project_coordinator': ROLES.PC,
    'project-coordinator': ROLES.PC,
    'project coordinator': ROLES.PC,

    'pmo': ROLES.PMO,
    'pmo_head': ROLES.PMO,
    'pmo-head': ROLES.PMO,
    'pmo head': ROLES.PMO,
};

export const normalizeRole = (raw) => {
    const key = String(raw ?? '').toLowerCase().trim();
    return ROLE_ALIASES[key] ?? null;
};

export const getPrimaryRole = (user) => {
    const roles = user?.roles ?? [];

    for (const raw of roles) {
        const role = normalizeRole(raw);
        if (role) return role;
    }

    return null;
};

// =====================================================
// PERMISSIONS
// Add a permission string here, then gate the UI with it.
// =====================================================

export const PERMISSIONS = {
    [ROLES.SITE_INCHARGE]: [
        'issue.create',
        'issue.view',
        'issue.update',
        'dpr.create',
        'dpr.view',
        'attendance.mark',
        'attendance.view',
        'material.create',
        'material.view',
        'safety.checklist.submit',
        'safety.checklist.view',
        'safety.audit.create',
        'safety.audit.view',
        'grn.submit',
        'wir.create',
        'wir.view',
        'task.view',
    ],

    [ROLES.PC]: [
        'issue.view',
        'issue.update',
        'issue.resolve',
        'dpr.view',
        'dpr.approve',
        'attendance.view',
        'material.view',
        'material.approve',
        'wir.view',
        'wir.review',
        'task.view',
        'task.create',
        'task.assign',
        'safety.audit.view',
    ],

    [ROLES.PMO]: [
        'issue.view',
        'dpr.view',
        'dpr.approve',
        'attendance.view',
        'material.view',
        'wir.view',
        'wir.approve',
        'task.view',
        'task.create',
        'task.assign',
        'safety.audit.view',
        'reports.view',
        'projects.manage',
    ],
};

export const can = (user, permission) => {
    const role = getPrimaryRole(user);
    if (!role) return false;

    return (PERMISSIONS[role] ?? []).includes(permission);
};

// Any one of the listed permissions is enough.
export const canAny = (user, permissions = []) =>
    permissions.some((permission) => can(user, permission));

// Landing screen per role, used after login and on app start.
export const homeRouteFor = (user) => {
    switch (getPrimaryRole(user)) {
        case ROLES.PMO:
            return 'DashboardPMO';
        case ROLES.PC:
            return 'DashboardPC';
        case ROLES.SITE_INCHARGE:
            return 'Dashboard';
        default:
            return 'Dashboard';
    }
};
