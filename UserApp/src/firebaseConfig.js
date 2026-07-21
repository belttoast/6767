import 'react-native-url-polyfill/auto';
import { initializeApp } from 'firebase/app';
import { initializeFirestore } from 'firebase/firestore';

import { Platform } from 'react-native';

const firebaseConfig = {
  apiKey: "AIzaSyCSsTzFDbMubq58ZKKjH-OvupMCMTubSTw",
  authDomain: "auramonster6767-7a5e1.firebaseapp.com",
  projectId: "auramonster6767-7a5e1",
  storageBucket: "auramonster6767-7a5e1.firebasestorage.app",
  messagingSenderId: "559029325247",
  appId: "1:559029325247:android:df453dbd46c68c2257e50a"
};

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(app, Platform.OS === 'web' ? {} : { experimentalForceLongPolling: true });
