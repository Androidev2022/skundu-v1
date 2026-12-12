import * as SecureStore from 'expo-secure-store';

import { apiFetch } from './api';

/**
 * Get the currently selected project from route params or SecureStore.
 * Returns { id, name, location, raw } or null.
 */
export async function getSelectedProject(routeParams) {
  try {
    // 1. Check route params first
    const fromParams = routeParams?.project ?? routeParams?.selectedProject ?? routeParams?.site;
    if (fromParams) {
      if (typeof fromParams === 'object') {
        const id = fromParams.id != null ? String(fromParams.id) : (fromParams.projectId != null ? String(fromParams.projectId) : '');
        const name = fromParams.name ?? fromParams.title ?? '';
        if (id || name) {
          return {
            id,
            name,
            location: fromParams.location ?? '',
            raw: fromParams,
          };
        }
      } else if (typeof fromParams === 'string' || typeof fromParams === 'number') {
        return {
          id: String(fromParams),
          name: String(fromParams),
          raw: fromParams,
        };
      }
    }

    // 2. Fallback to SecureStore 'selected_project'
    const raw = await SecureStore.getItemAsync('selected_project');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed) {
        return {
          id: parsed.id != null ? String(parsed.id) : '',
          name: parsed.name ?? '',
          location: parsed.location ?? '',
          raw: parsed,
        };
      }
    }
  } catch (e) {
    console.warn('[getSelectedProject] error:', e);
  }
  return null;
}

/**
 * Persist the selected project to SecureStore.
 */
export async function setSelectedProject(project) {
  try {
    if (!project) {
      await SecureStore.deleteItemAsync('selected_project');
      return;
    }
    const formatted = typeof project === 'object' ? project : { id: String(project), name: String(project) };
    await SecureStore.setItemAsync('selected_project', JSON.stringify(formatted));
  } catch (e) {
    console.warn('[setSelectedProject] error:', e);
  }
}

/**
 * Make sure a project is selected: if none is saved yet, save the first
 * project from GET /api/projects. Called right after login and on app launch,
 * so every screen (towers, DPR, DLR, tasks…) starts with a project.
 * Returns the selected project, or null if the user has no projects.
 */
export async function ensureDefaultProject() {
  const saved = await getSelectedProject();
  if (saved?.id) return saved;

  try {
    const json = await apiFetch('/api/projects', { params: { per_page: 100 } });
    const items = json?.data?.items ?? json?.data ?? [];
    const first = Array.isArray(items) ? items[0] : null;
    if (!first) return null;

    const project = {
      id: String(first.id),
      name: first.name ?? '',
      code: first.code ?? '',
      location: first.region?.name ? `${first.region.name} Region` : first.company?.name ?? '',
    };
    await setSelectedProject(project);
    return project;
  } catch (e) {
    if (e?.status !== 401) console.warn('[ensureDefaultProject] error:', e);
    return null;
  }
}

/**
 * Filter an array of towers by project ID.
 * If towers match the projectId, returns filtered array.
 * If no towers match (e.g. backend items don't include project_id), returns original array.
 */
export function filterTowersByProject(towers, projectId) {
  if (!Array.isArray(towers)) return [];

  // Filter out any legacy 'ALL' item if present
  const validTowers = towers.filter((t) => t?.id !== 'ALL' && t?.id !== 'all' && t?.name !== 'All Towers');

  if (!projectId || validTowers.length === 0) {
    return validTowers;
  }

  const pIdStr = String(projectId).trim();
  const filtered = validTowers.filter((t) => {
    const tProjId = t.project_id ?? t.projectId ?? t.project?.id ?? t.raw?.project_id ?? t.raw?.project?.id;
    if (tProjId != null && tProjId !== '') {
      return String(tProjId).trim() === pIdStr;
    }
    return true;
  });

  return filtered.length > 0 ? filtered : validTowers;
}

/**
 * Fetch towers for a specific project from GET /api/towers?project_id=...
 */
export async function fetchTowersForProject(projectId) {
  const json = (await apiFetch('/api/towers', {
    params: { per_page: 100, project_id: projectId },
  })) ?? {};

  const rawList = Array.isArray(json?.data?.items)
    ? json.data.items
    : Array.isArray(json?.data)
      ? json.data
      : Array.isArray(json?.data?.data)
        ? json.data.data
        : Array.isArray(json)
          ? json
          : [];

  // Filter towers by project ID if provided
  return filterTowersByProject(rawList, projectId);
}
