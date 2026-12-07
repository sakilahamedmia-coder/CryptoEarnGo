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
  subscribeFirestorePublicSync,
  subscribeFirestoreAdminQueue,
  subscribeFirestoreUserActivity,
  isFirebaseAdminEmail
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
  const [isAdmin, setIsAdmin] = useState<boolean>(() => {
    const snap = loadPersistedUserSnapshot();
    const adm = loadPersistedAdminSession();
    return Boolean(snap?.isVerified && adm && adm.userId === snap.id && adm.token);
  });
  const [adminToken, setAdminToken] = useState<string | null>(() => {
    const snap = loadPersistedUserSnapshot();
    const adm = loadPersistedAdminSession();
    return snap?.isVerified && adm && adm.userId === snap.id && adm.token ? adm.token : null;
  });
  const [isProfileAdminOpen, setIsProfileAdminOpen] = useState<boolean>(() => {
    const snap = loadPersistedUserSnapshot();
    const adm = loadPersistedAdminSession();
    return Boolean(snap?.isVerified && adm && adm.userId === snap.id && adm.token && adm.isOpen);
  });
  const [viewMode, setViewMode] = useState<'mobile' | 'admin' | 'split'>('mobile');
  const [activeMobileTab, setActiveMobileTab] = useState<'home' | 'products' | 'wallet' | 'profile'>(() => {
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
      return 'profile';
    }
    const snap = loadPersistedUserSnapshot();
    const adm = loadPersistedAdminSession();
    if (snap?.isVerified && adm && adm.userId === snap.id && adm.token && adm.isOpen) {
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
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [adminNotificationLogs, setAdminNotificationLogs] = useState<NotificationLog[]>([]);

  const cloudConfiguredRef = useRef<boolean>(true);
  const healthCheckedRef = useRef<boolean>(false);
  const inFlightAdminOpsRef = useRef<Set<string>>(new Set());
  const recentToastRef = useRef<Map<string, number>>(new Map());
  const settledDepositsRef = useRef<Map<string, { item: DepositRequest; expiresAt: number }>>(new Map());
  const settledWithdrawalsRef = useRef<Map<string, { item: WithdrawalRequest; expiresAt: number }>>(new Map());
  const settledOrdersRef = useRef<Map<string, { item: Order; expiresAt: number }>>(new Map());
  const bannerOverrideRef = useRef<{ items: Banner[]; expiresAt: number } | null>(null);
  const videoOverrideRef = useRef<{ items: VideoBanner[]; expiresAt: number } | null>(null);
  const settingsOverrideRef = useRef<{ item: SystemSettings; expiresAt: number } | null>(null);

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
        setProducts(data.products || []);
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

  // Fetch Current User Specific Data (Fast, atomic, resilient)
  const fetchUserData = useCallback(async (userId: string) => {
    if (!userId) return;
    try {
      const res = await apiFetch(`/api/user/${userId}/full-data`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.user && (typeof window === 'undefined' || localStorage.getItem(LOGGED_OUT_KEY) !== '1')) {
          setCurrentUser(data.user);
          persistUserSession(data.user, data.userSessionToken);
        }
        if (data.orders) setUserOrders(data.orders);
        if (Array.isArray(data.sellerOrders)) {
          setSellerOrders(data.sellerOrders);
        } else if (!data.user?.isVerified) {
          setSellerOrders([]);
        }
        if (data.deposits) setUserDeposits(data.deposits);
        if (data.withdrawals) setUserWithdrawals(data.withdrawals);
        if (data.transactions) setUserTransactions(data.transactions);
        if (data.tasks) setUserTasks(data.tasks);
        if (data.claims) setUserClaims(data.claims);
        if (data.notifications) {
          let readSet = new Set<string>();
          if (typeof window !== 'undefined') {
            try {
              const saved = JSON.parse(localStorage.getItem('ceg_read_notif_ids') || '[]');
              if (Array.isArray(saved)) readSet = new Set(saved);
            } catch {
              // ignore storage parse error
            }
          }
          setUserNotifications(
            (data.notifications as NotificationLog[]).map((n) =>
              readSet.has(n.id) ? { ...n, isRead: true } : n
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
        if (u.user && (typeof window === 'undefined' || localStorage.getItem(LOGGED_OUT_KEY) !== '1')) {
          setCurrentUser(u.user);
          persistUserSession(u.user, u.userSessionToken);
        }
      }
    } catch (e) {
      // Ignored for network resiliency during hot reload
    }
  }, []);

  const getAdminHeaders = useCallback(
    (tokenOverride?: string | null): Record<string, string> => {
      const token = tokenOverride ?? adminToken;
      return {
        'Content-Type': 'application/json',
        ...(token ? { 'x-admin-token': token } : {}),
        ...(currentUser?.id ? { 'x-user-id': currentUser.id } : {})
      };
    },
    [adminToken, currentUser?.id]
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
      const activeUserId = userIdOverride ?? currentUser?.id;
      if (!activeToken) return;

      const headers: Record<string, string> = {
        'x-admin-token': activeToken,
        ...(activeUserId ? { 'x-user-id': activeUserId } : {})
      };
      try {
        const [statsRes, usersRes, depRes, wthRes, ordersRes, logsRes, notifRes] = await Promise.all([
          apiFetch('/api/admin/stats', { headers, cache: 'no-store' }),
          apiFetch('/api/admin/users', { headers, cache: 'no-store' }),
          apiFetch('/api/admin/deposits', { headers, cache: 'no-store' }),
          apiFetch('/api/admin/withdrawals', { headers, cache: 'no-store' }),
          apiFetch('/api/admin/orders', { headers, cache: 'no-store' }),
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
          if (statsRes.status === 403) {
            setIsProfileAdminOpen(false);
          }
          addToast(
            errBody?.error || 'Admin session expired or access changed. Please sign in again.',
            'warning'
          );
          return;
        }

        const now = Date.now();
        const useLocalOverride = !cloudConfiguredRef.current;

        let reconciledDeposits: DepositRequest[] | null = null;
        if (depRes.ok) {
          const incomingDeps: DepositRequest[] = (await depRes.json()).deposits || [];
          reconciledDeposits = incomingDeps.map((dep) => {
            const settled = settledDepositsRef.current.get(dep.id);
            if (!settled) return dep;
            if (dep.status !== 'pending' || settled.expiresAt <= now) {
              settledDepositsRef.current.delete(dep.id);
              return dep;
            }
            return useLocalOverride ? settled.item : dep;
          });
          setAllDeposits(reconciledDeposits);
        }

        let reconciledWithdrawals: WithdrawalRequest[] | null = null;
        if (wthRes.ok) {
          const incomingWths: WithdrawalRequest[] = (await wthRes.json()).withdrawals || [];
          reconciledWithdrawals = incomingWths.map((wth) => {
            const settled = settledWithdrawalsRef.current.get(wth.id);
            if (!settled) return wth;
            if (wth.status !== 'pending' || settled.expiresAt <= now) {
              settledWithdrawalsRef.current.delete(wth.id);
              return wth;
            }
            return useLocalOverride ? settled.item : wth;
          });
          setAllWithdrawals(reconciledWithdrawals);
        }

        let reconciledOrders: Order[] | null = null;
        if (ordersRes.ok) {
          const incomingOrders: Order[] = (await ordersRes.json()).orders || [];
          reconciledOrders = incomingOrders.map((ord) => {
            const settled = settledOrdersRef.current.get(ord.id);
            if (!settled) return ord;
            if (ord.status !== 'processing' || settled.expiresAt <= now) {
              settledOrdersRef.current.delete(ord.id);
              return ord;
            }
            return useLocalOverride ? settled.item : ord;
          });
          setAllOrders(reconciledOrders);
        }

        if (statsRes.ok) {
          const baseStats: AdminStats = (await statsRes.json()).stats;
          if (reconciledDeposits) {
            const pendingDeps = reconciledDeposits.filter((d) => d.status === 'pending');
            baseStats.pendingDepositsCount = pendingDeps.length;
            baseStats.pendingDepositsAmount = Number(
              pendingDeps.reduce((sum, d) => sum + Number(d.amount || 0), 0).toFixed(2)
            );
          }
          if (reconciledWithdrawals) {
            const pendingWths = reconciledWithdrawals.filter((w) => w.status === 'pending');
            baseStats.pendingWithdrawalsCount = pendingWths.length;
            baseStats.pendingWithdrawalsAmount = Number(
              pendingWths.reduce((sum, w) => sum + Number(w.amount || 0), 0).toFixed(2)
            );
          }
          if (reconciledOrders) {
            const adminOrders = reconciledOrders.filter((o) => !o.sellerId);
            const pendingOrds = adminOrders.filter((o) => o.status === 'processing');
            baseStats.totalOrdersCount = adminOrders.length;
            baseStats.pendingOrdersCount = pendingOrds.length;
            baseStats.pendingOrdersAmount = Number(
              pendingOrds.reduce((sum, o) => sum + Number(o.paidAmount ?? o.productPrice ?? 0), 0).toFixed(2)
            );
          }
          setAdminStats(baseStats);
          setRealtimeConnected(true);
        }
        if (usersRes.ok) setAllUsers((await usersRes.json()).users);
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
    [adminToken, currentUser?.id, addToast]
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
              setCurrentUser((prev) => prev || snapshot);
            }
            const res = await apiFetch(`/api/user/${encodeURIComponent(targetId)}`);
            if (res.ok) {
              const data = await parseJsonSafe(res);
              if (data.user) {
                setCurrentUser(data.user);
                persistUserSession(data.user, data.userSessionToken);
                await fetchUserData(data.user.id);

                const savedAdmin = loadPersistedAdminSession();
                if (
                  data.user?.isVerified &&
                  savedAdmin &&
                  savedAdmin.userId === data.user.id &&
                  savedAdmin.token
                ) {
                  setAdminToken(savedAdmin.token);
                  setIsAdmin(true);
                  if (isAdminPath || savedAdmin.isOpen) {
                    setActiveMobileTab('profile');
                    setIsProfileAdminOpen(true);
                  }
                  await fetchAdminData(savedAdmin.token, data.user.id);
                } else if (isAdminPath) {
                  setActiveMobileTab('profile');
                  if (data.user?.isVerified) {
                    setIsProfileAdminOpen(true);
                  } else {
                    addToast('Admin Panel is restricted to verified accounts only!', 'warning');
                  }
                }
              }
            } else if (snapshot) {
              // Preserve lifetime session offline or across cold serverless restarts; never auto-logout
              setCurrentUser((prev) => prev || snapshot);
            }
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
    if (isAdmin && adminToken && currentUser?.id && currentUser.isVerified) {
      persistAdminSession({
        token: adminToken,
        userId: currentUser.id,
        isOpen: isProfileAdminOpen
      });
    }
  }, [isAuthChecking, isAdmin, adminToken, currentUser?.id, currentUser?.isVerified, isProfileAdminOpen]);

  // Auto-lock Admin Panel if user logs out or loses verified status
  useEffect(() => {
    if (isAuthChecking) return;
    if (!currentUser || !currentUser.isVerified) {
      persistAdminSession(null);
      setIsProfileAdminOpen(false);
      setIsAdmin(false);
      setAdminToken(null);
      setSellerOrders([]);
      setAdminStats(null);
      setAllUsers([]);
      setAllDeposits([]);
      setAllWithdrawals([]);
      setAllOrders([]);
      setAuditLogs([]);
      setAdminNotificationLogs([]);
    }
  }, [isAuthChecking, currentUser?.id, currentUser?.isVerified]);

  const openProfileAdminPanel = useCallback(() => {
    if (!currentUser) {
      setIsAuthModalOpen(true);
      addToast('Sign in with a verified account to access the Admin Panel.', 'warning');
      return;
    }
    if (!currentUser.isVerified) {
      addToast('Only verified accounts can access the Admin Panel from Profile.', 'error');
      return;
    }
    setActiveMobileTab('profile');
    setIsProfileAdminOpen(true);
  }, [currentUser, addToast]);

  // Refs for rock-solid SSE connection without teardown/reconnect churn on user updates
  const currentUserRef = useRef<User | null>(currentUser);
  const isAdminRef = useRef<boolean>(isAdmin);
  const adminTokenRef = useRef<string | null>(adminToken);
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
            setCurrentUser(prev => prev ? { ...prev, status: payload.status, banReason: payload.banReason } : null);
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
            setCurrentUser(prev => {
              if (payload.user) return { ...prev, ...payload.user };
              return prev ? { ...prev, isVerified: payload.isVerified } : null;
            });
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
            setCurrentUser(payload.user);
            persistUserSession(payload.user.id);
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
            setCurrentUser(prev =>
              prev
                ? {
                    ...prev,
                    hasVolumeVBadge: true,
                    totalTransactionVolume: payload.totalTransactionVolume,
                    volumeBadgeUnlockedAt: payload.volumeBadgeUnlockedAt
                  }
                : null
            );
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
            setCurrentUser(payload);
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
          if (deposit?.id && activeAdmin) {
            setAllDeposits(prev => {
              if (prev.some(d => d.id === deposit.id)) return prev;
              return [deposit, ...prev];
            });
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
            fetchUserDataRef.current(activeUser.id);
          }
          fetchPublicFeedRef.current();
          break;
        }
        case 'deposit_updated': {
          const { deposit, user } = payload || {};
          if (activeUser && deposit && activeUser.id === deposit.userId) {
            if (deposit.status === 'approved') {
              const bdtPart = deposit.amountBdt ? ` (৳${Number(deposit.amountBdt).toLocaleString()} BDT)` : '';
              notify(`Deposit Approved! +$${deposit.amount} USDT${bdtPart} credited to your balance.`, 'success');
            } else {
              notify(`Deposit Rejected: ${deposit.notes || 'Verification failed'}`, 'error');
            }
            if (user) setCurrentUser(user);
            fetchUserDataRef.current(activeUser.id);
          }
          if (activeAdmin && deposit?.id) {
            setAllDeposits(prev => prev.map(d => (d.id === deposit.id ? deposit : d)));
            if (user?.id) {
              setAllUsers(prev => prev.map(u => (u.id === user.id ? user : u)));
            }
            fetchAdminDataRef.current();
          }
          fetchPublicFeedRef.current();
          break;
        }
        case 'withdrawal_submitted': {
          const withdrawal: WithdrawalRequest | undefined = payload?.withdrawal || payload;
          const user: User | undefined = payload?.user;
          if (activeUser && withdrawal && activeUser.id === withdrawal.userId) {
            if (user) setCurrentUser(user);
            fetchUserDataRef.current(activeUser.id);
          }
          if (activeAdmin && withdrawal?.id) {
            setAllWithdrawals(prev => {
              if (prev.some(w => w.id === withdrawal.id)) return prev;
              return [withdrawal, ...prev];
            });
            if (user?.id) {
              setAllUsers(prev => prev.map(u => (u.id === user.id ? user : u)));
            }
            setAdminStats(prev =>
              prev
                ? {
                    ...prev,
                    pendingWithdrawalsCount: (prev.pendingWithdrawalsCount || 0) + 1,
                    pendingWithdrawalsAmount: Number(
                      ((prev.pendingWithdrawalsAmount || 0) + Number(withdrawal.amount || 0)).toFixed(2)
                    )
                  }
                : prev
            );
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
            if (user) setCurrentUser(user);
            fetchUserDataRef.current(activeUser.id);
          }
          if (activeAdmin && withdrawal?.id) {
            setAllWithdrawals(prev => prev.map(w => (w.id === withdrawal.id ? withdrawal : w)));
            if (user?.id) {
              setAllUsers(prev => prev.map(u => (u.id === user.id ? user : u)));
            }
            fetchAdminDataRef.current();
          }
          fetchPublicFeedRef.current();
          break;
        }
        case 'product_updated': {
          const action = payload?.action;
          const incomingProduct: Product | undefined = payload?.product;
          const deletedId: string | undefined = payload?.productId;
          if (action === 'add' && incomingProduct?.id) {
            setProducts((prev) => {
              if (prev.some((p) => p.id === incomingProduct.id)) {
                return prev.map((p) => (p.id === incomingProduct.id ? incomingProduct : p));
              }
              return [incomingProduct, ...prev];
            });
          } else if (action === 'update' && incomingProduct?.id) {
            setProducts((prev) => {
              const exists = prev.some((p) => p.id === incomingProduct.id);
              return exists
                ? prev.map((p) => (p.id === incomingProduct.id ? incomingProduct : p))
                : [incomingProduct, ...prev];
            });
          } else if (action === 'delete' && deletedId) {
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
          if (payload.banners) setBanners(payload.banners);
          if (payload.videoBanners) setVideoBanners(payload.videoBanners);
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
        case 'reward_claimed': {
          if (activeUser && payload.user && activeUser.id === payload.user.id) {
            fetchUserDataRef.current(activeUser.id);
          }
          if (activeAdmin) {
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
          if (activeAdmin && newOrder?.id && !newOrder.sellerId) {
            setAllOrders(prev => {
              if (prev.some(o => o.id === newOrder.id)) return prev;
              return [newOrder, ...prev];
            });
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
              setAllUsers(prev => prev.map(u => (u.id === buyer.id ? buyer : u)));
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
            fetchUserDataRef.current(activeUser.id);
          }
          break;
        }
        case 'order_updated': {
          const updatedOrder: Order | undefined = payload?.order;
          const updatedBuyer: User | undefined = payload?.buyer;
          const targetBuyerId: string | undefined = payload?.buyerId || updatedOrder?.userId;
          const orderAction: 'complete' | 'cancel' | undefined = payload?.action;
          if (activeAdmin && updatedOrder?.id && !updatedOrder.sellerId) {
            setAllOrders(prev => prev.map(o => (o.id === updatedOrder.id ? updatedOrder : o)));
            if (updatedBuyer?.id) {
              setAllUsers(prev => prev.map(u => (u.id === updatedBuyer.id ? updatedBuyer : u)));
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
              if (updatedBuyer?.id === activeUser.id) {
                setCurrentUser(updatedBuyer);
              }
            }
            fetchUserDataRef.current(activeUser.id);
          }
          fetchProductsRef.current();
          break;
        }
        case 'seller_order_updated': {
          const { action, order, seller, buyer, buyerId } = payload || {};
          if (activeUser && order) {
            if (activeUser.id === order.sellerId) {
              setSellerOrders(prev => prev.map(o => (o.id === order.id ? order : o)));
              if (seller) setCurrentUser(seller);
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
              if (buyer) setCurrentUser(buyer);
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
          ...(isAdmin && adminToken ? [fetchAdminData(adminToken)] : [])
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
          for (const fp of fsProducts) {
            const existing = prevMap.get(fp.id);
            nextMap.set(
              fp.id,
              existing
                ? {
                    ...existing,
                    ...fp,
                    customOptions: existing.customOptions,
                    features: existing.features,
                    sellerId: existing.sellerId,
                    sellerName: existing.sellerName,
                    sellerVerified: existing.sellerVerified
                  }
                : fp
            );
          }
          return Array.from(nextMap.values());
        });
      },
      onBanners: (fsBanners) => {
        if (!fsBanners.length) return;
        if (!cloudConfiguredRef.current) {
          bannerOverrideRef.current = {
            items: fsBanners,
            expiresAt: Date.now() + 5 * 60 * 1000
          };
        }
        setBanners(fsBanners);
      },
      onVideos: (fsVideos) => {
        if (!fsVideos.length) return;
        if (!cloudConfiguredRef.current) {
          videoOverrideRef.current = {
            items: fsVideos,
            expiresAt: Date.now() + 5 * 60 * 1000
          };
        }
        setVideoBanners(fsVideos);
      },
      onSettings: (patch) => {
        setSettings((prev) => {
          if (!prev) return prev;
          const merged = { ...prev, ...patch };
          if (!cloudConfiguredRef.current) {
            settingsOverrideRef.current = {
              item: merged,
              expiresAt: Date.now() + 5 * 60 * 1000
            };
          }
          return merged;
        });
      }
    });
    return () => unsubscribe();
  }, []);

  // Firestore real-time user deposit & withdrawal sync for verified Firebase users
  useEffect(() => {
    if (!firebaseUser?.uid || !firebaseUser.emailVerified) return;
    const unsubscribe = subscribeFirestoreUserActivity(firebaseUser, currentUser?.id || '', {
      onDeposits: (fsDeps) => {
        if (!fsDeps.length) return;
        setUserDeposits((prev) => {
          const map = new Map(prev.map((d) => [d.id, d]));
          for (const fd of fsDeps) {
            const existing = map.get(fd.id);
            map.set(fd.id, existing ? { ...existing, ...fd } : fd);
          }
          return Array.from(map.values()).sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        });
      },
      onWithdrawals: (fsWths) => {
        if (!fsWths.length) return;
        setUserWithdrawals((prev) => {
          const map = new Map(prev.map((w) => [w.id, w]));
          for (const fw of fsWths) {
            const existing = map.get(fw.id);
            map.set(fw.id, existing ? { ...existing, ...fw } : fw);
          }
          return Array.from(map.values()).sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        });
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
        const now = Date.now();
        setAllDeposits((prev) => {
          const map = new Map(prev.map((d) => [d.id, d]));
          for (const fd of fsDeps) {
            const settled = settledDepositsRef.current.get(fd.id);
            if (settled && settled.expiresAt > now && fd.status === 'pending') {
              map.set(fd.id, settled.item);
            } else {
              const existing = map.get(fd.id);
              map.set(fd.id, existing ? { ...existing, ...fd } : fd);
            }
          }
          const next = Array.from(map.values()).sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
          const pendingDeps = next.filter((d) => d.status === 'pending');
          setAdminStats((stats) =>
            stats
              ? {
                  ...stats,
                  pendingDepositsCount: pendingDeps.length,
                  pendingDepositsAmount: Number(
                    pendingDeps.reduce((sum, d) => sum + Number(d.amount || 0), 0).toFixed(2)
                  )
                }
              : stats
          );
          return next;
        });
      },
      onWithdrawals: (fsWths) => {
        if (!fsWths.length) return;
        const now = Date.now();
        setAllWithdrawals((prev) => {
          const map = new Map(prev.map((w) => [w.id, w]));
          for (const fw of fsWths) {
            const settled = settledWithdrawalsRef.current.get(fw.id);
            if (settled && settled.expiresAt > now && fw.status === 'pending') {
              map.set(fw.id, settled.item);
            } else {
              const existing = map.get(fw.id);
              map.set(fw.id, existing ? { ...existing, ...fw } : fw);
            }
          }
          const next = Array.from(map.values()).sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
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
      setCurrentUser(data.user);
      persistUserSession(data.user, data.userSessionToken);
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
          setCurrentUser(data.user);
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
    [currentUser, fetchUserData, addToast]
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
      setCurrentUser(data.user);
      persistUserSession(data.user, data.userSessionToken);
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
      setCurrentUser(result.user);
      persistUserSession(result.user, result.userSessionToken);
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
    persistUserSession(null);
    persistAdminSession(null);
    setCurrentUser(null);
    setIsProfileAdminOpen(false);
    setIsAdmin(false);
    setAdminToken(null);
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

  const adminLogin = async (password: string, email: string = 'admin@cryptoearngo.com'): Promise<boolean> => {
    if (!currentUser || !currentUser.isVerified) {
      addToast('Only verified accounts can access the Admin Panel.', 'error');
      return false;
    }
    try {
      const res = await apiFetch('/api/auth/admin-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, userId: currentUser.id })
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data.token) {
        addToast(data.error || 'Incorrect admin password or email!', 'error');
        return false;
      }
      persistAdminSession({
        token: data.token,
        userId: currentUser.id,
        isOpen: isProfileAdminOpen
      });
      setAdminToken(data.token);
      setIsAdmin(true);
      await fetchAdminData(data.token, currentUser.id);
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
    setAdminStats(null);
    setAllUsers([]);
    setAllDeposits([]);
    setAllWithdrawals([]);
    setAllOrders([]);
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
      if (data.token) {
        setAdminToken(data.token);
        if (currentUser?.id) {
          persistAdminSession({
            token: data.token,
            userId: currentUser.id,
            isOpen: isProfileAdminOpen
          });
        }
      }
      addToast('Admin password updated successfully!', 'success');
      await fetchAdminData(data.token, currentUser?.id);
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
          setCurrentUser(data.user);
          persistUserSession(data.user, data.userSessionToken);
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
          selectedOptions: options.selectedOptions
        })
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || 'Order failed', 'error');
        return { success: false, error: data.error };
      }
      if (data?.order) {
        void syncOrderToFirestore(data.order, firebaseUser?.uid);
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
        setCurrentUser(data.seller);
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
      if (data?.deposit) {
        void syncDepositToFirestore(data.deposit, firebaseUser?.uid);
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
      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || 'Withdrawal failed', 'error');
        return { success: false, error: data.error };
      }
      if (data?.withdrawal) {
        void syncWithdrawalToFirestore(data.withdrawal, firebaseUser?.uid);
      }
      await Promise.all([
        fetchUserData(currentUser.id),
        fetchPublicFeed(),
        ...(isAdmin && adminToken ? [fetchAdminData(adminToken)] : [])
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
        setCurrentUser(json.user);
        if (json.user) persistUserSession(json.user);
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
        setCurrentUser(json.user);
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
          setCurrentUser(updatedUser);
          persistUserSession(updatedUser);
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
    (deposit: DepositRequest, user?: User) => {
      settledDepositsRef.current.set(deposit.id, {
        item: deposit,
        expiresAt: Date.now() + 5 * 60 * 1000
      });
      setAllDeposits((prev) => {
        const exists = prev.some((d) => d.id === deposit.id);
        const next = exists
          ? prev.map((d) => (d.id === deposit.id ? deposit : d))
          : [deposit, ...prev];
        const pendingDeps = next.filter((d) => d.status === 'pending');
        setAdminStats((stats) =>
          stats
            ? {
                ...stats,
                pendingDepositsCount: pendingDeps.length,
                pendingDepositsAmount: Number(
                  pendingDeps.reduce((sum, d) => sum + Number(d.amount || 0), 0).toFixed(2)
                )
              }
            : stats
        );
        return next;
      });
      if (user?.id) {
        setAllUsers((prev) => prev.map((u) => (u.id === user.id ? user : u)));
        setCurrentUser((prev) => (prev?.id === user.id ? user : prev));
      }
    },
    []
  );

  const applySettledWithdrawalState = useCallback(
    (withdrawal: WithdrawalRequest, user?: User) => {
      settledWithdrawalsRef.current.set(withdrawal.id, {
        item: withdrawal,
        expiresAt: Date.now() + 5 * 60 * 1000
      });
      setAllWithdrawals((prev) => {
        const exists = prev.some((w) => w.id === withdrawal.id);
        const next = exists
          ? prev.map((w) => (w.id === withdrawal.id ? withdrawal : w))
          : [withdrawal, ...prev];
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
        setAllUsers((prev) => prev.map((u) => (u.id === user.id ? user : u)));
        setCurrentUser((prev) => (prev?.id === user.id ? user : prev));
      }
    },
    []
  );

  const approveDeposit = async (id: string, notes?: string): Promise<boolean> => {
    const opKey = `dep:${id}`;
    if (inFlightAdminOpsRef.current.has(opKey)) return false;
    inFlightAdminOpsRef.current.add(opKey);
    try {
      const res = await apiFetch(`/api/admin/deposits/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({ notes })
      });
      const data = await parseJsonSafe(res).catch(() => ({}));
      if (res.ok && data?.deposit) {
        applySettledDepositState(data.deposit, data.user);
        void syncDepositToFirestore(data.deposit);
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
        const existing = allDeposits.find((d) => d.id === id);
        const fallbackStatus: 'approved' | 'rejected' =
          data?.currentStatus === 'rejected' || /rejected/i.test(errMsg) ? 'rejected' : 'approved';
        const settledDeposit: DepositRequest | undefined =
          data?.deposit ||
          (existing
            ? {
                ...existing,
                status: fallbackStatus,
                processedAt: existing.processedAt || new Date().toISOString()
              }
            : undefined);
        if (settledDeposit) {
          applySettledDepositState(settledDeposit, data?.user);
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
      const res = await apiFetch(`/api/admin/deposits/${encodeURIComponent(id)}/reject`, {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({ reason })
      });
      const data = await parseJsonSafe(res).catch(() => ({}));
      if (res.ok && data?.deposit) {
        applySettledDepositState(data.deposit, data.user);
        void syncDepositToFirestore(data.deposit);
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
        const existing = allDeposits.find((d) => d.id === id);
        const fallbackStatus: 'approved' | 'rejected' =
          data?.currentStatus === 'approved' || /approved/i.test(errMsg) ? 'approved' : 'rejected';
        const settledDeposit: DepositRequest | undefined =
          data?.deposit ||
          (existing
            ? {
                ...existing,
                status: fallbackStatus,
                processedAt: existing.processedAt || new Date().toISOString()
              }
            : undefined);
        if (settledDeposit) {
          applySettledDepositState(settledDeposit, data?.user);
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
      const res = await apiFetch(`/api/admin/withdrawals/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({ txHash, notes })
      });
      const data = await parseJsonSafe(res).catch(() => ({}));
      if (res.ok && data?.withdrawal) {
        applySettledWithdrawalState(data.withdrawal, data.user);
        void syncWithdrawalToFirestore(data.withdrawal);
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
        const existing = allWithdrawals.find((w) => w.id === id);
        const fallbackStatus: 'approved' | 'rejected' =
          data?.currentStatus === 'rejected' || /rejected/i.test(errMsg) ? 'rejected' : 'approved';
        const settledWth: WithdrawalRequest | undefined =
          data?.withdrawal ||
          (existing
            ? {
                ...existing,
                status: fallbackStatus,
                processedAt: existing.processedAt || new Date().toISOString()
              }
            : undefined);
        if (settledWth) {
          applySettledWithdrawalState(settledWth, data?.user);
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
      const res = await apiFetch(`/api/admin/withdrawals/${encodeURIComponent(id)}/reject`, {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({ reason })
      });
      const data = await parseJsonSafe(res).catch(() => ({}));
      if (res.ok && data?.withdrawal) {
        applySettledWithdrawalState(data.withdrawal, data.user);
        void syncWithdrawalToFirestore(data.withdrawal);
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
        const existing = allWithdrawals.find((w) => w.id === id);
        const fallbackStatus: 'approved' | 'rejected' =
          data?.currentStatus === 'approved' || /approved/i.test(errMsg) ? 'approved' : 'rejected';
        const settledWth: WithdrawalRequest | undefined =
          data?.withdrawal ||
          (existing
            ? {
                ...existing,
                status: fallbackStatus,
                processedAt: existing.processedAt || new Date().toISOString()
              }
            : undefined);
        if (settledWth) {
          applySettledWithdrawalState(settledWth, data?.user);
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
      const res = await apiFetch(`/api/admin/orders/${encodeURIComponent(orderId)}/action`, {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({ action, reason })
      });
      const data = await parseJsonSafe(res).catch(() => ({}));
      if (res.ok) {
        if (data?.order) {
          settledOrdersRef.current.set(data.order.id, {
            item: data.order,
            expiresAt: Date.now() + 5 * 60 * 1000
          });
          setAllOrders((prev) => prev.map((o) => (o.id === data.order.id ? data.order : o)));
          void syncOrderToFirestore(data.order);
        }
        if (data?.buyer?.id) {
          setAllUsers((prev) => prev.map((u) => (u.id === data.buyer.id ? data.buyer : u)));
          setCurrentUser((prev) => (prev?.id === data.buyer.id ? data.buyer : prev));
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

  const deleteProduct = async (id: string) => {
    try {
      const res = await apiFetch(`/api/admin/products/${id}`, {
        method: 'DELETE',
        headers: getAdminHeaders()
      });
      if (res.ok) {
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
