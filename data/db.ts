import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import {
  User,
  Product,
  Order,
  DepositRequest,
  WithdrawalRequest,
  Transaction,
  ReferralRecord,
  ReferralTrackingEvent,
  ReferralTrackingStats,
  RewardTask,
  ClaimHistoryItem,
  Banner,
  VideoBanner,
  SystemSettings,
  DepositNetworkConfig,
  WithdrawalMethodConfig,
  PaymentMethodBadge,
  PublicUserProfile,
  VerifiedAgent,
  AdminStats,
  NotificationLog,
  CompanyLicenseDocument,
  CompanyProfileInfo,
  OrderPaymentMode,
  OrderShippingInfo,
  ProductComment
} from '../src/types.js';
import { resolveAbsoluteApkUrl, normalizeReferralCodeInput } from '../src/utils/publicUrl.js';
import { resolveVideoThumbnailUrl } from '../src/utils/videoUrl.js';

const ALLOWED_PAYMENT_BADGES: PaymentMethodBadge[] = [
  'bkash',
  'nagad',
  'rocket',
  'upay',
  'phonepe',
  'gpay',
  'paytm',
  'upi',
  'esewa',
  'khalti',
  'imepay',
  'binance',
  'crypto'
];

function sanitizeWhatsappNumber(raw: unknown): string {
  const input = String(raw ?? '').trim();
  if (!input) return '';
  const strippedUrl = input.replace(/^https?:\/\/(api\.whatsapp\.com\/send\?phone=|wa\.me\/)/i, '').replace(/^wa\.me\//i, '');
  const compact = strippedUrl.replace(/[\s()-]/g, '');
  const hasPlus = compact.startsWith('+');
  const digits = compact.replace(/[^0-9]/g, '');
  if (digits.length < 6 || digits.length > 16 || !/^\+?[0-9]+$/.test(compact)) {
    throw new Error('Please enter a valid WhatsApp number (e.g. +88017XXXXXXXX).');
  }
  return hasPlus ? `+${digits}` : `+${digits}`;
}

function sanitizeTelegramLink(raw: unknown): string {
  const input = String(raw ?? '').trim();
  if (!input) return '';
  let cleaned = input
    .replace(/^https?:\/\/(t\.me|telegram\.me)\//i, '')
    .replace(/^(t\.me|telegram\.me)\//i, '')
    .replace(/^@+/, '')
    .split(/[?#]/)[0]
    .replace(/\/+$/, '')
    .trim();
  if (!/^(\+[A-Za-z0-9_-]{8,32}|[A-Za-z0-9_]{3,32})$/.test(cleaned)) {
    throw new Error('Please enter a valid Telegram username or link (e.g. @username or https://t.me/username).');
  }
  return `https://t.me/${cleaned}`;
}

const DEFAULT_PRODUCT_IMAGE = '/src/assets/images/ecommerce_smartwatch_pro_1796305014620.jpg';

function sanitizeProductImageUrl(raw: unknown): string {
  const input = String(raw ?? '').trim();
  if (!input) return DEFAULT_PRODUCT_IMAGE;
  if (input.startsWith('/src/assets/') || input.startsWith('/assets/') || input.startsWith('/uploads/')) {
    return input.slice(0, 500);
  }
  if (/^https?:\/\//i.test(input)) {
    return input.slice(0, 1000);
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(input) && input.length <= 2_500_000) {
    return input;
  }
  return DEFAULT_PRODUCT_IMAGE;
}

function sanitizeOptionalProductImageUrl(raw: unknown): string | null {
  const input = String(raw ?? '').trim();
  if (!input) return null;
  if (input.startsWith('/src/assets/') || input.startsWith('/assets/') || input.startsWith('/uploads/')) {
    return input.slice(0, 500);
  }
  if (/^https?:\/\//i.test(input)) {
    return input.slice(0, 1000);
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(input) && input.length <= 2_500_000) {
    return input;
  }
  return null;
}

function sanitizeProductImagesList(rawImages: unknown, fallbackPrimary?: unknown): string[] | undefined {
  const cleaned: string[] = [];
  if (Array.isArray(rawImages)) {
    for (const item of rawImages) {
      const valid = sanitizeOptionalProductImageUrl(item);
      if (valid && !cleaned.includes(valid)) {
        cleaned.push(valid);
        if (cleaned.length >= 8) break;
      }
    }
  }
  const primaryValid = sanitizeOptionalProductImageUrl(fallbackPrimary);
  if (cleaned.length === 0 && primaryValid) {
    cleaned.push(primaryValid);
  } else if (primaryValid && !cleaned.includes(primaryValid)) {
    cleaned.unshift(primaryValid);
    if (cleaned.length > 8) cleaned.length = 8;
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

function sanitizeProductVideoUrl(raw: unknown): string | undefined {
  const input = String(raw ?? '').trim();
  if (!input) return undefined;
  if (input.startsWith('/uploads/') || input.startsWith('/assets/')) {
    return input.slice(0, 500);
  }
  if (/^https?:\/\//i.test(input)) {
    return input.slice(0, 1000);
  }
  if (/^data:video\/(mp4|webm|quicktime|ogg);base64,/i.test(input) && input.length <= 8_000_000) {
    return input;
  }
  return undefined;
}

const SEED_DB_DIR = path.resolve(process.cwd(), 'data');
const SEED_DB_FILE = path.resolve(SEED_DB_DIR, 'database.json');
const IS_SERVERLESS_RUNTIME = Boolean(
  process.env.VERCEL ||
  process.env.VERCEL_ENV ||
  process.env.AWS_LAMBDA_FUNCTION_NAME ||
  process.env.NOW_REGION
);

function resolveDatabasePaths() {
  let seedDirWritable = false;
  if (!IS_SERVERLESS_RUNTIME) {
    try {
      if (!fs.existsSync(SEED_DB_DIR)) {
        fs.mkdirSync(SEED_DB_DIR, { recursive: true });
      }
      fs.accessSync(SEED_DB_DIR, fs.constants.W_OK);
      seedDirWritable = true;
    } catch {
      seedDirWritable = false;
    }
  }
  const runtimeDir = seedDirWritable
    ? SEED_DB_DIR
    : path.join(os.tmpdir(), 'crypto-earn-go');
  return {
    seedDir: SEED_DB_DIR,
    seedFile: SEED_DB_FILE,
    dbDir: runtimeDir,
    dbFile: path.join(runtimeDir, 'database.json'),
    dbTmpFile: path.join(runtimeDir, 'database.json.tmp'),
    uploadsDir: path.join(runtimeDir, 'uploads'),
    usingTmpFallback: !seedDirWritable
  };
}

const RESOLVED_DB_PATHS = resolveDatabasePaths();
const DB_DIR = RESOLVED_DB_PATHS.dbDir;
const DB_FILE = RESOLVED_DB_PATHS.dbFile;
const DB_TMP_FILE = RESOLVED_DB_PATHS.dbTmpFile;
export const UPLOADS_DIR = RESOLVED_DB_PATHS.uploadsDir;
export const IS_SERVERLESS_MEDIA_ENV = IS_SERVERLESS_RUNTIME;
const DEFAULT_ADMIN_PASSWORD = '55664411Aa';
export const VOLUME_VBADGE_THRESHOLD = 200;

type CloudDbProvider = 'upstash-kv' | 'firebase-rtdb' | 'none';

function resolveCloudDbConfig(): {
  provider: CloudDbProvider;
  url: string;
  token: string;
  key: string;
} {
  const kvUrl = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const kvToken = (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  const dbKey = (process.env.CEG_CLOUD_DB_KEY || 'ceg:database:v1').trim();
  if (kvUrl && kvToken) {
    return { provider: 'upstash-kv', url: kvUrl, token: kvToken, key: dbKey };
  }

  const firebaseUrl = (process.env.FIREBASE_DATABASE_URL || '').trim().replace(/\/+$/, '');
  const firebaseSecret = (process.env.FIREBASE_DATABASE_SECRET || '').trim();
  if (firebaseUrl) {
    return { provider: 'firebase-rtdb', url: firebaseUrl, token: firebaseSecret, key: 'ceg_database_v1' };
  }

  return { provider: 'none', url: '', token: '', key: dbKey };
}

export interface DatabaseSchema {
  users: User[];
  products: Product[];
  productComments: ProductComment[];
  orders: Order[];
  deposits: DepositRequest[];
  withdrawals: WithdrawalRequest[];
  transactions: Transaction[];
  referrals: ReferralRecord[];
  referralEvents: ReferralTrackingEvent[];
  referralTrackingTotals?: Record<string, { linkClicks: number; apkDownloads: number }>;
  claims: ClaimHistoryItem[];
  banners: Banner[];
  videoBanners: VideoBanner[];
  tasks: RewardTask[];
  settings: SystemSettings;
  auditLogs: { id: string; action: string; details: string; timestamp: string }[];
  notificationLogs: NotificationLog[];
  adminPassword: string;
  adminTokens: string[];
  adminTokenOwners?: Record<string, string>;
  revokedAdminJtis?: string[];
  userPasswordHashes?: Record<string, string>;
}

const DEFAULT_DEPOSIT_NETWORKS: DepositNetworkConfig[] = [
  {
    id: 'BEP20',
    code: 'BSC (BEP20)',
    name: 'BNB Smart Chain (BEP20)',
    shortLabel: 'USDT BEP-20',
    logoKey: 'bep20',
    walletAddress: '0x71C8A3297a760bF1c0678F45a1fA723c3B08bF49',
    minDeposit: 10,
    estimatedTime: '~2 mins',
    confirmations: '15 Block Confirmations',
    feeLabel: '0 USDT',
    explorerTxBase: 'https://bscscan.com/tx/',
    enabled: true
  },
  {
    id: 'TRC20',
    code: 'TRX (TRC20)',
    name: 'TRON (TRC20)',
    shortLabel: 'USDT TRC-20',
    logoKey: 'trc20',
    walletAddress: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
    minDeposit: 10,
    estimatedTime: '~1 min',
    confirmations: '1 Block Confirmation',
    feeLabel: '0 USDT',
    explorerTxBase: 'https://tronscan.org/#/transaction/',
    enabled: true
  },
  {
    id: 'SOL',
    code: 'SOL',
    name: 'Solana',
    shortLabel: 'USDT Solana',
    logoKey: 'sol',
    walletAddress: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
    minDeposit: 5,
    estimatedTime: '~1 min',
    confirmations: '1 Confirmation',
    feeLabel: '0 USDT',
    explorerTxBase: 'https://solscan.io/tx/',
    enabled: true
  },
  {
    id: 'POLYGON',
    code: 'MATIC (Polygon)',
    name: 'Polygon POS',
    shortLabel: 'USDT Polygon',
    logoKey: 'polygon',
    walletAddress: '0x71C8A3297a760bF1c0678F45a1fA723c3B08bF49',
    minDeposit: 5,
    estimatedTime: '~3 mins',
    confirmations: '128 Block Confirmations',
    feeLabel: '0 USDT',
    explorerTxBase: 'https://polygonscan.com/tx/',
    enabled: true
  },
  {
    id: 'ERC20',
    code: 'ETH (ERC20)',
    name: 'Ethereum (ERC20)',
    shortLabel: 'USDT ERC-20',
    logoKey: 'erc20',
    walletAddress: '0x71C8A3297a760bF1c0678F45a1fA723c3B08bF49',
    minDeposit: 20,
    estimatedTime: '~5 mins',
    confirmations: '6 Block Confirmations',
    feeLabel: '0 USDT',
    explorerTxBase: 'https://etherscan.io/tx/',
    enabled: true
  },
  {
    id: 'BINANCE_PAY',
    code: 'Binance Pay',
    name: 'Binance Pay (UID / Pay ID)',
    shortLabel: 'Binance Pay',
    logoKey: 'binance',
    walletAddress: '482910537',
    minDeposit: 5,
    estimatedTime: 'Instant (~30 secs)',
    confirmations: 'Instant Internal Transfer',
    feeLabel: '0 USDT',
    explorerTxBase: 'https://www.binance.com/',
    enabled: true
  },
  {
    id: 'BD_BKASH',
    code: 'bKash',
    name: 'bKash (Personal / Agent)',
    shortLabel: 'bKash',
    logoKey: 'bkash',
    walletAddress: '01711000111',
    minDeposit: 5,
    estimatedTime: '~3 mins',
    confirmations: 'TrxID Verification',
    feeLabel: '0%',
    explorerTxBase: 'https://www.bkash.com/',
    enabled: true
  },
  {
    id: 'BD_NAGAD',
    code: 'Nagad',
    name: 'Nagad (Personal / Agent)',
    shortLabel: 'Nagad',
    logoKey: 'nagad',
    walletAddress: '01811000222',
    minDeposit: 5,
    estimatedTime: '~3 mins',
    confirmations: 'TrxID Verification',
    feeLabel: '0%',
    explorerTxBase: 'https://nagad.com.bd/',
    enabled: true
  },
  {
    id: 'BD_ROCKET',
    code: 'Rocket',
    name: 'Rocket (DBBL Mobile Banking)',
    shortLabel: 'Rocket',
    logoKey: 'rocket',
    walletAddress: '019110003334',
    minDeposit: 5,
    estimatedTime: '~5 mins',
    confirmations: 'TrxID Verification',
    feeLabel: '0%',
    explorerTxBase: 'https://www.dutchbanglabank.com/',
    enabled: true
  },
  {
    id: 'BD_UPAY',
    code: 'Upay',
    name: 'Upay (UCB Mobile Banking)',
    shortLabel: 'Upay',
    logoKey: 'upay',
    walletAddress: '01611000444',
    minDeposit: 5,
    estimatedTime: '~5 mins',
    confirmations: 'TrxID Verification',
    feeLabel: '0%',
    explorerTxBase: 'https://www.upaybd.com/',
    enabled: true
  }
];

const DEFAULT_COMPANY_INFO: CompanyProfileInfo = {
  companyName: 'CryptoEarnGo Global Technologies Ltd.',
  registrationNumber: 'CEG-REG-2024-88412',
  jurisdiction: 'Singapore · ACRA Registered FinTech Entity',
  foundedYear: '2024',
  headquarters: '10 Marina Boulevard, Marina Bay Financial Centre, Singapore',
  officialEmail: 'support@cryptoearngo.com',
  officialWebsite: 'https://cryptoearngo.com',
  description:
    'CryptoEarnGo is a transparent Web3 cloud compute and USDT reward ecosystem operating automated BEP-20 settlements, verified partner payouts, and 24/7 user support.',
  licenses: []
};

const DEFAULT_WITHDRAWAL_METHODS: WithdrawalMethodConfig[] = [
  {
    id: 'BKASH',
    name: 'bKash',
    shortLabel: 'bKash',
    logoKey: 'bkash',
    accountNumber: '',
    minWithdrawal: 100,
    feePercent: 2.0,
    estimatedTime: '~5-15 mins',
    accountLabel: 'Your bKash Personal Number',
    accountPlaceholder: '01XXXXXXXXX (11-digit bKash number)',
    enabled: true
  },
  {
    id: 'NAGAD',
    name: 'Nagad',
    shortLabel: 'Nagad',
    logoKey: 'nagad',
    accountNumber: '',
    minWithdrawal: 100,
    feePercent: 2.0,
    estimatedTime: '~5-15 mins',
    accountLabel: 'Your Nagad Personal Number',
    accountPlaceholder: '01XXXXXXXXX (11-digit Nagad number)',
    enabled: true
  },
  {
    id: 'ROCKET',
    name: 'Rocket',
    shortLabel: 'Rocket',
    logoKey: 'rocket',
    accountNumber: '',
    minWithdrawal: 100,
    feePercent: 2.0,
    estimatedTime: '~5-20 mins',
    accountLabel: 'Your Rocket Account Number',
    accountPlaceholder: '01XXXXXXXXX (11 or 12-digit Rocket number)',
    enabled: true
  },
  {
    id: 'UPAY',
    name: 'Upay',
    shortLabel: 'Upay',
    logoKey: 'upay',
    accountNumber: '',
    minWithdrawal: 100,
    feePercent: 2.0,
    estimatedTime: '~5-15 mins',
    accountLabel: 'Your Upay Personal Number',
    accountPlaceholder: '01XXXXXXXXX (11-digit Upay number)',
    enabled: true
  }
];

function normalizeBdWithdrawalMethods(
  existing?: any[],
  fallbackMinBdt = 100,
  fallbackFeePercent = 2.0
): WithdrawalMethodConfig[] {
  const existingMap = new Map<string, any>();
  if (Array.isArray(existing)) {
    existing.forEach((m) => {
      if (m && typeof m.id === 'string') {
        existingMap.set(m.id.trim().toUpperCase(), m);
      }
    });
  }
  return DEFAULT_WITHDRAWAL_METHODS.map((def) => {
    const prev = existingMap.get(def.id);
    if (!prev) {
      return {
        ...def,
        minWithdrawal: Number.isFinite(Number(fallbackMinBdt)) && Number(fallbackMinBdt) >= 1 ? Number(fallbackMinBdt) : def.minWithdrawal,
        feePercent: Number.isFinite(Number(fallbackFeePercent)) && Number(fallbackFeePercent) >= 0 ? Number(fallbackFeePercent) : def.feePercent
      };
    }
    const prevMin = Number(prev.minWithdrawal);
    const prevFee = Number(prev.feePercent);
    return {
      ...def,
      enabled: prev.enabled !== undefined ? Boolean(prev.enabled) : def.enabled,
      minWithdrawal: Number.isFinite(prevMin) && prevMin >= 1 ? Number(prevMin.toFixed(2)) : def.minWithdrawal,
      feePercent: Number.isFinite(prevFee) && prevFee >= 0 && prevFee <= 50 ? Number(prevFee.toFixed(2)) : def.feePercent,
      estimatedTime: prev.estimatedTime ? String(prev.estimatedTime).trim().slice(0, 48) : def.estimatedTime
    };
  });
}

const DEFAULT_SETTINGS: SystemSettings = {
  usdtBep20Address: '0x71C8A3297a760bF1c0678F45a1fA723c3B08bF49',
  minDeposit: 10,
  depositNetworks: DEFAULT_DEPOSIT_NETWORKS,
  withdrawalMethods: DEFAULT_WITHDRAWAL_METHODS,
  withdrawalsEnabled: true,
  bdtExchangeRate: 120,
  minWithdrawalBdt: 100,
  minWithdrawal: 100,
  withdrawalFeePercent: 2.0,
  referralCommissionPercent: 10,
  firstTaskBonusPercent: 20,
  dailyClaimEnabled: true,
  dailyClaimTitle: 'Daily Claim Bonus',
  dailyClaimDescription: 'Collect your guaranteed daily USDT reward every 24 hours.',
  claimIntervalMinutes: 1440, // 24 hours
  claimRewardAmount: 0.5,
  whatsappLink: 'https://wa.me/15557892345',
  telegramLink: 'https://t.me/CryptoEarnGo_Official',
  appVersion: 'v2.5.0',
  apkDownloadUrl: resolveAbsoluteApkUrl('/downloads/CryptoEarnGo-v2.5.0.apk', 'v2.5.0'),
  apkReleaseNotes: 'Release v2.5.0: Real-time admin order panel with 1-tap customer field copy, top toast alerts, payment method icons, and instant sync.',
  forceUpdate: false,
  announcement: '🚀 Welcome to CryptoEarnGo! Multi-network USDT deposits & Bangladeshi BDT payouts (bKash, Nagad, Rocket, Upay) operate 24/7.',
  maintenanceMode: false,
  productDeliveryCharge: 2,
  companyInfo: DEFAULT_COMPANY_INFO
};

const INITIAL_PRODUCTS: Product[] = [
  {
    id: 'prod-1',
    title: 'AMOLED Smart Watch Pro',
    description: '1.43-inch ultra-bright AMOLED display, Bluetooth calling, 7-day battery backup, and IP68 water resistance.',
    price: 29,
    originalPrice: 39,
    image: '/src/assets/images/ecommerce_smartwatch_pro_1796305014620.jpg',
    category: 'Electronics',
    stock: 85,
    isAvailable: true,
    customOptions: [
      { name: 'Color', values: ['Midnight Black', 'Titanium Silver', 'Ocean Blue'] },
      { name: 'Strap', values: ['Sport Silicone', 'Classic Leather'] }
    ],
    features: ['1.43" HD AMOLED Display', 'IP68 Waterproof Rating', 'Heart Rate & Sleep Tracking', '7-Day Battery Life'],
    createdAt: new Date(Date.now() - 86400000 * 5).toISOString()
  },
  {
    id: 'prod-2',
    title: 'ANC Wireless Earbuds Pro',
    description: 'Active noise-cancelling stereo earbuds with 36-hour charging case, deep bass drivers, and low-latency mode.',
    price: 18,
    originalPrice: 26,
    image: '/src/assets/images/ecommerce_earbuds_anc_1796305014448.jpg',
    category: 'Audio',
    stock: 140,
    isAvailable: true,
    customOptions: [
      { name: 'Color', values: ['Matte Black', 'Pearl White'] },
      { name: 'Edition', values: ['Standard Case', 'Wireless Charge Case'] }
    ],
    features: ['Active Noise Cancellation', '36H Total Playback', 'Bluetooth 5.3 Low Latency', 'Type-C Fast Charging'],
    createdAt: new Date(Date.now() - 86400000 * 4).toISOString()
  },
  {
    id: 'prod-3',
    title: 'Waterproof Urban Laptop Backpack',
    description: 'Minimalist water-repellent commuter backpack with padded laptop compartment, anti-theft pocket, and ergonomic straps.',
    price: 24,
    originalPrice: 34,
    image: '/src/assets/images/ecommerce_urban_backpack_1796305015127.jpg',
    category: 'Fashion & Bags',
    stock: 64,
    isAvailable: true,
    customOptions: [
      { name: 'Color', values: ['Charcoal Grey', 'Navy Blue', 'Olive'] },
      { name: 'Size', values: ['15.6 Inch', '17 Inch'] }
    ],
    features: ['Waterproof Oxford Fabric', 'Padded Laptop Sleeve', 'Breathable Mesh Back', 'Anti-Theft Back Pocket'],
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString()
  },
  {
    id: 'prod-4',
    title: 'AirFlex Breathable Running Sneakers',
    description: 'Lightweight breathable knit mesh running shoes with responsive EVA cushioned sole for all-day comfort and grip.',
    price: 32,
    originalPrice: 45,
    image: '/src/assets/images/ecommerce_running_sneakers_1796305015830.jpg',
    category: 'Footwear',
    stock: 52,
    isAvailable: true,
    customOptions: [
      { name: 'Size', values: ['40', '41', '42', '43'] },
      { name: 'Color', values: ['Cloud White', 'Slate Black'] }
    ],
    features: ['Breathable Air-Mesh Upper', 'Shock-Absorbing EVA Sole', 'Non-Slip Rubber Outsole', 'Ultra-Lightweight Build'],
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString()
  },
  {
    id: 'prod-5',
    title: 'Compact Wireless Mechanical Keyboard',
    description: 'Tri-mode wireless 65% hot-swappable mechanical keyboard with dual-tone PBT keycaps and tactile typing feel.',
    price: 42,
    originalPrice: 55,
    image: '/src/assets/images/ecommerce_mechanical_keyboard_1796305015528.jpg',
    category: 'Accessories',
    stock: 38,
    isAvailable: true,
    customOptions: [
      { name: 'Color', values: ['Slate & Chalk', 'Midnight Black'] },
      { name: 'Switch', values: ['Linear Red', 'Tactile Brown'] }
    ],
    features: ['2.4GHz / Bluetooth / USB-C', 'Hot-Swappable Switches', 'Two-Tone PBT Keycaps', '3000mAh Battery'],
    createdAt: new Date(Date.now() - 86400000).toISOString()
  }
];

const INITIAL_BANNERS: Banner[] = [
  {
    id: 'ban-1',
    title: 'Earn USDT Daily with CryptoEarnGo',
    subtitle: 'Transparent activities & instant BEP-20 & BD Banking payouts',
    imageUrl: 'https://images.unsplash.com/photo-1621416894569-0f39ed31d247?auto=format&fit=crop&w=1200&q=80',
    badge: 'HOT EARNING',
    linkUrl: '/wallet'
  },
  {
    id: 'ban-3',
    title: 'Fast Mobile Banking & USDT Settlements',
    subtitle: 'Instant bKash, Nagad, Rocket, Upay & BEP-20 payouts within minutes',
    imageUrl: 'https://images.unsplash.com/photo-1622979135225-d2ba269bc1df?auto=format&fit=crop&w=1200&q=80',
    badge: 'FAST PAYOUT',
    linkUrl: '/wallet'
  }
];

const INITIAL_VIDEO_BANNERS: VideoBanner[] = [
  {
    id: 'vid-1',
    title: 'Getting Started: Deposit & Claim USDT',
    description: 'Learn how to submit your BEP-20 transaction ID and claim daily rewards on Android.',
    videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
    thumbnail: 'https://images.unsplash.com/photo-1642543492481-44e81e3914a7?auto=format&fit=crop&w=800&q=80',
    duration: '1:45'
  },
  {
    id: 'vid-2',
    title: 'Understanding BEP-20 Low Fee Network',
    description: 'Why BNB Smart Chain powers lightning-fast, ultra-low gas fee transactions.',
    videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
    thumbnail: 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&w=800&q=80',
    duration: '2:15'
  }
];

const INITIAL_TASKS: RewardTask[] = [
  {
    id: 'task-hourly',
    title: 'Hourly Energy Claim',
    description: 'Activate your active cloud node and claim your hourly loyalty reward.',
    rewardAmount: 0.25,
    cooldownMinutes: 60,
    iconName: 'Clock',
    category: 'daily',
    actionText: 'Claim Reward'
  },
  {
    id: 'task-daily',
    title: 'Daily Market Check-In',
    description: 'Log in daily to maintain your loyalty streak and earn a bonus.',
    rewardAmount: 0.50,
    cooldownMinutes: 1440,
    iconName: 'CalendarCheck',
    category: 'daily',
    actionText: 'Check-In'
  },
  {
    id: 'task-telegram',
    title: 'Join Official Telegram Community',
    description: 'Join thousands of members for real-time announcements and community tips.',
    rewardAmount: 0.75,
    cooldownMinutes: 0,
    iconName: 'Send',
    category: 'social',
    actionUrl: 'https://t.me/CryptoEarnGo_Official',
    actionText: 'Join & Claim'
  },
  {
    id: 'task-quiz',
    title: 'Crypto Security Knowledge Quiz',
    description: 'Complete 3 quick questions about private key and phishing safety.',
    rewardAmount: 0.60,
    cooldownMinutes: 720,
    iconName: 'GraduationCap',
    category: 'learning',
    actionText: 'Take Quiz'
  }
];

const INITIAL_USERS: User[] = [
  {
    id: 'CEG-882941',
    name: 'Alex Morgan',
    email: 'demo@cryptoearngo.com',
    avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80',
    balance: 0,
    totalEarned: 0,
    totalDeposited: 0,
    totalWithdrawn: 0,
    referralCode: 'CEG882',
    referralEarnings: 0,
    referralCount: 0,
    status: 'active',
    isVerified: true,
    paymentBadges: ['bkash', 'nagad', 'crypto', 'binance'],
    whatsappNumber: '+8801711000882',
    telegramLink: 'https://t.me/alexmorgan_ceg',
    notificationPrefs: { pushEnabled: true },
    role: 'user',
    createdAt: new Date(Date.now() - 86400000 * 10).toISOString(),
    lastLoginAt: new Date().toISOString()
  }
];

const INITIAL_DEPOSITS: DepositRequest[] = [];

const INITIAL_WITHDRAWALS: WithdrawalRequest[] = [];

const INITIAL_TRANSACTIONS: Transaction[] = [];

const INITIAL_ORDERS: Order[] = [];

const INITIAL_REFERRALS: ReferralRecord[] = [];

const INITIAL_CLAIMS: ClaimHistoryItem[] = [];

const LEGACY_FAKE_USER_IDS = new Set([
  'CEG-109432',
  'CEG-994102',
  'CEG-899659',
  'CEG-751334',
  'CEG-847918',
  'CEG-520708',
  'CEG-389433'
]);
const LEGACY_FAKE_DEPOSIT_IDS = new Set([
  'dep-101',
  'dep-102',
  'dep-103',
  'dep-bd-101',
  'dep-bd-102',
  'dep-1795340798922'
]);
const LEGACY_FAKE_WITHDRAWAL_IDS = new Set([
  'wth-201',
  'wth-202',
  'wth-bd-201',
  'wth-bd-202',
  'wth-mxcsbv1c-f08d14f2',
  'wth-mxcsbv0y-939041ed'
]);
const LEGACY_FAKE_ORDER_IDS = new Set([
  'ord-101',
  'ord-1794415822190',
  'ord-1794416349653'
]);
const LEGACY_FAKE_TX_IDS = new Set(['tx-1', 'tx-2', 'tx-3', 'tx-4', 'tx-5', 'tx-6', 'tx-7']);
const LEGACY_FAKE_REF_IDS = new Set(['ref-1']);
const LEGACY_FAKE_CLAIM_IDS = new Set(['clm-2']);

class DatabaseManager {
  private data: DatabaseSchema;
  private sseClients: Set<(event: string, data: any) => void> = new Set();
  private txNotificationHandler?: (tx: Transaction, user: User) => void | Promise<void>;
  private userByIdMap: Map<string, User> = new Map();
  private userByEmailMap: Map<string, User> = new Map();
  private userByRefCodeMap: Map<string, User> = new Map();
  private referralsByReferrerMap: Map<string, Map<string, ReferralRecord>> = new Map();
  private recentOrderRequestMap: Map<string, { orderId: string; txId: string; createdAtMs: number }> = new Map();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private writeInFlight = false;
  private writePending = false;
  private isDirty = false;
  private hydrationPromise: Promise<void> | null = null;
  private cloudHydrated = false;
  private lastCloudSyncAt = 0;
  private lastPersistError: string | null = null;

  constructor() {
    this.ensureDirExists();
    this.data = this.loadData();
    this.rebuildIndexes();
    this.syncAllUsersVolumeVBadge();

    if (typeof process !== 'undefined' && typeof process.once === 'function') {
      const flushOnExit = () => {
        this.flushSync();
      };
      process.once('beforeExit', flushOnExit);
      if (!IS_SERVERLESS_RUNTIME) {
        process.once('SIGINT', () => {
          this.flushSync();
          process.exit(0);
        });
        process.once('SIGTERM', () => {
          this.flushSync();
          process.exit(0);
        });
      }
    }

    if (!IS_SERVERLESS_RUNTIME && resolveCloudDbConfig().provider !== 'none') {
      void this.ensureHydrated();
    }
  }

  private makeUniqueId(prefix: string): string {
    return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
  }

  private rebuildIndexes() {
    this.userByIdMap.clear();
    this.userByEmailMap.clear();
    this.userByRefCodeMap.clear();
    this.referralsByReferrerMap.clear();

    if (!this.data.referralTrackingTotals || typeof this.data.referralTrackingTotals !== 'object') {
      this.data.referralTrackingTotals = {};
    }

    for (const u of this.data.users) {
      if (!u.id) {
        u.id = this.generateUniqueUserId();
      }
      this.userByIdMap.set(u.id.toUpperCase(), u);
      if (u.email) {
        this.userByEmailMap.set(u.email.trim().toLowerCase(), u);
      }
      let cleanRef = normalizeReferralCodeInput(u.referralCode);
      if (!cleanRef || cleanRef.length < 3 || this.userByRefCodeMap.has(cleanRef)) {
        cleanRef = this.generateUniqueReferralCode();
      }
      u.referralCode = cleanRef;
      this.userByRefCodeMap.set(cleanRef, u);
    }

    // Backfill referralTrackingTotals from any historical referralEvents if totals are empty
    if (
      Object.keys(this.data.referralTrackingTotals).length === 0 &&
      Array.isArray(this.data.referralEvents) &&
      this.data.referralEvents.length > 0
    ) {
      for (const evt of this.data.referralEvents) {
        if (!evt.referrerId) continue;
        const bucket = this.data.referralTrackingTotals[evt.referrerId] || {
          linkClicks: 0,
          apkDownloads: 0
        };
        if (evt.eventType === 'apk_download') {
          bucket.apkDownloads += 1;
        } else {
          bucket.linkClicks += 1;
        }
        this.data.referralTrackingTotals[evt.referrerId] = bucket;
      }
    }

    // Build deduplicated O(1) referral map keyed by referrerId -> referredUserId
    const dedupedList: ReferralRecord[] = [];
    for (const r of this.data.referrals || []) {
      if (!r.referrerId || !r.referredUserId) continue;
      let byReferred = this.referralsByReferrerMap.get(r.referrerId);
      if (!byReferred) {
        byReferred = new Map<string, ReferralRecord>();
        this.referralsByReferrerMap.set(r.referrerId, byReferred);
      }
      const targetUser = this.userByIdMap.get(r.referredUserId.toUpperCase());
      const derivedQualified =
        Boolean(r.isQualified) ||
        Boolean(r.firstTaskCompleted) ||
        (r.commissionEarned || 0) > 0 ||
        Boolean(targetUser?.firstTaskCompleted) ||
        (targetUser?.totalDeposited || 0) > 0;

      const existing = byReferred.get(r.referredUserId);
      if (!existing) {
        const normalizedRecord: ReferralRecord = {
          ...r,
          referredUserName: targetUser?.name || r.referredUserName,
          isQualified: derivedQualified,
          qualifiedAt: r.qualifiedAt || r.firstTaskCompletedAt,
          qualificationSource:
            r.qualificationSource ||
            (r.firstTaskCompleted ? 'first_task' : (r.commissionEarned || 0) > 0 ? 'deposit' : undefined)
        };
        byReferred.set(r.referredUserId, normalizedRecord);
        dedupedList.push(normalizedRecord);
      } else {
        existing.commissionEarned = Number(((existing.commissionEarned || 0) + (r.commissionEarned || 0)).toFixed(2));
        existing.firstTaskCompleted = Boolean(existing.firstTaskCompleted || r.firstTaskCompleted || targetUser?.firstTaskCompleted);
        existing.firstTaskBonusEarned = Math.max(existing.firstTaskBonusEarned || 0, r.firstTaskBonusEarned || 0);
        existing.firstTaskCompletedAt = existing.firstTaskCompletedAt || r.firstTaskCompletedAt;
        existing.isQualified = Boolean(existing.isQualified || derivedQualified);
        existing.qualifiedAt = existing.qualifiedAt || r.qualifiedAt || r.firstTaskCompletedAt;
        existing.qualificationSource = existing.qualificationSource || r.qualificationSource;
      }
    }

    // Include any user whose referredBy is set even if missing from referrals list
    for (const u of this.data.users) {
      if (!u.referredBy || u.referredBy === u.id) continue;
      const referrer = this.userByIdMap.get(u.referredBy.toUpperCase());
      if (!referrer) continue;
      let byReferred = this.referralsByReferrerMap.get(referrer.id);
      if (!byReferred) {
        byReferred = new Map<string, ReferralRecord>();
        this.referralsByReferrerMap.set(referrer.id, byReferred);
      }
      if (!byReferred.has(u.id)) {
        const derivedQualified = Boolean(u.firstTaskCompleted) || (u.totalDeposited || 0) > 0;
        const synthRecord: ReferralRecord = {
          id: `ref-user-${u.id}`,
          referrerId: referrer.id,
          referredUserId: u.id,
          referredUserName: u.name,
          commissionEarned: 0,
          firstTaskCompleted: Boolean(u.firstTaskCompleted),
          firstTaskBonusEarned: 0,
          isQualified: derivedQualified,
          qualificationSource: u.firstTaskCompleted ? 'first_task' : (u.totalDeposited || 0) > 0 ? 'deposit' : undefined,
          createdAt: u.createdAt
        };
        byReferred.set(u.id, synthRecord);
        dedupedList.push(synthRecord);
      }
    }

    this.data.referrals = dedupedList;
    for (const [referrerId, byReferred] of this.referralsByReferrerMap.entries()) {
      const refUser = this.userByIdMap.get(referrerId.toUpperCase());
      if (refUser) {
        refUser.referralCount = byReferred.size;
      }
    }
  }

  private syncAllUsersVolumeVBadge() {
    const volumeByUser = new Map<string, number>();
    for (const t of this.data.transactions || []) {
      if (t.status !== 'completed' || !t.userId) continue;
      volumeByUser.set(t.userId, (volumeByUser.get(t.userId) || 0) + Math.abs(t.amount || 0));
    }
    for (const u of this.data.users) {
      const txVolume = volumeByUser.get(u.id) || 0;
      const floor = (u.totalDeposited || 0) + (u.totalWithdrawn || 0);
      const totalVolume = Number(Math.max(txVolume, floor).toFixed(2));
      u.totalTransactionVolume = totalVolume;
      if ((u.totalDeposited || 0) >= VOLUME_VBADGE_THRESHOLD) {
        u.hasVolumeVBadge = true;
        if (!u.volumeBadgeUnlockedAt) {
          u.volumeBadgeUnlockedAt = new Date().toISOString();
        }
      } else {
        u.hasVolumeVBadge = false;
      }
    }
  }

  public onSuccessfulTransaction(handler: (tx: Transaction, user: User) => void | Promise<void>) {
    this.txNotificationHandler = handler;
  }

  private emitSuccessfulTransaction(tx: Transaction, user: User) {
    if (
      this.txNotificationHandler &&
      tx.status === 'completed' &&
      (tx.type === 'deposit' || tx.type === 'withdrawal')
    ) {
      Promise.resolve(this.txNotificationHandler(tx, user)).catch((err) => {
        console.error('[Notification Dispatch Error]:', err);
      });
    }
  }

  private ensureDirExists() {
    if (!fs.existsSync(DB_DIR)) {
      fs.mkdirSync(DB_DIR, { recursive: true });
    }
  }

  private readDatabaseFileFromDisk(): any | null {
    const candidateFiles = RESOLVED_DB_PATHS.usingTmpFallback
      ? [DB_FILE, SEED_DB_FILE]
      : [DB_FILE];

    for (const filePath of candidateFiles) {
      try {
        if (fs.existsSync(filePath)) {
          const fileContent = fs.readFileSync(filePath, 'utf-8');
          if (fileContent.trim()) {
            return JSON.parse(fileContent);
          }
        }
      } catch (err) {
        console.error(`Error reading database file (${filePath}):`, err);
      }
    }
    return null;
  }

  private normalizeLoadedData(parsed: any): DatabaseSchema {
    return {
          users: (parsed.users || INITIAL_USERS)
            .filter(
              (u: any) =>
                u?.id &&
                !LEGACY_FAKE_USER_IDS.has(u.id) &&
                !String(u.email || '').toLowerCase().startsWith('smoketest_')
            )
            .map((u: any) => {
            const { phone: _removedPhone, ...restUser } = u;
            const isVerified = u.isVerified !== undefined ? Boolean(u.isVerified) : u.id === 'CEG-882941';
            const paymentBadges: PaymentMethodBadge[] = isVerified
              ? Array.isArray(u.paymentBadges)
                ? Array.from(
                    new Set(
                      u.paymentBadges.filter((b: any) => ALLOWED_PAYMENT_BADGES.includes(b))
                    )
                  )
                : ['bkash', 'nagad', 'crypto', 'binance']
              : [];
            let whatsappNumber: string | undefined = undefined;
            if (isVerified) {
              if (u.whatsappNumber === undefined && u.id === 'CEG-882941') {
                whatsappNumber = '+8801711000882';
              } else if (typeof u.whatsappNumber === 'string' && u.whatsappNumber.trim()) {
                try {
                  whatsappNumber = sanitizeWhatsappNumber(u.whatsappNumber);
                } catch {
                  whatsappNumber = undefined;
                }
              }
            }
            let telegramLink: string | undefined = undefined;
            if (isVerified) {
              if (u.telegramLink === undefined && u.id === 'CEG-882941') {
                telegramLink = 'https://t.me/alexmorgan_ceg';
              } else if (typeof u.telegramLink === 'string' && u.telegramLink.trim()) {
                try {
                  telegramLink = sanitizeTelegramLink(u.telegramLink);
                } catch {
                  telegramLink = undefined;
                }
              }
            }
            const cleanBalance = Number(restUser.balance || 0);
            const cleanDeposited = Number(restUser.totalDeposited || 0);
            const cleanEarned = Number(restUser.totalEarned || 0);
            const cleanWithdrawn = Number(restUser.totalWithdrawn || 0);
            const cleanStateSeq =
              Number.isFinite(Number(restUser.stateSeq)) && Number(restUser.stateSeq) >= 1
                ? Math.floor(Number(restUser.stateSeq))
                : 1;
            const parsedLastAt = new Date(restUser.lastLoginAt || restUser.createdAt || 0).getTime();
            const cleanStateAt =
              Number.isFinite(Number(restUser.stateAt)) && Number(restUser.stateAt) > 0
                ? Number(restUser.stateAt)
                : Number.isFinite(parsedLastAt) && parsedLastAt > 0
                ? parsedLastAt
                : Date.now();
            return {
              ...restUser,
              balance: cleanBalance,
              totalDeposited: cleanDeposited,
              totalEarned: cleanEarned,
              totalWithdrawn: cleanWithdrawn,
              stateSeq: cleanStateSeq,
              stateAt: cleanStateAt,
              isVerified,
              paymentBadges,
              whatsappNumber: whatsappNumber || '',
              telegramLink: telegramLink || '',
              notificationPrefs: {
                pushEnabled: true
              }
            };
          }),
          products: (parsed.products || INITIAL_PRODUCTS).map((p: any) => {
            const legacyTitles = new Set([
              'Antminer Cloud Hashrate 10TH/s',
              'Crypto Trading Mastercourse & VIP Signals',
              'Titan Cold Hardware Key Card',
              'DeFi Automated Arbitrage Bot Access',
              'VIP Ambassador Tier',
              'VIP Ambassador Lifetime Tier'
            ]);
            if (legacyTitles.has(String(p?.title || '').trim())) {
              const replacement = INITIAL_PRODUCTS.find((ip) => ip.id === p.id);
              if (replacement) {
                return {
                  ...replacement,
                  stock: typeof p.stock === 'number' && p.stock > 0 ? p.stock : replacement.stock,
                  ...(typeof p.deliveryCharge === 'number' ? { deliveryCharge: p.deliveryCharge } : {})
                };
              }
            }
            return p;
          }),
          productComments: Array.isArray(parsed.productComments) ? parsed.productComments : [],
          orders: (Array.isArray(parsed.orders) ? parsed.orders : INITIAL_ORDERS)
            .filter(
              (o: any) =>
                o?.id &&
                !LEGACY_FAKE_ORDER_IDS.has(o.id) &&
                !LEGACY_FAKE_USER_IDS.has(o.userId)
            )
            .map((o: any) => ({
              ...o,
              quantity: typeof o.quantity === 'number' && o.quantity >= 1 ? Math.floor(o.quantity) : 1
            })),
          deposits: (Array.isArray(parsed.deposits) ? parsed.deposits : INITIAL_DEPOSITS).filter(
            (d: any) =>
              d?.id &&
              !LEGACY_FAKE_DEPOSIT_IDS.has(d.id) &&
              !LEGACY_FAKE_USER_IDS.has(d.userId)
          ),
          withdrawals: (Array.isArray(parsed.withdrawals) ? parsed.withdrawals : INITIAL_WITHDRAWALS).filter(
            (w: any) =>
              w?.id &&
              !LEGACY_FAKE_WITHDRAWAL_IDS.has(w.id) &&
              !LEGACY_FAKE_USER_IDS.has(w.userId)
          ),
          transactions: (Array.isArray(parsed.transactions) ? parsed.transactions : INITIAL_TRANSACTIONS).filter(
            (t: any) =>
              t?.id &&
              !LEGACY_FAKE_TX_IDS.has(t.id) &&
              !String(t.id).startsWith('tx-test-') &&
              !LEGACY_FAKE_USER_IDS.has(t.userId)
          ),
          referrals: (Array.isArray(parsed.referrals) ? parsed.referrals : INITIAL_REFERRALS).filter(
            (r: any) =>
              r?.id &&
              !LEGACY_FAKE_REF_IDS.has(r.id) &&
              !LEGACY_FAKE_USER_IDS.has(r.referredUserId)
          ),
          referralEvents: Array.isArray(parsed.referralEvents) ? parsed.referralEvents : [],
          referralTrackingTotals:
            parsed.referralTrackingTotals && typeof parsed.referralTrackingTotals === 'object'
              ? parsed.referralTrackingTotals
              : {},
          claims: (Array.isArray(parsed.claims) ? parsed.claims : INITIAL_CLAIMS).filter(
            (c: any) =>
              c?.id &&
              !LEGACY_FAKE_CLAIM_IDS.has(c.id) &&
              !LEGACY_FAKE_USER_IDS.has(c.userId)
          ),
          banners: (Array.isArray(parsed.banners) ? parsed.banners : INITIAL_BANNERS).filter(
            (b: any) =>
              b?.id !== 'ban-2' &&
              !String(b?.linkUrl || '').includes('referrals') &&
              !String(b?.title || '').toLowerCase().includes('invite friends')
          ),
          videoBanners: parsed.videoBanners || INITIAL_VIDEO_BANNERS,
          tasks: (Array.isArray(parsed.tasks) ? parsed.tasks : INITIAL_TASKS).filter(
            (t: any) => t?.id !== 'task-share' && !String(t?.title || '').toLowerCase().includes('referral')
          ),
          settings: (() => {
            const mergedSettings = { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) };
            if (parsed.settings?.dailyClaimEnabled === undefined) {
              mergedSettings.dailyClaimEnabled = true;
              mergedSettings.claimIntervalMinutes = 1440;
              if (!parsed.settings?.claimRewardAmount || parsed.settings.claimRewardAmount === 0.25) {
                mergedSettings.claimRewardAmount = 0.5;
              }
            }
            const existingNets = Array.isArray(parsed.settings?.depositNetworks)
              ? parsed.settings.depositNetworks.map((net: any) => ({
                  ...net,
                  logoKey: net.logoKey || undefined
                }))
              : DEFAULT_DEPOSIT_NETWORKS.map((net) =>
                  net.id === 'BEP20'
                    ? {
                        ...net,
                        walletAddress: mergedSettings.usdtBep20Address || net.walletAddress,
                        minDeposit: mergedSettings.minDeposit || net.minDeposit
                      }
                    : { ...net }
                );
            if (
              !parsed.settings?.binancePayInitialized &&
              !existingNets.some(
                (net: any) =>
                  String(net?.id || '').toUpperCase().includes('BINANCE') ||
                  String(net?.logoKey || '').toLowerCase() === 'binance'
              )
            ) {
              const binanceDefault = DEFAULT_DEPOSIT_NETWORKS.find((n) => n.id === 'BINANCE_PAY');
              if (binanceDefault) existingNets.push({ ...binanceDefault });
            }
            if (!parsed.settings?.bdBankingDepositInitialized) {
              for (const bdId of ['BD_BKASH', 'BD_NAGAD', 'BD_ROCKET', 'BD_UPAY']) {
                const keyWord = bdId.replace('BD_', '').toLowerCase();
                const exists = existingNets.some(
                  (net: any) =>
                    String(net?.id || '').toUpperCase() === bdId ||
                    String(net?.logoKey || '').toLowerCase() === keyWord ||
                    String(net?.id || '').toUpperCase() === keyWord.toUpperCase()
                );
                if (!exists) {
                  const def = DEFAULT_DEPOSIT_NETWORKS.find((n) => n.id === bdId);
                  if (def) existingNets.push({ ...def });
                }
              }
            }
            mergedSettings.binancePayInitialized = true;
            mergedSettings.bdBankingDepositInitialized = true;
            mergedSettings.depositNetworks = existingNets;
            const hasBdMethods =
              Array.isArray(parsed.settings?.withdrawalMethods) &&
              parsed.settings.withdrawalMethods.some((m: any) =>
                ['BKASH', 'NAGAD', 'ROCKET', 'UPAY'].includes(String(m?.id || '').toUpperCase())
              );
            mergedSettings.withdrawalsEnabled =
              parsed.settings?.withdrawalsEnabled !== undefined ? Boolean(parsed.settings.withdrawalsEnabled) : true;
            mergedSettings.bdtExchangeRate =
              Number.isFinite(Number(parsed.settings?.bdtExchangeRate)) && Number(parsed.settings.bdtExchangeRate) > 0
                ? Number(parsed.settings.bdtExchangeRate)
                : 120;
            mergedSettings.minWithdrawalBdt =
              hasBdMethods && Number.isFinite(Number(parsed.settings?.minWithdrawalBdt)) && Number(parsed.settings.minWithdrawalBdt) >= 1
                ? Number(parsed.settings.minWithdrawalBdt)
                : 100;
            mergedSettings.minWithdrawal = mergedSettings.minWithdrawalBdt;
            mergedSettings.withdrawalFeePercent =
              hasBdMethods && Number.isFinite(Number(parsed.settings?.withdrawalFeePercent))
                ? Number(parsed.settings.withdrawalFeePercent)
                : 2.0;
            mergedSettings.withdrawalMethods = normalizeBdWithdrawalMethods(
              hasBdMethods ? parsed.settings?.withdrawalMethods : undefined,
              mergedSettings.minWithdrawalBdt,
              mergedSettings.withdrawalFeePercent
            );
            mergedSettings.apkDownloadUrl = resolveAbsoluteApkUrl(
              mergedSettings.apkDownloadUrl,
              mergedSettings.appVersion
            );
            mergedSettings.productDeliveryCharge =
              Number.isFinite(Number(parsed.settings?.productDeliveryCharge)) &&
              Number(parsed.settings.productDeliveryCharge) >= 0
                ? Number(Number(parsed.settings.productDeliveryCharge).toFixed(2))
                : 2;
            return mergedSettings;
          })(),
          auditLogs: parsed.auditLogs || [],
          notificationLogs: (parsed.notificationLogs || [])
            .filter((n: any) => n.transactionType === 'deposit' || n.transactionType === 'withdrawal')
            .map((n: any) => ({
              id: n.id,
              userId: n.userId,
              userName: n.userName,
              channel: 'push' as const,
              title: n.title,
              message: n.message,
              transactionType: n.transactionType,
              amount: n.amount,
              transactionId: n.transactionId,
              pushStatus: n.pushStatus || 'sent',
              providerInfo: n.providerInfo,
              createdAt: n.createdAt
            })),
          adminPassword:
            typeof parsed.adminPassword === 'string' && parsed.adminPassword.length > 0
              ? parsed.adminPassword
              : DEFAULT_ADMIN_PASSWORD,
          adminTokens: Array.isArray(parsed.adminTokens) ? parsed.adminTokens : [],
          adminTokenOwners:
            parsed.adminTokenOwners && typeof parsed.adminTokenOwners === 'object'
              ? parsed.adminTokenOwners
              : {},
          revokedAdminJtis: Array.isArray(parsed.revokedAdminJtis) ? parsed.revokedAdminJtis.slice(-100) : [],
          userPasswordHashes:
            parsed.userPasswordHashes && typeof parsed.userPasswordHashes === 'object'
              ? parsed.userPasswordHashes
              : {}
    };
  }

  private loadData(): DatabaseSchema {
    try {
      const parsed = this.readDatabaseFileFromDisk();
      if (parsed && typeof parsed === 'object') {
        const normalized = this.normalizeLoadedData(parsed);
        if (RESOLVED_DB_PATHS.usingTmpFallback && !fs.existsSync(DB_FILE)) {
          this.saveDataSync(normalized);
        }
        return normalized;
      }
    } catch (e) {
      console.error('Error loading database file, falling back to seed data:', e);
    }

    const initialData: DatabaseSchema = {
      users: INITIAL_USERS,
      products: INITIAL_PRODUCTS,
      productComments: [],
      orders: INITIAL_ORDERS,
      deposits: INITIAL_DEPOSITS,
      withdrawals: INITIAL_WITHDRAWALS,
      transactions: INITIAL_TRANSACTIONS,
      referrals: INITIAL_REFERRALS,
      referralEvents: [],
      referralTrackingTotals: {},
      claims: INITIAL_CLAIMS,
      banners: INITIAL_BANNERS,
      videoBanners: INITIAL_VIDEO_BANNERS,
      tasks: INITIAL_TASKS,
      settings: DEFAULT_SETTINGS,
      auditLogs: [
        {
          id: 'log-1',
          action: 'SYSTEM_BOOT',
          details: 'CryptoEarnGo Cloud Backend and Database Initialized successfully',
          timestamp: new Date().toISOString()
        }
      ],
      notificationLogs: [],
      adminPassword: DEFAULT_ADMIN_PASSWORD,
      adminTokens: [],
      adminTokenOwners: {},
      revokedAdminJtis: [],
      userPasswordHashes: {}
    };
    this.saveDataSync(initialData);
    return initialData;
  }

  private async fetchCloudSnapshot(): Promise<any | null> {
    const cfg = resolveCloudDbConfig();
    if (cfg.provider === 'none') return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      if (cfg.provider === 'upstash-kv') {
        const res = await fetch(`${cfg.url}/get/${encodeURIComponent(cfg.key)}`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${cfg.token}` },
          signal: controller.signal
        });
        if (!res.ok) {
          throw new Error(`KV read failed with HTTP ${res.status}`);
        }
        const json: any = await res.json();
        if (!json || json.result === null || json.result === undefined) {
          return null;
        }
        return typeof json.result === 'string' ? JSON.parse(json.result) : json.result;
      }

      if (cfg.provider === 'firebase-rtdb') {
        const authQuery = cfg.token ? `?auth=${encodeURIComponent(cfg.token)}` : '';
        const res = await fetch(`${cfg.url}/${cfg.key}.json${authQuery}`, {
          method: 'GET',
          signal: controller.signal
        });
        if (!res.ok) {
          throw new Error(`Firebase RTDB read failed with HTTP ${res.status}`);
        }
        const json: any = await res.json();
        if (!json) return null;
        if (typeof json.payload === 'string') {
          return JSON.parse(json.payload);
        }
        return json;
      }
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private async pushCloudSnapshot(payloadJson: string): Promise<void> {
    const cfg = resolveCloudDbConfig();
    if (cfg.provider === 'none') return;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      if (cfg.provider === 'upstash-kv') {
        const res = await fetch(cfg.url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(['SET', cfg.key, payloadJson]),
          signal: controller.signal
        });
        if (!res.ok) {
          throw new Error(`KV write failed with HTTP ${res.status}`);
        }
        this.lastCloudSyncAt = Date.now();
        this.lastPersistError = null;
        return;
      }

      if (cfg.provider === 'firebase-rtdb') {
        const authQuery = cfg.token ? `?auth=${encodeURIComponent(cfg.token)}` : '';
        const res = await fetch(`${cfg.url}/${cfg.key}.json${authQuery}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            payload: payloadJson,
            updatedAt: new Date().toISOString()
          }),
          signal: controller.signal
        });
        if (!res.ok) {
          throw new Error(`Firebase RTDB write failed with HTTP ${res.status}`);
        }
        this.lastCloudSyncAt = Date.now();
        this.lastPersistError = null;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  public async ensureHydrated(forceRefresh = false): Promise<void> {
    const cfg = resolveCloudDbConfig();
    if (cfg.provider === 'none') {
      return;
    }
    if (this.isDirty) {
      return;
    }
    const freshnessWindowMs = IS_SERVERLESS_RUNTIME ? 1500 : 15000;
    if (!forceRefresh && this.cloudHydrated && Date.now() - this.lastCloudSyncAt < freshnessWindowMs) {
      return;
    }
    if (this.hydrationPromise) {
      return this.hydrationPromise;
    }

    this.hydrationPromise = (async () => {
      try {
        const remoteParsed = await this.fetchCloudSnapshot();
        if (remoteParsed && typeof remoteParsed === 'object' && Array.isArray(remoteParsed.users)) {
          const normalizedRemote = this.normalizeLoadedData(remoteParsed);
          this.data = this.mergeHydratedData(this.data, normalizedRemote);
          this.rebuildIndexes();
          this.syncAllUsersVolumeVBadge();
          this.ensureDirExists();
          const payload = JSON.stringify(this.data);
          await fs.promises.writeFile(DB_TMP_FILE, payload, 'utf-8');
          await fs.promises.rename(DB_TMP_FILE, DB_FILE);
          this.isDirty = false;
        } else if (!this.cloudHydrated) {
          await this.pushCloudSnapshot(JSON.stringify(this.data));
        }
        this.cloudHydrated = true;
        this.lastCloudSyncAt = Date.now();
        this.lastPersistError = null;
      } catch (err: any) {
        this.lastPersistError = err?.message || 'Cloud DB sync error';
        console.error('[Database Cloud Hydration Warning]:', this.lastPersistError);
      } finally {
        this.hydrationPromise = null;
      }
    })();

    return this.hydrationPromise;
  }

  private mergeHydratedData(current: DatabaseSchema, remote: DatabaseSchema): DatabaseSchema {
    const rankTxStatus = (s?: string) => (s === 'approved' || s === 'rejected' || s === 'completed' ? 3 : 1);
    const rankOrderStatus = (s?: string) => (s === 'completed' || s === 'cancelled' ? 3 : 1);

    const mergeById = <T extends { id: string }>(
      localList: T[],
      remoteList: T[],
      resolveConflict: (localItem: T, remoteItem: T) => T
    ): T[] => {
      const map = new Map<string, T>();
      for (const item of localList || []) {
        if (item?.id) map.set(item.id, item);
      }
      for (const item of remoteList || []) {
        if (!item?.id) continue;
        const existing = map.get(item.id);
        map.set(item.id, existing ? resolveConflict(existing, item) : item);
      }
      return Array.from(map.values());
    };

    const pickNewerHydratedUser = (localUser: User, remoteUser: User): User => {
      const lSeq = Number(localUser.stateSeq || 0);
      const rSeq = Number(remoteUser.stateSeq || 0);
      if (rSeq > lSeq) return { ...localUser, ...remoteUser };
      if (lSeq > rSeq) return { ...remoteUser, ...localUser };
      const lAt = Number(localUser.stateAt || 0);
      const rAt = Number(remoteUser.stateAt || 0);
      if (rAt > lAt) return { ...localUser, ...remoteUser };
      if (lAt > rAt) return { ...remoteUser, ...localUser };
      const lFoot =
        Number(localUser.balance || 0) +
        Number(localUser.totalDeposited || 0) +
        Number(localUser.totalWithdrawn || 0) +
        Number(localUser.totalEarned || 0);
      const rFoot =
        Number(remoteUser.balance || 0) +
        Number(remoteUser.totalDeposited || 0) +
        Number(remoteUser.totalWithdrawn || 0) +
        Number(remoteUser.totalEarned || 0);
      return lFoot > rFoot ? { ...remoteUser, ...localUser } : { ...localUser, ...remoteUser };
    };

    return {
      ...remote,
      users: mergeById(current.users, remote.users, pickNewerHydratedUser),
      userPasswordHashes: {
        ...(current.userPasswordHashes || {}),
        ...(remote.userPasswordHashes || {})
      },
      deposits: mergeById(current.deposits, remote.deposits, (l, r) =>
        rankTxStatus(r.status) >= rankTxStatus(l.status) ? { ...l, ...r } : { ...r, ...l }
      ).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
      withdrawals: mergeById(current.withdrawals, remote.withdrawals, (l, r) =>
        rankTxStatus(r.status) >= rankTxStatus(l.status) ? { ...l, ...r } : { ...r, ...l }
      ).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
      orders: mergeById(current.orders, remote.orders, (l, r) => {
        const base = rankOrderStatus(r.status) >= rankOrderStatus(l.status) ? { ...l, ...r } : { ...r, ...l };
        return {
          ...base,
          daysClaimed: Math.max(l.daysClaimed || 0, r.daysClaimed || 0),
          totalEarnedFromOrder: Math.max(l.totalEarnedFromOrder || 0, r.totalEarnedFromOrder || 0)
        };
      }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
      transactions: mergeById(current.transactions, remote.transactions, (l, r) =>
        rankTxStatus(r.status) >= rankTxStatus(l.status) ? { ...l, ...r } : { ...r, ...l }
      ).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
      claims: mergeById(current.claims, remote.claims, (l, r) => ({ ...l, ...r })),
      referrals: mergeById(current.referrals, remote.referrals, (l, r) => ({
        ...l,
        ...r,
        commissionEarned: Math.max(l.commissionEarned || 0, r.commissionEarned || 0),
        ...(typeof l.firstTaskBonusEarned === 'number' || typeof r.firstTaskBonusEarned === 'number'
          ? { firstTaskBonusEarned: Math.max(l.firstTaskBonusEarned || 0, r.firstTaskBonusEarned || 0) }
          : {})
      })),
      productComments: mergeById(current.productComments || [], remote.productComments || [], (l, r) => ({
        ...l,
        ...r
      })),
      auditLogs: mergeById(current.auditLogs || [], remote.auditLogs || [], (l, r) => ({ ...l, ...r })).slice(-300),
      notificationLogs: mergeById(current.notificationLogs || [], remote.notificationLogs || [], (l, r) => ({
        ...l,
        ...r
      })).slice(-300)
    };
  }

  public shouldFlushSynchronously(): boolean {
    return IS_SERVERLESS_RUNTIME || resolveCloudDbConfig().provider !== 'none';
  }

  public isCloudConfigured(): boolean {
    return resolveCloudDbConfig().provider !== 'none';
  }

  private touchUserState(user: User): void {
    const prevSeq = Number.isFinite(Number(user.stateSeq)) ? Math.floor(Number(user.stateSeq)) : 0;
    const prevAt = Number.isFinite(Number(user.stateAt)) ? Number(user.stateAt) : 0;
    user.stateSeq = Math.max(1, prevSeq + 1);
    user.stateAt = Math.max(Date.now(), prevAt + 1);
  }

  public getSseClientsCount(): number {
    return this.sseClients.size;
  }

  public getStorageDiagnostics() {
    const cfg = resolveCloudDbConfig();
    return {
      runtime: IS_SERVERLESS_RUNTIME ? 'serverless' : 'node',
      storageMode: cfg.provider !== 'none'
        ? cfg.provider
        : RESOLVED_DB_PATHS.usingTmpFallback
          ? 'ephemeral-tmp'
          : 'local-disk',
      cloudProvider: cfg.provider,
      cloudConfigured: cfg.provider !== 'none',
      cloudHydrated: this.cloudHydrated,
      usingTmpFallback: RESOLVED_DB_PATHS.usingTmpFallback,
      writable: true,
      usersCount: this.data.users.length,
      transactionsCount: this.data.transactions.length,
      depositsCount: this.data.deposits.length,
      withdrawalsCount: this.data.withdrawals.length,
      ordersCount: this.data.orders.length,
      sseClientsCount: this.sseClients.size,
      lastCloudSyncAt: this.lastCloudSyncAt ? new Date(this.lastCloudSyncAt).toISOString() : null,
      lastPersistError: this.lastPersistError
    };
  }

  private saveDataSync(data: DatabaseSchema) {
    try {
      this.ensureDirExists();
      const payload = JSON.stringify(data);
      fs.writeFileSync(DB_TMP_FILE, payload, 'utf-8');
      fs.renameSync(DB_TMP_FILE, DB_FILE);
      this.isDirty = false;
    } catch (e: any) {
      this.lastPersistError = e?.message || 'Failed to persist database file';
      console.error('Failed to persist database file:', e);
    }
  }

  public flushSync() {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.isDirty) {
      this.saveDataSync(this.data);
    }
  }

  public async flushNow(): Promise<void> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.writeInFlight) {
      this.writePending = true;
    }
    const hadDirty = this.isDirty;
    await this.flushAsync();
    if (!hadDirty && resolveCloudDbConfig().provider !== 'none' && !this.cloudHydrated) {
      await this.ensureHydrated();
    }
  }

  private async flushAsync() {
    if (this.writeInFlight) {
      this.writePending = true;
      return;
    }
    this.writeInFlight = true;
    try {
      while (this.isDirty || this.writePending) {
        this.writePending = false;
        this.isDirty = false;
        this.ensureDirExists();
        const payload = JSON.stringify(this.data);
        await fs.promises.writeFile(DB_TMP_FILE, payload, 'utf-8');
        await fs.promises.rename(DB_TMP_FILE, DB_FILE);
        if (resolveCloudDbConfig().provider !== 'none') {
          await this.pushCloudSnapshot(payload);
        }
      }
    } catch (e: any) {
      this.lastPersistError = e?.message || 'Async database persistence error';
      console.error('Failed to asynchronously persist database file:', e);
    } finally {
      this.writeInFlight = false;
    }
  }

  public subscribeSSE(client: (event: string, data: any) => void) {
    this.sseClients.add(client);
    return () => {
      this.sseClients.delete(client);
    };
  }

  private emitTransactionEvent(
    event: 'transaction_created' | 'transaction_updated',
    transaction: Transaction | undefined,
    user?: User
  ) {
    if (!transaction) return;
    this.broadcast(event, {
      transaction,
      ...(user ? { user } : {})
    });
  }

  public broadcast(event: string, payload: any) {
    for (const client of this.sseClients) {
      try {
        client(event, payload);
      } catch (e: any) {
        console.error('[SSE Broadcast Client Error]:', event, e?.message || e);
        this.sseClients.delete(client);
      }
    }
  }

  public logAudit(action: string, details: string) {
    const log = {
      id: this.makeUniqueId('log'),
      action,
      details,
      timestamp: new Date().toISOString()
    };
    this.data.auditLogs.unshift(log);
    if (this.data.auditLogs.length > 500) {
      this.data.auditLogs.pop();
    }
    this.save();
    this.broadcast('audit_log', log);
  }

  private save() {
    this.isDirty = true;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.flushAsync();
    }, 40);
  }

  // --- SETTINGS & DEPOSIT MARKETS ---
  private sanitizeExplorerUrl(raw: unknown): string {
    const val = typeof raw === 'string' ? raw.trim() : '';
    if (!val) return 'https://bscscan.com/tx/';
    try {
      const parsed = new URL(val);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return val.slice(0, 300);
      }
    } catch {
      // fallback
    }
    return 'https://bscscan.com/tx/';
  }

  private sanitizeDepositNetwork(raw: any): DepositNetworkConfig {
    if (!raw || typeof raw !== 'object') {
      throw new Error('Invalid market configuration.');
    }
    const rawId = String(raw.id || raw.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 24);
    if (!rawId) {
      throw new Error('Market ID is required.');
    }

    const name = String(raw.name || raw.code || rawId).trim().slice(0, 80);
    const code = String(raw.code || rawId).trim().slice(0, 40);
    const shortLabel = String(raw.shortLabel || `USDT ${rawId}`).trim().slice(0, 40);
    const logoKey = typeof raw.logoKey === 'string' && raw.logoKey.trim()
      ? raw.logoKey.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24)
      : undefined;
    const walletAddress = String(raw.walletAddress || '').trim().slice(0, 200);
    const enabled = raw.enabled !== undefined ? Boolean(raw.enabled) : true;
    const minDepNum = Number(raw.minDeposit);
    if (!Number.isFinite(minDepNum) || minDepNum < 0.1 || minDepNum > 1000000) {
      throw new Error(`Minimum deposit for ${name} must be between 0.1 and 1,000,000.`);
    }
    if (enabled && walletAddress.length < 4) {
      throw new Error(`Please provide a valid deposit address for enabled market (${name}).`);
    }

    return {
      id: rawId,
      code,
      name,
      shortLabel,
      ...(logoKey ? { logoKey } : {}),
      walletAddress,
      minDeposit: Number(minDepNum.toFixed(4)),
      estimatedTime: String(raw.estimatedTime || '~2 mins').trim().slice(0, 48),
      confirmations: String(raw.confirmations || '1 Confirmation').trim().slice(0, 64),
      feeLabel: String(raw.feeLabel || '0 USDT').trim().slice(0, 32),
      explorerTxBase: this.sanitizeExplorerUrl(raw.explorerTxBase),
      enabled
    };
  }

  private sanitizeCompanyInfo(raw: any): CompanyProfileInfo {
    const base = this.data?.settings?.companyInfo || DEFAULT_COMPANY_INFO;
    const rawLicenses = Array.isArray(raw?.licenses) ? raw.licenses : base.licenses || [];
    const licenses: CompanyLicenseDocument[] = rawLicenses
      .slice(0, 20)
      .map((doc: any, idx: number): CompanyLicenseDocument | null => {
        const imageUrl = String(doc?.imageUrl || '').trim();
        const isSafeImage =
          imageUrl.startsWith('data:image/') ||
          imageUrl.startsWith('https://') ||
          imageUrl.startsWith('http://') ||
          imageUrl.startsWith('/');
        if (!imageUrl || !isSafeImage || imageUrl.length > 2_500_000) return null;
        return {
          id: String(doc?.id || `lic-${Date.now()}-${idx}`).trim().slice(0, 64),
          title: String(doc?.title || 'Company License Document').trim().slice(0, 120),
          documentNumber: doc?.documentNumber ? String(doc.documentNumber).trim().slice(0, 80) : undefined,
          issuingAuthority: doc?.issuingAuthority ? String(doc.issuingAuthority).trim().slice(0, 120) : undefined,
          imageUrl,
          uploadedAt: String(doc?.uploadedAt || new Date().toISOString())
        };
      })
      .filter((item: CompanyLicenseDocument | null): item is CompanyLicenseDocument => Boolean(item));

    return {
      companyName: String(raw?.companyName ?? base.companyName ?? 'CryptoEarnGo Global Technologies Ltd.')
        .trim()
        .slice(0, 140),
      registrationNumber: String(raw?.registrationNumber ?? base.registrationNumber ?? '').trim().slice(0, 80),
      jurisdiction: String(raw?.jurisdiction ?? base.jurisdiction ?? '').trim().slice(0, 120),
      foundedYear: String(raw?.foundedYear ?? base.foundedYear ?? '').trim().slice(0, 16),
      headquarters: String(raw?.headquarters ?? base.headquarters ?? '').trim().slice(0, 220),
      officialEmail: String(raw?.officialEmail ?? base.officialEmail ?? '').trim().slice(0, 120),
      officialWebsite: String(raw?.officialWebsite ?? base.officialWebsite ?? '').trim().slice(0, 200),
      description: String(raw?.description ?? base.description ?? '').trim().slice(0, 1200),
      licenses
    };
  }

  private sanitizeWithdrawalMethod(raw: any): WithdrawalMethodConfig {
    if (!raw || typeof raw !== 'object') {
      throw new Error('Invalid withdrawal method configuration.');
    }
    const rawId = String(raw.id || raw.shortLabel || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 24);
    if (!rawId) {
      throw new Error('Withdrawal method ID is required.');
    }

    const baseDef = DEFAULT_WITHDRAWAL_METHODS.find((d) => d.id === rawId);
    const name = String(raw.name || baseDef?.name || raw.shortLabel || rawId).trim().slice(0, 60);
    const shortLabel = String(raw.shortLabel || baseDef?.shortLabel || name || rawId).trim().slice(0, 40);
    const logoKey = String(raw.logoKey || baseDef?.logoKey || rawId)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 24) || 'bkash';
    const accountNumber = String(raw.accountNumber ?? '').trim().slice(0, 140);
    const enabled = raw.enabled !== undefined ? Boolean(raw.enabled) : true;
    const minWthNum = Number(raw.minWithdrawal ?? baseDef?.minWithdrawal ?? 100);
    if (!Number.isFinite(minWthNum) || minWthNum < 1 || minWthNum > 10000000) {
      throw new Error(`Minimum withdrawal for ${name} must be between ৳1 and ৳10,000,000 BDT.`);
    }
    const feeNum = raw.feePercent !== undefined ? Number(raw.feePercent) : (baseDef?.feePercent ?? 2.0);
    if (!Number.isFinite(feeNum) || feeNum < 0 || feeNum > 50) {
      throw new Error(`Transaction charge for ${name} must be between 0% and 50%.`);
    }

    return {
      id: rawId,
      name,
      shortLabel,
      logoKey,
      accountNumber,
      minWithdrawal: Number(minWthNum.toFixed(2)),
      feePercent: Number(feeNum.toFixed(2)),
      estimatedTime: String(raw.estimatedTime || baseDef?.estimatedTime || '~5-15 mins').trim().slice(0, 48),
      accountLabel: raw.accountLabel ? String(raw.accountLabel).trim().slice(0, 80) : baseDef?.accountLabel,
      accountPlaceholder: raw.accountPlaceholder ? String(raw.accountPlaceholder).trim().slice(0, 100) : baseDef?.accountPlaceholder,
      enabled
    };
  }

  public getSettings(): SystemSettings {
    if (!Array.isArray(this.data.settings.depositNetworks)) {
      this.data.settings.depositNetworks = DEFAULT_DEPOSIT_NETWORKS.map((net) =>
        net.id === 'BEP20'
          ? {
              ...net,
              walletAddress: this.data.settings.usdtBep20Address || net.walletAddress,
              minDeposit: this.data.settings.minDeposit || net.minDeposit
            }
          : { ...net }
      );
      this.data.settings.binancePayInitialized = true;
      this.data.settings.bdBankingDepositInitialized = true;
    } else {
      if (
        !this.data.settings.binancePayInitialized &&
        !this.data.settings.depositNetworks.some(
          (net) =>
            String(net.id || '').toUpperCase().includes('BINANCE') ||
            String(net.logoKey || '').toLowerCase() === 'binance'
        )
      ) {
        const binanceDefault = DEFAULT_DEPOSIT_NETWORKS.find((n) => n.id === 'BINANCE_PAY');
        if (binanceDefault) {
          this.data.settings.depositNetworks.push({ ...binanceDefault });
        }
        this.data.settings.binancePayInitialized = true;
      }
      if (!this.data.settings.bdBankingDepositInitialized) {
        for (const bdId of ['BD_BKASH', 'BD_NAGAD', 'BD_ROCKET', 'BD_UPAY']) {
          const keyWord = bdId.replace('BD_', '').toLowerCase();
          const exists = this.data.settings.depositNetworks.some(
            (net) =>
              String(net.id || '').toUpperCase() === bdId ||
              String(net.logoKey || '').toLowerCase() === keyWord ||
              String(net.id || '').toUpperCase() === keyWord.toUpperCase()
          );
          if (!exists) {
            const def = DEFAULT_DEPOSIT_NETWORKS.find((n) => n.id === bdId);
            if (def) this.data.settings.depositNetworks.push({ ...def });
          }
        }
        this.data.settings.bdBankingDepositInitialized = true;
      }
    }
    if (this.data.settings.withdrawalsEnabled === undefined) {
      this.data.settings.withdrawalsEnabled = true;
    }
    if (!Number.isFinite(Number(this.data.settings.bdtExchangeRate)) || Number(this.data.settings.bdtExchangeRate) <= 0) {
      this.data.settings.bdtExchangeRate = 120;
    }
    if (!Number.isFinite(Number(this.data.settings.minWithdrawalBdt)) || Number(this.data.settings.minWithdrawalBdt) < 1) {
      this.data.settings.minWithdrawalBdt = 100;
    }
    const hasBdMethods =
      Array.isArray(this.data.settings.withdrawalMethods) &&
      this.data.settings.withdrawalMethods.some((m) =>
        ['BKASH', 'NAGAD', 'ROCKET', 'UPAY'].includes(String(m?.id || '').toUpperCase())
      );
    this.data.settings.withdrawalMethods = normalizeBdWithdrawalMethods(
      hasBdMethods ? this.data.settings.withdrawalMethods : undefined,
      this.data.settings.minWithdrawalBdt,
      this.data.settings.withdrawalFeePercent ?? 2.0
    );
    if (!this.data.settings.companyInfo) {
      this.data.settings.companyInfo = { ...DEFAULT_COMPANY_INFO, licenses: [] };
    }
    if (
      !Number.isFinite(Number(this.data.settings.productDeliveryCharge)) ||
      Number(this.data.settings.productDeliveryCharge) < 0
    ) {
      this.data.settings.productDeliveryCharge = 2;
    }
    return this.data.settings;
  }

  public updateSettings(updates: Partial<SystemSettings>): SystemSettings {
    const allowed: Partial<SystemSettings> = {};
    if (updates.usdtBep20Address !== undefined) allowed.usdtBep20Address = String(updates.usdtBep20Address).trim().slice(0, 200);
    if (updates.minDeposit !== undefined && Number.isFinite(Number(updates.minDeposit))) {
      allowed.minDeposit = Math.max(0.1, Number(updates.minDeposit));
    }
    if (updates.withdrawalsEnabled !== undefined) {
      allowed.withdrawalsEnabled = Boolean(updates.withdrawalsEnabled);
    }
    if (updates.bdtExchangeRate !== undefined && Number.isFinite(Number(updates.bdtExchangeRate))) {
      allowed.bdtExchangeRate = Math.max(1, Math.min(10000, Number(updates.bdtExchangeRate)));
    }
    if (updates.minWithdrawalBdt !== undefined && Number.isFinite(Number(updates.minWithdrawalBdt))) {
      allowed.minWithdrawalBdt = Math.max(1, Number(updates.minWithdrawalBdt));
      allowed.minWithdrawal = allowed.minWithdrawalBdt;
    } else if (updates.minWithdrawal !== undefined && Number.isFinite(Number(updates.minWithdrawal))) {
      allowed.minWithdrawal = Math.max(1, Number(updates.minWithdrawal));
      allowed.minWithdrawalBdt = allowed.minWithdrawal;
    }
    if (updates.withdrawalFeePercent !== undefined && Number.isFinite(Number(updates.withdrawalFeePercent))) {
      allowed.withdrawalFeePercent = Math.max(0, Math.min(50, Number(updates.withdrawalFeePercent)));
    }
    if (updates.referralCommissionPercent !== undefined && Number.isFinite(Number(updates.referralCommissionPercent))) {
      allowed.referralCommissionPercent = Math.max(0, Math.min(80, Number(updates.referralCommissionPercent)));
    }
    if (updates.firstTaskBonusPercent !== undefined && Number.isFinite(Number(updates.firstTaskBonusPercent))) {
      allowed.firstTaskBonusPercent = Math.max(0, Math.min(100, Number(updates.firstTaskBonusPercent)));
    }
    if (updates.dailyClaimEnabled !== undefined) allowed.dailyClaimEnabled = Boolean(updates.dailyClaimEnabled);
    if (updates.dailyClaimTitle !== undefined) allowed.dailyClaimTitle = String(updates.dailyClaimTitle).trim().slice(0, 120);
    if (updates.dailyClaimDescription !== undefined) allowed.dailyClaimDescription = String(updates.dailyClaimDescription).trim().slice(0, 300);
    if (updates.claimIntervalMinutes !== undefined && Number.isFinite(Number(updates.claimIntervalMinutes))) {
      allowed.claimIntervalMinutes = Math.max(1, Math.min(10080, parseInt(String(updates.claimIntervalMinutes), 10)));
    }
    if (updates.claimRewardAmount !== undefined && Number.isFinite(Number(updates.claimRewardAmount))) {
      allowed.claimRewardAmount = Math.max(0.01, Number(updates.claimRewardAmount));
    }
    if (updates.whatsappLink !== undefined) allowed.whatsappLink = String(updates.whatsappLink).trim().slice(0, 300);
    if (updates.telegramLink !== undefined) allowed.telegramLink = String(updates.telegramLink).trim().slice(0, 300);
    if (updates.appVersion !== undefined) allowed.appVersion = String(updates.appVersion).trim().slice(0, 40);
    if (updates.apkDownloadUrl !== undefined) {
      allowed.apkDownloadUrl = resolveAbsoluteApkUrl(
        String(updates.apkDownloadUrl).trim(),
        updates.appVersion || this.getSettings().appVersion
      ).slice(0, 300);
    }
    if (updates.apkReleaseNotes !== undefined) allowed.apkReleaseNotes = String(updates.apkReleaseNotes).trim().slice(0, 500);
    if (updates.forceUpdate !== undefined) allowed.forceUpdate = Boolean(updates.forceUpdate);
    if (updates.announcement !== undefined) allowed.announcement = String(updates.announcement).trim().slice(0, 400);
    if (updates.maintenanceMode !== undefined) allowed.maintenanceMode = Boolean(updates.maintenanceMode);
    if (
      updates.productDeliveryCharge !== undefined &&
      Number.isFinite(Number(updates.productDeliveryCharge))
    ) {
      allowed.productDeliveryCharge = Number(
        Math.max(0, Math.min(10000, Number(updates.productDeliveryCharge))).toFixed(2)
      );
    }
    if (updates.companyInfo !== undefined) {
      allowed.companyInfo = this.sanitizeCompanyInfo(updates.companyInfo);
    }

    let nextNetworks: DepositNetworkConfig[];
    if (Array.isArray(updates.depositNetworks)) {
      const seen = new Set<string>();
      nextNetworks = updates.depositNetworks.map((n) => {
        const clean = this.sanitizeDepositNetwork(n);
        if (seen.has(clean.id)) {
          throw new Error(`Duplicate market ID found: ${clean.id}`);
        }
        seen.add(clean.id);
        return clean;
      });
      const bep20 = nextNetworks.find((n) => n.id === 'BEP20');
      if (bep20) {
        allowed.usdtBep20Address = bep20.walletAddress;
        allowed.minDeposit = bep20.minDeposit;
      }
    } else {
      nextNetworks = [...(this.getSettings().depositNetworks || [])];
      if (allowed.usdtBep20Address !== undefined || allowed.minDeposit !== undefined) {
        nextNetworks = nextNetworks.map((net) =>
          net.id === 'BEP20'
            ? {
                ...net,
                walletAddress: allowed.usdtBep20Address ?? net.walletAddress,
                minDeposit: allowed.minDeposit ?? net.minDeposit
              }
            : net
        );
      }
    }

    if (Array.isArray(updates.withdrawalMethods)) {
      const sanitizedMethods = updates.withdrawalMethods.map((m) => this.sanitizeWithdrawalMethod(m));
      allowed.withdrawalMethods = normalizeBdWithdrawalMethods(
        sanitizedMethods,
        allowed.minWithdrawalBdt ?? this.data.settings.minWithdrawalBdt ?? 100,
        allowed.withdrawalFeePercent ?? this.data.settings.withdrawalFeePercent ?? 2.0
      );
    } else {
      allowed.withdrawalMethods = this.getSettings().withdrawalMethods;
    }

    allowed.depositNetworks = nextNetworks;
    this.data.settings = { ...this.data.settings, ...allowed };
    this.save();
    this.logAudit('SETTINGS_UPDATED', `Settings updated: ${Object.keys(allowed).join(', ')}`);
    this.broadcast('settings_updated', this.data.settings);
    return this.data.settings;
  }

  public updateWithdrawalMethod(
    methodId: string,
    patch: Partial<WithdrawalMethodConfig>
  ): SystemSettings {
    const targetId = String(methodId || '').trim().toUpperCase();
    const current = [...(this.getSettings().withdrawalMethods || DEFAULT_WITHDRAWAL_METHODS)];
    const idx = current.findIndex((m) => m.id.toUpperCase() === targetId);
    if (idx === -1) {
      throw new Error(`Withdrawal method not found: ${methodId}`);
    }
    const existing = current[idx];
    const merged = this.sanitizeWithdrawalMethod({
      ...existing,
      ...patch,
      id: existing.id
    });
    current[idx] = merged;

    this.data.settings = {
      ...this.data.settings,
      withdrawalMethods: current
    };
    this.save();
    this.logAudit(
      'WITHDRAWAL_METHOD_UPDATED',
      `Updated ${merged.name} (${merged.id}): Min ৳${merged.minWithdrawal} BDT, Charge ${merged.feePercent}%, Status: ${merged.enabled ? 'Enabled' : 'Disabled'}`
    );
    this.broadcast('settings_updated', this.data.settings);
    return this.data.settings;
  }

  public addDepositMarket(marketInput: Partial<DepositNetworkConfig>): SystemSettings {
    const clean = this.sanitizeDepositNetwork(marketInput);
    const current = [...(this.getSettings().depositNetworks || [])];
    if (current.some((m) => m.id.toUpperCase() === clean.id.toUpperCase())) {
      throw new Error(`Market "${clean.id}" already exists.`);
    }
    const nextNetworks = [...current, clean];
    this.data.settings = {
      ...this.data.settings,
      depositNetworks: nextNetworks,
      ...(clean.id === 'BEP20'
        ? { usdtBep20Address: clean.walletAddress, minDeposit: clean.minDeposit }
        : {})
    };
    this.save();
    this.logAudit('DEPOSIT_MARKET_ADDED', `Added deposit market: ${clean.name} (${clean.id})`);
    this.broadcast('settings_updated', this.data.settings);
    return this.data.settings;
  }

  public updateDepositMarket(marketId: string, patch: Partial<DepositNetworkConfig>): SystemSettings {
    const targetId = String(marketId || '').trim().toUpperCase();
    const current = [...(this.getSettings().depositNetworks || [])];
    const idx = current.findIndex((m) => m.id.toUpperCase() === targetId);
    if (idx === -1) {
      throw new Error(`Market not found: ${marketId}`);
    }
    const existing = current[idx];
    const merged = this.sanitizeDepositNetwork({
      ...existing,
      ...patch,
      id: existing.id // preserve primary key safely
    });
    current[idx] = merged;

    this.data.settings = {
      ...this.data.settings,
      depositNetworks: current,
      ...(merged.id === 'BEP20'
        ? { usdtBep20Address: merged.walletAddress, minDeposit: merged.minDeposit }
        : {})
    };
    this.save();
    this.logAudit(
      'DEPOSIT_MARKET_UPDATED',
      `Updated deposit market ${merged.name} (${merged.id}) - Status: ${merged.enabled ? 'Enabled' : 'Disabled'}`
    );
    this.broadcast('settings_updated', this.data.settings);
    return this.data.settings;
  }

  public deleteDepositMarket(marketId: string): SystemSettings {
    const targetId = String(marketId || '').trim().toUpperCase();
    const current = [...(this.getSettings().depositNetworks || [])];
    const target = current.find((m) => m.id.toUpperCase() === targetId);
    if (!target) {
      throw new Error(`Market not found: ${marketId}`);
    }
    const nextNetworks = current.filter((m) => m.id.toUpperCase() !== targetId);
    this.data.settings = {
      ...this.data.settings,
      depositNetworks: nextNetworks
    };
    this.save();
    this.logAudit('DEPOSIT_MARKET_DELETED', `Deleted deposit market: ${target.name} (${target.id})`);
    this.broadcast('settings_updated', this.data.settings);
    return this.data.settings;
  }

  // --- USERS ---
  public getUsers(): User[] {
    return this.data.users;
  }

  public getUserById(id: string): User | undefined {
    const clean = String(id || '').trim();
    if (!clean) return undefined;
    return (
      this.userByIdMap.get(clean.toUpperCase()) ||
      this.userByEmailMap.get(clean.toLowerCase())
    );
  }

  public getUserByEmail(email: string): User | undefined {
    const clean = String(email || '').trim().toLowerCase();
    if (!clean) return undefined;
    return this.userByEmailMap.get(clean);
  }

  public getUserByReferralCode(code: string): User | undefined {
    const clean = normalizeReferralCodeInput(code);
    if (!clean) return undefined;
    return this.userByRefCodeMap.get(clean);
  }

  private generateUniqueUserId(): string {
    for (let attempt = 0; attempt < 30; attempt++) {
      const randomSuffix = Math.floor(100000 + Math.random() * 900000);
      const candidate = `CEG-${randomSuffix}`;
      if (!this.userByIdMap.has(candidate)) {
        return candidate;
      }
    }
    while (true) {
      const candidate = `CEG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      if (!this.userByIdMap.has(candidate)) {
        return candidate;
      }
    }
  }

  private generateUniqueReferralCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (const length of [5, 6, 7]) {
      for (let attempt = 0; attempt < 30; attempt++) {
        let suffix = '';
        for (let i = 0; i < length; i++) {
          suffix += chars[Math.floor(Math.random() * chars.length)];
        }
        const candidate = `CEG${suffix}`;
        if (!this.userByRefCodeMap.has(candidate)) {
          return candidate;
        }
      }
    }
    while (true) {
      const candidate = `CEG${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      if (!this.userByRefCodeMap.has(candidate)) {
        return candidate;
      }
    }
  }

  private upsertReferralRecord(
    referrer: User,
    referredUser: User,
    patch?: Partial<ReferralRecord>
  ): ReferralRecord {
    let byReferred = this.referralsByReferrerMap.get(referrer.id);
    if (!byReferred) {
      byReferred = new Map<string, ReferralRecord>();
      this.referralsByReferrerMap.set(referrer.id, byReferred);
    }

    const nowIso = new Date().toISOString();
    let record = byReferred.get(referredUser.id);
    if (!record) {
      record = {
        id: this.makeUniqueId('ref'),
        referrerId: referrer.id,
        referredUserId: referredUser.id,
        referredUserName: referredUser.name,
        commissionEarned: Number((patch?.commissionEarned || 0).toFixed(2)),
        firstTaskCompleted: Boolean(patch?.firstTaskCompleted),
        firstTaskBonusEarned: patch?.firstTaskBonusEarned || 0,
        firstTaskCompletedAt: patch?.firstTaskCompletedAt,
        isQualified: Boolean(patch?.isQualified),
        qualifiedAt: patch?.qualifiedAt,
        qualificationSource: patch?.qualificationSource,
        createdAt: patch?.createdAt || nowIso
      };
      byReferred.set(referredUser.id, record);
      this.data.referrals.unshift(record);
    } else {
      record.referredUserName = referredUser.name;
      if (patch?.commissionEarned) {
        record.commissionEarned = Number(((record.commissionEarned || 0) + patch.commissionEarned).toFixed(2));
      }
      if (patch?.firstTaskCompleted) {
        record.firstTaskCompleted = true;
      }
      if (patch?.firstTaskBonusEarned !== undefined) {
        record.firstTaskBonusEarned = Math.max(record.firstTaskBonusEarned || 0, patch.firstTaskBonusEarned);
      }
      if (patch?.firstTaskCompletedAt) {
        record.firstTaskCompletedAt = record.firstTaskCompletedAt || patch.firstTaskCompletedAt;
      }
      if (patch?.isQualified) {
        record.isQualified = true;
      }
      if (patch?.qualifiedAt) {
        record.qualifiedAt = record.qualifiedAt || patch.qualifiedAt;
      }
      if (patch?.qualificationSource) {
        record.qualificationSource = record.qualificationSource || patch.qualificationSource;
      }
    }

    referrer.referralCount = byReferred.size;
    return record;
  }

  public computeUserTransactionVolume(user: User): number {
    const txVolume = (this.data.transactions || [])
      .filter((t) => t.userId === user.id && t.status === 'completed')
      .reduce((sum, t) => sum + Math.abs(t.amount || 0), 0);
    const depositWithdrawFloor = (user.totalDeposited || 0) + (user.totalWithdrawn || 0);
    return Number(Math.max(txVolume, depositWithdrawFloor).toFixed(2));
  }

  public syncUserVolumeVBadge(user: User, emitEvents = true): boolean {
    const totalVolume = this.computeUserTransactionVolume(user);
    user.totalTransactionVolume = totalVolume;
    const totalDep = Number(user.totalDeposited || 0);
    const qualified = totalDep >= VOLUME_VBADGE_THRESHOLD;

    if (qualified) {
      const wasUnlocked = Boolean(user.hasVolumeVBadge);
      user.hasVolumeVBadge = true;
      if (!user.volumeBadgeUnlockedAt) {
        user.volumeBadgeUnlockedAt = new Date().toISOString();
      }
      if (!wasUnlocked && emitEvents) {
        this.logAudit(
          'VOLUME_VBADGE_UNLOCKED',
          `User ${user.name} (${user.id}) automatically unlocked the Colorful V-Badge ($${totalDep.toFixed(2)} USDT deposited)`
        );
        this.broadcast('volume_vbadge_unlocked', {
          userId: user.id,
          userName: user.name,
          totalTransactionVolume: totalVolume,
          hasVolumeVBadge: true,
          volumeBadgeUnlockedAt: user.volumeBadgeUnlockedAt
        });
        return true;
      }
    } else {
      user.hasVolumeVBadge = false;
    }
    return false;
  }

  public createUser(userData: {
    name: string;
    email: string;
    googleId?: string;
    avatar?: string;
    referredByCode?: string;
  }): User {
    const cleanEmail = String(userData.email || '').trim().toLowerCase();
    const userId = this.generateUniqueUserId();
    const referralCode = this.generateUniqueReferralCode();

    let referrer: User | undefined;
    if (userData.referredByCode) {
      const normalizedRef = normalizeReferralCodeInput(userData.referredByCode);
      if (normalizedRef) {
        const found = this.getUserByReferralCode(normalizedRef);
        // Prevent self-referral by email or inactive referrer
        if (found && found.status === 'active' && found.email.toLowerCase() !== cleanEmail) {
          referrer = found;
        }
      }
    }

    const nowIso = new Date().toISOString();
    const newUser: User = {
      id: userId,
      name: String(userData.name || cleanEmail.split('@')[0] || 'User').trim(),
      email: cleanEmail,
      googleId: userData.googleId,
      avatar:
        userData.avatar ||
        `https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80`,
      balance: 0,
      totalEarned: 0,
      totalDeposited: 0,
      totalWithdrawn: 0,
      referralCode,
      referredBy: referrer ? referrer.id : undefined,
      referralEarnings: 0,
      referralCount: 0,
      status: 'active',
      isVerified: false,
      paymentBadges: [],
      firstTaskCompleted: false,
      firstTaskBonusPaid: false,
      notificationPrefs: { pushEnabled: true },
      role: 'user',
      stateSeq: 1,
      stateAt: Date.now(),
      createdAt: nowIso,
      lastLoginAt: nowIso
    };

    this.data.users.unshift(newUser);
    this.userByIdMap.set(newUser.id.toUpperCase(), newUser);
    if (newUser.email) {
      this.userByEmailMap.set(newUser.email.toLowerCase(), newUser);
    }
    this.userByRefCodeMap.set(newUser.referralCode.toUpperCase(), newUser);

    // If referred, update referrer stats and deduplicated referral index atomically
    let referralRecord: ReferralRecord | undefined;
    if (referrer) {
      referralRecord = this.upsertReferralRecord(referrer, newUser, { createdAt: nowIso });
    }

    this.save();
    if (!IS_SERVERLESS_RUNTIME) this.flushSync();
    this.logAudit('USER_REGISTERED', `New user registered: ${newUser.name} (${newUser.id})`);
    this.broadcast('user_registered', newUser);
    if (referrer && referralRecord) {
      this.broadcast('referral_bound', {
        referrerId: referrer.id,
        referredUserId: newUser.id,
        referralRecord,
        tracking: this.getReferralStats(referrer.id)
      });
    }
    return newUser;
  }

  public ensureOwnerAdminVerified(userId: string): User | undefined {
    const user = this.getUserById(userId);
    if (!user) return undefined;
    let changed = false;
    if (!user.isVerified) {
      user.isVerified = true;
      changed = true;
    }
    if (user.role !== 'admin') {
      user.role = 'admin';
      changed = true;
    }
    if (changed) {
      this.touchUserState(user);
      this.save();
      if (!IS_SERVERLESS_RUNTIME) this.flushSync();
    }
    return user;
  }

  public adminCreateVerifiedUser(input: {
    name: string;
    email: string;
    password: string;
    country?: string;
    customUserId?: string;
    isVerified?: boolean;
  }): User {
    const cleanName = String(input.name || '').trim().slice(0, 60);
    const cleanEmail = String(input.email || '').trim().toLowerCase();
    const rawPassword = typeof input.password === 'string' ? input.password : '';

    if (!cleanName) {
      throw new Error('Full name is required.');
    }
    if (!cleanEmail || !cleanEmail.includes('@') || cleanEmail.length < 5) {
      throw new Error('Please enter a valid email address.');
    }
    if (rawPassword.length < 6) {
      throw new Error('Password must be at least 6 characters long.');
    }
    if (this.getUserByEmail(cleanEmail)) {
      throw new Error('An account with this email already exists.');
    }

    let userId: string;
    const rawCustomId = String(input.customUserId || '').trim().toUpperCase();
    if (rawCustomId) {
      if (!/^[A-Z0-9][A-Z0-9-]{2,23}$/.test(rawCustomId)) {
        throw new Error('Custom User ID must be 3-24 uppercase letters, numbers, or hyphens (e.g. CEG-VIP01).');
      }
      if (this.userByIdMap.has(rawCustomId)) {
        throw new Error(`User ID "${rawCustomId}" is already in use.`);
      }
      userId = rawCustomId;
    } else {
      userId = this.generateUniqueUserId();
    }

    const normalizedCountry = String(input.country || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .slice(0, 2);

    const referralCode = this.generateUniqueReferralCode();
    const nowIso = new Date().toISOString();
    const verifiedFlag = input.isVerified !== false;

    const newUser: User = {
      id: userId,
      name: cleanName,
      email: cleanEmail,
      avatar:
        'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80',
      ...(normalizedCountry ? { country: normalizedCountry } : {}),
      balance: 0,
      totalEarned: 0,
      totalDeposited: 0,
      totalWithdrawn: 0,
      referralCode,
      referralEarnings: 0,
      referralCount: 0,
      status: 'active',
      isVerified: verifiedFlag,
      paymentBadges: [],
      firstTaskCompleted: false,
      firstTaskBonusPaid: false,
      notificationPrefs: { pushEnabled: true },
      role: 'user',
      stateSeq: 1,
      stateAt: Date.now(),
      createdAt: nowIso,
      lastLoginAt: nowIso
    };

    this.data.users.unshift(newUser);
    this.userByIdMap.set(newUser.id.toUpperCase(), newUser);
    this.userByEmailMap.set(newUser.email.toLowerCase(), newUser);
    this.userByRefCodeMap.set(newUser.referralCode.toUpperCase(), newUser);

    if (!this.data.userPasswordHashes) {
      this.data.userPasswordHashes = {};
    }
    this.data.userPasswordHashes[newUser.id] = this.hashPassword(rawPassword);

    this.save();
    this.logAudit(
      'ADMIN_CREATED_VERIFIED_USER',
      `Admin created ${verifiedFlag ? 'verified' : 'standard'} account ${newUser.name} (${newUser.id}, ${newUser.email})`
    );
    this.broadcast('user_registered', newUser);
    return newUser;
  }

  private hashPassword(password: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
  }

  private verifyPasswordHash(password: string, stored: string): boolean {
    const parts = stored.split(':');
    if (parts.length !== 2) return false;
    const [salt, hexHash] = parts;
    if (!salt || !hexHash) return false;
    try {
      const expected = Buffer.from(hexHash, 'hex');
      const derived = crypto.scryptSync(password, salt, expected.length);
      if (derived.length !== expected.length) return false;
      return crypto.timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }

  public hasUserPassword(userId: string): boolean {
    const user = this.getUserById(userId);
    if (!user || !this.data.userPasswordHashes) return false;
    return Boolean(this.data.userPasswordHashes[user.id]);
  }

  public setUserPassword(userId: string, password: string): void {
    const user = this.getUserById(userId);
    if (!user) throw new Error('User not found');
    if (!this.data.userPasswordHashes) {
      this.data.userPasswordHashes = {};
    }
    this.data.userPasswordHashes[user.id] = this.hashPassword(password);
    this.save();
  }

  public verifyUserPassword(userId: string, password: string): boolean {
    const user = this.getUserById(userId);
    if (!user || !this.data.userPasswordHashes) return false;
    const stored = this.data.userPasswordHashes[user.id];
    if (!stored) return false;
    return this.verifyPasswordHash(password, stored);
  }

  public touchUserLogin(userId: string): User | undefined {
    const user = this.getUserById(userId);
    if (!user) return undefined;
    user.lastLoginAt = new Date().toISOString();
    this.save();
    return user;
  }

  public updateUserStatus(userId: string, status: 'active' | 'suspended' | 'banned', reason?: string): User {
    const user = this.getUserById(userId);
    if (!user) throw new Error('User not found');
    user.status = status;
    if (reason !== undefined) user.banReason = reason;
    this.touchUserState(user);
    this.save();
    this.logAudit('USER_STATUS_CHANGED', `User ${user.id} status changed to ${status}: ${reason || ''}`);
    this.broadcast('user_status_changed', { userId: user.id, status, banReason: user.banReason });
    return user;
  }

  public toggleUserVerified(userId: string, isVerified: boolean): User {
    const user = this.getUserById(userId);
    if (!user) throw new Error('User not found');
    user.isVerified = isVerified;
    if (!isVerified) {
      if (this.data.adminTokenOwners) {
        const revokedTokens = Object.entries(this.data.adminTokenOwners)
          .filter(([, ownerId]) => ownerId === user.id)
          .map(([tok]) => tok);
        if (revokedTokens.length > 0) {
          this.data.adminTokens = (this.data.adminTokens || []).filter((t) => !revokedTokens.includes(t));
          revokedTokens.forEach((t) => {
            delete this.data.adminTokenOwners![t];
          });
        }
      }
    }
    this.touchUserState(user);
    this.save();
    this.logAudit(
      'USER_VERIFIED_TOGGLED',
      `Admin toggled verification for ${user.name} (${user.id}): ${isVerified ? 'VERIFIED (Blue Badge Granted)' : 'UNVERIFIED (Badge Removed)'}`
    );
    this.broadcast('user_verified_changed', { userId: user.id, isVerified: user.isVerified, user });
    return user;
  }

  public adminUpdateVerifiedUserId(
    currentUserId: string,
    rawNewUserId: string
  ): { oldUserId: string; newUserId: string; user: User } {
    const user = this.getUserById(currentUserId);
    if (!user) throw new Error('User not found');
    if (!user.isVerified) {
      throw new Error('Only verified accounts can have their User ID edited.');
    }

    const newId = String(rawNewUserId || '').trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9-]{2,23}$/.test(newId)) {
      throw new Error('Please enter a valid User ID (3-24 uppercase letters, numbers, or hyphens, e.g. CEG-VIP01).');
    }

    const oldId = user.id;
    if (newId === oldId) {
      return { oldUserId: oldId, newUserId: newId, user };
    }

    const duplicate = this.data.users.some((u) => u.id.toUpperCase() === newId && u.id !== oldId);
    if (duplicate) {
      throw new Error('This User ID is already in use by another account.');
    }

    user.id = newId;

    this.data.users.forEach((u) => {
      if (u.referredBy === oldId) u.referredBy = newId;
    });
    this.data.products.forEach((p) => {
      if (p.sellerId === oldId) p.sellerId = newId;
    });
    this.data.orders.forEach((o) => {
      if (o.userId === oldId) o.userId = newId;
      if (o.sellerId === oldId) o.sellerId = newId;
    });
    this.data.deposits.forEach((d) => {
      if (d.userId === oldId) d.userId = newId;
    });
    this.data.withdrawals.forEach((w) => {
      if (w.userId === oldId) w.userId = newId;
    });
    this.data.transactions.forEach((t) => {
      if (t.userId === oldId) t.userId = newId;
    });
    this.data.referrals.forEach((r) => {
      if (r.referrerId === oldId) r.referrerId = newId;
      if (r.referredUserId === oldId) r.referredUserId = newId;
    });
    this.data.claims.forEach((c) => {
      if (c.userId === oldId) c.userId = newId;
    });
    if (Array.isArray(this.data.notificationLogs)) {
      this.data.notificationLogs.forEach((n) => {
        if (n.userId === oldId) n.userId = newId;
      });
    }
    if (this.data.adminTokenOwners) {
      Object.keys(this.data.adminTokenOwners).forEach((tok) => {
        if (this.data.adminTokenOwners![tok] === oldId) {
          this.data.adminTokenOwners![tok] = newId;
        }
      });
    }

    if (this.data.referralTrackingTotals && this.data.referralTrackingTotals[oldId]) {
      this.data.referralTrackingTotals[newId] = this.data.referralTrackingTotals[oldId];
      delete this.data.referralTrackingTotals[oldId];
    }
    if (this.data.userPasswordHashes && this.data.userPasswordHashes[oldId]) {
      this.data.userPasswordHashes[newId] = this.data.userPasswordHashes[oldId];
      delete this.data.userPasswordHashes[oldId];
    }
    this.rebuildIndexes();
    this.touchUserState(user);
    this.save();
    this.logAudit(
      'ADMIN_USER_ID_UPDATED',
      `Admin edited verified user ${user.name}'s User ID from ${oldId} to ${newId}`
    );
    this.broadcast('user_id_updated', { oldUserId: oldId, newUserId: newId, user });
    return { oldUserId: oldId, newUserId: newId, user };
  }

  public updateUserProfile(userId: string, updates: Partial<User>): User {
    const user = this.getUserById(userId);
    if (!user) throw new Error('User not found');

    if (updates.name !== undefined) {
      const trimmedName = String(updates.name).trim();
      if (!trimmedName) throw new Error('Name cannot be empty');
      user.name = trimmedName.slice(0, 60);
      this.data.products.forEach((p) => {
        if (p.sellerId === user.id) {
          p.sellerName = user.name;
        }
      });
    }

    if (updates.avatar !== undefined) {
      const trimmedAvatar = String(updates.avatar).trim();
      if (trimmedAvatar) {
        user.avatar = trimmedAvatar;
      }
    }

    if (updates.country !== undefined) {
      const normalizedCountry = String(updates.country || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z]/g, '')
        .slice(0, 2);
      if (normalizedCountry && !user.isVerified) {
        throw new Error('Only verified accounts can select a country.');
      }
      user.country = normalizedCountry || undefined;
    }

    if (updates.paymentBadges !== undefined) {
      if (!Array.isArray(updates.paymentBadges)) {
        throw new Error('Invalid paymentBadges format');
      }
      const filteredBadges = Array.from(
        new Set(updates.paymentBadges.filter((b): b is PaymentMethodBadge => ALLOWED_PAYMENT_BADGES.includes(b)))
      );
      if (filteredBadges.length > 0 && !user.isVerified) {
        throw new Error('Your account must be verified to display payment method logos.');
      }
      user.paymentBadges = filteredBadges;
    }

    if (updates.whatsappNumber !== undefined) {
      const normalizedWhatsapp = sanitizeWhatsappNumber(updates.whatsappNumber);
      if (normalizedWhatsapp && !user.isVerified) {
        throw new Error('Only verified accounts can link a WhatsApp number.');
      }
      user.whatsappNumber = normalizedWhatsapp;
    }

    if (updates.telegramLink !== undefined) {
      const normalizedTelegram = sanitizeTelegramLink(updates.telegramLink);
      if (normalizedTelegram && !user.isVerified) {
        throw new Error('Only verified accounts can link a Telegram handle.');
      }
      user.telegramLink = normalizedTelegram;
    }

    this.touchUserState(user);
    this.save();
    this.logAudit('USER_PROFILE_UPDATED', `User ${user.name} (${user.id}) updated profile details`);
    this.broadcast('user_updated', user);
    return user;
  }

  public searchUserPublicProfileById(rawUserId: string): PublicUserProfile | null {
    const q = String(rawUserId || '').trim().toUpperCase();
    if (!q || q.includes('@') || q.length < 3 || !/^[A-Z0-9-]+$/.test(q)) {
      throw new Error('Please search using a valid User ID only (e.g. CEG-882941).');
    }

    const user = this.data.users.find((u) => {
      const uid = u.id.toUpperCase();
      if (uid === q) return true;
      if (!q.includes('-') && uid === `CEG-${q}`) return true;
      return false;
    });

    if (!user) return null;

    this.syncUserVolumeVBadge(user, false);

    const userClaims = this.getUserClaims(user.id)
      .slice()
      .sort((a, b) => new Date(b.claimedAt).getTime() - new Date(a.claimedAt).getTime());

    const completedTasksCount = userClaims.length;
    const recentCompletedTasks = userClaims.slice(0, 10).map((c) => ({
      id: c.id,
      title: c.taskTitle,
      rewardAmount: Number((c.rewardAmount || 0).toFixed(2)),
      completedAt: c.claimedAt
    }));

    const activityScore = (user.totalDeposited || 0) + (user.totalEarned || 0) + completedTasksCount * 5;
    let level = 1;
    let levelTitle = 'Starter';
    let badgeTitle = 'Starter Member';

    if (activityScore >= 1500) {
      level = 6;
      levelTitle = 'Diamond VIP';
      badgeTitle = 'Diamond VIP';
    } else if (activityScore >= 750) {
      level = 5;
      levelTitle = 'Platinum VIP';
      badgeTitle = 'Platinum VIP';
    } else if (activityScore >= 300) {
      level = 4;
      levelTitle = 'Gold VIP';
      badgeTitle = 'Gold Member';
    } else if (activityScore >= 100) {
      level = 3;
      levelTitle = 'Silver Member';
      badgeTitle = 'Silver Member';
    } else if (activityScore >= 25) {
      level = 2;
      levelTitle = 'Bronze Member';
      badgeTitle = 'Bronze Member';
    }

    return {
      id: user.id,
      name: user.name,
      avatar: user.avatar,
      country: user.isVerified && user.country ? user.country : undefined,
      status: user.status,
      isVerified: Boolean(user.isVerified),
      hasVolumeVBadge: Boolean(user.hasVolumeVBadge),
      volumeBadgeUnlockedAt: user.volumeBadgeUnlockedAt,
      totalTransactionVolume: user.totalTransactionVolume || 0,
      paymentBadges: user.isVerified ? (user.paymentBadges || []) : [],
      whatsappNumber: user.isVerified && user.whatsappNumber ? user.whatsappNumber : undefined,
      telegramLink: user.isVerified && user.telegramLink ? user.telegramLink : undefined,
      level,
      levelTitle,
      badgeTitle,
      totalDeposited: Number((user.totalDeposited || 0).toFixed(2)),
      totalWithdrawn: Number((user.totalWithdrawn || 0).toFixed(2)),
      completedTasksCount,
      recentCompletedTasks,
      joinedAt: user.createdAt
    };
  }

  public getVerifiedAgents(): VerifiedAgent[] {
    return this.data.users
      .filter((u) => Boolean(u.isVerified) && u.status === 'active')
      .map((u) => {
        this.syncUserVolumeVBadge(u, false);
        return {
          id: u.id,
          name: u.name,
          avatar: u.avatar,
          country: u.country,
          isVerified: true,
          hasVolumeVBadge: Boolean(u.hasVolumeVBadge),
          totalTransactionVolume: Number((u.totalTransactionVolume || 0).toFixed(2)),
          paymentBadges: Array.isArray(u.paymentBadges) ? u.paymentBadges : [],
          whatsappNumber: u.whatsappNumber || undefined,
          telegramLink: u.telegramLink || undefined,
          joinedAt: u.createdAt
        };
      })
      .sort((a, b) => (b.totalTransactionVolume || 0) - (a.totalTransactionVolume || 0));
  }

  public updateUserNotificationSettings(
    userId: string,
    updates: {
      fcmToken?: string;
      pushSubscription?: Record<string, any> | null;
      notificationPrefs?: { pushEnabled: boolean };
    }
  ): User {
    const user = this.getUserById(userId);
    if (!user) throw new Error('User not found');

    if (updates.fcmToken !== undefined) {
      user.fcmToken = updates.fcmToken.trim();
    }
    if (updates.pushSubscription !== undefined) {
      user.pushSubscription = updates.pushSubscription;
    }
    user.notificationPrefs = {
      pushEnabled: true
    };

    this.save();
    this.logAudit(
      'NOTIFICATION_PREFS_UPDATED',
      `User ${user.name} (${user.id}) updated Push notification settings`
    );
    this.broadcast('user_updated', user);
    return user;
  }

  public addNotificationLog(log: NotificationLog): NotificationLog {
    if (!Array.isArray(this.data.notificationLogs)) {
      this.data.notificationLogs = [];
    }
    this.data.notificationLogs.unshift(log);
    if (this.data.notificationLogs.length > 500) {
      this.data.notificationLogs.pop();
    }
    this.save();
    this.broadcast('notification_logged', log);
    if (log.pushStatus === 'sent') {
      this.broadcast('push_notification', log);
    }
    return log;
  }

  public getUserNotifications(userId: string): NotificationLog[] {
    return (this.data.notificationLogs || []).filter(n => n.userId === userId);
  }

  public getAllNotificationLogs(): NotificationLog[] {
    return this.data.notificationLogs || [];
  }

  // --- PRODUCTS ---
  public getProducts(): Product[] {
    return this.data.products;
  }

  public getProductById(id: string): Product | undefined {
    return this.data.products.find(p => p.id === id);
  }

  private sanitizeCustomOptions(raw: any): { name: string; values: string[] }[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const cleaned = raw
      .map((grp: any) => {
        const name = String(grp?.name || '').trim().slice(0, 40);
        const values = Array.isArray(grp?.values)
          ? Array.from(
              new Set(
                grp.values
                  .map((v: any) => String(v || '').trim().slice(0, 40))
                  .filter(Boolean)
              )
            ).slice(0, 12)
          : [];
        if (!name || values.length === 0) return null;
        return { name, values };
      })
      .filter((x): x is { name: string; values: string[] } => Boolean(x))
      .slice(0, 6);
    return cleaned.length > 0 ? cleaned : [];
  }

  public addProduct(product: Omit<Product, 'id' | 'createdAt'>): Product {
    const price = Math.max(0.1, Number(Number(product.price || 0).toFixed(2)));
    const rawOriginal = product.originalPrice;
    const parsedOriginal =
      rawOriginal !== undefined &&
      rawOriginal !== null &&
      String(rawOriginal).trim() !== '' &&
      Number.isFinite(Number(rawOriginal))
        ? Number(Number(rawOriginal).toFixed(2))
        : undefined;
    const hasOriginalPrice = parsedOriginal !== undefined && parsedOriginal > price;

    const rawDelivery = product.deliveryCharge;
    const hasCustomDelivery =
      rawDelivery !== undefined &&
      rawDelivery !== null &&
      String(rawDelivery).trim() !== '' &&
      Number.isFinite(Number(rawDelivery)) &&
      Number(rawDelivery) >= 0;

    const cleanFeatures = Array.isArray(product.features)
      ? product.features.map((f) => String(f || '').trim()).filter(Boolean).slice(0, 12)
      : undefined;
    const cleanOptions = this.sanitizeCustomOptions(product.customOptions);
    const cleanImages = sanitizeProductImagesList(product.images, product.image);
    const primaryImage = cleanImages?.[0] || sanitizeProductImageUrl(product.image);
    const cleanVideo = sanitizeProductVideoUrl(product.video);

    const newProduct: Product = {
      ...product,
      title: String(product.title || 'Untitled Product').trim().slice(0, 140),
      description: String(product.description || '').trim().slice(0, 1200),
      category: String(product.category || 'General').trim().slice(0, 60),
      image: primaryImage,
      ...(cleanImages && cleanImages.length > 0 ? { images: cleanImages } : {}),
      ...(cleanVideo ? { video: cleanVideo } : {}),
      stock: Math.max(0, Math.floor(Number(product.stock) || 0)),
      isAvailable: product.isAvailable !== undefined ? Boolean(product.isAvailable) : true,
      price,
      ...(hasOriginalPrice ? { originalPrice: parsedOriginal } : {}),
      ...(hasCustomDelivery ? { deliveryCharge: Number(Math.min(10000, Number(rawDelivery)).toFixed(2)) } : {}),
      ...(cleanOptions && cleanOptions.length > 0 ? { customOptions: cleanOptions } : {}),
      ...(cleanFeatures ? { features: cleanFeatures } : {}),
      id: this.makeUniqueId('prod'),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    this.data.products.unshift(newProduct);
    this.save();
    this.logAudit('PRODUCT_ADDED', `Product added: ${newProduct.title} ($${newProduct.price} USDT)`);
    this.broadcast('product_updated', { action: 'add', product: newProduct });
    return newProduct;
  }

  private requireVerifiedSeller(userId: string): User {
    const cleanId = String(userId || '').trim();
    if (!cleanId) {
      throw new Error('Authentication required.');
    }
    const user = this.getUserById(cleanId);
    if (!user) {
      throw new Error('User account not found.');
    }
    if (user.status !== 'active') {
      throw new Error(`Account is ${user.status}. Seller actions are disabled.`);
    }
    if (!user.isVerified) {
      throw new Error('Only V-Badge verified accounts can sell products or manage seller orders.');
    }
    return user;
  }

  public addSellerProduct(
    sellerId: string,
    input: Omit<Partial<Product>, 'id' | 'createdAt' | 'sellerId' | 'sellerName' | 'sellerVerified' | 'deliveryCharge' | 'originalPrice'> & {
      deliveryCharge?: number | null;
      originalPrice?: number | null;
    }
  ): Product {
    const seller = this.requireVerifiedSeller(sellerId);
    const title = String(input?.title || '').trim();
    if (title.length < 2) {
      throw new Error('Product title must be at least 2 characters.');
    }
    const price = Number(input?.price);
    if (!Number.isFinite(price) || price < 0.1) {
      throw new Error('Product price must be at least $0.10 USDT.');
    }
    return this.addProduct({
      title,
      description: String(input?.description || '').trim() || `${title} — Listed by verified seller ${seller.name}.`,
      category: String(input?.category || 'General').trim() || 'General',
      image: sanitizeProductImageUrl(input?.image),
      ...(Array.isArray(input?.images) ? { images: input.images } : {}),
      ...(typeof input?.video === 'string' && input.video.trim() ? { video: input.video } : {}),
      stock: Math.max(0, Math.floor(Number(input?.stock ?? 10) || 0)),
      isAvailable: input?.isAvailable !== undefined ? Boolean(input.isAvailable) : true,
      price,
      ...(input?.originalPrice !== undefined && input.originalPrice !== null
        ? { originalPrice: Number(input.originalPrice) }
        : {}),
      ...(input?.deliveryCharge !== undefined && input.deliveryCharge !== null
        ? { deliveryCharge: Number(input.deliveryCharge) }
        : {}),
      ...(Array.isArray(input?.customOptions) ? { customOptions: input.customOptions } : {}),
      ...(Array.isArray(input?.features) ? { features: input.features } : {}),
      sellerId: seller.id,
      sellerName: seller.name,
      sellerVerified: true
    });
  }

  public updateSellerProduct(
    sellerId: string,
    productId: string,
    updates: Omit<Partial<Product>, 'id' | 'createdAt' | 'sellerId' | 'sellerName' | 'sellerVerified' | 'deliveryCharge' | 'originalPrice'> & {
      deliveryCharge?: number | null;
      originalPrice?: number | null;
    }
  ): Product {
    const seller = this.requireVerifiedSeller(sellerId);
    const existing = this.getProductById(productId);
    if (!existing) throw new Error('Product not found');
    if (existing.sellerId !== seller.id) {
      throw new Error('Unauthorized: You can only edit your own listed products.');
    }
    const cleanPatch: any = { ...updates };
    delete cleanPatch.id;
    delete cleanPatch.sellerId;
    delete cleanPatch.sellerName;
    delete cleanPatch.sellerVerified;
    delete cleanPatch.createdAt;
    if (cleanPatch.image !== undefined) {
      cleanPatch.image = sanitizeProductImageUrl(cleanPatch.image);
    }
    return this.updateProduct(productId, cleanPatch);
  }

  public deleteSellerProduct(sellerId: string, productId: string): boolean {
    const seller = this.requireVerifiedSeller(sellerId);
    const existing = this.getProductById(productId);
    if (!existing) throw new Error('Product not found');
    if (existing.sellerId !== seller.id) {
      throw new Error('Unauthorized: You can only delete your own listed products.');
    }
    return this.deleteProduct(productId);
  }

  public updateProduct(
    id: string,
    updates: Partial<Product> & { deliveryCharge?: number | null; originalPrice?: number | null }
  ): Product {
    const product = this.getProductById(id);
    if (!product) throw new Error('Product not found');
    const cleanUpdates: any = { ...updates };
    if (cleanUpdates.title !== undefined) cleanUpdates.title = String(cleanUpdates.title).trim().slice(0, 140);
    if (cleanUpdates.description !== undefined) cleanUpdates.description = String(cleanUpdates.description).trim().slice(0, 1200);
    if (cleanUpdates.category !== undefined) cleanUpdates.category = String(cleanUpdates.category).trim().slice(0, 60);
    if (updates.images !== undefined) {
      if (Array.isArray(updates.images)) {
        const cleanedList = updates.images
          .map((item) => sanitizeOptionalProductImageUrl(item))
          .filter((v): v is string => Boolean(v));
        const deduped = Array.from(new Set(cleanedList)).slice(0, 8);
        if (deduped.length > 0) {
          cleanUpdates.images = deduped;
          cleanUpdates.image = deduped[0];
        } else {
          delete cleanUpdates.images;
          delete product.images;
        }
      } else {
        delete cleanUpdates.images;
        delete product.images;
      }
    } else if (cleanUpdates.image !== undefined) {
      cleanUpdates.image = sanitizeProductImageUrl(cleanUpdates.image);
    }
    if (cleanUpdates.image !== undefined && !Array.isArray(updates.images)) {
      cleanUpdates.image = sanitizeProductImageUrl(cleanUpdates.image);
    }
    if (updates.video === null || updates.video === '') {
      delete cleanUpdates.video;
      delete product.video;
    } else if (updates.video !== undefined) {
      const sanitizedVid = sanitizeProductVideoUrl(updates.video);
      if (sanitizedVid) {
        cleanUpdates.video = sanitizedVid;
      } else {
        delete cleanUpdates.video;
        delete product.video;
      }
    }
    if (cleanUpdates.price !== undefined) cleanUpdates.price = Math.max(0.1, Number(Number(cleanUpdates.price).toFixed(2)) || product.price);
    const nextPrice = cleanUpdates.price ?? product.price;
    if (updates.originalPrice === null || updates.originalPrice === ('' as any)) {
      delete cleanUpdates.originalPrice;
      delete product.originalPrice;
    } else if (updates.originalPrice !== undefined) {
      const op = Number(updates.originalPrice);
      if (Number.isFinite(op) && op > nextPrice) {
        cleanUpdates.originalPrice = Number(op.toFixed(2));
      } else {
        delete cleanUpdates.originalPrice;
        delete product.originalPrice;
      }
    }
    if (cleanUpdates.stock !== undefined) cleanUpdates.stock = Math.max(0, Math.floor(Number(cleanUpdates.stock) || 0));
    if (cleanUpdates.isAvailable !== undefined) cleanUpdates.isAvailable = Boolean(cleanUpdates.isAvailable);
    if (Array.isArray(cleanUpdates.features)) {
      cleanUpdates.features = cleanUpdates.features.map((f: any) => String(f || '').trim()).filter(Boolean).slice(0, 12);
    }
    if (updates.customOptions !== undefined) {
      const sanitizedOpts = this.sanitizeCustomOptions(updates.customOptions);
      if (sanitizedOpts && sanitizedOpts.length > 0) {
        cleanUpdates.customOptions = sanitizedOpts;
      } else {
        delete cleanUpdates.customOptions;
        delete product.customOptions;
      }
    }
    if (updates.deliveryCharge === null || updates.deliveryCharge === ('' as any)) {
      delete cleanUpdates.deliveryCharge;
      delete product.deliveryCharge;
    } else if (updates.deliveryCharge !== undefined) {
      const dc = Number(updates.deliveryCharge);
      if (Number.isFinite(dc) && dc >= 0) {
        cleanUpdates.deliveryCharge = Number(Math.min(10000, dc).toFixed(2));
      } else {
        delete cleanUpdates.deliveryCharge;
        delete product.deliveryCharge;
      }
    }
    cleanUpdates.updatedAt = new Date().toISOString();
    Object.assign(product, cleanUpdates);
    this.save();
    this.logAudit('PRODUCT_UPDATED', `Product updated: ${product.title} (Price: $${product.price} USDT)`);
    this.broadcast('product_updated', { action: 'update', product });
    return product;
  }

  public deleteProduct(id: string): boolean {
    const idx = this.data.products.findIndex(p => p.id === id);
    if (idx === -1) return false;
    const deleted = this.data.products.splice(idx, 1)[0];
    this.save();
    this.logAudit('PRODUCT_DELETED', `Product deleted: ${deleted.title}`);
    this.broadcast('product_updated', { action: 'delete', productId: id });
    return true;
  }

  // --- PRODUCT COMMENTS ---
  public getProductComments(productId?: string): ProductComment[] {
    if (!Array.isArray(this.data.productComments)) {
      this.data.productComments = [];
    }
    const list = productId
      ? this.data.productComments.filter((c) => c.productId === productId)
      : this.data.productComments;
    return list.slice().sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public addProductComment(
    userId: string,
    productId: string,
    input: { comment: string; rating?: number }
  ): ProductComment {
    const user = this.getUserById(userId);
    if (!user) throw new Error('Please sign in to post a comment.');
    if (user.status !== 'active') throw new Error(`Account is ${user.status}. Comments are disabled.`);
    const product = this.getProductById(productId);
    if (!product) throw new Error('Product not found');

    const cleanComment = String(input?.comment || '').trim().slice(0, 500);
    if (cleanComment.length < 2) {
      throw new Error('Please write a comment of at least 2 characters.');
    }

    const rawRating = Number(input?.rating ?? 5);
    const safeRating = Number.isFinite(rawRating)
      ? Math.max(1, Math.min(5, Math.round(rawRating)))
      : 5;

    if (!Array.isArray(this.data.productComments)) {
      this.data.productComments = [];
    }

    const newComment: ProductComment = {
      id: this.makeUniqueId('cmt'),
      productId: product.id,
      userId: user.id,
      userName: user.name,
      userAvatar: user.avatar,
      isVerified: Boolean(user.isVerified),
      rating: safeRating,
      comment: cleanComment,
      createdAt: new Date().toISOString()
    };

    this.data.productComments.unshift(newComment);
    this.save();
    this.logAudit(
      'PRODUCT_COMMENT_ADDED',
      `User ${user.name} (${user.id}) commented on "${product.title}" (${safeRating}★)`
    );
    this.broadcast('product_comment_added', newComment);
    return newComment;
  }

  public deleteProductComment(commentId: string): boolean {
    if (!Array.isArray(this.data.productComments)) return false;
    const idx = this.data.productComments.findIndex((c) => c.id === commentId);
    if (idx === -1) return false;
    const removed = this.data.productComments.splice(idx, 1)[0];
    this.save();
    this.logAudit('PRODUCT_COMMENT_DELETED', `Admin removed comment ${removed.id} on product ${removed.productId}`);
    this.broadcast('product_comment_deleted', { commentId: removed.id, productId: removed.productId });
    return true;
  }

  private sanitizeOrderShippingInfo(raw?: Partial<OrderShippingInfo>): OrderShippingInfo {
    const fullName = String(raw?.fullName || '').trim().slice(0, 80);
    const phoneRaw = String(raw?.phone || '').trim().slice(0, 24);
    const phoneDigits = phoneRaw.replace(/[^0-9]/g, '');
    const city = String(raw?.city || '').trim().slice(0, 80);
    const address = String(raw?.address || '').trim().slice(0, 240);
    const postalCode = raw?.postalCode ? String(raw.postalCode).trim().slice(0, 24) : '';
    const note = raw?.note ? String(raw.note).trim().slice(0, 240) : '';

    if (fullName.length < 2) {
      throw new Error('Full name is required for delivery.');
    }
    if (phoneDigits.length < 6) {
      throw new Error('Please enter a valid mobile number (at least 6 digits).');
    }
    if (city.length < 2) {
      throw new Error('City / District name is required.');
    }
    if (address.length < 4) {
      throw new Error('Full delivery address is required.');
    }

    return {
      fullName,
      phone: phoneRaw,
      city,
      address,
      ...(postalCode ? { postalCode } : {}),
      ...(note ? { note } : {})
    };
  }

  // --- ORDERS / PURCHASES ---
  public buyProduct(
    userId: string,
    productId: string,
    options?: {
      paymentMode?: OrderPaymentMode;
      shippingInfo?: OrderShippingInfo;
      quantity?: number;
      selectedOptions?: Record<string, string>;
      clientRequestId?: string;
    }
  ): { order: Order; updatedBalance: number; transaction: Transaction } {
    const user = this.getUserById(userId);
    if (!user) throw new Error('User not found');
    if (user.status !== 'active') throw new Error(`Account is ${user.status}. Purchases are disabled.`);

    const cleanClientReqId =
      typeof options?.clientRequestId === 'string' ? options.clientRequestId.trim().slice(0, 80) : '';
    const dedupKey = cleanClientReqId ? `${user.id}:${cleanClientReqId}` : '';
    if (dedupKey) {
      const nowCutoff = Date.now() - 5 * 60 * 1000;
      for (const [k, v] of this.recentOrderRequestMap.entries()) {
        if (v.createdAtMs < nowCutoff) this.recentOrderRequestMap.delete(k);
      }
      const prev = this.recentOrderRequestMap.get(dedupKey);
      if (prev) {
        const existingOrder = this.data.orders.find((o) => o.id === prev.orderId);
        const existingTx = this.data.transactions.find((t) => t.id === prev.txId);
        if (existingOrder && existingTx) {
          return {
            order: this.attachOrderProductImage(existingOrder),
            updatedBalance: user.balance,
            transaction: existingTx
          };
        }
      }
    }

    const product = this.getProductById(productId);
    if (!product) throw new Error('Product not found');
    if (!product.isAvailable || product.stock <= 0) throw new Error('Product is out of stock');

    const isSellerOrder = Boolean(product.sellerId);
    if (isSellerOrder && product.sellerId === user.id) {
      throw new Error('You cannot order your own listed product.');
    }
    const sellerUser = product.sellerId ? this.getUserById(product.sellerId) : undefined;
    if (isSellerOrder && (!sellerUser || sellerUser.status !== 'active' || !sellerUser.isVerified)) {
      throw new Error('This verified seller listing is currently unavailable.');
    }

    const requestedQty = Number(options?.quantity ?? 1);
    const quantity = Number.isFinite(requestedQty) ? Math.max(1, Math.min(20, Math.floor(requestedQty))) : 1;
    if (quantity > product.stock) {
      throw new Error(`Only ${product.stock} item(s) available in stock.`);
    }

    const sanitizedSelectedOptions: Record<string, string> = {};
    if (Array.isArray(product.customOptions) && product.customOptions.length > 0) {
      for (const group of product.customOptions) {
        const provided = options?.selectedOptions?.[group.name];
        if (provided && group.values.includes(String(provided))) {
          sanitizedSelectedOptions[group.name] = String(provided);
        } else if (group.values.length > 0) {
          sanitizedSelectedOptions[group.name] = group.values[0];
        }
      }
    } else if (options?.selectedOptions && typeof options.selectedOptions === 'object') {
      for (const [k, v] of Object.entries(options.selectedOptions).slice(0, 6)) {
        const cleanK = String(k || '').trim().slice(0, 40);
        const cleanV = String(v || '').trim().slice(0, 40);
        if (cleanK && cleanV) sanitizedSelectedOptions[cleanK] = cleanV;
      }
    }

    const shippingInfo = this.sanitizeOrderShippingInfo(options?.shippingInfo);
    const paymentMode: OrderPaymentMode =
      options?.paymentMode === 'delivery_only' ? 'delivery_only' : 'full';

    const settings = this.getSettings();
    const deliveryCharge =
      typeof product.deliveryCharge === 'number' &&
      Number.isFinite(product.deliveryCharge) &&
      product.deliveryCharge >= 0
        ? Number(product.deliveryCharge.toFixed(2))
        : Number(Math.max(0, Number(settings.productDeliveryCharge ?? 2)).toFixed(2));

    const unitPrice = Number(product.price.toFixed(2));
    const subtotal = Number((unitPrice * quantity).toFixed(2));
    const paidNow =
      paymentMode === 'delivery_only'
        ? deliveryCharge
        : Number((subtotal + deliveryCharge).toFixed(2));
    const dueOnDelivery =
      paymentMode === 'delivery_only' ? subtotal : 0;

    if (user.balance < paidNow) {
      throw new Error(
        `Insufficient USDT balance. Current: $${user.balance.toFixed(2)}, Required: $${paidNow.toFixed(2)}`
      );
    }

    // Deduct payable amount and decrement stock by quantity
    user.balance = Number((user.balance - paidNow).toFixed(2));
    product.stock -= quantity;
    const nowMs = Date.now();

    const order: Order = {
      id: this.makeUniqueId('ord'),
      userId: user.id,
      userEmail: user.email,
      productId: product.id,
      productTitle: product.title,
      productImage: product.image,
      productPrice: subtotal,
      unitPrice,
      quantity,
      ...(Object.keys(sanitizedSelectedOptions).length > 0 ? { selectedOptions: sanitizedSelectedOptions } : {}),
      status: 'processing',
      paymentMode,
      deliveryCharge,
      paidAmount: paidNow,
      dueOnDelivery,
      shippingInfo,
      ...(isSellerOrder
        ? {
            sellerId: product.sellerId,
            sellerName: product.sellerName || sellerUser?.name || 'Verified Seller',
            escrowStatus: 'held' as const
          }
        : {}),
      createdAt: new Date(nowMs).toISOString()
    };
    order.proofToken = this.signEntityProof('ord', order);
    this.data.orders.unshift(order);

    const optSummary =
      Object.keys(sanitizedSelectedOptions).length > 0
        ? ` [${Object.entries(sanitizedSelectedOptions)
            .map(([k, v]) => `${k}: ${v}`)
            .join(', ')}]`
        : '';

    const paymentLabel =
      paymentMode === 'delivery_only'
        ? `Delivery Charge Paid ($${paidNow.toFixed(2)}) · COD: $${dueOnDelivery.toFixed(2)}`
        : `Full Payment ($${subtotal.toFixed(2)} + Delivery $${deliveryCharge.toFixed(2)})`;

    // Ledger transaction
    const purchaseTx: Transaction = {
      id: this.makeUniqueId('tx'),
      userId: user.id,
      type: 'purchase',
      amount: -paidNow,
      balanceAfter: user.balance,
      description: `Ordered "${product.title}" ×${quantity}${optSummary} — ${paymentLabel}${
        isSellerOrder ? ' (Escrow held pending seller confirmation)' : ' (Pending admin confirmation)'
      }`,
      status: 'completed',
      referenceId: order.id,
      createdAt: new Date().toISOString()
    };
    this.data.transactions.unshift(purchaseTx);

    if (!isSellerOrder) {
      this.syncUserVolumeVBadge(user);
    }
    this.touchUserState(user);

    if (dedupKey) {
      this.recentOrderRequestMap.set(dedupKey, {
        orderId: order.id,
        txId: purchaseTx.id,
        createdAtMs: Date.now()
      });
    }

    this.save();
    this.logAudit(
      isSellerOrder ? 'SELLER_PRODUCT_ORDERED' : 'PRODUCT_PURCHASED',
      isSellerOrder
        ? `User ${user.name} (${user.id}) ordered seller product "${product.title}" ×${quantity} from ${product.sellerName} (${product.sellerId}) — $${paidNow.toFixed(2)} USDT held in escrow`
        : `User ${user.name} (${user.id}) ordered "${product.title}" ×${quantity}${optSummary} (${paymentMode}, paid $${paidNow.toFixed(2)} USDT, delivery to ${shippingInfo.city}, ${shippingInfo.phone})`
    );
    this.broadcast('order_created', { order, user, product, transaction: purchaseTx });
    this.emitTransactionEvent('transaction_created', purchaseTx, user);
    return { order, updatedBalance: user.balance, transaction: purchaseTx };
  }

  private attachOrderProductImage(o: Order): Order {
    if (o.productImage) return o;
    const matched = this.data.products.find((p) => p.id === o.productId);
    return matched?.image ? { ...o, productImage: matched.image } : o;
  }

  public getUserOrders(userId: string): Order[] {
    return this.data.orders
      .filter(o => o.userId === userId)
      .map((o) => this.attachOrderProductImage(o));
  }

  public getSellerOrders(sellerId: string): Order[] {
    const seller = this.requireVerifiedSeller(sellerId);
    return this.data.orders
      .filter((o) => o.sellerId === seller.id)
      .map((o) => this.attachOrderProductImage(o))
      .slice()
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public resolveSellerOrder(
    sellerId: string,
    orderId: string,
    action: 'complete' | 'cancel'
  ): { order: Order; seller: User; buyer?: User; transaction?: Transaction } {
    const seller = this.requireVerifiedSeller(sellerId);
    const order = this.data.orders.find((o) => o.id === orderId);
    if (!order) {
      throw new Error('Order not found.');
    }
    if (order.sellerId !== seller.id) {
      throw new Error('Unauthorized: You can only manage orders for your own products.');
    }
    if (order.status !== 'processing') {
      throw new Error(`Order has already been ${order.status}.`);
    }
    if (action !== 'complete' && action !== 'cancel') {
      throw new Error('Invalid seller order action.');
    }

    const settlementAmount = Number((order.paidAmount ?? order.productPrice ?? 0).toFixed(2));
    const nowIso = new Date().toISOString();
    const buyer = this.getUserById(order.userId);

    if (action === 'complete') {
      order.status = 'completed';
      order.escrowStatus = 'released';
      order.settledAt = nowIso;

      let payoutTx: Transaction | undefined;
      if (settlementAmount > 0) {
        seller.balance = Number((seller.balance + settlementAmount).toFixed(2));
        seller.totalEarned = Number((seller.totalEarned + settlementAmount).toFixed(2));
        payoutTx = {
          id: this.makeUniqueId('tx-sell'),
          userId: seller.id,
          type: 'seller_payout',
          amount: settlementAmount,
          balanceAfter: seller.balance,
          description: `Seller Sale Completed: "${order.productTitle}" ×${order.quantity || 1} (+$${settlementAmount.toFixed(2)} USDT)`,
          status: 'completed',
          referenceId: order.id,
          createdAt: nowIso
        };
        this.data.transactions.unshift(payoutTx);
      }

      this.syncUserVolumeVBadge(seller);
      this.touchUserState(seller);
      if (buyer) {
        this.syncUserVolumeVBadge(buyer);
        this.touchUserState(buyer);
      }

      this.save();
      this.logAudit(
        'SELLER_ORDER_COMPLETED',
        `Verified seller ${seller.name} (${seller.id}) completed order #${order.id} ("${order.productTitle}") and received +$${settlementAmount.toFixed(2)} USDT`
      );
      this.broadcast('seller_order_updated', {
        action: 'complete',
        order,
        seller,
        buyerId: order.userId,
        ...(payoutTx ? { transaction: payoutTx } : {})
      });
      this.emitTransactionEvent('transaction_created', payoutTx, seller);
      return { order, seller, buyer, ...(payoutTx ? { transaction: payoutTx } : {}) };
    }

    // Cancel & Refund full paid amount to Buyer + restore stock
    order.status = 'cancelled';
    order.escrowStatus = 'refunded';
    order.settledAt = nowIso;

    const product = this.getProductById(order.productId);
    if (product) {
      product.stock += Math.max(1, Math.floor(Number(order.quantity || 1)));
    }

    let refundTx: Transaction | undefined;
    if (buyer && settlementAmount > 0) {
      buyer.balance = Number((buyer.balance + settlementAmount).toFixed(2));
      this.touchUserState(buyer);
      refundTx = {
        id: this.makeUniqueId('tx-refnd'),
        userId: buyer.id,
        type: 'refund',
        amount: settlementAmount,
        balanceAfter: buyer.balance,
        description: `Order Cancelled & Refunded: "${order.productTitle}" (+$${settlementAmount.toFixed(2)} USDT)`,
        status: 'completed',
        referenceId: order.id,
        createdAt: nowIso
      };
      this.data.transactions.unshift(refundTx);
    }

    this.save();
    this.logAudit(
      'SELLER_ORDER_CANCELLED',
      `Verified seller ${seller.name} (${seller.id}) cancelled order #${order.id} ("${order.productTitle}") — refunded $${settlementAmount.toFixed(2)} USDT to buyer ${order.userId}`
    );
    this.broadcast('seller_order_updated', {
      action: 'cancel',
      order,
      seller,
      buyer,
      buyerId: order.userId,
      ...(refundTx ? { transaction: refundTx } : {})
    });
    this.emitTransactionEvent('transaction_created', refundTx, buyer);
    return { order, seller, buyer, ...(refundTx ? { transaction: refundTx } : {}) };
  }

  public getAllOrders(): Order[] {
    // Verified-seller orders route directly to the seller dashboard and are excluded from Admin Panel orders
    return this.data.orders
      .filter((o) => !o.sellerId)
      .map((o) => this.attachOrderProductImage(o))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public resolveAdminOrder(
    orderId: string,
    action: 'complete' | 'cancel',
    reason?: string
  ): { order: Order; buyer?: User; transaction?: Transaction } {
    const order = this.data.orders.find((o) => o.id === orderId);
    if (!order) {
      throw new Error('Order not found.');
    }
    if (order.sellerId) {
      throw new Error('Verified seller orders are managed by the verified seller.');
    }
    if (action !== 'complete' && action !== 'cancel') {
      throw new Error('Invalid order action.');
    }
    if (order.status === 'cancelled') {
      throw new Error('Order has already been cancelled and refunded.');
    }

    const nowIso = new Date().toISOString();
    const buyer = this.getUserById(order.userId);
    const settlementAmount = Number((order.paidAmount ?? order.productPrice ?? 0).toFixed(2));

    if (action === 'complete') {
      if (order.status === 'completed') {
        throw new Error('Order is already marked as successful.');
      }
      order.status = 'completed';
      order.settledAt = nowIso;

      let commissionReferrer: User | undefined;
      let commissionTx: Transaction | undefined;
      if (buyer && settlementAmount > 0 && buyer.referredBy) {
        const alreadyCommissioned = this.data.transactions.some(
          (t) => t.type === 'referral_commission' && t.referenceId === order.id
        );
        if (!alreadyCommissioned) {
          const referrer = this.getUserById(buyer.referredBy);
          if (referrer && referrer.status === 'active') {
            const commissionPct = this.data.settings.referralCommissionPercent || 10;
            const commission = Number(((settlementAmount * commissionPct) / 100).toFixed(2));
            if (commission > 0) {
              referrer.balance = Number((referrer.balance + commission).toFixed(2));
              referrer.totalEarned = Number((referrer.totalEarned + commission).toFixed(2));
              referrer.referralEarnings = Number((referrer.referralEarnings + commission).toFixed(2));
              commissionReferrer = referrer;
              this.touchUserState(referrer);
              commissionTx = {
                id: this.makeUniqueId('tx-ref'),
                userId: referrer.id,
                type: 'referral_commission',
                amount: commission,
                balanceAfter: referrer.balance,
                description: `${commissionPct}% Referral Commission on order by ${buyer.name}`,
                status: 'completed',
                referenceId: order.id,
                createdAt: nowIso
              };
              this.data.transactions.unshift(commissionTx);
              this.upsertReferralRecord(referrer, buyer, {
                commissionEarned: commission,
                isQualified: true,
                qualifiedAt: nowIso,
                qualificationSource: 'purchase',
                createdAt: nowIso
              });
            }
          }
        }
      }

      if (buyer) {
        this.syncUserVolumeVBadge(buyer);
        this.touchUserState(buyer);
      }
      if (commissionReferrer) {
        this.syncUserVolumeVBadge(commissionReferrer);
      }

      const enriched = this.attachOrderProductImage(order);
      this.save();
      this.logAudit(
        'ADMIN_ORDER_COMPLETED',
        `Admin marked order #${order.id} ("${order.productTitle}") as successful ($${settlementAmount.toFixed(2)} USDT)`
      );
      this.broadcast('order_updated', {
        action: 'complete',
        order: enriched,
        buyer,
        buyerId: order.userId,
        ...(commissionTx ? { transaction: commissionTx } : {})
      });
      this.emitTransactionEvent('transaction_created', commissionTx, commissionReferrer);
      return { order: enriched, buyer, ...(commissionTx ? { transaction: commissionTx } : {}) };
    }

    // Cancel & Refund to buyer wallet + restore product stock
    const alreadyRefunded = this.data.transactions.some(
      (t) => t.type === 'refund' && t.referenceId === order.id
    );
    order.status = 'cancelled';
    order.settledAt = nowIso;

    const product = this.getProductById(order.productId);
    if (product) {
      product.stock += Math.max(1, Math.floor(Number(order.quantity || 1)));
    }

    let refundTx: Transaction | undefined;
    if (buyer && settlementAmount > 0 && !alreadyRefunded) {
      buyer.balance = Number((buyer.balance + settlementAmount).toFixed(2));
      this.touchUserState(buyer);
      refundTx = {
        id: this.makeUniqueId('tx-refnd'),
        userId: buyer.id,
        type: 'refund',
        amount: settlementAmount,
        balanceAfter: buyer.balance,
        description: `Order Cancelled & Refunded by Admin: "${order.productTitle}" (+$${settlementAmount.toFixed(2)} USDT)${
          reason ? ` — ${reason}` : ''
        }`,
        status: 'completed',
        referenceId: order.id,
        createdAt: nowIso
      };
      this.data.transactions.unshift(refundTx);
    }

    const enriched = this.attachOrderProductImage(order);
    this.save();
    this.logAudit(
      'ADMIN_ORDER_CANCELLED',
      `Admin cancelled order #${order.id} ("${order.productTitle}") — refunded $${settlementAmount.toFixed(2)} USDT to ${order.userId}`
    );
    this.broadcast('order_updated', {
      action: 'cancel',
      order: enriched,
      buyer,
      buyerId: order.userId,
      ...(refundTx ? { transaction: refundTx } : {})
    });
    this.emitTransactionEvent('transaction_created', refundTx, buyer);
    return { order: enriched, buyer, ...(refundTx ? { transaction: refundTx } : {}) };
  }

  // --- DEPOSITS ---
  public submitDeposit(userId: string, amount: number, txHash: string, networkInput?: string): DepositRequest {
    const user = this.getUserById(userId);
    if (!user) throw new Error('User not found');
    if (user.status !== 'active') throw new Error(`Account is ${user.status}. Deposits not permitted.`);

    const settings = this.getSettings();
    const networks = settings.depositNetworks || DEFAULT_DEPOSIT_NETWORKS;
    const enabledNetworks = networks.filter((n) => n.enabled);

    let selectedNetwork: DepositNetworkConfig | undefined;
    if (networkInput && networkInput.trim()) {
      const target = networkInput.trim().toLowerCase();
      selectedNetwork = networks.find(
        (n) =>
          n.id.toLowerCase() === target ||
          n.code.toLowerCase() === target ||
          n.shortLabel.toLowerCase() === target ||
          n.name.toLowerCase() === target
      );
      if (!selectedNetwork) {
        throw new Error('The selected deposit network is invalid.');
      }
      if (!selectedNetwork.enabled) {
        throw new Error(`Deposits on ${selectedNetwork.name} are temporarily disabled.`);
      }
    } else {
      selectedNetwork = enabledNetworks[0] || networks[0];
    }

    const min = selectedNetwork ? selectedNetwork.minDeposit : settings.minDeposit || 10;
    const netLabel = selectedNetwork ? selectedNetwork.shortLabel : 'USDT BEP-20';
    const receivingAddress = selectedNetwork ? selectedNetwork.walletAddress : settings.usdtBep20Address;

    if (amount < min) {
      throw new Error(`Minimum deposit on ${netLabel} is $${min} USDT.`);
    }

    // Check duplicate txHash
    const existing = this.data.deposits.find(d => d.txHash.toLowerCase() === txHash.trim().toLowerCase());
    if (existing) {
      throw new Error('This transaction hash has already been submitted.');
    }

    const bdtRate = Math.max(1, Number(settings.bdtExchangeRate || 120));
    const amountBdt = Number((amount * bdtRate).toFixed(2));

    const deposit: DepositRequest = {
      id: this.makeUniqueId('dep'),
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      amount,
      amountBdt,
      bdtRate,
      txHash: txHash.trim(),
      network: netLabel,
      walletAddress: receivingAddress,
      status: 'pending',
      notes: `Submitted via ${netLabel} (${selectedNetwork?.estimatedTime || '~2 mins'}) — $${amount.toFixed(2)} USDT (৳${amountBdt.toLocaleString()} BDT @ ৳${bdtRate}/$). Waiting for admin approval.`,
      createdAt: new Date().toISOString()
    };
    deposit.proofToken = this.signEntityProof('dep', deposit);

    this.data.deposits.unshift(deposit);

    const pendingDepTx: Transaction = {
      id: this.makeUniqueId('tx-dep'),
      userId: user.id,
      type: 'deposit',
      amount: deposit.amount,
      balanceAfter: user.balance,
      description: `Deposit Pending: $${deposit.amount} USDT (৳${amountBdt.toLocaleString()} BDT · ${netLabel})`,
      status: 'pending',
      referenceId: deposit.id,
      createdAt: deposit.createdAt
    };
    this.data.transactions.unshift(pendingDepTx);

    this.save();
    if (!IS_SERVERLESS_RUNTIME) this.flushSync();
    this.logAudit(
      'DEPOSIT_SUBMITTED',
      `Deposit of $${amount} (৳${amountBdt.toLocaleString()} BDT) ${netLabel} submitted by ${user.name} (${user.id}). TxHash: ${txHash.slice(0, 10)}...`
    );
    this.broadcast('deposit_submitted', { deposit, user, transaction: pendingDepTx });
    this.emitTransactionEvent('transaction_created', pendingDepTx, user);
    return deposit;
  }

  public approveDeposit(depositId: string, notes?: string): DepositRequest {
    const deposit = this.data.deposits.find(d => d.id === depositId);
    if (!deposit) throw new Error('Deposit not found');
    if (deposit.status !== 'pending') throw new Error(`Deposit is already ${deposit.status}`);

    const user = this.getUserById(deposit.userId);
    if (!user) throw new Error('User not found for deposit');

    const bdtRate = Math.max(1, Number(deposit.bdtRate || this.data.settings.bdtExchangeRate || 120));
    const amountBdt = Number((deposit.amount * bdtRate).toFixed(2));
    deposit.bdtRate = deposit.bdtRate || bdtRate;
    deposit.amountBdt = deposit.amountBdt ?? amountBdt;
    deposit.status = 'approved';
    deposit.processedAt = new Date().toISOString();
    if (notes) deposit.notes = notes;

    // Credit user balance
    user.balance = Number((user.balance + deposit.amount).toFixed(2));
    user.totalDeposited = Number((user.totalDeposited + deposit.amount).toFixed(2));

    // Update pending deposit ledger record or create a new completed entry
    let depositTx = this.data.transactions.find(
      (t) => t.referenceId === deposit.id && t.type === 'deposit'
    );
    const txEvent: 'transaction_created' | 'transaction_updated' = depositTx
      ? 'transaction_updated'
      : 'transaction_created';
    if (depositTx) {
      depositTx.status = 'completed';
      depositTx.balanceAfter = user.balance;
      depositTx.description = `Deposit Approved: $${deposit.amount} USDT (৳${amountBdt.toLocaleString()} BDT · ${deposit.network || 'USDT BEP-20'})`;
    } else {
      depositTx = {
        id: this.makeUniqueId('tx-dep'),
        userId: user.id,
        type: 'deposit',
        amount: deposit.amount,
        balanceAfter: user.balance,
        description: `Deposit Approved: $${deposit.amount} USDT (৳${amountBdt.toLocaleString()} BDT · ${deposit.network || 'USDT BEP-20'})`,
        status: 'completed',
        referenceId: deposit.id,
        createdAt: new Date().toISOString()
      };
      this.data.transactions.unshift(depositTx);
    }

    this.syncUserVolumeVBadge(user);
    this.touchUserState(user);

    this.save();
    if (!IS_SERVERLESS_RUNTIME) this.flushSync();
    this.logAudit('DEPOSIT_APPROVED', `Admin approved deposit ${deposit.id} ($${deposit.amount} USDT) for ${user.name}`);
    this.broadcast('deposit_updated', { deposit, user, transaction: depositTx });
    this.emitTransactionEvent(txEvent, depositTx, user);
    this.emitSuccessfulTransaction(depositTx, user);
    return deposit;
  }

  public rejectDeposit(depositId: string, reason: string): DepositRequest {
    const deposit = this.data.deposits.find(d => d.id === depositId);
    if (!deposit) throw new Error('Deposit not found');
    if (deposit.status !== 'pending') throw new Error(`Deposit is already ${deposit.status}`);

    const user = this.getUserById(deposit.userId);
    deposit.status = 'rejected';
    deposit.processedAt = new Date().toISOString();
    deposit.notes = reason || 'Rejected by Admin. Invalid transaction or amount mismatch.';

    let depositTx = this.data.transactions.find(
      (t) => t.referenceId === deposit.id && t.type === 'deposit'
    );
    const txEvent: 'transaction_created' | 'transaction_updated' = depositTx
      ? 'transaction_updated'
      : 'transaction_created';
    if (depositTx) {
      depositTx.status = 'rejected';
      depositTx.balanceAfter = user ? user.balance : depositTx.balanceAfter;
      depositTx.description = `Deposit Rejected: $${deposit.amount} USDT (${deposit.notes})`;
    } else {
      depositTx = {
        id: this.makeUniqueId('tx-dep'),
        userId: deposit.userId,
        type: 'deposit',
        amount: deposit.amount,
        balanceAfter: user ? user.balance : 0,
        description: `Deposit Rejected: $${deposit.amount} USDT (${deposit.notes})`,
        status: 'rejected',
        referenceId: deposit.id,
        createdAt: deposit.processedAt
      };
      this.data.transactions.unshift(depositTx);
    }
    if (user) {
      this.touchUserState(user);
    }

    this.save();
    if (!IS_SERVERLESS_RUNTIME) this.flushSync();
    this.logAudit('DEPOSIT_REJECTED', `Admin rejected deposit ${deposit.id}. Reason: ${deposit.notes}`);
    this.broadcast('deposit_updated', { deposit, ...(user ? { user } : {}), transaction: depositTx });
    this.emitTransactionEvent(txEvent, depositTx, user);
    return deposit;
  }

  public getUserDeposits(userId: string): DepositRequest[] {
    return this.data.deposits.filter(d => d.userId === userId);
  }

  public getAllDeposits(): DepositRequest[] {
    return this.data.deposits;
  }

  public getDepositById(depositId: string): DepositRequest | undefined {
    return this.data.deposits.find(d => d.id === depositId);
  }

  // --- WITHDRAWALS ---
  public submitWithdrawal(
    userId: string,
    amountBdt: number,
    toAddress: string,
    methodId?: string
  ): WithdrawalRequest {
    const user = this.getUserById(userId);
    if (!user) throw new Error('User not found');
    if (user.status !== 'active') throw new Error(`Account is ${user.status}. Withdrawals not permitted.`);

    const settings = this.getSettings();
    if (settings.withdrawalsEnabled === false) {
      throw new Error('Withdrawals are currently turned off by Admin. Please try again later.');
    }

    const methods = settings.withdrawalMethods || DEFAULT_WITHDRAWAL_METHODS;
    const requestedKey = String(methodId || '').trim().toUpperCase();
    const selectedMethod = methods.find(
      (m) => m.id.toUpperCase() === requestedKey || m.name.toUpperCase() === requestedKey
    );
    if (!selectedMethod) {
      throw new Error('Please choose a valid Bangladeshi withdrawal method: bKash, Nagad, Rocket, or Upay.');
    }
    if (!selectedMethod.enabled) {
      throw new Error(`${selectedMethod.name} withdrawals are currently turned off by Admin.`);
    }

    const numericBdt = Number(amountBdt);
    const minBdt = Number(selectedMethod.minWithdrawal ?? settings.minWithdrawalBdt ?? 100);
    if (!Number.isFinite(numericBdt) || numericBdt < minBdt) {
      throw new Error(`Minimum withdrawal for ${selectedMethod.name} is ৳${minBdt} BDT.`);
    }

    const cleanNumber = String(toAddress || '').replace(/[\s-]/g, '').trim();
    const isValidBdNumber =
      selectedMethod.id === 'ROCKET'
        ? /^01[3-9]\d{8,9}$/.test(cleanNumber)
        : /^01[3-9]\d{8}$/.test(cleanNumber);
    if (!isValidBdNumber) {
      throw new Error(
        selectedMethod.id === 'ROCKET'
          ? 'Please enter a valid 11 or 12-digit Bangladeshi Rocket number (e.g. 017XXXXXXXX).'
          : `Please enter a valid 11-digit Bangladeshi ${selectedMethod.name} number (e.g. 017XXXXXXXX).`
      );
    }

    const bdtRate = Math.max(1, Number(settings.bdtExchangeRate || 120));
    const usdtAmount = Number((numericBdt / bdtRate).toFixed(2));
    if (usdtAmount <= 0) {
      throw new Error('Withdrawal amount is too small.');
    }
    if (user.balance < usdtAmount) {
      throw new Error(
        `Insufficient balance. Need $${usdtAmount.toFixed(2)} USDT (৳${numericBdt.toFixed(2)} BDT), Available: $${user.balance.toFixed(2)} USDT.`
      );
    }

    const feePct = Number(selectedMethod.feePercent ?? settings.withdrawalFeePercent ?? 2.0);
    const roundedBdt = Number(numericBdt.toFixed(2));
    const feeBdt = Number(((roundedBdt * feePct) / 100).toFixed(2));
    const finalAmountBdt = Math.max(0, Number((roundedBdt - feeBdt).toFixed(2)));
    const feeUsdt = Number(((usdtAmount * feePct) / 100).toFixed(2));
    const finalUsdt = Math.max(0, Number((usdtAmount - feeUsdt).toFixed(2)));

    // Deduct USDT equivalent immediately on request to prevent double spending
    user.balance = Math.max(0, Number((user.balance - usdtAmount).toFixed(2)));
    this.touchUserState(user);

    const withdrawal: WithdrawalRequest = {
      id: this.makeUniqueId('wth'),
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      amount: usdtAmount,
      network: selectedMethod.name,
      methodId: selectedMethod.id,
      toAddress: cleanNumber,
      fee: feeUsdt,
      finalAmount: finalUsdt,
      currency: 'BDT',
      amountBdt: roundedBdt,
      feeBdt,
      finalAmountBdt,
      feePercent: feePct,
      bdtRate,
      status: 'pending',
      notes: `${selectedMethod.name} payout: ৳${finalAmountBdt.toFixed(2)} BDT net (Charge ${feePct}%: ৳${feeBdt.toFixed(2)} BDT). Awaiting Admin release.`,
      createdAt: new Date().toISOString()
    };
    withdrawal.proofToken = this.signEntityProof('wth', withdrawal);

    this.data.withdrawals.unshift(withdrawal);

    const wthTx: Transaction = {
      id: this.makeUniqueId('tx-wth'),
      userId: user.id,
      type: 'withdrawal',
      amount: -usdtAmount,
      balanceAfter: user.balance,
      description: `${selectedMethod.name} withdrawal to ${cleanNumber} (৳${roundedBdt.toFixed(0)} BDT · Net ৳${finalAmountBdt.toFixed(2)} BDT)`,
      status: 'pending',
      referenceId: withdrawal.id,
      createdAt: new Date().toISOString()
    };
    this.data.transactions.unshift(wthTx);

    this.save();
    if (!IS_SERVERLESS_RUNTIME) this.flushSync();
    this.logAudit(
      'WITHDRAWAL_REQUESTED',
      `User ${user.name} (${user.id}) requested ৳${roundedBdt.toFixed(2)} BDT ($${usdtAmount.toFixed(2)} USDT) via ${selectedMethod.name} to ${cleanNumber}`
    );
    this.broadcast('withdrawal_submitted', { withdrawal, user, transaction: wthTx });
    this.emitTransactionEvent('transaction_created', wthTx, user);
    return withdrawal;
  }

  public approveWithdrawal(withdrawalId: string, txHash?: string, notes?: string): WithdrawalRequest {
    const withdrawal = this.data.withdrawals.find(w => w.id === withdrawalId);
    if (!withdrawal) throw new Error('Withdrawal not found');
    if (withdrawal.status !== 'pending') throw new Error(`Withdrawal is already ${withdrawal.status}`);

    const user = this.getUserById(withdrawal.userId);
    if (!user) throw new Error('User not found');

    withdrawal.status = 'approved';
    withdrawal.processedAt = new Date().toISOString();
    const isBep20 =
      withdrawal.methodId === 'BEP20' ||
      String(withdrawal.network || '').toUpperCase().includes('BEP-20');
    const prefixMap: Record<string, string> = {
      BKASH: 'BKS',
      NAGAD: 'NGD',
      ROCKET: 'RKT',
      UPAY: 'UPY'
    };
    const trxPrefix = prefixMap[String(withdrawal.methodId || '').toUpperCase()] || 'PAY';
    withdrawal.txHash =
      txHash ||
      (isBep20
        ? `0x${Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('')}`
        : `${trxPrefix}-${Date.now().toString(36).toUpperCase()}`);
    withdrawal.notes =
      notes ||
      (isBep20
        ? 'Processed and transferred on BNB Smart Chain (BEP-20).'
        : `Sent ৳${Number(withdrawal.finalAmountBdt ?? 0).toFixed(2)} BDT via ${withdrawal.network} to ${withdrawal.toAddress}.`);

    user.totalWithdrawn = Number((user.totalWithdrawn + withdrawal.amount).toFixed(2));

    // Update corresponding transaction status to completed
    let tx = this.data.transactions.find(t => t.referenceId === withdrawal.id && t.type === 'withdrawal');
    const txEvent: 'transaction_created' | 'transaction_updated' = tx
      ? 'transaction_updated'
      : 'transaction_created';
    if (tx) {
      tx.status = 'completed';
    } else {
      tx = {
        id: this.makeUniqueId('tx-wth'),
        userId: user.id,
        type: 'withdrawal',
        amount: -withdrawal.amount,
        balanceAfter: user.balance,
        description: `Withdrawal completed to ${withdrawal.toAddress}`,
        status: 'completed',
        referenceId: withdrawal.id,
        createdAt: new Date().toISOString()
      };
      this.data.transactions.unshift(tx);
    }

    this.syncUserVolumeVBadge(user);
    this.touchUserState(user);

    this.save();
    if (!IS_SERVERLESS_RUNTIME) this.flushSync();
    this.logAudit('WITHDRAWAL_APPROVED', `Admin approved ${withdrawal.network} withdrawal ${withdrawal.id} ($${withdrawal.amount} USDT) for ${user.name}`);
    this.broadcast('withdrawal_updated', { withdrawal, user, transaction: tx });
    this.emitTransactionEvent(txEvent, tx, user);
    this.emitSuccessfulTransaction(tx, user);
    return withdrawal;
  }

  public rejectWithdrawal(withdrawalId: string, reason: string): WithdrawalRequest {
    const withdrawal = this.data.withdrawals.find(w => w.id === withdrawalId);
    if (!withdrawal) throw new Error('Withdrawal not found');
    if (withdrawal.status !== 'pending') throw new Error(`Withdrawal is already ${withdrawal.status}`);

    const user = this.getUserById(withdrawal.userId);
    if (!user) throw new Error('User not found');

    // Refund user balance
    user.balance = Number((user.balance + withdrawal.amount).toFixed(2));
    this.touchUserState(user);

    withdrawal.status = 'rejected';
    withdrawal.processedAt = new Date().toISOString();
    withdrawal.notes = reason || 'Rejected by Admin. Balance refunded.';

    // Update corresponding transaction status to rejected
    const tx = this.data.transactions.find(t => t.referenceId === withdrawal.id && t.type === 'withdrawal');
    if (tx) {
      tx.status = 'rejected';
    }

    // Ledger refund entry
    const refundTx: Transaction = {
      id: this.makeUniqueId('tx-ref'),
      userId: user.id,
      type: 'refund',
      amount: withdrawal.amount,
      balanceAfter: user.balance,
      description: `Refund: Withdrawal ${withdrawal.id} rejected (${reason || 'Admin review'})`,
      status: 'completed',
      referenceId: withdrawal.id,
      createdAt: new Date().toISOString()
    };
    this.data.transactions.unshift(refundTx);

    const affectedTxs = [refundTx, ...(tx ? [tx] : [])];

    this.save();
    if (!IS_SERVERLESS_RUNTIME) this.flushSync();
    this.logAudit('WITHDRAWAL_REJECTED', `Admin rejected withdrawal ${withdrawal.id}. Balance refunded to ${user.name}`);
    this.broadcast('withdrawal_updated', { withdrawal, user, transaction: refundTx, transactions: affectedTxs });
    if (tx) {
      this.emitTransactionEvent('transaction_updated', tx, user);
    }
    this.emitTransactionEvent('transaction_created', refundTx, user);
    return withdrawal;
  }

  public getUserWithdrawals(userId: string): WithdrawalRequest[] {
    return this.data.withdrawals.filter(w => w.userId === userId);
  }

  public getAllWithdrawals(): WithdrawalRequest[] {
    return this.data.withdrawals;
  }

  public getWithdrawalById(withdrawalId: string): WithdrawalRequest | undefined {
    return this.data.withdrawals.find(w => w.id === withdrawalId);
  }

  // --- REWARDS & TASKS ---
  public getTasks(): RewardTask[] {
    return this.data.tasks;
  }

  public updateTask(id: string, updates: Partial<RewardTask>): RewardTask {
    const task = this.data.tasks.find(t => t.id === id);
    if (!task) throw new Error('Task not found');
    Object.assign(task, updates);
    this.save();
    this.broadcast('task_updated', task);
    return task;
  }

  private awardFirstClaimReferralBonus(
    user: User,
    _reward: number,
    _claimTitle: string,
    _claimRecordId: string
  ): { referrerId: string; bonusAmount: number; bonusPercent: number } | undefined {
    user.firstTaskCompleted = true;
    return undefined;
  }

  public claimProductDailyReward(
    userId: string,
    orderId: string
  ): {
    order: Order;
    reward: number;
    balance: number;
    nextClaimAt: string;
    transaction: Transaction;
    firstTaskBonus?: { referrerId: string; bonusAmount: number; bonusPercent: number };
  } {
    const user = this.getUserById(userId);
    if (!user) throw new Error('User not found');
    if (user.status !== 'active') throw new Error(`Account is ${user.status}. Claims are disabled.`);

    const order = this.data.orders.find(o => o.id === orderId && o.userId === user.id);
    if (!order) throw new Error('Purchased product order not found');
    if (order.status !== 'completed') throw new Error('Order is not active');

    const durationDays = order.durationDays || 30;
    const product = this.getProductById(order.productId);
    const dailyReward =
      typeof order.dailyRewardAmount === 'number' && order.dailyRewardAmount > 0
        ? order.dailyRewardAmount
        : product?.dailyRewardAmount || 0;

    if (dailyReward <= 0) {
      throw new Error('No daily income is configured for this product.');
    }

    if ((order.daysClaimed || 0) >= durationDays) {
      throw new Error(`All ${durationDays} days of daily income for this product have already been claimed.`);
    }

    if (order.expiresAt && Date.now() > new Date(order.expiresAt).getTime()) {
      throw new Error(`The ${durationDays}-day duration for this product has expired.`);
    }

    const ONE_DAY_MS = 24 * 60 * 60 * 1000;
    if (order.lastClaimedAt) {
      const elapsedMs = Date.now() - new Date(order.lastClaimedAt).getTime();
      if (elapsedMs < ONE_DAY_MS) {
        const remainingMs = ONE_DAY_MS - elapsedMs;
        const totalMins = Math.max(1, Math.ceil(remainingMs / (60 * 1000)));
        const hrs = Math.floor(totalMins / 60);
        const mins = totalMins % 60;
        throw new Error(`Please wait ${hrs}h ${mins}m before claiming the next daily income.`);
      }
    }

    const nowIso = new Date().toISOString();
    order.daysClaimed = (order.daysClaimed || 0) + 1;
    order.totalEarnedFromOrder = Number(((order.totalEarnedFromOrder || 0) + dailyReward).toFixed(2));
    order.lastClaimedAt = nowIso;

    user.balance = Number((user.balance + dailyReward).toFixed(2));
    user.totalEarned = Number((user.totalEarned + dailyReward).toFixed(2));

    const claimTitle = `${order.productTitle} (Day ${order.daysClaimed}/${durationDays})`;
    const claimRecord: ClaimHistoryItem = {
      id: this.makeUniqueId('clm-prod'),
      userId: user.id,
      taskId: order.id,
      taskTitle: claimTitle,
      rewardAmount: dailyReward,
      claimedAt: nowIso
    };
    this.data.claims.unshift(claimRecord);

    const claimTx: Transaction = {
      id: this.makeUniqueId('tx-prodclm'),
      userId: user.id,
      type: 'reward_claim',
      amount: dailyReward,
      balanceAfter: user.balance,
      description: `Product Daily Income: ${claimTitle}`,
      status: 'completed',
      referenceId: order.id,
      createdAt: nowIso
    };
    this.data.transactions.unshift(claimTx);

    const firstTaskBonus = this.awardFirstClaimReferralBonus(user, dailyReward, claimTitle, claimRecord.id);
    const nextClaimAt = new Date(Date.now() + ONE_DAY_MS).toISOString();

    this.syncUserVolumeVBadge(user);
    this.touchUserState(user);
    if (firstTaskBonus) {
      const refUser = this.getUserById(firstTaskBonus.referrerId);
      if (refUser) this.syncUserVolumeVBadge(refUser);
    }

    this.save();
    this.logAudit(
      'PRODUCT_DAILY_EARNING_CLAIMED',
      `User ${user.name} (${user.id}) claimed $${dailyReward} USDT (${order.daysClaimed}/${durationDays}) from ${order.productTitle}`
    );
    this.broadcast('order_updated', { order, user, transaction: claimTx });
    this.broadcast('reward_claimed', { user, claimRecord, firstTaskBonus, transaction: claimTx });
    this.emitTransactionEvent('transaction_created', claimTx, user);
    return { order, reward: dailyReward, balance: user.balance, nextClaimAt, transaction: claimTx, firstTaskBonus };
  }

  public claimDailyReward(
    userId: string
  ): {
    reward: number;
    balance: number;
    nextClaimAt: string;
    claimRecord: ClaimHistoryItem;
    transaction: Transaction;
    firstTaskBonus?: { referrerId: string; bonusAmount: number; bonusPercent: number };
  } {
    const user = this.getUserById(userId);
    if (!user) throw new Error('User not found');
    if (user.status !== 'active') throw new Error(`Account is ${user.status}. Claims are disabled.`);

    if (this.data.settings.dailyClaimEnabled === false) {
      throw new Error('Daily Claim is temporarily disabled by Admin.');
    }

    const reward = Number(this.data.settings.claimRewardAmount ?? 0.5);
    if (!Number.isFinite(reward) || reward <= 0) {
      throw new Error('Daily Claim reward amount is not configured by Admin.');
    }

    const intervalMinutes = Math.max(1, Number(this.data.settings.claimIntervalMinutes ?? 1440));
    const intervalMs = intervalMinutes * 60 * 1000;

    const recentClaim = this.data.claims
      .filter(c => c.userId === user.id && (c.taskId === 'daily-claim' || c.taskId === 'task-daily'))
      .sort((a, b) => new Date(b.claimedAt).getTime() - new Date(a.claimedAt).getTime())[0];

    if (recentClaim) {
      const elapsedMs = Date.now() - new Date(recentClaim.claimedAt).getTime();
      if (elapsedMs < intervalMs) {
        const remainingMs = intervalMs - elapsedMs;
        const totalMins = Math.max(1, Math.ceil(remainingMs / (60 * 1000)));
        const hrs = Math.floor(totalMins / 60);
        const mins = totalMins % 60;
        throw new Error(`Daily Claim is on cooldown! Please try again in ${hrs}h ${mins}m.`);
      }
    }

    const nowIso = new Date().toISOString();
    const claimTitle = this.data.settings.dailyClaimTitle || 'Daily Claim Bonus';

    user.balance = Number((user.balance + reward).toFixed(2));
    user.totalEarned = Number((user.totalEarned + reward).toFixed(2));

    const claimRecord: ClaimHistoryItem = {
      id: this.makeUniqueId('clm-daily'),
      userId: user.id,
      taskId: 'daily-claim',
      taskTitle: claimTitle,
      rewardAmount: reward,
      claimedAt: nowIso
    };
    this.data.claims.unshift(claimRecord);

    const dailyTx: Transaction = {
      id: this.makeUniqueId('tx-daily'),
      userId: user.id,
      type: 'daily_checkin',
      amount: reward,
      balanceAfter: user.balance,
      description: claimTitle,
      status: 'completed',
      referenceId: claimRecord.id,
      createdAt: nowIso
    };
    this.data.transactions.unshift(dailyTx);

    const firstTaskBonus = this.awardFirstClaimReferralBonus(user, reward, claimTitle, claimRecord.id);
    const nextClaimAt = new Date(Date.now() + intervalMs).toISOString();

    this.syncUserVolumeVBadge(user);
    this.touchUserState(user);
    if (firstTaskBonus) {
      const refUser = this.getUserById(firstTaskBonus.referrerId);
      if (refUser) this.syncUserVolumeVBadge(refUser);
    }

    this.save();
    this.logAudit('DAILY_CLAIM_COMPLETED', `User ${user.name} (${user.id}) claimed $${reward.toFixed(2)} USDT Daily Claim`);
    this.broadcast('reward_claimed', { user, claimRecord, firstTaskBonus, transaction: dailyTx });
    this.emitTransactionEvent('transaction_created', dailyTx, user);
    return { reward, balance: user.balance, nextClaimAt, claimRecord, transaction: dailyTx, firstTaskBonus };
  }

  public claimTaskReward(
    userId: string,
    taskId: string
  ): {
    reward: number;
    balance: number;
    nextClaimAt: string;
    transaction: Transaction;
    firstTaskBonus?: { referrerId: string; bonusAmount: number; bonusPercent: number };
  } {
    if (!taskId || taskId === 'daily-claim' || taskId === 'task-daily') {
      const res = this.claimDailyReward(userId);
      return {
        reward: res.reward,
        balance: res.balance,
        nextClaimAt: res.nextClaimAt,
        transaction: res.transaction,
        firstTaskBonus: res.firstTaskBonus
      };
    }

    const user = this.getUserById(userId);
    if (!user) throw new Error('User not found');
    if (user.status !== 'active') throw new Error(`Account is ${user.status}. Claims are disabled.`);

    const task = this.data.tasks.find(t => t.id === taskId);
    if (!task) throw new Error('Task not found');

    if (task.cooldownMinutes === 0) {
      const alreadyClaimed = this.data.claims.some(c => c.userId === user.id && c.taskId === taskId);
      if (alreadyClaimed) {
        throw new Error('You have already completed and claimed this one-time task.');
      }
    }

    if (task.cooldownMinutes > 0) {
      const recentClaim = this.data.claims
        .filter(c => c.userId === user.id && c.taskId === taskId)
        .sort((a, b) => new Date(b.claimedAt).getTime() - new Date(a.claimedAt).getTime())[0];

      if (recentClaim) {
        const lastTime = new Date(recentClaim.claimedAt).getTime();
        const diffMinutes = (Date.now() - lastTime) / (1000 * 60);
        if (diffMinutes < task.cooldownMinutes) {
          const remainingMinutes = Math.ceil(task.cooldownMinutes - diffMinutes);
          throw new Error(`Reward is on cooldown. Please wait ${remainingMinutes} more minute(s).`);
        }
      }
    }

    const reward = task.rewardAmount;
    user.balance = Number((user.balance + reward).toFixed(2));
    user.totalEarned = Number((user.totalEarned + reward).toFixed(2));

    const claimRecord: ClaimHistoryItem = {
      id: this.makeUniqueId('clm'),
      userId: user.id,
      taskId: task.id,
      taskTitle: task.title,
      rewardAmount: reward,
      claimedAt: new Date().toISOString()
    };
    this.data.claims.unshift(claimRecord);

    const taskTx: Transaction = {
      id: this.makeUniqueId('tx-clm'),
      userId: user.id,
      type: 'reward_claim',
      amount: reward,
      balanceAfter: user.balance,
      description: `Claim: ${task.title}`,
      status: 'completed',
      referenceId: task.id,
      createdAt: new Date().toISOString()
    };
    this.data.transactions.unshift(taskTx);

    const firstTaskBonus = this.awardFirstClaimReferralBonus(user, reward, task.title, claimRecord.id);
    const nextClaimAt = new Date(Date.now() + task.cooldownMinutes * 60 * 1000).toISOString();

    this.syncUserVolumeVBadge(user);
    this.touchUserState(user);
    if (firstTaskBonus) {
      const refUser = this.getUserById(firstTaskBonus.referrerId);
      if (refUser) this.syncUserVolumeVBadge(refUser);
    }

    this.save();
    this.logAudit('REWARD_CLAIMED', `User ${user.name} (${user.id}) claimed $${reward} for "${task.title}"`);
    this.broadcast('reward_claimed', { user, claimRecord, firstTaskBonus, transaction: taskTx });
    this.emitTransactionEvent('transaction_created', taskTx, user);
    return { reward, balance: user.balance, nextClaimAt, transaction: taskTx, firstTaskBonus };
  }

  public getUserClaims(userId: string): ClaimHistoryItem[] {
    return this.data.claims.filter(c => c.userId === userId);
  }

  // --- REFERRALS & ACCURATE 10,000+ CONVERSION TRACKING ---
  public getUserReferralsCount(userId: string): number {
    return this.referralsByReferrerMap.get(userId)?.size || 0;
  }

  public getUserReferrals(userId: string, limit = 0, offset = 0): ReferralRecord[] {
    const byReferred = this.referralsByReferrerMap.get(userId);
    if (!byReferred || byReferred.size === 0) return [];

    const sorted = Array.from(byReferred.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    if (limit > 0) {
      const safeOffset = Math.max(0, Math.floor(offset));
      const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit)));
      return sorted.slice(safeOffset, safeOffset + safeLimit);
    }
    return sorted;
  }

  public getReferralStats(userId: string): ReferralTrackingStats {
    const user = this.getUserById(userId);
    const byReferred = this.referralsByReferrerMap.get(userId);
    const totalSignups = byReferred ? byReferred.size : 0;
    let successfulReferrals = 0;
    if (byReferred) {
      for (const r of byReferred.values()) {
        if (r.isQualified || r.firstTaskCompleted || (r.commissionEarned || 0) > 0) {
          successfulReferrals += 1;
        }
      }
    }

    const bucket = this.data.referralTrackingTotals?.[userId];
    const linkClicks = bucket?.linkClicks || 0;
    const apkDownloads = bucket?.apkDownloads || 0;

    if (user && (user.referralCount || 0) !== totalSignups) {
      user.referralCount = totalSignups;
    }

    const conversionRate =
      totalSignups > 0
        ? Number(((successfulReferrals / totalSignups) * 100).toFixed(1))
        : 0;

    return {
      referralCode: user?.referralCode || '',
      linkClicks,
      apkDownloads,
      totalSignups,
      successfulReferrals,
      conversionRate
    };
  }

  public applyReferralCode(
    userId: string,
    rawCode: string
  ): {
    referrer: User;
    user: User;
    referralRecord: ReferralRecord;
    stats: ReferralTrackingStats;
  } {
    const user = this.getUserById(userId);
    if (!user) throw new Error('Account not found. Please sign in again.');
    if (user.status !== 'active') throw new Error(`Account is ${user.status}.`);

    const cleanCode = normalizeReferralCodeInput(rawCode);
    if (!cleanCode || cleanCode.length < 3) {
      throw new Error('Please enter a valid referral code or invitation link.');
    }

    const referrer = this.getUserByReferralCode(cleanCode);
    if (!referrer || referrer.status !== 'active') {
      throw new Error('Referral code not found. Please verify the code and try again.');
    }

    if (
      referrer.id === user.id ||
      referrer.email.toLowerCase() === user.email.toLowerCase()
    ) {
      throw new Error('You cannot apply your own referral code.');
    }

    if (referrer.referredBy === user.id) {
      throw new Error('Mutual/circular referral is not permitted.');
    }

    if (user.referredBy && user.referredBy !== referrer.id) {
      throw new Error('A referral partner is already linked to your account.');
    }

    user.referredBy = referrer.id;
    const referralRecord = this.upsertReferralRecord(referrer, user);
    const stats = this.getReferralStats(referrer.id);
    this.touchUserState(user);

    this.save();
    this.logAudit(
      'REFERRAL_BOUND',
      `User ${user.name} (${user.id}) linked referral code ${referrer.referralCode} (${referrer.id})`
    );
    this.broadcast('referral_bound', {
      referrerId: referrer.id,
      referredUserId: user.id,
      referralRecord,
      tracking: stats
    });

    return { referrer, user, referralRecord, stats };
  }

  public trackReferralEvent(
    rawCode: string,
    eventType: 'click' | 'apk_download',
    source = 'landing'
  ): { tracked: boolean; referrerId?: string; stats?: ReferralTrackingStats; tracking?: ReferralTrackingStats } {
    const code = normalizeReferralCodeInput(rawCode);
    if (!code) return { tracked: false };
    const referrer = this.getUserByReferralCode(code);
    if (!referrer || referrer.status !== 'active') {
      return { tracked: false };
    }

    if (!this.data.referralTrackingTotals || typeof this.data.referralTrackingTotals !== 'object') {
      this.data.referralTrackingTotals = {};
    }
    const bucket = this.data.referralTrackingTotals[referrer.id] || {
      linkClicks: 0,
      apkDownloads: 0
    };
    if (eventType === 'apk_download') {
      bucket.apkDownloads += 1;
    } else {
      bucket.linkClicks += 1;
    }
    this.data.referralTrackingTotals[referrer.id] = bucket;

    if (!Array.isArray(this.data.referralEvents)) {
      this.data.referralEvents = [];
    }

    const event: ReferralTrackingEvent = {
      id: this.makeUniqueId(`reft-${eventType}`),
      referralCode: referrer.referralCode,
      referrerId: referrer.id,
      eventType,
      source: String(source || 'landing').slice(0, 60),
      createdAt: new Date().toISOString()
    };

    this.data.referralEvents.unshift(event);
    if (this.data.referralEvents.length > 2000) {
      this.data.referralEvents.length = 2000;
    }

    const stats = this.getReferralStats(referrer.id);
    this.save();
    this.broadcast('referral_tracked', {
      referrerId: referrer.id,
      referralCode: referrer.referralCode,
      eventType,
      stats,
      tracking: stats
    });
    return { tracked: true, referrerId: referrer.id, stats, tracking: stats };
  }

  // --- TRANSACTIONS ---
  public getUserTransactions(userId: string): Transaction[] {
    return this.data.transactions.filter(t => t.userId === userId);
  }

  public getTransactionsByReferenceId(referenceId: string): Transaction[] {
    return this.data.transactions.filter(t => t.referenceId === referenceId);
  }

  public getAllTransactions(): Transaction[] {
    return this.data.transactions;
  }

  // --- CONTENT: BANNERS & VIDEOS ---
  public getBanners(): Banner[] {
    return this.data.banners;
  }

  public updateBanners(banners: Banner[]): Banner[] {
    if (!Array.isArray(banners)) {
      throw new Error('Banners payload must be an array.');
    }
    const cleanBanners: Banner[] = banners.slice(0, 30).map((b: any, idx: number) => {
      const title = String(b?.title || 'Special Promotion').trim().slice(0, 120);
      const imageUrlRaw = String(b?.imageUrl || '').trim();
      const imageUrl =
        imageUrlRaw.startsWith('data:image/')
          ? imageUrlRaw.slice(0, 3_000_000)
          : imageUrlRaw.slice(0, 1000) || '/assets/aistudio/1796299865391_c76d086f.jpg';
      return {
        id: String(b?.id || `ban-${Date.now()}-${idx}`).trim().slice(0, 64),
        title: title || 'Special Promotion',
        subtitle: String(b?.subtitle || '').trim().slice(0, 240),
        imageUrl,
        badge: b?.badge ? String(b.badge).trim().slice(0, 40) : undefined,
        linkUrl: b?.linkUrl ? String(b.linkUrl).trim().slice(0, 300) : '/earn'
      };
    });
    this.data.banners = cleanBanners;
    this.save();
    this.logAudit('BANNERS_UPDATED', `Updated ${cleanBanners.length} promotional banners`);
    this.broadcast('content_updated', { banners: cleanBanners });
    return this.data.banners;
  }

  public getVideoBanners(): VideoBanner[] {
    return this.data.videoBanners;
  }

  public updateVideoBanners(videos: VideoBanner[]): VideoBanner[] {
    if (!Array.isArray(videos)) {
      throw new Error('Video banners payload must be an array.');
    }
    const cleanVideos: VideoBanner[] = videos.slice(0, 30).map((v: any, idx: number) => {
      const videoUrl = String(v?.videoUrl || '').trim().slice(0, 1000);
      const thumbRaw = String(v?.thumbnail || '').trim();
      const thumbnail = thumbRaw.startsWith('data:image/')
        ? thumbRaw.slice(0, 3_000_000)
        : resolveVideoThumbnailUrl(videoUrl, thumbRaw.slice(0, 1000));
      return {
        id: String(v?.id || `vid-${Date.now()}-${idx}`).trim().slice(0, 64),
        title: String(v?.title || 'Video Guide').trim().slice(0, 120) || 'Video Guide',
        description: String(v?.description || '').trim().slice(0, 300),
        videoUrl,
        thumbnail,
        duration: String(v?.duration || '1:30').trim().slice(0, 20)
      };
    });
    this.data.videoBanners = cleanVideos;
    this.save();
    this.logAudit('VIDEOS_UPDATED', `Updated ${cleanVideos.length} video banners`);
    this.broadcast('content_updated', { videoBanners: cleanVideos });
    return this.data.videoBanners;
  }

  // --- STATS ---
  public getAdminStats(): AdminStats {
    const totalUsers = this.data.users.length;
    const activeUsers = this.data.users.filter(u => u.status === 'active').length;
    const bannedUsers = this.data.users.filter(u => u.status === 'banned').length;

    const totalVolume = this.data.deposits
      .filter(d => d.status === 'approved')
      .reduce((sum, d) => sum + d.amount, 0);

    const pendingDeposits = this.data.deposits.filter(d => d.status === 'pending');
    const pendingWithdrawals = this.data.withdrawals.filter(w => w.status === 'pending');

    const adminOrders = this.data.orders.filter((o) => !o.sellerId);
    const pendingOrders = adminOrders.filter((o) => o.status === 'processing');

    return {
      totalUsers,
      activeUsers,
      bannedUsers,
      totalVolume: Number(totalVolume.toFixed(2)),
      pendingDepositsCount: pendingDeposits.length,
      pendingDepositsAmount: Number(pendingDeposits.reduce((sum, d) => sum + d.amount, 0).toFixed(2)),
      pendingWithdrawalsCount: pendingWithdrawals.length,
      pendingWithdrawalsAmount: Number(pendingWithdrawals.reduce((sum, w) => sum + w.amount, 0).toFixed(2)),
      totalOrdersCount: adminOrders.length,
      pendingOrdersCount: pendingOrders.length,
      pendingOrdersAmount: Number(
        pendingOrders.reduce((sum, o) => sum + Number(o.paidAmount ?? o.productPrice ?? 0), 0).toFixed(2)
      ),
      totalProductsCount: this.data.products.filter((p) => !p.sellerId).length
    };
  }

  public getAuditLogs() {
    return this.data.auditLogs;
  }

  // --- ADMIN AUTH & PASSWORD MANAGEMENT ---
  private getAdminSigningSecret(): string {
    const baseSecret =
      (process.env.ADMIN_TOKEN_SECRET || process.env.SESSION_SECRET || '').trim() ||
      'ceg-hmac-key::gen-lang-client-0789647142';
    return crypto
      .createHash('sha256')
      .update(`${baseSecret}::${this.data.adminPassword}`)
      .digest('hex');
  }

  private getAdminPasswordVersion(): string {
    return crypto.createHash('sha256').update(this.data.adminPassword).digest('hex').slice(0, 12);
  }

  private signAdminToken(userId: string): string {
    const payload = {
      uid: userId,
      pv: this.getAdminPasswordVersion(),
      iat: Date.now(),
      exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
      jti: crypto.randomBytes(12).toString('hex')
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.getAdminSigningSecret())
      .update(encoded)
      .digest('base64url');
    return `ceg_adm_v1.${encoded}.${sig}`;
  }

  private parseSignedAdminToken(
    token: string,
    ignorePasswordVersionOrExpiry = false
  ): { uid: string; pv: string; iat: number; exp: number; jti: string } | null {
    if (!token || !token.startsWith('ceg_adm_v1.')) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [, encoded, sig] = parts;
    if (!encoded || !sig) return null;

    if (!ignorePasswordVersionOrExpiry) {
      const expectedSig = crypto
        .createHmac('sha256', this.getAdminSigningSecret())
        .update(encoded)
        .digest('base64url');
      const sigBuf = Buffer.from(sig, 'utf8');
      const expectedBuf = Buffer.from(expectedSig, 'utf8');
      if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
        return null;
      }
    }

    try {
      const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
      if (!decoded || typeof decoded.uid !== 'string' || typeof decoded.jti !== 'string') {
        return null;
      }
      if (!ignorePasswordVersionOrExpiry) {
        if (decoded.pv !== this.getAdminPasswordVersion()) return null;
        if (typeof decoded.exp !== 'number' || decoded.exp <= Date.now()) return null;
        if (Array.isArray(this.data.revokedAdminJtis) && this.data.revokedAdminJtis.includes(decoded.jti)) {
          return null;
        }
      }
      return decoded;
    } catch {
      return null;
    }
  }

  public issueAdminTokenForUser(userId: string): string {
    const appUser = this.getUserById(userId);
    if (!appUser || !appUser.isVerified || appUser.status !== 'active') {
      throw new Error('Only verified accounts can access the Admin Panel.');
    }
    const token = this.signAdminToken(appUser.id);
    if (!Array.isArray(this.data.adminTokens)) {
      this.data.adminTokens = [];
    }
    if (!this.data.adminTokenOwners || typeof this.data.adminTokenOwners !== 'object') {
      this.data.adminTokenOwners = {};
    }
    this.data.adminTokens.push(token);
    this.data.adminTokenOwners[token] = appUser.id;
    if (this.data.adminTokens.length > 20) {
      const removed = this.data.adminTokens.slice(0, this.data.adminTokens.length - 20);
      this.data.adminTokens = this.data.adminTokens.slice(-20);
      removed.forEach((tok) => {
        delete this.data.adminTokenOwners?.[tok];
      });
    }
    this.save();
    if (!IS_SERVERLESS_RUNTIME) this.flushSync();
    return token;
  }

  private verifyAdminPassword(password: string): boolean {
    const candidate = String(password || '');
    const stored = String(this.data.adminPassword || '');
    if (!candidate || !stored) return false;
    const candidateDigest = crypto.createHash('sha256').update(candidate).digest();
    const storedDigest = crypto.createHash('sha256').update(stored).digest();
    return crypto.timingSafeEqual(candidateDigest, storedDigest);
  }

  public verifyAdminLoginWithUser(
    identifier: string,
    password: string,
    userId?: string
  ): { token: string; user: User } | null {
    const cleanIdentifier = String(identifier || '').trim();
    const normalizedIdent = cleanIdentifier.toLowerCase();
    const cleanPass = String(password || '');
    if (!cleanPass) {
      return null;
    }

    const isLegacyAdminIdent =
      normalizedIdent === 'admin@cryptoearngo.com' || normalizedIdent === 'admin';

    const findVerifiedByIdentifier = (ident: string): User | undefined => {
      const clean = ident.trim();
      const lower = clean.toLowerCase();
      if (!clean) return undefined;
      const byId = this.getUserById(clean);
      if (byId && byId.isVerified && byId.status === 'active') return byId;
      const byEmail = this.getUserByEmail(lower);
      if (byEmail && byEmail.isVerified && byEmail.status === 'active') return byEmail;
      const byNameMatches = this.data.users.filter(
        (u) =>
          Boolean(u.isVerified) &&
          u.status === 'active' &&
          u.name.trim().toLowerCase() === lower
      );
      if (byNameMatches.length === 1) return byNameMatches[0];
      if (byNameMatches.length > 1) {
        return (
          byNameMatches.find(
            (u) =>
              this.verifyAdminPassword(cleanPass) ||
              (this.hasUserPassword(u.id) && this.verifyUserPassword(u.id, cleanPass))
          ) || byNameMatches[0]
        );
      }
      return undefined;
    };

    const findAnyByIdentifier = (ident: string): User | undefined => {
      const clean = ident.trim();
      const lower = clean.toLowerCase();
      if (!clean) return undefined;
      const byId = this.getUserById(clean);
      if (byId) return byId;
      const byEmail = this.getUserByEmail(lower);
      if (byEmail) return byEmail;
      return this.data.users.find((u) => u.name.trim().toLowerCase() === lower);
    };

    let appUser: User | undefined;

    if (isLegacyAdminIdent) {
      if (!this.verifyAdminPassword(cleanPass)) {
        return null;
      }
      const requestedUser = userId ? this.getUserById(userId) : undefined;
      appUser =
        (requestedUser && requestedUser.isVerified && requestedUser.status === 'active'
          ? requestedUser
          : undefined) ||
        this.data.users.find((u) => Boolean(u.isVerified) && u.status === 'active' && u.role === 'admin') ||
        this.data.users.find((u) => Boolean(u.isVerified) && u.status === 'active');
    } else if (cleanIdentifier) {
      appUser = findVerifiedByIdentifier(cleanIdentifier);
      if (!appUser) {
        const matchedAccount = findAnyByIdentifier(cleanIdentifier);
        if (matchedAccount && (!matchedAccount.isVerified || matchedAccount.status !== 'active')) {
          throw new Error('Only verified accounts can access the Admin Panel.');
        }
        return null;
      }
    } else if (userId) {
      appUser = this.getUserById(userId);
    }

    if (!appUser || !appUser.isVerified || appUser.status !== 'active') {
      throw new Error('Only verified accounts can access the Admin Panel.');
    }

    const matchesAdminPass = this.verifyAdminPassword(cleanPass);
    const matchesUserPass =
      !isLegacyAdminIdent &&
      this.hasUserPassword(appUser.id) &&
      this.verifyUserPassword(appUser.id, cleanPass);

    if (!matchesAdminPass && !matchesUserPass) {
      return null;
    }

    const token = this.issueAdminTokenForUser(appUser.id);
    this.logAudit(
      'ADMIN_LOGIN',
      `Administrator ${appUser.name} (${appUser.id}) authenticated and started a secure session`
    );
    return { token, user: appUser };
  }

  public verifyAdminLogin(email: string, password: string, userId?: string): string | null {
    const result = this.verifyAdminLoginWithUser(email, password, userId);
    return result ? result.token : null;
  }

  public verifyAdminToken(token: string): boolean {
    if (!token) return false;
    if (token.startsWith('ceg_adm_v1.')) {
      return this.parseSignedAdminToken(token) !== null;
    }
    return Array.isArray(this.data.adminTokens) && this.data.adminTokens.includes(token);
  }

  public getAdminTokenOwner(token: string): string | undefined {
    if (!token) return undefined;
    if (token.startsWith('ceg_adm_v1.')) {
      const parsed = this.parseSignedAdminToken(token);
      if (parsed?.uid) return parsed.uid;
    }
    if (!this.data.adminTokenOwners) return undefined;
    return this.data.adminTokenOwners[token] || undefined;
  }

  public revokeAdminToken(token: string): void {
    if (!token) return;
    if (token.startsWith('ceg_adm_v1.')) {
      const parsed = this.parseSignedAdminToken(token, true);
      if (parsed?.jti) {
        if (!Array.isArray(this.data.revokedAdminJtis)) {
          this.data.revokedAdminJtis = [];
        }
        if (!this.data.revokedAdminJtis.includes(parsed.jti)) {
          this.data.revokedAdminJtis.push(parsed.jti);
          if (this.data.revokedAdminJtis.length > 100) {
            this.data.revokedAdminJtis = this.data.revokedAdminJtis.slice(-100);
          }
        }
      }
    }
    if (Array.isArray(this.data.adminTokens)) {
      this.data.adminTokens = this.data.adminTokens.filter(t => t !== token);
    }
    if (this.data.adminTokenOwners) {
      delete this.data.adminTokenOwners[token];
    }
    this.save();
  }

  public changeAdminPassword(currentPassword: string, newPassword: string, ownerUserId?: string): string {
    if (!currentPassword || currentPassword !== this.data.adminPassword) {
      throw new Error('Current password is incorrect');
    }
    const trimmed = (newPassword || '').trim();
    if (trimmed.length < 6) {
      throw new Error('New password must be at least 6 characters');
    }
    this.data.adminPassword = trimmed;
    this.data.revokedAdminJtis = [];
    const newToken = ownerUserId
      ? this.signAdminToken(ownerUserId)
      : crypto.randomBytes(24).toString('hex');
    this.data.adminTokens = [newToken];
    this.data.adminTokenOwners = ownerUserId ? { [newToken]: ownerUserId } : {};
    this.save();
    this.logAudit('ADMIN_PASSWORD_CHANGED', 'Administrator updated the Admin Panel access password');
    return newToken;
  }

  public signEntityProof(kind: 'dep' | 'wth' | 'ord', entity: any): string {
    const payload = {
      k: kind,
      id: String(entity?.id || '').trim(),
      uid: String(entity?.userId || '').trim().toUpperCase(),
      amt: Number(Number(entity?.amount ?? entity?.paidAmount ?? entity?.productPrice ?? 0).toFixed(2)),
      iat: Date.now()
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.getUserSessionSecret())
      .update(encoded)
      .digest('base64url');
    return `ceg_ent_v1.${encoded}.${sig}`;
  }

  public verifyEntityProof(kind: 'dep' | 'wth' | 'ord', token?: string): Record<string, any> | null {
    if (!token || typeof token !== 'string' || !token.startsWith('ceg_ent_v1.')) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [, encoded, sig] = parts;
    if (!encoded || !sig) return null;
    const expectedSig = crypto
      .createHmac('sha256', this.getUserSessionSecret())
      .update(encoded)
      .digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    try {
      const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
      if (!decoded || decoded.k !== kind || typeof decoded.id !== 'string') return null;
      return decoded;
    } catch {
      return null;
    }
  }

  private ensureOrFastForwardUserFromSnapshot(
    userSnapshot?: any,
    fallback?: { userId?: string; userName?: string; userEmail?: string }
  ): User | undefined {
    const rawId = String(userSnapshot?.id || fallback?.userId || '').trim().toUpperCase();
    if (!rawId) return undefined;

    let user = this.getUserById(rawId);
    const rawEmail = String(userSnapshot?.email || fallback?.userEmail || '').trim().toLowerCase();
    if (!user && rawEmail) {
      user = this.getUserByEmail(rawEmail);
    }

    if (!user) {
      const nowIso = new Date().toISOString();
      let referralCode = normalizeReferralCodeInput(userSnapshot?.referralCode);
      if (!referralCode || this.userByRefCodeMap.has(referralCode.toUpperCase())) {
        referralCode = this.generateUniqueReferralCode();
      }
      user = {
        id: rawId,
        name: String(userSnapshot?.name || fallback?.userName || rawEmail.split('@')[0] || 'User').trim().slice(0, 60),
        email: rawEmail || `${rawId.toLowerCase()}@user.cryptoearngo.local`,
        ...(userSnapshot?.googleId ? { googleId: String(userSnapshot.googleId) } : {}),
        avatar:
          typeof userSnapshot?.avatar === 'string' && userSnapshot.avatar
            ? userSnapshot.avatar
            : 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80',
        ...(userSnapshot?.country ? { country: String(userSnapshot.country) } : {}),
        balance: Math.max(0, Number(Number(userSnapshot?.balance || 0).toFixed(2))),
        totalEarned: Math.max(0, Number(Number(userSnapshot?.totalEarned || 0).toFixed(2))),
        totalDeposited: Math.max(0, Number(Number(userSnapshot?.totalDeposited || 0).toFixed(2))),
        totalWithdrawn: Math.max(0, Number(Number(userSnapshot?.totalWithdrawn || 0).toFixed(2))),
        referralCode,
        ...(userSnapshot?.referredBy ? { referredBy: String(userSnapshot.referredBy) } : {}),
        referralEarnings: Math.max(0, Number(Number(userSnapshot?.referralEarnings || 0).toFixed(2))),
        referralCount: Math.max(0, Math.floor(Number(userSnapshot?.referralCount || 0))),
        status:
          userSnapshot?.status === 'banned' || userSnapshot?.status === 'suspended'
            ? userSnapshot.status
            : 'active',
        ...(userSnapshot?.banReason ? { banReason: String(userSnapshot.banReason) } : {}),
        isVerified: Boolean(userSnapshot?.isVerified),
        paymentBadges: Array.isArray(userSnapshot?.paymentBadges) ? userSnapshot.paymentBadges : [],
        firstTaskCompleted: Boolean(userSnapshot?.firstTaskCompleted),
        firstTaskBonusPaid: Boolean(userSnapshot?.firstTaskBonusPaid),
        notificationPrefs: { pushEnabled: true },
        role: userSnapshot?.role === 'admin' ? 'admin' : 'user',
        stateSeq: Math.max(1, Math.floor(Number(userSnapshot?.stateSeq || 1))),
        stateAt: Math.max(0, Number(userSnapshot?.stateAt || Date.now())),
        createdAt: typeof userSnapshot?.createdAt === 'string' ? userSnapshot.createdAt : nowIso,
        lastLoginAt: nowIso
      };
      this.data.users.unshift(user);
      this.userByIdMap.set(user.id.toUpperCase(), user);
      if (user.email) {
        this.userByEmailMap.set(user.email.toLowerCase(), user);
      }
      this.userByRefCodeMap.set(user.referralCode.toUpperCase(), user);
      this.save();
      return user;
    }

    if (userSnapshot && !this.isCloudConfigured()) {
      const inSeq = Number.isFinite(Number(userSnapshot.stateSeq)) ? Math.floor(Number(userSnapshot.stateSeq)) : 0;
      const inAt = Number.isFinite(Number(userSnapshot.stateAt)) ? Number(userSnapshot.stateAt) : 0;
      const curSeq = Number.isFinite(Number(user.stateSeq)) ? Math.floor(Number(user.stateSeq)) : 1;
      const curAt = Number.isFinite(Number(user.stateAt)) ? Number(user.stateAt) : 0;
      if (inSeq > curSeq || (inSeq === curSeq && inAt > curAt)) {
        if (Number.isFinite(Number(userSnapshot.balance))) {
          user.balance = Math.max(0, Number(Number(userSnapshot.balance).toFixed(2)));
        }
        if (Number.isFinite(Number(userSnapshot.totalEarned))) {
          user.totalEarned = Math.max(0, Number(Number(userSnapshot.totalEarned).toFixed(2)));
        }
        if (Number.isFinite(Number(userSnapshot.totalDeposited))) {
          user.totalDeposited = Math.max(0, Number(Number(userSnapshot.totalDeposited).toFixed(2)));
        }
        if (Number.isFinite(Number(userSnapshot.totalWithdrawn))) {
          user.totalWithdrawn = Math.max(0, Number(Number(userSnapshot.totalWithdrawn).toFixed(2)));
        }
        if (Number.isFinite(Number(userSnapshot.referralEarnings))) {
          user.referralEarnings = Math.max(0, Number(Number(userSnapshot.referralEarnings).toFixed(2)));
        }
        user.stateSeq = inSeq;
        user.stateAt = inAt;
        this.syncUserVolumeVBadge(user, false);
        this.save();
      }
    }
    return user;
  }

  public importPendingDepositFromSnapshot(snapshot: any, userSnapshot?: any): DepositRequest | undefined {
    if (!snapshot || typeof snapshot.id !== 'string' || !snapshot.id.trim()) return undefined;
    const cleanId = snapshot.id.trim();
    const existing = this.getDepositById(cleanId);
    if (existing) {
      this.ensureOrFastForwardUserFromSnapshot(userSnapshot, {
        userId: existing.userId,
        userName: existing.userName,
        userEmail: existing.userEmail
      });
      return existing;
    }

    const amount = Number(snapshot.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) return undefined;

    if (snapshot.proofToken !== undefined) {
      const proof = this.verifyEntityProof('dep', String(snapshot.proofToken));
      const snapUid = String(snapshot.userId || '').trim().toUpperCase();
      if (
        !proof ||
        proof.id !== cleanId ||
        (snapUid && proof.uid !== snapUid) ||
        Math.abs(Number(proof.amt) - Number(amount.toFixed(2))) > 0.01
      ) {
        return undefined;
      }
    }

    const user = this.ensureOrFastForwardUserFromSnapshot(userSnapshot, {
      userId: snapshot.userId,
      userName: snapshot.userName,
      userEmail: snapshot.userEmail
    });
    if (!user) return undefined;

    const bdtRate = Math.max(1, Number(snapshot.bdtRate || this.data.settings.bdtExchangeRate || 120));
    const imported: DepositRequest = {
      id: cleanId,
      userId: user.id,
      userName: String(snapshot.userName || user.name || 'User').trim(),
      userEmail: String(snapshot.userEmail || user.email || '').trim(),
      amount: Number(amount.toFixed(2)),
      amountBdt: Number((snapshot.amountBdt ?? amount * bdtRate).toFixed(2)),
      bdtRate,
      txHash: String(snapshot.txHash || `IMPORT-${cleanId}`).trim(),
      network: String(snapshot.network || 'USDT BEP-20').trim(),
      walletAddress: String(snapshot.walletAddress || this.data.settings.usdtBep20Address || '').trim(),
      status: snapshot.status === 'approved' || snapshot.status === 'rejected' ? snapshot.status : 'pending',
      notes: snapshot.notes ? String(snapshot.notes) : undefined,
      createdAt: typeof snapshot.createdAt === 'string' ? snapshot.createdAt : new Date().toISOString(),
      ...(snapshot.processedAt ? { processedAt: String(snapshot.processedAt) } : {}),
      ...(snapshot.firebaseUid ? { firebaseUid: String(snapshot.firebaseUid) } : {}),
      ...(snapshot.proofToken ? { proofToken: String(snapshot.proofToken) } : {})
    };
    this.data.deposits.unshift(imported);
    this.save();
    return imported;
  }

  public importPendingWithdrawalFromSnapshot(snapshot: any, userSnapshot?: any): WithdrawalRequest | undefined {
    if (!snapshot || typeof snapshot.id !== 'string' || !snapshot.id.trim()) return undefined;
    const cleanId = snapshot.id.trim();
    const existing = this.getWithdrawalById(cleanId);
    if (existing) {
      this.ensureOrFastForwardUserFromSnapshot(userSnapshot, {
        userId: existing.userId,
        userName: existing.userName,
        userEmail: existing.userEmail
      });
      return existing;
    }

    const amount = Number(snapshot.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) return undefined;

    if (snapshot.proofToken !== undefined) {
      const proof = this.verifyEntityProof('wth', String(snapshot.proofToken));
      const snapUid = String(snapshot.userId || '').trim().toUpperCase();
      if (
        !proof ||
        proof.id !== cleanId ||
        (snapUid && proof.uid !== snapUid) ||
        Math.abs(Number(proof.amt) - Number(amount.toFixed(2))) > 0.01
      ) {
        return undefined;
      }
    }

    const user = this.ensureOrFastForwardUserFromSnapshot(userSnapshot, {
      userId: snapshot.userId,
      userName: snapshot.userName,
      userEmail: snapshot.userEmail
    });
    if (!user) return undefined;

    const bdtRate = Math.max(1, Number(snapshot.bdtRate || this.data.settings.bdtExchangeRate || 120));
    const imported: WithdrawalRequest = {
      id: cleanId,
      userId: user.id,
      userName: String(snapshot.userName || user.name || 'User').trim(),
      userEmail: String(snapshot.userEmail || user.email || '').trim(),
      amount: Number(amount.toFixed(2)),
      network: String(snapshot.network || 'bKash').trim(),
      methodId: snapshot.methodId ? String(snapshot.methodId).trim() : undefined,
      toAddress: String(snapshot.toAddress || '').trim(),
      fee: Number(snapshot.fee || 0),
      finalAmount: Number(snapshot.finalAmount ?? amount),
      currency: snapshot.currency === 'USDT' ? 'USDT' : 'BDT',
      amountBdt: snapshot.amountBdt !== undefined ? Number(snapshot.amountBdt) : Number((amount * bdtRate).toFixed(2)),
      feeBdt: snapshot.feeBdt !== undefined ? Number(snapshot.feeBdt) : 0,
      finalAmountBdt: snapshot.finalAmountBdt !== undefined ? Number(snapshot.finalAmountBdt) : Number((amount * bdtRate).toFixed(2)),
      feePercent: snapshot.feePercent !== undefined ? Number(snapshot.feePercent) : 2.0,
      bdtRate,
      status: snapshot.status === 'approved' || snapshot.status === 'rejected' ? snapshot.status : 'pending',
      notes: snapshot.notes ? String(snapshot.notes) : undefined,
      txHash: snapshot.txHash ? String(snapshot.txHash) : undefined,
      createdAt: typeof snapshot.createdAt === 'string' ? snapshot.createdAt : new Date().toISOString(),
      ...(snapshot.processedAt ? { processedAt: String(snapshot.processedAt) } : {}),
      ...(snapshot.firebaseUid ? { firebaseUid: String(snapshot.firebaseUid) } : {}),
      ...(snapshot.proofToken ? { proofToken: String(snapshot.proofToken) } : {})
    };
    this.data.withdrawals.unshift(imported);
    this.save();
    return imported;
  }

  public importPendingOrderFromSnapshot(snapshot: any, userSnapshot?: any): Order | undefined {
    if (!snapshot || typeof snapshot.id !== 'string' || !snapshot.id.trim()) return undefined;
    const cleanId = snapshot.id.trim();
    const existing = this.data.orders.find((o) => o.id === cleanId);
    if (existing) {
      this.ensureOrFastForwardUserFromSnapshot(userSnapshot, {
        userId: existing.userId,
        userEmail: existing.userEmail
      });
      return existing;
    }

    const paidAmt = Number(snapshot.paidAmount ?? snapshot.productPrice ?? 0);
    if (snapshot.proofToken !== undefined) {
      const proof = this.verifyEntityProof('ord', String(snapshot.proofToken));
      const snapUid = String(snapshot.userId || '').trim().toUpperCase();
      if (
        !proof ||
        proof.id !== cleanId ||
        (snapUid && proof.uid !== snapUid) ||
        Math.abs(Number(proof.amt) - Number(paidAmt.toFixed(2))) > 0.01
      ) {
        return undefined;
      }
    }

    const user = this.ensureOrFastForwardUserFromSnapshot(userSnapshot, {
      userId: snapshot.userId,
      userEmail: snapshot.userEmail
    });
    if (!user) return undefined;

    const imported: Order = {
      id: cleanId,
      userId: user.id,
      userEmail: String(snapshot.userEmail || user.email || '').trim(),
      productId: String(snapshot.productId || 'prod-1').trim(),
      productTitle: String(snapshot.productTitle || 'Order Item').trim(),
      productImage: snapshot.productImage ? String(snapshot.productImage) : undefined,
      productPrice: Number(snapshot.productPrice || 0),
      unitPrice: snapshot.unitPrice !== undefined ? Number(snapshot.unitPrice) : undefined,
      quantity: typeof snapshot.quantity === 'number' && snapshot.quantity >= 1 ? Math.floor(snapshot.quantity) : 1,
      selectedOptions: snapshot.selectedOptions && typeof snapshot.selectedOptions === 'object' ? snapshot.selectedOptions : undefined,
      status:
        snapshot.status === 'completed' || snapshot.status === 'cancelled'
          ? snapshot.status
          : 'processing',
      paymentMode: snapshot.paymentMode === 'delivery_only' ? 'delivery_only' : 'full',
      deliveryCharge: snapshot.deliveryCharge !== undefined ? Number(snapshot.deliveryCharge) : 0,
      paidAmount: snapshot.paidAmount !== undefined ? Number(snapshot.paidAmount) : Number(snapshot.productPrice || 0),
      dueOnDelivery: snapshot.dueOnDelivery !== undefined ? Number(snapshot.dueOnDelivery) : 0,
      shippingInfo: snapshot.shippingInfo,
      createdAt: typeof snapshot.createdAt === 'string' ? snapshot.createdAt : new Date().toISOString(),
      ...(snapshot.firebaseUid ? { firebaseUid: String(snapshot.firebaseUid) } : {}),
      ...(snapshot.proofToken ? { proofToken: String(snapshot.proofToken) } : {})
    };
    this.data.orders.unshift(imported);
    this.save();
    return imported;
  }

  // --- LIFETIME STATELESS USER SESSION TOKENS (Anti-Logout & Cross-Container Sync) ---
  private getUserSessionSecret(): string {
    const baseSecret =
      (process.env.SESSION_SECRET || process.env.ADMIN_TOKEN_SECRET || '').trim() ||
      'ceg-user-session-hmac::gen-lang-client-0789647142';
    return crypto.createHash('sha256').update(baseSecret).digest('hex');
  }

  public issueUserSessionToken(user: User): string {
    const payload = {
      v: 2,
      id: user.id,
      email: (user.email || '').trim().toLowerCase(),
      name: user.name || 'User',
      avatar: user.avatar || '',
      googleId: user.googleId,
      country: user.country,
      referralCode: user.referralCode,
      referredBy: user.referredBy,
      isVerified: Boolean(user.isVerified),
      role: user.role || 'user',
      status: user.status || 'active',
      banReason: user.banReason,
      balance: Number(Number(user.balance || 0).toFixed(2)),
      totalEarned: Number(Number(user.totalEarned || 0).toFixed(2)),
      totalDeposited: Number(Number(user.totalDeposited || 0).toFixed(2)),
      totalWithdrawn: Number(Number(user.totalWithdrawn || 0).toFixed(2)),
      referralEarnings: Number(Number(user.referralEarnings || 0).toFixed(2)),
      totalTransactionVolume: Number(Number(user.totalTransactionVolume || 0).toFixed(2)),
      hasVolumeVBadge: Boolean(user.hasVolumeVBadge),
      volumeBadgeUnlockedAt: user.volumeBadgeUnlockedAt,
      firstTaskCompleted: Boolean(user.firstTaskCompleted),
      stateSeq: Math.max(1, Math.floor(Number(user.stateSeq || 1))),
      stateAt: Math.max(0, Number(user.stateAt || 0)),
      createdAt: user.createdAt,
      iat: Date.now()
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.getUserSessionSecret())
      .update(encoded)
      .digest('base64url');
    return `ceg_usr_v2.${encoded}.${sig}`;
  }

  public verifyUserSessionToken(token: string): Record<string, any> | null {
    if (
      !token ||
      typeof token !== 'string' ||
      (!token.startsWith('ceg_usr_v1.') && !token.startsWith('ceg_usr_v2.'))
    ) {
      return null;
    }
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [, encoded, sig] = parts;
    if (!encoded || !sig) return null;
    const expectedSig = crypto
      .createHmac('sha256', this.getUserSessionSecret())
      .update(encoded)
      .digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    try {
      const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
      if (!decoded || typeof decoded.id !== 'string' || typeof decoded.email !== 'string') {
        return null;
      }
      return decoded;
    } catch {
      return null;
    }
  }

  public ensureUserFromSessionToken(token: string): User | null {
    const payload = this.verifyUserSessionToken(token);
    if (!payload) return null;

    const cleanEmail = String(payload.email || '').trim().toLowerCase();
    const existing =
      this.getUserById(payload.id) || (cleanEmail ? this.getUserByEmail(cleanEmail) : undefined);

    if (existing) {
      if (payload.v === 2 && !this.isCloudConfigured()) {
        const inSeq = Number.isFinite(Number(payload.stateSeq)) ? Math.floor(Number(payload.stateSeq)) : 0;
        const inAt = Number.isFinite(Number(payload.stateAt)) ? Number(payload.stateAt) : 0;
        const curSeq = Number.isFinite(Number(existing.stateSeq)) ? Math.floor(Number(existing.stateSeq)) : 1;
        const curAt = Number.isFinite(Number(existing.stateAt)) ? Number(existing.stateAt) : 0;
        if (inSeq > curSeq || (inSeq === curSeq && inAt > curAt)) {
          existing.balance = Math.max(0, Number(Number(payload.balance || 0).toFixed(2)));
          existing.totalEarned = Math.max(0, Number(Number(payload.totalEarned || 0).toFixed(2)));
          existing.totalDeposited = Math.max(0, Number(Number(payload.totalDeposited || 0).toFixed(2)));
          existing.totalWithdrawn = Math.max(0, Number(Number(payload.totalWithdrawn || 0).toFixed(2)));
          existing.referralEarnings = Math.max(0, Number(Number(payload.referralEarnings || 0).toFixed(2)));
          existing.totalTransactionVolume = Math.max(
            0,
            Number(Number(payload.totalTransactionVolume || 0).toFixed(2))
          );
          existing.hasVolumeVBadge = Boolean(payload.hasVolumeVBadge);
          if (payload.volumeBadgeUnlockedAt) {
            existing.volumeBadgeUnlockedAt = String(payload.volumeBadgeUnlockedAt);
          }
          existing.firstTaskCompleted = Boolean(existing.firstTaskCompleted || payload.firstTaskCompleted);
          existing.isVerified = Boolean(payload.isVerified);
          if (payload.status === 'active' || payload.status === 'suspended' || payload.status === 'banned') {
            existing.status = payload.status;
          }
          if (payload.banReason !== undefined) {
            existing.banReason = payload.banReason ? String(payload.banReason) : undefined;
          }
          if (typeof payload.name === 'string' && payload.name.trim()) {
            existing.name = payload.name.trim();
          }
          if (typeof payload.avatar === 'string' && payload.avatar) {
            existing.avatar = payload.avatar;
          }
          if (payload.country !== undefined) {
            existing.country = payload.country ? String(payload.country) : undefined;
          }
          existing.stateSeq = inSeq;
          existing.stateAt = inAt;
          this.save();
        }
      }
      return existing;
    }

    const nowIso = new Date().toISOString();
    let referralCode = normalizeReferralCodeInput(payload.referralCode);
    if (!referralCode || this.userByRefCodeMap.has(referralCode.toUpperCase())) {
      referralCode = this.generateUniqueReferralCode();
    }

    const restoredUser: User = {
      id: String(payload.id).trim().toUpperCase(),
      name: String(payload.name || cleanEmail.split('@')[0] || 'User').trim(),
      email: cleanEmail,
      ...(payload.googleId ? { googleId: String(payload.googleId) } : {}),
      avatar:
        typeof payload.avatar === 'string' && payload.avatar
          ? payload.avatar
          : 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80',
      ...(payload.country ? { country: String(payload.country) } : {}),
      balance: payload.v === 2 ? Math.max(0, Number(Number(payload.balance || 0).toFixed(2))) : 0,
      totalEarned: payload.v === 2 ? Math.max(0, Number(Number(payload.totalEarned || 0).toFixed(2))) : 0,
      totalDeposited: payload.v === 2 ? Math.max(0, Number(Number(payload.totalDeposited || 0).toFixed(2))) : 0,
      totalWithdrawn: payload.v === 2 ? Math.max(0, Number(Number(payload.totalWithdrawn || 0).toFixed(2))) : 0,
      referralCode,
      ...(payload.referredBy ? { referredBy: String(payload.referredBy) } : {}),
      referralEarnings: payload.v === 2 ? Math.max(0, Number(Number(payload.referralEarnings || 0).toFixed(2))) : 0,
      referralCount: 0,
      ...(payload.v === 2 && Number.isFinite(Number(payload.totalTransactionVolume))
        ? { totalTransactionVolume: Math.max(0, Number(Number(payload.totalTransactionVolume).toFixed(2))) }
        : {}),
      ...(payload.v === 2 && payload.hasVolumeVBadge ? { hasVolumeVBadge: true } : {}),
      ...(payload.v === 2 && payload.volumeBadgeUnlockedAt
        ? { volumeBadgeUnlockedAt: String(payload.volumeBadgeUnlockedAt) }
        : {}),
      status:
        payload.v === 2 && (payload.status === 'suspended' || payload.status === 'banned')
          ? payload.status
          : 'active',
      ...(payload.v === 2 && payload.banReason ? { banReason: String(payload.banReason) } : {}),
      isVerified: Boolean(payload.isVerified),
      paymentBadges: [],
      firstTaskCompleted: Boolean(payload.firstTaskCompleted),
      firstTaskBonusPaid: false,
      notificationPrefs: { pushEnabled: true },
      role: payload.role === 'admin' ? 'admin' : 'user',
      stateSeq: payload.v === 2 ? Math.max(1, Math.floor(Number(payload.stateSeq || 1))) : 1,
      stateAt: payload.v === 2 ? Math.max(0, Number(payload.stateAt || 0)) : Date.now(),
      createdAt: typeof payload.createdAt === 'string' ? payload.createdAt : nowIso,
      lastLoginAt: nowIso
    };

    this.data.users.unshift(restoredUser);
    this.userByIdMap.set(restoredUser.id.toUpperCase(), restoredUser);
    if (restoredUser.email) {
      this.userByEmailMap.set(restoredUser.email.toLowerCase(), restoredUser);
    }
    this.userByRefCodeMap.set(restoredUser.referralCode.toUpperCase(), restoredUser);
    this.save();
    return restoredUser;
  }
}

export const db = new DatabaseManager();
