// send-test.js — run on your computer/server, NOT inside the app.
// 1. Firebase Console → Project settings → Service accounts → Generate new private key
// 2. Save it as serviceAccount.json next to this file (never commit it)
// 3. npm install firebase-admin   (in a separate folder, not the app)
// 4. node send-test.js

const admin = require('firebase-admin');

admin.initializeApp({
  credential: admin.credential.cert(require('./serviceAccount.json')),
});

const FCM_TOKEN = 'PASTE_FCM_TOKEN_HERE';

admin
  .messaging()
  .send({
    token: FCM_TOKEN,
    notification: {
      title: 'New task assigned',
      body: 'Tap to view the task details',
    },
    // All data values must be strings
    data: {
      screen: 'TaskDetails',
      params: JSON.stringify({ taskId: '123' }),
    },
    android: {
      priority: 'high',
      notification: { channelId: 'ufs_alerts' },
    },
    // iOS plays a custom sound only when the push names it
    apns: { payload: { aps: { sound: 'ufs_chime.wav' } } },
  })
  .then(id => console.log('Sent:', id))
  .catch(err => console.error('Error:', err));