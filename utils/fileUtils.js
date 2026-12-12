import 'expo-blob';
import * as SecureStore from 'expo-secure-store';
import { Alert, Linking } from 'react-native';

export { BASE_URL } from '../config';

/**
 * Returns authorization headers for authenticated API and file requests.
 */
export async function authHeaders() {
  const token = await SecureStore.getItemAsync('auth_token');
  const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
  return {
    ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
    Accept: 'application/json',
  };
}

/**
 * Decide whether a file is an image from mime_type or file extension.
 */
export const isImage = (f) => {
  if (!f) return false;
  const mime = (f.mime_type || f.type || '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  const name = (f.display_name || f.original_name || f.name || f.file_name || f.url || f.download_url || '').toLowerCase();
  return /\.(jpg|jpeg|png|webp|gif|bmp|heic|heif)$/i.test(name);
};

/**
 * Resolves file URL directly from the API response object.
 * Follows Rule 1: Never build file URLs yourself when the API provides them.
 */
export function getFileUrl(item, fallbackAuditId) {
  if (!item) return null;

  if (typeof item === 'object') {
    // 1. Direct URL from API
    const directUrl =
      item.download_url ||
      item.url ||
      item.file_url ||
      item.report_url ||
      item.before_photo_url ||
      item.after_photo_url ||
      item.docket_url ||
      item.pdf_url ||
      item.uri;

    if (directUrl && typeof directUrl === 'string') {
      return getFileUrl(directUrl, fallbackAuditId);
    }

    // 2. Safety audit file endpoint: GET /api/safety-audits/:safetyAudit/files/:file
    const auditId = fallbackAuditId || item.safety_audit_id || item.safetyAudit || item.audit_id;
    if (item.id && auditId) {
      return `${BASE_URL}/api/safety-audits/${auditId}/files/${item.id}`;
    }

    if (item.path || item.file_path) {
      return getFileUrl(item.path || item.file_path, fallbackAuditId);
    }
  }

  if (typeof item === 'string') {
    let url = item.trim();
    if (url.startsWith('http://') || url.startsWith('https://')) {
      if (/^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?/i.test(url)) {
        return url.replace(/^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?/i, BASE_URL);
      }
      return url;
    }
    const cleanPath = url.startsWith('/') ? url : `/${url}`;
    return `${BASE_URL}${cleanPath}`;
  }

  return null;
}

/**
 * In-memory authenticated image byte fetcher.
 * Converts binary response into a base64 Data URL for native Image rendering.
 */
export const fetchAuthenticatedDataUrl = async (url, token, tokenType = 'Bearer') => {
  if (!url) return null;
  if (url.startsWith('data:') || url.startsWith('file://')) return url;

  const authHeader = token ? (token.startsWith('Bearer ') ? token : `${tokenType} ${token}`) : undefined;
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Accept: 'image/*, application/octet-stream, */*',
      ...(authHeader ? { Authorization: authHeader } : {}),
    },
  });

  if (!res.ok) {
    throw new Error(`Failed to load image (Status ${res.status})`);
  }

  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
};

const safeName = (name) => (name || 'document').replace(/[^\w.\-]+/g, '_');

/** Short stable hash of a string (djb2), so the same URL always maps to the same cache file. */
const hashString = (s) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};

/**
 * Downloads a remote protected file with Bearer token into local cache and opens it with system viewer.
 * Section 5 implementation: handles PDFs and documents.
 */
export async function openRemoteFile(file, fallbackAuditId) {
  const url = getFileUrl(file, fallbackAuditId);
  if (!url) {
    Alert.alert('File Error', 'Unable to resolve file link.');
    return;
  }

  const fileName = file?.display_name || file?.original_name || file?.name || 'document';

  try {
    let FileSystem = null;
    let Sharing = null;

    try {
      FileSystem = require('expo-file-system/legacy');
    } catch (_) {
      try {
        FileSystem = require('expo-file-system');
      } catch (__) {}
    }
    try {
      Sharing = require('expo-sharing');
    } catch (_) {}

      if (FileSystem && Sharing && (await Sharing.isAvailableAsync().catch(() => false))) {
        // Stable cache name (file id, else a hash of the URL) so a file is downloaded
        // once and reopened instantly — Date.now() made every tap download again.
        const target = `${FileSystem.cacheDirectory}${file?.id || hashString(url)}-${safeName(fileName)}`;
        const existing = await FileSystem.getInfoAsync(target).catch(() => ({ exists: false }));

        if (!existing.exists) {
          const token = await SecureStore.getItemAsync('auth_token');
          const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
          const headers = {
            ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
          };

          const result = await FileSystem.downloadAsync(url, target, { headers });
          if (result.status !== 200) {
            await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {});
            throw new Error(`Download failed with status ${result.status}`);
          }
        }

        await Sharing.shareAsync(target, {
          mimeType: file?.mime_type || (fileName.toLowerCase().endsWith('.pdf') ? 'application/pdf' : undefined),
          UTI: file?.mime_type === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf') ? 'com.adobe.pdf' : undefined,
        });
        return;
      }

      // Fallback if expo-sharing is unavailable
      await Linking.openURL(url);
    } catch (err) {
      console.warn('[fileUtils] openRemoteFile error:', err);
      Alert.alert(
        'Document Notice',
        `${fileName}\n\nCould not open document with system viewer: ${err.message || 'Error downloading file'}`,
        [
          { text: 'Open in Browser', onPress: () => Linking.openURL(url).catch(() => {}) },
          { text: 'Cancel', style: 'cancel' },
        ]
      );
    }
}
