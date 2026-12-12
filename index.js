import { registerRootComponent } from 'expo';
import { messaging, rnfbMessaging } from './utils/firebase';
import App from './App';

// Must be registered at the top level, before the app mounts.
// Runs when a message arrives while the app is in the background or closed.
// Skipped in Expo Go, which has no Firebase.
if (messaging) {
  rnfbMessaging.setBackgroundMessageHandler(messaging, async remoteMessage => {
    console.log('Background message:', remoteMessage);
  });
}

registerRootComponent(App);
