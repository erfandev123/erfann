import { getMessaging, getToken, onMessage } from 'firebase/messaging';
import { db } from '../firebase';
import { doc, updateDoc } from 'firebase/firestore';

export const requestFirebaseNotificationPermission = async (userId: string) => {
  console.log('Requesting notification permission...');
  
  if (!('Notification' in window)) {
    console.log('This browser does not support notifications.');
    return;
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      console.log('Notification permission granted.');
      try {
        const messaging = getMessaging();
        // We use a dummy VAPID key or expect users to add one in their environment.
        // For development/demo without a real VAPID key, token generation will fail.
        const currentToken = await getToken(messaging, {
          vapidKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-skvMeZ2eqgU7zZ_9X3t3t_v9p9z9_v9_p9_vz9t_z9_v_z9t_z9_v' // Placeholder. Needs real VAPID key from Firebase Console.
        }).catch((err) => {
          console.warn('Failed to get FCM token. A real VAPID key from Firebase console is required for real push notifications.', err);
          return null;
        });
        
        if (currentToken) {
          console.log('FCM Token generated:', currentToken);
          // Save the token to the user's profile in Firestore
          await updateDoc(doc(db, 'users', userId), {
            fcmToken: currentToken
          });
        } else {
          console.log('No registration token available. Request permission to generate one.');
        }
      } catch (err) {
         console.warn('Firebase Messaging not initialized or VAPID key missing. Proceeding without true push notifications.', err);
      }
    } else {
      console.log('Unable to get permission to notify.');
    }
  } catch (error) {
    console.error('Error getting notification permission', error);
  }
};

export const onMessageListener = () => {
  try {
    const messaging = getMessaging();
    return new Promise((resolve) => {
      onMessage(messaging, (payload) => {
        resolve(payload);
      });
    });
  } catch (err) {
    // Messaging won't work in iframes or without config, return empty promise
    return new Promise(() => {});
  }
};
