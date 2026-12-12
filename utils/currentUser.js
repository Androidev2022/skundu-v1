import * as SecureStore from 'expo-secure-store';

/**
 * The logged-in user saved at login (SecureStore 'auth_user'), as
 * { id: number|null, name: string|null, raw }. Never falls back to another
 * user's id — callers must handle id === null (e.g. ask the user to log in again).
 */
/**
 * Who a record points to, from whatever the API sends: a user object
 * ({ id, name }) or a bare id. Pass candidate fields in priority order.
 * Returns { id: number|null, name: string|null }.
 */
export function userRef(...candidates) {
    let id = null;
    for (const v of candidates) {
        if (v && typeof v === 'object') {
            const name = v.name || v.full_name || v.user_name || null;
            const vid = Number(v.id);
            if (name) return { id: Number.isInteger(vid) ? vid : id, name };
            if (id === null && Number.isInteger(vid)) id = vid;
        } else if (id === null && v != null && v !== '' && Number.isInteger(Number(v))) {
            id = Number(v);
        }
    }
    return { id, name: null };
}

/**
 * Name to show for a user reference: the API's name, else the logged-in
 * user's own name when the id is theirs, else '—' (never "User #10").
 */
export function displayUserName(ref, me) {
    if (typeof ref === 'string') return ref.trim() || '—';
    if (ref?.name) return ref.name;
    if (ref?.id != null && me?.id === ref.id && me?.name) return me.name;
    return '—';
}

export async function getCurrentUser() {
    try {
        const raw = await SecureStore.getItemAsync('auth_user');
        const user = raw ? JSON.parse(raw) : null;
        const id = Number(user?.id);
        return {
            id: Number.isInteger(id) && id > 0 ? id : null,
            name: user?.name || user?.full_name || user?.user_name || null,
            raw: user,
        };
    } catch {
        return { id: null, name: null, raw: null };
    }
}
