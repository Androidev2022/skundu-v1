import { apiFetch } from './api';

/* =====================================================
   Tower overview — "Today's Overview" counts
   GET /api/towers/overview?project_id=…[&tower_id=…]

   Without tower_id the API sums every tower in the project.
   Response: data.summary = {
     tasks_in_hand, open_site_issues,
     safety_screen_units: { total, completed, pending, completion_pct, milestones },
     wirs: { … },
   }
   ===================================================== */

const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
};

// WIR block may be a number or an object; take the first count-like field.
const wirCount = (wirs) => {
    if (wirs == null) return null;
    if (typeof wirs !== 'object') return num(wirs);
    return num(wirs.pending ?? wirs.open ?? wirs.count ?? wirs.total);
};

/** Map the API summary to the counts used by the dashboard tiles. */
export function mapTowerOverview(summary) {
    if (!summary) return null;
    return {
        tasks: num(summary.tasks_in_hand) ?? 0,
        issues: num(summary.open_site_issues) ?? 0,
        // Units still to be completed — what needs attention today.
        safetyScreens: num(summary.safety_screen_units?.pending ?? summary.safety_screen_units?.total) ?? 0,
        inspections: wirCount(summary.wirs) ?? 0,
    };
}

/** Fetch today's overview counts for a project (optionally one tower). */
export async function fetchTowerOverview(projectId, towerId) {
    const json = await apiFetch('/api/towers/overview', {
        params: { project_id: projectId, tower_id: towerId },
    });
    return mapTowerOverview(json?.data?.summary);
}
