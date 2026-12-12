// utils/firebase.js
// Loads Firebase Messaging only when the native module exists.
// Expo Go has no Firebase native code, and a stale or incomplete development
// build can also be missing the native module.
import Constants, { ExecutionEnvironment } from 'expo-constants';

export const isExpoGo =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
  Constants.appOwnership === 'expo';

function loadFirebase() {
  if (isExpoGo) return { rnfbMessaging: null, messaging: null };

  try {
    const rnfbApp = require('@react-native-firebase/app');
    const rnfbMessaging = require('@react-native-firebase/messaging');
    return {
      rnfbMessaging,
      messaging: rnfbMessaging.getMessaging(rnfbApp.getApp()),
    };
  } catch (error) {
    console.warn(
      'Firebase native modules are unavailable. Push notifications are disabled.',
      error
    );
    return { rnfbMessaging: null, messaging: null };
  }
}

const firebase = loadFirebase();

export const rnfbMessaging = firebase.rnfbMessaging;
export const messaging = firebase.messaging;

// Returns the FCM token, or null in Expo Go / on error.
export async function getFcmTokenSafe() {
  if (!messaging) return null;
  try {
    return await rnfbMessaging.getToken(messaging);
  } catch (_) {
    return null;
  }
}
