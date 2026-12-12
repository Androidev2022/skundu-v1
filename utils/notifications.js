// utils/notifications.js
// FCM push notifications, following the "UFS CRM Push Notifications — Mobile
// Integration Guide": register the token with POST /api/devices, route taps
// by data.type, and mark the push read via its notification_id.
import { Platform, PermissionsAndroid, Alert, Share } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { setNotificationHandler } from 'expo-notifications/build/NotificationsHandler';
import { addNotificationResponseReceivedListener } from 'expo-notifications/build/NotificationsEmitter';
import { AndroidImportance } from 'expo-notifications/build/NotificationChannelManager.types';
import { setNotificationChannelAsync } from 'expo-notifications/build/setNotificationChannelAsync';
import { deleteNotificationChannelAsync } from 'expo-notifications/build/deleteNotificationChannelAsync';
import { scheduleNotificationAsync } from 'expo-notifications/build/scheduleNotificationAsync';

import { apiFetch, navigationRef } from './api';
import { messaging, rnfbMessaging, isExpoGo } from './firebase';
import { expo as appConfig } from '../app.json';

// Android channel id. Tell the backend team this id; pushes naming an unknown
// channel use the manifest default set by app.json's defaultChannel.
// A channel's sound can't change once created on a device, so a new sound on an
// existing install needs a new id. defaultChannel in app.json and the channel id
// in firebase.json must match this one, or the Android manifest merge fails.
export const ANDROID_CHANNEL_ID = 'ufs_alerts';
const LEGACY_ANDROID_CHANNEL_ID = 'default';
// Bundled through the expo-notifications "sounds" list in app.json
const NOTIFICATION_SOUND = 'ufs_chime.wav';

// Show notifications even when the app is open (foreground)
setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

// Android 8+ needs a channel.
async function createAndroidChannel() {
  if (Platform.OS !== 'android') return;
  await setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
    name: 'UFS Alerts',
    importance: AndroidImportance.MAX,
    sound: NOTIFICATION_SOUND,
    vibrationPattern: [0, 250, 250, 250],
  });
  // Pushes still sent to the old id fall back to the manifest default channel
  await deleteNotificationChannelAsync(LEGACY_ANDROID_CHANNEL_ID);
}

export async function requestNotificationPermission() {
  if (Platform.OS === 'android') {
    if (Platform.Version < 33) return true; // no runtime permission before Android 13
    const res = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
    );
    return res === PermissionsAndroid.RESULTS.GRANTED;
  }
  if (!messaging) return false;
  const { AuthorizationStatus } = rnfbMessaging;
  const status = await rnfbMessaging.requestPermission(messaging);
  return (
    status === AuthorizationStatus.AUTHORIZED ||
    status === AuthorizationStatus.PROVISIONAL
  );
}

export async function getFcmToken() {
  if (!messaging) return null;
  try {
    const token = await rnfbMessaging.getToken(messaging);
    // console.log('FCM token:', token);
    return token;
  } catch (e) {
    console.log('FCM token error:', e);
    return null;
  }
}

// POST /api/devices — idempotent (201 new, 200 refreshed), so it is safe to
// call on every launch. Skips silently when the user isn't logged in yet.
export async function registerDevice(token) {
  if (!token) {
    console.log('Device registration skipped: no FCM token');
    return;
  }
  const authToken = await SecureStore.getItemAsync('auth_token');
  if (!authToken) {
    console.log('Device registration skipped: not logged in');
    return;
  }

  try {
    // console.log('Registering device, FCM token:', token);
    const json = await apiFetch('/api/devices', {
      method: 'POST',
      body: {
        token,
        platform: Platform.OS, // must be exactly 'android' | 'ios'
        device_name: Platform.constants?.Model || undefined,
        app_version: appConfig?.version,
      },
    });
    console.log('Device registered:', json?.message, json?.data);
  } catch (e) {
    // A failure is retried on the next launch
    console.log('Device registration failed:', e?.status, e?.message, e?.data?.errors);
  }
}

// DELETE /api/devices — for an in-app "push off" switch. Answers 200 even
// for an unknown token.
export async function unregisterDevice() {
  const token = await getFcmToken();
  if (!token) return;
  await apiFetch('/api/devices', { method: 'DELETE', body: { token } }).catch(() => {});
}

// TEMP (testing): pops up the FCM token so it can be shared off the phone.
// Remove before release.
function showTokenForTesting(token) {
  Alert.alert(
    'FCM token',
    token ?? 'No token (permission denied or Firebase not set up)',
    [
      { text: 'Close', style: 'cancel' },
      token && { text: 'Share', onPress: () => Share.share({ message: token }) },
    ].filter(Boolean)
  );
}

// Call on app start AND right after a successful login.
// Pass { showToken: true } to pop up the token (testing only).
export async function initNotifications({ showToken = false } = {}) {
  if (isExpoGo) {
    console.log('Push notifications are off in Expo Go. Use the development build.');
    return null;
  }
  await createAndroidChannel();
  const granted = await requestNotificationPermission();
  if (!granted) {
    console.log('Notification permission denied');
    if (showToken) Alert.alert('FCM token', 'Notification permission denied. Allow notifications in phone settings.');
    return null;
  }
  const token = await getFcmToken();
  await registerDevice(token);
  if (showToken) showTokenForTesting(token);
  return token;
}

// ── Tap → screen ─────────────────────────────────────────────────────────────
// Map each push `type` to [screen, data key holding the record id].
// Other types carrying a task_id (task_assigned, task_seen) open that task; the
// rest (no detail screen in this app, or unknown) open the inbox.
const SCREEN_FOR_TYPE = {
  task_due: ['TaskDetails', 'task_id'],
  task_submitted: ['TaskDetails', 'task_id'],
  task_approved: ['TaskDetails', 'task_id'],
  task_returned: ['TaskDetails', 'task_id'],
  task_rejected: ['TaskDetails', 'task_id'],
  customer_feedback_corrective_action: ['TaskDetails', 'task_id'],
  dpr_submitted: ['DPRDetail', 'dpr_id'],
  site_issue_reported: ['IssueDetails', 'delay_id'],
  site_issue_updated: ['IssueDetails', 'delay_id'],
  material_shortage_raised: ['MaterialShortageDetailsScreen', 'material_shortage_id'],
  material_shortage_updated: ['MaterialShortageDetailsScreen', 'material_shortage_id'],
};

let pendingNavigation = null;

function navigateTo(screen, params) {
  if (navigationRef.isReady()) {
    navigationRef.navigate(screen, params);
  } else {
    // App is still starting up; App.js calls flushPendingNavigation() in onReady
    pendingNavigation = { screen, params };
  }
}

export function flushPendingNavigation() {
  if (pendingNavigation && navigationRef.isReady()) {
    navigationRef.navigate(pendingNavigation.screen, pendingNavigation.params);
    pendingNavigation = null;
  }
}

// Every push data value is a string; ids are parsed with Number().
export async function openFromPush(data = {}) {
  // Don't open protected screens if the user isn't logged in
  const authToken = await SecureStore.getItemAsync('auth_token');
  if (!authToken) return;

  const [screen, idKey] = SCREEN_FOR_TYPE[data.type] ??
    (data.task_id ? ['TaskDetails', 'task_id'] : ['Notifications']);
  const id = idKey ? Number(data[idKey]) : NaN;
  if (idKey && Number.isFinite(id)) {
    navigateTo(screen, { id });
  } else {
    navigateTo('Notifications');
  }

  // A test push has no notification_id: skip the mark-read call
  if (data.notification_id) {
    apiFetch(`/api/notifications/${data.notification_id}/read`, { method: 'POST' }).catch(() => {});
  }
}

export function setupNotificationListeners() {
  if (!messaging) return () => {}; // Expo Go: no Firebase

  const {
    onMessage,
    onTokenRefresh,
    onNotificationOpenedApp,
    getInitialNotification,
  } = rnfbMessaging;

  // 1. Message arrives while the app is open: FCM won't show it, so show it ourselves
  const unsubMessage = onMessage(messaging, async msg => {
    await scheduleNotificationAsync({
      content: {
        title: msg.notification?.title,
        body: msg.notification?.body,
        data: msg.data ?? {},
        sound: NOTIFICATION_SOUND,
      },
      // trigger: null would post to Expo's fallback channel and skip the custom sound
      trigger: { channelId: ANDROID_CHANNEL_ID },
    });
  });

  // 2. User taps the banner we showed in step 1
  const tapSub = addNotificationResponseReceivedListener(response => {
    openFromPush(response.notification.request.content.data ?? {});
  });

  // 3. User taps a notification while the app is in the background
  const unsubOpened = onNotificationOpenedApp(messaging, msg => openFromPush(msg?.data));

  // 4. User taps a notification while the app is fully closed
  getInitialNotification(messaging).then(msg => msg && openFromPush(msg.data));

  // 5. Token changed: register the new one
  const unsubToken = onTokenRefresh(messaging, token => registerDevice(token));

  return () => {
    unsubMessage();
    tapSub.remove();
    unsubOpened();
    unsubToken();
  };
}
