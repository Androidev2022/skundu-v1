import { useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';

/** Roles that review work but don't record site progress (PC & PMO) */
const REVIEWER_ROLES = ['pmo', 'pmo_head', 'pmo-head', 'pmo head', 'pc', 'project_coordinator', 'project coordinator'];

/** All role strings on a user object (role, designation, roles[]) */
const userRoleStrings = (u) => [
    u?.role,
    u?.designation,
    ...(Array.isArray(u?.roles) ? u.roles.map((x) => x?.name ?? x) : []),
].filter((x) => typeof x === 'string' && x.trim());

export const isRoleReviewer = (roleStr) => {
    const r = String(roleStr || '').toLowerCase().trim();
    if (!r) return false;
    return REVIEWER_ROLES.some((role) => r === role || r.includes(role) || role.includes(r));
};

/** True when the logged-in user (auth_user in SecureStore) is a PC or PMO. */
export async function isCurrentUserReviewer() {
    try {
        const raw = await SecureStore.getItemAsync('auth_user');
        const user = raw ? JSON.parse(raw) : null;
        return userRoleStrings(user).some(isRoleReviewer);
    } catch {
        return false;
    }
}

/**
 * { isReviewer, roleChecked } for the logged-in user.
 * Hide role-gated actions until roleChecked, so they never flash for PC/PMO.
 */
export function useIsReviewer() {
    const [state, setState] = useState({ isReviewer: false, roleChecked: false });

    useEffect(() => {
        let cancelled = false;
        isCurrentUserReviewer().then((isReviewer) => {
            if (!cancelled) setState({ isReviewer, roleChecked: true });
        });
        return () => {
            cancelled = true;
        };
    }, []);

    return state;
}
