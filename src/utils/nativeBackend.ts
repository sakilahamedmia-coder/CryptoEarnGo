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
} from '../types';
import { resolveAbsoluteApkUrl, normalizeReferralCodeInput } from './publicUrl';

const STORAGE_KEY = 'ceg_native_db_v1';
const DEFAULT_ADMIN_PASSWORD = '55664411Aa';
const VOLUME_VBADGE_THRESHOLD = 200;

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

const DEFAULT_PRODUCT_IMAGE = '/src/assets/images/ecommerce_smartwatch_pro_1796305014620.jpg';

function sanitizeProductImageUrl(raw: unknown): string {
  const input = String(raw ?? '').trim();
  if (!input) return DEFAULT_PRODUCT_IMAGE;
  if (input.startsWith('/src/assets/') || input.startsWith('/assets/')) {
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

function sanitizeWhatsappNumber(raw: unknown): string {
  const input = String(raw ?? '').trim();
  if (!input) return '';
  const strippedUrl = input
    .replace(/^https?:\/\/(api\.whatsapp\.com\/send\?phone=|wa\.me\/)/i, '')
    .replace(/^wa\.me\//i, '');
  const compact = strippedUrl.replace(/[\s()-]/g, '');
  const digits = compact.replace(/[^0-9]/g, '');
  if (digits.length < 6 || digits.length > 16 || !/^\+?[0-9]+$/.test(compact)) {
    throw new Error('Please enter a valid WhatsApp number (e.g. +88017XXXXXXXX).');
  }
  return `+${digits}`;
}

function sanitizeTelegramLink(raw: unknown): string {
  const input = String(raw ?? '').trim();
  if (!input) return '';
  const cleaned = input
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

function randomHexToken(byteLen = 24): string {
  const bytes = new Uint8Array(byteLen);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

interface NativeDatabaseSchema {
  users: User[];
  userPasswords: Record<string, string>;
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
  adminTokenOwners: Record<string, string>;
  revokedAdminJtis?: string[];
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

function createSeedData(): NativeDatabaseSchema {
  const now = Date.now();
  return {
    users: [
      {
        id: 'CEG-882941',
        name: 'Alex Morgan',
        email: 'demo@cryptoearngo.com',
        avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80',
        balance: 48.5,
        totalEarned: 63.5,
        totalDeposited: 50.0,
        totalWithdrawn: 15.0,
        referralCode: 'CEG882',
        referralEarnings: 8.5,
        referralCount: 3,
        status: 'active',
        isVerified: true,
        paymentBadges: ['bkash', 'nagad', 'crypto', 'binance'],
        whatsappNumber: '+8801711000882',
        telegramLink: 'https://t.me/alexmorgan_ceg',
        notificationPrefs: { pushEnabled: true },
        role: 'user',
        createdAt: new Date(now - 86400000 * 10).toISOString(),
        lastLoginAt: new Date(now).toISOString()
      },
      {
        id: 'CEG-109432',
        name: 'Sarah Connor',
        email: 'sarah.k@cryptoearngo.com',
        avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=200&q=80',
        balance: 14.2,
        totalEarned: 14.2,
        totalDeposited: 20.0,
        totalWithdrawn: 5.8,
        referralCode: 'CEG109',
        referredBy: 'CEG-882941',
        referralEarnings: 2.0,
        referralCount: 1,
        status: 'active',
        isVerified: false,
        notificationPrefs: { pushEnabled: true },
        role: 'user',
        createdAt: new Date(now - 86400000 * 6).toISOString(),
        lastLoginAt: new Date(now - 86400000).toISOString()
      },
      {
        id: 'CEG-994102',
        name: 'Suspicious Trader',
        email: 'badactor@cryptoearngo.com',
        avatar: 'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?auto=format&fit=crop&w=200&q=80',
        balance: 0,
        totalEarned: 0,
        totalDeposited: 0,
        totalWithdrawn: 0,
        referralCode: 'CEG994',
        referralEarnings: 0,
        referralCount: 0,
        status: 'banned',
        banReason: 'Submitting forged transaction hashes and duplicate accounts.',
        notificationPrefs: { pushEnabled: true },
        role: 'user',
        createdAt: new Date(now - 86400000 * 8).toISOString(),
        lastLoginAt: new Date(now - 86400000 * 2).toISOString()
      },
      {
        id: 'CEG-587823',
        name: 'Robiul Islam',
        email: 'robm15394@gmail.com',
        avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80',
        country: 'BD',
        balance: 1.0,
        totalEarned: 1.0,
        totalDeposited: 0,
        totalWithdrawn: 0,
        referralCode: 'CEGKSHCY',
        referralEarnings: 0,
        referralCount: 0,
        status: 'active',
        isVerified: true,
        paymentBadges: [],
        firstTaskCompleted: false,
        firstTaskBonusPaid: false,
        notificationPrefs: { pushEnabled: true },
        role: 'user',
        createdAt: new Date(now).toISOString(),
        lastLoginAt: new Date(now).toISOString()
      }
    ],
    userPasswords: {
      'demo@cryptoearngo.com': 'password123',
      'sarah.k@cryptoearngo.com': 'password123',
      'robm15394@gmail.com': 'Skakash1521'
    },
    products: [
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
        createdAt: new Date(now - 86400000 * 5).toISOString()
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
        createdAt: new Date(now - 86400000 * 4).toISOString()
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
        createdAt: new Date(now - 86400000 * 3).toISOString()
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
        createdAt: new Date(now - 86400000 * 2).toISOString()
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
        createdAt: new Date(now - 86400000).toISOString()
      }
    ],
    orders: [
      {
        id: 'ord-101',
        userId: 'CEG-882941',
        userEmail: 'demo@cryptoearngo.com',
        productId: 'prod-2',
        productTitle: 'Crypto Trading Mastercourse & VIP Signals',
        productPrice: 15,
        dailyRewardAmount: 0.75,
        durationDays: 30,
        daysClaimed: 0,
        totalEarnedFromOrder: 0,
        expiresAt: new Date(now + 86400000 * 23).toISOString(),
        status: 'completed',
        createdAt: new Date(now - 86400000 * 7).toISOString()
      }
    ],
    deposits: [
      {
        id: 'dep-101',
        userId: 'CEG-882941',
        userName: 'Alex Morgan',
        userEmail: 'demo@cryptoearngo.com',
        amount: 50,
        amountBdt: 6000,
        bdtRate: 120,
        txHash: '0x3a9b1c7849f283d8e901bca293847fec0912ab84736291bcde09283746a5b1c2',
        network: 'USDT BEP-20',
        walletAddress: '0x71C8A3297a760bF1c0678F45a1fA723c3B08bF49',
        status: 'approved',
        notes: 'Verified on BSC Explorer block #34891022',
        createdAt: new Date(now - 86400000 * 9).toISOString(),
        processedAt: new Date(now - 86400000 * 9 + 600000).toISOString()
      },
      {
        id: 'dep-102',
        userId: 'CEG-109432',
        userName: 'Sarah Connor',
        userEmail: 'sarah.k@cryptoearngo.com',
        amount: 20,
        amountBdt: 2400,
        bdtRate: 120,
        txHash: '0x88f12a938c4b7210984de28a19234bbcf90827361a72093846152019bca84729',
        network: 'USDT BEP-20',
        walletAddress: '0x71C8A3297a760bF1c0678F45a1fA723c3B08bF49',
        status: 'approved',
        notes: 'Approved instantly via BEP-20 scanner',
        createdAt: new Date(now - 86400000 * 5).toISOString(),
        processedAt: new Date(now - 86400000 * 5 + 300000).toISOString()
      },
      {
        id: 'dep-bd-101',
        userId: 'CEG-109432',
        userName: 'Sarah Connor',
        userEmail: 'sarah.k@cryptoearngo.com',
        amount: 25,
        amountBdt: 3000,
        bdtRate: 120,
        txHash: 'BKS9F28K1Q',
        network: 'bKash',
        walletAddress: '01711000111',
        status: 'approved',
        notes: 'Verified bKash TrxID · $25.00 USDT (৳3,000 BDT)',
        createdAt: new Date(now - 3600000 * 6).toISOString(),
        processedAt: new Date(now - 3600000 * 5.8).toISOString()
      },
      {
        id: 'dep-bd-102',
        userId: 'CEG-109432',
        userName: 'Sarah Connor',
        userEmail: 'sarah.k@cryptoearngo.com',
        amount: 15,
        amountBdt: 1800,
        bdtRate: 120,
        txHash: 'NGD7M43P8X',
        network: 'Nagad',
        walletAddress: '01811000222',
        status: 'pending',
        notes: 'Submitted via Nagad — $15.00 USDT (৳1,800 BDT). Waiting for admin approval.',
        createdAt: new Date(now - 1800000).toISOString()
      },
      {
        id: 'dep-103',
        userId: 'CEG-882941',
        userName: 'Alex Morgan',
        userEmail: 'demo@cryptoearngo.com',
        amount: 25,
        amountBdt: 3000,
        bdtRate: 120,
        txHash: '0xbc940283746a5b1c23a9b1c7849f283d8e901bca293847fec0912ab84736291a',
        network: 'USDT BEP-20',
        walletAddress: '0x71C8A3297a760bF1c0678F45a1fA723c3B08bF49',
        status: 'pending',
        notes: 'Awaiting admin verification',
        createdAt: new Date(now - 3600000 * 2).toISOString()
      }
    ],
    withdrawals: [
      {
        id: 'wth-201',
        userId: 'CEG-882941',
        userName: 'Alex Morgan',
        userEmail: 'demo@cryptoearngo.com',
        amount: 15,
        network: 'USDT BEP-20',
        toAddress: '0x99A46b1E834a36283C0123984E019bA0294Cbe01',
        fee: 0.15,
        finalAmount: 14.85,
        status: 'approved',
        txHash: '0x6e284910bca93847fec0912ab84736291bcde09283746a5b1c23a9b1c7849f28',
        notes: 'Processed successfully to user external BEP-20 wallet',
        createdAt: new Date(now - 86400000 * 4).toISOString(),
        processedAt: new Date(now - 86400000 * 4 + 1800000).toISOString()
      },
      {
        id: 'wth-bd-201',
        userId: 'CEG-109432',
        userName: 'Sarah Connor',
        userEmail: 'sarah.k@cryptoearngo.com',
        amount: 10,
        network: 'Rocket',
        methodId: 'ROCKET',
        toAddress: '019110003334',
        fee: 0.2,
        finalAmount: 9.8,
        currency: 'BDT',
        amountBdt: 1200,
        feeBdt: 24,
        finalAmountBdt: 1176,
        feePercent: 2,
        bdtRate: 120,
        status: 'approved',
        txHash: 'RKT-94K2P1',
        notes: 'Sent ৳1176.00 BDT via Rocket to 019110003334.',
        createdAt: new Date(now - 3600000 * 5).toISOString(),
        processedAt: new Date(now - 3600000 * 4.5).toISOString()
      },
      {
        id: 'wth-bd-202',
        userId: 'CEG-109432',
        userName: 'Sarah Connor',
        userEmail: 'sarah.k@cryptoearngo.com',
        amount: 5,
        network: 'Upay',
        methodId: 'UPAY',
        toAddress: '01611000444',
        fee: 0.1,
        finalAmount: 4.9,
        currency: 'BDT',
        amountBdt: 600,
        feeBdt: 12,
        finalAmountBdt: 588,
        feePercent: 2,
        bdtRate: 120,
        status: 'pending',
        notes: 'Upay payout: ৳588.00 BDT net. Awaiting Admin release.',
        createdAt: new Date(now - 2400000).toISOString()
      },
      {
        id: 'wth-202',
        userId: 'CEG-109432',
        userName: 'Sarah Connor',
        userEmail: 'sarah.k@cryptoearngo.com',
        amount: 6,
        network: 'USDT BEP-20',
        toAddress: '0x22cB18a892bA49821730B247a329F640274Ab893',
        fee: 0.2,
        finalAmount: 5.8,
        status: 'pending',
        notes: 'Waiting for Admin approval queue',
        createdAt: new Date(now - 3600000 * 3).toISOString()
      }
    ],
    transactions: [
      {
        id: 'tx-1',
        userId: 'CEG-882941',
        type: 'deposit',
        amount: 50,
        balanceAfter: 50,
        description: 'Deposit approved (USDT BEP-20)',
        status: 'completed',
        referenceId: 'dep-101',
        createdAt: new Date(now - 86400000 * 9).toISOString()
      },
      {
        id: 'tx-2',
        userId: 'CEG-882941',
        type: 'purchase',
        amount: -15,
        balanceAfter: 35,
        description: 'Purchased "Crypto Trading Mastercourse & VIP Signals"',
        status: 'completed',
        referenceId: 'ord-101',
        createdAt: new Date(now - 86400000 * 7).toISOString()
      },
      {
        id: 'tx-3',
        userId: 'CEG-882941',
        type: 'referral_commission',
        amount: 2.0,
        balanceAfter: 37,
        description: '10% Referral Commission from Sarah Connor (CEG-109432)',
        status: 'completed',
        createdAt: new Date(now - 86400000 * 5).toISOString()
      },
      {
        id: 'tx-4',
        userId: 'CEG-882941',
        type: 'reward_claim',
        amount: 0.25,
        balanceAfter: 37.25,
        description: 'Claimed Hourly Energy Reward',
        status: 'completed',
        referenceId: 'task-hourly',
        createdAt: new Date(now - 86400000 * 4 - 3600000).toISOString()
      },
      {
        id: 'tx-5',
        userId: 'CEG-882941',
        type: 'withdrawal',
        amount: -15,
        balanceAfter: 22.25,
        description: 'Withdrawal to 0x99A4...be01 (USDT BEP-20)',
        status: 'completed',
        referenceId: 'wth-201',
        createdAt: new Date(now - 86400000 * 4).toISOString()
      },
      {
        id: 'tx-6',
        userId: 'CEG-882941',
        type: 'reward_claim',
        amount: 0.5,
        balanceAfter: 22.75,
        description: 'Daily Check-in Reward',
        status: 'completed',
        referenceId: 'task-daily',
        createdAt: new Date(now - 86400000 * 2).toISOString()
      },
      {
        id: 'tx-7',
        userId: 'CEG-882941',
        type: 'deposit',
        amount: 25.75,
        balanceAfter: 48.5,
        description: 'Deposit approved (USDT BEP-20)',
        status: 'completed',
        createdAt: new Date(now - 86400000).toISOString()
      }
    ],
    referrals: [
      {
        id: 'ref-1',
        referrerId: 'CEG-882941',
        referredUserId: 'CEG-109432',
        referredUserName: 'Sarah Connor',
        commissionEarned: 2.0,
        firstTaskCompleted: false,
        firstTaskBonusEarned: 0,
        createdAt: new Date(now - 86400000 * 6).toISOString()
      }
    ],
    claims: [
      {
        id: 'clm-2',
        userId: 'CEG-882941',
        taskId: 'daily-claim',
        taskTitle: 'Daily Claim Bonus',
        rewardAmount: 0.5,
        claimedAt: new Date(now - 86400000).toISOString()
      }
    ],
    banners: [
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
    ],
    videoBanners: [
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
    ],
    tasks: [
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
        rewardAmount: 0.5,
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
        rewardAmount: 0.6,
        cooldownMinutes: 720,
        iconName: 'GraduationCap',
        category: 'learning',
        actionText: 'Take Quiz'
      }
    ],
    settings: {
      usdtBep20Address: '0x71C8A3297a760bF1c0678F45a1fA723c3B08bF49',
      minDeposit: 10,
      depositNetworks: DEFAULT_DEPOSIT_NETWORKS,
      withdrawalsEnabled: true,
      bdtExchangeRate: 120,
      minWithdrawalBdt: 100,
      minWithdrawal: 100,
      withdrawalFeePercent: 2.0,
      withdrawalMethods: DEFAULT_WITHDRAWAL_METHODS,
      referralCommissionPercent: 10,
      firstTaskBonusPercent: 20,
      dailyClaimEnabled: true,
      dailyClaimTitle: 'Daily Claim Bonus',
      dailyClaimDescription: 'Collect your guaranteed daily USDT reward every 24 hours.',
      claimIntervalMinutes: 1440,
      claimRewardAmount: 0.5,
      whatsappLink: 'https://wa.me/15557892345',
      telegramLink: 'https://t.me/CryptoEarnGo_Official',
      appVersion: 'v2.5.0',
      apkDownloadUrl: resolveAbsoluteApkUrl('/downloads/CryptoEarnGo-v2.5.0.apk', 'v2.5.0'),
      apkReleaseNotes: 'Release v2.5.0: Real-time admin order panel with 1-tap customer field copy, top toast alerts, payment method icons, and instant sync.',
      forceUpdate: false,
      announcement: 'Welcome to CryptoEarnGo! USDT multi-network deposits & withdrawals operate 24/7 with instant synchronization.',
      maintenanceMode: false,
      productDeliveryCharge: 2,
      companyInfo: {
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
      }
    },
    productComments: [],
    auditLogs: [
      {
        id: 'log-1',
        action: 'SYSTEM_BOOT',
        details: 'CryptoEarnGo Mobile Local Engine initialized successfully',
        timestamp: new Date(now).toISOString()
      }
    ],
    referralEvents: [],
    referralTrackingTotals: {},
    notificationLogs: [],
    adminPassword: DEFAULT_ADMIN_PASSWORD,
    adminTokens: [],
    adminTokenOwners: {},
    revokedAdminJtis: []
  };
}

class NativeBackendEngine {
  private data: NativeDatabaseSchema;

  constructor() {
    this.data = this.load();
  }

  private load(): NativeDatabaseSchema {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          const seed = createSeedData();
          const parsedUsers: User[] = Array.isArray(parsed.users) ? parsed.users : seed.users;
          const existingEmails = new Set(parsedUsers.map((u) => String(u.email || '').toLowerCase()));
          const mergedUsers = [
            ...parsedUsers,
            ...seed.users.filter((u) => !existingEmails.has(String(u.email || '').toLowerCase()))
          ];
          return {
            ...seed,
            ...parsed,
            users: mergedUsers,
            userPasswords: {
              ...seed.userPasswords,
              ...(parsed.userPasswords || {})
            },
            adminTokens: Array.isArray(parsed.adminTokens) ? parsed.adminTokens : [],
            adminTokenOwners: parsed.adminTokenOwners || {},
            revokedAdminJtis: Array.isArray(parsed.revokedAdminJtis) ? parsed.revokedAdminJtis.slice(-100) : [],
            deposits: (() => {
              const list: DepositRequest[] = Array.isArray(parsed.deposits) ? [...parsed.deposits] : [...seed.deposits];
              const hasBdDep = list.some((d) => /bkash|nagad|rocket|upay/i.test(String(d.network || '')));
              if (!hasBdDep) {
                for (const seedDep of seed.deposits.filter((d) => d.id.startsWith('dep-bd-'))) {
                  if (!list.some((d) => d.id === seedDep.id)) {
                    list.unshift({ ...seedDep });
                  }
                }
              }
              return list;
            })(),
            withdrawals: (() => {
              const list: WithdrawalRequest[] = Array.isArray(parsed.withdrawals) ? [...parsed.withdrawals] : [...seed.withdrawals];
              const hasBdWth = list.some((w) => /bkash|nagad|rocket|upay/i.test(String(w.network || w.methodId || '')));
              if (!hasBdWth) {
                for (const seedWth of seed.withdrawals.filter((w) => w.id.startsWith('wth-bd-'))) {
                  if (!list.some((w) => w.id === seedWth.id)) {
                    list.unshift({ ...seedWth });
                  }
                }
              }
              return list;
            })(),
            products: (Array.isArray(parsed.products) ? parsed.products : seed.products).map((p: any) => {
              const legacyTitles = new Set([
                'Antminer Cloud Hashrate 10TH/s',
                'Crypto Trading Mastercourse & VIP Signals',
                'Titan Cold Hardware Key Card',
                'DeFi Automated Arbitrage Bot Access',
                'VIP Ambassador Tier',
                'VIP Ambassador Lifetime Tier'
              ]);
              if (legacyTitles.has(String(p?.title || '').trim())) {
                const replacement = seed.products.find((sp) => sp.id === p.id);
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
            notificationLogs: Array.isArray(parsed.notificationLogs) ? parsed.notificationLogs : [],
            referralEvents: Array.isArray(parsed.referralEvents) ? parsed.referralEvents : [],
            referralTrackingTotals:
              parsed.referralTrackingTotals && typeof parsed.referralTrackingTotals === 'object'
                ? parsed.referralTrackingTotals
                : {},
            banners: (Array.isArray(parsed.banners) ? parsed.banners : seed.banners).filter(
              (b: any) =>
                b?.id !== 'ban-2' &&
                !String(b?.linkUrl || '').includes('referrals') &&
                !String(b?.title || '').toLowerCase().includes('invite friends')
            ),
            tasks: (Array.isArray(parsed.tasks) ? parsed.tasks : seed.tasks).filter(
              (t: any) => t?.id !== 'task-share' && !String(t?.title || '').toLowerCase().includes('referral')
            ),
            auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : seed.auditLogs,
            settings: (() => {
              const hasBdMethods =
                Array.isArray(parsed.settings?.withdrawalMethods) &&
                parsed.settings.withdrawalMethods.some((m: any) =>
                  ['BKASH', 'NAGAD', 'ROCKET', 'UPAY'].includes(String(m?.id || '').toUpperCase())
                );
              const minBdt =
                hasBdMethods && Number.isFinite(Number(parsed.settings?.minWithdrawalBdt)) && Number(parsed.settings.minWithdrawalBdt) >= 1
                  ? Number(parsed.settings.minWithdrawalBdt)
                  : 100;
              const feePct =
                hasBdMethods && Number.isFinite(Number(parsed.settings?.withdrawalFeePercent))
                  ? Number(parsed.settings.withdrawalFeePercent)
                  : 2.0;
              const mergedSettings = {
                ...seed.settings,
                ...(parsed.settings || {}),
                withdrawalsEnabled:
                  parsed.settings?.withdrawalsEnabled !== undefined ? Boolean(parsed.settings.withdrawalsEnabled) : true,
                bdtExchangeRate:
                  Number.isFinite(Number(parsed.settings?.bdtExchangeRate)) && Number(parsed.settings.bdtExchangeRate) > 0
                    ? Number(parsed.settings.bdtExchangeRate)
                    : 120,
                minWithdrawalBdt: minBdt,
                minWithdrawal: minBdt,
                withdrawalFeePercent: feePct,
                depositNetworks: (() => {
                  const baseNets = Array.isArray(parsed.settings?.depositNetworks)
                    ? [...parsed.settings.depositNetworks]
                    : [...seed.settings.depositNetworks!];
                  if (
                    !parsed.settings?.binancePayInitialized &&
                    !baseNets.some(
                      (net: any) =>
                        String(net?.id || '').toUpperCase().includes('BINANCE') ||
                        String(net?.logoKey || '').toLowerCase() === 'binance'
                    )
                  ) {
                    const binanceDefault = DEFAULT_DEPOSIT_NETWORKS.find((n) => n.id === 'BINANCE_PAY');
                    if (binanceDefault) baseNets.push({ ...binanceDefault });
                  }
                  if (!parsed.settings?.bdBankingDepositInitialized) {
                    for (const bdId of ['BD_BKASH', 'BD_NAGAD', 'BD_ROCKET', 'BD_UPAY']) {
                      const keyWord = bdId.replace('BD_', '').toLowerCase();
                      const exists = baseNets.some(
                        (net: any) =>
                          String(net?.id || '').toUpperCase() === bdId ||
                          String(net?.logoKey || '').toLowerCase() === keyWord ||
                          String(net?.id || '').toUpperCase() === keyWord.toUpperCase()
                      );
                      if (!exists) {
                        const def = DEFAULT_DEPOSIT_NETWORKS.find((n) => n.id === bdId);
                        if (def) baseNets.push({ ...def });
                      }
                    }
                  }
                  return baseNets;
                })(),
                binancePayInitialized: true,
                bdBankingDepositInitialized: true,
                withdrawalMethods: normalizeBdWithdrawalMethods(
                  hasBdMethods ? parsed.settings?.withdrawalMethods : undefined,
                  minBdt,
                  feePct
                ),
                companyInfo: parsed.settings?.companyInfo
                  ? {
                      ...seed.settings.companyInfo!,
                      ...parsed.settings.companyInfo,
                      licenses: Array.isArray(parsed.settings.companyInfo.licenses)
                        ? parsed.settings.companyInfo.licenses
                        : []
                    }
                  : seed.settings.companyInfo
              };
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
            })()
          };
        }
      }
    } catch {
      // fall through to seed
    }
    const seed = createSeedData();
    this.saveData(seed);
    return seed;
  }

  private saveData(d: NativeDatabaseSchema) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(d));
      }
    } catch {
      // ignore storage quota failures
    }
  }

  private save() {
    this.saveData(this.data);
  }

  private emit(event: string, data: any) {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('ceg-local-event', { detail: { event, data } }));
    }
  }

  private logAudit(action: string, details: string) {
    const log = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      action,
      details,
      timestamp: new Date().toISOString()
    };
    this.data.auditLogs.unshift(log);
    if (this.data.auditLogs.length > 500) {
      this.data.auditLogs.pop();
    }
    this.save();
    this.emit('audit_log', log);
  }

  private addNotification(tx: Transaction, user: User, customTitle?: string, customMessage?: string) {
    const isDeposit = tx.type === 'deposit';
    const amountAbs = Math.abs(tx.amount).toFixed(2);
    const log: NotificationLog = {
      id: `notif-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      userId: user.id,
      userName: user.name,
      channel: 'push',
      title:
        customTitle ||
        (isDeposit ? `Deposit Approved: +$${amountAbs} USDT` : `Withdrawal Processed: -$${amountAbs} USDT`),
      message:
        customMessage ||
        (isDeposit
          ? `Your $${amountAbs} USDT deposit is verified. Current balance: $${user.balance.toFixed(2)} USDT.`
          : `Your $${amountAbs} USDT withdrawal has been processed. Current balance: $${user.balance.toFixed(2)} USDT.`),
      transactionType: isDeposit ? 'deposit' : 'withdrawal',
      amount: Math.abs(tx.amount),
      transactionId: tx.id,
      pushStatus: 'sent',
      providerInfo: 'Mobile Local Push Gateway',
      createdAt: new Date().toISOString()
    };
    this.data.notificationLogs.unshift(log);
    if (this.data.notificationLogs.length > 500) {
      this.data.notificationLogs.pop();
    }
    this.save();
    this.emit('notification_logged', log);
    this.emit('push_notification', log);
    return log;
  }

  private getUserById(id: string): User | undefined {
    const clean = String(id || '').trim();
    return this.data.users.find((u) => u.id === clean || u.email.toLowerCase() === clean.toLowerCase());
  }

  private getUserByEmail(email: string): User | undefined {
    const clean = String(email || '').trim().toLowerCase();
    return this.data.users.find((u) => u.email.toLowerCase() === clean);
  }

  private makeUniqueId(prefix: string): string {
    return `${prefix}-${Date.now().toString(36)}-${randomHexToken(4)}`;
  }

  private getUserByReferralCode(code: string): User | undefined {
    const clean = normalizeReferralCodeInput(code);
    if (!clean) return undefined;
    return this.data.users.find((u) => u.referralCode.toUpperCase() === clean);
  }

  private generateUniqueUserId(): string {
    const existingIds = new Set(this.data.users.map((u) => u.id.toUpperCase()));
    for (let attempt = 0; attempt < 30; attempt++) {
      const candidate = `CEG-${Math.floor(100000 + Math.random() * 900000)}`;
      if (!existingIds.has(candidate)) return candidate;
    }
    return `CEG-${randomHexToken(4).toUpperCase()}`;
  }

  private generateUniqueReferralCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const existingCodes = new Set(this.data.users.map((u) => u.referralCode.toUpperCase()));
    for (const length of [5, 6, 7]) {
      for (let attempt = 0; attempt < 30; attempt++) {
        let suffix = '';
        for (let i = 0; i < length; i++) {
          suffix += chars[Math.floor(Math.random() * chars.length)];
        }
        const candidate = `CEG${suffix}`;
        if (!existingCodes.has(candidate)) {
          return candidate;
        }
      }
    }
    return `CEG${randomHexToken(4).toUpperCase()}`;
  }

  private getUserReferralsDedup(userId: string): ReferralRecord[] {
    const map = new Map<string, ReferralRecord>();
    const userMap = new Map(this.data.users.map((u) => [u.id, u]));
    for (const r of this.data.referrals) {
      if (r.referrerId !== userId) continue;
      const targetUser = userMap.get(r.referredUserId);
      const derivedQualified =
        Boolean(r.isQualified) ||
        Boolean(r.firstTaskCompleted) ||
        (r.commissionEarned || 0) > 0 ||
        Boolean(targetUser?.firstTaskCompleted) ||
        (targetUser?.totalDeposited || 0) > 0;
      const existing = map.get(r.referredUserId);
      if (!existing) {
        map.set(r.referredUserId, { ...r, isQualified: derivedQualified });
      } else {
        existing.commissionEarned = Number(((existing.commissionEarned || 0) + (r.commissionEarned || 0)).toFixed(2));
        existing.firstTaskCompleted = Boolean(existing.firstTaskCompleted || r.firstTaskCompleted);
        existing.firstTaskBonusEarned = Math.max(existing.firstTaskBonusEarned || 0, r.firstTaskBonusEarned || 0);
        existing.isQualified = Boolean(existing.isQualified || derivedQualified);
      }
    }
    for (const u of this.data.users) {
      if (u.referredBy === userId && !map.has(u.id)) {
        map.set(u.id, {
          id: `ref-user-${u.id}`,
          referrerId: userId,
          referredUserId: u.id,
          referredUserName: u.name,
          commissionEarned: 0,
          firstTaskCompleted: Boolean(u.firstTaskCompleted),
          firstTaskBonusEarned: 0,
          isQualified: Boolean(u.firstTaskCompleted || (u.totalDeposited || 0) > 0),
          createdAt: u.createdAt
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  private getReferralStats(userId: string): ReferralTrackingStats {
    const user = this.getUserById(userId);
    const history = this.getUserReferralsDedup(userId);
    const bucket = this.data.referralTrackingTotals?.[userId];
    const events = bucket ? [] : (this.data.referralEvents || []).filter((e) => e.referrerId === userId);
    const linkClicks = bucket ? bucket.linkClicks : events.filter((e) => e.eventType === 'click').length;
    const apkDownloads = bucket ? bucket.apkDownloads : events.filter((e) => e.eventType === 'apk_download').length;
    const totalSignups = history.length;
    const successfulReferrals = history.filter(
      (r) => Boolean(r.isQualified || r.firstTaskCompleted || (r.commissionEarned || 0) > 0)
    ).length;
    if (user && (user.referralCount || 0) !== totalSignups) {
      user.referralCount = totalSignups;
    }
    return {
      referralCode: user?.referralCode || '',
      linkClicks,
      apkDownloads,
      totalSignups,
      successfulReferrals,
      conversionRate: totalSignups > 0 ? Number(((successfulReferrals / totalSignups) * 100).toFixed(1)) : 0
    };
  }

  private applyReferralCode(userId: string, rawCode: string): {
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
    if (referrer.id === user.id || referrer.email.toLowerCase() === user.email.toLowerCase()) {
      throw new Error('You cannot apply your own referral code.');
    }
    if (referrer.referredBy === user.id) {
      throw new Error('Mutual/circular referral is not permitted.');
    }
    if (user.referredBy && user.referredBy !== referrer.id) {
      throw new Error('A referral partner is already linked to your account.');
    }

    user.referredBy = referrer.id;
    let record = this.data.referrals.find(
      (r) => r.referrerId === referrer.id && r.referredUserId === user.id
    );
    if (!record) {
      record = {
        id: this.makeUniqueId('ref'),
        referrerId: referrer.id,
        referredUserId: user.id,
        referredUserName: user.name,
        commissionEarned: 0,
        firstTaskCompleted: Boolean(user.firstTaskCompleted),
        firstTaskBonusEarned: 0,
        createdAt: new Date().toISOString()
      };
      this.data.referrals.unshift(record);
    }
    const stats = this.getReferralStats(referrer.id);
    this.save();
    this.emit('referral_bound', {
      referrerId: referrer.id,
      referredUserId: user.id,
      referralRecord: record,
      tracking: stats
    });
    return { referrer, user, referralRecord: record, stats };
  }

  private trackReferralEvent(
    rawCode: string,
    eventType: 'click' | 'apk_download',
    source = 'landing'
  ): { tracked: boolean; referrerId?: string; stats?: ReferralTrackingStats; tracking?: ReferralTrackingStats } {
    const code = normalizeReferralCodeInput(rawCode);
    if (!code) return { tracked: false };
    const referrer = this.getUserByReferralCode(code);
    if (!referrer || referrer.status !== 'active') return { tracked: false };
    if (!this.data.referralTrackingTotals || typeof this.data.referralTrackingTotals !== 'object') {
      this.data.referralTrackingTotals = {};
    }
    const bucket = this.data.referralTrackingTotals[referrer.id] || { linkClicks: 0, apkDownloads: 0 };
    if (eventType === 'apk_download') bucket.apkDownloads += 1;
    else bucket.linkClicks += 1;
    this.data.referralTrackingTotals[referrer.id] = bucket;

    if (!Array.isArray(this.data.referralEvents)) this.data.referralEvents = [];
    this.data.referralEvents.unshift({
      id: this.makeUniqueId(`reft-${eventType}`),
      referralCode: referrer.referralCode,
      referrerId: referrer.id,
      eventType,
      source: String(source || 'landing').slice(0, 60),
      createdAt: new Date().toISOString()
    });
    if (this.data.referralEvents.length > 2000) this.data.referralEvents.length = 2000;
    const stats = this.getReferralStats(referrer.id);
    this.save();
    this.emit('referral_tracked', {
      referrerId: referrer.id,
      referralCode: referrer.referralCode,
      eventType,
      stats,
      tracking: stats
    });
    return { tracked: true, referrerId: referrer.id, stats, tracking: stats };
  }

  private syncUserVolumeVBadge(user: User, emitEvents = true): boolean {
    const txVolume = this.data.transactions
      .filter((t) => t.userId === user.id && t.status === 'completed')
      .reduce((sum, t) => sum + Math.abs(t.amount || 0), 0);
    const totalVolume = Number(Math.max(txVolume, (user.totalDeposited || 0) + (user.totalWithdrawn || 0)).toFixed(2));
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
          `User ${user.name} (${user.id}) unlocked Colorful V-Badge ($${totalDep.toFixed(2)} USDT deposited)`
        );
        this.emit('volume_vbadge_unlocked', {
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

  private createUser(input: {
    name: string;
    email: string;
    password?: string;
    googleId?: string;
    avatar?: string;
    referredByCode?: string;
  }): User {
    const emailClean = input.email.trim().toLowerCase();
    const userId = this.generateUniqueUserId();
    const referralCode = this.generateUniqueReferralCode();

    let referrer: User | undefined;
    if (input.referredByCode) {
      const normalizedRef = normalizeReferralCodeInput(input.referredByCode);
      if (normalizedRef) {
        const found = this.getUserByReferralCode(normalizedRef);
        if (found && found.status === 'active' && found.email.toLowerCase() !== emailClean) {
          referrer = found;
        }
      }
    }

    const nowIso = new Date().toISOString();
    const newUser: User = {
      id: userId,
      name: input.name.trim(),
      email: emailClean,
      googleId: input.googleId,
      avatar:
        input.avatar ||
        'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80',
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
      createdAt: nowIso,
      lastLoginAt: nowIso
    };

    this.data.users.unshift(newUser);
    if (input.password && input.password.trim()) {
      this.data.userPasswords[emailClean] = input.password;
    }

    let referralRecord: ReferralRecord | undefined;
    if (referrer) {
      referrer.referralCount = (referrer.referralCount || 0) + 1;
      referralRecord = {
        id: this.makeUniqueId('ref'),
        referrerId: referrer.id,
        referredUserId: newUser.id,
        referredUserName: newUser.name,
        commissionEarned: 0,
        firstTaskCompleted: false,
        firstTaskBonusEarned: 0,
        createdAt: nowIso
      };
      this.data.referrals.unshift(referralRecord);
    }

    this.save();
    this.logAudit('USER_REGISTERED', `New user registered: ${newUser.name} (${newUser.id})`);
    this.emit('user_registered', newUser);
    if (referrer && referralRecord) {
      this.emit('referral_bound', {
        referrerId: referrer.id,
        referredUserId: newUser.id,
        referralRecord,
        tracking: this.getReferralStats(referrer.id)
      });
    }
    return newUser;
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

  private sanitizeDepositNetwork(raw: any): DepositNetworkConfig {
    const rawId = String(raw?.id || raw?.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 24);
    if (!rawId) throw new Error('Market ID is required.');
    const name = String(raw.name || raw.code || rawId).trim().slice(0, 80);
    const code = String(raw.code || rawId).trim().slice(0, 40);
    const shortLabel = String(raw.shortLabel || `USDT ${rawId}`).trim().slice(0, 40);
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
      ...(typeof raw.logoKey === 'string' && raw.logoKey.trim()
        ? { logoKey: raw.logoKey.trim().toLowerCase() }
        : {}),
      walletAddress,
      minDeposit: Number(minDepNum.toFixed(4)),
      estimatedTime: String(raw.estimatedTime || '~2 mins').trim().slice(0, 48),
      confirmations: String(raw.confirmations || '1 Confirmation').trim().slice(0, 64),
      feeLabel: String(raw.feeLabel || '0 USDT').trim().slice(0, 32),
      explorerTxBase: String(raw.explorerTxBase || 'https://bscscan.com/tx/').trim(),
      enabled
    };
  }

  private decodeSignedTokenPayload(token: string): { uid: string; exp: number; jti: string } | null {
    if (!token || !token.startsWith('ceg_adm_v1.')) return null;
    const parts = token.split('.');
    if (parts.length !== 3 || !parts[1]) return null;
    try {
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '==='.slice((b64.length + 3) % 4);
      const parsed = JSON.parse(atob(padded));
      if (!parsed || typeof parsed.uid !== 'string' || typeof parsed.jti !== 'string') {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  private checkAdminAuth(headers: Record<string, string>): { ok: boolean; status: number; error?: string; ownerId?: string } {
    const token = (headers['x-admin-token'] || headers['authorization']?.replace(/^Bearer\s+/i, '') || '').trim();
    if (!token) {
      return { ok: false, status: 401, error: 'Unauthorized: Valid admin authentication required' };
    }

    let boundUserId = this.data.adminTokenOwners[token];
    const hasLocalToken = this.data.adminTokens.includes(token);

    if (!hasLocalToken) {
      const signed = this.decodeSignedTokenPayload(token);
      if (
        !signed ||
        typeof signed.exp !== 'number' ||
        signed.exp <= Date.now() ||
        (this.data.revokedAdminJtis || []).includes(signed.jti)
      ) {
        return { ok: false, status: 401, error: 'Unauthorized: Valid admin authentication required' };
      }
      boundUserId = signed.uid;
    }

    const headerUserId = (headers['x-user-id'] || '').trim();
    const effectiveUserId = headerUserId || boundUserId;
    const owner = effectiveUserId ? this.getUserById(effectiveUserId) : undefined;
    if (!owner || !owner.isVerified || owner.status !== 'active' || (boundUserId && headerUserId && boundUserId !== headerUserId)) {
      return { ok: false, status: 403, error: 'Only verified accounts can access the Admin Panel.' };
    }
    return { ok: true, status: 200, ownerId: owner.id };
  }

  public async handle(rawPath: string, init?: RequestInit): Promise<Response> {
    const urlObj = new URL(rawPath, 'https://localhost');
    const pathname = urlObj.pathname;
    const method = (init?.method || 'GET').toUpperCase();

    const headers: Record<string, string> = {};
    if (init?.headers) {
      if (init.headers instanceof Headers) {
        init.headers.forEach((v, k) => {
          headers[k.toLowerCase()] = v;
        });
      } else if (Array.isArray(init.headers)) {
        init.headers.forEach(([k, v]) => {
          headers[k.toLowerCase()] = v;
        });
      } else {
        Object.entries(init.headers).forEach(([k, v]) => {
          headers[k.toLowerCase()] = String(v);
        });
      }
    }

    let body: any = {};
    if (init?.body && typeof init.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = {};
      }
    }

    const json = (payload: any, status = 200) =>
      new Response(JSON.stringify(payload), {
        status,
        headers: { 'Content-Type': 'application/json' }
      });

    try {
      // PUBLIC SETTINGS
      if (method === 'GET' && pathname === '/api/settings/public') {
        return json({
          settings: this.data.settings,
          banners: this.data.banners,
          videoBanners: this.data.videoBanners
        });
      }

      // PUBLIC FEED
      if (method === 'GET' && pathname === '/api/activity/public-feed') {
        const maskName = (name: string) => {
          const parts = (name || 'User').trim().split(/\s+/);
          if (parts.length > 1) return `${parts[0]} ${parts[1][0]}.`;
          return parts[0].length > 3 ? `${parts[0].slice(0, 3)}***` : parts[0];
        };
        const maskUserId = (id: string) =>
          !id ? 'CEG-***' : id.length > 6 ? `${id.slice(0, 4)}***${id.slice(-3)}` : id;
        const resolveMethodKey = (net?: string, methodId?: string): string => {
          const text = `${methodId || ''} ${net || ''}`.toLowerCase();
          if (text.includes('bkash')) return 'bkash';
          if (text.includes('nagad')) return 'nagad';
          if (text.includes('rocket') || text.includes('dbbl')) return 'rocket';
          if (text.includes('upay')) return 'upay';
          if (text.includes('binance')) return 'binance';
          if (text.includes('trc')) return 'trc20';
          if (text.includes('sol')) return 'sol';
          if (text.includes('poly') || text.includes('matic')) return 'polygon';
          if (text.includes('erc')) return 'erc20';
          return 'bep20';
        };
        const liveBdtRate = Math.max(1, Number(this.data.settings.bdtExchangeRate || 120));
        const userMap = new Map(this.data.users.map((u) => [u.id, u]));

        const depositFeed = this.data.deposits
          .filter((d) => d.status !== 'rejected')
          .map((d) => {
            const u = userMap.get(d.userId);
            const methodKey = resolveMethodKey(d.network);
            const appliedRate = Number(d.bdtRate || liveBdtRate);
            const computedBdt = d.amountBdt ?? Number((d.amount * appliedRate).toFixed(2));
            const isBdChannel = ['bkash', 'nagad', 'rocket', 'upay'].includes(methodKey);
            return {
              id: d.id,
              type: 'deposit' as const,
              userName: maskName(d.userName),
              userIdMasked: maskUserId(d.userId),
              isVerified: Boolean(u?.isVerified),
              hasVolumeVBadge: Boolean(u?.hasVolumeVBadge),
              amount: d.amount,
              amountBdt: computedBdt,
              bdtRate: appliedRate,
              currency: isBdChannel ? ('BDT' as const) : ('USDT' as const),
              methodId: methodKey,
              network: d.network || 'USDT BEP-20',
              status: d.status === 'approved' ? ('Success' as const) : ('Pending' as const),
              timestamp: d.processedAt || d.createdAt
            };
          });

        const withdrawalFeed = this.data.withdrawals
          .filter((w) => w.status !== 'rejected')
          .map((w) => {
            const u = userMap.get(w.userId);
            const methodKey = resolveMethodKey(w.network, w.methodId);
            const appliedRate = Number(w.bdtRate || liveBdtRate);
            const computedBdt = w.amountBdt ?? Number((w.amount * appliedRate).toFixed(2));
            const isBdChannel =
              w.currency === 'BDT' || ['bkash', 'nagad', 'rocket', 'upay'].includes(methodKey);
            return {
              id: w.id,
              type: 'withdrawal' as const,
              userName: maskName(w.userName),
              userIdMasked: maskUserId(w.userId),
              isVerified: Boolean(u?.isVerified),
              hasVolumeVBadge: Boolean(u?.hasVolumeVBadge),
              amount: w.amount,
              amountBdt: computedBdt,
              bdtRate: appliedRate,
              currency: isBdChannel ? ('BDT' as const) : ('USDT' as const),
              methodId: methodKey,
              network: w.network || 'USDT BEP-20',
              status: w.status === 'approved' ? ('Success' as const) : ('Pending' as const),
              timestamp: w.processedAt || w.createdAt
            };
          });

        const feed = [...depositFeed, ...withdrawalFeed].sort(
          (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
        );
        return json({ feed });
      }

      // AUTH: REGISTER
      if (method === 'POST' && pathname === '/api/auth/register') {
        const { name, email, password, referralCode } = body || {};
        const cleanName = String(name || '').trim();
        const cleanEmail = String(email || '').trim().toLowerCase();
        const rawPassword = typeof password === 'string' ? password : '';
        if (!cleanName || !cleanEmail || !cleanEmail.includes('@')) {
          return json({ error: 'Valid name and email are required' }, 400);
        }
        if (rawPassword.length < 6) {
          return json({ error: 'Password must be at least 6 characters long' }, 400);
        }
        const existing = this.getUserByEmail(cleanEmail);
        if (existing) {
          return json({ error: 'An account with this email already exists' }, 400);
        }
        const user = this.createUser({
          name: cleanName,
          email: cleanEmail,
          password: rawPassword,
          referredByCode: referralCode
        });
        return json({ success: true, user });
      }

      // AUTH: LOGIN
      if (method === 'POST' && pathname === '/api/auth/login') {
        const { email, password } = body || {};
        const emailLower = String(email || '').trim().toLowerCase();
        const rawPassword = typeof password === 'string' ? password : '';
        if (!emailLower || !rawPassword) {
          return json({ error: 'Email and password are required' }, 400);
        }
        const user = this.getUserByEmail(emailLower);
        if (!user) {
          return json({ error: 'User not found. Please register.' }, 404);
        }
        const storedPw = this.data.userPasswords[emailLower];
        if (!storedPw && user.googleId) {
          return json(
            { error: 'This account uses Google Sign-In. Please tap "Google Sign-In" below to log in.' },
            403
          );
        }
        if (storedPw && rawPassword !== storedPw) {
          return json({ error: 'Invalid email or password.' }, 401);
        }
        if (user.status === 'banned') {
          return json(
            {
              error: `Account Banned: ${user.banReason || 'Violation of terms'}`,
              status: 'banned',
              user
            },
            403
          );
        }
        user.lastLoginAt = new Date().toISOString();
        this.save();
        return json({ success: true, user });
      }

      // AUTH: GOOGLE SIGN-IN
      if (method === 'POST' && pathname === '/api/auth/google') {
        const { email, name, googleId, avatar, referralCode } = body || {};
        if (!email) {
          return json({ error: 'Email is required for Google Sign-In' }, 400);
        }
        const cleanEmail = String(email).trim().toLowerCase();
        const cleanReferralCode = normalizeReferralCodeInput(referralCode) || undefined;
        let user = this.getUserByEmail(cleanEmail);
        if (!user) {
          user = this.createUser({
            name: String(name || cleanEmail.split('@')[0]),
            email: cleanEmail,
            googleId: googleId || `google-${Date.now()}`,
            avatar:
              avatar ||
              'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80',
            referredByCode: cleanReferralCode
          });
        } else {
          if ((this.data.userPasswords[cleanEmail] || user.isVerified || user.role === 'admin') && !user.googleId) {
            return json(
              { error: 'This account is protected by password sign-in. Please sign in with Email & Password.' },
              403
            );
          }
          user.lastLoginAt = new Date().toISOString();
          if (googleId) user.googleId = googleId;
          if (avatar && !user.avatar) user.avatar = avatar;
          if (!user.referredBy && cleanReferralCode) {
            try {
              this.applyReferralCode(user.id, cleanReferralCode);
            } catch {
              // Optional code never blocks sign-in
            }
          }
          this.save();
        }
        if (user.status === 'banned') {
          return json(
            {
              error: `Account Banned: ${user.banReason || 'Violation of platform rules'}`,
              status: 'banned',
              user
            },
            403
          );
        }
        return json({ success: true, user });
      }

      // AUTH: ADMIN LOGIN
      if (method === 'POST' && pathname === '/api/auth/admin-login') {
        const { email, password, userId } = body || {};
        const appUser = userId ? this.getUserById(userId) : undefined;
        if (!appUser || !appUser.isVerified || appUser.status !== 'active') {
          return json({ error: 'Only verified accounts can access the Admin Panel.' }, 403);
        }
        const normalizedEmail = String(email || '').trim().toLowerCase();
        const isValidEmail = normalizedEmail === 'admin@cryptoearngo.com' || normalizedEmail === 'admin';
        if (!isValidEmail || password !== this.data.adminPassword) {
          return json({ error: 'Invalid admin email or password!' }, 401);
        }
        const token = randomHexToken(24);
        this.data.adminTokens.push(token);
        this.data.adminTokenOwners[token] = appUser.id;
        if (this.data.adminTokens.length > 20) {
          const removed = this.data.adminTokens.slice(0, this.data.adminTokens.length - 20);
          this.data.adminTokens = this.data.adminTokens.slice(-20);
          removed.forEach((tok) => delete this.data.adminTokenOwners[tok]);
        }
        this.save();
        this.logAudit('ADMIN_LOGIN', `Administrator authenticated via verified account (${appUser.id})`);
        return json({
          success: true,
          token,
          admin: {
            id: 'ADMIN-001',
            name: 'Chief Platform Administrator',
            email: 'admin@cryptoearngo.com',
            role: 'admin'
          }
        });
      }

      // AUTH: ADMIN LOGOUT
      if (method === 'POST' && pathname === '/api/auth/admin-logout') {
        const token = (headers['x-admin-token'] || '').trim();
        if (token) {
          const signed = this.decodeSignedTokenPayload(token);
          if (signed?.jti) {
            if (!Array.isArray(this.data.revokedAdminJtis)) this.data.revokedAdminJtis = [];
            if (!this.data.revokedAdminJtis.includes(signed.jti)) {
              this.data.revokedAdminJtis.push(signed.jti);
              this.data.revokedAdminJtis = this.data.revokedAdminJtis.slice(-100);
            }
          }
          this.data.adminTokens = this.data.adminTokens.filter((t) => t !== token);
          delete this.data.adminTokenOwners[token];
          this.save();
        }
        return json({ success: true });
      }

      // AUTH: DEMO USERS
      if (method === 'GET' && pathname === '/api/auth/demo-users') {
        return json({ users: this.data.users });
      }

      // SEARCH PUBLIC USER BY ID
      if (method === 'GET' && pathname === '/api/users/search') {
        const rawUserId = urlObj.searchParams.get('userId') || '';
        const q = rawUserId.trim().toUpperCase();
        if (!q || q.includes('@') || q.length < 3 || !/^[A-Z0-9-]+$/.test(q)) {
          return json({ error: 'Please search using a valid User ID only (e.g. CEG-882941).' }, 400);
        }
        const user = this.data.users.find((u) => {
          const uid = u.id.toUpperCase();
          return uid === q || (!q.includes('-') && uid === `CEG-${q}`);
        });
        if (!user) {
          return json({ error: 'No account found with this User ID.' }, 404);
        }
        this.syncUserVolumeVBadge(user, false);
        const userClaims = this.data.claims
          .filter((c) => c.userId === user.id)
          .slice()
          .sort((a, b) => new Date(b.claimedAt).getTime() - new Date(a.claimedAt).getTime());
        const completedTasksCount = userClaims.length;
        const activityScore = (user.totalDeposited || 0) + (user.totalEarned || 0) + completedTasksCount * 5;
        let level = 1;
        let levelTitle = 'Starter';
        let badgeTitle = 'Starter Member';
        if (activityScore >= 1500) {
          level = 6; levelTitle = 'Diamond VIP'; badgeTitle = 'Diamond VIP';
        } else if (activityScore >= 750) {
          level = 5; levelTitle = 'Platinum VIP'; badgeTitle = 'Platinum VIP';
        } else if (activityScore >= 300) {
          level = 4; levelTitle = 'Gold VIP'; badgeTitle = 'Gold Member';
        } else if (activityScore >= 100) {
          level = 3; levelTitle = 'Silver Member'; badgeTitle = 'Silver Member';
        } else if (activityScore >= 25) {
          level = 2; levelTitle = 'Bronze Member'; badgeTitle = 'Bronze Member';
        }

        const profile: PublicUserProfile = {
          id: user.id,
          name: user.name,
          avatar: user.avatar,
          country: user.isVerified && user.country ? user.country : undefined,
          status: user.status,
          isVerified: Boolean(user.isVerified),
          hasVolumeVBadge: Boolean(user.hasVolumeVBadge),
          volumeBadgeUnlockedAt: user.volumeBadgeUnlockedAt,
          totalTransactionVolume: user.totalTransactionVolume || 0,
          paymentBadges: user.isVerified ? user.paymentBadges || [] : [],
          whatsappNumber: user.isVerified && user.whatsappNumber ? user.whatsappNumber : undefined,
          telegramLink: user.isVerified && user.telegramLink ? user.telegramLink : undefined,
          level,
          levelTitle,
          badgeTitle,
          totalDeposited: Number((user.totalDeposited || 0).toFixed(2)),
          totalWithdrawn: Number((user.totalWithdrawn || 0).toFixed(2)),
          completedTasksCount,
          recentCompletedTasks: userClaims.slice(0, 10).map((c) => ({
            id: c.id,
            title: c.taskTitle,
            rewardAmount: Number((c.rewardAmount || 0).toFixed(2)),
            completedAt: c.claimedAt
          })),
          joinedAt: user.createdAt
        };
        return json({ profile });
      }

      // VERIFIED AGENTS LIST (Admin-verified active users)
      if (method === 'GET' && pathname === '/api/agents/verified') {
        const agents: VerifiedAgent[] = this.data.users
          .filter((u) => Boolean(u.isVerified) && u.status === 'active')
          .map((u) => {
            this.syncUserVolumeVBadge(u, false);
            return {
              id: u.id,
              name: u.name,
              avatar: u.avatar,
              country: u.country || undefined,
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
        return json({ agents });
      }

      // USER FULL DATA
      const fullDataMatch = pathname.match(/^\/api\/user\/([^/]+)\/full-data$/);
      if (method === 'GET' && fullDataMatch) {
        const userId = decodeURIComponent(fullDataMatch[1]);
        const user = this.getUserById(userId);
        if (!user) return json({ error: 'User not found' }, 404);
        this.syncUserVolumeVBadge(user, false);
        return json({
          user,
          orders: this.data.orders.filter((o) => o.userId === user.id),
          sellerOrders:
            user.isVerified && user.status === 'active'
              ? this.data.orders
                  .filter((o) => o.sellerId === user.id)
                  .slice()
                  .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
              : [],
          deposits: this.data.deposits.filter((d) => d.userId === user.id),
          withdrawals: this.data.withdrawals.filter((w) => w.userId === user.id),
          transactions: this.data.transactions.filter((t) => t.userId === user.id),
          tasks: this.data.tasks,
          claims: this.data.claims.filter((c) => c.userId === user.id),
          notifications: this.data.notificationLogs.filter((n) => n.userId === user.id),
          notificationProviders: {
            pushWebhookConfigured: false,
            webhookSecretConfigured: false,
            fcmConfigured: false,
            webPushReady: true
          },
          referralData: (() => {
            const tracking = this.getReferralStats(user.id);
            const allHistory = this.getUserReferralsDedup(user.id);
            const page = allHistory.slice(0, 100);
            return {
              referralCode: user.referralCode,
              referralCount: tracking.totalSignups,
              totalRecords: tracking.totalSignups,
              hasMore: page.length < tracking.totalSignups,
              referralEarnings: user.referralEarnings || 0,
              commissionPercent: this.data.settings.referralCommissionPercent,
              firstTaskBonusPercent: this.data.settings.firstTaskBonusPercent ?? 20,
              tracking,
              history: page
            };
          })()
        });
      }

      // USER NOTIFICATIONS TEST
      const notifTestMatch = pathname.match(/^\/api\/user\/([^/]+)\/notifications\/test$/);
      if (method === 'POST' && notifTestMatch) {
        const user = this.getUserById(decodeURIComponent(notifTestMatch[1]));
        if (!user) return json({ error: 'User not found' }, 404);
        const txType: 'deposit' | 'withdrawal' = body?.type === 'withdrawal' ? 'withdrawal' : 'deposit';
        const isWth = txType === 'withdrawal';
        const sampleTx: Transaction = {
          id: `tx-test-${Date.now()}`,
          userId: user.id,
          type: txType,
          amount: isWth ? -1.0 : 1.0,
          balanceAfter: user.balance,
          description: isWth ? 'Test withdrawal push notification' : 'Test deposit push notification',
          status: 'completed',
          createdAt: new Date().toISOString()
        };
        const log = this.addNotification(
          sampleTx,
          user,
          isWth ? 'Test Withdrawal Push Alert: CryptoEarnGo Active!' : 'Test Deposit Push Alert: CryptoEarnGo Active!',
          `Your account (${user.id}) is connected to real-time Deposit & Withdrawal push notifications. Current balance: $${user.balance.toFixed(2)} USDT.`
        );
        return json({ success: true, log });
      }

      // USER NOTIFICATIONS GET/PUT
      const notifMatch = pathname.match(/^\/api\/user\/([^/]+)\/notifications$/);
      if (notifMatch) {
        const user = this.getUserById(decodeURIComponent(notifMatch[1]));
        if (!user) return json({ error: 'User not found' }, 404);
        if (method === 'GET') {
          return json({
            notifications: this.data.notificationLogs.filter((n) => n.userId === user.id),
            providers: { pushWebhookConfigured: false, fcmConfigured: false, webPushReady: true }
          });
        }
        if (method === 'PUT') {
          if (body?.fcmToken !== undefined) user.fcmToken = String(body.fcmToken).trim();
          if (body?.pushSubscription !== undefined) user.pushSubscription = body.pushSubscription;
          user.notificationPrefs = { pushEnabled: true };
          this.save();
          this.emit('user_updated', user);
          return json({ success: true, user });
        }
      }

      // USER PROFILE GET/PUT
      const userMatch = pathname.match(/^\/api\/user\/([^/]+)$/);
      if (userMatch) {
        const userId = decodeURIComponent(userMatch[1]);
        const user = this.getUserById(userId);
        if (!user) return json({ error: 'User not found' }, 404);
        if (method === 'GET') {
          return json({ user });
        }
        if (method === 'PUT') {
          const { name, avatar, country, paymentBadges, whatsappNumber, telegramLink } = body || {};
          if (name !== undefined) {
            const trimmed = String(name).trim();
            if (!trimmed) return json({ error: 'Name cannot be empty' }, 400);
            user.name = trimmed.slice(0, 60);
          }
          if (avatar !== undefined && String(avatar).trim()) {
            user.avatar = String(avatar).trim();
          }
          if (country !== undefined) {
            const normCountry = String(country || '')
              .trim()
              .toUpperCase()
              .replace(/[^A-Z]/g, '')
              .slice(0, 2);
            if (normCountry && !user.isVerified) {
              return json({ error: 'Only verified accounts can select a country.' }, 400);
            }
            user.country = normCountry || undefined;
          }
          if (paymentBadges !== undefined) {
            if (!Array.isArray(paymentBadges)) return json({ error: 'Invalid paymentBadges format' }, 400);
            const filtered = Array.from(
              new Set(paymentBadges.filter((b: any): b is PaymentMethodBadge => ALLOWED_PAYMENT_BADGES.includes(b)))
            );
            if (filtered.length > 0 && !user.isVerified) {
              return json({ error: 'Your account must be verified to display payment method logos.' }, 400);
            }
            user.paymentBadges = filtered;
          }
          if (whatsappNumber !== undefined) {
            const normWa = sanitizeWhatsappNumber(whatsappNumber);
            if (normWa && !user.isVerified) {
              return json({ error: 'Only verified accounts can link a WhatsApp number.' }, 400);
            }
            user.whatsappNumber = normWa;
          }
          if (telegramLink !== undefined) {
            const normTg = sanitizeTelegramLink(telegramLink);
            if (normTg && !user.isVerified) {
              return json({ error: 'Only verified accounts can link a Telegram handle.' }, 400);
            }
            user.telegramLink = normTg;
          }
          this.save();
          this.emit('user_updated', user);
          return json({ user });
        }
      }

      // WEBHOOK PUSH NOTIFICATIONS
      if (pathname === '/api/webhooks/push-notifications') {
        if (method === 'GET') {
          return json({
            status: 'active',
            endpoint: '/api/webhooks/push-notifications',
            supportedEvents: ['deposit', 'withdrawal'],
            channel: 'push',
            secretRequired: false
          });
        }
        if (method === 'POST') {
          const rawUserId = String(body?.userId || '').trim();
          const rawType = String(body?.type || body?.transactionType || '').trim().toLowerCase();
          if (!rawUserId) return json({ error: 'userId is required' }, 400);
          if (rawType !== 'deposit' && rawType !== 'withdrawal') {
            return json({ error: 'Invalid type. Only "deposit" and "withdrawal" are supported.' }, 400);
          }
          const user = this.getUserById(rawUserId);
          if (!user) return json({ error: 'User not found' }, 404);
          const parsedAmount = Number(body?.amount ?? 0);
          const tx: Transaction = {
            id: `wh-${Date.now()}`,
            userId: user.id,
            type: rawType as 'deposit' | 'withdrawal',
            amount: rawType === 'withdrawal' ? -Math.abs(parsedAmount) : Math.abs(parsedAmount),
            balanceAfter: user.balance,
            description: `${rawType === 'deposit' ? 'Deposit' : 'Withdrawal'} Webhook Push Notification`,
            status: 'completed',
            createdAt: new Date().toISOString()
          };
          const log = this.addNotification(tx, user, body?.title, body?.message);
          return json({ success: true, event: 'push_notification', notification: log });
        }
      }

      // PRODUCTS & COMMENTS
      if (method === 'GET' && pathname === '/api/products') {
        return json({ products: this.data.products });
      }

      if (method === 'GET' && pathname === '/api/products/comments') {
        const pid = urlObj.searchParams.get('productId');
        const list = Array.isArray(this.data.productComments) ? this.data.productComments : [];
        const filtered = pid ? list.filter((c) => c.productId === pid) : list;
        return json({
          comments: filtered.slice().sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        });
      }

      const productCommentsMatch = pathname.match(/^\/api\/products\/([^/]+)\/comments$/);
      if (productCommentsMatch) {
        const productId = decodeURIComponent(productCommentsMatch[1]);
        if (method === 'GET') {
          const list = (this.data.productComments || []).filter((c) => c.productId === productId);
          return json({
            comments: list.slice().sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          });
        }
        if (method === 'POST') {
          const user = this.getUserById(String(body?.userId || '').trim());
          if (!user) return json({ error: 'Please sign in to post a comment.' }, 400);
          if (user.status !== 'active') return json({ error: `Account is ${user.status}. Comments are disabled.` }, 400);
          const product = this.data.products.find((p) => p.id === productId);
          if (!product) return json({ error: 'Product not found' }, 400);
          const cleanComment = String(body?.comment || '').trim().slice(0, 500);
          if (cleanComment.length < 2) {
            return json({ error: 'Please write a comment of at least 2 characters.' }, 400);
          }
          const rawRating = Number(body?.rating ?? 5);
          const safeRating = Number.isFinite(rawRating) ? Math.max(1, Math.min(5, Math.round(rawRating))) : 5;
          if (!Array.isArray(this.data.productComments)) {
            this.data.productComments = [];
          }
          const newComment: ProductComment = {
            id: `cmt-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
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
          this.emit('product_comment_added', newComment);
          return json({ success: true, comment: newComment });
        }
      }

      if (method === 'POST' && pathname === '/api/products/buy') {
        const {
          userId,
          productId,
          paymentMode: rawMode,
          shippingInfo: rawShipping,
          quantity: rawQty,
          selectedOptions: rawOptions
        } = body || {};
        const user = this.getUserById(userId);
        if (!user) return json({ error: 'User not found' }, 400);
        if (user.status !== 'active') return json({ error: `Account is ${user.status}. Purchases are disabled.` }, 400);
        const product = this.data.products.find((p) => p.id === productId);
        if (!product) return json({ error: 'Product not found' }, 400);
        if (!product.isAvailable || product.stock <= 0) return json({ error: 'Product is out of stock' }, 400);

        const isSellerOrder = Boolean(product.sellerId);
        if (isSellerOrder && product.sellerId === user.id) {
          return json({ error: 'You cannot order your own listed product.' }, 400);
        }
        const sellerUser = product.sellerId ? this.getUserById(product.sellerId) : undefined;
        if (isSellerOrder && (!sellerUser || sellerUser.status !== 'active' || !sellerUser.isVerified)) {
          return json({ error: 'This verified seller listing is currently unavailable.' }, 400);
        }

        const reqQty = Number(rawQty ?? 1);
        const quantity = Number.isFinite(reqQty) ? Math.max(1, Math.min(20, Math.floor(reqQty))) : 1;
        if (quantity > product.stock) {
          return json({ error: `Only ${product.stock} item(s) available in stock.` }, 400);
        }

        const sanitizedSelectedOptions: Record<string, string> = {};
        if (Array.isArray(product.customOptions) && product.customOptions.length > 0) {
          for (const group of product.customOptions) {
            const provided = rawOptions?.[group.name];
            if (provided && group.values.includes(String(provided))) {
              sanitizedSelectedOptions[group.name] = String(provided);
            } else if (group.values.length > 0) {
              sanitizedSelectedOptions[group.name] = group.values[0];
            }
          }
        } else if (rawOptions && typeof rawOptions === 'object') {
          for (const [k, v] of Object.entries(rawOptions).slice(0, 6)) {
            const cleanK = String(k || '').trim().slice(0, 40);
            const cleanV = String(v || '').trim().slice(0, 40);
            if (cleanK && cleanV) sanitizedSelectedOptions[cleanK] = cleanV;
          }
        }

        const fullName = String(rawShipping?.fullName || '').trim().slice(0, 80);
        const phoneRaw = String(rawShipping?.phone || '').trim().slice(0, 24);
        const phoneDigits = phoneRaw.replace(/[^0-9]/g, '');
        const city = String(rawShipping?.city || '').trim().slice(0, 80);
        const address = String(rawShipping?.address || '').trim().slice(0, 240);
        const postalCode = rawShipping?.postalCode ? String(rawShipping.postalCode).trim().slice(0, 24) : '';
        const note = rawShipping?.note ? String(rawShipping.note).trim().slice(0, 240) : '';

        if (fullName.length < 2) return json({ error: 'Full name is required for delivery.' }, 400);
        if (phoneDigits.length < 6) return json({ error: 'Please enter a valid mobile number (at least 6 digits).' }, 400);
        if (city.length < 2) return json({ error: 'City / District name is required.' }, 400);
        if (address.length < 4) return json({ error: 'Full delivery address is required.' }, 400);

        const shippingInfo: OrderShippingInfo = {
          fullName,
          phone: phoneRaw,
          city,
          address,
          ...(postalCode ? { postalCode } : {}),
          ...(note ? { note } : {})
        };
        const paymentMode: OrderPaymentMode = rawMode === 'delivery_only' ? 'delivery_only' : 'full';
        const deliveryCharge =
          typeof product.deliveryCharge === 'number' && Number.isFinite(product.deliveryCharge) && product.deliveryCharge >= 0
            ? Number(product.deliveryCharge.toFixed(2))
            : Number(Math.max(0, Number(this.data.settings.productDeliveryCharge ?? 2)).toFixed(2));
        const unitPrice = Number(product.price.toFixed(2));
        const subtotal = Number((unitPrice * quantity).toFixed(2));
        const paidNow =
          paymentMode === 'delivery_only'
            ? deliveryCharge
            : Number((subtotal + deliveryCharge).toFixed(2));
        const dueOnDelivery = paymentMode === 'delivery_only' ? subtotal : 0;

        if (user.balance < paidNow) {
          return json({ error: `Insufficient USDT balance. Current: $${user.balance.toFixed(2)}, Required: $${paidNow.toFixed(2)}` }, 400);
        }

        user.balance = Number((user.balance - paidNow).toFixed(2));
        product.stock -= quantity;
        const nowMs = Date.now();
        const order: Order = {
          id: `ord-${nowMs}`,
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
        this.data.transactions.unshift({
          id: `tx-${nowMs}`,
          userId: user.id,
          type: 'purchase',
          amount: -paidNow,
          balanceAfter: user.balance,
          description: `Ordered "${product.title}" ×${quantity}${optSummary} — ${paymentLabel}${
            isSellerOrder ? ' (Escrow held pending seller confirmation)' : ' (Pending admin confirmation)'
          }`,
          status: 'completed',
          referenceId: order.id,
          createdAt: new Date(nowMs).toISOString()
        });
        if (!isSellerOrder) {
          this.syncUserVolumeVBadge(user);
        }
        this.save();
        this.emit('order_created', { order, user, product });
        return json({ success: true, order, updatedBalance: user.balance });
      }

      // VERIFIED SELLER MARKETPLACE & ESCROW ORDERS
      const resolveNativeSeller = (explicitId?: unknown) => {
        const headerId = String(headers['x-user-id'] || '').trim();
        const rawId = typeof explicitId === 'string' ? explicitId.trim() : '';
        if (headerId && rawId && headerId !== rawId) {
          throw new Error('Unauthorized: Seller identity mismatch.');
        }
        const effId = rawId || headerId;
        if (!effId) throw new Error('Authentication required.');
        const seller = this.getUserById(effId);
        if (!seller) throw new Error('User account not found.');
        if (seller.status !== 'active') throw new Error(`Account is ${seller.status}. Seller actions are disabled.`);
        if (!seller.isVerified) throw new Error('Only V-Badge verified accounts can sell products or manage seller orders.');
        return seller;
      };

      const sellerOrdersGetMatch = pathname.match(/^\/api\/seller\/orders\/([^/]+)$/);
      if (method === 'GET' && sellerOrdersGetMatch) {
        try {
          const seller = resolveNativeSeller(decodeURIComponent(sellerOrdersGetMatch[1]));
          const orders = this.data.orders
            .filter((o) => o.sellerId === seller.id)
            .map((o) => {
              if (o.productImage) return o;
              const matchedProd = this.data.products.find((p) => p.id === o.productId);
              return matchedProd?.image ? { ...o, productImage: matchedProd.image } : o;
            })
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          return json({ orders });
        } catch (err: any) {
          return json({ error: err.message || 'Forbidden' }, 403);
        }
      }

      if (method === 'POST' && pathname === '/api/seller/products') {
        try {
          const seller = resolveNativeSeller(body?.sellerId);
          const title = String(body?.title || '').trim().slice(0, 140);
          if (title.length < 2) return json({ error: 'Product title must be at least 2 characters.' }, 400);
          const price = Number(body?.price);
          if (!Number.isFinite(price) || price < 0.1) return json({ error: 'Product price must be at least $0.10 USDT.' }, 400);
          const safePrice = Number(price.toFixed(2));
          const rawOriginal = body?.originalPrice;
          const parsedOrig =
            rawOriginal !== undefined && rawOriginal !== null && String(rawOriginal).trim() !== '' && Number.isFinite(Number(rawOriginal))
              ? Number(Number(rawOriginal).toFixed(2))
              : undefined;
          const rawDelivery = body?.deliveryCharge;
          const hasCustomDeliv =
            rawDelivery !== undefined && rawDelivery !== null && String(rawDelivery).trim() !== '' && Number.isFinite(Number(rawDelivery)) && Number(rawDelivery) >= 0;
          const cleanOptions = Array.isArray(body?.customOptions)
            ? body.customOptions
                .map((g: any) => ({
                  name: String(g?.name || '').trim().slice(0, 40),
                  values: Array.isArray(g?.values)
                    ? Array.from(new Set(g.values.map((v: any) => String(v || '').trim().slice(0, 40)).filter(Boolean))).slice(0, 12)
                    : []
                }))
                .filter((g: any) => g.name && g.values.length > 0)
                .slice(0, 6)
            : [];
          const prod: Product = {
            id: `prod-${Date.now()}`,
            title,
            description: String(body?.description || '').trim().slice(0, 1200) || `${title} — Listed by verified seller ${seller.name}.`,
            category: String(body?.category || 'General').trim().slice(0, 60) || 'General',
            image: sanitizeProductImageUrl(body?.image),
            price: safePrice,
            ...(parsedOrig !== undefined && parsedOrig > safePrice ? { originalPrice: parsedOrig } : {}),
            ...(hasCustomDeliv ? { deliveryCharge: Number(Math.min(10000, Number(rawDelivery)).toFixed(2)) } : {}),
            ...(cleanOptions.length > 0 ? { customOptions: cleanOptions } : {}),
            ...(Array.isArray(body?.features)
              ? { features: body.features.map((f: any) => String(f || '').trim()).filter(Boolean).slice(0, 12) }
              : {}),
            stock: Math.max(0, Math.floor(Number(body?.stock ?? 10) || 0)),
            isAvailable: body?.isAvailable !== undefined ? Boolean(body.isAvailable) : true,
            sellerId: seller.id,
            sellerName: seller.name,
            sellerVerified: true,
            createdAt: new Date().toISOString()
          };
          this.data.products.unshift(prod);
          this.save();
          this.emit('product_updated', { action: 'add', product: prod });
          return json({ success: true, product: prod });
        } catch (err: any) {
          return json({ error: err.message || 'Could not add seller product' }, 403);
        }
      }

      const sellerProdMatch = pathname.match(/^\/api\/seller\/products\/([^/]+)$/);
      if (sellerProdMatch) {
        const id = decodeURIComponent(sellerProdMatch[1]);
        if (method === 'PUT') {
          try {
            const seller = resolveNativeSeller(body?.sellerId);
            const p = this.data.products.find((item) => item.id === id);
            if (!p) return json({ error: 'Product not found' }, 404);
            if (p.sellerId !== seller.id) return json({ error: 'Unauthorized: You can only edit your own listed products.' }, 403);
            const patch: any = { ...(body || {}) };
            delete patch.id;
            delete patch.sellerId;
            delete patch.sellerName;
            delete patch.sellerVerified;
            delete patch.createdAt;
            if (patch.title !== undefined) patch.title = String(patch.title).trim().slice(0, 140);
            if (patch.description !== undefined) patch.description = String(patch.description).trim().slice(0, 1200);
            if (patch.category !== undefined) patch.category = String(patch.category).trim().slice(0, 60);
            if (patch.image !== undefined) patch.image = sanitizeProductImageUrl(patch.image);
            const nextPrice = patch.price !== undefined ? Math.max(0.1, Number(Number(patch.price).toFixed(2)) || p.price) : p.price;
            patch.price = nextPrice;
            if (patch.originalPrice === null || patch.originalPrice === '') {
              delete patch.originalPrice;
              delete p.originalPrice;
            } else if (patch.originalPrice !== undefined) {
              const op = Number(patch.originalPrice);
              if (Number.isFinite(op) && op > nextPrice) patch.originalPrice = Number(op.toFixed(2));
              else { delete patch.originalPrice; delete p.originalPrice; }
            }
            if (patch.deliveryCharge === null || patch.deliveryCharge === '') {
              delete patch.deliveryCharge;
              delete p.deliveryCharge;
            } else if (patch.deliveryCharge !== undefined) {
              const dc = Number(patch.deliveryCharge);
              if (Number.isFinite(dc) && dc >= 0) patch.deliveryCharge = Number(Math.min(10000, dc).toFixed(2));
              else { delete patch.deliveryCharge; delete p.deliveryCharge; }
            }
            if (patch.customOptions !== undefined) {
              const cleanOptions = Array.isArray(patch.customOptions)
                ? patch.customOptions
                    .map((g: any) => ({
                      name: String(g?.name || '').trim().slice(0, 40),
                      values: Array.isArray(g?.values)
                        ? Array.from(new Set(g.values.map((v: any) => String(v || '').trim().slice(0, 40)).filter(Boolean))).slice(0, 12)
                        : []
                    }))
                    .filter((g: any) => g.name && g.values.length > 0)
                    .slice(0, 6)
                : [];
              if (cleanOptions.length > 0) patch.customOptions = cleanOptions;
              else { delete patch.customOptions; delete p.customOptions; }
            }
            if (patch.stock !== undefined) patch.stock = Math.max(0, Math.floor(Number(patch.stock) || 0));
            if (patch.isAvailable !== undefined) patch.isAvailable = Boolean(patch.isAvailable);
            Object.assign(p, patch);
            this.save();
            this.emit('product_updated', { action: 'update', product: p });
            return json({ success: true, product: p });
          } catch (err: any) {
            return json({ error: err.message || 'Could not update seller product' }, 403);
          }
        }
        if (method === 'DELETE') {
          try {
            const seller = resolveNativeSeller(body?.sellerId || urlObj.searchParams.get('sellerId'));
            const idx = this.data.products.findIndex((item) => item.id === id);
            if (idx === -1) return json({ error: 'Product not found' }, 404);
            if (this.data.products[idx].sellerId !== seller.id) {
              return json({ error: 'Unauthorized: You can only delete your own listed products.' }, 403);
            }
            this.data.products.splice(idx, 1);
            this.save();
            this.emit('product_updated', { action: 'delete', productId: id });
            return json({ success: true });
          } catch (err: any) {
            return json({ error: err.message || 'Could not delete seller product' }, 403);
          }
        }
      }

      const sellerOrderActionMatch = pathname.match(/^\/api\/seller\/orders\/([^/]+)\/action$/);
      if (method === 'POST' && sellerOrderActionMatch) {
        try {
          const seller = resolveNativeSeller(body?.sellerId);
          const orderId = decodeURIComponent(sellerOrderActionMatch[1]);
          const action = body?.action === 'cancel' ? 'cancel' : body?.action === 'complete' ? 'complete' : null;
          if (!action) return json({ error: 'Invalid action.' }, 400);
          const order = this.data.orders.find((o) => o.id === orderId);
          if (!order) return json({ error: 'Order not found.' }, 404);
          if (order.sellerId !== seller.id) {
            return json({ error: 'Unauthorized: You can only manage orders for your own products.' }, 403);
          }
          if (order.status !== 'processing') {
            return json({ error: `Order has already been ${order.status}.` }, 400);
          }
          const settlementAmount = Number((order.paidAmount ?? order.productPrice ?? 0).toFixed(2));
          const nowIso = new Date().toISOString();
          const buyer = this.getUserById(order.userId);
          if (action === 'complete') {
            order.status = 'completed';
            order.escrowStatus = 'released';
            order.settledAt = nowIso;
            if (settlementAmount > 0) {
              seller.balance = Number((seller.balance + settlementAmount).toFixed(2));
              seller.totalEarned = Number((seller.totalEarned + settlementAmount).toFixed(2));
              this.data.transactions.unshift({
                id: `tx-sell-${Date.now()}`,
                userId: seller.id,
                type: 'seller_payout',
                amount: settlementAmount,
                balanceAfter: seller.balance,
                description: `Seller Sale Completed: "${order.productTitle}" ×${order.quantity || 1} (+$${settlementAmount.toFixed(2)} USDT)`,
                status: 'completed',
                referenceId: order.id,
                createdAt: nowIso
              });
            }
            this.syncUserVolumeVBadge(seller);
            if (buyer) this.syncUserVolumeVBadge(buyer);
            this.save();
            this.emit('seller_order_updated', { action: 'complete', order, seller, buyerId: order.userId });
            return json({ success: true, order, seller, buyer });
          }
          order.status = 'cancelled';
          order.escrowStatus = 'refunded';
          order.settledAt = nowIso;
          const prod = this.data.products.find((p) => p.id === order.productId);
          if (prod) prod.stock += Math.max(1, Math.floor(Number(order.quantity || 1)));
          if (buyer && settlementAmount > 0) {
            buyer.balance = Number((buyer.balance + settlementAmount).toFixed(2));
            this.data.transactions.unshift({
              id: `tx-refnd-${Date.now()}`,
              userId: buyer.id,
              type: 'refund',
              amount: settlementAmount,
              balanceAfter: buyer.balance,
              description: `Order Cancelled & Refunded: "${order.productTitle}" (+$${settlementAmount.toFixed(2)} USDT)`,
              status: 'completed',
              referenceId: order.id,
              createdAt: nowIso
            });
          }
          this.save();
          this.emit('seller_order_updated', { action: 'cancel', order, seller, buyer, buyerId: order.userId });
          return json({ success: true, order, seller, buyer });
        } catch (err: any) {
          return json({ error: err.message || 'Seller order action failed' }, 403);
        }
      }

      // ORDERS DAILY CLAIM
      const orderClaimMatch = pathname.match(/^\/api\/orders\/([^/]+)\/claim$/);
      if (method === 'POST' && orderClaimMatch) {
        const orderId = decodeURIComponent(orderClaimMatch[1]);
        const userId = String(body?.userId || '').trim();
        const user = this.getUserById(userId);
        if (!user) return json({ error: 'User not found' }, 400);
        const order = this.data.orders.find((o) => o.id === orderId && o.userId === user.id);
        if (!order) return json({ error: 'Purchased product order not found' }, 400);
        const durationDays = order.durationDays || 30;
        const dailyReward = order.dailyRewardAmount || 0;
        if (dailyReward <= 0) return json({ error: 'No daily income configured.' }, 400);
        if ((order.daysClaimed || 0) >= durationDays) {
          return json({ error: `All ${durationDays} days already claimed.` }, 400);
        }
        const ONE_DAY_MS = 86400000;
        if (order.lastClaimedAt) {
          const elapsed = Date.now() - new Date(order.lastClaimedAt).getTime();
          if (elapsed < ONE_DAY_MS) {
            const remMins = Math.max(1, Math.ceil((ONE_DAY_MS - elapsed) / 60000));
            return json({ error: `Please wait ${Math.floor(remMins / 60)}h ${remMins % 60}m before claiming again.` }, 400);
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
          id: `clm-prod-${Date.now()}`,
          userId: user.id,
          taskId: order.id,
          taskTitle: claimTitle,
          rewardAmount: dailyReward,
          claimedAt: nowIso
        };
        this.data.claims.unshift(claimRecord);
        this.data.transactions.unshift({
          id: `tx-prodclm-${Date.now()}`,
          userId: user.id,
          type: 'reward_claim',
          amount: dailyReward,
          balanceAfter: user.balance,
          description: `Product Daily Income: ${claimTitle}`,
          status: 'completed',
          referenceId: order.id,
          createdAt: nowIso
        });
        const firstTaskBonus = this.awardFirstClaimReferralBonus(user, dailyReward, claimTitle, claimRecord.id);
        this.syncUserVolumeVBadge(user);
        this.save();
        this.emit('order_updated', { order, user });
        this.emit('reward_claimed', { user, claimRecord, firstTaskBonus });
        return json({
          success: true,
          order,
          reward: dailyReward,
          balance: user.balance,
          nextClaimAt: new Date(Date.now() + ONE_DAY_MS).toISOString(),
          firstTaskBonus
        });
      }

      const ordersUserMatch = pathname.match(/^\/api\/orders\/([^/]+)$/);
      if (method === 'GET' && ordersUserMatch) {
        return json({ orders: this.data.orders.filter((o) => o.userId === decodeURIComponent(ordersUserMatch[1])) });
      }

      // DEPOSITS
      if (method === 'POST' && pathname === '/api/deposits/submit') {
        const { userId, amount, txHash, network } = body || {};
        const user = this.getUserById(userId);
        if (!user) return json({ error: 'User not found' }, 400);
        if (user.status !== 'active') return json({ error: `Account is ${user.status}. Deposits not permitted.` }, 400);
        const numAmount = Number(amount);
        if (!Number.isFinite(numAmount) || numAmount <= 0) return json({ error: 'Invalid deposit amount' }, 400);
        const networks = this.data.settings.depositNetworks || DEFAULT_DEPOSIT_NETWORKS;
        const selected = network
          ? networks.find(
              (n) =>
                n.id.toLowerCase() === String(network).toLowerCase() ||
                n.shortLabel.toLowerCase() === String(network).toLowerCase()
            )
          : networks.find((n) => n.enabled) || networks[0];
        const min = selected?.minDeposit ?? this.data.settings.minDeposit ?? 10;
        const netLabel = selected?.shortLabel ?? 'USDT BEP-20';
        if (numAmount < min) return json({ error: `Minimum deposit on ${netLabel} is $${min} USDT.` }, 400);
        if (this.data.deposits.some((d) => d.txHash.toLowerCase() === String(txHash).trim().toLowerCase())) {
          return json({ error: 'This transaction hash has already been submitted.' }, 400);
        }
        const bdtRate = Math.max(1, Number(this.data.settings.bdtExchangeRate || 120));
        const amountBdt = Number((numAmount * bdtRate).toFixed(2));
        const deposit: DepositRequest = {
          id: `dep-${Date.now()}`,
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
          amount: numAmount,
          amountBdt,
          bdtRate,
          txHash: String(txHash).trim(),
          network: netLabel,
          walletAddress: selected?.walletAddress || this.data.settings.usdtBep20Address,
          status: 'pending',
          notes: `Submitted via ${netLabel} — $${numAmount.toFixed(2)} USDT (৳${amountBdt.toLocaleString()} BDT @ ৳${bdtRate}/$). Waiting for admin approval.`,
          createdAt: new Date().toISOString()
        };
        this.data.deposits.unshift(deposit);
        this.save();
        this.logAudit(
          'DEPOSIT_SUBMITTED',
          `Deposit of $${numAmount} (৳${amountBdt.toLocaleString()} BDT) ${netLabel} submitted by ${user.name} (${user.id})`
        );
        this.emit('deposit_submitted', deposit);
        return json({ success: true, deposit });
      }

      const depUserMatch = pathname.match(/^\/api\/deposits\/([^/]+)$/);
      if (method === 'GET' && depUserMatch) {
        return json({ deposits: this.data.deposits.filter((d) => d.userId === decodeURIComponent(depUserMatch[1])) });
      }

      // WITHDRAWALS (BDT Mobile Banking: bKash, Nagad, Rocket, Upay)
      if (method === 'POST' && pathname === '/api/withdrawals/submit') {
        const { userId, amount, toAddress, methodId } = body || {};
        const user = this.getUserById(userId);
        if (!user) return json({ error: 'User not found' }, 400);
        if (user.status !== 'active') return json({ error: `Account is ${user.status}. Withdrawals not permitted.` }, 400);
        if (this.data.settings.withdrawalsEnabled === false) {
          return json({ error: 'Withdrawals are currently turned off by Admin. Please try again later.' }, 400);
        }
        const methods = this.data.settings.withdrawalMethods || DEFAULT_WITHDRAWAL_METHODS;
        const requestedKey = String(methodId || '').trim().toUpperCase();
        const selectedMethod = methods.find(
          (m) => m.id.toUpperCase() === requestedKey || m.name.toUpperCase() === requestedKey
        );
        if (!selectedMethod) {
          return json({ error: 'Please select a valid Bangladeshi withdrawal method: bKash, Nagad, Rocket, or Upay.' }, 400);
        }
        if (!selectedMethod.enabled) {
          return json({ error: `${selectedMethod.name} withdrawals are currently turned off by Admin.` }, 400);
        }
        const numericBdt = Number(amount);
        const minBdt = Number(selectedMethod.minWithdrawal ?? this.data.settings.minWithdrawalBdt ?? 100);
        if (!Number.isFinite(numericBdt) || numericBdt < minBdt) {
          return json({ error: `Minimum withdrawal for ${selectedMethod.name} is ৳${minBdt} BDT.` }, 400);
        }
        const cleanNumber = String(toAddress || '').replace(/[\s-]/g, '').trim();
        const isValidBdNumber =
          selectedMethod.id === 'ROCKET'
            ? /^01[3-9]\d{8,9}$/.test(cleanNumber)
            : /^01[3-9]\d{8}$/.test(cleanNumber);
        if (!isValidBdNumber) {
          return json(
            {
              error:
                selectedMethod.id === 'ROCKET'
                  ? 'Please enter a valid 11 or 12-digit Bangladeshi Rocket number (e.g. 017XXXXXXXX).'
                  : `Please enter a valid 11-digit Bangladeshi ${selectedMethod.name} number (e.g. 017XXXXXXXX).`
            },
            400
          );
        }
        const bdtRate = Math.max(1, Number(this.data.settings.bdtExchangeRate || 120));
        const usdtAmount = Number((numericBdt / bdtRate).toFixed(2));
        if (usdtAmount <= 0) {
          return json({ error: 'Withdrawal amount is too small.' }, 400);
        }
        if (user.balance < usdtAmount) {
          return json(
            {
              error: `Insufficient balance. Needed: $${usdtAmount.toFixed(2)} USDT (৳${numericBdt.toFixed(2)} BDT). Current: $${user.balance.toFixed(2)} USDT.`
            },
            400
          );
        }
        const feePct = Number(selectedMethod.feePercent ?? this.data.settings.withdrawalFeePercent ?? 2.0);
        const roundedBdt = Number(numericBdt.toFixed(2));
        const feeBdt = Number(((roundedBdt * feePct) / 100).toFixed(2));
        const finalAmountBdt = Math.max(0, Number((roundedBdt - feeBdt).toFixed(2)));
        const feeUsdt = Number(((usdtAmount * feePct) / 100).toFixed(2));
        const finalUsdt = Math.max(0, Number((usdtAmount - feeUsdt).toFixed(2)));
        user.balance = Math.max(0, Number((user.balance - usdtAmount).toFixed(2)));
        const withdrawal: WithdrawalRequest = {
          id: `wth-${Date.now()}`,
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
        this.data.withdrawals.unshift(withdrawal);
        this.data.transactions.unshift({
          id: `tx-wth-${Date.now()}`,
          userId: user.id,
          type: 'withdrawal',
          amount: -usdtAmount,
          balanceAfter: user.balance,
          description: `${selectedMethod.name} withdrawal to ${cleanNumber} (৳${roundedBdt.toFixed(0)} BDT · Net ৳${finalAmountBdt.toFixed(2)} BDT)`,
          status: 'pending',
          referenceId: withdrawal.id,
          createdAt: new Date().toISOString()
        });
        this.save();
        this.logAudit(
          'WITHDRAWAL_REQUESTED',
          `User ${user.name} (${user.id}) requested ৳${roundedBdt.toFixed(2)} BDT ($${usdtAmount.toFixed(2)} USDT) via ${selectedMethod.name}`
        );
        this.emit('withdrawal_submitted', { withdrawal, user });
        return json({ success: true, withdrawal });
      }

      const wthUserMatch = pathname.match(/^\/api\/withdrawals\/([^/]+)$/);
      if (method === 'GET' && wthUserMatch) {
        return json({ withdrawals: this.data.withdrawals.filter((w) => w.userId === decodeURIComponent(wthUserMatch[1])) });
      }

      // REWARDS
      if (method === 'GET' && pathname === '/api/rewards/tasks') {
        const userId = urlObj.searchParams.get('userId') || '';
        return json({
          tasks: this.data.tasks,
          userClaims: userId ? this.data.claims.filter((c) => c.userId === userId) : []
        });
      }

      if (method === 'POST' && (pathname === '/api/rewards/claim' || pathname === '/api/daily-claim')) {
        const userId = String(body?.userId || '').trim();
        const taskId = pathname === '/api/daily-claim' ? 'daily-claim' : String(body?.taskId || 'daily-claim');
        const user = this.getUserById(userId);
        if (!user) return json({ error: 'User not found' }, 400);
        if (user.status !== 'active') return json({ error: `Account is ${user.status}. Claims are disabled.` }, 400);
        const task = this.data.tasks.find((t) => t.id === taskId);
        const reward = task ? task.rewardAmount : Number(this.data.settings.claimRewardAmount ?? 0.5);
        const title = task ? task.title : this.data.settings.dailyClaimTitle || 'Daily Claim Bonus';
        const cooldown = task ? task.cooldownMinutes : Number(this.data.settings.claimIntervalMinutes ?? 1440);

        if (cooldown === 0 && this.data.claims.some((c) => c.userId === user.id && c.taskId === taskId)) {
          return json({ error: 'You have already completed and claimed this one-time task.' }, 400);
        }
        if (cooldown > 0) {
          const recent = this.data.claims
            .filter((c) => c.userId === user.id && c.taskId === taskId)
            .sort((a, b) => new Date(b.claimedAt).getTime() - new Date(a.claimedAt).getTime())[0];
          if (recent) {
            const diffMin = (Date.now() - new Date(recent.claimedAt).getTime()) / 60000;
            if (diffMin < cooldown) {
              return json({ error: `Reward is on cooldown. Please wait ${Math.ceil(cooldown - diffMin)} more minute(s).` }, 400);
            }
          }
        }
        user.balance = Number((user.balance + reward).toFixed(2));
        user.totalEarned = Number((user.totalEarned + reward).toFixed(2));
        const claimRecord: ClaimHistoryItem = {
          id: `clm-${Date.now()}`,
          userId: user.id,
          taskId,
          taskTitle: title,
          rewardAmount: reward,
          claimedAt: new Date().toISOString()
        };
        this.data.claims.unshift(claimRecord);
        this.data.transactions.unshift({
          id: `tx-clm-${Date.now()}`,
          userId: user.id,
          type: 'reward_claim',
          amount: reward,
          balanceAfter: user.balance,
          description: `Claim: ${title}`,
          status: 'completed',
          referenceId: taskId,
          createdAt: new Date().toISOString()
        });
        const firstTaskBonus = this.awardFirstClaimReferralBonus(user, reward, title, claimRecord.id);
        this.syncUserVolumeVBadge(user);
        this.save();
        this.emit('reward_claimed', { user, claimRecord, firstTaskBonus });
        return json({
          success: true,
          reward,
          balance: user.balance,
          nextClaimAt: new Date(Date.now() + cooldown * 60000).toISOString(),
          firstTaskBonus
        });
      }

      // REFERRALS
      const refValidateMatch = pathname.match(/^\/api\/referrals\/validate\/([^/]+)$/);
      if (method === 'GET' && refValidateMatch) {
        const code = normalizeReferralCodeInput(decodeURIComponent(refValidateMatch[1]));
        const referrer = this.getUserByReferralCode(code);
        const tracking = referrer ? this.getReferralStats(referrer.id) : null;
        return json({
          valid: Boolean(referrer),
          referrerName: referrer ? referrer.name : null,
          referrerAvatar: referrer ? referrer.avatar : null,
          referrerVerified: referrer ? Boolean(referrer.isVerified) : false,
          referralCode: referrer ? referrer.referralCode : null,
          firstTaskBonusPercent: this.data.settings.firstTaskBonusPercent ?? 20,
          commissionPercent: this.data.settings.referralCommissionPercent ?? 10,
          appVersion: this.data.settings.appVersion || 'v2.5.0',
          apkDownloadUrl: resolveAbsoluteApkUrl(this.data.settings.apkDownloadUrl, this.data.settings.appVersion),
          apkReleaseNotes: this.data.settings.apkReleaseNotes,
          tracking
        });
      }

      if (method === 'POST' && pathname === '/api/referrals/track') {
        const eventType = body?.eventType === 'apk_download' ? 'apk_download' : 'click';
        const res = this.trackReferralEvent(String(body?.referralCode || ''), eventType, String(body?.source || 'landing'));
        return json({ success: true, ...res });
      }

      if (method === 'POST' && pathname === '/api/referrals/apply') {
        try {
          const userId = String(body?.userId || '').trim();
          const rawCode = String(body?.referralCode || body?.code || '').trim();
          if (!userId) return json({ error: 'Please sign in first to apply a referral code.' }, 400);
          const { referrer, user, referralRecord, stats } = this.applyReferralCode(userId, rawCode);
          return json({
            success: true,
            user,
            referrerName: referrer.name,
            referrerId: referrer.id,
            referralCode: referrer.referralCode,
            referralRecord,
            tracking: stats
          });
        } catch (err: any) {
          return json({ error: err?.message || 'Unable to apply referral code.' }, 400);
        }
      }

      const refUserMatch = pathname.match(/^\/api\/referrals\/([^/]+)$/);
      if (method === 'GET' && refUserMatch) {
        const user = this.getUserById(decodeURIComponent(refUserMatch[1]));
        if (!user) return json({ error: 'User not found' }, 404);
        const tracking = this.getReferralStats(user.id);
        const allHistory = this.getUserReferralsDedup(user.id);
        const rawLimit = Number(urlObj.searchParams.get('limit') ?? 100);
        const rawOffset = Number(urlObj.searchParams.get('offset') ?? 0);
        const safeLimit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(500, Math.floor(rawLimit)) : 100;
        const safeOffset = Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset) : 0;
        const page = allHistory.slice(safeOffset, safeOffset + safeLimit);
        return json({
          referralCode: user.referralCode,
          referralCount: tracking.totalSignups,
          totalRecords: tracking.totalSignups,
          hasMore: safeOffset + page.length < tracking.totalSignups,
          referralEarnings: user.referralEarnings || 0,
          commissionPercent: this.data.settings.referralCommissionPercent,
          firstTaskBonusPercent: this.data.settings.firstTaskBonusPercent ?? 20,
          tracking,
          history: page
        });
      }

      // TRANSACTIONS
      const txUserMatch = pathname.match(/^\/api\/transactions\/([^/]+)$/);
      if (method === 'GET' && txUserMatch) {
        return json({ transactions: this.data.transactions.filter((t) => t.userId === decodeURIComponent(txUserMatch[1])) });
      }

      // ADMIN ROUTES
      if (pathname.startsWith('/api/admin')) {
        const auth = this.checkAdminAuth(headers);
        if (!auth.ok) {
          return json({ error: auth.error }, auth.status);
        }

        if (method === 'POST' && pathname === '/api/admin/change-password') {
          const { currentPassword, newPassword } = body || {};
          if (!currentPassword || currentPassword !== this.data.adminPassword) {
            return json({ error: 'Current password is incorrect' }, 400);
          }
          const trimmed = String(newPassword || '').trim();
          if (trimmed.length < 6) return json({ error: 'New password must be at least 6 characters' }, 400);
          this.data.adminPassword = trimmed;
          const newToken = randomHexToken(24);
          this.data.adminTokens = [newToken];
          this.data.adminTokenOwners = auth.ownerId ? { [newToken]: auth.ownerId } : {};
          this.save();
          this.logAudit('ADMIN_PASSWORD_CHANGED', 'Administrator updated the Admin Panel access password');
          return json({ success: true, token: newToken, message: 'Admin password updated successfully!' });
        }

        if (method === 'GET' && pathname === '/api/admin/stats') {
          const pendingDeposits = this.data.deposits.filter((d) => d.status === 'pending');
          const pendingWithdrawals = this.data.withdrawals.filter((w) => w.status === 'pending');
          const adminOrders = this.data.orders.filter((o) => !o.sellerId);
          const pendingOrders = adminOrders.filter((o) => o.status === 'processing');
          const stats: AdminStats = {
            totalUsers: this.data.users.length,
            activeUsers: this.data.users.filter((u) => u.status === 'active').length,
            bannedUsers: this.data.users.filter((u) => u.status === 'banned').length,
            totalVolume: Number(
              this.data.deposits
                .filter((d) => d.status === 'approved')
                .reduce((sum, d) => sum + d.amount, 0)
                .toFixed(2)
            ),
            pendingDepositsCount: pendingDeposits.length,
            pendingDepositsAmount: Number(pendingDeposits.reduce((s, d) => s + d.amount, 0).toFixed(2)),
            pendingWithdrawalsCount: pendingWithdrawals.length,
            pendingWithdrawalsAmount: Number(pendingWithdrawals.reduce((s, w) => s + w.amount, 0).toFixed(2)),
            totalOrdersCount: adminOrders.length,
            pendingOrdersCount: pendingOrders.length,
            pendingOrdersAmount: Number(
              pendingOrders.reduce((s, o) => s + Number(o.paidAmount ?? o.productPrice ?? 0), 0).toFixed(2)
            ),
            totalProductsCount: this.data.products.filter((p) => !p.sellerId).length
          };
          return json({ stats });
        }

        if (method === 'GET' && pathname === '/api/admin/users') {
          return json({ users: this.data.users });
        }

        const userStatusMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/status$/);
        if (method === 'POST' && userStatusMatch) {
          const user = this.getUserById(decodeURIComponent(userStatusMatch[1]));
          if (!user) return json({ error: 'User not found' }, 400);
          user.status = body.status;
          if (body.reason !== undefined) user.banReason = body.reason;
          this.save();
          this.emit('user_status_changed', { userId: user.id, status: user.status, banReason: user.banReason });
          return json({ success: true, user });
        }

        if (method === 'POST' && pathname === '/api/admin/users/create-verified') {
          const { name, email, password, country, customUserId, isVerified } = body || {};
          const cleanName = String(name || '').trim().slice(0, 60);
          const cleanEmail = String(email || '').trim().toLowerCase();
          const rawPassword = typeof password === 'string' ? password : '';
          if (!cleanName || !cleanEmail || !cleanEmail.includes('@')) {
            return json({ error: 'Valid name and email are required.' }, 400);
          }
          if (rawPassword.length < 6) {
            return json({ error: 'Password must be at least 6 characters long.' }, 400);
          }
          if (this.getUserByEmail(cleanEmail)) {
            return json({ error: 'An account with this email already exists.' }, 400);
          }
          const user = this.createUser({
            name: cleanName,
            email: cleanEmail,
            password: rawPassword
          });
          if (customUserId && String(customUserId).trim()) {
            const normId = String(customUserId).trim().toUpperCase();
            if (/^[A-Z0-9][A-Z0-9-]{2,23}$/.test(normId) && !this.data.users.some((u) => u.id.toUpperCase() === normId && u.id !== user.id)) {
              const oldId = user.id;
              user.id = normId;
              this.data.transactions.forEach((t) => { if (t.userId === oldId) t.userId = normId; });
            }
          }
          if (country && String(country).trim()) {
            user.country = String(country).trim().toUpperCase().slice(0, 2);
          }
          user.isVerified = isVerified !== false;
          this.save();
          this.emit('user_registered', user);
          return json({ success: true, user });
        }

        const userVerifyMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/verify$/);
        if (method === 'POST' && userVerifyMatch) {
          const user = this.getUserById(decodeURIComponent(userVerifyMatch[1]));
          if (!user) return json({ error: 'User not found' }, 400);
          user.isVerified = Boolean(body.isVerified);
          this.save();
          this.emit('user_verified_changed', { userId: user.id, isVerified: user.isVerified, user });
          return json({ success: true, user });
        }

        const userIdUpdateMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/id$/);
        if (method === 'PUT' && userIdUpdateMatch) {
          const user = this.getUserById(decodeURIComponent(userIdUpdateMatch[1]));
          if (!user) return json({ error: 'User not found' }, 400);
          if (!user.isVerified) return json({ error: 'Only verified accounts can have their User ID edited.' }, 400);
          const newId = String(body?.newUserId || '').trim().toUpperCase();
          if (!/^[A-Z0-9][A-Z0-9-]{2,23}$/.test(newId)) {
            return json({ error: 'Please enter a valid User ID (e.g. CEG-VIP01).' }, 400);
          }
          const oldId = user.id;
          if (newId !== oldId) {
            if (this.data.users.some((u) => u.id.toUpperCase() === newId && u.id !== oldId)) {
              return json({ error: 'This User ID is already in use by another account.' }, 400);
            }
            user.id = newId;
            this.data.users.forEach((u) => { if (u.referredBy === oldId) u.referredBy = newId; });
            this.data.products.forEach((p) => { if (p.sellerId === oldId) p.sellerId = newId; });
            this.data.orders.forEach((o) => {
              if (o.userId === oldId) o.userId = newId;
              if (o.sellerId === oldId) o.sellerId = newId;
            });
            this.data.deposits.forEach((d) => { if (d.userId === oldId) d.userId = newId; });
            this.data.withdrawals.forEach((w) => { if (w.userId === oldId) w.userId = newId; });
            this.data.transactions.forEach((t) => { if (t.userId === oldId) t.userId = newId; });
            this.data.referrals.forEach((r) => {
              if (r.referrerId === oldId) r.referrerId = newId;
              if (r.referredUserId === oldId) r.referredUserId = newId;
            });
            this.data.claims.forEach((c) => { if (c.userId === oldId) c.userId = newId; });
            this.data.notificationLogs.forEach((n) => { if (n.userId === oldId) n.userId = newId; });
            Object.keys(this.data.adminTokenOwners).forEach((tok) => {
              if (this.data.adminTokenOwners[tok] === oldId) this.data.adminTokenOwners[tok] = newId;
            });
            this.save();
            this.emit('user_id_updated', { oldUserId: oldId, newUserId: newId, user });
          }
          return json({ success: true, oldUserId: oldId, newUserId: newId, user });
        }

        const userLedgerMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/ledger$/);
        if (method === 'GET' && userLedgerMatch) {
          const userId = decodeURIComponent(userLedgerMatch[1]);
          const user = this.getUserById(userId);
          if (!user) return json({ error: 'User not found' }, 404);
          return json({
            user,
            transactions: this.data.transactions.filter((t) => t.userId === user.id),
            deposits: this.data.deposits.filter((d) => d.userId === user.id),
            withdrawals: this.data.withdrawals.filter((w) => w.userId === user.id),
            orders: this.data.orders.filter((o) => o.userId === user.id && !o.sellerId),
            referrals: this.data.referrals.filter((r) => r.referrerId === user.id),
            claims: this.data.claims.filter((c) => c.userId === user.id)
          });
        }

        if (method === 'POST' && pathname === '/api/admin/products') {
          const price = Math.max(0.1, Number(Number(body.price || 0).toFixed(2)));
          const rawOriginal = body?.originalPrice;
          const parsedOriginal =
            rawOriginal !== undefined && rawOriginal !== null && String(rawOriginal).trim() !== '' && Number.isFinite(Number(rawOriginal))
              ? Number(Number(rawOriginal).toFixed(2))
              : undefined;
          const hasOriginalPrice = parsedOriginal !== undefined && parsedOriginal > price;
          const rawDelivery = body?.deliveryCharge;
          const hasCustomDelivery =
            rawDelivery !== undefined &&
            rawDelivery !== null &&
            String(rawDelivery).trim() !== '' &&
            Number.isFinite(Number(rawDelivery)) &&
            Number(rawDelivery) >= 0;
          const cleanOptions = Array.isArray(body?.customOptions)
            ? body.customOptions
                .map((g: any) => ({
                  name: String(g?.name || '').trim().slice(0, 40),
                  values: Array.isArray(g?.values)
                    ? Array.from(new Set(g.values.map((v: any) => String(v || '').trim().slice(0, 40)).filter(Boolean))).slice(0, 12)
                    : []
                }))
                .filter((g: any) => g.name && g.values.length > 0)
                .slice(0, 6)
            : [];
          const prod: Product = {
            ...body,
            title: String(body.title || 'Untitled Product').trim().slice(0, 140),
            description: String(body.description || '').trim().slice(0, 1200),
            category: String(body.category || 'General').trim().slice(0, 60),
            price,
            ...(hasOriginalPrice ? { originalPrice: parsedOriginal } : {}),
            ...(hasCustomDelivery ? { deliveryCharge: Number(Math.min(10000, Number(rawDelivery)).toFixed(2)) } : {}),
            ...(cleanOptions.length > 0 ? { customOptions: cleanOptions } : {}),
            stock: Math.max(0, Math.floor(Number(body.stock) || 0)),
            isAvailable: body.isAvailable !== undefined ? Boolean(body.isAvailable) : true,
            id: `prod-${Date.now()}`,
            createdAt: new Date().toISOString()
          };
          this.data.products.unshift(prod);
          this.save();
          this.emit('product_updated', { action: 'add', product: prod });
          return json({ success: true, product: prod });
        }

        const adminProdMatch = pathname.match(/^\/api\/admin\/products\/([^/]+)$/);
        if (adminProdMatch) {
          const id = decodeURIComponent(adminProdMatch[1]);
          if (method === 'PUT') {
            const p = this.data.products.find((item) => item.id === id);
            if (!p) return json({ error: 'Product not found' }, 400);
            const patch: any = { ...(body || {}) };
            const nextPrice =
              patch.price !== undefined ? Math.max(0.1, Number(Number(patch.price).toFixed(2)) || p.price) : p.price;
            patch.price = nextPrice;
            if (patch.originalPrice === null || patch.originalPrice === '') {
              delete patch.originalPrice;
              delete p.originalPrice;
            } else if (patch.originalPrice !== undefined) {
              const op = Number(patch.originalPrice);
              if (Number.isFinite(op) && op > nextPrice) {
                patch.originalPrice = Number(op.toFixed(2));
              } else {
                delete patch.originalPrice;
                delete p.originalPrice;
              }
            }
            if (patch.customOptions !== undefined) {
              const cleanOptions = Array.isArray(patch.customOptions)
                ? patch.customOptions
                    .map((g: any) => ({
                      name: String(g?.name || '').trim().slice(0, 40),
                      values: Array.isArray(g?.values)
                        ? Array.from(new Set(g.values.map((v: any) => String(v || '').trim().slice(0, 40)).filter(Boolean))).slice(0, 12)
                        : []
                    }))
                    .filter((g: any) => g.name && g.values.length > 0)
                    .slice(0, 6)
                : [];
              if (cleanOptions.length > 0) {
                patch.customOptions = cleanOptions;
              } else {
                delete patch.customOptions;
                delete p.customOptions;
              }
            }
            if (patch.deliveryCharge === null || patch.deliveryCharge === '') {
              delete patch.deliveryCharge;
              delete p.deliveryCharge;
            } else if (patch.deliveryCharge !== undefined) {
              const dc = Number(patch.deliveryCharge);
              if (Number.isFinite(dc) && dc >= 0) {
                patch.deliveryCharge = Number(Math.min(10000, dc).toFixed(2));
              } else {
                delete patch.deliveryCharge;
                delete p.deliveryCharge;
              }
            }
            Object.assign(p, patch);
            this.save();
            this.emit('product_updated', { action: 'update', product: p });
            return json({ success: true, product: p });
          }
          if (method === 'DELETE') {
            const idx = this.data.products.findIndex((item) => item.id === id);
            if (idx >= 0) this.data.products.splice(idx, 1);
            this.save();
            this.emit('product_updated', { action: 'delete', productId: id });
            return json({ success: idx >= 0 });
          }
        }

        const adminCmtMatch = pathname.match(/^\/api\/admin\/product-comments\/([^/]+)$/);
        if (method === 'DELETE' && adminCmtMatch) {
          const cid = decodeURIComponent(adminCmtMatch[1]);
          const list = Array.isArray(this.data.productComments) ? this.data.productComments : [];
          const idx = list.findIndex((c) => c.id === cid);
          if (idx >= 0) {
            const removed = list.splice(idx, 1)[0];
            this.save();
            this.emit('product_comment_deleted', { commentId: removed.id, productId: removed.productId });
          }
          return json({ success: idx >= 0 });
        }

        if (method === 'GET' && pathname === '/api/admin/orders') {
          const orders = this.data.orders
            .filter((o) => !o.sellerId)
            .map((o) => {
              if (o.productImage) return o;
              const prod = this.data.products.find((p) => p.id === o.productId);
              return prod?.image ? { ...o, productImage: prod.image } : o;
            })
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          return json({ orders });
        }

        const adminOrderActionMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)\/action$/);
        if (method === 'POST' && adminOrderActionMatch) {
          const orderId = decodeURIComponent(adminOrderActionMatch[1]);
          const action = body?.action === 'cancel' ? 'cancel' : body?.action === 'complete' ? 'complete' : null;
          if (!action) return json({ error: 'Valid action ("complete" or "cancel") is required.' }, 400);
          const order = this.data.orders.find((o) => o.id === orderId);
          if (!order) return json({ error: 'Order not found.' }, 404);
          if (order.sellerId) return json({ error: 'Verified seller orders are managed by the verified seller.' }, 403);
          if (order.status === 'cancelled') return json({ error: 'Order has already been cancelled and refunded.' }, 400);

          const nowIso = new Date().toISOString();
          const buyer = this.getUserById(order.userId);
          const settlementAmount = Number((order.paidAmount ?? order.productPrice ?? 0).toFixed(2));
          const prod = this.data.products.find((p) => p.id === order.productId);
          const enriched = order.productImage ? order : prod?.image ? { ...order, productImage: prod.image } : order;

          if (action === 'complete') {
            if (order.status === 'completed') return json({ error: 'Order is already marked as successful.' }, 400);
            order.status = 'completed';
            enriched.status = 'completed';
            order.settledAt = nowIso;
            enriched.settledAt = nowIso;
            if (buyer) this.syncUserVolumeVBadge(buyer);
            this.save();
            this.logAudit('ADMIN_ORDER_COMPLETED', `Admin marked order #${order.id} ("${order.productTitle}") as successful`);
            this.emit('order_updated', { action: 'complete', order: enriched, buyer, buyerId: order.userId });
            return json({ success: true, order: enriched, buyer });
          }

          const alreadyRefunded = this.data.transactions.some((t) => t.type === 'refund' && t.referenceId === order.id);
          order.status = 'cancelled';
          enriched.status = 'cancelled';
          order.settledAt = nowIso;
          enriched.settledAt = nowIso;
          if (prod) {
            prod.stock += Math.max(1, Math.floor(Number(order.quantity || 1)));
          }
          if (buyer && settlementAmount > 0 && !alreadyRefunded) {
            buyer.balance = Number((buyer.balance + settlementAmount).toFixed(2));
            this.data.transactions.unshift({
              id: `tx-refnd-${Date.now()}`,
              userId: buyer.id,
              type: 'refund',
              amount: settlementAmount,
              balanceAfter: buyer.balance,
              description: `Order Cancelled & Refunded by Admin: "${order.productTitle}" (+$${settlementAmount.toFixed(2)} USDT)`,
              status: 'completed',
              referenceId: order.id,
              createdAt: nowIso
            });
          }
          this.save();
          this.logAudit('ADMIN_ORDER_CANCELLED', `Admin cancelled order #${order.id} ("${order.productTitle}") — refunded $${settlementAmount.toFixed(2)} USDT`);
          this.emit('order_updated', { action: 'cancel', order: enriched, buyer, buyerId: order.userId });
          return json({ success: true, order: enriched, buyer });
        }

        if (method === 'GET' && pathname === '/api/admin/deposits') {
          return json({ deposits: this.data.deposits });
        }

        const depApproveMatch = pathname.match(/^\/api\/admin\/deposits\/([^/]+)\/approve$/);
        if (method === 'POST' && depApproveMatch) {
          const dep = this.data.deposits.find((d) => d.id === decodeURIComponent(depApproveMatch[1]));
          if (!dep) return json({ error: 'Deposit not found' }, 400);
          if (dep.status !== 'pending') {
            return json(
              {
                error: `Deposit is already ${dep.status}`,
                alreadyProcessed: true,
                currentStatus: dep.status,
                deposit: dep,
                user: this.getUserById(dep.userId)
              },
              409
            );
          }
          const user = this.getUserById(dep.userId);
          if (!user) return json({ error: 'User not found' }, 400);
          const bdtRate = Math.max(1, Number(dep.bdtRate || this.data.settings.bdtExchangeRate || 120));
          const amountBdt = Number((dep.amount * bdtRate).toFixed(2));
          dep.bdtRate = dep.bdtRate || bdtRate;
          dep.amountBdt = dep.amountBdt ?? amountBdt;
          dep.status = 'approved';
          dep.processedAt = new Date().toISOString();
          if (body?.notes) dep.notes = body.notes;
          user.balance = Number((user.balance + dep.amount).toFixed(2));
          user.totalDeposited = Number((user.totalDeposited + dep.amount).toFixed(2));
          const tx: Transaction = {
            id: `tx-dep-${Date.now()}`,
            userId: user.id,
            type: 'deposit',
            amount: dep.amount,
            balanceAfter: user.balance,
            description: `Deposit Approved: $${dep.amount} USDT (৳${amountBdt.toLocaleString()} BDT · ${dep.network || 'USDT BEP-20'})`,
            status: 'completed',
            referenceId: dep.id,
            createdAt: new Date().toISOString()
          };
          this.data.transactions.unshift(tx);
          this.syncUserVolumeVBadge(user);
          this.save();
          this.emit('deposit_updated', { deposit: dep, user });
          this.addNotification(tx, user);
          return json({ success: true, deposit: dep, user });
        }

        const depRejectMatch = pathname.match(/^\/api\/admin\/deposits\/([^/]+)\/reject$/);
        if (method === 'POST' && depRejectMatch) {
          const dep = this.data.deposits.find((d) => d.id === decodeURIComponent(depRejectMatch[1]));
          if (!dep) return json({ error: 'Deposit not found' }, 400);
          if (dep.status !== 'pending') {
            return json(
              {
                error: `Deposit is already ${dep.status}`,
                alreadyProcessed: true,
                currentStatus: dep.status,
                deposit: dep,
                user: this.getUserById(dep.userId)
              },
              409
            );
          }
          dep.status = 'rejected';
          dep.processedAt = new Date().toISOString();
          dep.notes = body?.reason || 'Rejected by Admin.';
          this.save();
          const user = this.getUserById(dep.userId);
          this.emit('deposit_updated', { deposit: dep, user });
          return json({ success: true, deposit: dep, user });
        }

        if (method === 'GET' && pathname === '/api/admin/withdrawals') {
          return json({ withdrawals: this.data.withdrawals });
        }

        const wthApproveMatch = pathname.match(/^\/api\/admin\/withdrawals\/([^/]+)\/approve$/);
        if (method === 'POST' && wthApproveMatch) {
          const wth = this.data.withdrawals.find((w) => w.id === decodeURIComponent(wthApproveMatch[1]));
          if (!wth) return json({ error: 'Withdrawal not found' }, 400);
          if (wth.status !== 'pending') {
            return json(
              {
                error: `Withdrawal is already ${wth.status}`,
                alreadyProcessed: true,
                currentStatus: wth.status,
                withdrawal: wth,
                user: this.getUserById(wth.userId)
              },
              409
            );
          }
          const user = this.getUserById(wth.userId);
          if (!user) return json({ error: 'User not found' }, 400);
          wth.status = 'approved';
          wth.processedAt = new Date().toISOString();
          const isBep20 =
            wth.methodId === 'BEP20' || String(wth.network || '').toUpperCase().includes('BEP-20');
          const prefixMap: Record<string, string> = {
            BKASH: 'BKS',
            NAGAD: 'NGD',
            ROCKET: 'RKT',
            UPAY: 'UPY'
          };
          const trxPrefix = prefixMap[String(wth.methodId || '').toUpperCase()] || 'PAY';
          wth.txHash = body?.txHash || (isBep20 ? `0x${randomHexToken(32)}` : `${trxPrefix}-${Date.now().toString(36).toUpperCase()}`);
          wth.notes =
            body?.notes ||
            (isBep20
              ? 'Processed and transferred on BEP-20.'
              : `Sent ৳${Number(wth.finalAmountBdt ?? 0).toFixed(2)} BDT via ${wth.network} to ${wth.toAddress}.`);
          user.totalWithdrawn = Number((user.totalWithdrawn + wth.amount).toFixed(2));
          let tx = this.data.transactions.find((t) => t.referenceId === wth.id);
          if (tx) {
            tx.status = 'completed';
          } else {
            tx = {
              id: `tx-wth-${Date.now()}`,
              userId: user.id,
              type: 'withdrawal',
              amount: -wth.amount,
              balanceAfter: user.balance,
              description: `Withdrawal completed to ${wth.toAddress}`,
              status: 'completed',
              referenceId: wth.id,
              createdAt: new Date().toISOString()
            };
            this.data.transactions.unshift(tx);
          }
          this.syncUserVolumeVBadge(user);
          this.save();
          this.emit('withdrawal_updated', { withdrawal: wth, user });
          this.addNotification(tx, user);
          return json({ success: true, withdrawal: wth, user });
        }

        const wthRejectMatch = pathname.match(/^\/api\/admin\/withdrawals\/([^/]+)\/reject$/);
        if (method === 'POST' && wthRejectMatch) {
          const wth = this.data.withdrawals.find((w) => w.id === decodeURIComponent(wthRejectMatch[1]));
          if (!wth) return json({ error: 'Withdrawal not found' }, 400);
          if (wth.status !== 'pending') {
            return json(
              {
                error: `Withdrawal is already ${wth.status}`,
                alreadyProcessed: true,
                currentStatus: wth.status,
                withdrawal: wth,
                user: this.getUserById(wth.userId)
              },
              409
            );
          }
          const user = this.getUserById(wth.userId);
          if (!user) return json({ error: 'User not found' }, 400);
          user.balance = Number((user.balance + wth.amount).toFixed(2));
          wth.status = 'rejected';
          wth.processedAt = new Date().toISOString();
          wth.notes = body?.reason || 'Rejected by Admin. Balance refunded.';
          const tx = this.data.transactions.find((t) => t.referenceId === wth.id);
          if (tx) tx.status = 'rejected';
          this.data.transactions.unshift({
            id: `tx-ref-${Date.now()}`,
            userId: user.id,
            type: 'reward_claim',
            amount: wth.amount,
            balanceAfter: user.balance,
            description: `Refund: Withdrawal ${wth.id} rejected`,
            status: 'completed',
            referenceId: wth.id,
            createdAt: new Date().toISOString()
          });
          this.save();
          this.emit('withdrawal_updated', { withdrawal: wth, user });
          return json({ success: true, withdrawal: wth, user });
        }

        if (method === 'GET' && pathname === '/api/admin/transactions') {
          return json({ transactions: this.data.transactions });
        }

        if (pathname === '/api/admin/settings') {
          if (method === 'GET') return json({ settings: this.data.settings });
          if (method === 'POST') {
            const merged = { ...this.data.settings, ...(body || {}) };
            if (body?.withdrawalsEnabled !== undefined) {
              merged.withdrawalsEnabled = Boolean(body.withdrawalsEnabled);
            }
            if (body?.bdtExchangeRate !== undefined && Number.isFinite(Number(body.bdtExchangeRate))) {
              merged.bdtExchangeRate = Math.max(1, Math.min(10000, Number(body.bdtExchangeRate)));
            }
            if (body?.minWithdrawalBdt !== undefined && Number.isFinite(Number(body.minWithdrawalBdt))) {
              merged.minWithdrawalBdt = Math.max(1, Number(body.minWithdrawalBdt));
              merged.minWithdrawal = merged.minWithdrawalBdt;
            } else if (body?.minWithdrawal !== undefined && Number.isFinite(Number(body.minWithdrawal))) {
              merged.minWithdrawal = Math.max(1, Number(body.minWithdrawal));
              merged.minWithdrawalBdt = merged.minWithdrawal;
            }
            if (body?.withdrawalFeePercent !== undefined && Number.isFinite(Number(body.withdrawalFeePercent))) {
              merged.withdrawalFeePercent = Math.max(0, Math.min(50, Number(body.withdrawalFeePercent)));
            }
            if (body?.productDeliveryCharge !== undefined && Number.isFinite(Number(body.productDeliveryCharge))) {
              merged.productDeliveryCharge = Number(Math.max(0, Math.min(10000, Number(body.productDeliveryCharge))).toFixed(2));
            }
            if (Array.isArray(body?.withdrawalMethods)) {
              merged.withdrawalMethods = normalizeBdWithdrawalMethods(
                body.withdrawalMethods,
                merged.minWithdrawalBdt ?? 100,
                merged.withdrawalFeePercent ?? 2.0
              );
            }
            if (body?.companyInfo) {
              const rawLicenses = Array.isArray(body.companyInfo.licenses) ? body.companyInfo.licenses : [];
              const cleanLicenses: CompanyLicenseDocument[] = rawLicenses
                .slice(0, 20)
                .filter((d: any) => typeof d?.imageUrl === 'string' && d.imageUrl.trim())
                .map((d: any, idx: number) => ({
                  id: String(d.id || `lic-${Date.now()}-${idx}`),
                  title: String(d.title || 'Company License Document').trim().slice(0, 120),
                  documentNumber: d.documentNumber ? String(d.documentNumber).trim().slice(0, 80) : undefined,
                  issuingAuthority: d.issuingAuthority ? String(d.issuingAuthority).trim().slice(0, 120) : undefined,
                  imageUrl: String(d.imageUrl).trim(),
                  uploadedAt: String(d.uploadedAt || new Date().toISOString())
                }));
              merged.companyInfo = {
                ...(this.data.settings.companyInfo || { companyName: 'CryptoEarnGo Global Technologies Ltd.', licenses: [] }),
                ...body.companyInfo,
                licenses: cleanLicenses
              } as CompanyProfileInfo;
            }
            merged.apkDownloadUrl = resolveAbsoluteApkUrl(merged.apkDownloadUrl, merged.appVersion);
            this.data.settings = merged;
            this.save();
            this.emit('settings_updated', this.data.settings);
            return json({ success: true, settings: this.data.settings });
          }
        }

        if (method === 'POST' && pathname === '/api/admin/deposit-markets') {
          const clean = this.sanitizeDepositNetwork(body);
          const current = [...(this.data.settings.depositNetworks || [])];
          if (current.some((m) => m.id.toUpperCase() === clean.id.toUpperCase())) {
            return json({ error: `Market "${clean.id}" already exists.` }, 400);
          }
          this.data.settings = {
            ...this.data.settings,
            depositNetworks: [...current, clean]
          };
          this.save();
          this.emit('settings_updated', this.data.settings);
          return json({ success: true, settings: this.data.settings });
        }

        const marketMatch = pathname.match(/^\/api\/admin\/deposit-markets\/([^/]+)$/);
        if (marketMatch) {
          const targetId = decodeURIComponent(marketMatch[1]).toUpperCase();
          const current = [...(this.data.settings.depositNetworks || [])];
          const idx = current.findIndex((m) => m.id.toUpperCase() === targetId);
          if (idx === -1) return json({ error: `Market not found: ${targetId}` }, 400);
          if (method === 'PUT') {
            current[idx] = this.sanitizeDepositNetwork({ ...current[idx], ...(body || {}), id: current[idx].id });
            this.data.settings = { ...this.data.settings, depositNetworks: current };
            this.save();
            this.emit('settings_updated', this.data.settings);
            return json({ success: true, settings: this.data.settings });
          }
          if (method === 'DELETE') {
            this.data.settings = {
              ...this.data.settings,
              depositNetworks: current.filter((m) => m.id.toUpperCase() !== targetId)
            };
            this.save();
            this.emit('settings_updated', this.data.settings);
            return json({ success: true, settings: this.data.settings });
          }
        }

        const wthMethodMatch = pathname.match(/^\/api\/admin\/withdrawal-methods\/([^/]+)$/);
        if (method === 'PUT' && wthMethodMatch) {
          const targetId = decodeURIComponent(wthMethodMatch[1]).toUpperCase();
          const current = [...normalizeBdWithdrawalMethods(this.data.settings.withdrawalMethods, this.data.settings.minWithdrawalBdt ?? 100, this.data.settings.withdrawalFeePercent ?? 2.0)];
          const idx = current.findIndex((m) => m.id.toUpperCase() === targetId);
          if (idx === -1) return json({ error: `Withdrawal method not found: ${targetId}` }, 400);
          const nextMin = Number(body?.minWithdrawal ?? current[idx].minWithdrawal);
          const nextFee = Number(body?.feePercent ?? current[idx].feePercent);
          if (!Number.isFinite(nextMin) || nextMin < 1 || nextMin > 10000000) {
            return json({ error: `Minimum withdrawal must be between ৳1 and ৳10,000,000 BDT.` }, 400);
          }
          if (!Number.isFinite(nextFee) || nextFee < 0 || nextFee > 50) {
            return json({ error: `Transaction charge must be between 0% and 50%.` }, 400);
          }
          current[idx] = {
            ...current[idx],
            ...(body || {}),
            id: current[idx].id,
            enabled: body?.enabled !== undefined ? Boolean(body.enabled) : current[idx].enabled,
            minWithdrawal: Number(nextMin.toFixed(2)),
            feePercent: Number(nextFee.toFixed(2))
          };
          this.data.settings = { ...this.data.settings, withdrawalMethods: current };
          this.save();
          this.emit('settings_updated', this.data.settings);
          return json({ success: true, settings: this.data.settings });
        }

        if (pathname === '/api/admin/banners') {
          if (method === 'GET') return json({ banners: this.data.banners });
          if (method === 'POST') {
            if (!Array.isArray(body?.banners)) {
              return json({ error: 'Valid banners array is required.' }, 400);
            }
            this.data.banners = body.banners.slice(0, 30).map((b: any, idx: number) => ({
              id: String(b?.id || `ban-${Date.now()}-${idx}`).trim().slice(0, 64),
              title: String(b?.title || 'Special Promotion').trim().slice(0, 120) || 'Special Promotion',
              subtitle: String(b?.subtitle || '').trim().slice(0, 240),
              imageUrl: String(b?.imageUrl || '').trim() || '/assets/aistudio/1796299865391_c76d086f.jpg',
              badge: b?.badge ? String(b.badge).trim().slice(0, 40) : undefined,
              linkUrl: b?.linkUrl ? String(b.linkUrl).trim().slice(0, 300) : '/earn'
            }));
            this.save();
            this.emit('content_updated', { banners: this.data.banners });
            return json({ success: true, banners: this.data.banners });
          }
        }

        if (pathname === '/api/admin/videos') {
          if (method === 'GET') return json({ videos: this.data.videoBanners });
          if (method === 'POST') {
            if (!Array.isArray(body?.videos)) {
              return json({ error: 'Valid videos array is required.' }, 400);
            }
            this.data.videoBanners = body.videos.slice(0, 30).map((v: any, idx: number) => ({
              id: String(v?.id || `vid-${Date.now()}-${idx}`).trim().slice(0, 64),
              title: String(v?.title || 'Video Guide').trim().slice(0, 120) || 'Video Guide',
              description: String(v?.description || '').trim().slice(0, 300),
              videoUrl: String(v?.videoUrl || '').trim().slice(0, 1000),
              thumbnail: String(v?.thumbnail || '').trim() || '/assets/aistudio/1796299890357_ba019587.jpg',
              duration: String(v?.duration || '1:30').trim().slice(0, 20)
            }));
            this.save();
            this.emit('content_updated', { videoBanners: this.data.videoBanners });
            return json({ success: true, videos: this.data.videoBanners });
          }
        }

        if (method === 'GET' && pathname === '/api/admin/audit-logs') {
          return json({ logs: this.data.auditLogs });
        }

        if (method === 'GET' && pathname === '/api/admin/notifications') {
          return json({
            logs: this.data.notificationLogs,
            providers: { pushWebhookConfigured: false, fcmConfigured: false, webPushReady: true },
            webhookPath: '/api/webhooks/push-notifications'
          });
        }

        if (method === 'POST' && pathname === '/api/admin/reset-demo') {
          return json({ success: true, message: 'Database state healthy' });
        }
      }

      return json({ error: `Endpoint not found: ${method} ${pathname}` }, 404);
    } catch (err: any) {
      return json({ error: err?.message || 'Request failed' }, 400);
    }
  }
}

let singletonEngine: NativeBackendEngine | null = null;

export function getNativeBackend(): NativeBackendEngine {
  if (!singletonEngine) {
    singletonEngine = new NativeBackendEngine();
  }
  return singletonEngine;
}

export function handleNativeApiRequest(path: string, init?: RequestInit): Promise<Response> {
  return getNativeBackend().handle(path, init);
}
