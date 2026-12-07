import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = ['https://www.googleapis.com/auth/gmail.send'];

let cachedAuth: Auth | null = null;
let cachedProvider: GoogleAuthProvider | null = null;
let isSigningIn = false;
// Access token is cached strictly in memory (never localStorage/sessionStorage).
let cachedAccessToken: string | null = null;

function getLazyFirebaseAuth(): { auth: Auth; provider: GoogleAuthProvider } {
  if (!cachedAuth) {
    const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
    cachedAuth = getAuth(app);
  }
  if (!cachedProvider) {
    const provider = new GoogleAuthProvider();
    for (const scope of SCOPES) {
      provider.addScope(scope);
    }
    cachedProvider = provider;
  }
  return { auth: cachedAuth, provider: cachedProvider };
}

export function initGmailAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void
) {
  try {
    const { auth } = getLazyFirebaseAuth();
    return onAuthStateChanged(auth, (user: User | null) => {
      if (user && cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.(user);
      }
    });
  } catch {
    return () => {};
  }
}

export async function googleSignInForGmail(): Promise<{
  user: User;
  accessToken: string;
} | null> {
  isSigningIn = true;
  try {
    const { auth, provider } = getLazyFirebaseAuth();
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to obtain Gmail access token from Google Sign-In.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getCachedGmailToken(): string | null {
  return cachedAccessToken;
}

export async function signOutGmail(): Promise<void> {
  if (cachedAuth) {
    await cachedAuth.signOut();
  }
  cachedAccessToken = null;
}
