import { useAuth } from '../auth/AuthContext';

/**
 * Renders its children only when the signed-in user holds the permission.
 *
 *   <Can perm="issue.create">
 *     <CreateIssueButton />
 *   </Can>
 *
 *   <Can perm="issue.create" fallback={<ReadOnlyNotice />}>
 *     ...
 *   </Can>
 *
 * Pass `any` instead of `perm` when several permissions unlock the same UI.
 */
export default function Can({ perm, any, fallback = null, children }) {
    const { can, canAny } = useAuth();

    const allowed = any ? canAny(any) : can(perm);

    if (!allowed) return fallback;

    return typeof children === 'function' ? children() : children;
}
