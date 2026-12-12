import { useState, useEffect, useCallback } from "react";

import { apiFetch } from "../utils/api";

/**
 * Fetches the full project list from GET /api/projects.
 *
 * Returns:
 *   projects  - array of project objects from data.items (or [])
 *   loading   - true while the first fetch is in flight
 *   error     - error message string, or null
 *   refresh() - call to manually re-fetch
 */
export function useProjects() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchProjects = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      // apiFetch handles the token and redirects to Login on 401
      const json = await apiFetch("/api/projects");

      // API shape: { success, message, data: { items: [...] } }
      const items = json?.data?.items ?? json?.data ?? [];
      setProjects(Array.isArray(items) ? items : []);
    } catch (err) {
      if (err?.status !== 401) console.error("[useProjects] error:", err);
      setError(err?.message ?? "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  return { projects, loading, error, refresh: fetchProjects };
}
