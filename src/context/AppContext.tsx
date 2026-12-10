import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  User,
  Product,
  Order,
  DepositRequest,
  WithdrawalRequest,
  Transaction,
  RewardTask,
  ClaimHistoryItem,
  Banner,
  VideoBanner,
  SystemSettings,
  AdminStats,
  PublicActivityItem,
  NotificationLog,
  PaymentMethodBadge,
  DepositNetworkConfig,
  WithdrawalMethodConfig,
  VerifiedAgent,
  ReferralTrackingStats,
  OrderPaymentMode,
  OrderShippingInfo,
  ProductComment
} from '../types';
import {
  apiFetch,
  isCapacitorNative,
  getRemoteApiBaseUrl,
  probeOnlineApiBaseUrl,
  isUsingLocalNativeBackend
} from '../utils/apiTransport';
import {
  extractReferralCodeFromLocation,
  normalizeReferralCodeInput,
  setCachedPublicAppUrl
} from '../utils/publicUrl';
import {
  AppLanguage,
  AppStrings,
  TRANSLATIONS,
  loadStoredLanguage,
  persistLanguage
} from '../utils/i18n';
import { compressProductImageFile, blobToDataUrl } from '../utils/mediaUpload';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User as FirebaseAuthUser
} from 'firebase/auth';
import {
  firebaseAuth,
  googleAuthProvider,
  syncFirebaseUserToFirestore,
  syncProductToFirestore,
  deleteProductInFirestore,
  syncBannersToFirestore,
  syncVideosToFirestore,
  syncPublicSettingsToFirestore,
  syncDepositToFirestore,
  syncWithdrawalToFirestore,
  syncOrderToFirestore,
  syncTransactionToFirestore,
  syncUserWalletToFirestore,
  subscribeFirestorePublicSync,
  subscribeFirestoreAdminQueue,
  subscribeFirestoreUserActivity,
  isFirebaseAdminEmail,
  type FirestoreUserWallet
} from '../lib/firebase';

async function parseJsonSafe(res: Response): Promise<any> {
  const text = await res.text();
  if (!text) {
    return res.ok ? {} : { error: `Server error (${res.status}). Please try again.` };
  }
  try {
    return JSON.parse(text);
  } catch {
    return { error: res.ok ? 'Unexpected server response' : `Request failed (${res.status})` };
  }
}

const ADMIN_SESSION_KEY = 'ceg_admin_session';

interface PersistedAdminSession {
  token: string;
  userId: string;
  isOpen?: boolean;
}

function persistAdminSession(session: PersistedAdminSession | null) {
  if (typeof window === 'undefined') return;
  try {
    if (session && session.token && session.userId) {
      localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(ADMIN_SESSION_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function loadPersistedAdminSession(): PersistedAdminSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(ADMIN_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.token === 'string' && typeof parsed.userId === 'string') {
      return {
        token: parsed.token.trim(),
        userId: parsed.userId.trim(),
        isOpen: Boolean(parsed.isOpen)
      };
    }
  } catch {
    // ignore parse errors
  }
  return null;
}

const USER_ID_KEY = 'ceg_current_user_id';
const USER_SNAPSHOT_KEY = 'ceg_current_user_snapshot';
const USER_TOKEN_KEY = 'ceg_current_user_token';
const LOGGED_OUT_KEY = 'ceg_logged_out';

function loadPersistedUserSnapshot(): User | null {
  if (typeof window === 'undefined') return null;
  try {
    if (localStorage.getItem(LOGGED_OUT_KEY) === '1') return null;
    const raw = localStorage.getItem(USER_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.id === 'string' && parsed.id.trim()) {
      return parsed as User;
    }
  } catch {
    // ignore storage parse errors
  }
  return null;
}

function persistUserSession(userOrId: User | string | null, sessionToken?: string | null) {
  if (typeof window === 'undefined') return;
  try {
    if (userOrId) {
      const userId = typeof userOrId === 'string' ? userOrId.trim() : String(userOrId.id || '').trim();
      if (!userId) return;
      localStorage.setItem(USER_ID_KEY, userId);
      localStorage.removeItem(LOGGED_OUT_KEY);
      if (typeof userOrId !== 'string') {
        localStorage.setItem(USER_SNAPSHOT_KEY, JSON.stringify(userOrId));
      }
      if (typeof sessionToken === 'string' && sessionToken.trim()) {
        localStorage.setItem(USER_TOKEN_KEY, sessionToken.trim());
      }
    } else {
      localStorage.removeItem(USER_ID_KEY);
      localStorage.removeItem(USER_SNAPSHOT_KEY);
      localStorage.removeItem(USER_TOKEN_KEY);
      localStorage.setItem(LOGGED_OUT_KEY, '1');
    }
  } catch {
    // ignore storage errors
  }
}

function getUserStateSeq(user: User | null | undefined): number {
  if (!user) return 0;
  const raw = Number(user.stateSeq);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
}

function getUserStateAt(user: User | null | undefined): number {
  if (!user) return 0;
  const raw = Number(user.stateAt);
  if (Number.isFinite(raw) && raw > 0) return raw;
  const fallback = new Date(user.lastLoginAt || user.createdAt || 0).getTime();
  return Number.isFinite(fallback) && fallback > 0 ? fallback : 0;
}

function pickNewerUser(
  prev: User | null | undefined,
  incoming: User | null | undefined,
  splitMode: boolean
): User | null {
  if (!incoming) return prev || null;
  if (!prev) return incoming;
  if (prev.id !== incoming.id) return incoming;

  const prevSeq = getUserStateSeq(prev);
  const inSeq = getUserStateSeq(incoming);

  // Offline nativeBackend doesn't set stateSeq (both 0)
  if (prevSeq === 0 && inSeq === 0) {
    return incoming;
  }

  // Protect legacy persisted snapshots (prevSeq === 0 with positive ledger) from cold container zeroes
  if (
    prevSeq === 0 &&
    inSeq === 1 &&
    ((prev.balance || 0) > 0 || (prev.totalDeposited || 0) > 0 || (prev.totalEarned || 0) > 0) &&
    (incoming.balance || 0) === 0 &&
    (incoming.totalDeposited || 0) === 0 &&
    (incoming.totalEarned || 0) === 0
  ) {
    return { ...incoming, ...prev, stateSeq: 1, stateAt: Math.max(getUserStateAt(prev), getUserStateAt(incoming)) };
  }

  if (inSeq > prevSeq) {
    return incoming;
  }

  if (inSeq < prevSeq) {
    return {
      ...prev,
      referralCount: Math.max(prev.referralCount || 0, incoming.referralCount || 0)
    };
  }

  if (inSeq === prevSeq) {
    const prevAt = getUserStateAt(prev);
    const inAt = getUserStateAt(incoming);
    if (inAt < prevAt) {
      return {
        ...prev,
        referralCount: Math.max(prev.referralCount || 0, incoming.referralCount || 0)
      };
    }
    if (inAt === prevAt) {
      const prevFootprint =
        Number(prev.totalDeposited || 0) +
        Number(prev.totalWithdrawn || 0) +
        Number(prev.totalEarned || 0) +
        Number(prev.balance || 0);
      const inFootprint =
        Number(incoming.totalDeposited || 0) +
        Number(incoming.totalWithdrawn || 0) +
        Number(incoming.totalEarned || 0) +
        Number(incoming.balance || 0);
      if (inFootprint < prevFootprint || (splitMode && prevFootprint > 0 && inFootprint === 0)) {
        return {
          ...prev,
          referralCount: Math.max(prev.referralCount || 0, incoming.referralCount || 0)
        };
      }
    }
  }

  return incoming;
}

function mergeDepositsList(
  prev: DepositRequest[],
  incoming: DepositRequest[],
  settledMap: Map<string, { item: DepositRequest; expiresAt: number }>,
  unionPrev: boolean
): DepositRequest[] {
  const now = Date.now();
  const rank = (s?: string) => (s === 'approved' || s === 'rejected' ? 3 : 1);
  const map = new Map<string, DepositRequest>();

  if (unionPrev) {
    for (const item of prev) {
      if (item?.id) map.set(item.id, item);
    }
  }

  for (const dep of incoming) {
    if (!dep?.id) continue;
    const settled = settledMap.get(dep.id);
    let candidate = dep;
    if (settled) {
      if (dep.status !== 'pending' || settled.expiresAt <= now) {
        settledMap.delete(dep.id);
      } else {
        candidate = { ...dep, ...settled.item };
      }
    }
    const existing = map.get(candidate.id);
    if (!existing) {
      map.set(candidate.id, candidate);
    } else {
      const candRank = rank(candidate.status);
      const exRank = rank(existing.status);
      if (candRank > exRank) {
        map.set(candidate.id, {
          ...existing,
          ...candidate,
          firebaseUid: candidate.firebaseUid || existing.firebaseUid,
          proofToken: candidate.proofToken || existing.proofToken
        });
      } else if (candRank < exRank) {
        map.set(candidate.id, {
          ...candidate,
          ...existing,
          firebaseUid: existing.firebaseUid || candidate.firebaseUid,
          proofToken: existing.proofToken || candidate.proofToken
        });
      } else {
        map.set(candidate.id, {
          ...existing,
          ...candidate,
          firebaseUid: candidate.firebaseUid || existing.firebaseUid,
          proofToken: candidate.proofToken || existing.proofToken
        });
      }
    }
  }

  // Re-apply active settled overrides if missing from incoming
  for (const [id, entry] of settledMap.entries()) {
    if (entry.expiresAt <= now) {
      settledMap.delete(id);
      continue;
    }
    const cur = map.get(id);
    if (!cur || cur.status === 'pending') {
      map.set(id, cur ? { ...cur, ...entry.item } : entry.item);
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

function mergeWithdrawalsList(
  prev: WithdrawalRequest[],
  incoming: WithdrawalRequest[],
  settledMap: Map<string, { item: WithdrawalRequest; expiresAt: number }>,
  unionPrev: boolean
): WithdrawalRequest[] {
  const now = Date.now();
  const rank = (s?: string) => (s === 'approved' || s === 'rejected' ? 3 : 1);
  const map = new Map<string, WithdrawalRequest>();

  if (unionPrev) {
    for (const item of prev) {
      if (item?.id) map.set(item.id, item);
    }
  }

  for (const wth of incoming) {
    if (!wth?.id) continue;
    const settled = settledMap.get(wth.id);
    let candidate = wth;
    if (settled) {
      if (wth.status !== 'pending' || settled.expiresAt <= now) {
        settledMap.delete(wth.id);
      } else {
        candidate = { ...wth, ...settled.item };
      }
    }
    const existing = map.get(candidate.id);
    if (!existing) {
      map.set(candidate.id, candidate);
    } else {
      const candRank = rank(candidate.status);
      const exRank = rank(existing.status);
      if (candRank > exRank) {
        map.set(candidate.id, {
          ...existing,
          ...candidate,
          firebaseUid: candidate.firebaseUid || existing.firebaseUid,
          proofToken: candidate.proofToken || existing.proofToken
        });
      } else if (candRank < exRank) {
        map.set(candidate.id, {
          ...candidate,
          ...existing,
          firebaseUid: existing.firebaseUid || candidate.firebaseUid,
          proofToken: existing.proofToken || candidate.proofToken
        });
      } else {
        map.set(candidate.id, {
          ...existing,
          ...candidate,
          firebaseUid: candidate.firebaseUid || existing.firebaseUid,
          proofToken: candidate.proofToken || existing.proofToken
        });
      }
    }
  }

  for (const [id, entry] of settledMap.entries()) {
    if (entry.expiresAt <= now) {
      settledMap.delete(id);
      continue;
    }
    const cur = map.get(id);
    if (!cur || cur.status === 'pending') {
      map.set(id, cur ? { ...cur, ...entry.item } : entry.item);
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

function mergeOrdersList(
  prev: Order[],
  incoming: Order[],
  settledMap: Map<string, { item: Order; expiresAt: number }>,
  unionPrev: boolean
): Order[] {
  const now = Date.now();
  const rank = (s?: string) => (s === 'completed' || s === 'cancelled' ? 3 : 1);
  const map = new Map<string, Order>();

  if (unionPrev) {
    for (const item of prev) {
      if (item?.id) map.set(item.id, item);
    }
  }

  for (const ord of incoming) {
    if (!ord?.id) continue;
    const settled = settledMap.get(ord.id);
    let candidate = ord;
    if (settled) {
      if (ord.status !== 'processing' || settled.expiresAt <= now) {
        settledMap.delete(ord.id);
      } else {
        candidate = { ...ord, ...settled.item };
      }
    }
    const existing = map.get(candidate.id);
    if (!existing) {
      map.set(candidate.id, candidate);
    } else {
      const candRank = rank(candidate.status);
      const exRank = rank(existing.status);
      const base = candRank >= exRank ? { ...existing, ...candidate } : { ...candidate, ...existing };
      map.set(candidate.id, {
        ...base,
        daysClaimed: Math.max(existing.daysClaimed || 0, candidate.daysClaimed || 0),
        totalEarnedFromOrder: Math.max(
          existing.totalEarnedFromOrder || 0,
          candidate.totalEarnedFromOrder || 0
        ),
        proofToken: candidate.proofToken || existing.proofToken
      });
    }
  }

  for (const [id, entry] of settledMap.entries()) {
    if (entry.expiresAt <= now) {
      settledMap.delete(id);
      continue;
    }
    const cur = map.get(id);
    if (!cur || cur.status === 'processing') {
      map.set(id, cur ? { ...cur, ...entry.item } : entry.item);
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

function mergeTransactionsList(
  prev: Transaction[],
  incoming: Transaction[],
  unionPrev: boolean
): Transaction[] {
  const rank = (s?: string) => (s === 'completed' || s === 'rejected' ? 3 : 1);
  const map = new Map<string, Transaction>();
  if (unionPrev) {
    for (const t of prev) {
      if (t?.id) map.set(t.id, t);
    }
  }
  for (const tx of incoming) {
    if (!tx?.id) continue;
    const existing = map.get(tx.id);
    if (!existing) {
      map.set(tx.id, tx);
    } else {
      map.set(tx.id, rank(tx.status) >= rank(existing.status) ? { ...existing, ...tx } : { ...tx, ...existing });
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

function mergeUsersList(prev: User[], incoming: User[], unionPrev: boolean): User[] {
  const map = new Map<string, User>();
  if (unionPrev) {
    for (const u of prev) {
      if (u?.id) map.set(u.id, u);
    }
  }
  for (const u of incoming) {
    if (!u?.id) continue;
    const existing = map.get(u.id);
    map.set(u.id, existing ? (pickNewerUser(existing, u, true) || u) : u);
  }
  return Array.from(map.values());
}

function mergeClaimsList(prev: ClaimHistoryItem[], incoming: ClaimHistoryItem[]): ClaimHistoryItem[] {
  const map = new Map<string, ClaimHistoryItem>();
  for (const c of prev) {
    if (c?.id) map.set(c.id, c);
  }
  for (const c of incoming) {
    if (c?.id) map.set(c.id, c);
  }
  return Array.from(map.values()).sort(
    (a, b) => new Date(b.claimedAt).getTime() - new Date(a.claimedAt).getTime()
  );
}

function mergeNotificationsList(
  prev: NotificationLog[],
  incoming: NotificationLog[],
  readSet: Set<string>
): NotificationLog[] {
  const map = new Map<string, NotificationLog>();
  for (const n of prev) {
    if (n?.id) map.set(n.id, readSet.has(n.id) ? { ...n, isRead: true } : n);
  }
  for (const n of incoming) {
    if (!n?.id) continue;
    const existing = map.get(n.id);
    const isRead = Boolean(existing?.isRead || n.isRead || readSet.has(n.id));
    map.set(n.id, { ...(existing || {}), ...n, isRead });
  }
  return Array.from(map.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

function getProductSyncTime(p: Partial<Product> | null | undefined): number {
  if (!p) return 0;
  const ts = new Date(p.updatedAt || p.createdAt || 0).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

export interface NotificationProvidersStatus {
  pushWebhookConfigured: boolean;
  webhookSecretConfigured?: boolean;
  fcmConfigured: boolean;
  webPushReady: boolean;
}

interface Toast {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
  timestamp: number;
}

interface AppContextType {
  currentUser: User | null;
  setCurrentUser: (user: User | null) => void;
  isAuthChecking: boolean;
  isAdmin: boolean;
  setIsAdmin: (val: boolean) => void;
  adminToken: string | null;
  setAdminToken: (token: string | null) => void;
  viewMode: 'mobile' | 'admin' | 'split';
  setViewMode: (mode: 'mobile' | 'admin' | 'split') => void;
  activeMobileTab: 'home' | 'products' | 'wallet' | 'profile';
  setActiveMobileTab: (tab: 'home' | 'products' | 'wallet' | 'profile') => void;
  walletFocusTab: 'deposit' | 'withdraw' | 'agent' | null;
  setWalletFocusTab: (tab: 'deposit' | 'withdraw' | 'agent' | null) => void;
  openWalletWithdraw: () => void;
  focusedProductId: string | null;
  setFocusedProductId: (id: string | null) => void;
  openProductInCatalog: (productId: string) => void;
  isProfileAdminOpen: boolean;
  setIsProfileAdminOpen: (val: boolean) => void;
  openProfileAdminPanel: () => void;
  deviceFrame: boolean;
  setDeviceFrame: (val: boolean) => void;
  theme: 'dark' | 'light';
  setTheme: (theme: 'dark' | 'light') => void;
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  toggleLanguage: () => void;
  t: AppStrings;
  tr: (en: string, bn: string) => string;

  // Data
  settings: SystemSettings | null;
  banners: Banner[];
  videoBanners: VideoBanner[];
  products: Product[];
  productComments: ProductComment[];
  userOrders: Order[];
  sellerOrders: Order[];
  userDeposits: DepositRequest[];
  userWithdrawals: WithdrawalRequest[];
  userTransactions: Transaction[];
  userTasks: RewardTask[];
  userClaims: ClaimHistoryItem[];
  userNotifications: NotificationLog[];
  notificationProviders: NotificationProvidersStatus | null;
  publicFeed: PublicActivityItem[];
  referralData: {
    referralCode: string;
    referralCount: number;
    totalRecords?: number;
    hasMore?: boolean;
    referralEarnings: number;
    commissionPercent: number;
    firstTaskBonusPercent?: number;
    tracking?: ReferralTrackingStats;
    history: any[];
  } | null;
  pendingReferralCode: string | null;
  setPendingReferralCode: (code: string | null) => void;
  referralLandingCode: string | null;
  openReferralLanding: (code?: string) => void;
  closeReferralLanding: (openAuth?: boolean) => void;
  trackReferralEvent: (
    referralCode: string,
    eventType: 'click' | 'apk_download',
    source?: string
  ) => Promise<ReferralTrackingStats | null>;
  applyReferralCode: (code: string) => Promise<{ success: boolean; error?: string; referrerName?: string }>;
  loadMoreReferrals: () => Promise<boolean>;

  // Admin Data
  adminStats: AdminStats | null;
  allUsers: User[];
  demoUsers: User[];
  verifiedAgents: VerifiedAgent[];
  allDeposits: DepositRequest[];
  allWithdrawals: WithdrawalRequest[];
  allOrders: Order[];
  allTransactions: Transaction[];
  auditLogs: any[];
  adminNotificationLogs: NotificationLog[];

  // Actions
  refreshAllData: () => Promise<void>;
  fetchVerifiedAgents: () => Promise<void>;
  addToast: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  loginUser: (email: string, password?: string) => Promise<{ success: boolean; error?: string }>;
  googleSignIn: (userData: {
    email: string;
    name: string;
    googleId?: string;
    avatar?: string;
    referralCode?: string;
  }) => Promise<{ success: boolean; user?: User; error?: string }>;
  signInWithGooglePopup: () => Promise<{
    success: boolean;
    error?: string;
    cancelled?: boolean;
    fallbackToPicker?: boolean;
  }>;
  registerUser: (data: { name: string; email: string; password?: string; referralCode?: string }) => Promise<{ success: boolean; error?: string }>;
  logoutUser: () => void;
  adminLogin: (password: string, email?: string) => Promise<boolean>;
  adminLogout: () => void;
  changeAdminPassword: (currentPassword: string, newPassword: string) => Promise<{ success: boolean; error?: string }>;
  switchDemoUser: (userId: string) => Promise<void>;

  // Operations
  buyProduct: (
    productId: string,
    options: {
      paymentMode: OrderPaymentMode;
      shippingInfo: OrderShippingInfo;
      quantity?: number;
      selectedOptions?: Record<string, string>;
      clientRequestId?: string;
    }
  ) => Promise<{ success: boolean; error?: string }>;
  fetchProductComments: (productId?: string) => Promise<void>;
  addProductComment: (
    productId: string,
    comment: string,
    rating?: number
  ) => Promise<{ success: boolean; error?: string; comment?: ProductComment }>;
  deleteProductComment: (commentId: string) => Promise<boolean>;
  fetchSellerOrders: () => Promise<void>;
  saveSellerProduct: (
    product: Omit<Partial<Product>, 'deliveryCharge' | 'originalPrice'> & {
      deliveryCharge?: number | null;
      originalPrice?: number | null;
    }
  ) => Promise<{ success: boolean; error?: string; product?: Product }>;
  deleteSellerProduct: (id: string) => Promise<boolean>;
  resolveSellerOrder: (
    orderId: string,
    action: 'complete' | 'cancel'
  ) => Promise<{ success: boolean; error?: string }>;
  submitDeposit: (amount: number, txHash: string, network?: string) => Promise<{ success: boolean; error?: string }>;
  submitWithdrawal: (amount: number, toAddress: string, methodId?: string) => Promise<{ success: boolean; error?: string }>;
  claimReward: (taskId: string) => Promise<{ success: boolean; error?: string; reward?: number }>;
  claimProductDailyReward: (orderId: string) => Promise<{ success: boolean; error?: string; reward?: number }>;
  updateProfile: (data: {
    name?: string;
    avatar?: string;
    country?: string;
    paymentBadges?: PaymentMethodBadge[];
    whatsappNumber?: string;
    telegramLink?: string;
  }) => Promise<boolean>;
  updateNotificationSettings: (data: {
    fcmToken?: string;
    pushSubscription?: Record<string, any> | null;
    notificationPrefs?: { pushEnabled: boolean };
  }) => Promise<boolean>;
  sendTestNotification: (txType?: 'deposit' | 'withdrawal') => Promise<boolean>;
  pushPermission: NotificationPermission | 'unsupported';
  isWebPushSubscribed: boolean;
  activePushBanner: NotificationLog | null;
  enableBrowserPush: () => Promise<boolean>;
  dismissPushBanner: () => void;
  markNotificationsRead: () => void;

  // Admin Operations
  createVerifiedUser: (data: {
    name: string;
    email: string;
    password: string;
    country?: string;
    customUserId?: string;
    isVerified?: boolean;
  }) => Promise<{ success: boolean; error?: string; user?: User }>;
  updateUserStatus: (userId: string, status: 'active' | 'suspended' | 'banned', reason?: string) => Promise<void>;
  toggleUserVerified: (userId: string, isVerified: boolean) => Promise<void>;
  updateVerifiedUserId: (currentUserId: string, newUserId: string) => Promise<boolean>;
  approveDeposit: (id: string, notes?: string) => Promise<boolean>;
  rejectDeposit: (id: string, reason: string) => Promise<boolean>;
  approveWithdrawal: (id: string, txHash?: string, notes?: string) => Promise<boolean>;
  rejectWithdrawal: (id: string, reason: string) => Promise<boolean>;
  resolveAdminOrder: (orderId: string, action: 'complete' | 'cancel', reason?: string) => Promise<boolean>;
  saveProduct: (
    product: Omit<Partial<Product>, 'deliveryCharge' | 'originalPrice'> & {
      deliveryCharge?: number | null;
      originalPrice?: number | null;
    }
  ) => Promise<void>;
  uploadAdminMedia: (
    file: File,
    onProgress?: (pct: number) => void
  ) => Promise<{ success: boolean; url?: string; kind?: 'image' | 'video'; error?: string }>;
  deleteProduct: (id: string) => Promise<void>;
  updateSettings: (settings: Partial<SystemSettings>) => Promise<boolean>;
  addDepositMarket: (market: Partial<DepositNetworkConfig>) => Promise<boolean>;
  updateDepositMarket: (marketId: string, patch: Partial<DepositNetworkConfig>) => Promise<boolean>;
  deleteDepositMarket: (marketId: string) => Promise<boolean>;
  updateWithdrawalMethod: (methodId: string, patch: Partial<WithdrawalMethodConfig>) => Promise<boolean>;
  updateBanners: (banners: Banner[]) => Promise<boolean>;
  updateVideoBanners: (videos: VideoBanner[]) => Promise<boolean>;

  // Status
  realtimeConnected: boolean;
  toasts: Toast[];
  isAuthModalOpen: boolean;
  setIsAuthModalOpen: (val: boolean) => void;
  isUpdateModalOpen: boolean;
  setIsUpdateModalOpen: (val: boolean) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(() => loadPersistedUserSnapshot());
  const [adminUserId, setAdminUserId] = useState<string | null>(() => {
    const snap = loadPersistedUserSnapshot();
    const adm = loadPersistedAdminSession();
    if (!adm?.token || !adm?.userId) return null;
    if (snap && snap.id === adm.userId && !snap.isVerified) return null;
    return adm.userId;
  });
  const [isAdmin, setIsAdmin] = useState<boolean>(() => {
    const snap = loadPersistedUserSnapshot();
    const adm = loadPersistedAdminSession();
    if (!adm?.token || !adm?.userId) return false;
    if (snap && snap.id === adm.userId && !snap.isVerified) return false;
    return Boolean(snap?.isVerified || adm.userId);
  });
  const [adminToken, setAdminToken] = useState<string | null>(() => {
    const snap = loadPersistedUserSnapshot();
    const adm = loadPersistedAdminSession();
    if (!adm?.token || !adm?.userId) return null;
    if (snap && snap.id === adm.userId && !snap.isVerified) return null;
    return adm.token;
  });
  const [isProfileAdminOpen, setIsProfileAdminOpen] = useState<boolean>(() => {
    const snap = loadPersistedUserSnapshot();
    const adm = loadPersistedAdminSession();
    if (!adm?.token || !adm?.userId || !adm?.isOpen) return false;
    if (snap && snap.id === adm.userId && !snap.isVerified) return false;
    return true;
  });
  const [viewMode, setViewMode] = useState<'mobile' | 'admin' | 'split'>('mobile');
  const [activeMobileTab, setActiveMobileTab] = useState<'home' | 'products' | 'wallet' | 'profile'>(() => {
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
      return 'profile';
    }
    const snap = loadPersistedUserSnapshot();
    const adm = loadPersistedAdminSession();
    if (adm?.token && adm?.userId && adm?.isOpen && (!snap || snap.id !== adm.userId || snap.isVerified)) {
      return 'profile';
    }
    return 'home';
  });
  const [deviceFrame, setDeviceFrame] = useState<boolean>(true);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [language, setLanguageState] = useState<AppLanguage>(() => {
    const initial = loadStoredLanguage();
    persistLanguage(initial);
    return initial;
  });
  const [realtimeConnected, setRealtimeConnected] = useState<boolean>(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(() => !loadPersistedUserSnapshot());
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState<boolean>(false);
  const [focusedProductId, setFocusedProductId] = useState<string | null>(null);
  const [walletFocusTab, setWalletFocusTab] = useState<'deposit' | 'withdraw' | 'agent' | null>(null);
  const [referralLandingCode, setReferralLandingCode] = useState<string | null>(null);
  const [pendingReferralCode, setPendingReferralCode] = useState<string | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseAuthUser | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(firebaseAuth, (fbUser) => {
      setFirebaseUser(fbUser);
    });
    return () => unsubscribe();
  }, []);

  const openProductInCatalog = useCallback((productId: string) => {
    setFocusedProductId(productId);
    setActiveMobileTab('products');
  }, []);

  const openWalletWithdraw = useCallback(() => {
    setWalletFocusTab('withdraw');
    setActiveMobileTab('wallet');
  }, []);

  // App Data states
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [videoBanners, setVideoBanners] = useState<VideoBanner[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productComments, setProductComments] = useState<ProductComment[]>([]);
  const [userOrders, setUserOrders] = useState<Order[]>([]);
  const [sellerOrders, setSellerOrders] = useState<Order[]>([]);
  const [userDeposits, setUserDeposits] = useState<DepositRequest[]>([]);
  const [userWithdrawals, setUserWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [userTransactions, setUserTransactions] = useState<Transaction[]>([]);
  const [userTasks, setUserTasks] = useState<RewardTask[]>([]);
  const [userClaims, setUserClaims] = useState<ClaimHistoryItem[]>([]);
  const [userNotifications, setUserNotifications] = useState<NotificationLog[]>([]);
  const [notificationProviders, setNotificationProviders] = useState<NotificationProvidersStatus | null>(null);
  const [publicFeed, setPublicFeed] = useState<PublicActivityItem[]>([]);
  const [referralData, setReferralData] = useState<AppContextType['referralData']>(null);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return Notification.permission;
    }
    return 'unsupported';
  });
  const [isWebPushSubscribed, setIsWebPushSubscribed] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return Notification.permission === 'granted';
    }
    return false;
  });
  const [activePushBanner, setActivePushBanner] = useState<NotificationLog | null>(null);

  // Admin Data states
  const [adminStats, setAdminStats] = useState<AdminStats | null>(null);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [demoUsers, setDemoUsers] = useState<User[]>([]);
  const [verifiedAgents, setVerifiedAgents] = useState<VerifiedAgent[]>([]);
  const [allDeposits, setAllDeposits] = useState<DepositRequest[]>([]);
  const [allWithdrawals, setAllWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [allOrders, setAllOrders] = useState<Order[]>([]);
  const [allTransactions, setAllTransactions] = useState<Transaction[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [adminNotificationLogs, setAdminNotificationLogs] = useState<NotificationLog[]>([]);

  const cloudConfiguredRef = useRef<boolean>(false);
  const latestUserStateRef = useRef<User | null>(loadPersistedUserSnapshot());
  const healthCheckedRef = useRef<boolean>(false);
  const inFlightAdminOpsRef = useRef<Set<string>>(new Set());
  const recentToastRef = useRef<Map<string, number>>(new Map());
  const settledDepositsRef = useRef<Map<string, { item: DepositRequest; expiresAt: number }>>(new Map());
  const settledWithdrawalsRef = useRef<Map<string, { item: WithdrawalRequest; expiresAt: number }>>(new Map());
  const settledOrdersRef = useRef<Map<string, { item: Order; expiresAt: number }>>(new Map());
  const bannerOverrideRef = useRef<{ items: Banner[]; expiresAt: number } | null>(null);
  const videoOverrideRef = useRef<{ items: VideoBanner[]; expiresAt: number } | null>(null);
  const settingsOverrideRef = useRef<{ item: SystemSettings; expiresAt: number } | null>(null);
  const deletedProductIdsRef = useRef<Set<string>>(new Set());
  const lastExpressProductsAtRef = useRef<number>(0);
  const lastExpressPublicAtRef = useRef<number>(0);

  const applyUserStateUpdate = useCallback(
    (
      incomingUser: User | null | undefined,
      sessionToken?: string | null,
      options?: { force?: boolean }
    ): User | null => {
      if (!incomingUser) return latestUserStateRef.current;
      if (!options?.force && typeof window !== 'undefined' && localStorage.getItem(LOGGED_OUT_KEY) === '1') {
        return null;
      }
      const prev = latestUserStateRef.current;
      const shouldForce = Boolean(options?.force) && (!prev || prev.id !== incomingUser.id);
      const next = shouldForce
        ? incomingUser
        : pickNewerUser(prev, incomingUser, !cloudConfiguredRef.current) || incomingUser;
      const acceptedIncoming = next === incomingUser || next.id !== prev?.id;
      latestUserStateRef.current = next;
      setCurrentUser(next);
      persistUserSession(next, acceptedIncoming ? sessionToken : undefined);
      return next;
    },
    []
  );

  const addToast = useCallback((message: string, type: 'success' | 'error' | 'info' | 'warning' = 'info') => {
    const cleanMsg = String(message || '').trim();
    if (!cleanMsg) return;
    const now = Date.now();
    const dedupKey = `${type}:${cleanMsg.toLowerCase()}`;
    const lastShownAt = recentToastRef.current.get(dedupKey);
    if (lastShownAt && now - lastShownAt < 2500) {
      return;
    }
    recentToastRef.current.set(dedupKey, now);
    if (recentToastRef.current.size > 40) {
      for (const [k, ts] of recentToastRef.current.entries()) {
        if (now - ts > 6000) recentToastRef.current.delete(k);
      }
    }

    const id = `${now}-${Math.random()}`;
    setToasts(prev => {
      const hasVisibleSame = prev.some(
        t => t.type === type && t.message.trim().toLowerCase() === cleanMsg.toLowerCase()
      );
      if (hasVisibleSame) return prev;
      return [...prev.slice(-2), { id, type, message: cleanMsg, timestamp: now }];
    });
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4500);
  }, []);

  // Fetch Public Settings & Content
  const fetchPublicData = useCallback(async () => {
    try {
      const [res, healthRes] = await Promise.all([
        apiFetch('/api/settings/public', { cache: 'no-store' }),
        !healthCheckedRef.current
          ? apiFetch('/api/health', { cache: 'no-store' }).catch(() => null)
          : Promise.resolve(null)
      ]);
      if (healthRes && healthRes.ok) {
        healthCheckedRef.current = true;
        const hJson = await parseJsonSafe(healthRes).catch(() => null);
        const cloudFlag =
          typeof hJson?.db?.cloudConfigured === 'boolean'
            ? hJson.db.cloudConfigured
            : typeof hJson?.cloudConfigured === 'boolean'
            ? hJson.cloudConfigured
            : undefined;
        if (typeof cloudFlag === 'boolean') {
          cloudConfiguredRef.current = cloudFlag;
        }
      }
      if (res.ok) {
        lastExpressPublicAtRef.current = Date.now();
        const data = await parseJsonSafe(res);
        if (data.publicAppUrl) {
          setCachedPublicAppUrl(data.publicAppUrl);
        }
        const now = Date.now();
        const useLocalOverride = !cloudConfiguredRef.current;

        const nextSettings =
          useLocalOverride && settingsOverrideRef.current && settingsOverrideRef.current.expiresAt > now
            ? settingsOverrideRef.current.item
            : data.settings;
        const nextBanners =
          useLocalOverride && bannerOverrideRef.current && bannerOverrideRef.current.expiresAt > now
            ? bannerOverrideRef.current.items
            : data.banners || [];
        const nextVideos =
          useLocalOverride && videoOverrideRef.current && videoOverrideRef.current.expiresAt > now
            ? videoOverrideRef.current.items
            : data.videoBanners || [];

        setSettings(nextSettings);
        setBanners(nextBanners);
        setVideoBanners(nextVideos);
        setRealtimeConnected(true);
      }
    } catch (e) {
      console.error('Failed to load public settings:', e);
    }
  }, []);

  // Fetch Public Activity Feed (Real approved deposits & withdrawals)
  const fetchPublicFeed = useCallback(async () => {
    try {
      const res = await apiFetch('/api/activity/public-feed', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setPublicFeed(data.feed || []);
      }
    } catch (e) {
      console.error('Failed to fetch public feed:', e);
    }
  }, []);

  // Fetch Products
  const fetchProducts = useCallback(async () => {
    try {
      const res = await apiFetch('/api/products', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        const incoming: Product[] = Array.isArray(data.products) ? data.products : [];
        lastExpressProductsAtRef.current = Date.now();
        const incomingIds = new Set(incoming.map((p) => p.id));
        for (const id of incomingIds) {
          deletedProductIdsRef.current.delete(id);
        }
        setProducts((prev) => {
          for (const existing of prev) {
            if (existing?.id && !incomingIds.has(existing.id)) {
              deletedProductIdsRef.current.add(existing.id);
            }
          }
          return incoming;
        });
      }
    } catch (e) {
      console.error('Failed to fetch products:', e);
    }
  }, []);

  // Fetch Product Comments
  const fetchProductComments = useCallback(async (productId?: string) => {
    try {
      const url = productId
        ? `/api/products/${encodeURIComponent(productId)}/comments`
        : '/api/products/comments';
      const res = await apiFetch(url, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        const incoming: ProductComment[] = Array.isArray(data.comments) ? data.comments : [];
        if (productId) {
          setProductComments((prev) => [
            ...incoming,
            ...prev.filter((c) => c.productId !== productId)
          ]);
        } else {
          setProductComments(incoming);
        }
      }
    } catch (e) {
      console.error('Failed to fetch product comments:', e);
    }
  }, []);

  // Fetch Current User Specific Data (Fast, atomic, split-brain resilient)
  const fetchUserData = useCallback(async (userId: string) => {
    if (!userId) return;
    // Always union-merge ledger histories so updates or partial reads never drop historical user records
    const unionMode = true;
    try {
      const res = await apiFetch(`/api/user/${userId}/full-data`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        const resolvedUser = data.user
          ? applyUserStateUpdate(data.user, data.userSessionToken)
          : latestUserStateRef.current;
        const activeUid = resolvedUser?.id || userId;

        if (Array.isArray(data.orders)) {
          setUserOrders((prev) =>
            mergeOrdersList(
              prev.filter((o) => o.userId === activeUid),
              data.orders,
              settledOrdersRef.current,
              unionMode
            )
          );
        }
        if (Array.isArray(data.sellerOrders)) {
          setSellerOrders((prev) =>
            mergeOrdersList(
              prev.filter((o) => o.sellerId === activeUid),
              data.sellerOrders,
              settledOrdersRef.current,
              unionMode
            )
          );
        } else if (!resolvedUser?.isVerified) {
          setSellerOrders([]);
        }
        if (Array.isArray(data.deposits)) {
          setUserDeposits((prev) =>
            mergeDepositsList(
              prev.filter((d) => d.userId === activeUid),
              data.deposits,
              settledDepositsRef.current,
              unionMode
            )
          );
        }
        if (Array.isArray(data.withdrawals)) {
          setUserWithdrawals((prev) =>
            mergeWithdrawalsList(
              prev.filter((w) => w.userId === activeUid),
              data.withdrawals,
              settledWithdrawalsRef.current,
              unionMode
            )
          );
        }
        if (Array.isArray(data.transactions)) {
          setUserTransactions((prev) =>
            mergeTransactionsList(
              prev.filter((t) => t.userId === activeUid),
              data.transactions,
              unionMode
            )
          );
        }
        if (data.tasks) setUserTasks(data.tasks);
        if (Array.isArray(data.claims)) {
          setUserClaims((prev) =>
            mergeClaimsList(
              prev.filter((c) => c.userId === activeUid),
              data.claims
            )
          );
        }
        if (Array.isArray(data.notifications)) {
          let readSet = new Set<string>();
          if (typeof window !== 'undefined') {
            try {
              const saved = JSON.parse(localStorage.getItem('ceg_read_notif_ids') || '[]');
              if (Array.isArray(saved)) readSet = new Set(saved);
            } catch {
              // ignore storage parse error
            }
          }
          setUserNotifications((prev) =>
            mergeNotificationsList(
              prev.filter((n) => n.userId === activeUid),
              data.notifications as NotificationLog[],
              readSet
            )
          );
        }
        if (data.notificationProviders) setNotificationProviders(data.notificationProviders);
        if (data.referralData) setReferralData(data.referralData);
        return;
      }
    } catch (e) {
      // Graceful fallback to individual profile fetch
    }

    try {
      const userRes = await apiFetch(`/api/user/${userId}`);
      if (userRes.ok) {
        const u = await userRes.json();
        if (u.user) {
          applyUserStateUpdate(u.user, u.userSessionToken);
        }
      }
    } catch (e) {
      // Ignored for network resiliency during hot reload
    }
  }, [applyUserStateUpdate]);

  const getAdminHeaders = useCallback(
    (tokenOverride?: string | null): Record<string, string> => {
      const token = tokenOverride ?? adminToken;
      const effectiveAdminId = adminUserId || (currentUser?.isVerified ? currentUser.id : undefined);
      return {
        'Content-Type': 'application/json',
        ...(token ? { 'x-admin-token': token } : {}),
        ...(effectiveAdminId ? { 'x-user-id': effectiveAdminId } : {})
      };
    },
    [adminToken, adminUserId, currentUser?.id, currentUser?.isVerified]
  );

  // Fetch Demo Users (for Mobile profile test account switch)
  const fetchDemoUsers = useCallback(async () => {
    try {
      const res = await apiFetch('/api/auth/demo-users', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setDemoUsers(data.users || []);
      }
    } catch (e) {
      console.error('Failed to load demo users:', e);
    }
  }, []);

  // Fetch Admin-Verified Active Agents (for Wallet -> Agent tab)
  const fetchVerifiedAgents = useCallback(async () => {
    try {
      const res = await apiFetch('/api/agents/verified', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setVerifiedAgents(data.agents || []);
      }
    } catch (e) {
      console.error('Failed to load verified agents:', e);
    }
  }, []);

  // Fetch Admin Data (Requires valid admin token + verified user account)
  const fetchAdminData = useCallback(
    async (tokenOverride?: string | null, userIdOverride?: string | null) => {
      const activeToken = tokenOverride ?? adminToken;
      const activeUserId =
        userIdOverride ?? adminUserId ?? (currentUser?.isVerified ? currentUser.id : undefined);
      if (!activeToken) return;

      const headers: Record<string, string> = {
        'x-admin-token': activeToken,
        ...(activeUserId ? { 'x-user-id': activeUserId } : {})
      };
      try {
        const [statsRes, usersRes, depRes, wthRes, ordersRes, txsRes, logsRes, notifRes] = await Promise.all([
          apiFetch('/api/admin/stats', { headers, cache: 'no-store' }),
          apiFetch('/api/admin/users', { headers, cache: 'no-store' }),
          apiFetch('/api/admin/deposits', { headers, cache: 'no-store' }),
          apiFetch('/api/admin/withdrawals', { headers, cache: 'no-store' }),
          apiFetch('/api/admin/orders', { headers, cache: 'no-store' }),
          apiFetch('/api/admin/transactions', { headers, cache: 'no-store' }),
          apiFetch('/api/admin/audit-logs', { headers, cache: 'no-store' }),
          apiFetch('/api/admin/notifications', { headers, cache: 'no-store' })
        ]);

        if (statsRes.status === 401 || statsRes.status === 403) {
          const errBody = await parseJsonSafe(statsRes.clone()).catch(() => ({}));
          if (errBody?.offline) {
            return;
          }
          persistAdminSession(null);
          setIsAdmin(false);
          setAdminToken(null);
          setAdminUserId(null);
          if (statsRes.status === 403) {
            setIsProfileAdminOpen(false);
          }
          addToast(
            errBody?.error || 'Admin session expired or access changed. Please sign in again.',
            'warning'
          );
          return;
        }

        // Always union-merge admin ledgers so historical records and balances are permanently preserved
        const useUnionMerge = true;

        if (depRes.ok) {
          const incomingDeps: DepositRequest[] = (await depRes.json()).deposits || [];
          setAllDeposits((prev) =>
            mergeDepositsList(prev, incomingDeps, settledDepositsRef.current, useUnionMerge)
          );
        }

        if (wthRes.ok) {
          const incomingWths: WithdrawalRequest[] = (await wthRes.json()).withdrawals || [];
          setAllWithdrawals((prev) =>
            mergeWithdrawalsList(prev, incomingWths, settledWithdrawalsRef.current, useUnionMerge)
          );
        }

        if (ordersRes.ok) {
          const incomingOrders: Order[] = (await ordersRes.json()).orders || [];
          setAllOrders((prev) =>
            mergeOrdersList(prev, incomingOrders, settledOrdersRef.current, useUnionMerge)
          );
        }

        if (txsRes.ok) {
          const incomingTxs: Transaction[] = (await txsRes.json()).transactions || [];
          setAllTransactions((prev) =>
            mergeTransactionsList(prev, incomingTxs, useUnionMerge)
          );
        }

        if (usersRes.ok) {
          const incomingUsers: User[] = (await usersRes.json()).users || [];
          setAllUsers((prev) => mergeUsersList(prev, incomingUsers, useUnionMerge));
        }

        if (statsRes.ok) {
          const baseStats: AdminStats = (await statsRes.json()).stats;
          setAdminStats(baseStats);
          setRealtimeConnected(true);
        }
        if (logsRes.ok) setAuditLogs((await logsRes.json()).logs);
        if (notifRes.ok) {
          const notifJson = await notifRes.json();
          setAdminNotificationLogs(notifJson.logs || []);
          if (notifJson.providers) setNotificationProviders(notifJson.providers);
        }
      } catch (e) {
        console.error('Failed to fetch admin data:', e);
      }
    },
    [adminToken, adminUserId, currentUser?.id, currentUser?.isVerified, addToast]
  );

  const refreshAllData = useCallback(async () => {
    await Promise.all([
      fetchPublicData(),
      fetchProducts(),
      fetchProductComments(),
      fetchPublicFeed(),
      fetchDemoUsers(),
      fetchVerifiedAgents()
    ]);
    if (currentUser?.id) {
      await fetchUserData(currentUser.id);
    }
    if (isAdmin && adminToken) {
      await fetchAdminData(adminToken);
    }
  }, [fetchPublicData, fetchProducts, fetchProductComments, fetchPublicFeed, fetchDemoUsers, fetchVerifiedAgents, fetchUserData, currentUser?.id, isAdmin, adminToken, fetchAdminData]);

  // Keep adminStats counters deterministically aligned with merged admin lists
  useEffect(() => {
    if (!isAdmin) return;
    setAdminStats((prev) => {
      if (
        !prev &&
        allUsers.length === 0 &&
        allDeposits.length === 0 &&
        allWithdrawals.length === 0 &&
        allOrders.length === 0
      ) {
        return prev;
      }
      const pendingDeps = allDeposits.filter((d) => d.status === 'pending');
      const approvedDeps = allDeposits.filter((d) => d.status === 'approved');
      const pendingWths = allWithdrawals.filter((w) => w.status === 'pending');
      const adminOrders = allOrders.filter((o) => !o.sellerId);
      const pendingOrds = adminOrders.filter((o) => o.status === 'processing');

      const next: AdminStats = {
        totalUsers: allUsers.length,
        activeUsers: allUsers.filter((u) => u.status === 'active').length,
        bannedUsers: allUsers.filter((u) => u.status === 'banned').length,
        totalVolume: Number(
          approvedDeps.reduce((sum, d) => sum + Number(d.amount || 0), 0).toFixed(2)
        ),
        pendingDepositsCount: pendingDeps.length,
        pendingDepositsAmount: Number(
          pendingDeps.reduce((sum, d) => sum + Number(d.amount || 0), 0).toFixed(2)
        ),
        pendingWithdrawalsCount: pendingWths.length,
        pendingWithdrawalsAmount: Number(
          pendingWths.reduce((sum, w) => sum + Number(w.amount || 0), 0).toFixed(2)
        ),
        totalOrdersCount: adminOrders.length,
        pendingOrdersCount: pendingOrds.length,
        pendingOrdersAmount: Number(
          pendingOrds.reduce((sum, o) => sum + Number(o.paidAmount ?? o.productPrice ?? 0), 0).toFixed(2)
        ),
        totalProductsCount: prev?.totalProductsCount ?? products.length
      };

      if (
        prev &&
        prev.totalUsers === next.totalUsers &&
        prev.activeUsers === next.activeUsers &&
        prev.bannedUsers === next.bannedUsers &&
        prev.totalVolume === next.totalVolume &&
        prev.pendingDepositsCount === next.pendingDepositsCount &&
        prev.pendingDepositsAmount === next.pendingDepositsAmount &&
        prev.pendingWithdrawalsCount === next.pendingWithdrawalsCount &&
        prev.pendingWithdrawalsAmount === next.pendingWithdrawalsAmount &&
        prev.totalOrdersCount === next.totalOrdersCount &&
        prev.pendingOrdersCount === next.pendingOrdersCount &&
        prev.pendingOrdersAmount === next.pendingOrdersAmount &&
        prev.totalProductsCount === next.totalProductsCount
      ) {
        return prev;
      }
      return next;
    });
  }, [isAdmin, allUsers, allDeposits, allWithdrawals, allOrders, products.length]);

  // Initial Load: check demo user & validate admin token
  useEffect(() => {
    const init = async () => {
      const isAdminPath = typeof window !== 'undefined' && window.location.pathname.startsWith('/admin');

      // Register Web Push Service Worker on web origins only (not inside Capacitor native WebView)
      if (!isCapacitorNative() && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      }
      if (typeof window !== 'undefined' && 'Notification' in window) {
        try {
          if (Notification.permission === 'granted') {
            setPushPermission('granted');
            setIsWebPushSubscribed(true);
          } else if (Notification.permission === 'default' && typeof Notification.requestPermission === 'function') {
            Notification.requestPermission()
              .then((perm) => {
                setPushPermission(perm);
                if (perm === 'granted') {
                  setIsWebPushSubscribed(true);
                }
              })
              .catch(() => {});
          }
        } catch {
          // Notification API not available in embedded WebView
        }
      }

      // Probe online backend first when running inside native APK, then run session restore + public data in parallel
      if (isCapacitorNative()) {
        await probeOnlineApiBaseUrl().catch(() => '');
        if (isUsingLocalNativeBackend()) {
          setRealtimeConnected(true);
        }
      }

      const restoreSession = async () => {
        try {
          const isLoggedOut = typeof window !== 'undefined' && localStorage.getItem(LOGGED_OUT_KEY) === '1';
          const snapshot = loadPersistedUserSnapshot();
          const savedUserId =
            (typeof window !== 'undefined' ? localStorage.getItem(USER_ID_KEY) : null) ||
            snapshot?.id ||
            null;
          if (!isLoggedOut && savedUserId && savedUserId.trim()) {
            const targetId = savedUserId.trim();
            if (snapshot && snapshot.id === targetId) {
              applyUserStateUpdate(snapshot);
            }
            const res = await apiFetch(`/api/user/${encodeURIComponent(targetId)}`);
            if (res.ok) {
              const data = await parseJsonSafe(res);
              if (data.user) {
                const effectiveUser = applyUserStateUpdate(data.user, data.userSessionToken) || data.user;
                await fetchUserData(effectiveUser.id);

                const savedAdmin = loadPersistedAdminSession();
                const canRestoreAdmin =
                  Boolean(savedAdmin?.token && savedAdmin?.userId) &&
                  (savedAdmin!.userId !== effectiveUser.id || Boolean(effectiveUser?.isVerified));
                if (canRestoreAdmin && savedAdmin) {
                  setAdminUserId(savedAdmin.userId);
                  setAdminToken(savedAdmin.token);
                  setIsAdmin(true);
                  if (isAdminPath || savedAdmin.isOpen) {
                    setActiveMobileTab('profile');
                    setIsProfileAdminOpen(true);
                  }
                  await fetchAdminData(savedAdmin.token, savedAdmin.userId);
                } else if (isAdminPath) {
                  setActiveMobileTab('profile');
                  setIsProfileAdminOpen(true);
                }
              }
            } else if (snapshot) {
              // Preserve lifetime session offline or across cold serverless restarts; never auto-logout
              applyUserStateUpdate(snapshot);
            }
          } else if (isAdminPath) {
            setActiveMobileTab('profile');
            setIsProfileAdminOpen(true);
          }
        } catch (e) {
          console.error('Could not load persisted user:', e);
        } finally {
          setIsAuthChecking(false);
        }
      };

      const fetchInitialTasks = async () => {
        try {
          const taskRes = await apiFetch('/api/rewards/tasks');
          if (taskRes.ok) {
            const tData = await taskRes.json();
            if (tData.tasks) setUserTasks(tData.tasks);
          }
        } catch {
          // ignore
        }
      };

      await Promise.all([
        restoreSession(),
        fetchPublicData(),
        fetchProducts(),
        fetchProductComments(),
        fetchPublicFeed(),
        fetchDemoUsers(),
        fetchVerifiedAgents(),
        fetchInitialTasks()
      ]);
    };
    init();
  }, [fetchPublicData, fetchProducts, fetchProductComments, fetchPublicFeed, fetchDemoUsers, fetchVerifiedAgents, fetchUserData, fetchAdminData, addToast]);

  // Keep persisted admin session synchronized while verified admin stays active
  useEffect(() => {
    if (isAuthChecking) return;
    const activeAdmId = adminUserId || (currentUser?.isVerified ? currentUser.id : null);
    if (isAdmin && adminToken && activeAdmId) {
      persistAdminSession({
        token: adminToken,
        userId: activeAdmId,
        isOpen: isProfileAdminOpen
      });
    }
  }, [isAuthChecking, isAdmin, adminToken, adminUserId, currentUser?.id, currentUser?.isVerified, isProfileAdminOpen]);

  // Auto-lock Admin Panel if admin owner loses verified status or logs out without an active verified admin session
  useEffect(() => {
    if (isAuthChecking) return;
    const ownerLostVerification = Boolean(
      currentUser &&
      adminUserId &&
      currentUser.id === adminUserId &&
      !currentUser.isVerified
    );
    const missingAdminContext = Boolean(isAdmin && (!adminToken || (!currentUser && !adminUserId)));
    if (ownerLostVerification || missingAdminContext) {
      persistAdminSession(null);
      setIsProfileAdminOpen(false);
      setIsAdmin(false);
      setAdminToken(null);
      setAdminUserId(null);
      setSellerOrders([]);
      setAdminStats(null);
      setAllUsers([]);
      setAllDeposits([]);
      setAllWithdrawals([]);
      setAllOrders([]);
      setAllTransactions([]);
      setAuditLogs([]);
      setAdminNotificationLogs([]);
    }
  }, [isAuthChecking, isAdmin, adminToken, adminUserId, currentUser?.id, currentUser?.isVerified]);

  const openProfileAdminPanel = useCallback(() => {
    setActiveMobileTab('profile');
    setIsProfileAdminOpen(true);
  }, []);

  // Refs for rock-solid SSE connection without teardown/reconnect churn on user updates
  const currentUserRef = useRef<User | null>(currentUser);
  const isAdminRef = useRef<boolean>(isAdmin);
  const adminTokenRef = useRef<string | null>(adminToken);
  const adminUserIdRef = useRef<string | null>(adminUserId);
  currentUserRef.current = currentUser;
  isAdminRef.current = isAdmin;
  adminTokenRef.current = adminToken;
  adminUserIdRef.current = adminUserId;
  const fetchUserDataRef = useRef(fetchUserData);
  const fetchAdminDataRef = useRef(fetchAdminData);
  const fetchProductsRef = useRef(fetchProducts);
  const fetchPublicFeedRef = useRef(fetchPublicFeed);
  const fetchDemoUsersRef = useRef(fetchDemoUsers);
  const fetchVerifiedAgentsRef = useRef(fetchVerifiedAgents);
  const refreshAllDataRef = useRef(refreshAllData);
  const addToastRef = useRef(addToast);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);
  useEffect(() => {
    isAdminRef.current = isAdmin;
  }, [isAdmin]);
  useEffect(() => {
    adminTokenRef.current = adminToken;
  }, [adminToken]);
  useEffect(() => {
    adminUserIdRef.current = adminUserId;
  }, [adminUserId]);
  useEffect(() => {
    fetchUserDataRef.current = fetchUserData;
    fetchAdminDataRef.current = fetchAdminData;
    fetchProductsRef.current = fetchProducts;
    fetchPublicFeedRef.current = fetchPublicFeed;
    fetchDemoUsersRef.current = fetchDemoUsers;
    fetchVerifiedAgentsRef.current = fetchVerifiedAgents;
    refreshAllDataRef.current = refreshAllData;
    addToastRef.current = addToast;
  }, [
    fetchUserData,
    fetchAdminData,
    fetchProducts,
    fetchPublicFeed,
    fetchDemoUsers,
    fetchVerifiedAgents,
    refreshAllData,
    addToast
  ]);

  // Real-time Events Listener (SSE on Web/Cloud API + Local CustomEvent fallback when offline)
  useEffect(() => {
    const dispatchEventPayload = (eventName: string, payload: any) => {
      const activeUser = currentUserRef.current;
      const activeAdmin = isAdminRef.current && Boolean(adminTokenRef.current);
      const notify = addToastRef.current;

      switch (eventName) {
        case 'user_status_changed': {
          if (activeUser && activeUser.id === payload.userId) {
            const base = latestUserStateRef.current || activeUser;
            applyUserStateUpdate({
              ...base,
              status: payload.status,
              banReason: payload.banReason,
              stateSeq: Math.max(getUserStateSeq(base) + 1, 1),
              stateAt: Date.now()
            });
            if (payload.status === 'banned') {
              notify(`Alert: Your account has been banned: ${payload.banReason || 'Rule violation'}`, 'error');
            } else if (payload.status === 'suspended') {
              notify('Alert: Your account has been temporarily suspended by Administration.', 'warning');
            } else {
              notify('Success: Your account is now active!', 'success');
            }
          }
          if (activeAdmin) {
            setAllUsers(prev =>
              prev.map(u =>
                u.id === payload.userId ? { ...u, status: payload.status, banReason: payload.banReason } : u
              )
            );
            fetchAdminDataRef.current();
          }
          fetchVerifiedAgentsRef.current();
          break;
        }
        case 'user_verified_changed': {
          if (activeUser && activeUser.id === payload.userId) {
            const base = latestUserStateRef.current || activeUser;
            const nextUser = payload.user
              ? { ...base, ...payload.user }
              : {
                  ...base,
                  isVerified: payload.isVerified,
                  stateSeq: Math.max(getUserStateSeq(base) + 1, 1),
                  stateAt: Date.now()
                };
            applyUserStateUpdate(nextUser);
            fetchUserDataRef.current(activeUser.id);
            if (payload.isVerified) {
              notify('Congratulations! Your profile is now verified with a Verification Badge.', 'success');
            } else {
              notify('Your verification badge status has been updated.', 'info');
            }
          }
          if (activeAdmin) {
            setAllUsers(prev =>
              prev.map(u =>
                u.id === payload.userId
                  ? payload.user
                    ? { ...u, ...payload.user }
                    : { ...u, isVerified: payload.isVerified }
                  : u
              )
            );
            fetchAdminDataRef.current();
          }
          fetchVerifiedAgentsRef.current();
          fetchDemoUsersRef.current();
          break;
        }
        case 'user_id_updated': {
          if (activeUser && activeUser.id === payload.oldUserId && payload.user) {
            applyUserStateUpdate(payload.user, undefined, { force: true });
          }
          fetchVerifiedAgentsRef.current();
          fetchDemoUsersRef.current();
          fetchPublicFeedRef.current();
          if (activeAdmin) {
            fetchAdminDataRef.current(adminTokenRef.current || undefined, payload.user?.id);
          }
          break;
        }
        case 'volume_vbadge_unlocked': {
          if (activeUser && activeUser.id === payload.userId) {
            const base = latestUserStateRef.current || activeUser;
            applyUserStateUpdate({
              ...base,
              hasVolumeVBadge: true,
              totalTransactionVolume: payload.totalTransactionVolume,
              volumeBadgeUnlockedAt: payload.volumeBadgeUnlockedAt,
              stateSeq: Math.max(getUserStateSeq(base) + 1, 1),
              stateAt: Date.now()
            });
            notify(
              'Congratulations! You completed $200+ in deposits and unlocked the Colorful V-Badge beside your name.',
              'success'
            );
          }
          fetchVerifiedAgentsRef.current();
          fetchPublicFeedRef.current();
          if (activeAdmin) {
            fetchAdminDataRef.current();
          }
          break;
        }
        case 'user_updated': {
          if (activeUser && activeUser.id === payload.id) {
            applyUserStateUpdate(payload);
            fetchUserDataRef.current(activeUser.id);
          }
          if (activeAdmin && payload?.id) {
            setAllUsers(prev => prev.map(u => (u.id === payload.id ? payload : u)));
            fetchAdminDataRef.current();
          }
          fetchVerifiedAgentsRef.current();
          break;
        }
        case 'deposit_submitted': {
          const deposit: DepositRequest | undefined = payload?.deposit || payload;
          const depTxs: Transaction[] = [
            ...(payload?.transaction ? [payload.transaction] : []),
            ...(Array.isArray(payload?.transactions) ? payload.transactions : [])
          ].filter((t): t is Transaction => Boolean(t?.id));
          if (deposit?.id && activeAdmin) {
            setAllDeposits(prev => mergeDepositsList(prev, [deposit], settledDepositsRef.current, true));
            if (depTxs.length > 0) {
              setAllTransactions(prev => mergeTransactionsList(prev, depTxs, true));
            }
            setAdminStats(prev =>
              prev
                ? {
                    ...prev,
                    pendingDepositsCount: (prev.pendingDepositsCount || 0) + 1,
                    pendingDepositsAmount: Number(
                      ((prev.pendingDepositsAmount || 0) + Number(deposit.amount || 0)).toFixed(2)
                    )
                  }
                : prev
            );
            const depAmt = Number(deposit.amount || 0);
            const bdtLabel = deposit.amountBdt ? ` (৳${Number(deposit.amountBdt).toLocaleString()} BDT)` : '';
            notify(
              `New Deposit: +$${depAmt.toFixed(2)} USDT${bdtLabel} via ${deposit.network || 'USDT'} by ${deposit.userName || deposit.userId}`,
              'info'
            );
            fetchAdminDataRef.current();
          }
          if (activeUser && deposit?.userId === activeUser.id) {
            setUserDeposits(prev => mergeDepositsList(prev, [deposit], settledDepositsRef.current, true));
            const mine = depTxs.filter(t => t.userId === activeUser.id);
            if (mine.length > 0) {
              setUserTransactions(prev => mergeTransactionsList(prev, mine, true));
            }
            fetchUserDataRef.current(activeUser.id);
          }
          fetchPublicFeedRef.current();
          break;
        }
        case 'deposit_updated': {
          const { deposit, user } = payload || {};
          const depTxs: Transaction[] = [
            ...(payload?.transaction ? [payload.transaction] : []),
            ...(Array.isArray(payload?.transactions) ? payload.transactions : [])
          ].filter((t): t is Transaction => Boolean(t?.id));
          if (activeUser && deposit && activeUser.id === deposit.userId) {
            if (deposit.status === 'approved') {
              const bdtPart = deposit.amountBdt ? ` (৳${Number(deposit.amountBdt).toLocaleString()} BDT)` : '';
              notify(`Deposit Approved! +$${deposit.amount} USDT${bdtPart} credited to your balance.`, 'success');
            } else {
              notify(`Deposit Rejected: ${deposit.notes || 'Verification failed'}`, 'error');
            }
            setUserDeposits(prev => mergeDepositsList(prev, [deposit], settledDepositsRef.current, true));
            const mine = depTxs.filter(t => t.userId === activeUser.id);
            if (mine.length > 0) {
              setUserTransactions(prev => mergeTransactionsList(prev, mine, true));
            }
            if (user) applyUserStateUpdate(user);
            fetchUserDataRef.current(activeUser.id);
          }
          if (activeAdmin && deposit?.id) {
            setAllDeposits(prev => mergeDepositsList(prev, [deposit], settledDepositsRef.current, true));
            if (depTxs.length > 0) {
              setAllTransactions(prev => mergeTransactionsList(prev, depTxs, true));
            }
            if (user?.id) {
              setAllUsers(prev => mergeUsersList(prev, [user], true));
            }
            fetchAdminDataRef.current();
          }
          fetchPublicFeedRef.current();
          break;
        }
        case 'withdrawal_submitted': {
          const withdrawal: WithdrawalRequest | undefined = payload?.withdrawal || payload;
          const user: User | undefined = payload?.user;
          const wthTxs: Transaction[] = [
            ...(payload?.transaction ? [payload.transaction] : []),
            ...(Array.isArray(payload?.transactions) ? payload.transactions : [])
          ].filter((t): t is Transaction => Boolean(t?.id));
          if (activeUser && withdrawal && activeUser.id === withdrawal.userId) {
            setUserWithdrawals(prev => mergeWithdrawalsList(prev, [withdrawal], settledWithdrawalsRef.current, true));
            const mine = wthTxs.filter(t => t.userId === activeUser.id);
            if (mine.length > 0) {
              setUserTransactions(prev => mergeTransactionsList(prev, mine, true));
            }
            if (user) applyUserStateUpdate(user);
            fetchUserDataRef.current(activeUser.id);
          }
          if (activeAdmin && withdrawal?.id) {
            setAllWithdrawals(prev => {
              const next = mergeWithdrawalsList(prev, [withdrawal], settledWithdrawalsRef.current, true);
              const pendingWths = next.filter(w => w.status === 'pending');
              setAdminStats(stats =>
                stats
                  ? {
                      ...stats,
                      pendingWithdrawalsCount: pendingWths.length,
                      pendingWithdrawalsAmount: Number(
                        pendingWths.reduce((sum, w) => sum + Number(w.amount || 0), 0).toFixed(2)
                      )
                    }
                  : stats
              );
              return next;
            });
            if (wthTxs.length > 0) {
              setAllTransactions(prev => mergeTransactionsList(prev, wthTxs, true));
            }
            if (user?.id) {
              setAllUsers(prev => mergeUsersList(prev, [user], true));
            }
            const wthLabel = withdrawal.currency === 'BDT' && withdrawal.amountBdt
              ? `৳${Number(withdrawal.amountBdt).toFixed(0)} BDT (${withdrawal.network || 'BDT'})`
              : `$${Number(withdrawal.amount || 0).toFixed(2)} USDT`;
            notify(
              `New Withdrawal: ${wthLabel} requested by ${withdrawal.userName || withdrawal.userId}`,
              'info'
            );
            fetchAdminDataRef.current();
          }
          fetchPublicFeedRef.current();
          break;
        }
        case 'withdrawal_updated': {
          const { withdrawal, user } = payload || {};
          const wthTxs: Transaction[] = [
            ...(payload?.transaction ? [payload.transaction] : []),
            ...(Array.isArray(payload?.transactions) ? payload.transactions : [])
          ].filter((t): t is Transaction => Boolean(t?.id));
          if (activeUser && withdrawal && activeUser.id === withdrawal.userId) {
            if (withdrawal.status === 'approved') {
              const paidLabel = withdrawal.currency === 'BDT' && withdrawal.finalAmountBdt
                ? `৳${Number(withdrawal.finalAmountBdt).toFixed(2)} BDT`
                : `$${withdrawal.amount} USDT`;
              notify(
                `Withdrawal of ${paidLabel} processed successfully (${withdrawal.network || 'Payout'})!`,
                'success'
              );
            } else {
              notify(`Withdrawal Rejected: ${withdrawal.notes}. Funds refunded to balance.`, 'warning');
            }
            setUserWithdrawals(prev => mergeWithdrawalsList(prev, [withdrawal], settledWithdrawalsRef.current, true));
            const mine = wthTxs.filter(t => t.userId === activeUser.id);
            if (mine.length > 0) {
              setUserTransactions(prev => mergeTransactionsList(prev, mine, true));
            }
            if (user) applyUserStateUpdate(user);
            fetchUserDataRef.current(activeUser.id);
          }
          if (activeAdmin && withdrawal?.id) {
            setAllWithdrawals(prev => {
              const next = mergeWithdrawalsList(prev, [withdrawal], settledWithdrawalsRef.current, true);
              const pendingWths = next.filter(w => w.status === 'pending');
              setAdminStats(stats =>
                stats
                  ? {
                      ...stats,
                      pendingWithdrawalsCount: pendingWths.length,
                      pendingWithdrawalsAmount: Number(
                        pendingWths.reduce((sum, w) => sum + Number(w.amount || 0), 0).toFixed(2)
                      )
                    }
                  : stats
              );
              return next;
            });
            if (wthTxs.length > 0) {
              setAllTransactions(prev => mergeTransactionsList(prev, wthTxs, true));
            }
            if (user?.id) {
              setAllUsers(prev => mergeUsersList(prev, [user], true));
            }
            notify(
              `Withdrawal #${withdrawal.id} ${withdrawal.status === 'approved' ? 'approved' : 'rejected'} (${withdrawal.userName || withdrawal.userId})`,
              withdrawal.status === 'approved' ? 'success' : 'info'
            );
            fetchAdminDataRef.current();
          }
          fetchPublicFeedRef.current();
          break;
        }
        case 'product_updated': {
          const action = payload?.action;
          const incomingProduct: Product | undefined = payload?.product;
          const deletedId: string | undefined = payload?.productId;
          lastExpressProductsAtRef.current = Date.now();
          if (action === 'add' && incomingProduct?.id) {
            deletedProductIdsRef.current.delete(incomingProduct.id);
            setProducts((prev) => {
              if (prev.some((p) => p.id === incomingProduct.id)) {
                return prev.map((p) => (p.id === incomingProduct.id ? incomingProduct : p));
              }
              return [incomingProduct, ...prev];
            });
          } else if (action === 'update' && incomingProduct?.id) {
            deletedProductIdsRef.current.delete(incomingProduct.id);
            setProducts((prev) => {
              const exists = prev.some((p) => p.id === incomingProduct.id);
              return exists
                ? prev.map((p) => (p.id === incomingProduct.id ? incomingProduct : p))
                : [incomingProduct, ...prev];
            });
          } else if (action === 'delete' && deletedId) {
            deletedProductIdsRef.current.add(deletedId);
            setProducts((prev) => prev.filter((p) => p.id !== deletedId));
          }
          fetchProductsRef.current();
          notify('Catalog updated in real time.', 'info');
          break;
        }
        case 'task_updated': {
          const updatedTask: RewardTask | undefined = payload;
          if (updatedTask?.id) {
            setUserTasks((prev) => {
              const exists = prev.some((t) => t.id === updatedTask.id);
              return exists
                ? prev.map((t) => (t.id === updatedTask.id ? updatedTask : t))
                : [updatedTask, ...prev];
            });
          }
          break;
        }
        case 'product_comment_added': {
          const cmt: ProductComment | undefined = payload;
          if (cmt?.id) {
            setProductComments((prev) => {
              if (prev.some((c) => c.id === cmt.id)) return prev;
              return [cmt, ...prev];
            });
          }
          break;
        }
        case 'product_comment_deleted': {
          const cid = payload?.commentId;
          if (cid) {
            setProductComments((prev) => prev.filter((c) => c.id !== cid));
          }
          break;
        }
        case 'settings_updated': {
          if (payload) {
            settingsOverrideRef.current = {
              item: payload,
              expiresAt: Date.now() + 5 * 60 * 1000
            };
          }
          setSettings((prev) => {
            if (
              payload?.forceUpdate &&
              (payload.appVersion !== prev?.appVersion || !prev?.forceUpdate)
            ) {
              setIsUpdateModalOpen(true);
            }
            return payload;
          });
          fetchPublicFeedRef.current();
          notify('App system settings updated in real time.', 'info');
          break;
        }
        case 'content_updated': {
          if (payload?.banners) {
            bannerOverrideRef.current = {
              items: payload.banners,
              expiresAt: Date.now() + 5 * 60 * 1000
            };
            setBanners(payload.banners);
          }
          if (payload?.videoBanners) {
            videoOverrideRef.current = {
              items: payload.videoBanners,
              expiresAt: Date.now() + 5 * 60 * 1000
            };
            setVideoBanners(payload.videoBanners);
          }
          notify('Home banners updated in real time.', 'info');
          break;
        }
        case 'user_registered': {
          const newUser: User | undefined = payload?.user || payload;
          if (activeAdmin && newUser?.id) {
            setAllUsers(prev => {
              if (prev.some(u => u.id === newUser.id)) return prev;
              return [newUser, ...prev];
            });
            setAdminStats(prev =>
              prev
                ? {
                    ...prev,
                    totalUsers: (prev.totalUsers || 0) + 1,
                    activeUsers: (prev.activeUsers || 0) + 1
                  }
                : prev
            );
            notify(`New User Registered: ${newUser.name} (${newUser.id})`, 'info');
            fetchAdminDataRef.current();
          }
          fetchDemoUsersRef.current();
          if (activeUser) fetchUserDataRef.current(activeUser.id);
          break;
        }
        case 'transaction_created':
        case 'transaction_updated': {
          const incomingTxs: Transaction[] = [
            ...(payload?.transaction ? [payload.transaction] : []),
            ...(Array.isArray(payload?.transactions) ? payload.transactions : []),
            ...(payload?.id && payload?.type ? [payload as Transaction] : [])
          ].filter((t): t is Transaction => Boolean(t?.id));
          if (incomingTxs.length > 0) {
            if (activeUser) {
              const mine = incomingTxs.filter(t => t.userId === activeUser.id);
              if (mine.length > 0) {
                setUserTransactions(prev => mergeTransactionsList(prev, mine, true));
              }
            }
            if (activeAdmin) {
              setAllTransactions(prev => mergeTransactionsList(prev, incomingTxs, true));
            }
          }
          if (payload?.user?.id) {
            if (activeUser && activeUser.id === payload.user.id) {
              applyUserStateUpdate(payload.user);
            }
            if (activeAdmin) {
              setAllUsers(prev => mergeUsersList(prev, [payload.user], true));
            }
          }
          break;
        }
        case 'reward_claimed': {
          const claimTxs: Transaction[] = [
            ...(payload?.transaction ? [payload.transaction] : []),
            ...(Array.isArray(payload?.transactions) ? payload.transactions : [])
          ].filter((t): t is Transaction => Boolean(t?.id));
          if (activeUser && payload.user && activeUser.id === payload.user.id) {
            applyUserStateUpdate(payload.user);
            if (claimTxs.length > 0) {
              setUserTransactions(prev => mergeTransactionsList(prev, claimTxs, true));
            }
            fetchUserDataRef.current(activeUser.id);
          }
          if (activeAdmin) {
            if (claimTxs.length > 0) {
              setAllTransactions(prev => mergeTransactionsList(prev, claimTxs, true));
            }
            if (payload?.user?.id) {
              setAllUsers(prev => mergeUsersList(prev, [payload.user], true));
            }
            fetchAdminDataRef.current();
          }
          break;
        }
        case 'referral_bonus_earned': {
          if (activeUser && activeUser.id === payload.referrerId) {
            notify(
              `${payload.referredUserName} completed their 1st task! You earned +$${Number(payload.bonusAmount).toFixed(2)} USDT (${payload.bonusPercent}% bonus)!`,
              'success'
            );
            fetchUserDataRef.current(activeUser.id);
          }
          if (activeAdmin) {
            fetchAdminDataRef.current();
          }
          break;
        }
        case 'referral_tracked': {
          if (activeUser && activeUser.id === payload?.referrerId) {
            const nextTracking = payload?.tracking || payload?.stats;
            if (nextTracking) {
              setReferralData(prev =>
                prev
                  ? {
                      ...prev,
                      tracking: nextTracking
                    }
                  : prev
              );
            } else {
              fetchUserDataRef.current(activeUser.id);
            }
          }
          break;
        }
        case 'referral_bound': {
          if (activeUser && payload?.referrerId === activeUser.id) {
            const nextTracking = payload?.tracking;
            const rec = payload?.referralRecord;
            setReferralData(prev => {
              if (!prev) return prev;
              const existingHistory = prev.history || [];
              const alreadyExists = rec?.referredUserId
                ? existingHistory.some((h: any) => h.referredUserId === rec.referredUserId)
                : false;
              const nextHistory = rec && !alreadyExists ? [rec, ...existingHistory] : existingHistory;
              const nextTotal = nextTracking?.totalSignups ?? Math.max(prev.totalRecords ?? prev.referralCount ?? 0, nextHistory.length);
              return {
                ...prev,
                referralCount: nextTotal,
                totalRecords: nextTotal,
                tracking: nextTracking || prev.tracking,
                history: nextHistory
              };
            });
            fetchUserDataRef.current(activeUser.id);
          } else if (activeUser && payload?.referredUserId === activeUser.id) {
            fetchUserDataRef.current(activeUser.id);
          }
          if (activeAdmin) {
            fetchAdminDataRef.current();
          }
          break;
        }
        case 'order_created': {
          const newOrder: Order | undefined = payload?.order;
          const buyer: User | undefined = payload?.user;
          const ordTxs: Transaction[] = [
            ...(payload?.transaction ? [payload.transaction] : []),
            ...(Array.isArray(payload?.transactions) ? payload.transactions : [])
          ].filter((t): t is Transaction => Boolean(t?.id));
          if (activeAdmin && newOrder?.id && !newOrder.sellerId) {
            setAllOrders(prev => mergeOrdersList(prev, [newOrder], settledOrdersRef.current, true));
            if (ordTxs.length > 0) {
              setAllTransactions(prev => mergeTransactionsList(prev, ordTxs, true));
            }
            setAdminStats(prev => {
              if (!prev) return prev;
              const paidAmt = Number(newOrder.paidAmount ?? newOrder.productPrice ?? 0);
              return {
                ...prev,
                totalOrdersCount: (prev.totalOrdersCount || 0) + 1,
                pendingOrdersCount:
                  newOrder.status === 'processing'
                    ? (prev.pendingOrdersCount || 0) + 1
                    : prev.pendingOrdersCount || 0,
                pendingOrdersAmount:
                  newOrder.status === 'processing'
                    ? Number(((prev.pendingOrdersAmount || 0) + paidAmt).toFixed(2))
                    : prev.pendingOrdersAmount || 0
              };
            });
            if (buyer?.id) {
              setAllUsers(prev => mergeUsersList(prev, [buyer], true));
            }
            const paidAmt = Number(newOrder.paidAmount ?? newOrder.productPrice ?? 0);
            notify(
              `New Order: ${newOrder.productTitle} ($${paidAmt.toFixed(2)} USDT)`,
              'info'
            );
            fetchAdminDataRef.current();
          }
          if (activeUser && newOrder?.sellerId && activeUser.id === newOrder.sellerId && activeUser.isVerified) {
            setSellerOrders(prev => {
              if (prev.some(o => o.id === newOrder.id)) return prev;
              return [newOrder, ...prev];
            });
            notify(
              `New Order Received: ${newOrder.productTitle} ($${Number(newOrder.paidAmount ?? newOrder.productPrice).toFixed(2)} USDT held)`,
              'info'
            );
            fetchUserDataRef.current(activeUser.id);
          }
          fetchProductsRef.current();
          if (activeUser && (!buyer || buyer.id === activeUser.id || activeUser.id === buyer.referredBy)) {
            if (ordTxs.length > 0) {
              const mine = ordTxs.filter(t => t.userId === activeUser.id);
              if (mine.length > 0) {
                setUserTransactions(prev => mergeTransactionsList(prev, mine, true));
              }
            }
            fetchUserDataRef.current(activeUser.id);
          }
          break;
        }
        case 'order_updated': {
          const updatedOrder: Order | undefined = payload?.order;
          const updatedBuyer: User | undefined = payload?.buyer;
          const targetBuyerId: string | undefined = payload?.buyerId || updatedOrder?.userId;
          const orderAction: 'complete' | 'cancel' | undefined = payload?.action;
          const ordTxs: Transaction[] = [
            ...(payload?.transaction ? [payload.transaction] : []),
            ...(Array.isArray(payload?.transactions) ? payload.transactions : [])
          ].filter((t): t is Transaction => Boolean(t?.id));
          if (activeAdmin && updatedOrder?.id && !updatedOrder.sellerId) {
            setAllOrders(prev => mergeOrdersList(prev, [updatedOrder], settledOrdersRef.current, true));
            if (ordTxs.length > 0) {
              setAllTransactions(prev => mergeTransactionsList(prev, ordTxs, true));
            }
            if (updatedBuyer?.id) {
              setAllUsers(prev => mergeUsersList(prev, [updatedBuyer], true));
            }
            fetchAdminDataRef.current();
          }
          if (activeUser && updatedOrder) {
            if (activeUser.id === targetBuyerId) {
              if (orderAction === 'complete') {
                notify(
                  `Order #${updatedOrder.id} ("${updatedOrder.productTitle}") marked successful by Admin!`,
                  'success'
                );
              } else if (orderAction === 'cancel') {
                const refunded = Number(updatedOrder.paidAmount ?? updatedOrder.productPrice ?? 0);
                notify(
                  `Order #${updatedOrder.id} cancelled by Admin. $${refunded.toFixed(2)} USDT refunded to your wallet.`,
                  'warning'
                );
              }
              setUserOrders(prev => mergeOrdersList(prev, [updatedOrder], settledOrdersRef.current, true));
              const mine = ordTxs.filter(t => t.userId === activeUser.id);
              if (mine.length > 0) {
                setUserTransactions(prev => mergeTransactionsList(prev, mine, true));
              }
              if (updatedBuyer?.id === activeUser.id) {
                applyUserStateUpdate(updatedBuyer);
              }
            }
            fetchUserDataRef.current(activeUser.id);
          }
          fetchProductsRef.current();
          break;
        }
        case 'seller_order_updated': {
          const { action, order, seller, buyer, buyerId } = payload || {};
          const ordTxs: Transaction[] = [
            ...(payload?.transaction ? [payload.transaction] : []),
            ...(Array.isArray(payload?.transactions) ? payload.transactions : [])
          ].filter((t): t is Transaction => Boolean(t?.id));
          if (activeAdmin && ordTxs.length > 0) {
            setAllTransactions(prev => mergeTransactionsList(prev, ordTxs, true));
          }
          if (activeUser && order) {
            if (activeUser.id === order.sellerId) {
              setSellerOrders(prev => prev.map(o => (o.id === order.id ? order : o)));
              const mine = ordTxs.filter(t => t.userId === activeUser.id);
              if (mine.length > 0) {
                setUserTransactions(prev => mergeTransactionsList(prev, mine, true));
              }
              if (seller) applyUserStateUpdate(seller);
              fetchUserDataRef.current(activeUser.id);
            }
            if (activeUser.id === (buyerId || order.userId)) {
              if (action === 'complete') {
                notify(
                  `Order #${order.id} ("${order.productTitle}") marked successful by seller!`,
                  'success'
                );
              } else if (action === 'cancel') {
                notify(
                  `Order #${order.id} cancelled by seller. $${Number(order.paidAmount ?? order.productPrice).toFixed(2)} USDT refunded to your wallet.`,
                  'warning'
                );
              }
              const mine = ordTxs.filter(t => t.userId === activeUser.id);
              if (mine.length > 0) {
                setUserTransactions(prev => mergeTransactionsList(prev, mine, true));
              }
              if (buyer) applyUserStateUpdate(buyer);
              fetchUserDataRef.current(activeUser.id);
            }
          }
          fetchProductsRef.current();
          break;
        }
        case 'audit_log': {
          if (payload?.id && activeAdmin) {
            setAuditLogs(prev => {
              if (prev.some(l => l.id === payload.id)) return prev;
              return [payload, ...prev.slice(0, 99)];
            });
          }
          break;
        }
        case 'notification_logged': {
          const notif: NotificationLog = payload;
          if (activeAdmin) {
            setAdminNotificationLogs(prev => {
              if (prev.some(n => n.id === notif.id)) return prev;
              return [notif, ...prev.slice(0, 199)];
            });
          }
          if (activeUser && notif.userId === activeUser.id) {
            setUserNotifications(prev => {
              if (prev.some(n => n.id === notif.id)) return prev;
              return [notif, ...prev.slice(0, 99)];
            });
          }
          break;
        }
        case 'push_notification': {
          const notif: NotificationLog = payload;
          if (activeUser && notif.userId === activeUser.id) {
            setUserNotifications(prev => {
              if (prev.some(n => n.id === notif.id)) return prev;
              return [notif, ...prev.slice(0, 99)];
            });
            setActivePushBanner(notif);
            notify(`${notif.title} — ${notif.message}`, 'info');

            if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
              if (!isCapacitorNative() && 'serviceWorker' in navigator) {
                navigator.serviceWorker.ready
                  .then((reg) => {
                    reg.showNotification(notif.title, {
                      body: notif.message,
                      tag: notif.id,
                      data: { url: '/' }
                    });
                  })
                  .catch(() => {
                    try {
                      new Notification(notif.title, { body: notif.message, tag: notif.id });
                    } catch {
                      // ignore
                    }
                  });
              } else {
                try {
                  new Notification(notif.title, { body: notif.message, tag: notif.id });
                } catch {
                  // ignore
                }
              }
            }
          }
          break;
        }
      }
    };

    let eventSource: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let isDisposed = false;
    let retryAttempt = 0;
    let lastOpenedAt = 0;

    const events = [
      'user_status_changed',
      'user_verified_changed',
      'user_id_updated',
      'volume_vbadge_unlocked',
      'user_updated',
      'deposit_submitted',
      'deposit_updated',
      'withdrawal_submitted',
      'withdrawal_updated',
      'transaction_created',
      'transaction_updated',
      'product_updated',
      'task_updated',
      'product_comment_added',
      'product_comment_deleted',
      'settings_updated',
      'content_updated',
      'user_registered',
      'reward_claimed',
      'referral_bonus_earned',
      'referral_tracked',
      'referral_bound',
      'order_created',
      'order_updated',
      'seller_order_updated',
      'audit_log',
      'notification_logged',
      'push_notification'
    ];

    const verifyOnlineHealth = async (): Promise<boolean> => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return false;
      }
      try {
        const res = await apiFetch('/api/health', { cache: 'no-store' });
        return res.ok;
      } catch {
        return false;
      }
    };

    const connectSSE = () => {
      if (isDisposed) return;
      if (isCapacitorNative() && isUsingLocalNativeBackend()) {
        setRealtimeConnected(true);
        return;
      }
      if (eventSource) {
        eventSource.close();
        eventSource = null;
      }

      try {
        const remoteBase = getRemoteApiBaseUrl();
        const eventsUrl = remoteBase ? `${remoteBase}/api/events` : '/api/events';
        const es = new EventSource(eventsUrl);
        eventSource = es;

        es.onopen = () => {
          const isReconnect = retryAttempt > 0;
          lastOpenedAt = Date.now();
          retryAttempt = 0;
          setRealtimeConnected(true);
          if (isReconnect) {
            refreshAllDataRef.current();
          }
        };

        es.addEventListener('connected', () => {
          setRealtimeConnected(true);
        });

        events.forEach((evtName) => {
          es.addEventListener(evtName, (e: MessageEvent) => {
            try {
              dispatchEventPayload(evtName, JSON.parse(e.data));
            } catch {
              // ignore malformed event payload
            }
          });
        });

        es.onerror = () => {
          if (isCapacitorNative() && isUsingLocalNativeBackend()) {
            setRealtimeConnected(true);
            es.close();
            return;
          }

          // Serverless platforms (e.g. Vercel) close long-lived SSE sockets after ~25-30s;
          // confirm real reachability with /api/health before showing offline state.
          void verifyOnlineHealth().then((healthy) => {
            if (isDisposed) return;
            setRealtimeConnected(healthy);
          });

          if (es.readyState === EventSource.CLOSED && !isDisposed) {
            const stayedOpenShort = lastOpenedAt > 0 && Date.now() - lastOpenedAt < 35000;
            const delayMs = stayedOpenShort
              ? Math.min(25000, 4000 * Math.pow(1.5, retryAttempt))
              : Math.min(15000, 1500 * Math.pow(2, retryAttempt));
            retryAttempt += 1;
            if (reconnectTimer) clearTimeout(reconnectTimer);
            reconnectTimer = setTimeout(async () => {
              if (isCapacitorNative()) {
                await probeOnlineApiBaseUrl().catch(() => {});
              }
              connectSSE();
            }, delayMs);
          }
        };
      } catch (e) {
        console.error('SSE initialization error:', e);
        if (!isDisposed) {
          const delayMs = Math.min(15000, 1500 * Math.pow(2, retryAttempt));
          retryAttempt += 1;
          reconnectTimer = setTimeout(connectSSE, delayMs);
        }
      }
    };

    connectSSE();

    const handleLocalEvent = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.event) {
        dispatchEventPayload(detail.event, detail.data);
      }
    };

    const handleTransportMode = (e: Event) => {
      const mode = (e as CustomEvent)?.detail?.mode;
      if (mode === 'local-fallback') {
        setRealtimeConnected(true);
      }
    };

    const handleVisibilityOrOnline = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      refreshAllDataRef.current();
      if (!eventSource || eventSource.readyState === EventSource.CLOSED) {
        connectSSE();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleVisibilityOrOnline);
      window.addEventListener('ceg-local-event', handleLocalEvent);
      window.addEventListener('ceg-transport-mode', handleTransportMode);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    }

    return () => {
      isDisposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleVisibilityOrOnline);
        window.removeEventListener('ceg-local-event', handleLocalEvent);
        window.removeEventListener('ceg-transport-mode', handleTransportMode);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      }
      if (eventSource) {
        eventSource.close();
      }
    };
  }, []);

  // Continuous real-time sync polling across Web, Vercel serverless, and APK (banners, videos, products, settings, feed, user & admin)
  useEffect(() => {
    const intervalMs = isAdmin && adminToken ? 3000 : 4000;
    let tickCount = 0;
    let isTicking = false;
    const timer = setInterval(async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      if (isTicking) return;
      isTicking = true;
      tickCount += 1;
      try {
        await Promise.all([
          fetchPublicData(),
          fetchProducts(),
          fetchPublicFeed(),
          ...(tickCount % 2 === 0 ? [fetchProductComments(), fetchVerifiedAgents()] : []),
          ...(currentUser?.id ? [fetchUserData(currentUser.id)] : []),
          ...(isAdmin && adminToken ? [fetchAdminData(adminToken, adminUserId)] : [])
        ]);
      } finally {
        isTicking = false;
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [
    currentUser?.id,
    isAdmin,
    adminToken,
    adminUserId,
    fetchPublicData,
    fetchProducts,
    fetchProductComments,
    fetchVerifiedAgents,
    fetchUserData,
    fetchAdminData,
    fetchPublicFeed
  ]);

  // Firestore real-time cloud sync for storefront (products, banners, videos, settings)
  useEffect(() => {
    const unsubscribe = subscribeFirestorePublicSync({
      onProducts: (fsProducts) => {
        if (!fsProducts.length) return;
        setProducts((prev) => {
          const prevMap = new Map(prev.map((p) => [p.id, p]));
          const nextMap = new Map(prev.map((p) => [p.id, p]));
          const expressLoadedAt = lastExpressProductsAtRef.current;

          for (const fp of fsProducts) {
            if (!fp?.id || deletedProductIdsRef.current.has(fp.id)) {
              continue;
            }
            const existing = prevMap.get(fp.id);
            const fsTime = getProductSyncTime(fp);
            if (!existing) {
              // Avoid resurrecting products removed by Express before Firestore catches up
              if (expressLoadedAt === 0 || fsTime >= expressLoadedAt - 5000) {
                nextMap.set(fp.id, fp);
              }
              continue;
            }
            const exTime = getProductSyncTime(existing);
            // Only overwrite existing product if Firestore snapshot is strictly newer
            if (fsTime > exTime + 1000) {
              nextMap.set(fp.id, {
                ...existing,
                ...fp,
                images: fp.images,
                video: fp.video,
                originalPrice: fp.originalPrice,
                deliveryCharge: fp.deliveryCharge,
                customOptions: existing.customOptions,
                features: existing.features,
                sellerId: existing.sellerId,
                sellerName: existing.sellerName,
                sellerVerified: existing.sellerVerified
              });
            }
          }
          return Array.from(nextMap.values());
        });
      },
      onBanners: (fsBanners) => {
        if (!fsBanners.length) return;
        const now = Date.now();
        if (bannerOverrideRef.current && bannerOverrideRef.current.expiresAt > now) {
          return;
        }
        if (lastExpressPublicAtRef.current > 0 && now - lastExpressPublicAtRef.current < 15000) {
          return;
        }
        if (!cloudConfiguredRef.current) {
          bannerOverrideRef.current = {
            items: fsBanners,
            expiresAt: now + 5 * 60 * 1000
          };
        }
        setBanners(fsBanners);
      },
      onVideos: (fsVideos) => {
        if (!fsVideos.length) return;
        const now = Date.now();
        if (videoOverrideRef.current && videoOverrideRef.current.expiresAt > now) {
          return;
        }
        if (lastExpressPublicAtRef.current > 0 && now - lastExpressPublicAtRef.current < 15000) {
          return;
        }
        if (!cloudConfiguredRef.current) {
          videoOverrideRef.current = {
            items: fsVideos,
            expiresAt: now + 5 * 60 * 1000
          };
        }
        setVideoBanners(fsVideos);
      },
      onSettings: (patch) => {
        const now = Date.now();
        if (settingsOverrideRef.current && settingsOverrideRef.current.expiresAt > now) {
          return;
        }
        if (lastExpressPublicAtRef.current > 0 && now - lastExpressPublicAtRef.current < 15000) {
          return;
        }
        setSettings((prev) => {
          if (!prev) return prev;
          const merged = { ...prev, ...patch };
          if (!cloudConfiguredRef.current) {
            settingsOverrideRef.current = {
              item: merged,
              expiresAt: now + 5 * 60 * 1000
            };
          }
          return merged;
        });
      }
    });
    return () => unsubscribe();
  }, []);

  // Firestore real-time user deposit, withdrawal & wallet sync for verified Firebase users
  useEffect(() => {
    if (!firebaseUser?.uid || !firebaseUser.emailVerified) return;
    const unsubscribe = subscribeFirestoreUserActivity(firebaseUser, currentUser?.id || '', {
      onDeposits: (fsDeps) => {
        if (!fsDeps.length) return;
        setUserDeposits((prev) =>
          mergeDepositsList(prev, fsDeps, settledDepositsRef.current, true)
        );
      },
      onWithdrawals: (fsWths) => {
        if (!fsWths.length) return;
        setUserWithdrawals((prev) =>
          mergeWithdrawalsList(prev, fsWths, settledWithdrawalsRef.current, true)
        );
      },
      onOrders: (fsOrders) => {
        if (!fsOrders.length) return;
        setUserOrders((prev) =>
          mergeOrdersList(prev, fsOrders, settledOrdersRef.current, true)
        );
      },
      onTransactions: (fsTxs) => {
        if (!fsTxs.length) return;
        setUserTransactions((prev) => mergeTransactionsList(prev, fsTxs, true));
      },
      onWallet: (wallet: FirestoreUserWallet) => {
        const prev = latestUserStateRef.current;
        if (!prev) return;
        if (wallet.cegUserId && prev.id && wallet.cegUserId !== prev.id) return;
        const prevSeq = getUserStateSeq(prev) || 1;
        const walletSeq = Number.isFinite(Number(wallet.stateSeq)) ? Math.floor(Number(wallet.stateSeq)) : 0;
        if (walletSeq < prevSeq) return;

        const nextBalance = Math.max(0, Number(Number(wallet.balance || 0).toFixed(2)));
        const nextDeposited = Math.max(0, Number(Number(wallet.totalDeposited || 0).toFixed(2)));
        const nextWithdrawn = Math.max(0, Number(Number(wallet.totalWithdrawn || 0).toFixed(2)));
        const nextEarned = Math.max(0, Number(Number(wallet.totalEarned || 0).toFixed(2)));

        const changed =
          Number(prev.balance || 0) !== nextBalance ||
          Number(prev.totalDeposited || 0) !== nextDeposited ||
          Number(prev.totalWithdrawn || 0) !== nextWithdrawn ||
          Number(prev.totalEarned || 0) !== nextEarned ||
          walletSeq > prevSeq;
        if (!changed) return;

        const nextUser: User = {
          ...prev,
          balance: nextBalance,
          totalDeposited: nextDeposited,
          totalWithdrawn: nextWithdrawn,
          totalEarned: nextEarned,
          stateSeq: Math.max(prevSeq, walletSeq),
          stateAt: Date.now()
        };
        latestUserStateRef.current = nextUser;
        setCurrentUser(nextUser);
        persistUserSession(nextUser, walletSeq > prevSeq ? wallet.walletToken || undefined : undefined);
      }
    });
    return () => unsubscribe();
  }, [firebaseUser, currentUser?.id]);

  // Firestore real-time admin queue sync for verified Firebase admin
  useEffect(() => {
    if (
      !firebaseUser?.uid ||
      !firebaseUser.emailVerified ||
      !isFirebaseAdminEmail(firebaseUser.email) ||
      !isAdmin
    ) {
      return;
    }
    const unsubscribe = subscribeFirestoreAdminQueue(firebaseUser, {
      onDeposits: (fsDeps) => {
        if (!fsDeps.length) return;
        setAllDeposits((prev) => {
          const next = mergeDepositsList(prev, fsDeps, settledDepositsRef.current, true);
          const pendingDeps = next.filter((d) => d.status === 'pending');
          setAdminStats((stats) =>
            stats
              ? {
                  ...stats,
                  pendingDepositsCount: pendingDeps.length,
                  pendingDepositsAmount: Number(
                    pendingDeps.reduce((sum, d) => sum + Number(d.amount || 0), 0).toFixed(2)
                  ),
                  totalVolume: Number(
                    next
                      .filter((d) => d.status === 'approved')
                      .reduce((sum, d) => sum + Number(d.amount || 0), 0)
                      .toFixed(2)
                  )
                }
              : stats
          );
          return next;
        });
      },
      onWithdrawals: (fsWths) => {
        if (!fsWths.length) return;
        setAllWithdrawals((prev) => {
          const next = mergeWithdrawalsList(prev, fsWths, settledWithdrawalsRef.current, true);
          const pendingWths = next.filter((w) => w.status === 'pending');
          setAdminStats((stats) =>
            stats
              ? {
                  ...stats,
                  pendingWithdrawalsCount: pendingWths.length,
                  pendingWithdrawalsAmount: Number(
                    pendingWths.reduce((sum, w) => sum + Number(w.amount || 0), 0).toFixed(2)
                  )
                }
              : stats
          );
          return next;
        });
      },
      onOrders: (fsOrders) => {
        if (!fsOrders.length) return;
        setAllOrders((prev) => mergeOrdersList(prev, fsOrders, settledOrdersRef.current, true));
      },
      onTransactions: (fsTxs) => {
        if (!fsTxs.length) return;
        setAllTransactions((prev) => mergeTransactionsList(prev, fsTxs, true));
      },
      onWallets: (fsWallets) => {
        if (!fsWallets.length) return;
        const walletByCeg = new Map(
          fsWallets.filter((w) => w.cegUserId).map((w) => [w.cegUserId, w])
        );
        setAllUsers((prev) =>
          prev.map((u) => {
            const w = walletByCeg.get(u.id);
            if (!w) return u;
            const prevSeq = getUserStateSeq(u) || 1;
            const wSeq = Number.isFinite(Number(w.stateSeq)) ? Math.floor(Number(w.stateSeq)) : 0;
            if (wSeq < prevSeq) return u;
            return {
              ...u,
              balance: Math.max(0, Number(Number(w.balance || 0).toFixed(2))),
              totalDeposited: Math.max(0, Number(Number(w.totalDeposited || 0).toFixed(2))),
              totalWithdrawn: Math.max(0, Number(Number(w.totalWithdrawn || 0).toFixed(2))),
              totalEarned: Math.max(0, Number(Number(w.totalEarned || 0).toFixed(2))),
              stateSeq: Math.max(prevSeq, wSeq),
              stateAt: Date.now()
            };
          })
        );
      }
    });
    return () => unsubscribe();
  }, [firebaseUser, isAdmin]);

  // Auth Operations
  const loginUser = async (email: string, password?: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data.user) {
        const errMsg = data.error || 'Invalid email or password.';
        addToast(errMsg, 'error');
        return { success: false, error: errMsg };
      }
      applyUserStateUpdate(data.user, data.userSessionToken, { force: true });
      await fetchUserData(data.user.id).catch(() => {});
      addToast(`Welcome back, ${data.user.name}!`, 'success');
      return { success: true };
    } catch (err: any) {
      const errMsg = err?.message || 'Sign in failed';
      addToast(errMsg, 'error');
      return { success: false, error: errMsg };
    }
  };

  const clearPendingReferral = () => {
    setPendingReferralCode(null);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('ceg_pending_ref');
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('ref') || url.searchParams.has('invite')) {
          url.searchParams.delete('ref');
          url.searchParams.delete('invite');
          window.history.replaceState({}, '', url.pathname + (url.search || ''));
        }
      } catch {
        // ignore URL manipulation on non-standard schemes
      }
    }
  };

  const openReferralLanding = useCallback(
    (code?: string) => {
      const target = normalizeReferralCodeInput(code || currentUser?.referralCode || pendingReferralCode || '');
      if (!target) return;
      setReferralLandingCode(target);
    },
    [currentUser?.referralCode, pendingReferralCode]
  );

  const closeReferralLanding = useCallback(
    (openAuth = false) => {
      const activeCode = referralLandingCode;
      setReferralLandingCode(null);
      if (activeCode) {
        setPendingReferralCode(activeCode);
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem('ceg_pending_ref', activeCode);
            if (/^\/(?:invite|r|ref)\//i.test(window.location.pathname)) {
              window.history.replaceState({}, '', `/?ref=${encodeURIComponent(activeCode)}`);
            }
          } catch {
            // ignore storage/history errors
          }
        }
      }
      if (openAuth) {
        setIsAuthModalOpen(true);
      }
    },
    [referralLandingCode]
  );

  const trackReferralEvent = useCallback(
    async (
      referralCode: string,
      eventType: 'click' | 'apk_download',
      source?: string
    ): Promise<ReferralTrackingStats | null> => {
      const cleanCode = normalizeReferralCodeInput(referralCode);
      if (!cleanCode) return null;
      try {
        const res = await apiFetch('/api/referrals/track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            referralCode: cleanCode,
            eventType,
            source: source || 'referral_landing'
          })
        });
        const data = await parseJsonSafe(res);
        const nextTracking = data?.tracking || data?.stats;
        if (res.ok && nextTracking) {
          if (currentUser && currentUser.id === data.referrerId) {
            setReferralData(prev => (prev ? { ...prev, tracking: nextTracking } : prev));
          }
          return nextTracking as ReferralTrackingStats;
        }
      } catch {
        // non-blocking telemetry failure
      }
      return null;
    },
    [currentUser]
  );

  const applyReferralCode = useCallback(
    async (rawCode: string): Promise<{ success: boolean; error?: string; referrerName?: string }> => {
      if (!currentUser) {
        setIsAuthModalOpen(true);
        return { success: false, error: 'Please sign in first to apply a referral code.' };
      }
      const cleanCode = normalizeReferralCodeInput(rawCode);
      if (!cleanCode || cleanCode.length < 3) {
        return { success: false, error: 'Please enter a valid referral code or invitation link.' };
      }
      try {
        const res = await apiFetch('/api/referrals/apply', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: currentUser.id,
            referralCode: cleanCode
          })
        });
        const data = await parseJsonSafe(res);
        if (!res.ok) {
          return { success: false, error: data?.error || 'Could not link referral code.' };
        }
        if (data.user) {
          applyUserStateUpdate(data.user, data.userSessionToken);
        }
        clearPendingReferral();
        await fetchUserData(currentUser.id);
        addToast(
          data.referrerName
            ? `Referral partner ${data.referrerName} linked successfully!`
            : 'Referral code linked successfully!',
          'success'
        );
        return { success: true, referrerName: data.referrerName };
      } catch (err: any) {
        return { success: false, error: err?.message || 'Unable to connect right now. Please try again.' };
      }
    },
    [currentUser, fetchUserData, addToast, applyUserStateUpdate]
  );

  const loadMoreReferrals = useCallback(async (): Promise<boolean> => {
    if (!currentUser || !referralData?.hasMore) return false;
    try {
      const offset = referralData.history?.length || 0;
      const res = await apiFetch(
        `/api/referrals/${encodeURIComponent(currentUser.id)}?limit=100&offset=${offset}`
      );
      if (!res.ok) return false;
      const data = await parseJsonSafe(res);
      const nextItems = Array.isArray(data?.history) ? data.history : [];
      setReferralData(prev => {
        if (!prev) return prev;
        const existingIds = new Set((prev.history || []).map((h: any) => h.referredUserId));
        const merged = [
          ...(prev.history || []),
          ...nextItems.filter((item: any) => !existingIds.has(item.referredUserId))
        ];
        return {
          ...prev,
          referralCount: data.referralCount ?? prev.referralCount,
          totalRecords: data.totalRecords ?? data.referralCount ?? prev.totalRecords,
          hasMore: Boolean(data.hasMore),
          tracking: data.tracking || prev.tracking,
          history: merged
        };
      });
      return true;
    } catch {
      return false;
    }
  }, [currentUser, referralData]);

  const googleSignIn = async (userData: {
    email: string;
    name: string;
    googleId?: string;
    avatar?: string;
    referralCode?: string;
  }): Promise<{ success: boolean; user?: User; error?: string }> => {
    try {
      const res = await apiFetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...userData,
          referralCode: undefined
        })
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data.user) {
        const errMsg = data.error || 'Google Sign-In failed';
        addToast(errMsg, 'error');
        return { success: false, error: errMsg };
      }
      clearPendingReferral();
      applyUserStateUpdate(data.user, data.userSessionToken, { force: true });
      await Promise.all([
        fetchUserData(data.user.id).catch(() => {}),
        fetchDemoUsers().catch(() => {})
      ]);
      addToast(`Connected with Google as ${data.user.name}`, 'success');
      return { success: true, user: data.user };
    } catch (err: any) {
      const errMsg = err?.message || 'Google Sign-In error';
      addToast(errMsg, 'error');
      return { success: false, error: errMsg };
    }
  };

  const signInWithGooglePopup = async (): Promise<{
    success: boolean;
    error?: string;
    cancelled?: boolean;
    fallbackToPicker?: boolean;
  }> => {
    if (isCapacitorNative()) {
      return { success: false, fallbackToPicker: true };
    }
    try {
      const credential = await signInWithPopup(firebaseAuth, googleAuthProvider);
      const fbUser = credential.user;
      const email = String(fbUser.email || '').trim().toLowerCase();
      if (!email) {
        return { success: false, error: 'Google account did not return an email address.' };
      }
      const displayName = String(fbUser.displayName || email.split('@')[0]).trim();
      const res = await googleSignIn({
        email,
        name: displayName,
        googleId: fbUser.uid,
        avatar: fbUser.photoURL || undefined
      });
      if (!res.success || !res.user) {
        return { success: false, error: res.error || 'Google Sign-In failed' };
      }
      syncFirebaseUserToFirestore(fbUser, res.user.id, res.user.country).catch((err) => {
        console.warn('[Firestore Profile Sync]:', err?.message || err);
      });
      return { success: true };
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return { success: false, cancelled: true };
      }
      if (
        code === 'auth/unauthorized-domain' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/popup-blocked'
      ) {
        return {
          success: false,
          fallbackToPicker: true,
          error: err?.message || 'Google popup sign-in unavailable in this browser context.'
        };
      }
      const errMsg = err?.message || 'Google Sign-In failed';
      addToast(errMsg, 'error');
      return { success: false, error: errMsg };
    }
  };

  const registerUser = async (data: {
    name: string;
    email: string;
    password?: string;
    referralCode?: string;
  }): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await apiFetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...data,
          referralCode: undefined
        })
      });
      const result = await parseJsonSafe(res);
      if (!res.ok || !result.user) {
        const errMsg = result.error || 'Registration failed';
        addToast(errMsg, 'error');
        return { success: false, error: errMsg };
      }
      clearPendingReferral();
      applyUserStateUpdate(result.user, result.userSessionToken, { force: true });
      await Promise.all([
        fetchUserData(result.user.id).catch(() => {}),
        fetchDemoUsers().catch(() => {})
      ]);
      addToast('Account created successfully!', 'success');
      return { success: true };
    } catch (err: any) {
      const errMsg = err?.message || 'Registration failed';
      addToast(errMsg, 'error');
      return { success: false, error: errMsg };
    }
  };

  const logoutUser = () => {
    latestUserStateRef.current = null;
    persistUserSession(null);
    persistAdminSession(null);
    setCurrentUser(null);
    setIsProfileAdminOpen(false);
    setIsAdmin(false);
    setAdminToken(null);
    setAdminUserId(null);
    setUserOrders([]);
    setSellerOrders([]);
    setUserDeposits([]);
    setUserWithdrawals([]);
    setUserTransactions([]);
    setUserNotifications([]);
    setReferralData(null);
    signOut(firebaseAuth).catch(() => {});
    addToast('Logged out successfully', 'info');
  };

  const adminLogin = async (password: string, email: string = ''): Promise<boolean> => {
    const explicitIdentifier = String(email || '').trim();
    const identifier =
      explicitIdentifier ||
      (currentUser?.isVerified ? String(currentUser.name || currentUser.email || '').trim() : '');
    if (!identifier || !password) {
      addToast('Please enter your verified username/email and password.', 'error');
      return false;
    }
    try {
      const res = await apiFetch('/api/auth/admin-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: identifier,
          username: identifier,
          password,
          ...(!explicitIdentifier && currentUser?.isVerified && currentUser?.id ? { userId: currentUser.id } : {})
        })
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data.token) {
        addToast(data.error || 'Incorrect verified username or password!', 'error');
        return false;
      }
      const resolvedUser: User | null = data.user || currentUser;
      if (!resolvedUser || !resolvedUser.isVerified) {
        addToast('Only verified accounts can access the Admin Panel.', 'error');
        return false;
      }
      if (data.user) {
        applyUserStateUpdate(data.user, data.userSessionToken, { force: true });
        await fetchUserData(data.user.id);
      }
      isAdminRef.current = true;
      adminTokenRef.current = data.token;
      adminUserIdRef.current = resolvedUser.id;
      persistAdminSession({
        token: data.token,
        userId: resolvedUser.id,
        isOpen: isProfileAdminOpen
      });
      setAdminUserId(resolvedUser.id);
      setAdminToken(data.token);
      setIsAdmin(true);
      await fetchAdminData(data.token, resolvedUser.id);
      addToast('Admin authentication successful!', 'success');
      return true;
    } catch (err: any) {
      addToast(err.message || 'Admin login failed', 'error');
      return false;
    }
  };

  const adminLogout = () => {
    if (adminToken) {
      apiFetch('/api/auth/admin-logout', {
        method: 'POST',
        headers: getAdminHeaders(adminToken)
      }).catch(() => {});
    }
    persistAdminSession(null);
    setIsAdmin(false);
    setAdminToken(null);
    setAdminUserId(null);
    setAdminStats(null);
    setAllUsers([]);
    setAllDeposits([]);
    setAllWithdrawals([]);
    setAllOrders([]);
    setAllTransactions([]);
    setAuditLogs([]);
    setAdminNotificationLogs([]);
    addToast('Admin session logged out.', 'info');
  };

  const changeAdminPassword = async (
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await apiFetch('/api/admin/change-password', {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({ currentPassword, newPassword })
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        addToast(data.error || 'Failed to change password', 'error');
        return { success: false, error: data.error };
      }
      const activeAdmId = adminUserId || (currentUser?.isVerified ? currentUser.id : undefined);
      if (data.token) {
        setAdminToken(data.token);
        if (activeAdmId) {
          persistAdminSession({
            token: data.token,
            userId: activeAdmId,
            isOpen: isProfileAdminOpen
          });
        }
      }
      addToast('Admin password updated successfully!', 'success');
      await fetchAdminData(data.token, activeAdmId);
      return { success: true };
    } catch (e: any) {
      addToast(e.message || 'Password update error', 'error');
      return { success: false, error: e.message };
    }
  };

  const switchDemoUser = async (userId: string) => {
    try {
      const res = await apiFetch(`/api/user/${userId}`);
      if (res.ok) {
        const data = await parseJsonSafe(res);
        if (data.user) {
          setUserOrders([]);
          setUserDeposits([]);
          setUserWithdrawals([]);
          setUserTransactions([]);
          applyUserStateUpdate(data.user, data.userSessionToken, { force: true });
          await fetchUserData(data.user.id);
          addToast(`Switched active user to: ${data.user.name} (${data.user.id})`, 'info');
        }
      }
    } catch (e) {
      addToast('Failed to switch user', 'error');
    }
  };

  // Mobile User Actions
  const buyProduct = async (
    productId: string,
    options: {
      paymentMode: OrderPaymentMode;
      shippingInfo: OrderShippingInfo;
      quantity?: number;
      selectedOptions?: Record<string, string>;
      clientRequestId?: string;
    }
  ) => {
    if (!currentUser) {
      setIsAuthModalOpen(true);
      return { success: false, error: 'Please log in' };
    }
    try {
      const res = await apiFetch('/api/products/buy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: currentUser.id,
          productId,
          paymentMode: options.paymentMode,
          shippingInfo: options.shippingInfo,
          quantity: options.quantity ?? 1,
          selectedOptions: options.selectedOptions,
          ...(options.clientRequestId ? { clientRequestId: options.clientRequestId } : {})
        })
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || 'Order failed', 'error');
        return { success: false, error: data.error };
      }
      if (data?.user) {
        applyUserStateUpdate(data.user, data.userSessionToken);
        void syncUserWalletToFirestore(data.user, firebaseUser?.uid, data.userSessionToken);
      }
      if (data?.order) {
        setUserOrders((prev) => mergeOrdersList(prev, [data.order], settledOrdersRef.current, true));
        if (isAdmin && !data.order.sellerId) {
          setAllOrders((prev) => mergeOrdersList(prev, [data.order], settledOrdersRef.current, true));
        }
        void syncOrderToFirestore(data.order, firebaseUser?.uid);
      }
      if (data?.transaction?.id) {
        const tx = data.transaction as Transaction;
        setUserTransactions((prev) => mergeTransactionsList(prev, [tx], true));
        if (isAdmin) {
          setAllTransactions((prev) => mergeTransactionsList(prev, [tx], true));
        }
        void syncTransactionToFirestore(tx, firebaseUser?.uid);
      }
      await Promise.all([
        fetchUserData(currentUser.id),
        fetchProducts(),
        ...(isAdmin && adminToken ? [fetchAdminData(adminToken)] : [])
      ]);
      addToast('Order placed successfully! Thank you for shopping with us.', 'success');
      return { success: true };
    } catch (err: any) {
      addToast(err.message || 'Order error', 'error');
      return { success: false, error: err.message };
    }
  };

  const addProductComment = async (
    productId: string,
    comment: string,
    rating = 5
  ): Promise<{ success: boolean; error?: string; comment?: ProductComment }> => {
    if (!currentUser) {
      setIsAuthModalOpen(true);
      return { success: false, error: 'Please sign in to post a comment.' };
    }
    try {
      const res = await apiFetch(`/api/products/${encodeURIComponent(productId)}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: currentUser.id,
          comment,
          rating
        })
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data.comment) {
        const errMsg = data.error || 'Could not post comment';
        addToast(errMsg, 'error');
        return { success: false, error: errMsg };
      }
      const created = data.comment as ProductComment;
      setProductComments((prev) => {
        if (prev.some((c) => c.id === created.id)) return prev;
        return [created, ...prev];
      });
      addToast('Your comment has been published!', 'success');
      return { success: true, comment: created };
    } catch (err: any) {
      const errMsg = err?.message || 'Comment submission error';
      addToast(errMsg, 'error');
      return { success: false, error: errMsg };
    }
  };

  const deleteProductComment = async (commentId: string): Promise<boolean> => {
    try {
      const res = await apiFetch(`/api/admin/product-comments/${encodeURIComponent(commentId)}`, {
        method: 'DELETE',
        headers: getAdminHeaders()
      });
      if (res.ok) {
        setProductComments((prev) => prev.filter((c) => c.id !== commentId));
        addToast('Comment deleted.', 'info');
        return true;
      }
      return false;
    } catch (err: any) {
      addToast(err?.message || 'Could not delete comment', 'error');
      return false;
    }
  };

  const fetchSellerOrders = useCallback(async () => {
    if (!currentUser || !currentUser.isVerified) {
      setSellerOrders([]);
      return;
    }
    try {
      const res = await apiFetch(`/api/seller/orders/${encodeURIComponent(currentUser.id)}`, {
        headers: { 'x-user-id': currentUser.id }
      });
      if (res.ok) {
        const data = await parseJsonSafe(res);
        setSellerOrders(Array.isArray(data.orders) ? data.orders : []);
      }
    } catch {
      // ignore background fetch error
    }
  }, [currentUser]);

  const saveSellerProduct = async (
    productData: Omit<Partial<Product>, 'deliveryCharge' | 'originalPrice'> & {
      deliveryCharge?: number | null;
      originalPrice?: number | null;
    }
  ): Promise<{ success: boolean; error?: string; product?: Product }> => {
    if (!currentUser || !currentUser.isVerified) {
      return {
        success: false,
        error: language === 'bn'
          ? 'শুধুমাত্র V-ব্যাজ ভেরিফাইড ইউজাররা পণ্য বিক্রি করতে পারবেন।'
          : 'Only V-Badge verified users can list products.'
      };
    }
    try {
      const isEdit = Boolean(productData.id);
      const url = isEdit
        ? `/api/seller/products/${encodeURIComponent(String(productData.id))}`
        : '/api/seller/products';
      const res = await apiFetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id
        },
        body: JSON.stringify({ ...productData, sellerId: currentUser.id })
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data.product) {
        const errMsg = data.error || 'Could not save product';
        addToast(errMsg, 'error');
        return { success: false, error: errMsg };
      }
      deletedProductIdsRef.current.delete(data.product.id);
      lastExpressProductsAtRef.current = Date.now();
      setProducts((prev) => {
        const exists = prev.some((p) => p.id === data.product.id);
        return exists
          ? prev.map((p) => (p.id === data.product.id ? data.product : p))
          : [data.product, ...prev];
      });
      await fetchProducts();
      addToast(
        language === 'bn'
          ? (isEdit ? 'আপনার পণ্য আপডেট হয়েছে!' : 'নতুন পণ্য শপে যুক্ত হয়েছে!')
          : (isEdit ? 'Product updated successfully!' : 'Your product is now live in the store!'),
        'success'
      );
      return { success: true, product: data.product };
    } catch (e: any) {
      const errMsg = e?.message || 'Save seller product failed';
      addToast(errMsg, 'error');
      return { success: false, error: errMsg };
    }
  };

  const deleteSellerProduct = async (id: string): Promise<boolean> => {
    if (!currentUser || !currentUser.isVerified) return false;
    try {
      const res = await apiFetch(`/api/seller/products/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id
        },
        body: JSON.stringify({ sellerId: currentUser.id })
      });
      if (res.ok) {
        deletedProductIdsRef.current.add(id);
        lastExpressProductsAtRef.current = Date.now();
        setProducts((prev) => prev.filter((p) => p.id !== id));
        addToast(language === 'bn' ? 'পণ্য মুছে ফেলা হয়েছে।' : 'Product deleted from store.', 'info');
        await fetchProducts();
        return true;
      }
      const err = await parseJsonSafe(res);
      addToast(err.error || 'Could not delete product', 'error');
      return false;
    } catch (e: any) {
      addToast(e?.message || 'Delete product failed', 'error');
      return false;
    }
  };

  const resolveSellerOrder = async (
    orderId: string,
    action: 'complete' | 'cancel'
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || !currentUser.isVerified) {
      return {
        success: false,
        error: language === 'bn'
          ? 'শুধুমাত্র ভেরিফাইড বিক্রেতারা অর্ডার পরিচালনা করতে পারবেন।'
          : 'Only verified sellers can manage seller orders.'
      };
    }
    try {
      const res = await apiFetch(`/api/seller/orders/${encodeURIComponent(orderId)}/action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser.id
        },
        body: JSON.stringify({ sellerId: currentUser.id, action })
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        const errMsg = data.error || 'Action failed';
        addToast(errMsg, 'error');
        return { success: false, error: errMsg };
      }
      if (data.seller) {
        applyUserStateUpdate(data.seller, data.userSessionToken);
        void syncUserWalletToFirestore(data.seller, firebaseUser?.uid, data.userSessionToken);
      }
      if (data.transaction?.id) {
        const tx = data.transaction as Transaction;
        if (tx.userId === currentUser.id) {
          setUserTransactions((prev) => mergeTransactionsList(prev, [tx], true));
        }
        if (isAdmin) {
          setAllTransactions((prev) => mergeTransactionsList(prev, [tx], true));
        }
        void syncTransactionToFirestore(tx, tx.userId === currentUser.id ? firebaseUser?.uid : undefined);
      }
      await Promise.all([fetchSellerOrders(), fetchUserData(currentUser.id), fetchProducts()]);
      const paidVal = Number(data.order?.paidAmount ?? data.order?.productPrice ?? 0).toFixed(2);
      if (action === 'complete') {
        addToast(
          language === 'bn'
            ? `অর্ডার সফল হয়েছে! +$${paidVal} USDT আপনার ব্যালেন্সে যোগ হয়েছে।`
            : `Order completed! +$${paidVal} USDT credited to your balance.`,
          'success'
        );
      } else {
        addToast(
          language === 'bn'
            ? `অর্ডার বাতিল হয়েছে। $${paidVal} USDT ক্রেতার একাউন্টে ফেরত পাঠানো হয়েছে।`
            : `Order cancelled. $${paidVal} USDT refunded to buyer.`,
          'info'
        );
      }
      return { success: true };
    } catch (e: any) {
      const errMsg = e?.message || 'Order action error';
      addToast(errMsg, 'error');
      return { success: false, error: errMsg };
    }
  };

  const submitDeposit = async (amount: number, txHash: string, network?: string) => {
    if (!currentUser) {
      setIsAuthModalOpen(true);
      return { success: false, error: 'Please log in' };
    }
    try {
      const res = await apiFetch('/api/deposits/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentUser.id, amount, txHash, network })
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || 'Deposit submission failed', 'error');
        return { success: false, error: data.error };
      }
      if (data?.user) {
        applyUserStateUpdate(data.user, data.userSessionToken);
      }
      if (data?.deposit) {
        setUserDeposits((prev) =>
          mergeDepositsList(prev, [data.deposit], settledDepositsRef.current, true)
        );
        if (isAdmin) {
          setAllDeposits((prev) =>
            mergeDepositsList(prev, [data.deposit], settledDepositsRef.current, true)
          );
        }
        void syncDepositToFirestore(data.deposit, firebaseUser?.uid);
      }
      const depTxs: Transaction[] = [
        ...(data?.transaction ? [data.transaction] : []),
        ...(Array.isArray(data?.transactions) ? data.transactions : [])
      ].filter((t): t is Transaction => Boolean(t?.id));
      if (depTxs.length > 0) {
        setUserTransactions((prev) => mergeTransactionsList(prev, depTxs, true));
        if (isAdmin) {
          setAllTransactions((prev) => mergeTransactionsList(prev, depTxs, true));
        }
        depTxs.forEach((tx) => void syncTransactionToFirestore(tx, firebaseUser?.uid));
      }
      await Promise.all([
        fetchUserData(currentUser.id),
        fetchPublicFeed(),
        ...(isAdmin && adminToken ? [fetchAdminData(adminToken)] : [])
      ]);
      const depBdt = data.deposit?.amountBdt
        ? ` (৳${Number(data.deposit.amountBdt).toLocaleString()} BDT)`
        : '';
      addToast(
        `Deposit of $${Number(amount).toFixed(2)} USDT${depBdt} submitted! Admin will review shortly.`,
        'success'
      );
      return { success: true };
    } catch (err: any) {
      addToast(err.message || 'Deposit error', 'error');
      return { success: false, error: err.message };
    }
  };

  const submitWithdrawal = async (amount: number, toAddress: string, methodId?: string) => {
    if (!currentUser) {
      setIsAuthModalOpen(true);
      return { success: false, error: 'Please log in' };
    }
    try {
      const res = await apiFetch('/api/withdrawals/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentUser.id, amount, toAddress, methodId })
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        addToast(data.error || 'Withdrawal failed', 'error');
        return { success: false, error: data.error };
      }
      if (data?.user) {
        applyUserStateUpdate(data.user, data.userSessionToken);
        void syncUserWalletToFirestore(data.user, firebaseUser?.uid, data.userSessionToken);
      }
      if (data?.withdrawal) {
        setUserWithdrawals((prev) =>
          mergeWithdrawalsList(prev, [data.withdrawal], settledWithdrawalsRef.current, true)
        );
        if (isAdmin) {
          setAllWithdrawals((prev) => {
            const next = mergeWithdrawalsList(prev, [data.withdrawal], settledWithdrawalsRef.current, true);
            const pendingWths = next.filter((w) => w.status === 'pending');
            setAdminStats((stats) =>
              stats
                ? {
                    ...stats,
                    pendingWithdrawalsCount: pendingWths.length,
                    pendingWithdrawalsAmount: Number(
                      pendingWths.reduce((sum, w) => sum + Number(w.amount || 0), 0).toFixed(2)
                    )
                  }
                : stats
            );
            return next;
          });
        }
        void syncWithdrawalToFirestore(data.withdrawal, firebaseUser?.uid);
      }
      const wthTxs: Transaction[] = [
        ...(data?.transaction ? [data.transaction] : []),
        ...(Array.isArray(data?.transactions) ? data.transactions : [])
      ].filter((t): t is Transaction => Boolean(t?.id));
      if (wthTxs.length > 0) {
        setUserTransactions((prev) => mergeTransactionsList(prev, wthTxs, true));
        if (isAdmin) {
          setAllTransactions((prev) => mergeTransactionsList(prev, wthTxs, true));
        }
        wthTxs.forEach((tx) => void syncTransactionToFirestore(tx, firebaseUser?.uid));
      }
      await Promise.all([
        fetchUserData(currentUser.id),
        fetchPublicFeed(),
        ...(isAdmin && adminToken ? [fetchAdminData(adminToken, adminUserId || currentUser.id)] : [])
      ]);
      const label = data.withdrawal?.network || methodId || 'Mobile Banking';
      const amtText = data.withdrawal?.amountBdt
        ? `৳${Number(data.withdrawal.amountBdt).toFixed(0)} BDT`
        : `৳${Number(amount).toFixed(0)} BDT`;
      addToast(`Withdrawal of ${amtText} via ${label} submitted! Under Admin review.`, 'success');
      return { success: true };
    } catch (err: any) {
      addToast(err.message || 'Withdrawal error', 'error');
      return { success: false, error: err.message };
    }
  };

  const claimProductDailyReward = async (orderId: string) => {
    if (!currentUser) {
      setIsAuthModalOpen(true);
      return { success: false, error: 'Please log in' };
    }
    try {
      const res = await apiFetch(`/api/orders/${orderId}/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentUser.id })
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || 'Product daily claim failed', 'error');
        return { success: false, error: data.error };
      }
      if (data?.user) {
        applyUserStateUpdate(data.user, data.userSessionToken);
        void syncUserWalletToFirestore(data.user, firebaseUser?.uid, data.userSessionToken);
      }
      if (data?.order) {
        setUserOrders((prev) => mergeOrdersList(prev, [data.order], settledOrdersRef.current, true));
      }
      if (data?.transaction?.id) {
        const tx = data.transaction as Transaction;
        setUserTransactions((prev) => mergeTransactionsList(prev, [tx], true));
        if (isAdmin) {
          setAllTransactions((prev) => mergeTransactionsList(prev, [tx], true));
        }
        void syncTransactionToFirestore(tx, firebaseUser?.uid);
      }
      await fetchUserData(currentUser.id);
      await fetchDemoUsers();
      addToast(
        `Product daily income +$${Number(data.reward).toFixed(2)} USDT credited! (Day ${data.order?.daysClaimed}/${data.order?.durationDays})`,
        'success'
      );
      return { success: true, reward: data.reward };
    } catch (err: any) {
      addToast(err.message || 'Product claim error', 'error');
      return { success: false, error: err.message };
    }
  };

  const claimReward = async (taskId: string) => {
    if (!currentUser) {
      setIsAuthModalOpen(true);
      return { success: false, error: 'Please log in' };
    }
    try {
      const res = await apiFetch('/api/rewards/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentUser.id, taskId })
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || 'Claim failed', 'error');
        return { success: false, error: data.error };
      }
      if (data?.user) {
        applyUserStateUpdate(data.user, data.userSessionToken);
        void syncUserWalletToFirestore(data.user, firebaseUser?.uid, data.userSessionToken);
      }
      if (data?.transaction?.id) {
        const tx = data.transaction as Transaction;
        setUserTransactions((prev) => mergeTransactionsList(prev, [tx], true));
        if (isAdmin) {
          setAllTransactions((prev) => mergeTransactionsList(prev, [tx], true));
        }
        void syncTransactionToFirestore(tx, firebaseUser?.uid);
      }
      await fetchUserData(currentUser.id);
      await fetchDemoUsers();
      addToast(`🎉 Claimed +$${data.reward} USDT!`, 'success');
      return { success: true, reward: data.reward };
    } catch (err: any) {
      addToast(err.message || 'Claim error', 'error');
      return { success: false, error: err.message };
    }
  };

  const updateProfile = async (data: {
    name?: string;
    avatar?: string;
    country?: string;
    paymentBadges?: PaymentMethodBadge[];
    whatsappNumber?: string;
    telegramLink?: string;
  }): Promise<boolean> => {
    if (!currentUser) return false;
    try {
      const res = await apiFetch(`/api/user/${currentUser.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const json = await res.json();
        if (json.user) applyUserStateUpdate(json.user, json.userSessionToken);
        addToast('Profile updated successfully!', 'success');
        return true;
      } else {
        const err = await res.json();
        addToast(err.error || 'Failed to update profile', 'error');
        return false;
      }
    } catch (e: any) {
      addToast(e.message || 'Profile update error', 'error');
      return false;
    }
  };

  const updateNotificationSettings = async (data: {
    fcmToken?: string;
    pushSubscription?: Record<string, any> | null;
    notificationPrefs?: { pushEnabled: boolean };
  }): Promise<boolean> => {
    if (!currentUser) return false;
    try {
      const res = await apiFetch(`/api/user/${currentUser.id}/notifications`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const json = await res.json();
        if (json.user) applyUserStateUpdate(json.user, json.userSessionToken);
        addToast('Push notification settings saved!', 'success');
        return true;
      } else {
        const err = await res.json();
        addToast(err.error || 'Failed to save notification settings', 'error');
        return false;
      }
    } catch (e: any) {
      addToast(e.message || 'Notification settings error', 'error');
      return false;
    }
  };

  const dismissPushBanner = useCallback(() => {
    setActivePushBanner(null);
  }, []);

  const markNotificationsRead = useCallback(() => {
    setUserNotifications(prev => {
      const next = prev.map(n => ({ ...n, isRead: true }));
      if (typeof window !== 'undefined') {
        try {
          const existing = JSON.parse(localStorage.getItem('ceg_read_notif_ids') || '[]');
          const merged = new Set<string>(Array.isArray(existing) ? existing : []);
          next.forEach(n => merged.add(n.id));
          localStorage.setItem('ceg_read_notif_ids', JSON.stringify(Array.from(merged).slice(-200)));
        } catch {
          // ignore storage error
        }
      }
      return next;
    });
  }, []);

  const enableBrowserPush = async (): Promise<boolean> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPushPermission('unsupported');
      addToast('This browser does not support Web Push notifications. In-app live push is active.', 'info');
      return false;
    }

    try {
      const permission = await Notification.requestPermission();
      setPushPermission(permission);

      if (permission !== 'granted') {
        addToast('Browser notification permission was not granted. In-app live push remains active.', 'warning');
        return false;
      }

      if ('serviceWorker' in navigator) {
        try {
          await navigator.serviceWorker.register('/sw.js');
        } catch {
          // Service worker registration fallback
        }
      }

      setIsWebPushSubscribed(true);
      if (currentUser) {
        await updateNotificationSettings({ notificationPrefs: { pushEnabled: true } });
      } else {
        addToast('Real-time browser push notifications enabled!', 'success');
      }
      return true;
    } catch (e: any) {
      addToast(e?.message || 'Push permission failed', 'error');
      return false;
    }
  };

  const sendTestNotification = async (txType: 'deposit' | 'withdrawal' = 'deposit'): Promise<boolean> => {
    if (!currentUser) {
      setIsAuthModalOpen(true);
      return false;
    }
    try {
      const res = await apiFetch(`/api/user/${currentUser.id}/notifications/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: txType })
      });
      const json = await res.json();
      if (res.ok && json.log) {
        setUserNotifications(prev => {
          if (prev.some(n => n.id === json.log.id)) return prev;
          return [json.log, ...prev];
        });
        setActivePushBanner(json.log);
        addToast(
          `Test push alert sent! Status: ${json.log.pushStatus}`,
          'success'
        );
        return true;
      } else {
        addToast(json.error || 'Test notification failed', 'error');
        return false;
      }
    } catch (e: any) {
      addToast(e.message || 'Test notification error', 'error');
      return false;
    }
  };

  // Admin Actions
  const createVerifiedUser = async (data: {
    name: string;
    email: string;
    password: string;
    country?: string;
    customUserId?: string;
    isVerified?: boolean;
  }): Promise<{ success: boolean; error?: string; user?: User }> => {
    try {
      const res = await apiFetch('/api/admin/users/create-verified', {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify(data)
      });
      const json = await parseJsonSafe(res);
      if (!res.ok || !json.user) {
        const errMsg = json?.error || 'Could not create verified user account';
        addToast(errMsg, 'error');
        return { success: false, error: errMsg };
      }
      const createdUser = json.user as User;
      setAllUsers((prev) => {
        if (prev.some((u) => u.id === createdUser.id)) return prev;
        return [createdUser, ...prev];
      });
      addToast(
        `${createdUser.isVerified ? 'Verified account' : 'Account'} created for ${createdUser.email} (${createdUser.id})!`,
        'success'
      );
      await Promise.all([fetchAdminData(), fetchVerifiedAgents(), fetchDemoUsers()]);
      return { success: true, user: createdUser };
    } catch (e: any) {
      const errMsg = e?.message || 'Create verified account failed';
      addToast(errMsg, 'error');
      return { success: false, error: errMsg };
    }
  };

  const toggleUserVerified = async (userId: string, isVerified: boolean) => {
    try {
      const res = await apiFetch(`/api/admin/users/${userId}/verify`, {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({ isVerified })
      });
      if (res.ok) {
        await res.json();
        addToast(
          `User ${userId} status: ${isVerified ? 'VERIFIED (Blue Badge Granted)' : 'UNVERIFIED (Badge Removed)'}`,
          'success'
        );
        await fetchAdminData();
      } else {
        const err = await res.json();
        addToast(err.error || 'Failed to update verification', 'error');
      }
    } catch (e: any) {
      addToast(e.message || 'Verification update error', 'error');
    }
  };

  const updateVerifiedUserId = async (currentUserId: string, newUserId: string): Promise<boolean> => {
    try {
      const res = await apiFetch(`/api/admin/users/${encodeURIComponent(currentUserId)}/id`, {
        method: 'PUT',
        headers: getAdminHeaders(),
        body: JSON.stringify({ newUserId })
      });
      const json = await res.json();
      if (res.ok && json.user) {
        const updatedUser = json.user as User;
        const effectiveAdminUserId =
          currentUser && currentUser.id === json.oldUserId ? updatedUser.id : currentUser?.id;
        const nextToken = typeof json.adminToken === 'string' && json.adminToken ? json.adminToken : adminToken;
        if (currentUser && currentUser.id === json.oldUserId) {
          applyUserStateUpdate(updatedUser, json.userSessionToken, { force: true });
          if (nextToken) {
            setAdminToken(nextToken);
            persistAdminSession({
              token: nextToken,
              userId: updatedUser.id,
              isOpen: isProfileAdminOpen
            });
          }
        }
        addToast(`Verified User ID updated: ${json.oldUserId} → ${updatedUser.id}`, 'success');
        await Promise.all([
          fetchDemoUsers(),
          fetchPublicFeed(),
          fetchAdminData(nextToken || undefined, effectiveAdminUserId)
        ]);
        return true;
      } else {
        addToast(json.error || 'Could not update User ID', 'error');
        return false;
      }
    } catch (e: any) {
      addToast(e.message || 'User ID update error', 'error');
      return false;
    }
  };

  const updateUserStatus = async (userId: string, status: 'active' | 'suspended' | 'banned', reason?: string) => {
    try {
      const res = await apiFetch(`/api/admin/users/${userId}/status`, {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({ status, reason })
      });
      if (res.ok) {
        addToast(`User ${userId} status set to ${status}`, 'success');
        await fetchAdminData();
      } else {
        const err = await res.json();
        addToast(err.error || 'Failed to update user status', 'error');
      }
    } catch (e: any) {
      addToast(e.message || 'Status update failed', 'error');
    }
  };

  const applySettledDepositState = useCallback(
    (deposit: DepositRequest, user?: User, targetToken?: string) => {
      settledDepositsRef.current.set(deposit.id, {
        item: deposit,
        expiresAt: Date.now() + 5 * 60 * 1000
      });
      setAllDeposits((prev) => {
        const next = mergeDepositsList(prev, [deposit], settledDepositsRef.current, true);
        const pendingDeps = next.filter((d) => d.status === 'pending');
        setAdminStats((stats) =>
          stats
            ? {
                ...stats,
                pendingDepositsCount: pendingDeps.length,
                pendingDepositsAmount: Number(
                  pendingDeps.reduce((sum, d) => sum + Number(d.amount || 0), 0).toFixed(2)
                ),
                totalVolume: Number(
                  next
                    .filter((d) => d.status === 'approved')
                    .reduce((sum, d) => sum + Number(d.amount || 0), 0)
                    .toFixed(2)
                )
              }
            : stats
        );
        return next;
      });
      if (user?.id) {
        setAllUsers((prev) => mergeUsersList(prev, [user], true));
        if (latestUserStateRef.current?.id === user.id) {
          applyUserStateUpdate(user, targetToken);
        }
      }
    },
    [applyUserStateUpdate]
  );

  const applySettledWithdrawalState = useCallback(
    (withdrawal: WithdrawalRequest, user?: User, targetToken?: string) => {
      settledWithdrawalsRef.current.set(withdrawal.id, {
        item: withdrawal,
        expiresAt: Date.now() + 5 * 60 * 1000
      });
      setAllWithdrawals((prev) => {
        const next = mergeWithdrawalsList(prev, [withdrawal], settledWithdrawalsRef.current, true);
        const pendingWths = next.filter((w) => w.status === 'pending');
        setAdminStats((stats) =>
          stats
            ? {
                ...stats,
                pendingWithdrawalsCount: pendingWths.length,
                pendingWithdrawalsAmount: Number(
                  pendingWths.reduce((sum, w) => sum + Number(w.amount || 0), 0).toFixed(2)
                )
              }
            : stats
        );
        return next;
      });
      if (user?.id) {
        setAllUsers((prev) => mergeUsersList(prev, [user], true));
        if (latestUserStateRef.current?.id === user.id) {
          applyUserStateUpdate(user, targetToken);
        }
      }
    },
    [applyUserStateUpdate]
  );

  const approveDeposit = async (id: string, notes?: string): Promise<boolean> => {
    const opKey = `dep:${id}`;
    if (inFlightAdminOpsRef.current.has(opKey)) return false;
    inFlightAdminOpsRef.current.add(opKey);
    try {
      const snapshot = allDeposits.find((d) => d.id === id);
      const userSnapshot = snapshot ? allUsers.find((u) => u.id === snapshot.userId) : undefined;
      const res = await apiFetch(`/api/admin/deposits/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({ notes, snapshot, userSnapshot })
      });
      const data = await parseJsonSafe(res).catch(() => ({}));
      const syncReturnedTransactions = (
        payload: any,
        ownerFirebaseUid?: string
      ) => {
        const txs: Transaction[] = [
          ...(payload?.transaction ? [payload.transaction] : []),
          ...(Array.isArray(payload?.transactions) ? payload.transactions : [])
        ].filter((t): t is Transaction => Boolean(t?.id));
        if (txs.length === 0) return;
        setAllTransactions((prev) => mergeTransactionsList(prev, txs, true));
        const activeUid = latestUserStateRef.current?.id;
        if (activeUid) {
          const mine = txs.filter((t) => t.userId === activeUid);
          if (mine.length > 0) {
            setUserTransactions((prev) => mergeTransactionsList(prev, mine, true));
          }
        }
        txs.forEach((tx) => void syncTransactionToFirestore(tx, ownerFirebaseUid));
      };

      if (res.ok && data?.deposit) {
        applySettledDepositState(data.deposit, data.user, data.targetUserSessionToken);
        syncReturnedTransactions(data, snapshot?.firebaseUid);
        void syncDepositToFirestore(data.deposit, snapshot?.firebaseUid);
        if (data?.user) {
          void syncUserWalletToFirestore(data.user, snapshot?.firebaseUid, data.targetUserSessionToken);
        }
        addToast(`Deposit #${id} approved! Balance credited.`, 'success');
        await Promise.all([fetchAdminData(), fetchPublicFeed()]);
        return true;
      }
      const errMsg = String(data?.error || 'Failed to approve deposit');
      const isAlreadySettled =
        res.status === 409 ||
        Boolean(data?.alreadyProcessed) ||
        /already\s+(approved|rejected)/i.test(errMsg);
      if (isAlreadySettled) {
        const fallbackStatus: 'approved' | 'rejected' =
          data?.currentStatus === 'rejected' || /rejected/i.test(errMsg) ? 'rejected' : 'approved';
        const settledDeposit: DepositRequest | undefined =
          data?.deposit ||
          (snapshot
            ? {
                ...snapshot,
                status: fallbackStatus,
                processedAt: snapshot.processedAt || new Date().toISOString()
              }
            : undefined);
        if (settledDeposit) {
          applySettledDepositState(settledDeposit, data?.user, data?.targetUserSessionToken);
          syncReturnedTransactions(data, snapshot?.firebaseUid);
          void syncDepositToFirestore(settledDeposit, snapshot?.firebaseUid);
        }
        if (data?.user) {
          void syncUserWalletToFirestore(data.user, snapshot?.firebaseUid, data?.targetUserSessionToken);
        }
        addToast(`Deposit #${id} is already ${fallbackStatus} — synced.`, 'info');
        await Promise.all([fetchAdminData(), fetchPublicFeed()]);
        return true;
      }
      addToast(errMsg, 'error');
      return false;
    } catch (e: any) {
      addToast(e.message || 'Approval failed', 'error');
      return false;
    } finally {
      inFlightAdminOpsRef.current.delete(opKey);
    }
  };

  const rejectDeposit = async (id: string, reason: string): Promise<boolean> => {
    const opKey = `dep:${id}`;
    if (inFlightAdminOpsRef.current.has(opKey)) return false;
    inFlightAdminOpsRef.current.add(opKey);
    try {
      const snapshot = allDeposits.find((d) => d.id === id);
      const userSnapshot = snapshot ? allUsers.find((u) => u.id === snapshot.userId) : undefined;
      const res = await apiFetch(`/api/admin/deposits/${encodeURIComponent(id)}/reject`, {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({ reason, snapshot, userSnapshot })
      });
      const data = await parseJsonSafe(res).catch(() => ({}));
      const rejTxs: Transaction[] = [
        ...(data?.transaction ? [data.transaction] : []),
        ...(Array.isArray(data?.transactions) ? data.transactions : [])
      ].filter((t): t is Transaction => Boolean(t?.id));
      if (res.ok && data?.deposit) {
        applySettledDepositState(data.deposit, data.user, data.targetUserSessionToken);
        if (rejTxs.length > 0) {
          setAllTransactions((prev) => mergeTransactionsList(prev, rejTxs, true));
          rejTxs.forEach((tx) => void syncTransactionToFirestore(tx, snapshot?.firebaseUid));
        }
        void syncDepositToFirestore(data.deposit, snapshot?.firebaseUid);
        addToast(`Deposit #${id} rejected.`, 'info');
        await fetchAdminData();
        return true;
      }
      const errMsg = String(data?.error || 'Failed to reject deposit');
      const isAlreadySettled =
        res.status === 409 ||
        Boolean(data?.alreadyProcessed) ||
        /already\s+(approved|rejected)/i.test(errMsg);
      if (isAlreadySettled) {
        const fallbackStatus: 'approved' | 'rejected' =
          data?.currentStatus === 'approved' || /approved/i.test(errMsg) ? 'approved' : 'rejected';
        const settledDeposit: DepositRequest | undefined =
          data?.deposit ||
          (snapshot
            ? {
                ...snapshot,
                status: fallbackStatus,
                processedAt: snapshot.processedAt || new Date().toISOString()
              }
            : undefined);
        if (settledDeposit) {
          applySettledDepositState(settledDeposit, data?.user, data?.targetUserSessionToken);
          if (rejTxs.length > 0) {
            setAllTransactions((prev) => mergeTransactionsList(prev, rejTxs, true));
            rejTxs.forEach((tx) => void syncTransactionToFirestore(tx, snapshot?.firebaseUid));
          }
          void syncDepositToFirestore(settledDeposit, snapshot?.firebaseUid);
        }
        addToast(`Deposit #${id} is already ${fallbackStatus} — synced.`, 'info');
        await fetchAdminData();
        return true;
      }
      addToast(errMsg, 'error');
      return false;
    } catch (e: any) {
      addToast(e.message || 'Rejection failed', 'error');
      return false;
    } finally {
      inFlightAdminOpsRef.current.delete(opKey);
    }
  };

  const approveWithdrawal = async (id: string, txHash?: string, notes?: string): Promise<boolean> => {
    const opKey = `wth:${id}`;
    if (inFlightAdminOpsRef.current.has(opKey)) return false;
    inFlightAdminOpsRef.current.add(opKey);
    try {
      const snapshot = allWithdrawals.find((w) => w.id === id);
      const userSnapshot = snapshot ? allUsers.find((u) => u.id === snapshot.userId) : undefined;
      const res = await apiFetch(`/api/admin/withdrawals/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({ txHash, notes, snapshot, userSnapshot })
      });
      const data = await parseJsonSafe(res).catch(() => ({}));
      const appWthTxs: Transaction[] = [
        ...(data?.transaction ? [data.transaction] : []),
        ...(Array.isArray(data?.transactions) ? data.transactions : [])
      ].filter((t): t is Transaction => Boolean(t?.id));
      if (res.ok && data?.withdrawal) {
        applySettledWithdrawalState(data.withdrawal, data.user, data.targetUserSessionToken);
        if (appWthTxs.length > 0) {
          setAllTransactions((prev) => mergeTransactionsList(prev, appWthTxs, true));
          appWthTxs.forEach((tx) => void syncTransactionToFirestore(tx, snapshot?.firebaseUid));
        }
        void syncWithdrawalToFirestore(data.withdrawal, snapshot?.firebaseUid);
        if (data?.user) {
          void syncUserWalletToFirestore(data.user, snapshot?.firebaseUid, data.targetUserSessionToken);
        }
        addToast(`Withdrawal #${id} approved and settled!`, 'success');
        await Promise.all([fetchAdminData(), fetchPublicFeed()]);
        return true;
      }
      const errMsg = String(data?.error || 'Failed to approve withdrawal');
      const isAlreadySettled =
        res.status === 409 ||
        Boolean(data?.alreadyProcessed) ||
        /already\s+(approved|rejected)/i.test(errMsg);
      if (isAlreadySettled) {
        const fallbackStatus: 'approved' | 'rejected' =
          data?.currentStatus === 'rejected' || /rejected/i.test(errMsg) ? 'rejected' : 'approved';
        const settledWth: WithdrawalRequest | undefined =
          data?.withdrawal ||
          (snapshot
            ? {
                ...snapshot,
                status: fallbackStatus,
                processedAt: snapshot.processedAt || new Date().toISOString()
              }
            : undefined);
        if (settledWth) {
          applySettledWithdrawalState(settledWth, data?.user, data?.targetUserSessionToken);
          if (appWthTxs.length > 0) {
            setAllTransactions((prev) => mergeTransactionsList(prev, appWthTxs, true));
            appWthTxs.forEach((tx) => void syncTransactionToFirestore(tx, snapshot?.firebaseUid));
          }
          void syncWithdrawalToFirestore(settledWth, snapshot?.firebaseUid);
        }
        if (data?.user) {
          void syncUserWalletToFirestore(data.user, snapshot?.firebaseUid, data?.targetUserSessionToken);
        }
        addToast(`Withdrawal #${id} is already ${fallbackStatus} — synced.`, 'info');
        await Promise.all([fetchAdminData(), fetchPublicFeed()]);
        return true;
      }
      addToast(errMsg, 'error');
      return false;
    } catch (e: any) {
      addToast(e.message || 'Approval failed', 'error');
      return false;
    } finally {
      inFlightAdminOpsRef.current.delete(opKey);
    }
  };

  const rejectWithdrawal = async (id: string, reason: string): Promise<boolean> => {
    const opKey = `wth:${id}`;
    if (inFlightAdminOpsRef.current.has(opKey)) return false;
    inFlightAdminOpsRef.current.add(opKey);
    try {
      const snapshot = allWithdrawals.find((w) => w.id === id);
      const userSnapshot = snapshot ? allUsers.find((u) => u.id === snapshot.userId) : undefined;
      const res = await apiFetch(`/api/admin/withdrawals/${encodeURIComponent(id)}/reject`, {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({ reason, snapshot, userSnapshot })
      });
      const data = await parseJsonSafe(res).catch(() => ({}));
      const rejWthTxs: Transaction[] = [
        ...(data?.transaction ? [data.transaction] : []),
        ...(Array.isArray(data?.transactions) ? data.transactions : [])
      ].filter((t): t is Transaction => Boolean(t?.id));
      if (res.ok && data?.withdrawal) {
        applySettledWithdrawalState(data.withdrawal, data.user, data.targetUserSessionToken);
        if (rejWthTxs.length > 0) {
          setAllTransactions((prev) => mergeTransactionsList(prev, rejWthTxs, true));
          const activeUid = latestUserStateRef.current?.id;
          if (activeUid) {
            const mine = rejWthTxs.filter((t) => t.userId === activeUid);
            if (mine.length > 0) {
              setUserTransactions((prev) => mergeTransactionsList(prev, mine, true));
            }
          }
          rejWthTxs.forEach((tx) => void syncTransactionToFirestore(tx, snapshot?.firebaseUid));
        }
        void syncWithdrawalToFirestore(data.withdrawal, snapshot?.firebaseUid);
        if (data?.user) {
          void syncUserWalletToFirestore(data.user, snapshot?.firebaseUid, data.targetUserSessionToken);
        }
        addToast(`Withdrawal #${id} rejected. Balance refunded to user.`, 'info');
        await fetchAdminData();
        return true;
      }
      const errMsg = String(data?.error || 'Failed to reject withdrawal');
      const isAlreadySettled =
        res.status === 409 ||
        Boolean(data?.alreadyProcessed) ||
        /already\s+(approved|rejected)/i.test(errMsg);
      if (isAlreadySettled) {
        const fallbackStatus: 'approved' | 'rejected' =
          data?.currentStatus === 'approved' || /approved/i.test(errMsg) ? 'approved' : 'rejected';
        const settledWth: WithdrawalRequest | undefined =
          data?.withdrawal ||
          (snapshot
            ? {
                ...snapshot,
                status: fallbackStatus,
                processedAt: snapshot.processedAt || new Date().toISOString()
              }
            : undefined);
        if (settledWth) {
          applySettledWithdrawalState(settledWth, data?.user, data?.targetUserSessionToken);
          if (rejWthTxs.length > 0) {
            setAllTransactions((prev) => mergeTransactionsList(prev, rejWthTxs, true));
            rejWthTxs.forEach((tx) => void syncTransactionToFirestore(tx, snapshot?.firebaseUid));
          }
          void syncWithdrawalToFirestore(settledWth, snapshot?.firebaseUid);
        }
        if (data?.user) {
          void syncUserWalletToFirestore(data.user, snapshot?.firebaseUid, data?.targetUserSessionToken);
        }
        addToast(`Withdrawal #${id} is already ${fallbackStatus} — synced.`, 'info');
        await fetchAdminData();
        return true;
      }
      addToast(errMsg, 'error');
      return false;
    } catch (e: any) {
      addToast(e.message || 'Rejection failed', 'error');
      return false;
    } finally {
      inFlightAdminOpsRef.current.delete(opKey);
    }
  };

  const resolveAdminOrder = async (
    orderId: string,
    action: 'complete' | 'cancel',
    reason?: string
  ): Promise<boolean> => {
    const opKey = `ord:${orderId}`;
    if (inFlightAdminOpsRef.current.has(opKey)) return false;
    inFlightAdminOpsRef.current.add(opKey);
    try {
      const snapshot = allOrders.find((o) => o.id === orderId);
      const userSnapshot = snapshot ? allUsers.find((u) => u.id === snapshot.userId) : undefined;
      const res = await apiFetch(`/api/admin/orders/${encodeURIComponent(orderId)}/action`, {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({ action, reason, snapshot, userSnapshot })
      });
      const data = await parseJsonSafe(res).catch(() => ({}));
      if (res.ok) {
        if (data?.order) {
          settledOrdersRef.current.set(data.order.id, {
            item: data.order,
            expiresAt: Date.now() + 5 * 60 * 1000
          });
          setAllOrders((prev) => mergeOrdersList(prev, [data.order], settledOrdersRef.current, true));
          void syncOrderToFirestore(data.order, snapshot?.firebaseUid);
        }
        const ordTxs: Transaction[] = [
          ...(data?.transaction ? [data.transaction] : []),
          ...(Array.isArray(data?.transactions) ? data.transactions : [])
        ].filter((t): t is Transaction => Boolean(t?.id));
        if (ordTxs.length > 0) {
          setAllTransactions((prev) => mergeTransactionsList(prev, ordTxs, true));
          const activeUid = latestUserStateRef.current?.id;
          if (activeUid) {
            const mine = ordTxs.filter((t) => t.userId === activeUid);
            if (mine.length > 0) {
              setUserTransactions((prev) => mergeTransactionsList(prev, mine, true));
            }
          }
          ordTxs.forEach((tx) => void syncTransactionToFirestore(tx, snapshot?.firebaseUid));
        }
        if (data?.buyer?.id) {
          setAllUsers((prev) => mergeUsersList(prev, [data.buyer], true));
          if (latestUserStateRef.current?.id === data.buyer.id) {
            applyUserStateUpdate(data.buyer, data.targetUserSessionToken);
          }
          void syncUserWalletToFirestore(data.buyer, snapshot?.firebaseUid, data.targetUserSessionToken);
        }
        addToast(
          action === 'complete'
            ? `Order #${orderId} marked as Success!`
            : `Order #${orderId} cancelled and refunded to buyer wallet.`,
          action === 'complete' ? 'success' : 'info'
        );
        await Promise.all([fetchAdminData(), fetchProducts()]);
        return true;
      } else {
        addToast(data.error || `Failed to ${action} order`, 'error');
        return false;
      }
    } catch (e: any) {
      addToast(e.message || `Failed to ${action} order`, 'error');
      return false;
    } finally {
      inFlightAdminOpsRef.current.delete(opKey);
    }
  };

  const saveProduct = async (
    productData: Omit<Partial<Product>, 'deliveryCharge' | 'originalPrice'> & {
      deliveryCharge?: number | null;
      originalPrice?: number | null;
    }
  ) => {
    try {
      const isEdit = !!productData.id;
      const url = isEdit ? `/api/admin/products/${productData.id}` : '/api/admin/products';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await apiFetch(url, {
        method,
        headers: getAdminHeaders(),
        body: JSON.stringify(productData)
      });
      if (res.ok) {
        const saved = await res.json().catch(() => null);
        if (saved?.product?.id) {
          deletedProductIdsRef.current.delete(saved.product.id);
          lastExpressProductsAtRef.current = Date.now();
          setProducts((prev) => {
            const exists = prev.some((p) => p.id === saved.product.id);
            return exists
              ? prev.map((p) => (p.id === saved.product.id ? saved.product : p))
              : [saved.product, ...prev];
          });
          void syncProductToFirestore(saved.product);
        }
        addToast(`Product ${isEdit ? 'updated' : 'added'} successfully!`, 'success');
        await fetchProducts();
      } else {
        const err = await res.json();
        addToast(err.error || 'Failed to save product', 'error');
      }
    } catch (e: any) {
      addToast(e.message || 'Save product failed', 'error');
    }
  };

  const uploadAdminMedia = async (
    file: File,
    onProgress?: (pct: number) => void
  ): Promise<{ success: boolean; url?: string; kind?: 'image' | 'video'; error?: string }> => {
    try {
      const lowerName = (file.name || '').toLowerCase();
      const isImage =
        file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(lowerName);
      const isVideo =
        file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogg)$/i.test(lowerName);

      if (!isImage && !isVideo) {
        return {
          success: false,
          error: 'Please select JPG, PNG, WebP images or MP4, WebM, MOV video files.'
        };
      }

      if (isVideo && file.size > 30 * 1024 * 1024) {
        return { success: false, error: 'Video size must be 30 MB or less.' };
      }

      let uploadBlob: Blob = file;
      let uploadMime = file.type || (isImage ? 'image/jpeg' : 'video/mp4');
      let uploadName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_') || (isImage ? 'photo.jpg' : 'video.mp4');

      if (isImage) {
        const compressed = await compressProductImageFile(file);
        uploadBlob = compressed.blob;
        uploadMime = compressed.mimeType;
        uploadName = compressed.fileName;
      }

      if (isUsingLocalNativeBackend()) {
        if (isImage || uploadBlob.size <= 3_500_000) {
          onProgress?.(60);
          const dataUrl = await blobToDataUrl(uploadBlob);
          onProgress?.(100);
          return { success: true, url: dataUrl, kind: isImage ? 'image' : 'video' };
        }
        return {
          success: false,
          error: 'Large video uploads require an active server connection.'
        };
      }

      const headers = getAdminHeaders();
      const base = getRemoteApiBaseUrl();
      const uploadUrl = `${base}/api/admin/upload-media`;

      const result = await new Promise<{ success: boolean; url?: string; kind?: 'image' | 'video'; error?: string }>(
        (resolve) => {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', uploadUrl, true);
          xhr.withCredentials = true;
          xhr.setRequestHeader('Content-Type', uploadMime || 'application/octet-stream');
          xhr.setRequestHeader('x-file-mime', uploadMime || 'application/octet-stream');
          xhr.setRequestHeader('x-file-name', uploadName);
          if (headers['x-admin-token']) {
            xhr.setRequestHeader('x-admin-token', headers['x-admin-token']);
          }
          if (headers['x-user-id']) {
            xhr.setRequestHeader('x-user-id', headers['x-user-id']);
          }
          xhr.upload.onprogress = (evt) => {
            if (evt.lengthComputable && evt.total > 0) {
              onProgress?.(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
            }
          };
          xhr.onload = () => {
            try {
              const json = JSON.parse(xhr.responseText || '{}');
              if (xhr.status >= 200 && xhr.status < 300 && json?.url) {
                onProgress?.(100);
                resolve({
                  success: true,
                  url: json.url,
                  kind: json.kind || (isImage ? 'image' : 'video')
                });
              } else {
                resolve({
                  success: false,
                  error: json?.error || `Upload failed (${xhr.status})`
                });
              }
            } catch {
              resolve({ success: false, error: `Upload failed (${xhr.status})` });
            }
          };
          xhr.onerror = () => {
            resolve({ success: false, error: 'Network error during file upload.' });
          };
          xhr.send(uploadBlob);
        }
      );

      return result;
    } catch (err: any) {
      return { success: false, error: err?.message || 'File upload failed.' };
    }
  };

  const deleteProduct = async (id: string) => {
    try {
      const res = await apiFetch(`/api/admin/products/${id}`, {
        method: 'DELETE',
        headers: getAdminHeaders()
      });
      if (res.ok) {
        deletedProductIdsRef.current.add(id);
        lastExpressProductsAtRef.current = Date.now();
        setProducts((prev) => prev.filter((p) => p.id !== id));
        void deleteProductInFirestore(id);
        addToast('Product deleted', 'info');
        await fetchProducts();
      }
    } catch (e: any) {
      addToast(e.message || 'Delete product failed', 'error');
    }
  };

  const updateSettings = async (newSettings: Partial<SystemSettings>): Promise<boolean> => {
    try {
      const res = await apiFetch('/api/admin/settings', {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify(newSettings)
      });
      const data = await parseJsonSafe(res).catch(() => ({}));
      if (res.ok && data?.settings) {
        settingsOverrideRef.current = {
          item: data.settings,
          expiresAt: Date.now() + 5 * 60 * 1000
        };
        setSettings(data.settings);
        void syncPublicSettingsToFirestore(data.settings);
        addToast('Settings saved and synced successfully!', 'success');
        return true;
      } else {
        addToast(data?.error || 'Could not save settings', 'error');
        return false;
      }
    } catch (e: any) {
      addToast(e.message || 'Update settings failed', 'error');
      return false;
    }
  };

  const addDepositMarket = async (market: Partial<DepositNetworkConfig>): Promise<boolean> => {
    try {
      const res = await apiFetch('/api/admin/deposit-markets', {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify(market)
      });
      const data = await res.json();
      if (res.ok) {
        setSettings(data.settings);
        addToast(`New market "${market.name || market.id}" added successfully!`, 'success');
        return true;
      } else {
        addToast(data.error || 'Could not add market', 'error');
        return false;
      }
    } catch (e: any) {
      addToast(e.message || 'Add market failed', 'error');
      return false;
    }
  };

  const updateDepositMarket = async (marketId: string, patch: Partial<DepositNetworkConfig>): Promise<boolean> => {
    try {
      const res = await apiFetch(`/api/admin/deposit-markets/${encodeURIComponent(marketId)}`, {
        method: 'PUT',
        headers: getAdminHeaders(),
        body: JSON.stringify(patch)
      });
      const data = await res.json();
      if (res.ok) {
        setSettings(data.settings);
        if (typeof patch.enabled === 'boolean' && Object.keys(patch).length === 1) {
          addToast(
            `Market "${marketId}" is now ${patch.enabled ? 'Enabled' : 'Disabled'}!`,
            patch.enabled ? 'success' : 'info'
          );
        } else {
          addToast(`Market "${marketId}" details and address updated!`, 'success');
        }
        return true;
      } else {
        addToast(data.error || 'Could not update market', 'error');
        return false;
      }
    } catch (e: any) {
      addToast(e.message || 'Update market failed', 'error');
      return false;
    }
  };

  const deleteDepositMarket = async (marketId: string): Promise<boolean> => {
    try {
      const res = await apiFetch(`/api/admin/deposit-markets/${encodeURIComponent(marketId)}`, {
        method: 'DELETE',
        headers: getAdminHeaders()
      });
      const data = await res.json();
      if (res.ok) {
        setSettings(data.settings);
        addToast(`Market "${marketId}" deleted.`, 'info');
        return true;
      } else {
        addToast(data.error || 'Could not delete market', 'error');
        return false;
      }
    } catch (e: any) {
      addToast(e.message || 'Delete market failed', 'error');
      return false;
    }
  };

  const updateWithdrawalMethod = async (
    methodId: string,
    patch: Partial<WithdrawalMethodConfig>
  ): Promise<boolean> => {
    try {
      const res = await apiFetch(`/api/admin/withdrawal-methods/${encodeURIComponent(methodId)}`, {
        method: 'PUT',
        headers: getAdminHeaders(),
        body: JSON.stringify(patch)
      });
      const data = await res.json();
      if (res.ok) {
        setSettings(data.settings);
        if (data?.settings) {
          void syncPublicSettingsToFirestore(data.settings);
        }
        if (typeof patch.enabled === 'boolean' && Object.keys(patch).length === 1) {
          addToast(
            `${methodId} withdrawal is now ${patch.enabled ? 'Enabled' : 'Disabled'}!`,
            patch.enabled ? 'success' : 'info'
          );
        } else {
          addToast(`${methodId} withdrawal limit & transaction charge updated!`, 'success');
        }
        return true;
      } else {
        addToast(data.error || 'Could not update withdrawal method', 'error');
        return false;
      }
    } catch (e: any) {
      addToast(e.message || 'Update withdrawal method failed', 'error');
      return false;
    }
  };

  const updateBanners = async (newBanners: Banner[]): Promise<boolean> => {
    const opKey = 'banners';
    if (inFlightAdminOpsRef.current.has(opKey)) return false;
    inFlightAdminOpsRef.current.add(opKey);
    try {
      const res = await apiFetch('/api/admin/banners', {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({ banners: newBanners })
      });
      const data = await parseJsonSafe(res).catch(() => ({}));
      if (res.ok) {
        const savedList: Banner[] = Array.isArray(data?.banners) ? data.banners : newBanners;
        bannerOverrideRef.current = {
          items: savedList,
          expiresAt: Date.now() + 5 * 60 * 1000
        };
        setBanners(savedList);
        void syncBannersToFirestore(savedList);
        addToast('Banners saved and synced online!', 'success');
        return true;
      }
      addToast(data?.error || 'Could not update banners. Check admin session.', 'error');
      return false;
    } catch (e: any) {
      addToast(e.message || 'Update banners failed', 'error');
      return false;
    } finally {
      inFlightAdminOpsRef.current.delete(opKey);
    }
  };

  const updateVideoBanners = async (videos: VideoBanner[]): Promise<boolean> => {
    const opKey = 'videos';
    if (inFlightAdminOpsRef.current.has(opKey)) return false;
    inFlightAdminOpsRef.current.add(opKey);
    try {
      const res = await apiFetch('/api/admin/videos', {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({ videos })
      });
      const data = await parseJsonSafe(res).catch(() => ({}));
      if (res.ok) {
        const savedList: VideoBanner[] = Array.isArray(data?.videos) ? data.videos : videos;
        videoOverrideRef.current = {
          items: savedList,
          expiresAt: Date.now() + 5 * 60 * 1000
        };
        setVideoBanners(savedList);
        void syncVideosToFirestore(savedList);
        addToast('Video guides saved and synced online!', 'success');
        return true;
      }
      addToast(data?.error || 'Could not update video guides. Check admin session.', 'error');
      return false;
    } catch (e: any) {
      addToast(e.message || 'Update videos failed', 'error');
      return false;
    } finally {
      inFlightAdminOpsRef.current.delete(opKey);
    }
  };

  return (
    <AppContext.Provider
      value={{
        currentUser,
        setCurrentUser,
        isAuthChecking,
        isAdmin,
        setIsAdmin,
        adminToken,
        setAdminToken,
        viewMode,
        setViewMode,
        activeMobileTab,
        setActiveMobileTab,
        isProfileAdminOpen,
        setIsProfileAdminOpen,
        openProfileAdminPanel,
        deviceFrame,
        setDeviceFrame,
        theme,
        setTheme,
        language,
        setLanguage: (lang: AppLanguage) => {
          setLanguageState(lang);
          persistLanguage(lang);
        },
        toggleLanguage: () => {
          setLanguageState((prev) => {
            const next: AppLanguage = prev === 'en' ? 'bn' : 'en';
            persistLanguage(next);
            return next;
          });
        },
        t: TRANSLATIONS[language],
        tr: (en: string, bn: string) => (language === 'bn' ? bn : en),
        settings,
        banners,
        videoBanners,
        products,
        focusedProductId,
        setFocusedProductId,
        openProductInCatalog,
        walletFocusTab,
        setWalletFocusTab,
        openWalletWithdraw,
        productComments,
        userOrders,
        sellerOrders,
        userDeposits,
        userWithdrawals,
        userTransactions,
        userTasks,
        userClaims,
        userNotifications,
        notificationProviders,
        publicFeed,
        referralData,
        pendingReferralCode,
        setPendingReferralCode,
        referralLandingCode,
        openReferralLanding,
        closeReferralLanding,
        trackReferralEvent,
        applyReferralCode,
        loadMoreReferrals,
        adminStats,
        allUsers,
        demoUsers,
        verifiedAgents,
        allDeposits,
        allWithdrawals,
        allOrders,
        allTransactions,
        auditLogs,
        adminNotificationLogs,
        refreshAllData,
        fetchVerifiedAgents,
        addToast,
        loginUser,
        googleSignIn,
        signInWithGooglePopup,
        registerUser,
        logoutUser,
        adminLogin,
        adminLogout,
        changeAdminPassword,
        switchDemoUser,
        buyProduct,
        fetchProductComments,
        addProductComment,
        deleteProductComment,
        fetchSellerOrders,
        saveSellerProduct,
        deleteSellerProduct,
        resolveSellerOrder,
        submitDeposit,
        submitWithdrawal,
        claimReward,
        claimProductDailyReward,
        updateProfile,
        updateNotificationSettings,
        sendTestNotification,
        pushPermission,
        isWebPushSubscribed,
        activePushBanner,
        enableBrowserPush,
        dismissPushBanner,
        markNotificationsRead,
        createVerifiedUser,
        updateUserStatus,
        toggleUserVerified,
        updateVerifiedUserId,
        approveDeposit,
        rejectDeposit,
        approveWithdrawal,
        rejectWithdrawal,
        resolveAdminOrder,
        saveProduct,
        uploadAdminMedia,
        deleteProduct,
        updateSettings,
        addDepositMarket,
        updateDepositMarket,
        deleteDepositMarket,
        updateWithdrawalMethod,
        updateBanners,
        updateVideoBanners,
        realtimeConnected,
        toasts,
        isAuthModalOpen,
        setIsAuthModalOpen,
        isUpdateModalOpen,
        setIsUpdateModalOpen
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
