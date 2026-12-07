import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, User as FirebaseUser } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  serverTimestamp
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const firebaseApp = app;
export const firestoreDb = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const firebaseAuth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: firebaseAuth.currentUser?.uid,
      email: firebaseAuth.currentUser?.email,
      emailVerified: firebaseAuth.currentUser?.emailVerified,
      isAnonymous: firebaseAuth.currentUser?.isAnonymous,
      tenantId: firebaseAuth.currentUser?.tenantId,
      providerInfo:
        firebaseAuth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;

export async function testConnection(): Promise<void> {
  if (connectionTested || typeof window === 'undefined') return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function clampId(raw: string, maxLen: number, fallback: string): string {
  const cleaned = String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, maxLen);
  if (!cleaned || !VALID_ID_REGEX.test(cleaned)) {
    return fallback;
  }
  return cleaned;
}

export async function syncFirebaseUserToFirestore(
  fbUser: FirebaseUser,
  cegUserId: string,
  country?: string
): Promise<void> {
  if (!fbUser?.uid || !fbUser.emailVerified) return;

  const safeUid = clampId(fbUser.uid, 128, '');
  if (!safeUid) return;

  const safeCegId = clampId(cegUserId || `CEG-${safeUid.slice(0, 6)}`, 32, 'CEG-USER');
  const safeDisplayName = String(fbUser.displayName || fbUser.email?.split('@')[0] || 'User')
    .trim()
    .slice(0, 80) || 'User';
  const safePhoto = typeof fbUser.photoURL === 'string' ? fbUser.photoURL.trim().slice(0, 1000) : '';
  const safeEmail = String(fbUser.email || '').trim().toLowerCase().slice(0, 160);
  const safeCountry = typeof country === 'string' ? country.trim().slice(0, 60) : '';

  const profilePath = `user_profiles/${safeUid}`;
  const profileRef = doc(firestoreDb, 'user_profiles', safeUid);
  try {
    const existingProfile = await getDoc(profileRef);
    if (!existingProfile.exists()) {
      await setDoc(profileRef, {
        uid: safeUid,
        cegUserId: safeCegId,
        displayName: safeDisplayName,
        ...(safePhoto ? { photoURL: safePhoto } : {}),
        ...(safeCountry ? { country: safeCountry } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else {
      await updateDoc(profileRef, {
        displayName: safeDisplayName,
        ...(safePhoto ? { photoURL: safePhoto } : {}),
        ...(safeCountry ? { country: safeCountry } : {}),
        updatedAt: serverTimestamp()
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }

  if (safeEmail && safeEmail.includes('@')) {
    const privatePath = `user_private/${safeUid}`;
    const privateRef = doc(firestoreDb, 'user_private', safeUid);
    try {
      const existingPrivate = await getDoc(privateRef);
      if (!existingPrivate.exists()) {
        await setDoc(privateRef, {
          uid: safeUid,
          email: safeEmail,
          role: 'user',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      } else {
        await updateDoc(privateRef, {
          email: safeEmail,
          updatedAt: serverTimestamp()
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, privatePath);
    }
  }
}
