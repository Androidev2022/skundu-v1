// App-wide configuration. Values come from .env (EXPO_PUBLIC_* variables).

// const DEFAULT_API_URL = 'https://backendapis.unifiedsystems.in';
const DEFAULT_API_URL = 'https://ufs.smsolutions.in/';

// No trailing slash, so `${BASE_URL}/api/...` always works.
export const BASE_URL = (process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_URL).replace(/\/+$/, '');
