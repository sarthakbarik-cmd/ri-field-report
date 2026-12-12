import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

/** The app's Firestore database, for counters the app itself cannot write. */
export function usageDb() {
  const app = getApps().some(item => item.name === '[DEFAULT]') ? getApp() : initializeApp({ projectId: 'osrfoa-b23ae' });
  return getFirestore(app, 'ai-studio-offlinekhana2cor-e1adc7f0-9beb-4b91-b2bb-2230d315d843');
}
