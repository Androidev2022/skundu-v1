import * as SecureStore from 'expo-secure-store';
import { createNavigationContainerRef } from '@react-navigation/native';
import { getFcmTokenSafe } from './firebase';

import { BASE_URL } from '../config';

/* =====================================================
   Shared API client
   - adds the auth token to every request
   - handles 401 / "Unauthenticated." in one place
   - one logout used by every screen
   ===================================================== */

// Attached to <NavigationContainer ref={navigationRef}> in App.js so we can
// send the user to Login from outside a screen.
export const navigationRef = createNavigationContainerRef();

const SESSION_KEYS = ['auth_token', 'token_type', 'auth_user', 'selected_project'];

export class ApiError extends Error {
    constructor(message, status, data) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.data = data;
    }
}

export async function getAuthHeaders() {
    const token = await SecureStore.getItemAsync('auth_token');
    if (!token) return {};
    const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
    return { Authorization: `${tokenType} ${token}` };
}

export async function clearSession() {
    await Promise.all(
        SESSION_KEYS.map((key) => SecureStore.deleteItemAsync(key).catch(() => { }))
    );
}

export function goToLogin() {
    if (navigationRef.isReady()) {
        navigationRef.reset({ index: 0, routes: [{ name: 'Login' }] });
    }
}

/**
 * Send a request through React Native's XMLHttpRequest.
 *
 * Expo replaces the global `fetch` with `expo/fetch`, which can't serialize
 * React Native FormData file parts ({ uri, name, type }) and throws before the
 * request is sent. XHR uses the native networking layer that reads `uri` files.
 * Resolves with a minimal Response-like object.
 */
function xhrRequest(url, { method, headers, body }) {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open(method, url);
        Object.entries(headers).forEach(([key, value]) => xhr.setRequestHeader(key, value));

        xhr.onload = () => {
            const text = xhr.responseText;
            resolve({
                ok: xhr.status >= 200 && xhr.status < 300,
                status: xhr.status,
                json: async () => JSON.parse(text),
            });
        };
        xhr.onerror = () => reject(new Error('Network request failed'));
        xhr.ontimeout = () => reject(new Error('Network request timed out'));

        xhr.send(body);
    });
}

let handlingUnauthorized = false;

async function handleUnauthorized() {
    // Several requests can fail with 401 at once — only redirect once.
    if (handlingUnauthorized) return;
    handlingUnauthorized = true;
    try {
        await clearSession();
        goToLogin();
    } finally {
        handlingUnauthorized = false;
    }
}

/**
 * Fetch an API endpoint and return the parsed JSON body.
 *
 *   const json = await apiFetch('/api/tasks', { params: { per_page: 100 } });
 *   await apiFetch('/api/tasks', { method: 'POST', body: { title } });
 *   await apiFetch('/api/files', { method: 'POST', body: formData });
 *
 * Options:
 *   method   - HTTP method (default GET)
 *   params   - object turned into a query string (null/undefined/'' skipped)
 *   body     - plain object (sent as JSON) or FormData (sent as multipart)
 *   headers  - extra headers
 *   auth     - set false for public endpoints (login, forgot password)
 *
 * Throws ApiError on network failure, non-2xx status or `success: false`.
 * On 401 the session is cleared and the app returns to Login.
 */
export async function apiFetch(path, { method = 'GET', params, body, headers, auth = true } = {}) {
    let url = /^https?:\/\//i.test(path) ? path : `${BASE_URL}${path.startsWith('/') ? '' : '/'}${path}`;

    if (params) {
        const qs = new URLSearchParams();
        Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined && value !== null && value !== '') qs.append(key, String(value));
        });
        const query = qs.toString();
        if (query) url += (url.includes('?') ? '&' : '?') + query;
    }

    const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

    const finalHeaders = {
        Accept: 'application/json',
        ...(body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
        ...(auth ? await getAuthHeaders() : {}),
        ...headers,
    };

    let response;
    try {
        response = isFormData
            ? await xhrRequest(url, { method, headers: finalHeaders, body })
            : await fetch(url, {
                method,
                headers: finalHeaders,
                body: body == null ? undefined : JSON.stringify(body),
            });
    } catch (err) {
        console.warn('[apiFetch] request failed:', method, url, err?.message);
        throw new ApiError('Network error. Please check your connection.', 0, null);
    }

    const json = await response.json().catch(() => null);

    if (auth && (response.status === 401 || json?.message === 'Unauthenticated.')) {
        await handleUnauthorized();
        throw new ApiError('Your session has expired. Please log in again.', 401, json);
    }

    if (!response.ok || json?.success === false) {
        throw new ApiError(
            json?.message ?? `Request failed (status ${response.status}).`,
            response.status,
            json
        );
    }

    return json;
}

/**
 * Log out on the server (best effort), clear the stored session and return
 * to Login. Sends the FCM token as `device_token` so the server stops
 * pushing this user's notifications to this phone.
 */
export async function logout() {
    try {
        const authHeaders = await getAuthHeaders();
        if (authHeaders.Authorization) {
            const deviceToken = await getFcmTokenSafe();
            await fetch(`${BASE_URL}/api/auth/logout`, {
                method: 'POST',
                headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...authHeaders },
                body: JSON.stringify(deviceToken ? { device_token: deviceToken } : {}),
            });
        }
    } catch (_) {
        // Ignore network errors on logout
    } finally {
        await clearSession();
        goToLogin();
    }
}
