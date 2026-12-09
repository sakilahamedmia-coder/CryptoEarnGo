import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, User as FirebaseUser } from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  writeBatch
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  Banner,
  DepositRequest,
  Order,
  Product,
  SystemSettings,
  Transaction,
  TransactionType,
  User,
  VideoBanner,
  WithdrawalRequest
} from '../types';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const firebaseApp = app;
export const firestoreDb = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const firebaseAuth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_ADMIN_EMAIL = 'sakilahamedmia@gmail.com';

export function isFirebaseAdminEmail(email?: string | null): boolean {
  return String(email || '').trim().toLowerCase() === FIREBASE_ADMIN_EMAIL;
}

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

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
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
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function logFirestoreWarning(error: unknown, operationType: OperationType, path: string | null): void {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.warn('Firestore Sync Warning: ', JSON.stringify(errInfo));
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

function toIsoString(ts: any): string {
  if (!ts) return new Date().toISOString();
  if (typeof ts === 'string') return ts;
  if (typeof ts?.toDate === 'function') {
    return ts.toDate().toISOString();
  }
  if (typeof ts?.seconds === 'number') {
    return new Date(ts.seconds * 1000).toISOString();
  }
  return new Date().toISOString();
}

function canWriteAsAdmin(): FirebaseUser | null {
  const fbUser = firebaseAuth.currentUser;
  if (!fbUser?.uid || !fbUser.emailVerified || !isFirebaseAdminEmail(fbUser.email)) {
    return null;
  }
  return fbUser;
}

async function resolveFirestoreOwnerUid(
  isAdminUser: boolean,
  currentFbUid: string,
  targetUid?: string,
  existingUid?: string,
  cegUserId?: string
): Promise<string | undefined> {
  const direct = clampId(targetUid || existingUid || '', 128, '');
  if (direct) return direct;
  if (!isAdminUser) {
    return clampId(currentFbUid, 128, '') || undefined;
  }
  if (cegUserId) {
    const lookedUp = await lookupFirebaseUidForCegUser(cegUserId);
    if (lookedUp) return clampId(lookedUp, 128, '') || undefined;
  }
  return undefined;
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
  const safeDisplayName =
    String(fbUser.displayName || fbUser.email?.split('@')[0] || 'User')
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
    logFirestoreWarning(error, OperationType.WRITE, profilePath);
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
          role: isFirebaseAdminEmail(safeEmail) ? 'admin' : 'user',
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
      logFirestoreWarning(error, OperationType.WRITE, privatePath);
    }
  }

  // Ensure user_wallets/{uid} exists with zeroed counters on initial Google sign-in
  const walletPath = `user_wallets/${safeUid}`;
  const walletRef = doc(firestoreDb, 'user_wallets', safeUid);
  try {
    const existingWallet = await getDoc(walletRef);
    if (!existingWallet.exists()) {
      await setDoc(walletRef, {
        uid: safeUid,
        cegUserId: safeCegId,
        balance: 0,
        totalDeposited: 0,
        totalWithdrawn: 0,
        totalEarned: 0,
        stateSeq: 1,
        updatedAt: serverTimestamp()
      });
    }
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, walletPath);
  }
}

export interface FirestoreUserWallet {
  uid: string;
  cegUserId: string;
  balance: number;
  totalDeposited: number;
  totalWithdrawn: number;
  totalEarned: number;
  stateSeq: number;
  walletToken?: string;
  updatedAt: string;
}

export async function lookupFirebaseUidForCegUser(cegUserId: string): Promise<string | undefined> {
  const fbUser = canWriteAsAdmin();
  if (!fbUser) return undefined;
  const safeCeg = clampId(cegUserId, 32, '');
  if (!safeCeg) return undefined;
  try {
    const q = query(collection(firestoreDb, 'user_profiles'), where('cegUserId', '==', safeCeg), limit(1));
    const snap = await getDocs(q);
    if (!snap.empty) {
      return snap.docs[0].id;
    }
  } catch (error) {
    logFirestoreWarning(error, OperationType.LIST, 'user_profiles');
  }
  return undefined;
}

export async function syncUserWalletToFirestore(
  user: User,
  targetUid?: string,
  walletToken?: string
): Promise<void> {
  const fbUser = firebaseAuth.currentUser;
  if (!fbUser?.uid || !fbUser.emailVerified || !user?.id) return;

  const isAdminUser = isFirebaseAdminEmail(fbUser.email);
  let resolvedUid = clampId(targetUid || (fbUser.uid && !isAdminUser ? fbUser.uid : ''), 128, '');
  if (!resolvedUid && isAdminUser) {
    if (fbUser.email && user.email && fbUser.email.toLowerCase() === user.email.toLowerCase()) {
      resolvedUid = clampId(fbUser.uid, 128, '');
    } else {
      resolvedUid = (await lookupFirebaseUidForCegUser(user.id)) || '';
    }
  }
  if (!resolvedUid) return;

  const safeCegId = clampId(user.id, 32, 'CEG-USER');
  const safeToken = typeof walletToken === 'string' && walletToken.trim() ? walletToken.trim().slice(0, 2048) : undefined;
  const walletRef = doc(firestoreDb, 'user_wallets', resolvedUid);
  const walletPath = `user_wallets/${resolvedUid}`;

  const nextBalance = Math.max(0, Number(Number(user.balance || 0).toFixed(2)));
  const nextDeposited = Math.max(0, Number(Number(user.totalDeposited || 0).toFixed(2)));
  const nextWithdrawn = Math.max(0, Number(Number(user.totalWithdrawn || 0).toFixed(2)));
  const nextEarned = Math.max(0, Number(Number(user.totalEarned || 0).toFixed(2)));
  const nextSeq = Math.max(1, Math.floor(Number(user.stateSeq || 1)));

  try {
    const existingSnap = await getDoc(walletRef);
    if (!existingSnap.exists()) {
      if (isAdminUser) {
        await setDoc(walletRef, {
          uid: resolvedUid,
          cegUserId: safeCegId,
          balance: nextBalance,
          totalDeposited: nextDeposited,
          totalWithdrawn: nextWithdrawn,
          totalEarned: nextEarned,
          stateSeq: nextSeq,
          ...(safeToken ? { walletToken: safeToken } : {}),
          updatedAt: serverTimestamp()
        });
      } else if (resolvedUid === fbUser.uid) {
        await setDoc(walletRef, {
          uid: resolvedUid,
          cegUserId: safeCegId,
          balance: 0,
          totalDeposited: 0,
          totalWithdrawn: 0,
          totalEarned: 0,
          stateSeq: 1,
          updatedAt: serverTimestamp()
        });
      }
      return;
    }

    const existing = existingSnap.data();
    const prevSeq = Number(existing?.stateSeq || 0);
    if (isAdminUser) {
      if (nextSeq < prevSeq && existing?.balance === nextBalance && existing?.totalDeposited === nextDeposited) {
        return;
      }
      await updateDoc(walletRef, {
        uid: resolvedUid,
        cegUserId: safeCegId,
        balance: nextBalance,
        totalDeposited: nextDeposited,
        totalWithdrawn: nextWithdrawn,
        totalEarned: nextEarned,
        stateSeq: Math.max(nextSeq, prevSeq + 1),
        ...(safeToken ? { walletToken: safeToken } : {}),
        updatedAt: serverTimestamp()
      });
    } else if (resolvedUid === fbUser.uid) {
      // Security rules permit owner updates ONLY when deducting balance (never increasing)
      const prevBal = Number(existing?.balance || 0);
      if (nextBalance <= prevBal && nextBalance < prevBal) {
        await updateDoc(walletRef, {
          balance: nextBalance,
          stateSeq: Math.max(nextSeq, prevSeq + 1),
          ...(safeToken ? { walletToken: safeToken } : {}),
          updatedAt: serverTimestamp()
        });
      }
    }
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, walletPath);
  }
}

export async function syncProductToFirestore(product: Product): Promise<void> {
  if (!canWriteAsAdmin()) return;
  const safeId = clampId(product.id, 128, '');
  if (!safeId) return;

  const docPath = `catalog_products/${safeId}`;
  const payload: Record<string, any> = {
    id: safeId,
    title: String(product.title || 'Product').trim().slice(0, 140) || 'Product',
    category: String(product.category || 'General').trim().slice(0, 60) || 'General',
    price: Math.max(0, Number(product.price || 0)),
    isAvailable: Boolean(product.isAvailable),
    updatedAt: serverTimestamp()
  };

  if (product.description) {
    payload.description = String(product.description).trim().slice(0, 1200);
  }
  if (product.image && String(product.image).length <= 800000) {
    payload.image = String(product.image);
  }
  if (Array.isArray(product.images) && product.images.length > 0) {
    const safeImages: string[] = [];
    let totalBytes = product.image ? String(product.image).length : 0;
    for (const img of product.images.slice(0, 8)) {
      const s = String(img || '').trim();
      if (!s || s.length > 800000) continue;
      if (totalBytes + s.length > 750000 && s.startsWith('data:')) continue;
      safeImages.push(s);
      totalBytes += s.length;
    }
    if (safeImages.length > 0) {
      payload.images = safeImages;
    }
  }
  if (typeof product.video === 'string' && product.video.trim() && product.video.trim().length <= 2000) {
    payload.video = product.video.trim();
  }
  if (typeof product.originalPrice === 'number' && Number.isFinite(product.originalPrice) && product.originalPrice >= 0) {
    payload.originalPrice = Number(product.originalPrice);
  }
  if (typeof product.deliveryCharge === 'number' && Number.isFinite(product.deliveryCharge) && product.deliveryCharge >= 0) {
    payload.deliveryCharge = Number(product.deliveryCharge);
  }
  if (typeof product.stock === 'number' && Number.isFinite(product.stock) && product.stock >= 0) {
    payload.stock = Math.floor(product.stock);
  }

  try {
    await setDoc(doc(firestoreDb, 'catalog_products', safeId), payload);
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, docPath);
  }
}

export async function deleteProductInFirestore(productId: string): Promise<void> {
  if (!canWriteAsAdmin()) return;
  const safeId = clampId(productId, 128, '');
  if (!safeId) return;
  try {
    await deleteDoc(doc(firestoreDb, 'catalog_products', safeId));
  } catch (error) {
    logFirestoreWarning(error, OperationType.DELETE, `catalog_products/${safeId}`);
  }
}

export async function syncBannersToFirestore(banners: Banner[]): Promise<void> {
  if (!canWriteAsAdmin()) return;
  try {
    const existingSnap = await getDocs(collection(firestoreDb, 'public_banners'));
    const nextIds = new Set<string>();
    const batch = writeBatch(firestoreDb);

    banners.slice(0, 30).forEach((b, index) => {
      const safeId = clampId(b.id || `ban-${index + 1}`, 128, `ban-${index + 1}`);
      nextIds.add(safeId);
      const imageUrl = String(b.imageUrl || '').trim().slice(0, 1000);
      if (!imageUrl) return;
      const payload: Record<string, any> = {
        id: safeId,
        title: String(b.title || 'Featured').trim().slice(0, 140) || 'Featured',
        imageUrl,
        orderIndex: index,
        updatedAt: serverTimestamp()
      };
      if (b.subtitle) payload.subtitle = String(b.subtitle).trim().slice(0, 240);
      if (b.badge) payload.badge = String(b.badge).trim().slice(0, 40);
      if (b.linkUrl) payload.linkUrl = String(b.linkUrl).trim().slice(0, 300);
      batch.set(doc(firestoreDb, 'public_banners', safeId), payload);
    });

    existingSnap.forEach((docSnap) => {
      if (!nextIds.has(docSnap.id)) {
        batch.delete(docSnap.ref);
      }
    });

    await batch.commit();
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, 'public_banners');
  }
}

export async function syncVideosToFirestore(videos: VideoBanner[]): Promise<void> {
  if (!canWriteAsAdmin()) return;
  try {
    const existingSnap = await getDocs(collection(firestoreDb, 'public_videos'));
    const nextIds = new Set<string>();
    const batch = writeBatch(firestoreDb);

    videos.slice(0, 30).forEach((v, index) => {
      const safeId = clampId(v.id || `vid-${index + 1}`, 128, `vid-${index + 1}`);
      nextIds.add(safeId);
      const videoUrl = String(v.videoUrl || '').trim().slice(0, 1000);
      if (!videoUrl) return;
      const payload: Record<string, any> = {
        id: safeId,
        title: String(v.title || 'Video Guide').trim().slice(0, 140) || 'Video Guide',
        videoUrl,
        orderIndex: index,
        updatedAt: serverTimestamp()
      };
      if (v.description) payload.description = String(v.description).trim().slice(0, 500);
      if (v.thumbnail) payload.thumbnail = String(v.thumbnail).trim().slice(0, 1000);
      if (v.duration) payload.duration = String(v.duration).trim().slice(0, 20);
      batch.set(doc(firestoreDb, 'public_videos', safeId), payload);
    });

    existingSnap.forEach((docSnap) => {
      if (!nextIds.has(docSnap.id)) {
        batch.delete(docSnap.ref);
      }
    });

    await batch.commit();
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, 'public_videos');
  }
}

export async function syncPublicSettingsToFirestore(settings: SystemSettings): Promise<void> {
  if (!canWriteAsAdmin()) return;
  try {
    const payload: Record<string, any> = {
      id: 'global',
      bdtExchangeRate: Math.max(1, Math.min(10000, Number(settings.bdtExchangeRate || 120))),
      minDeposit: Math.max(0, Number(settings.minDeposit ?? 10)),
      minWithdrawalBdt: Math.max(1, Number(settings.minWithdrawalBdt ?? 100)),
      withdrawalFeePercent: Math.max(0, Math.min(50, Number(settings.withdrawalFeePercent ?? 2))),
      withdrawalsEnabled: settings.withdrawalsEnabled !== false,
      productDeliveryCharge: Math.max(0, Number(settings.productDeliveryCharge ?? 2)),
      maintenanceMode: Boolean(settings.maintenanceMode),
      forceUpdate: Boolean(settings.forceUpdate),
      updatedAt: serverTimestamp()
    };
    if (settings.announcement) payload.announcement = String(settings.announcement).trim().slice(0, 500);
    if (settings.appVersion) payload.appVersion = String(settings.appVersion).trim().slice(0, 40);
    if (settings.apkDownloadUrl) payload.apkDownloadUrl = String(settings.apkDownloadUrl).trim().slice(0, 1000);
    if (settings.apkReleaseNotes) payload.apkReleaseNotes = String(settings.apkReleaseNotes).trim().slice(0, 500);
    if (settings.usdtBep20Address) payload.usdtBep20Address = String(settings.usdtBep20Address).trim().slice(0, 200);
    if (settings.whatsappLink) payload.whatsappLink = String(settings.whatsappLink).trim().slice(0, 300);
    if (settings.telegramLink) payload.telegramLink = String(settings.telegramLink).trim().slice(0, 300);

    await setDoc(doc(firestoreDb, 'public_settings', 'global'), payload);
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, 'public_settings/global');
  }
}

export async function syncDepositToFirestore(
  deposit: DepositRequest,
  targetUid?: string
): Promise<void> {
  const fbUser = firebaseAuth.currentUser;
  if (!fbUser?.uid || !fbUser.emailVerified) return;

  const safeId = clampId(deposit.id, 128, '');
  if (!safeId) return;

  const isAdminUser = isFirebaseAdminEmail(fbUser.email);
  const docRef = doc(firestoreDb, 'deposits', safeId);

  try {
    const existingSnap = await getDoc(docRef);
    const safeCegId = clampId(deposit.userId || 'CEG-USER', 32, 'CEG-USER');
    const ownerUid = await resolveFirestoreOwnerUid(
      isAdminUser,
      fbUser.uid,
      targetUid,
      existingSnap.exists() ? existingSnap.data()?.uid : undefined,
      safeCegId
    );
    if (!ownerUid) return;

    if (!existingSnap.exists()) {
      const payload: Record<string, any> = {
        id: safeId,
        uid: ownerUid,
        cegUserId: safeCegId,
        userName: String(deposit.userName || 'User').trim().slice(0, 80) || 'User',
        amount: Math.max(0.01, Number(deposit.amount || 0)),
        txHash: String(deposit.txHash || 'TX').trim().slice(0, 200) || 'TX',
        network: String(deposit.network || 'USDT BEP-20').trim().slice(0, 64) || 'USDT BEP-20',
        status: isAdminUser ? deposit.status : 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      if (typeof deposit.amountBdt === 'number') payload.amountBdt = Math.max(0, deposit.amountBdt);
      if (typeof deposit.bdtRate === 'number' && deposit.bdtRate >= 1) payload.bdtRate = deposit.bdtRate;
      if (deposit.walletAddress) payload.walletAddress = String(deposit.walletAddress).trim().slice(0, 200);
      if (deposit.notes) payload.notes = String(deposit.notes).trim().slice(0, 300);
      await setDoc(docRef, payload);
    } else if (isAdminUser && existingSnap.data()?.status === 'pending') {
      const existingData = existingSnap.data();
      await updateDoc(docRef, {
        id: existingData.id,
        uid: existingData.uid,
        cegUserId: existingData.cegUserId || safeCegId,
        userName: String(deposit.userName || existingData.userName || 'User').trim().slice(0, 80),
        amount: Number(deposit.amount || existingData.amount),
        txHash: String(deposit.txHash || existingData.txHash).trim().slice(0, 200),
        network: String(deposit.network || existingData.network).trim().slice(0, 64),
        status: deposit.status,
        ...(deposit.notes ? { notes: String(deposit.notes).trim().slice(0, 300) } : {}),
        createdAt: existingData.createdAt,
        updatedAt: serverTimestamp()
      });
    }
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, `deposits/${safeId}`);
  }
}

export async function syncWithdrawalToFirestore(
  withdrawal: WithdrawalRequest,
  targetUid?: string
): Promise<void> {
  const fbUser = firebaseAuth.currentUser;
  if (!fbUser?.uid || !fbUser.emailVerified) return;

  const safeId = clampId(withdrawal.id, 128, '');
  if (!safeId) return;

  const isAdminUser = isFirebaseAdminEmail(fbUser.email);
  const docRef = doc(firestoreDb, 'withdrawals', safeId);

  try {
    const existingSnap = await getDoc(docRef);
    const safeCegId = clampId(withdrawal.userId || 'CEG-USER', 32, 'CEG-USER');
    const ownerUid = await resolveFirestoreOwnerUid(
      isAdminUser,
      fbUser.uid,
      targetUid,
      existingSnap.exists() ? existingSnap.data()?.uid : undefined,
      safeCegId
    );
    if (!ownerUid) return;

    if (!existingSnap.exists()) {
      const payload: Record<string, any> = {
        id: safeId,
        uid: ownerUid,
        cegUserId: safeCegId,
        userName: String(withdrawal.userName || 'User').trim().slice(0, 80) || 'User',
        amount: Math.max(0.01, Number(withdrawal.amount || 0)),
        toAddress: String(withdrawal.toAddress || '01700000000').trim().slice(0, 120) || '01700000000',
        network: String(withdrawal.network || 'bKash').trim().slice(0, 64) || 'bKash',
        status: isAdminUser ? withdrawal.status : 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      if (typeof withdrawal.amountBdt === 'number') payload.amountBdt = Math.max(0, withdrawal.amountBdt);
      if (typeof withdrawal.bdtRate === 'number' && withdrawal.bdtRate >= 1) payload.bdtRate = withdrawal.bdtRate;
      if (typeof withdrawal.feeBdt === 'number') payload.feeBdt = Math.max(0, withdrawal.feeBdt);
      if (typeof withdrawal.finalAmountBdt === 'number') payload.finalAmountBdt = Math.max(0, withdrawal.finalAmountBdt);
      if (withdrawal.methodId) payload.methodId = String(withdrawal.methodId).trim().slice(0, 32);
      if (withdrawal.txHash) payload.txHash = String(withdrawal.txHash).trim().slice(0, 200);
      if (withdrawal.notes) payload.notes = String(withdrawal.notes).trim().slice(0, 300);
      await setDoc(docRef, payload);
    } else if (isAdminUser && existingSnap.data()?.status === 'pending') {
      const existingData = existingSnap.data();
      await updateDoc(docRef, {
        id: existingData.id,
        uid: existingData.uid,
        cegUserId: existingData.cegUserId || safeCegId,
        userName: String(withdrawal.userName || existingData.userName || 'User').trim().slice(0, 80),
        amount: Number(withdrawal.amount || existingData.amount),
        toAddress: String(withdrawal.toAddress || existingData.toAddress).trim().slice(0, 120),
        network: String(withdrawal.network || existingData.network).trim().slice(0, 64),
        status: withdrawal.status,
        ...(withdrawal.txHash ? { txHash: String(withdrawal.txHash).trim().slice(0, 200) } : {}),
        ...(withdrawal.notes ? { notes: String(withdrawal.notes).trim().slice(0, 300) } : {}),
        createdAt: existingData.createdAt,
        updatedAt: serverTimestamp()
      });
    }
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, `withdrawals/${safeId}`);
  }
}

export async function syncOrderToFirestore(order: Order, targetUid?: string): Promise<void> {
  const fbUser = firebaseAuth.currentUser;
  if (!fbUser?.uid || !fbUser.emailVerified) return;

  const safeId = clampId(order.id, 128, '');
  const safeProdId = clampId(order.productId, 128, '');
  if (!safeId || !safeProdId) return;

  const isAdminUser = isFirebaseAdminEmail(fbUser.email);
  const docRef = doc(firestoreDb, 'user_orders', safeId);

  try {
    const existingSnap = await getDoc(docRef);
    const safeCegId = clampId(order.userId || 'CEG-USER', 32, 'CEG-USER');
    const ownerUid = await resolveFirestoreOwnerUid(
      isAdminUser,
      fbUser.uid,
      targetUid,
      existingSnap.exists() ? existingSnap.data()?.uid : undefined,
      safeCegId
    );
    if (!ownerUid) return;

    if (!existingSnap.exists()) {
      const productDoc = await getDoc(doc(firestoreDb, 'catalog_products', safeProdId));
      if (!productDoc.exists()) {
        return;
      }
      const payload: Record<string, any> = {
        id: safeId,
        uid: ownerUid,
        cegUserId: safeCegId,
        productId: safeProdId,
        productTitle: String(order.productTitle || 'Order Item').trim().slice(0, 140),
        status: isAdminUser ? order.status : 'processing',
        quantity: Math.max(1, Math.min(100, Math.floor(Number(order.quantity || 1)))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      if (typeof order.paidAmount === 'number') payload.paidAmount = Math.max(0, order.paidAmount);
      if (order.paymentMode === 'full' || order.paymentMode === 'delivery_only') {
        payload.paymentMode = order.paymentMode;
      }
      if (typeof order.deliveryCharge === 'number') payload.deliveryCharge = Math.max(0, order.deliveryCharge);
      if (typeof order.dueOnDelivery === 'number') payload.dueOnDelivery = Math.max(0, order.dueOnDelivery);
      await setDoc(docRef, payload);
    } else if (isAdminUser && (existingSnap.data()?.status === 'processing' || order.status === 'cancelled')) {
      await updateDoc(docRef, {
        status: order.status,
        updatedAt: serverTimestamp()
      });
    }
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, `user_orders/${safeId}`);
  }
}

const VALID_TX_TYPES = new Set<TransactionType>([
  'deposit',
  'withdrawal',
  'purchase',
  'referral_commission',
  'reward_claim',
  'daily_checkin',
  'seller_payout',
  'refund'
]);

const VALID_TX_STATUSES = new Set<Transaction['status']>([
  'completed',
  'pending',
  'failed',
  'rejected'
]);

export async function syncTransactionToFirestore(
  tx: Transaction,
  targetUid?: string
): Promise<void> {
  const fbUser = firebaseAuth.currentUser;
  if (!fbUser?.uid || !fbUser.emailVerified || !tx?.id) return;

  const safeId = clampId(tx.id, 128, '');
  const safeCegId = clampId(tx.userId || 'CEG-USER', 32, 'CEG-USER');
  if (!safeId || !safeCegId) return;

  const isAdminUser = isFirebaseAdminEmail(fbUser.email);
  const docRef = doc(firestoreDb, 'transactions', safeId);

  try {
    const existingSnap = await getDoc(docRef);
    const ownerUid = await resolveFirestoreOwnerUid(
      isAdminUser,
      fbUser.uid,
      targetUid,
      existingSnap.exists() ? existingSnap.data()?.uid : undefined,
      safeCegId
    );
    if (!ownerUid) return;

    const safeType: TransactionType = VALID_TX_TYPES.has(tx.type) ? tx.type : 'reward_claim';
    const safeStatus: Transaction['status'] = VALID_TX_STATUSES.has(tx.status) ? tx.status : 'completed';
    const safeAmount = Math.max(-1000000, Math.min(1000000, Number(tx.amount || 0)));
    const safeBalanceAfter = Math.max(0, Math.min(10000000, Number(tx.balanceAfter || 0)));
    const safeDesc = String(tx.description || safeType).trim().slice(0, 300) || safeType;
    const safeRefId = tx.referenceId ? String(tx.referenceId).trim().slice(0, 128) : undefined;

    if (!existingSnap.exists()) {
      if (!isAdminUser) {
        const ownerAllowedCreate =
          ownerUid === fbUser.uid &&
          (((safeType === 'deposit' || safeType === 'withdrawal') && safeStatus === 'pending') ||
            (safeType === 'purchase' && safeStatus === 'completed' && safeAmount <= 0));
        if (!ownerAllowedCreate) return;
      }
      const payload: Record<string, any> = {
        id: safeId,
        uid: ownerUid,
        cegUserId: safeCegId,
        type: safeType,
        amount: safeAmount,
        balanceAfter: safeBalanceAfter,
        description: safeDesc,
        status: safeStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      if (safeRefId) payload.referenceId = safeRefId;
      await setDoc(docRef, payload);
    } else if (isAdminUser) {
      const existingData = existingSnap.data();
      const updatePayload: Record<string, any> = {
        id: existingData.id,
        uid: existingData.uid,
        cegUserId: existingData.cegUserId || safeCegId,
        type: existingData.type || safeType,
        amount: safeAmount,
        balanceAfter: safeBalanceAfter,
        description: safeDesc,
        status: safeStatus,
        createdAt: existingData.createdAt,
        updatedAt: serverTimestamp()
      };
      if (safeRefId || existingData.referenceId) {
        updatePayload.referenceId = safeRefId || existingData.referenceId;
      }
      await updateDoc(docRef, updatePayload);
    }
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, `transactions/${safeId}`);
  }
}

export function subscribeFirestorePublicSync(handlers: {
  onProducts?: (products: Product[]) => void;
  onBanners?: (banners: Banner[]) => void;
  onVideos?: (videos: VideoBanner[]) => void;
  onSettings?: (patch: Partial<SystemSettings>) => void;
}): () => void {
  const unsubscribers: Array<() => void> = [];

  if (handlers.onProducts) {
    const qProducts = query(collection(firestoreDb, 'catalog_products'), limit(50));
    unsubscribers.push(
      onSnapshot(
        qProducts,
        (snap) => {
          if (snap.empty) return;
          const items: Product[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: data.id || d.id,
              title: data.title || '',
              description: data.description || '',
              category: data.category || 'General',
              image: data.image || '/src/assets/images/ecommerce_smartwatch_pro_1796305014620.jpg',
              ...(Array.isArray(data.images) && data.images.length > 0
                ? { images: data.images.filter((x: unknown) => typeof x === 'string' && x.trim().length > 0).slice(0, 8) }
                : {}),
              ...(typeof data.video === 'string' && data.video.trim() ? { video: data.video.trim() } : {}),
              price: Number(data.price || 0),
              ...(typeof data.originalPrice === 'number' ? { originalPrice: data.originalPrice } : {}),
              ...(typeof data.deliveryCharge === 'number' ? { deliveryCharge: data.deliveryCharge } : {}),
              stock: typeof data.stock === 'number' ? data.stock : 50,
              isAvailable: data.isAvailable !== false,
              createdAt: toIsoString(data.createdAt || data.updatedAt),
              updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined
            };
          });
          handlers.onProducts?.(items);
        },
        (err) => logFirestoreWarning(err, OperationType.LIST, 'catalog_products')
      )
    );
  }

  if (handlers.onBanners) {
    const qBanners = query(collection(firestoreDb, 'public_banners'), orderBy('orderIndex', 'asc'), limit(30));
    unsubscribers.push(
      onSnapshot(
        qBanners,
        (snap) => {
          if (snap.empty) return;
          const items: Banner[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: data.id || d.id,
              title: data.title || '',
              subtitle: data.subtitle || '',
              imageUrl: data.imageUrl || '',
              badge: data.badge || undefined,
              linkUrl: data.linkUrl || undefined
            };
          });
          handlers.onBanners?.(items);
        },
        (err) => logFirestoreWarning(err, OperationType.LIST, 'public_banners')
      )
    );
  }

  if (handlers.onVideos) {
    const qVideos = query(collection(firestoreDb, 'public_videos'), orderBy('orderIndex', 'asc'), limit(30));
    unsubscribers.push(
      onSnapshot(
        qVideos,
        (snap) => {
          if (snap.empty) return;
          const items: VideoBanner[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: data.id || d.id,
              title: data.title || '',
              description: data.description || '',
              videoUrl: data.videoUrl || '',
              thumbnail: data.thumbnail || '',
              duration: data.duration || undefined
            };
          });
          handlers.onVideos?.(items);
        },
        (err) => logFirestoreWarning(err, OperationType.LIST, 'public_videos')
      )
    );
  }

  if (handlers.onSettings) {
    unsubscribers.push(
      onSnapshot(
        doc(firestoreDb, 'public_settings', 'global'),
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.data();
          const patch: Partial<SystemSettings> = {
            ...(typeof data.bdtExchangeRate === 'number' ? { bdtExchangeRate: data.bdtExchangeRate } : {}),
            ...(typeof data.minDeposit === 'number' ? { minDeposit: data.minDeposit } : {}),
            ...(typeof data.minWithdrawalBdt === 'number' ? { minWithdrawalBdt: data.minWithdrawalBdt } : {}),
            ...(typeof data.withdrawalFeePercent === 'number' ? { withdrawalFeePercent: data.withdrawalFeePercent } : {}),
            ...(typeof data.withdrawalsEnabled === 'boolean' ? { withdrawalsEnabled: data.withdrawalsEnabled } : {}),
            ...(typeof data.productDeliveryCharge === 'number'
              ? { productDeliveryCharge: data.productDeliveryCharge }
              : {}),
            ...(typeof data.announcement === 'string' ? { announcement: data.announcement } : {}),
            ...(typeof data.maintenanceMode === 'boolean' ? { maintenanceMode: data.maintenanceMode } : {}),
            ...(typeof data.appVersion === 'string' ? { appVersion: data.appVersion } : {}),
            ...(typeof data.apkDownloadUrl === 'string' ? { apkDownloadUrl: data.apkDownloadUrl } : {}),
            ...(typeof data.apkReleaseNotes === 'string' ? { apkReleaseNotes: data.apkReleaseNotes } : {}),
            ...(typeof data.forceUpdate === 'boolean' ? { forceUpdate: data.forceUpdate } : {}),
            ...(typeof data.usdtBep20Address === 'string' ? { usdtBep20Address: data.usdtBep20Address } : {}),
            ...(typeof data.whatsappLink === 'string' ? { whatsappLink: data.whatsappLink } : {}),
            ...(typeof data.telegramLink === 'string' ? { telegramLink: data.telegramLink } : {})
          };
          handlers.onSettings?.(patch);
        },
        (err) => logFirestoreWarning(err, OperationType.GET, 'public_settings/global')
      )
    );
  }

  return () => {
    unsubscribers.forEach((unsub) => unsub());
  };
}

export function subscribeFirestoreAdminQueue(
  fbUser: FirebaseUser,
  handlers: {
    onDeposits?: (deposits: DepositRequest[]) => void;
    onWithdrawals?: (withdrawals: WithdrawalRequest[]) => void;
    onWallets?: (wallets: FirestoreUserWallet[]) => void;
    onOrders?: (orders: Order[]) => void;
    onTransactions?: (transactions: Transaction[]) => void;
  }
): () => void {
  if (!fbUser?.uid || !fbUser.emailVerified || !isFirebaseAdminEmail(fbUser.email)) {
    return () => {};
  }

  const unsubscribers: Array<() => void> = [];

  if (handlers.onDeposits) {
    const qDeps = query(collection(firestoreDb, 'deposits'), orderBy('createdAt', 'desc'), limit(500));
    unsubscribers.push(
      onSnapshot(
        qDeps,
        (snap) => {
          const items: DepositRequest[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                id: data.id || d.id,
                userId: data.cegUserId || data.uid || '',
                firebaseUid: data.uid || undefined,
                userName: data.userName || 'User',
                userEmail: '',
                amount: Number(data.amount || 0),
                amountBdt: typeof data.amountBdt === 'number' ? data.amountBdt : undefined,
                bdtRate: typeof data.bdtRate === 'number' ? data.bdtRate : undefined,
                txHash: data.txHash || '',
                network: data.network || 'USDT BEP-20',
                walletAddress: data.walletAddress || '',
                status: data.status || 'pending',
                notes: data.notes || undefined,
                createdAt: toIsoString(data.createdAt),
                processedAt: data.status !== 'pending' ? toIsoString(data.updatedAt) : undefined
              };
            })
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          handlers.onDeposits?.(items);
        },
        (err) => logFirestoreWarning(err, OperationType.LIST, 'deposits')
      )
    );
  }

  if (handlers.onWithdrawals) {
    const qWths = query(collection(firestoreDb, 'withdrawals'), orderBy('createdAt', 'desc'), limit(500));
    unsubscribers.push(
      onSnapshot(
        qWths,
        (snap) => {
          const items: WithdrawalRequest[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                id: data.id || d.id,
                userId: data.cegUserId || data.uid || '',
                firebaseUid: data.uid || undefined,
                userName: data.userName || 'User',
                userEmail: data.userEmail || '',
                amount: Number(data.amount || 0),
                fee: typeof data.fee === 'number' ? data.fee : 0,
                finalAmount: typeof data.finalAmount === 'number' ? data.finalAmount : Number(data.amount || 0),
                amountBdt: typeof data.amountBdt === 'number' ? data.amountBdt : undefined,
                bdtRate: typeof data.bdtRate === 'number' ? data.bdtRate : undefined,
                feeBdt: typeof data.feeBdt === 'number' ? data.feeBdt : undefined,
                finalAmountBdt: typeof data.finalAmountBdt === 'number' ? data.finalAmountBdt : undefined,
                currency: (data.amountBdt ? 'BDT' : 'USDT') as 'BDT' | 'USDT',
                methodId: data.methodId || undefined,
                toAddress: data.toAddress || '',
                network: data.network || 'bKash',
                txHash: data.txHash || undefined,
                status: data.status || 'pending',
                notes: data.notes || undefined,
                createdAt: toIsoString(data.createdAt),
                processedAt: data.status !== 'pending' ? toIsoString(data.updatedAt) : undefined
              };
            })
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          handlers.onWithdrawals?.(items);
        },
        (err) => logFirestoreWarning(err, OperationType.LIST, 'withdrawals')
      )
    );
  }

  if (handlers.onWallets) {
    const qWallets = query(collection(firestoreDb, 'user_wallets'), limit(500));
    unsubscribers.push(
      onSnapshot(
        qWallets,
        (snap) => {
          const items: FirestoreUserWallet[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              uid: data.uid || d.id,
              cegUserId: data.cegUserId || '',
              balance: Number(data.balance || 0),
              totalDeposited: Number(data.totalDeposited || 0),
              totalWithdrawn: Number(data.totalWithdrawn || 0),
              totalEarned: Number(data.totalEarned || 0),
              stateSeq: Number(data.stateSeq || 0),
              walletToken: typeof data.walletToken === 'string' ? data.walletToken : undefined,
              updatedAt: toIsoString(data.updatedAt)
            };
          });
          handlers.onWallets?.(items);
        },
        (err) => logFirestoreWarning(err, OperationType.LIST, 'user_wallets')
      )
    );
  }

  if (handlers.onOrders) {
    const qOrders = query(collection(firestoreDb, 'user_orders'), orderBy('createdAt', 'desc'), limit(500));
    unsubscribers.push(
      onSnapshot(
        qOrders,
        (snap) => {
          const items: Order[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                id: data.id || d.id,
                userId: data.cegUserId || data.uid || '',
                firebaseUid: data.uid || undefined,
                userEmail: '',
                productId: data.productId || '',
                productTitle: data.productTitle || 'Order Item',
                productPrice: Number(data.paidAmount || 0),
                quantity: Number(data.quantity || 1),
                status: data.status || 'processing',
                paymentMode: data.paymentMode || undefined,
                deliveryCharge: typeof data.deliveryCharge === 'number' ? data.deliveryCharge : undefined,
                paidAmount: typeof data.paidAmount === 'number' ? data.paidAmount : undefined,
                dueOnDelivery: typeof data.dueOnDelivery === 'number' ? data.dueOnDelivery : undefined,
                createdAt: toIsoString(data.createdAt),
                settledAt: data.status !== 'processing' ? toIsoString(data.updatedAt) : undefined
              };
            })
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          handlers.onOrders?.(items);
        },
        (err) => logFirestoreWarning(err, OperationType.LIST, 'user_orders')
      )
    );
  }

  if (handlers.onTransactions) {
    const qTxs = query(collection(firestoreDb, 'transactions'), orderBy('createdAt', 'desc'), limit(500));
    unsubscribers.push(
      onSnapshot(
        qTxs,
        (snap) => {
          const items: Transaction[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                id: data.id || d.id,
                userId: data.cegUserId || data.uid || '',
                type: (VALID_TX_TYPES.has(data.type) ? data.type : 'reward_claim') as TransactionType,
                amount: Number(data.amount || 0),
                balanceAfter: Number(data.balanceAfter || 0),
                description: data.description || '',
                status: (VALID_TX_STATUSES.has(data.status) ? data.status : 'completed') as Transaction['status'],
                referenceId: data.referenceId || undefined,
                createdAt: toIsoString(data.createdAt)
              };
            })
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          handlers.onTransactions?.(items);
        },
        (err) => logFirestoreWarning(err, OperationType.LIST, 'transactions')
      )
    );
  }

  return () => {
    unsubscribers.forEach((unsub) => unsub());
  };
}

export function subscribeFirestoreUserActivity(
  fbUser: FirebaseUser,
  cegUserId: string,
  handlers: {
    onDeposits?: (deposits: DepositRequest[]) => void;
    onWithdrawals?: (withdrawals: WithdrawalRequest[]) => void;
    onWallet?: (wallet: FirestoreUserWallet) => void;
    onOrders?: (orders: Order[]) => void;
    onTransactions?: (transactions: Transaction[]) => void;
  }
): () => void {
  if (!fbUser?.uid || !fbUser.emailVerified) {
    return () => {};
  }

  const unsubscribers: Array<() => void> = [];

  if (handlers.onDeposits) {
    const qDeps = query(collection(firestoreDb, 'deposits'), where('uid', '==', fbUser.uid), limit(500));
    unsubscribers.push(
      onSnapshot(
        qDeps,
        (snap) => {
          const items: DepositRequest[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                id: data.id || d.id,
                userId: cegUserId || data.cegUserId || '',
                firebaseUid: data.uid || fbUser.uid,
                userName: data.userName || 'User',
                userEmail: '',
                amount: Number(data.amount || 0),
                amountBdt: typeof data.amountBdt === 'number' ? data.amountBdt : undefined,
                bdtRate: typeof data.bdtRate === 'number' ? data.bdtRate : undefined,
                txHash: data.txHash || '',
                network: data.network || 'USDT BEP-20',
                walletAddress: data.walletAddress || '',
                status: data.status || 'pending',
                notes: data.notes || undefined,
                createdAt: toIsoString(data.createdAt),
                processedAt: data.status !== 'pending' ? toIsoString(data.updatedAt) : undefined
              };
            })
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          handlers.onDeposits?.(items);
        },
        (err) => logFirestoreWarning(err, OperationType.LIST, `deposits?uid=${fbUser.uid}`)
      )
    );
  }

  if (handlers.onWithdrawals) {
    const qWths = query(collection(firestoreDb, 'withdrawals'), where('uid', '==', fbUser.uid), limit(500));
    unsubscribers.push(
      onSnapshot(
        qWths,
        (snap) => {
          const items: WithdrawalRequest[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                id: data.id || d.id,
                userId: cegUserId || data.cegUserId || '',
                firebaseUid: data.uid || fbUser.uid,
                userName: data.userName || 'User',
                userEmail: data.userEmail || '',
                amount: Number(data.amount || 0),
                fee: typeof data.fee === 'number' ? data.fee : 0,
                finalAmount: typeof data.finalAmount === 'number' ? data.finalAmount : Number(data.amount || 0),
                amountBdt: typeof data.amountBdt === 'number' ? data.amountBdt : undefined,
                bdtRate: typeof data.bdtRate === 'number' ? data.bdtRate : undefined,
                feeBdt: typeof data.feeBdt === 'number' ? data.feeBdt : undefined,
                finalAmountBdt: typeof data.finalAmountBdt === 'number' ? data.finalAmountBdt : undefined,
                currency: (data.amountBdt ? 'BDT' : 'USDT') as 'BDT' | 'USDT',
                methodId: data.methodId || undefined,
                toAddress: data.toAddress || '',
                network: data.network || 'bKash',
                txHash: data.txHash || undefined,
                status: data.status || 'pending',
                notes: data.notes || undefined,
                createdAt: toIsoString(data.createdAt),
                processedAt: data.status !== 'pending' ? toIsoString(data.updatedAt) : undefined
              };
            })
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          handlers.onWithdrawals?.(items);
        },
        (err) => logFirestoreWarning(err, OperationType.LIST, `withdrawals?uid=${fbUser.uid}`)
      )
    );
  }

  if (handlers.onWallet) {
    unsubscribers.push(
      onSnapshot(
        doc(firestoreDb, 'user_wallets', fbUser.uid),
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.data();
          handlers.onWallet?.({
            uid: data.uid || fbUser.uid,
            cegUserId: cegUserId || data.cegUserId || '',
            balance: Number(data.balance || 0),
            totalDeposited: Number(data.totalDeposited || 0),
            totalWithdrawn: Number(data.totalWithdrawn || 0),
            totalEarned: Number(data.totalEarned || 0),
            stateSeq: Number(data.stateSeq || 0),
            walletToken: typeof data.walletToken === 'string' ? data.walletToken : undefined,
            updatedAt: toIsoString(data.updatedAt)
          });
        },
        (err) => logFirestoreWarning(err, OperationType.GET, `user_wallets/${fbUser.uid}`)
      )
    );
  }

  if (handlers.onOrders) {
    const qOrders = query(collection(firestoreDb, 'user_orders'), where('uid', '==', fbUser.uid), limit(500));
    unsubscribers.push(
      onSnapshot(
        qOrders,
        (snap) => {
          const items: Order[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                id: data.id || d.id,
                userId: cegUserId || data.cegUserId || '',
                firebaseUid: data.uid || fbUser.uid,
                userEmail: '',
                productId: data.productId || '',
                productTitle: data.productTitle || 'Order Item',
                productPrice: Number(data.paidAmount || 0),
                quantity: Number(data.quantity || 1),
                status: data.status || 'processing',
                paymentMode: data.paymentMode || undefined,
                deliveryCharge: typeof data.deliveryCharge === 'number' ? data.deliveryCharge : undefined,
                paidAmount: typeof data.paidAmount === 'number' ? data.paidAmount : undefined,
                dueOnDelivery: typeof data.dueOnDelivery === 'number' ? data.dueOnDelivery : undefined,
                createdAt: toIsoString(data.createdAt),
                settledAt: data.status !== 'processing' ? toIsoString(data.updatedAt) : undefined
              };
            })
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          handlers.onOrders?.(items);
        },
        (err) => logFirestoreWarning(err, OperationType.LIST, `user_orders?uid=${fbUser.uid}`)
      )
    );
  }

  if (handlers.onTransactions) {
    const qTxs = query(collection(firestoreDb, 'transactions'), where('uid', '==', fbUser.uid), limit(500));
    unsubscribers.push(
      onSnapshot(
        qTxs,
        (snap) => {
          const items: Transaction[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                id: data.id || d.id,
                userId: cegUserId || data.cegUserId || '',
                type: (VALID_TX_TYPES.has(data.type) ? data.type : 'reward_claim') as TransactionType,
                amount: Number(data.amount || 0),
                balanceAfter: Number(data.balanceAfter || 0),
                description: data.description || '',
                status: (VALID_TX_STATUSES.has(data.status) ? data.status : 'completed') as Transaction['status'],
                referenceId: data.referenceId || undefined,
                createdAt: toIsoString(data.createdAt)
              };
            })
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          handlers.onTransactions?.(items);
        },
        (err) => logFirestoreWarning(err, OperationType.LIST, `transactions?uid=${fbUser.uid}`)
      )
    );
  }

  return () => {
    unsubscribers.forEach((unsub) => unsub());
  };
}
