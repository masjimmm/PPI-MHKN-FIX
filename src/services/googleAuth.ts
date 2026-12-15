import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const SCOPES = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
];

export const firebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(firebaseApp);

let cachedAccessToken: string | null = null;

export interface GooglePopupAuthResult {
  user: User;
  accessToken: string;
  idToken: string;
}

/**
 * Initiates official Google OAuth sign-in via Firebase Auth popup.
 * Tokens are kept strictly in memory (never written to localStorage/sessionStorage).
 */
export async function signInWithGooglePopup(): Promise<GooglePopupAuthResult> {
  const provider = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'select_account' });

  const result = await signInWithPopup(firebaseAuth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken || '';
  const idToken = await result.user.getIdToken(true);

  if (!accessToken && !idToken) {
    throw new Error('Token autentikasi Google tidak ditemukan.');
  }

  cachedAccessToken = accessToken || null;
  return {
    user: result.user,
    accessToken,
    idToken,
  };
}

export function getCachedGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export async function signOutGoogleAuth(): Promise<void> {
  cachedAccessToken = null;
  try {
    await signOut(firebaseAuth);
  } catch {
    // Ignore sign-out errors if no active Firebase session exists
  }
}
