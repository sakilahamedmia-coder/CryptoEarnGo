import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../context/AppContext';
import {
  DepositNetworkConfig,
  WithdrawalMethodConfig,
  PaymentMethodBadge,
  DepositRequest,
  WithdrawalRequest,
  Transaction
} from '../../types';
import {
  CreditCard,
  ArrowDownToLine,
  ArrowUpFromLine,
  Settings,
  ExternalLink,
  Save,
  Network,
  Plus,
  Trash2,
  Power,
  X,
  Copy,
  Check,
  Search,
  Wallet,
  ShoppingBag,
  User as UserIcon,
  Phone,
  MapPin,
  FileText,
  Package,
  Truck,
  Mail,
  ZoomIn,
  CheckCircle,
  XCircle,
  Activity
} from 'lucide-react';
import { DepositMarketLogo, DEPOSIT_LOGO_PRESETS } from '../DepositMarketLogo';
import { PaymentMethodSvg } from '../PaymentMethodLogos';
import { resolveProductImage } from '../../utils/productImages';

async function copyTextReliably(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function formatFullDepositTx(dep: DepositRequest, defaultRate: number): string {
  const rate = dep.bdtRate || defaultRate;
  const amountBdt = dep.amountBdt ?? Number((dep.amount * rate).toFixed(2));
  return [
    `Deposit Transaction ID: ${dep.id}`,
    `Status: ${dep.status.toUpperCase()}`,
    `Method / Network: ${dep.network || 'USDT BEP-20'}`,
    `User: ${dep.userName} (${dep.userId})`,
    dep.userEmail ? `Email: ${dep.userEmail}` : '',
    `Amount USDT: $${dep.amount.toFixed(2)} USDT`,
    `Amount BDT: ৳${amountBdt.toLocaleString()} BDT (@ ৳${rate}/$)`,
    `Receiving Account / Wallet: ${dep.walletAddress || 'N/A'}`,
    `Submitted TrxID / TxHash: ${dep.txHash}`,
    `Requested At: ${new Date(dep.createdAt).toLocaleString()}`,
    dep.processedAt ? `Processed At: ${new Date(dep.processedAt).toLocaleString()}` : '',
    dep.notes ? `Notes: ${dep.notes}` : ''
  ]
    .filter(Boolean)
    .join('\n');
}

function formatFullWithdrawalTx(wth: WithdrawalRequest, defaultRate: number): string {
  const rate = wth.bdtRate || defaultRate;
  const isBdt = wth.currency === 'BDT' || typeof wth.amountBdt === 'number';
  const grossBdt = wth.amountBdt ?? Number((wth.amount * rate).toFixed(2));
  const feeBdt = wth.feeBdt ?? Number((wth.fee * rate).toFixed(2));
  const netBdt = wth.finalAmountBdt ?? Number((wth.finalAmount * rate).toFixed(2));
  const feePct = wth.feePercent ?? (wth.amount > 0 ? Number(((wth.fee / wth.amount) * 100).toFixed(1)) : 0);

  return [
    `Withdrawal Transaction ID: ${wth.id}`,
    `Status: ${wth.status.toUpperCase()}`,
    `Payout Method / Network: ${wth.network || wth.methodId || 'USDT'}`,
    `Currency: ${isBdt ? 'BDT' : 'USDT'} (Rate: ৳${rate}/$)`,
    `User: ${wth.userName} (${wth.userId})`,
    wth.userEmail ? `Email: ${wth.userEmail}` : '',
    `Recipient Account / Address: ${wth.toAddress}`,
    `Gross Amount: $${wth.amount.toFixed(2)} USDT / ৳${grossBdt.toLocaleString()} BDT`,
    `Fee / Charge (${feePct}%): $${wth.fee.toFixed(2)} USDT / ৳${feeBdt.toLocaleString()} BDT`,
    `Net Payout: $${wth.finalAmount.toFixed(2)} USDT / ৳${netBdt.toLocaleString()} BDT`,
    `Payout TrxID / TxHash: ${wth.txHash || 'Pending Settlement'}`,
    `Requested At: ${new Date(wth.createdAt).toLocaleString()}`,
    wth.processedAt ? `Processed At: ${new Date(wth.processedAt).toLocaleString()}` : '',
    wth.notes ? `Notes: ${wth.notes}` : ''
  ]
    .filter(Boolean)
    .join('\n');
}

const DEFAULT_ADMIN_DEPOSIT_NETWORKS: DepositNetworkConfig[] = [
  {
    id: 'BEP20',
    code: 'BSC (BEP20)',
    name: 'BNB Smart Chain (BEP20)',
    shortLabel: 'USDT BEP-20',
    walletAddress: '0x71C8A3297a760bF1c0678F45a1fA723c3B08bF49',
    minDeposit: 10,
    estimatedTime: '~2 min',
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
    walletAddress: '0x71C8A3297a760bF1c0678F45a1fA723c3B08bF49',
    minDeposit: 5,
    estimatedTime: '~3 min',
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
    walletAddress: '0x71C8A3297a760bF1c0678F45a1fA723c3B08bF49',
    minDeposit: 20,
    estimatedTime: '~5 min',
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

const DEFAULT_ADMIN_BD_WITHDRAWAL_METHODS: WithdrawalMethodConfig[] = [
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

function resolveBdMethodBadge(methodIdOrNetwork?: string): PaymentMethodBadge {
  const key = String(methodIdOrNetwork || '').trim().toLowerCase();
  if (key.includes('bkash')) return 'bkash';
  if (key.includes('nagad')) return 'nagad';
  if (key.includes('rocket')) return 'rocket';
  if (key.includes('upay')) return 'upay';
  return 'crypto';
}

function getExplorerUrl(networkName: string | undefined, txHash: string): string {
  const lower = (networkName || '').toLowerCase();
  if (lower.includes('trc')) return `https://tronscan.org/#/transaction/${txHash}`;
  if (lower.includes('sol')) return `https://solscan.io/tx/${txHash}`;
  if (lower.includes('polygon') || lower.includes('matic')) return `https://polygonscan.com/tx/${txHash}`;
  if (lower.includes('erc') || lower.includes('eth')) return `https://etherscan.io/tx/${txHash}`;
  return `https://bscscan.com/tx/${txHash}`;
}

interface AdminFinancialsProps {
  initialTab?: 'deposits' | 'withdrawals' | 'orders' | 'transactions' | 'settings';
  tabTrigger?: number;
  ordersOnly?: boolean;
}

export const AdminFinancials: React.FC<AdminFinancialsProps> = ({
  initialTab,
  tabTrigger,
  ordersOnly = false
}) => {
  const {
    allDeposits,
    allWithdrawals,
    allOrders,
    allTransactions,
    allUsers,
    products,
    settings,
    approveDeposit,
    rejectDeposit,
    approveWithdrawal,
    rejectWithdrawal,
    resolveAdminOrder,
    updateSettings,
    addDepositMarket,
    updateDepositMarket,
    deleteDepositMarket,
    updateWithdrawalMethod,
    addToast
  } = useApp();

  const [activeTab, setActiveTab] = useState<'deposits' | 'withdrawals' | 'orders' | 'transactions' | 'settings'>(
    ordersOnly ? 'orders' : initialTab || 'deposits'
  );

  useEffect(() => {
    if (ordersOnly) {
      setActiveTab('orders');
    } else if (tabTrigger && initialTab) {
      setActiveTab(initialTab);
    }
  }, [tabTrigger, initialTab, ordersOnly]);

  // Form states for system financial settings
  const [walletAddress, setWalletAddress] = useState(settings?.usdtBep20Address || '');
  const [minDeposit, setMinDeposit] = useState(settings?.minDeposit?.toString() || '10');
  const [withdrawalsEnabled, setWithdrawalsEnabled] = useState<boolean>(settings?.withdrawalsEnabled !== false);
  const [bdtExchangeRate, setBdtExchangeRate] = useState(settings?.bdtExchangeRate?.toString() || '120');
  const [minWithdrawal, setMinWithdrawal] = useState(
    (settings?.minWithdrawalBdt ?? settings?.minWithdrawal ?? 100).toString()
  );
  const [feePercent, setFeePercent] = useState(settings?.withdrawalFeePercent?.toString() || '2.0');
  const [referralPercent, setReferralPercent] = useState(settings?.referralCommissionPercent?.toString() || '10');
  const [firstTaskBonusPercent, setFirstTaskBonusPercent] = useState(settings?.firstTaskBonusPercent?.toString() || '20');
  const [productDeliveryCharge, setProductDeliveryCharge] = useState(
    settings?.productDeliveryCharge !== undefined ? settings.productDeliveryCharge.toString() : '2'
  );
  const [depositNetworks, setDepositNetworks] = useState<DepositNetworkConfig[]>(
    Array.isArray(settings?.depositNetworks)
      ? settings.depositNetworks
      : DEFAULT_ADMIN_DEPOSIT_NETWORKS
  );
  const [withdrawalMethods, setWithdrawalMethods] = useState<WithdrawalMethodConfig[]>(
    Array.isArray(settings?.withdrawalMethods) &&
      settings.withdrawalMethods.some((m) => ['BKASH', 'NAGAD', 'ROCKET', 'UPAY'].includes(m.id.toUpperCase()))
      ? settings.withdrawalMethods
      : DEFAULT_ADMIN_BD_WITHDRAWAL_METHODS
  );
  const [savingWthMethodId, setSavingWthMethodId] = useState<string | null>(null);
  const [isTogglingMasterWithdrawals, setIsTogglingMasterWithdrawals] = useState<boolean>(false);

  // Add New Market Form State
  const [showAddMarketForm, setShowAddMarketForm] = useState(false);
  const [newMarketLogoKey, setNewMarketLogoKey] = useState('binance');
  const [newMarketId, setNewMarketId] = useState('BINANCE_PAY');
  const [newMarketCode, setNewMarketCode] = useState('Binance Pay');
  const [newMarketName, setNewMarketName] = useState('Binance Pay (UID / Pay ID)');
  const [newMarketShortLabel, setNewMarketShortLabel] = useState('Binance Pay');
  const [newMarketAddress, setNewMarketAddress] = useState('');
  const [newMarketMinDeposit, setNewMarketMinDeposit] = useState('5');
  const [newMarketEstimatedTime, setNewMarketEstimatedTime] = useState('Instant (~30 sec)');
  const [newMarketConfirmations, setNewMarketConfirmations] = useState('Instant Internal Transfer');
  const [newMarketFeeLabel, setNewMarketFeeLabel] = useState('0 USDT');
  const [newMarketExplorerBase, setNewMarketExplorerBase] = useState('https://www.binance.com/');
  const [isAddingMarket, setIsAddingMarket] = useState(false);
  const [savingMarketId, setSavingMarketId] = useState<string | null>(null);
  const [confirmDeleteMarketId, setConfirmDeleteMarketId] = useState<string | null>(null);

  // Withdrawal address copy & filter states
  const [copiedAddressKey, setCopiedAddressKey] = useState<string | null>(null);
  const [withdrawalAddressSearch, setWithdrawalAddressSearch] = useState('');
  const [withdrawalAddressStatus, setWithdrawalAddressStatus] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [depositQueueStatus, setDepositQueueStatus] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [withdrawalQueueStatus, setWithdrawalQueueStatus] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | 'completed' | 'processing' | 'cancelled'>('all');
  const [orderPaymentFilter, setOrderPaymentFilter] = useState<'all' | 'full' | 'delivery_only'>('all');
  const [txSearch, setTxSearch] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<'all' | Transaction['type']>('all');
  const [txStatusFilter, setTxStatusFilter] = useState<'all' | Transaction['status']>('all');
  const [copiedOrderKey, setCopiedOrderKey] = useState<string | null>(null);
  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null);
  const [previewOrderImage, setPreviewOrderImage] = useState<{
    image: string;
    title: string;
    orderId: string;
  } | null>(null);
  const [failedOrderImgIds, setFailedOrderImgIds] = useState<Record<string, boolean>>({});

  const handleAdminOrderAction = async (orderId: string, action: 'complete' | 'cancel') => {
    setProcessingOrderId(orderId);
    try {
      await resolveAdminOrder(orderId, action);
    } finally {
      setProcessingOrderId((prev) => (prev === orderId ? null : prev));
    }
  };

  useEffect(() => {
    if (settings) {
      setWalletAddress(settings.usdtBep20Address || '');
      setMinDeposit(settings.minDeposit?.toString() || '10');
      setWithdrawalsEnabled(settings.withdrawalsEnabled !== false);
      setBdtExchangeRate(settings.bdtExchangeRate?.toString() || '120');
      setMinWithdrawal((settings.minWithdrawalBdt ?? settings.minWithdrawal ?? 100).toString());
      setFeePercent(settings.withdrawalFeePercent?.toString() || '2.0');
      setReferralPercent(settings.referralCommissionPercent?.toString() || '10');
      setFirstTaskBonusPercent(settings.firstTaskBonusPercent?.toString() || '20');
      if (settings.productDeliveryCharge !== undefined) {
        setProductDeliveryCharge(settings.productDeliveryCharge.toString());
      }
      if (Array.isArray(settings.depositNetworks)) {
        setDepositNetworks(settings.depositNetworks);
      }
      if (
        Array.isArray(settings.withdrawalMethods) &&
        settings.withdrawalMethods.some((m) => ['BKASH', 'NAGAD', 'ROCKET', 'UPAY'].includes(m.id.toUpperCase()))
      ) {
        setWithdrawalMethods(settings.withdrawalMethods);
      } else {
        setWithdrawalMethods(DEFAULT_ADMIN_BD_WITHDRAWAL_METHODS);
      }
    }
  }, [settings]);

  const handleCopyWithdrawalAddress = async (key: string, address: string) => {
    const ok = await copyTextReliably(address);
    if (ok) {
      setCopiedAddressKey(key);
      addToast('User withdrawal address copied to clipboard!', 'success');
      setTimeout(() => setCopiedAddressKey((prev) => (prev === key ? null : prev)), 2000);
    } else {
      addToast('Unable to copy automatically. Please copy manually.', 'warning');
    }
  };

  const handleCopyOrderField = async (key: string, value: string, label: string) => {
    if (!value) return;
    const ok = await copyTextReliably(value);
    if (ok) {
      setCopiedOrderKey(key);
      addToast(`${label} copied!`, 'success');
      setTimeout(() => setCopiedOrderKey((prev) => (prev === key ? null : prev)), 2000);
    } else {
      addToast(`Unable to copy ${label}.`, 'warning');
    }
  };

  // Modal / reject note states
  const [rejectDepId, setRejectDepId] = useState<string | null>(null);
  const [rejectDepReason, setRejectDepReason] = useState('Invalid transaction hash or zero blockchain confirmations');

  const [approveWthId, setApproveWthId] = useState<string | null>(null);
  const [customTxHash, setCustomTxHash] = useState('');

  const [rejectWthId, setRejectWthId] = useState<string | null>(null);
  const [rejectWthReason, setRejectWthReason] = useState('Suspicious multi-account activity');

  const [processingDepIds, setProcessingDepIds] = useState<Record<string, boolean>>({});
  const [processingWthIds, setProcessingWthIds] = useState<Record<string, boolean>>({});
  const [isSubmittingModal, setIsSubmittingModal] = useState(false);

  const handleQuickApproveDeposit = async (depId: string, notes: string) => {
    if (processingDepIds[depId]) return;
    setProcessingDepIds((prev) => ({ ...prev, [depId]: true }));
    try {
      await approveDeposit(depId, notes);
    } finally {
      setProcessingDepIds((prev) => {
        const next = { ...prev };
        delete next[depId];
        return next;
      });
    }
  };

  const updateNetworkRow = (id: string, patch: Partial<DepositNetworkConfig>) => {
    setDepositNetworks((prev) =>
      prev.map((net) => (net.id === id ? { ...net, ...patch } : net))
    );
  };

  const applyNewMarketPreset = (presetKey: string) => {
    const preset = DEPOSIT_LOGO_PRESETS.find((p) => p.key === presetKey);
    if (!preset) return;
    setNewMarketLogoKey(preset.key);
    setNewMarketId(preset.defaultId);
    setNewMarketCode(preset.defaultCode);
    setNewMarketName(preset.defaultName);
    setNewMarketShortLabel(preset.defaultShortLabel);
    setNewMarketMinDeposit(String(preset.defaultMinDeposit));
    setNewMarketEstimatedTime(preset.defaultEstimatedTime);
    setNewMarketConfirmations(preset.defaultConfirmations);
    setNewMarketFeeLabel(preset.defaultFeeLabel);
    setNewMarketExplorerBase(preset.defaultExplorerTxBase);
  };

  const handleAddNewMarket = async () => {
    if (!newMarketId.trim() || !newMarketName.trim()) {
      addToast('Market ID and name are required.', 'error');
      return;
    }
    if (!newMarketAddress.trim() || newMarketAddress.trim().length < 4) {
      addToast('Please enter a deposit address or account number for the market.', 'error');
      return;
    }
    setIsAddingMarket(true);
    const ok = await addDepositMarket({
      id: newMarketId.trim().toUpperCase(),
      code: newMarketCode.trim() || newMarketId.trim().toUpperCase(),
      name: newMarketName.trim(),
      shortLabel: newMarketShortLabel.trim() || newMarketCode.trim() || newMarketId.trim(),
      logoKey: newMarketLogoKey,
      walletAddress: newMarketAddress.trim(),
      minDeposit: Math.max(0.1, parseFloat(newMarketMinDeposit) || 5),
      estimatedTime: newMarketEstimatedTime.trim() || '~2 min',
      confirmations: newMarketConfirmations.trim() || '1 Confirmation',
      feeLabel: newMarketFeeLabel.trim() || '0 USDT',
      explorerTxBase: newMarketExplorerBase.trim() || 'https://bscscan.com/tx/',
      enabled: true
    });
    setIsAddingMarket(false);
    if (ok) {
      setNewMarketAddress('');
      setShowAddMarketForm(false);
    }
  };

  const handleSaveSingleMarket = async (net: DepositNetworkConfig) => {
    setSavingMarketId(net.id);
    const addr = net.id === 'BEP20' ? walletAddress.trim() : net.walletAddress.trim();
    const minDep = net.id === 'BEP20' ? (parseFloat(minDeposit) || net.minDeposit) : net.minDeposit;
    await updateDepositMarket(net.id, {
      code: net.code,
      name: net.name,
      shortLabel: net.shortLabel,
      logoKey: net.logoKey,
      walletAddress: addr,
      minDeposit: minDep,
      estimatedTime: net.estimatedTime,
      confirmations: net.confirmations,
      feeLabel: net.feeLabel,
      enabled: net.enabled
    });
    setSavingMarketId(null);
  };

  const handleToggleMarketEnabled = async (net: DepositNetworkConfig) => {
    setSavingMarketId(net.id);
    await updateDepositMarket(net.id, { enabled: !net.enabled });
    setSavingMarketId(null);
  };

  const handleDeleteMarket = async (marketId: string) => {
    setSavingMarketId(marketId);
    const ok = await deleteDepositMarket(marketId);
    setSavingMarketId(null);
    if (ok) {
      setConfirmDeleteMarketId(null);
    }
  };

  const updateWithdrawalMethodRow = (id: string, patch: Partial<WithdrawalMethodConfig>) => {
    setWithdrawalMethods((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...patch } : m))
    );
  };

  const handleToggleMasterWithdrawals = async () => {
    setIsTogglingMasterWithdrawals(true);
    const nextEnabled = !withdrawalsEnabled;
    const ok = await updateSettings({ withdrawalsEnabled: nextEnabled });
    if (ok) {
      setWithdrawalsEnabled(nextEnabled);
    }
    setIsTogglingMasterWithdrawals(false);
  };

  const handleToggleWithdrawalMethodEnabled = async (method: WithdrawalMethodConfig) => {
    setSavingWthMethodId(method.id);
    await updateWithdrawalMethod(method.id, { enabled: !method.enabled });
    setSavingWthMethodId(null);
  };

  const handleSaveSingleWithdrawalMethod = async (method: WithdrawalMethodConfig) => {
    setSavingWthMethodId(method.id);
    await updateWithdrawalMethod(method.id, {
      minWithdrawal: Math.max(1, Number(method.minWithdrawal) || 100),
      feePercent: Math.max(0, Math.min(50, Number(method.feePercent) || 0)),
      estimatedTime: method.estimatedTime,
      enabled: method.enabled
    });
    setSavingWthMethodId(null);
  };

  const handleApplyChargeAndMinToAll = async () => {
    const nextFee = Math.max(0, Math.min(50, parseFloat(feePercent) || 0));
    const nextMin = Math.max(1, parseFloat(minWithdrawal) || 100);
    const updatedMethods = withdrawalMethods.map((m) => ({
      ...m,
      feePercent: Number(nextFee.toFixed(2)),
      minWithdrawal: Number(nextMin.toFixed(2))
    }));
    setWithdrawalMethods(updatedMethods);
    await updateSettings({
      withdrawalFeePercent: nextFee,
      minWithdrawalBdt: nextMin,
      minWithdrawal: nextMin,
      withdrawalMethods: updatedMethods
    });
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const syncedNetworks = depositNetworks.map((net) =>
      net.id === 'BEP20'
        ? {
            ...net,
            walletAddress: walletAddress.trim() || net.walletAddress,
            minDeposit: parseFloat(minDeposit) || net.minDeposit
          }
        : net
    );
    const minBdtNum = Math.max(1, parseFloat(minWithdrawal) || 100);
    const feeNum = Math.max(0, Math.min(50, parseFloat(feePercent) || 0));
    const rateNum = Math.max(1, parseFloat(bdtExchangeRate) || 120);
    await updateSettings({
      usdtBep20Address: walletAddress.trim(),
      minDeposit: parseFloat(minDeposit) || 10,
      depositNetworks: syncedNetworks,
      withdrawalsEnabled,
      bdtExchangeRate: rateNum,
      minWithdrawalBdt: minBdtNum,
      minWithdrawal: minBdtNum,
      withdrawalFeePercent: feeNum,
      withdrawalMethods,
      referralCommissionPercent: parseFloat(referralPercent) || 10,
      firstTaskBonusPercent: parseFloat(firstTaskBonusPercent) || 20,
      productDeliveryCharge: Math.max(0, Number((parseFloat(productDeliveryCharge) || 0).toFixed(2)))
    });
  };

  const handleConfirmRejectDeposit = async () => {
    if (!rejectDepId || isSubmittingModal) return;
    setIsSubmittingModal(true);
    setProcessingDepIds((prev) => ({ ...prev, [rejectDepId]: true }));
    try {
      const ok = await rejectDeposit(rejectDepId, rejectDepReason);
      if (ok) {
        setRejectDepId(null);
      }
    } finally {
      setProcessingDepIds((prev) => {
        const next = { ...prev };
        if (rejectDepId) delete next[rejectDepId];
        return next;
      });
      setIsSubmittingModal(false);
    }
  };

  const handleConfirmApproveWithdrawal = async () => {
    if (!approveWthId || isSubmittingModal) return;
    setIsSubmittingModal(true);
    setProcessingWthIds((prev) => ({ ...prev, [approveWthId]: true }));
    try {
      const ok = await approveWithdrawal(approveWthId, customTxHash.trim() || undefined);
      if (ok) {
        setApproveWthId(null);
        setCustomTxHash('');
      }
    } finally {
      setProcessingWthIds((prev) => {
        const next = { ...prev };
        if (approveWthId) delete next[approveWthId];
        return next;
      });
      setIsSubmittingModal(false);
    }
  };

  const handleConfirmRejectWithdrawal = async () => {
    if (!rejectWthId || isSubmittingModal) return;
    setIsSubmittingModal(true);
    setProcessingWthIds((prev) => ({ ...prev, [rejectWthId]: true }));
    try {
      const ok = await rejectWithdrawal(rejectWthId, rejectWthReason);
      if (ok) {
        setRejectWthId(null);
      }
    } finally {
      setProcessingWthIds((prev) => {
        const next = { ...prev };
        if (rejectWthId) delete next[rejectWthId];
        return next;
      });
      setIsSubmittingModal(false);
    }
  };

  const byPendingThenNewest = <T extends { status: string; createdAt: string }>(a: T, b: T) => {
    if (a.status === 'pending' && b.status !== 'pending') return -1;
    if (a.status !== 'pending' && b.status === 'pending') return 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  };

  const pendingDeposits = [...allDeposits]
    .filter((d) => d.status === 'pending')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const pendingWithdrawals = [...allWithdrawals]
    .filter((w) => w.status === 'pending')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const filteredDeposits = [...allDeposits]
    .filter((d) => depositQueueStatus === 'all' || d.status === depositQueueStatus)
    .sort(byPendingThenNewest);

  const filteredWithdrawals = [...allWithdrawals]
    .filter((w) => withdrawalQueueStatus === 'all' || w.status === withdrawalQueueStatus)
    .sort(byPendingThenNewest);

  const selectedApproveWithdrawal = approveWthId
    ? allWithdrawals.find((w) => w.id === approveWthId) || null
    : null;

  const filteredWithdrawalAddresses = [...allWithdrawals]
    .filter((w) => {
      const matchesStatus =
        withdrawalAddressStatus === 'all' || w.status === withdrawalAddressStatus;
      const term = withdrawalAddressSearch.trim().toLowerCase();
      const matchesSearch =
        !term ||
        w.userId.toLowerCase().includes(term) ||
        w.userName.toLowerCase().includes(term) ||
        w.toAddress.toLowerCase().includes(term) ||
        String(w.network || '').toLowerCase().includes(term) ||
        w.id.toLowerCase().includes(term);
      return matchesStatus && matchesSearch;
    })
    .sort(byPendingThenNewest);

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center space-x-2">
            {ordersOnly ? (
              <Package className="w-6 h-6 text-cyan-400" />
            ) : (
              <CreditCard className="w-6 h-6 text-emerald-400" />
            )}
            <span>{ordersOnly ? 'Customer Order History' : 'Financials & Blockchain Gateway'}</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {ordersOnly
              ? 'Full customer order records with product photo, delivery charge vs full payment breakdown, and 1-tap copy for every customer field.'
              : 'Validate BEP-20 transaction hashes, approve withdrawals, and manage global deposit wallet addresses.'}
          </p>
        </div>

        {/* Tab switch */}
        {!ordersOnly && (
          <div className="flex flex-wrap bg-slate-900 p-1 rounded-xl border border-slate-800 self-start sm:self-auto gap-1">
            <button
              onClick={() => setActiveTab('deposits')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center space-x-1.5 ${
                activeTab === 'deposits'
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
              <span>Deposits ({pendingDeposits.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('withdrawals')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center space-x-1.5 ${
                activeTab === 'withdrawals'
                  ? 'bg-emerald-500 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ArrowUpFromLine className="w-3.5 h-3.5" />
              <span>Withdrawals ({pendingWithdrawals.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('orders')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center space-x-1.5 ${
                activeTab === 'orders'
                  ? 'bg-cyan-500 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Orders ({allOrders.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('transactions')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center space-x-1.5 ${
                activeTab === 'transactions'
                  ? 'bg-purple-500 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Transactions ({allTransactions.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('settings')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center space-x-1.5 ${
                activeTab === 'settings'
                  ? 'bg-slate-700 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Markets &amp; Rules</span>
            </button>
          </div>
        )}
      </div>

      {/* 1. DEPOSITS QUEUE & HISTORY */}
      {activeTab === 'deposits' && (
        <div className="space-y-4">
          {pendingDeposits.length > 0 && (
            <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xl">
              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div className="flex items-center space-x-2">
                  <ArrowDownToLine className="w-4 h-4 text-amber-400" />
                  <h2 className="text-xs font-black text-white uppercase tracking-wider">
                    Pending Deposits ({pendingDeposits.length}) — Payment Method &amp; Logo Queue
                  </h2>
                </div>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 tabular-nums">
                  Instant Sync
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pendingDeposits.map((dep) => {
                  const defaultRate = Math.max(1, Number(settings?.bdtExchangeRate || 120));
                  const rate = dep.bdtRate || defaultRate;
                  const depBdt = dep.amountBdt ?? Number((dep.amount * rate).toFixed(2));
                  const methodLabel = dep.network || 'USDT BEP-20';
                  const fullDepTx = formatFullDepositTx(dep, defaultRate);
                  const isHashCopied = copiedAddressKey === `pending-dep-hash-${dep.id}`;
                  const isFullCopied = copiedAddressKey === `pending-dep-full-${dep.id}`;
                  return (
                    <div
                      key={`pending-dep-${dep.id}`}
                      className="rounded-xl bg-slate-950 border border-slate-800 p-3.5 space-y-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center space-x-2.5 min-w-0">
                          <DepositMarketLogo network={dep.network} className="w-10 h-10 rounded-xl shrink-0" />
                          <div className="min-w-0">
                            <div className="flex items-center flex-wrap gap-1.5">
                              <span className="font-black text-emerald-400 text-sm tabular-nums">
                                +${dep.amount.toFixed(2)} USDT
                              </span>
                              <span className="text-[11px] font-bold text-cyan-300 tabular-nums">
                                (৳{depBdt.toLocaleString()} BDT)
                              </span>
                            </div>
                            <div className="flex items-center flex-wrap gap-1.5 mt-0.5">
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-amber-300">
                                {methodLabel}
                              </span>
                              <span className="text-[11px] text-slate-400 truncate">
                                {dep.userName} ({dep.userId}) · <span className="font-mono text-cyan-400">{dep.id}</span>
                              </span>
                            </div>
                          </div>
                        </div>
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 uppercase shrink-0">
                          pending
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-xl p-2">
                        <span className="font-mono text-[11px] text-slate-200 break-all select-all leading-snug">
                          TrxID / TxHash: {dep.txHash}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyOrderField(`pending-dep-hash-${dep.id}`, dep.txHash, 'Deposit TrxID / TxHash')}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-black flex items-center space-x-1 shrink-0 whitespace-nowrap transition-colors ${
                            copiedOrderKey === `pending-dep-hash-${dep.id}` || isHashCopied
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                          }`}
                        >
                          {copiedOrderKey === `pending-dep-hash-${dep.id}` ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedOrderKey === `pending-dep-hash-${dep.id}` ? 'Copied' : 'Copy TrxID'}</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-slate-500">
                            {new Date(dep.createdAt).toLocaleString()}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyOrderField(`pending-dep-full-${dep.id}`, fullDepTx, 'Full Deposit Transaction')}
                            className={`whitespace-nowrap px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center space-x-1 border transition-colors ${
                              copiedOrderKey === `pending-dep-full-${dep.id}` || isFullCopied
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                : 'bg-slate-900 hover:bg-slate-800 text-cyan-300 border-slate-700'
                            }`}
                          >
                            {copiedOrderKey === `pending-dep-full-${dep.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedOrderKey === `pending-dep-full-${dep.id}` ? 'Copied Full Tx' : 'Copy Full Tx'}</span>
                          </button>
                        </div>
                        <div className="flex items-center space-x-1.5">
                          <button
                            type="button"
                            disabled={Boolean(processingDepIds[dep.id])}
                            onClick={() => setRejectDepId(dep.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-xs font-bold border border-rose-500/30 disabled:opacity-50"
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(processingDepIds[dep.id])}
                            onClick={() => handleQuickApproveDeposit(dep.id, `Verified (${methodLabel})`)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black shadow-md disabled:opacity-50"
                          >
                            {processingDepIds[dep.id] ? 'Processing...' : `Approve (${methodLabel})`}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            <div className="p-4 border-b border-slate-800 bg-slate-950/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="flex items-center justify-between sm:justify-start gap-3">
                <h2 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-2">
                  <span>Multi-Network Deposits Ledger &amp; Approval Queue</span>
                </h2>
                <span className="text-xs text-amber-400 font-bold tabular-nums">
                  {pendingDeposits.length} pending
                </span>
              </div>

              <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 self-start sm:self-auto overflow-x-auto">
                {(['all', 'pending', 'approved', 'rejected'] as const).map((statusKey) => (
                  <button
                    key={statusKey}
                    type="button"
                    onClick={() => setDepositQueueStatus(statusKey)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize transition-all whitespace-nowrap ${
                      depositQueueStatus === statusKey
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {statusKey === 'pending' ? `Pending (${pendingDeposits.length})` : statusKey}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950/80 text-[11px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Amount &amp; Payment Method</th>
                    <th className="py-3 px-4">Submitted TxHash (TxID)</th>
                    <th className="py-3 px-4">Date &amp; Time</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredDeposits.map((dep) => {
                    const defaultRate = Math.max(1, Number(settings?.bdtExchangeRate || 120));
                    const fullDepTx = formatFullDepositTx(dep, defaultRate);
                    return (
                    <tr key={dep.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-white">{dep.userName}</div>
                        <div className="text-[10px] text-slate-400">{dep.userEmail}</div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-mono text-amber-400 font-bold">
                            {dep.userId}
                          </span>
                          <span className="text-[10px] font-mono text-cyan-400">
                            {dep.id}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 tabular-nums">
                        <div className="flex items-center space-x-2.5">
                          <DepositMarketLogo network={dep.network} className="w-7 h-7 rounded-lg shrink-0" />
                          <div>
                            <div className="font-black text-emerald-400 text-sm">
                              +${dep.amount.toFixed(2)} USDT
                            </div>
                            <div className="text-[11px] font-bold text-cyan-300">
                              ৳{(
                                dep.amountBdt ??
                                Number((dep.amount * defaultRate).toFixed(2))
                              ).toLocaleString()} BDT
                              <span className="text-[9px] text-slate-400 font-normal ml-1">
                                (@ ৳{dep.bdtRate || defaultRate}/$)
                              </span>
                            </div>
                            <div className="text-[10px] font-bold text-amber-300 mt-0.5">
                              {dep.network || 'USDT BEP-20'}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-mono text-[11px] text-slate-300">
                        <div className="flex items-center space-x-2 bg-slate-950 px-2 py-1 rounded border border-slate-800 max-w-xs">
                          <span className="truncate select-all">{dep.txHash}</span>
                          <button
                            type="button"
                            onClick={() => handleCopyOrderField(`row-dep-hash-${dep.id}`, dep.txHash, 'Deposit TrxID / TxHash')}
                            className={`shrink-0 whitespace-nowrap px-2 py-0.5 rounded font-sans text-[10px] font-bold flex items-center space-x-1 transition-colors ${
                              copiedOrderKey === `row-dep-hash-${dep.id}`
                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                : 'bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700'
                            }`}
                            title="Copy TrxID / TxHash"
                          >
                            {copiedOrderKey === `row-dep-hash-${dep.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedOrderKey === `row-dep-hash-${dep.id}` ? 'Copied' : 'Copy'}</span>
                          </button>
                          {!['bkash', 'nagad', 'rocket', 'upay', 'binance'].some((k) =>
                            String(dep.network || '').toLowerCase().includes(k)
                          ) && (
                            <a
                              href={getExplorerUrl(dep.network, dep.txHash)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-amber-400 hover:text-amber-300 shrink-0"
                              title="Verify on Explorer"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-slate-400 text-[11px]">
                        {new Date(dep.createdAt).toLocaleString()}
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase ${
                            dep.status === 'approved'
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              : dep.status === 'pending'
                              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                              : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                          }`}
                        >
                          {dep.status}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyOrderField(`row-dep-full-${dep.id}`, fullDepTx, 'Full Deposit Transaction')}
                            className={`whitespace-nowrap px-2 py-1 rounded-lg text-[10px] font-bold flex items-center space-x-1 border transition-colors ${
                              copiedOrderKey === `row-dep-full-${dep.id}`
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                : 'bg-slate-950 hover:bg-slate-800 text-cyan-300 border-slate-700'
                            }`}
                            title="Copy Full Deposit Transaction"
                          >
                            {copiedOrderKey === `row-dep-full-${dep.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedOrderKey === `row-dep-full-${dep.id}` ? 'Copied Tx' : 'Copy Full Tx'}</span>
                          </button>

                          {dep.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                disabled={Boolean(processingDepIds[dep.id])}
                                onClick={() => setRejectDepId(dep.id)}
                                className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-xs font-bold border border-rose-500/30 disabled:opacity-50"
                              >
                                Reject
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(processingDepIds[dep.id])}
                                onClick={() => handleQuickApproveDeposit(dep.id, `Verified (${dep.network || 'USDT'})`)}
                                className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black shadow-md disabled:opacity-50"
                              >
                                {processingDepIds[dep.id] ? 'Processing...' : 'Approve'}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                  })}
                  {filteredDeposits.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                        No deposit records match the selected status filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 2. WITHDRAWALS QUEUE & ADDRESS COPY CENTER */}
      {activeTab === 'withdrawals' && (
        <div className="space-y-5">
          {pendingWithdrawals.length > 0 && (
            <div className="bg-slate-900 border border-emerald-500/30 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xl">
              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div className="flex items-center space-x-2">
                  <ArrowUpFromLine className="w-4 h-4 text-emerald-400" />
                  <h2 className="text-xs font-black text-white uppercase tracking-wider">
                    Pending Withdrawals ({pendingWithdrawals.length}) — Payout Method &amp; Logo Queue
                  </h2>
                </div>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 tabular-nums">
                  Instant Sync
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pendingWithdrawals.map((wth) => {
                  const defaultRate = Math.max(1, Number(settings?.bdtExchangeRate || 120));
                  const isBdt = wth.currency === 'BDT' || typeof wth.amountBdt === 'number';
                  const methodLabel = wth.network || wth.methodId || 'USDT';
                  const copyKey = `pending-wth-${wth.id}`;
                  const isCopied = copiedAddressKey === copyKey;
                  const fullWthTx = formatFullWithdrawalTx(wth, defaultRate);
                  return (
                    <div
                      key={copyKey}
                      className="rounded-xl bg-slate-950 border border-slate-800 p-3.5 space-y-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center space-x-2.5 min-w-0">
                          <DepositMarketLogo
                            network={wth.methodId || wth.network}
                            className="w-10 h-10 rounded-xl shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center flex-wrap gap-1.5">
                              <span className="font-black text-white text-sm tabular-nums">
                                {isBdt
                                  ? `৳${Number(wth.amountBdt ?? 0).toFixed(0)} BDT`
                                  : `$${wth.amount.toFixed(2)} USDT`}
                              </span>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-emerald-300">
                                {methodLabel}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 truncate mt-0.5">
                              {wth.userName} ({wth.userId}) · <span className="font-mono text-cyan-400">{wth.id}</span> · Net:{' '}
                              <strong className="text-emerald-400 tabular-nums">
                                {isBdt
                                  ? `৳${Number(wth.finalAmountBdt ?? 0).toFixed(2)} BDT`
                                  : `$${wth.finalAmount.toFixed(2)} USDT`}
                              </strong>
                            </div>
                          </div>
                        </div>
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 uppercase shrink-0">
                          pending
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-xl p-2">
                        <span className="font-mono text-[11px] text-slate-200 break-all select-all leading-snug">
                          {wth.toAddress}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyWithdrawalAddress(copyKey, wth.toAddress)}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-black flex items-center space-x-1 shrink-0 whitespace-nowrap transition-colors ${
                            isCopied
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                          }`}
                        >
                          {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{isCopied ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-slate-500">
                            {new Date(wth.createdAt).toLocaleString()}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyOrderField(`pending-wth-full-${wth.id}`, fullWthTx, 'Full Withdrawal Transaction')}
                            className={`whitespace-nowrap px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center space-x-1 border transition-colors ${
                              copiedOrderKey === `pending-wth-full-${wth.id}`
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                : 'bg-slate-900 hover:bg-slate-800 text-cyan-300 border-slate-700'
                            }`}
                          >
                            {copiedOrderKey === `pending-wth-full-${wth.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedOrderKey === `pending-wth-full-${wth.id}` ? 'Copied Full Tx' : 'Copy Full Tx'}</span>
                          </button>
                        </div>
                        <div className="flex items-center space-x-1.5">
                          <button
                            type="button"
                            disabled={Boolean(processingWthIds[wth.id])}
                            onClick={() => setRejectWthId(wth.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-xs font-bold border border-rose-500/30 disabled:opacity-50"
                          >
                            Reject &amp; Refund
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(processingWthIds[wth.id])}
                            onClick={() => {
                              setApproveWthId(wth.id);
                              const prefixMap: Record<string, string> = {
                                BKASH: 'BKS',
                                NAGAD: 'NGD',
                                ROCKET: 'RKT',
                                UPAY: 'UPY'
                              };
                              const pfx = prefixMap[String(wth.methodId || '').toUpperCase()];
                              setCustomTxHash(
                                pfx
                                  ? `${pfx}-${Date.now().toString(36).toUpperCase()}`
                                  : `0x${Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('')}`
                              );
                            }}
                            className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black shadow-md disabled:opacity-50"
                          >
                            {processingWthIds[wth.id] ? 'Processing...' : `Approve (${methodLabel})`}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* DEDICATED USER WITHDRAWAL ADDRESSES COPY SECTION */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-sm font-black text-white flex items-center space-x-2">
                  <Wallet className="w-4 h-4 text-emerald-400" />
                  <span>User Withdrawal Addresses</span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Copy any user&apos;s submitted payout wallet address with one tap before releasing funds.
                </p>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-emerald-400 self-start sm:self-auto tabular-nums">
                {filteredWithdrawalAddresses.length} address{filteredWithdrawalAddresses.length === 1 ? '' : 'es'}
              </span>
            </div>

            {/* Search & Status Filter */}
            <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={withdrawalAddressSearch}
                  onChange={(e) => setWithdrawalAddressSearch(e.target.value)}
                  placeholder="Search by User ID, name, method, or withdrawal address..."
                  className="w-full min-h-[40px] bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-8 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
                {withdrawalAddressSearch && (
                  <button
                    type="button"
                    onClick={() => setWithdrawalAddressSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    aria-label="Clear address search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 overflow-x-auto">
                {(['all', 'pending', 'approved', 'rejected'] as const).map((statusKey) => (
                  <button
                    key={statusKey}
                    type="button"
                    onClick={() => setWithdrawalAddressStatus(statusKey)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize transition-all whitespace-nowrap ${
                      withdrawalAddressStatus === statusKey
                        ? 'bg-emerald-500 text-slate-950 shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {statusKey}
                  </button>
                ))}
              </div>
            </div>

            {/* Address Cards List */}
            {filteredWithdrawalAddresses.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredWithdrawalAddresses.map((wth) => {
                  const defaultRate = Math.max(1, Number(settings?.bdtExchangeRate || 120));
                  const copyKey = `card-${wth.id}`;
                  const isCopied = copiedAddressKey === copyKey;
                  const fullWthTx = formatFullWithdrawalTx(wth, defaultRate);
                  return (
                    <div
                      key={copyKey}
                      className="rounded-xl bg-slate-950 border border-slate-800 p-3.5 space-y-2.5 hover:border-slate-700 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center space-x-2 flex-wrap">
                            <DepositMarketLogo
                              network={wth.methodId || wth.network}
                              className="w-6 h-6 rounded-md shrink-0"
                            />
                            <span className="text-xs font-black text-white truncate">{wth.userName}</span>
                            <span className="text-[10px] font-mono text-amber-400 font-bold shrink-0">
                              {wth.userId}
                            </span>
                            <span className="text-[10px] font-mono text-cyan-400 shrink-0">
                              {wth.id}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-1 tabular-nums flex flex-wrap items-center gap-x-1.5">
                            <span>
                              Net Payout:{' '}
                              <strong className="text-emerald-400">
                                {wth.currency === 'BDT' || typeof wth.finalAmountBdt === 'number'
                                  ? `৳${Number(wth.finalAmountBdt ?? 0).toFixed(2)} BDT`
                                  : `$${wth.finalAmount.toFixed(2)} USDT`}
                              </strong>
                            </span>
                            <span className="text-slate-600">·</span>
                            <span className="font-bold text-slate-200">{wth.network}</span>
                            {(wth.currency === 'BDT' || typeof wth.feeBdt === 'number') && (
                              <>
                                <span className="text-slate-600">·</span>
                                <span className="text-amber-400">
                                  Charge: ৳{Number(wth.feeBdt ?? 0).toFixed(2)} ({Number(wth.feePercent ?? 2).toFixed(1)}%)
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md uppercase shrink-0 ${
                            wth.status === 'approved'
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              : wth.status === 'pending'
                              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                              : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                          }`}
                        >
                          {wth.status}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-xl p-2">
                        <span className="font-mono text-[11px] text-slate-200 break-all select-all leading-snug">
                          {wth.toAddress}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyWithdrawalAddress(copyKey, wth.toAddress)}
                          className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-black flex items-center space-x-1.5 shrink-0 whitespace-nowrap transition-colors ${
                            isCopied
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                          }`}
                        >
                          {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{isCopied ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>

                      {wth.txHash && (
                        <div className="flex items-center justify-between gap-2 bg-slate-900/70 border border-slate-800/80 rounded-xl px-2.5 py-1.5">
                          <span className="font-mono text-[10px] text-emerald-300 break-all select-all leading-snug">
                            Payout TrxID: {wth.txHash}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyOrderField(`card-trx-${wth.id}`, wth.txHash || '', 'Payout TrxID / TxHash')}
                            className={`shrink-0 whitespace-nowrap px-2 py-1 rounded-md text-[10px] font-bold flex items-center space-x-1 border transition-colors ${
                              copiedOrderKey === `card-trx-${wth.id}`
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                            }`}
                          >
                            {copiedOrderKey === `card-trx-${wth.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedOrderKey === `card-trx-${wth.id}` ? 'Copied' : 'Copy TrxID'}</span>
                          </button>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-[10px] text-slate-500">
                          {new Date(wth.createdAt).toLocaleString()}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyOrderField(`card-full-${wth.id}`, fullWthTx, 'Full Withdrawal Transaction')}
                          className={`whitespace-nowrap px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center space-x-1 border transition-colors ${
                            copiedOrderKey === `card-full-${wth.id}`
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                              : 'bg-slate-900 hover:bg-slate-800 text-cyan-300 border-slate-700'
                          }`}
                        >
                          {copiedOrderKey === `card-full-${wth.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedOrderKey === `card-full-${wth.id}` ? 'Copied Full Tx' : 'Copy Full Tx'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-6 bg-slate-950/60 rounded-xl border border-slate-800 text-xs text-slate-400">
                No user withdrawal addresses match your search.
              </div>
            )}
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            <div className="p-4 border-b border-slate-800 bg-slate-950/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="flex items-center justify-between sm:justify-start gap-3">
                <h2 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-2">
                  <span>Withdrawal Requests &amp; Payout Queue</span>
                </h2>
                <span className="text-xs text-emerald-400 font-bold tabular-nums">
                  {pendingWithdrawals.length} pending
                </span>
              </div>

              <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 self-start sm:self-auto overflow-x-auto">
                {(['all', 'pending', 'approved', 'rejected'] as const).map((statusKey) => (
                  <button
                    key={statusKey}
                    type="button"
                    onClick={() => setWithdrawalQueueStatus(statusKey)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize transition-all whitespace-nowrap ${
                      withdrawalQueueStatus === statusKey
                        ? 'bg-emerald-500 text-slate-950 shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {statusKey === 'pending' ? `Pending (${pendingWithdrawals.length})` : statusKey}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950/80 text-[11px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Gross Amount</th>
                    <th className="py-3 px-4">Fee &amp; Net</th>
                    <th className="py-3 px-4">Method &amp; Account / Address</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredWithdrawals.map((wth) => {
                    const defaultRate = Math.max(1, Number(settings?.bdtExchangeRate || 120));
                    const isBdt = wth.currency === 'BDT' || typeof wth.amountBdt === 'number';
                    const fullWthTx = formatFullWithdrawalTx(wth, defaultRate);
                    return (
                    <tr key={wth.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-white">{wth.userName}</div>
                        <div className="text-[10px] text-slate-400">{wth.userEmail}</div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-mono text-amber-400 font-bold">
                            {wth.userId}
                          </span>
                          <span className="text-[10px] font-mono text-cyan-400">
                            {wth.id}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 tabular-nums">
                        <div className="font-black text-rose-400 text-sm">
                          {isBdt
                            ? `৳${Number(wth.amountBdt ?? 0).toFixed(0)} BDT`
                            : `$${wth.amount.toFixed(2)} USDT`}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Wallet: -${wth.amount.toFixed(2)} USDT
                        </div>
                      </td>

                      <td className="py-3.5 px-4 tabular-nums">
                        <span className="font-black text-emerald-400 block">
                          Net:{' '}
                          {isBdt
                            ? `৳${Number(wth.finalAmountBdt ?? 0).toFixed(2)} BDT`
                            : `$${wth.finalAmount.toFixed(2)} USDT`}
                        </span>
                        <span className="text-[10px] text-amber-400">
                          {isBdt
                            ? `Charge (${Number(wth.feePercent ?? 2).toFixed(1)}%): ৳${Number(wth.feeBdt ?? 0).toFixed(2)} BDT`
                            : `Fee: $${wth.fee.toFixed(2)}`}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 font-mono text-[11px] text-slate-300">
                        <div className="flex items-center space-x-2 text-[11px] font-sans font-bold text-white mb-1.5">
                          <DepositMarketLogo
                            network={wth.methodId || wth.network}
                            className="w-6 h-6 rounded-md shrink-0"
                          />
                          <span>{wth.network}</span>
                        </div>
                        <div className="flex items-center space-x-2 bg-slate-950 px-2 py-1 rounded border border-slate-800 max-w-xs">
                          <span className="truncate select-all">{wth.toAddress}</span>
                          <button
                            type="button"
                            onClick={() => handleCopyWithdrawalAddress(`row-${wth.id}`, wth.toAddress)}
                            className={`shrink-0 whitespace-nowrap px-2 py-0.5 rounded font-sans text-[10px] font-bold flex items-center space-x-1 transition-colors ${
                              copiedAddressKey === `row-${wth.id}`
                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                : 'bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700'
                            }`}
                            title="Copy withdrawal number or address"
                          >
                            {copiedAddressKey === `row-${wth.id}` ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedAddressKey === `row-${wth.id}` ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                        {wth.txHash && (
                          <div className="flex items-center space-x-2 bg-slate-950/70 px-2 py-1 rounded border border-slate-800/80 max-w-xs mt-1">
                            <span className="text-[10px] text-emerald-300 truncate select-all">
                              TrxID: {wth.txHash}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyOrderField(`row-wth-trx-${wth.id}`, wth.txHash || '', 'Payout TrxID / TxHash')}
                              className={`shrink-0 whitespace-nowrap px-1.5 py-0.5 rounded font-sans text-[10px] font-bold flex items-center space-x-1 transition-colors ${
                                copiedOrderKey === `row-wth-trx-${wth.id}`
                                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700'
                              }`}
                              title="Copy full payout TrxID / TxHash"
                            >
                              {copiedOrderKey === `row-wth-trx-${wth.id}` ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
                              <span>{copiedOrderKey === `row-wth-trx-${wth.id}` ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-slate-400 text-[11px]">
                        {new Date(wth.createdAt).toLocaleString()}
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase ${
                            wth.status === 'approved'
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              : wth.status === 'pending'
                              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                              : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                          }`}
                        >
                          {wth.status}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyOrderField(`row-wth-full-${wth.id}`, fullWthTx, 'Full Withdrawal Transaction')}
                            className={`whitespace-nowrap px-2 py-1 rounded-lg text-[10px] font-bold flex items-center space-x-1 border transition-colors ${
                              copiedOrderKey === `row-wth-full-${wth.id}`
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                : 'bg-slate-950 hover:bg-slate-800 text-cyan-300 border-slate-700'
                            }`}
                            title="Copy Full Withdrawal Transaction"
                          >
                            {copiedOrderKey === `row-wth-full-${wth.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedOrderKey === `row-wth-full-${wth.id}` ? 'Copied Tx' : 'Copy Full Tx'}</span>
                          </button>

                          {wth.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                disabled={Boolean(processingWthIds[wth.id])}
                                onClick={() => setRejectWthId(wth.id)}
                                className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-xs font-bold border border-rose-500/30 disabled:opacity-50"
                              >
                                Reject &amp; Refund
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(processingWthIds[wth.id])}
                                onClick={() => {
                                  setApproveWthId(wth.id);
                                  const prefixMap: Record<string, string> = {
                                    BKASH: 'BKS',
                                    NAGAD: 'NGD',
                                    ROCKET: 'RKT',
                                    UPAY: 'UPY'
                                  };
                                  const pfx = prefixMap[String(wth.methodId || '').toUpperCase()];
                                  setCustomTxHash(
                                    pfx
                                      ? `${pfx}-${Date.now().toString(36).toUpperCase()}`
                                      : `0x${Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('')}`
                                  );
                                }}
                                className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black shadow-md disabled:opacity-50"
                              >
                                {processingWthIds[wth.id]
                                  ? 'Processing...'
                                  : `Approve (${wth.network || wth.methodId || 'Payout'})`}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                  {filteredWithdrawals.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                        No withdrawal requests match the selected status filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 3. PRODUCT ORDERS LEDGER */}
      {activeTab === 'orders' && (() => {
        const bdtRate = Math.max(1, Number(settings?.bdtExchangeRate || 120));
        const q = orderSearch.trim().toLowerCase();
        const sortedOrders = [...allOrders].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        const filteredOrders = sortedOrders.filter((ord) => {
          if (orderStatusFilter !== 'all' && ord.status !== orderStatusFilter) return false;
          const effMode = ord.paymentMode === 'delivery_only' ? 'delivery_only' : 'full';
          if (orderPaymentFilter !== 'all' && effMode !== orderPaymentFilter) return false;
          if (!q) return true;
          const buyer = allUsers.find((u) => u.id === ord.userId);
          const hay = [
            ord.id,
            ord.userId,
            ord.userEmail,
            buyer?.name,
            ord.productTitle,
            ord.shippingInfo?.fullName,
            ord.shippingInfo?.phone,
            ord.shippingInfo?.city,
            ord.shippingInfo?.postalCode,
            ord.shippingInfo?.address,
            ord.shippingInfo?.note
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        });

        const totalPaidUsdt = filteredOrders.reduce(
          (acc, o) => acc + (o.paidAmount !== undefined ? o.paidAmount : o.productPrice),
          0
        );
        const totalDeliveryUsdt = filteredOrders.reduce(
          (acc, o) => acc + (typeof o.deliveryCharge === 'number' ? o.deliveryCharge : 0),
          0
        );
        const totalCodUsdt = filteredOrders.reduce((acc, o) => acc + (o.dueOnDelivery || 0), 0);
        const codOrderCount = filteredOrders.filter((o) => o.paymentMode === 'delivery_only').length;

        const pendingOrdersCount = allOrders.filter((o) => o.status === 'processing').length;

        return (
          <div className="space-y-4">
            {/* Order Summary Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 tabular-nums">
                <span className="text-[11px] font-bold text-slate-400 uppercase block">
                  Matching Orders
                </span>
                <span className="text-lg font-black text-white mt-0.5 block">
                  {filteredOrders.length}{' '}
                  <span className="text-xs font-medium text-slate-400">/ {allOrders.length}</span>
                </span>
                {pendingOrdersCount > 0 && (
                  <span className="text-[10px] font-bold text-amber-400 block mt-0.5">
                    {pendingOrdersCount} pending confirmation
                  </span>
                )}
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 tabular-nums">
                <span className="text-[11px] font-bold text-slate-400 uppercase block">
                  Total Paid Online
                </span>
                <span className="text-lg font-black text-emerald-400 mt-0.5 block">
                  ${totalPaidUsdt.toFixed(2)}{' '}
                  <span className="text-xs font-bold text-cyan-300">
                    (৳{Math.round(totalPaidUsdt * bdtRate).toLocaleString()})
                  </span>
                </span>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 tabular-nums">
                <span className="text-[11px] font-bold text-slate-400 uppercase block">
                  Delivery Charges Collected
                </span>
                <span className="text-lg font-black text-amber-400 mt-0.5 block">
                  ${totalDeliveryUsdt.toFixed(2)}{' '}
                  <span className="text-xs font-bold text-slate-300">
                    (৳{Math.round(totalDeliveryUsdt * bdtRate).toLocaleString()})
                  </span>
                </span>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 tabular-nums">
                <span className="text-[11px] font-bold text-slate-400 uppercase block">
                  Cash on Delivery Due ({codOrderCount})
                </span>
                <span className="text-lg font-black text-cyan-300 mt-0.5 block">
                  ${totalCodUsdt.toFixed(2)}{' '}
                  <span className="text-xs font-bold text-slate-300">
                    (৳{Math.round(totalCodUsdt * bdtRate).toLocaleString()})
                  </span>
                </span>
              </div>
            </div>

            {/* Search & Filter Toolbar */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
              <div className="p-4 border-b border-slate-800 bg-slate-950/60 flex flex-col gap-3">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                  <h2 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-2">
                    <ShoppingBag className="w-4 h-4 text-cyan-400" />
                    <span>Complete Order History &amp; Customer Delivery Details</span>
                  </h2>

                  <div className="relative w-full lg:w-72">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Search name, phone, email, city, product, ID..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5 text-[11px] font-bold">
                    {(['all', 'completed', 'processing', 'cancelled'] as const).map((statusOpt) => (
                      <button
                        key={statusOpt}
                        type="button"
                        onClick={() => setOrderStatusFilter(statusOpt)}
                        className={`px-2.5 py-1 rounded-md capitalize whitespace-nowrap transition-colors ${
                          orderStatusFilter === statusOpt
                            ? 'bg-cyan-500 text-slate-950 font-black'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {statusOpt}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5 text-[11px] font-bold">
                    {(
                      [
                        { id: 'all', label: 'All Payments' },
                        { id: 'full', label: 'Full Payment' },
                        { id: 'delivery_only', label: 'Delivery Only (COD)' }
                      ] as const
                    ).map((pm) => (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setOrderPaymentFilter(pm.id)}
                        className={`px-2.5 py-1 rounded-md whitespace-nowrap transition-colors ${
                          orderPaymentFilter === pm.id
                            ? 'bg-amber-500 text-slate-950 font-black'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {pm.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {filteredOrders.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  {allOrders.length === 0
                    ? 'No product orders have been placed yet.'
                    : 'No product orders match your current search or filter.'}
                </div>
              ) : (
                <div className="divide-y divide-slate-800">
                  {filteredOrders.map((ord) => {
                    const buyer = allUsers.find((u) => u.id === ord.userId);
                    const catalogProduct = products.find((p) => p.id === ord.productId);
                    const rawImg = ord.productImage || catalogProduct?.image || '';
                    const orderImageSrc = rawImg ? resolveProductImage(rawImg) : '';
                    const imgBroken = Boolean(failedOrderImgIds[ord.id]) || !orderImageSrc;

                    const isDeliveryOnly = ord.paymentMode === 'delivery_only';
                    const qty = ord.quantity && ord.quantity > 0 ? ord.quantity : 1;
                    const unitPrice = ord.unitPrice ?? Number((ord.productPrice / qty).toFixed(2));
                    const deliveryFee = typeof ord.deliveryCharge === 'number' ? ord.deliveryCharge : 0;
                    const deliveryBdt = Math.round(deliveryFee * bdtRate);
                    const paidAmt = ord.paidAmount !== undefined ? ord.paidAmount : ord.productPrice;
                    const paidBdt = Math.round(paidAmt * bdtRate);
                    const subtotalBdt = Math.round(ord.productPrice * bdtRate);
                    const codDue = ord.dueOnDelivery ?? 0;
                    const codDueBdt = Math.round(codDue * bdtRate);
                    const optEntries = ord.selectedOptions ? Object.entries(ord.selectedOptions) : [];
                    const optionSummary = optEntries.map(([k, v]) => `${k}: ${v}`).join(' · ');

                    const customerName = ord.shippingInfo?.fullName || buyer?.name || 'Member';
                    const customerPhone = ord.shippingInfo?.phone || buyer?.whatsappNumber || '';
                    const customerCity = ord.shippingInfo?.city || '';
                    const customerPostal = ord.shippingInfo?.postalCode || '';
                    const customerAddress = ord.shippingInfo?.address || '';
                    const customerNote = ord.shippingInfo?.note || '';
                    const customerEmail = ord.userEmail || buyer?.email || '';
                    const accountName = buyer?.name || 'Member';
                    const productCopyText = `${ord.productTitle}${optionSummary ? ` (${optionSummary})` : ''} ×${qty}`;

                    const paymentSummaryText = isDeliveryOnly
                      ? 'Delivery Charge Paid Only (Cash on Delivery Pending)'
                      : deliveryFee > 0
                      ? 'Full Payment Completed (Product + Delivery Charge Paid)'
                      : 'Full Payment Completed (Free Delivery / No Charge)';

                    const allCopyText = [
                      `Order ID: ${ord.id}`,
                      `Ordered At: ${new Date(ord.createdAt).toLocaleString()}`,
                      `Product: ${productCopyText}`,
                      `Payment Mode: ${paymentSummaryText}`,
                      `Product Price: $${ord.productPrice.toFixed(2)} USDT (৳${subtotalBdt.toLocaleString()})`,
                      `Delivery Charge: ${deliveryFee > 0 ? `$${deliveryFee.toFixed(2)} USDT (৳${deliveryBdt.toLocaleString()}) Paid` : 'Free / Not Paid ($0.00)'}`,
                      `Total Paid Now: $${paidAmt.toFixed(2)} USDT (৳${paidBdt.toLocaleString()})`,
                      `COD Due on Delivery: $${codDue.toFixed(2)} USDT (৳${codDueBdt.toLocaleString()})`,
                      `Customer Name: ${customerName}`,
                      `Phone Number: ${customerPhone || 'N/A'}`,
                      `Email: ${customerEmail || 'N/A'}`,
                      `Account Name: ${accountName}`,
                      `User ID: ${ord.userId}`,
                      customerCity ? `City / District: ${customerCity}` : null,
                      customerPostal ? `Postal Code: ${customerPostal}` : null,
                      `Full Address: ${customerAddress || 'N/A'}`,
                      customerNote ? `Delivery Note: ${customerNote}` : null
                    ]
                      .filter(Boolean)
                      .join('\n');

                    return (
                      <div key={ord.id} className="p-4 sm:p-5 space-y-4 hover:bg-slate-800/25 transition-colors">
                        {/* Top Row: Product Photo + Product Summary + Payment Highlight */}
                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                          <div className="flex items-start gap-3.5 min-w-0">
                            <button
                              type="button"
                              disabled={imgBroken}
                              onClick={() =>
                                !imgBroken &&
                                setPreviewOrderImage({
                                  image: orderImageSrc,
                                  title: ord.productTitle,
                                  orderId: ord.id
                                })
                              }
                              className="relative w-20 h-20 rounded-xl overflow-hidden bg-slate-950 border border-slate-700 shrink-0 group disabled:cursor-default"
                              title={imgBroken ? 'Product image unavailable' : 'Click to view full photo'}
                            >
                              {!imgBroken ? (
                                <>
                                  <img
                                    src={orderImageSrc}
                                    alt={ord.productTitle}
                                    referrerPolicy="no-referrer"
                                    onError={() =>
                                      setFailedOrderImgIds((prev) => ({ ...prev, [ord.id]: true }))
                                    }
                                    className="w-full h-full object-cover"
                                  />
                                  <span className="absolute inset-0 bg-slate-950/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                    <ZoomIn className="w-4 h-4" />
                                  </span>
                                </>
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-slate-500">
                                  <Package className="w-7 h-7" />
                                </div>
                              )}
                            </button>

                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center flex-wrap gap-2">
                                <h3 className="text-sm font-black text-white leading-snug">
                                  {ord.productTitle}
                                </h3>
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700 tabular-nums">
                                  Qty ×{qty}
                                </span>
                                <span
                                  className={`text-[10px] font-extrabold px-2 py-0.5 rounded uppercase ${
                                    ord.status === 'completed'
                                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                      : ord.status === 'processing'
                                      ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                                      : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                                  }`}
                                >
                                  {ord.status}
                                </span>
                              </div>

                              {catalogProduct?.category && (
                                <div className="text-[11px] text-slate-400">
                                  Category: <span className="text-slate-200 font-semibold">{catalogProduct.category}</span>
                                </div>
                              )}

                              {optEntries.length > 0 && (
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-cyan-300 font-medium">
                                  {optEntries.map(([k, v]) => (
                                    <span key={k}>
                                      {k}: <strong className="text-white">{v}</strong>
                                    </span>
                                  ))}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-400 tabular-nums">
                                <span className="font-mono font-bold text-cyan-400">{ord.id}</span>
                                <span aria-hidden="true">·</span>
                                <span>{new Date(ord.createdAt).toLocaleString()}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex md:flex-col items-center md:items-end justify-between md:justify-start gap-2 shrink-0 tabular-nums">
                            <div className="md:text-right">
                              <span className="text-[10px] uppercase font-bold text-slate-400 block">
                                Paid Online
                              </span>
                              <span className="text-base font-black text-emerald-400">
                                ${paidAmt.toFixed(2)} USDT
                              </span>
                              <span className="text-xs font-bold text-cyan-300 block">
                                ৳{paidBdt.toLocaleString()} BDT
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyOrderField(`${ord.id}-all`, allCopyText, 'Full Order & Customer Details')
                              }
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center space-x-1.5 border whitespace-nowrap transition-colors ${
                                copiedOrderKey === `${ord.id}-all`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-amber-400 border-slate-700'
                              }`}
                            >
                              {copiedOrderKey === `${ord.id}-all` ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedOrderKey === `${ord.id}-all` ? 'Copied All Info' : 'Copy All Info'}</span>
                            </button>
                          </div>
                        </div>

                        {/* Payment & Delivery Charge Detailed Panel */}
                        <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div
                              className={`inline-flex items-center gap-2 text-xs font-extrabold ${
                                isDeliveryOnly ? 'text-cyan-300' : 'text-emerald-400'
                              }`}
                            >
                              {isDeliveryOnly ? (
                                <Truck className="w-4 h-4 shrink-0" />
                              ) : (
                                <CheckCircle className="w-4 h-4 shrink-0" />
                              )}
                              <span>{paymentSummaryText}</span>
                            </div>

                            <span
                              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border tabular-nums ${
                                deliveryFee > 0
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                  : 'bg-slate-800 text-slate-300 border-slate-700'
                              }`}
                            >
                              {deliveryFee > 0
                                ? `Delivery Charge Paid: $${deliveryFee.toFixed(2)} (৳${deliveryBdt.toLocaleString()})`
                                : 'Delivery Charge: Not Paid / Free ($0.00)'}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-800/80 text-xs tabular-nums">
                            <div>
                              <span className="text-[10px] font-bold text-slate-500 uppercase block">
                                Product Price
                              </span>
                              <span className="font-bold text-white block">
                                ${ord.productPrice.toFixed(2)} USDT
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {qty > 1 ? `(${qty} × $${unitPrice.toFixed(2)}) · ` : ''}৳{subtotalBdt.toLocaleString()}
                              </span>
                            </div>

                            <div>
                              <span className="text-[10px] font-bold text-slate-500 uppercase block">
                                Delivery Charge
                              </span>
                              <span
                                className={`font-bold block ${
                                  deliveryFee > 0 ? 'text-emerald-400' : 'text-slate-300'
                                }`}
                              >
                                {deliveryFee > 0 ? `$${deliveryFee.toFixed(2)} Paid` : '$0.00 (Free)'}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {deliveryFee > 0 ? `৳${deliveryBdt.toLocaleString()} BDT` : 'No delivery fee'}
                              </span>
                            </div>

                            <div>
                              <span className="text-[10px] font-bold text-slate-500 uppercase block">
                                Total Paid Now
                              </span>
                              <span className="font-black text-amber-400 block">
                                ${paidAmt.toFixed(2)} USDT
                              </span>
                              <span className="text-[10px] text-cyan-300 font-semibold">
                                ৳{paidBdt.toLocaleString()} BDT
                              </span>
                            </div>

                            <div>
                              <span className="text-[10px] font-bold text-slate-500 uppercase block">
                                Due on Delivery (COD)
                              </span>
                              <span
                                className={`font-black block ${
                                  codDue > 0 ? 'text-cyan-300' : 'text-emerald-400'
                                }`}
                              >
                                {codDue > 0 ? `$${codDue.toFixed(2)} USDT` : '$0.00 (Paid)'}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {codDue > 0 ? `৳${codDueBdt.toLocaleString()} Collect on Delivery` : 'Fully settled'}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Complete Customer Information — Individual 1-Tap Copy Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {/* Recipient / Customer Name */}
                          <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold text-slate-500 uppercase flex items-center space-x-1">
                                <UserIcon className="w-3 h-3 text-amber-400" />
                                <span>Customer Name</span>
                              </span>
                              <span className="text-xs font-bold text-white block truncate select-all">
                                {customerName}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyOrderField(`${ord.id}-name`, customerName, 'Customer Name')
                              }
                              className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center space-x-1 border transition-colors ${
                                copiedOrderKey === `${ord.id}-name`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                              }`}
                            >
                              {copiedOrderKey === `${ord.id}-name` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedOrderKey === `${ord.id}-name` ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>

                          {/* Phone Number */}
                          <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold text-slate-500 uppercase flex items-center space-x-1">
                                <Phone className="w-3 h-3 text-emerald-400" />
                                <span>Phone Number</span>
                              </span>
                              <span className="text-xs font-mono font-bold text-emerald-400 block truncate select-all">
                                {customerPhone || 'Not provided'}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={!customerPhone}
                              onClick={() =>
                                handleCopyOrderField(`${ord.id}-phone`, customerPhone, 'Phone Number')
                              }
                              className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center space-x-1 border transition-colors disabled:opacity-40 ${
                                copiedOrderKey === `${ord.id}-phone`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                              }`}
                            >
                              {copiedOrderKey === `${ord.id}-phone` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedOrderKey === `${ord.id}-phone` ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>

                          {/* City / District */}
                          <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold text-slate-500 uppercase block">
                                City / District
                              </span>
                              <span className="text-xs font-semibold text-slate-200 block truncate select-all">
                                {customerCity || 'Not provided'}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={!customerCity}
                              onClick={() =>
                                handleCopyOrderField(`${ord.id}-city`, customerCity, 'City / District')
                              }
                              className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center space-x-1 border transition-colors disabled:opacity-40 ${
                                copiedOrderKey === `${ord.id}-city`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                              }`}
                            >
                              {copiedOrderKey === `${ord.id}-city` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedOrderKey === `${ord.id}-city` ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>

                          {/* Postal Code (when provided) */}
                          {customerPostal && (
                            <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                                  Postal Code
                                </span>
                                <span className="text-xs font-mono font-bold text-slate-200 block truncate select-all">
                                  {customerPostal}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyOrderField(`${ord.id}-postal`, customerPostal, 'Postal Code')
                                }
                                className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center space-x-1 border transition-colors ${
                                  copiedOrderKey === `${ord.id}-postal`
                                    ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                                }`}
                              >
                                {copiedOrderKey === `${ord.id}-postal` ? (
                                  <Check className="w-3 h-3" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>{copiedOrderKey === `${ord.id}-postal` ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>
                          )}

                          {/* Account Email */}
                          <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold text-slate-500 uppercase flex items-center space-x-1">
                                <Mail className="w-3 h-3 text-cyan-400" />
                                <span>Customer Email</span>
                              </span>
                              <span className="text-xs text-slate-200 block truncate select-all">
                                {customerEmail || 'Not provided'}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={!customerEmail}
                              onClick={() =>
                                handleCopyOrderField(`${ord.id}-email`, customerEmail, 'Customer Email')
                              }
                              className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center space-x-1 border transition-colors disabled:opacity-40 ${
                                copiedOrderKey === `${ord.id}-email`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                              }`}
                            >
                              {copiedOrderKey === `${ord.id}-email` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedOrderKey === `${ord.id}-email` ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>

                          {/* Account & User ID */}
                          <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold text-slate-500 uppercase block">
                                Account ({accountName})
                              </span>
                              <span className="text-xs font-mono font-bold text-amber-400 block truncate select-all">
                                {ord.userId}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopyOrderField(`${ord.id}-uid`, ord.userId, 'User ID')}
                              className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center space-x-1 border transition-colors ${
                                copiedOrderKey === `${ord.id}-uid`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                              }`}
                            >
                              {copiedOrderKey === `${ord.id}-uid` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedOrderKey === `${ord.id}-uid` ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>

                          {/* Order ID */}
                          <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold text-slate-500 uppercase block">
                                Order ID
                              </span>
                              <span className="text-xs font-mono font-bold text-cyan-400 block truncate select-all">
                                {ord.id}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopyOrderField(`${ord.id}-id`, ord.id, 'Order ID')}
                              className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center space-x-1 border transition-colors ${
                                copiedOrderKey === `${ord.id}-id`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                              }`}
                            >
                              {copiedOrderKey === `${ord.id}-id` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedOrderKey === `${ord.id}-id` ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>

                          {/* Ordered Product & Options */}
                          <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold text-slate-500 uppercase flex items-center space-x-1">
                                <Package className="w-3 h-3 text-amber-400" />
                                <span>Ordered Item</span>
                              </span>
                              <span className="text-xs font-semibold text-white block truncate select-all">
                                {productCopyText}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyOrderField(`${ord.id}-prod`, productCopyText, 'Ordered Product')
                              }
                              className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center space-x-1 border transition-colors ${
                                copiedOrderKey === `${ord.id}-prod`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                              }`}
                            >
                              {copiedOrderKey === `${ord.id}-prod` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedOrderKey === `${ord.id}-prod` ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>

                          {/* Full Delivery Address */}
                          <div className="sm:col-span-2 lg:col-span-3 bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold text-slate-500 uppercase flex items-center space-x-1">
                                <MapPin className="w-3 h-3 text-cyan-400" />
                                <span>Full Delivery Address</span>
                              </span>
                              <span className="text-xs text-slate-200 break-words leading-snug select-all block mt-0.5">
                                {customerAddress || 'No shipping address provided'}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={!customerAddress}
                              onClick={() =>
                                handleCopyOrderField(`${ord.id}-addr`, customerAddress, 'Delivery Address')
                              }
                              className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center space-x-1 border transition-colors disabled:opacity-40 ${
                                copiedOrderKey === `${ord.id}-addr`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                              }`}
                            >
                              {copiedOrderKey === `${ord.id}-addr` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedOrderKey === `${ord.id}-addr` ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>

                          {/* Delivery Note (if provided) */}
                          {customerNote && (
                            <div className="sm:col-span-2 lg:col-span-3 bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <span className="text-[10px] font-bold text-slate-500 uppercase flex items-center space-x-1">
                                  <FileText className="w-3 h-3 text-amber-300" />
                                  <span>Customer Delivery Note</span>
                                </span>
                                <span className="text-xs text-amber-300 break-words leading-snug select-all block mt-0.5">
                                  {customerNote}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyOrderField(`${ord.id}-note`, customerNote, 'Delivery Note')
                                }
                                className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center space-x-1 border transition-colors ${
                                  copiedOrderKey === `${ord.id}-note`
                                    ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                                }`}
                              >
                                {copiedOrderKey === `${ord.id}-note` ? (
                                  <Check className="w-3 h-3" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>{copiedOrderKey === `${ord.id}-note` ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Admin Order Resolution Actions */}
                        {ord.status !== 'cancelled' && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800/90">
                            <span className="text-[11px] text-slate-400">
                              {ord.status === 'processing'
                                ? 'Pending Admin Confirmation — mark Success or Cancel & Refund buyer balance.'
                                : 'Order marked Success — Admin can cancel & refund to buyer wallet if required.'}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={processingOrderId === ord.id}
                                onClick={() => handleAdminOrderAction(ord.id, 'cancel')}
                                className="px-3.5 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 font-bold text-xs border border-rose-500/30 inline-flex items-center space-x-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>{processingOrderId === ord.id ? 'Working...' : 'Cancel & Refund'}</span>
                              </button>
                              {ord.status === 'processing' && (
                                <button
                                  type="button"
                                  disabled={processingOrderId === ord.id}
                                  onClick={() => handleAdminOrderAction(ord.id, 'complete')}
                                  className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-md inline-flex items-center space-x-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
                                >
                                  <CheckCircle className="w-3.5 h-3.5" />
                                  <span>{processingOrderId === ord.id ? 'Saving...' : 'Mark Success'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* 3B. LIVE TRANSACTIONS LEDGER */}
      {activeTab === 'transactions' && (() => {
        const userMap = new Map(allUsers.map((u) => [u.id, u]));
        const bdtRate = Math.max(1, Number(settings?.bdtExchangeRate || 120));
        const term = txSearch.trim().toLowerCase();
        const filteredTxs = allTransactions.filter((tx) => {
          const owner = userMap.get(tx.userId);
          const matchesType = txTypeFilter === 'all' || tx.type === txTypeFilter;
          const matchesStatus = txStatusFilter === 'all' || tx.status === txStatusFilter;
          const matchesTerm =
            !term ||
            tx.id.toLowerCase().includes(term) ||
            tx.userId.toLowerCase().includes(term) ||
            String(owner?.name || '').toLowerCase().includes(term) ||
            String(tx.referenceId || '').toLowerCase().includes(term) ||
            String(tx.description || '').toLowerCase().includes(term);
          return matchesType && matchesStatus && matchesTerm;
        });

        const txTypeBadgeClass = (type: Transaction['type']) => {
          switch (type) {
            case 'deposit':
              return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
            case 'withdrawal':
              return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
            case 'purchase':
              return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30';
            case 'refund':
              return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
            case 'referral_commission':
            case 'reward_claim':
            case 'daily_checkin':
            case 'seller_payout':
              return 'bg-purple-500/15 text-purple-300 border-purple-500/30';
            default:
              return 'bg-slate-800 text-slate-300 border-slate-700';
          }
        };

        return (
          <div className="space-y-4">
            <div className="bg-slate-900 border border-purple-500/30 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xl">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-800 pb-3.5">
                <div className="flex items-center space-x-2">
                  <Activity className="w-4 h-4 text-purple-400" />
                  <h2 className="text-xs font-black text-white uppercase tracking-wider">
                    Live All-User Transaction Ledger ({filteredTxs.length})
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={txSearch}
                      onChange={(e) => setTxSearch(e.target.value)}
                      placeholder="Search Tx ID, User ID, Ref ID..."
                      className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500 w-56"
                    />
                  </div>
                  <select
                    value={txTypeFilter}
                    onChange={(e) => setTxTypeFilter(e.target.value as any)}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-purple-500"
                  >
                    <option value="all">All Types</option>
                    <option value="deposit">Deposit</option>
                    <option value="withdrawal">Withdrawal</option>
                    <option value="purchase">Purchase</option>
                    <option value="refund">Refund</option>
                    <option value="reward_claim">Reward Claim</option>
                    <option value="daily_checkin">Daily Check-in</option>
                    <option value="referral_commission">Referral Commission</option>
                    <option value="seller_payout">Seller Payout</option>
                  </select>
                  <select
                    value={txStatusFilter}
                    onChange={(e) => setTxStatusFilter(e.target.value as any)}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-purple-500"
                  >
                    <option value="all">All Statuses</option>
                    <option value="completed">Completed</option>
                    <option value="pending">Pending</option>
                    <option value="rejected">Rejected</option>
                    <option value="failed">Failed</option>
                  </select>
                </div>
              </div>

              {filteredTxs.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  No transactions match the current filter.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[680px] overflow-y-auto pr-1">
                  {filteredTxs.map((tx) => {
                    const owner = userMap.get(tx.userId);
                    const isPositive = tx.amount >= 0;
                    const amtAbs = Math.abs(Number(tx.amount || 0));
                    const bdtVal = Math.round(amtAbs * bdtRate);
                    const isCopied = copiedAddressKey === `tx-id-${tx.id}`;
                    return (
                      <div
                        key={tx.id}
                        className="rounded-xl bg-slate-950 border border-slate-800/90 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center flex-wrap gap-1.5">
                            <span
                              className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border ${txTypeBadgeClass(tx.type)}`}
                            >
                              {tx.type.replace(/_/g, ' ')}
                            </span>
                            <span
                              className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${
                                tx.status === 'completed'
                                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                  : tx.status === 'pending'
                                    ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                                    : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                              }`}
                            >
                              {tx.status}
                            </span>
                            <span className="font-bold text-white truncate">
                              {owner?.name || 'User'}
                            </span>
                            <span className="font-mono text-[11px] text-cyan-400">
                              ({tx.userId})
                            </span>
                          </div>

                          <p className="text-slate-300 text-xs leading-snug break-words">
                            {tx.description}
                          </p>

                          <div className="flex items-center flex-wrap gap-3 text-[11px] text-slate-500">
                            <span className="font-mono">{tx.id}</span>
                            {tx.referenceId && (
                              <span className="font-mono text-slate-400">
                                Ref: {tx.referenceId}
                              </span>
                            )}
                            <span>{new Date(tx.createdAt).toLocaleString()}</span>
                          </div>
                        </div>

                        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                          <div className="text-right">
                            <div
                              className={`text-sm font-black tabular-nums ${
                                isPositive ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {isPositive ? '+' : '-'}${amtAbs.toFixed(2)} USDT
                            </div>
                            <div className="text-[11px] text-slate-400 tabular-nums">
                              ≈ ৳{bdtVal.toLocaleString()} BDT · Bal ${Number(tx.balanceAfter || 0).toFixed(2)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await copyTextReliably(tx.id);
                              if (ok) {
                                setCopiedAddressKey(`tx-id-${tx.id}`);
                                addToast(`Copied ${tx.id}`, 'success');
                                setTimeout(() => setCopiedAddressKey(null), 1800);
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-300 flex items-center space-x-1"
                          >
                            {isCopied ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" />
                                <span className="text-emerald-400">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy ID</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* 4. SETTINGS & RULES CONFIGURATION */}
      {activeTab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-black text-white">
                  Blockchain & Deposit Wallet Configuration
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Changing the wallet address automatically updates all user mobile deposit screens and dynamic QR codes in real-time.
                </p>
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 flex items-center space-x-1.5 transition-all"
              >
                <Save className="w-4 h-4" />
                <span>Save All Financial Rules</span>
              </button>
            </div>

            {/* Wallet Address */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                USDT Receiving Address (BNB Smart Chain BEP-20)
              </label>
              <input
                type="text"
                required
                value={walletAddress}
                onChange={(e) => setWalletAddress(e.target.value)}
                placeholder="0x..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-amber-400 focus:outline-none focus:border-amber-500"
              />
            </div>

            {/* Thresholds */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-400 block">
                  Minimum Deposit (USDT)
                </label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={minDeposit}
                  onChange={(e) => setMinDeposit(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-400 block">
                  Default Min Withdrawal (৳ BDT)
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={minWithdrawal}
                  onChange={(e) => setMinWithdrawal(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-emerald-400 font-bold focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-400 block">
                  Default Transaction Charge (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="50"
                  step="0.1"
                  required
                  value={feePercent}
                  onChange={(e) => setFeePercent(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-amber-400 font-bold focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {/* BDT Conversion Rate & Product Delivery Charge */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-400 block">
                  Dollar to BDT Exchange Rate (৳ BDT per $1 USDT)
                </label>
                <input
                  type="number"
                  min="1"
                  max="10000"
                  step="0.01"
                  required
                  value={bdtExchangeRate}
                  onChange={(e) => setBdtExchangeRate(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-emerald-400 font-bold tabular-nums focus:outline-none focus:border-amber-500"
                />
                <p className="text-[10px] text-emerald-400/90 font-semibold tabular-nums">
                  {(() => {
                    const previewRate = Math.max(1, parseFloat(bdtExchangeRate) || 120);
                    return `Live: $1 = ৳${previewRate} · $10 = ৳${(10 * previewRate).toLocaleString()} BDT · $100 = ৳${(100 * previewRate).toLocaleString()} BDT`;
                  })()}
                </p>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-400 block">
                  Global Product Delivery Charge (USDT)
                </label>
                <input
                  type="number"
                  min="0"
                  max="10000"
                  step="0.1"
                  required
                  value={productDeliveryCharge}
                  onChange={(e) => setProductDeliveryCharge(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-cyan-400 font-bold focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
          </div>

          {/* Bangladeshi Taka (BDT) Withdrawal & Method Controls (bKash, Nagad, Rocket, Upay) */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-black text-white flex items-center space-x-2">
                  <Wallet className="w-4 h-4 text-emerald-400" />
                  <span>Bangladeshi BDT Withdrawal Control (bKash, Nagad, Rocket &amp; Upay)</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Turn withdrawals ON or OFF anytime, toggle each wallet individually, set ৳100+ minimums, and adjust Transaction Charge (%).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                <button
                  type="button"
                  disabled={isTogglingMasterWithdrawals}
                  onClick={handleToggleMasterWithdrawals}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black border flex items-center space-x-1.5 transition-colors whitespace-nowrap ${
                    withdrawalsEnabled
                      ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border-emerald-500/40'
                      : 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border-rose-500/40'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>
                    {withdrawalsEnabled ? 'Withdrawals: ON' : 'Withdrawals: OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleApplyChargeAndMinToAll}
                  className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-lg transition-colors whitespace-nowrap"
                >
                  Apply {feePercent || '0'}% Charge &amp; ৳{minWithdrawal || '100'} to All
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {withdrawalMethods.map((method) => {
                const isBusy = savingWthMethodId === method.id;
                return (
                  <div
                    key={method.id}
                    className={`rounded-xl bg-slate-950 border p-4 space-y-3 transition-colors ${
                      method.enabled ? 'border-slate-800' : 'border-rose-500/35 opacity-80'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                      <div className="flex items-center space-x-2.5">
                        <PaymentMethodSvg
                          method={resolveBdMethodBadge(method.logoKey || method.id)}
                          className="w-8 h-8 rounded-lg shrink-0"
                        />
                        <div>
                          <div className="text-xs font-black text-white">{method.name}</div>
                          <span
                            className={`text-[10px] font-bold ${
                              method.enabled ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {method.enabled ? 'Active for Users' : 'Turned Off'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center space-x-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleWithdrawalMethodEnabled(method)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border flex items-center space-x-1 transition-colors ${
                            method.enabled
                              ? 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border-rose-500/30'
                              : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border-emerald-500/30'
                          }`}
                        >
                          <Power className="w-3 h-3" />
                          <span>{method.enabled ? 'Turn Off' : 'Turn On'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSaveSingleWithdrawalMethod(method)}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 text-[11px] font-bold flex items-center space-x-1 transition-colors"
                        >
                          <Save className="w-3 h-3" />
                          <span>{isBusy ? 'Saving...' : 'Save'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-400 block">
                          Min Limit (৳ BDT)
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={method.minWithdrawal}
                          onChange={(e) =>
                            updateWithdrawalMethodRow(method.id, {
                              minWithdrawal: parseFloat(e.target.value) || 0
                            })
                          }
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-bold text-emerald-400 tabular-nums focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-400 block">
                          Charge (%)
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="50"
                          step="0.1"
                          value={method.feePercent}
                          onChange={(e) =>
                            updateWithdrawalMethodRow(method.id, {
                              feePercent: parseFloat(e.target.value) || 0
                            })
                          }
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-bold text-amber-400 tabular-nums focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-400 block">
                          Est. Time
                        </label>
                        <input
                          type="text"
                          value={method.estimatedTime}
                          onChange={(e) =>
                            updateWithdrawalMethodRow(method.id, { estimatedTime: e.target.value })
                          }
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-200 focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Multi-Market Deposit Configuration (Add, Toggle On/Off, Edit Address & Logo, Delete) */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-black text-white flex items-center space-x-2">
                  <Network className="w-4 h-4 text-amber-400" />
                  <span>Deposit Markets & Address Control</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Add new markets, enable or disable any market, and update addresses and logos.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setShowAddMarketForm((prev) => !prev)}
                  className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-lg flex items-center space-x-1.5 transition-colors whitespace-nowrap"
                >
                  {showAddMarketForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  <span>{showAddMarketForm ? 'Close Form' : 'Add New Market'}</span>
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-lg flex items-center space-x-1.5 transition-colors whitespace-nowrap"
                >
                  <Save className="w-4 h-4" />
                  <span>Save All</span>
                </button>
              </div>
            </div>

            {/* ADD NEW MARKET FORM */}
            {showAddMarketForm && (
              <div className="rounded-xl bg-slate-950 border border-amber-500/40 p-4 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <div className="flex items-center space-x-2.5">
                    <DepositMarketLogo logoKey={newMarketLogoKey} className="w-7 h-7 shrink-0" />
                    <div>
                      <h4 className="text-xs font-black text-amber-400">Add New Deposit Market</h4>
                      <p className="text-[11px] text-slate-400">
                        Choose a preset or enter custom market details and address
                      </p>
                    </div>
                  </div>
                </div>

                {/* Quick 1-Click Presets */}
                <div className="space-y-1.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                    Popular Market Presets (1-Click Preset)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {DEPOSIT_LOGO_PRESETS.filter(
                      (p) => !depositNetworks.some((existing) => existing.id === p.defaultId)
                    )
                      .slice(0, 10)
                      .map((preset) => (
                        <button
                          key={preset.key}
                          type="button"
                          onClick={() => applyNewMarketPreset(preset.key)}
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center space-x-1.5 transition-colors ${
                            newMarketLogoKey === preset.key && newMarketId === preset.defaultId
                              ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                              : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <DepositMarketLogo logoKey={preset.key} className="w-4 h-4 shrink-0" />
                          <span>{preset.label}</span>
                        </button>
                      ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 block">
                      Market Logo
                    </label>
                    <div className="flex items-center space-x-2">
                      <DepositMarketLogo logoKey={newMarketLogoKey} className="w-7 h-7 shrink-0" />
                      <select
                        value={newMarketLogoKey}
                        onChange={(e) => setNewMarketLogoKey(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-bold text-white focus:outline-none focus:border-amber-500"
                      >
                        {DEPOSIT_LOGO_PRESETS.map((p) => (
                          <option key={p.key} value={p.key}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 block">
                      Market ID (Unique ID, e.g. TON, BKASH)
                    </label>
                    <input
                      type="text"
                      value={newMarketId}
                      onChange={(e) => setNewMarketId(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                      placeholder="BINANCE_PAY"
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono font-bold text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 block">
                      Market Code (Short Code)
                    </label>
                    <input
                      type="text"
                      value={newMarketCode}
                      onChange={(e) => setNewMarketCode(e.target.value)}
                      placeholder="Binance Pay"
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-bold text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 block">
                      Market Display Name
                    </label>
                    <input
                      type="text"
                      value={newMarketName}
                      onChange={(e) => setNewMarketName(e.target.value)}
                      placeholder="Binance Pay (UID / Pay ID)"
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-bold text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="md:col-span-2 space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 block">
                      Deposit Wallet Address / Account Number
                    </label>
                    <input
                      type="text"
                      value={newMarketAddress}
                      onChange={(e) => setNewMarketAddress(e.target.value)}
                      placeholder="0x... / T... / Binance Pay ID / 01XXXXXXXXX"
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-mono text-amber-400 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 block">
                      Minimum Deposit (USDT)
                    </label>
                    <input
                      type="number"
                      min="0.1"
                      step="0.1"
                      value={newMarketMinDeposit}
                      onChange={(e) => setNewMarketMinDeposit(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-bold text-white tabular-nums focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 block">
                      Estimated Time
                    </label>
                    <input
                      type="text"
                      value={newMarketEstimatedTime}
                      onChange={(e) => setNewMarketEstimatedTime(e.target.value)}
                      placeholder="~2 min"
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-bold text-emerald-400 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 block">
                      Fee / Confirmation Label
                    </label>
                    <input
                      type="text"
                      value={newMarketConfirmations}
                      onChange={(e) => setNewMarketConfirmations(e.target.value)}
                      placeholder="1 Confirmation"
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-bold text-slate-200 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowAddMarketForm(false)}
                    className="px-3.5 py-2 rounded-lg bg-slate-800 text-slate-300 text-xs font-bold"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isAddingMarket}
                    onClick={handleAddNewMarket}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-black flex items-center space-x-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isAddingMarket ? 'Adding...' : 'Add Market'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* EXISTING MARKETS LIST */}
            {depositNetworks.length === 0 ? (
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-6 text-center space-y-2">
                <p className="text-xs font-bold text-slate-300">No deposit markets added yet.</p>
                <p className="text-[11px] text-slate-500">
                  Click the &quot;Add New Market&quot; button above to create a new market.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {depositNetworks.map((net) => {
                  const isBusy = savingMarketId === net.id;
                  return (
                    <div
                      key={net.id}
                      className={`rounded-xl bg-slate-950 border p-4 space-y-3 transition-colors ${
                        net.enabled ? 'border-slate-800' : 'border-rose-500/30 opacity-85'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                        <div className="flex items-center space-x-2.5 min-w-0">
                          <DepositMarketLogo network={net} className="w-7 h-7 shrink-0" />
                          <div className="min-w-0">
                            <div className="flex items-center space-x-2">
                              <span className="text-xs font-black text-white truncate">{net.name}</span>
                              <span className="text-[11px] text-slate-400 font-mono">({net.id})</span>
                            </div>
                            <span
                              className={`text-[10px] font-bold ${
                                net.enabled ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {net.enabled ? 'Active for Users' : 'Disabled'}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleMarketEnabled(net)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center space-x-1.5 transition-colors ${
                              net.enabled
                                ? 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border-rose-500/30'
                                : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border-emerald-500/30'
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                            <span>{net.enabled ? 'Disable Market' : 'Enable Market'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSaveSingleMarket(net)}
                            className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 text-xs font-bold flex items-center space-x-1.5 transition-colors"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'Saving...' : 'Save'}</span>
                          </button>

                          {confirmDeleteMarketId === net.id ? (
                            <div className="flex items-center space-x-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeleteMarket(net.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMarketId(null)}
                                className="px-2 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-[11px] font-bold"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMarketId(net.id)}
                              className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/15 text-slate-400 hover:text-rose-400 border border-slate-800 transition-colors"
                              title="Delete Market"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
                        <div className="md:col-span-2 space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 block">
                            Deposit Address / Account ({net.id})
                          </label>
                          <input
                            type="text"
                            value={net.id === 'BEP20' ? walletAddress : net.walletAddress}
                            onChange={(e) => {
                              if (net.id === 'BEP20') setWalletAddress(e.target.value);
                              updateNetworkRow(net.id, { walletAddress: e.target.value });
                            }}
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-[11px] font-mono text-amber-400 focus:outline-none focus:border-amber-500"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 block">
                            Market Logo
                          </label>
                          <select
                            value={net.logoKey || ''}
                            onChange={(e) => updateNetworkRow(net.id, { logoKey: e.target.value || undefined })}
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-2 text-[11px] font-bold text-white focus:outline-none focus:border-amber-500"
                          >
                            <option value="">Auto ({net.id})</option>
                            {DEPOSIT_LOGO_PRESETS.map((p) => (
                              <option key={p.key} value={p.key}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 block">
                            Market Name
                          </label>
                          <input
                            type="text"
                            value={net.name}
                            onChange={(e) => updateNetworkRow(net.id, { name: e.target.value })}
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-bold text-white focus:outline-none focus:border-amber-500"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 block">
                            Minimum (USDT)
                          </label>
                          <input
                            type="number"
                            min="0.1"
                            step="0.1"
                            value={net.id === 'BEP20' ? minDeposit : net.minDeposit}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value) || 0;
                              if (net.id === 'BEP20') setMinDeposit(e.target.value);
                              updateNetworkRow(net.id, { minDeposit: val });
                            }}
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-bold text-white tabular-nums focus:outline-none focus:border-amber-500"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 block">
                            Est. Time
                          </label>
                          <input
                            type="text"
                            value={net.estimatedTime}
                            onChange={(e) => updateNetworkRow(net.id, { estimatedTime: e.target.value })}
                            placeholder="~2 min"
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs font-bold text-emerald-400 focus:outline-none focus:border-amber-500"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </form>
      )}

      {/* REJECT DEPOSIT MODAL */}
      {rejectDepId &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl">
              <h3 className="text-sm font-black text-rose-400">Reject Deposit Request #{rejectDepId}</h3>
              <p className="text-xs text-slate-300">
                Provide a reason for rejection. This will be visible on the user's mobile deposit ledger.
              </p>
              <textarea
                value={rejectDepReason}
                onChange={(e) => setRejectDepReason(e.target.value)}
                rows={3}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-rose-500"
              />
              <div className="flex space-x-2">
                <button
                  type="button"
                  disabled={isSubmittingModal}
                  onClick={() => setRejectDepId(null)}
                  className="flex-1 py-2 bg-slate-800 text-slate-300 font-bold rounded-xl text-xs disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSubmittingModal}
                  onClick={handleConfirmRejectDeposit}
                  className="flex-1 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl text-xs shadow-md disabled:opacity-50"
                >
                  {isSubmittingModal ? 'Rejecting...' : 'Confirm Rejection'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* APPROVE WITHDRAWAL MODAL */}
      {approveWthId &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl">
              <div className="flex items-center space-x-2.5">
                {selectedApproveWithdrawal && (
                  <DepositMarketLogo
                    network={selectedApproveWithdrawal.methodId || selectedApproveWithdrawal.network}
                    className="w-8 h-8 rounded-lg shrink-0"
                  />
                )}
                <h3 className="text-sm font-black text-emerald-400">
                  Approve &amp; Release {selectedApproveWithdrawal?.network || 'USDT'} Payout
                </h3>
              </div>
              <p className="text-xs text-slate-300">
                Enter the payout transaction reference (TrxID) after releasing funds to the recipient&apos;s account.
              </p>
              {selectedApproveWithdrawal && (
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-slate-400 flex items-center space-x-1.5">
                      <span>Recipient ({selectedApproveWithdrawal.network})</span>
                    </span>
                    <span className="font-bold text-emerald-400 tabular-nums">
                      Net:{' '}
                      {selectedApproveWithdrawal.currency === 'BDT' ||
                      typeof selectedApproveWithdrawal.finalAmountBdt === 'number'
                        ? `৳${Number(selectedApproveWithdrawal.finalAmountBdt ?? 0).toFixed(2)} BDT`
                        : `$${selectedApproveWithdrawal.finalAmount.toFixed(2)} USDT`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-amber-300 break-all select-all">
                      {selectedApproveWithdrawal.toAddress}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyWithdrawalAddress(
                          `modal-${selectedApproveWithdrawal.id}`,
                          selectedApproveWithdrawal.toAddress
                        )
                      }
                      className={`shrink-0 px-2.5 py-1.5 rounded-lg text-xs font-black flex items-center space-x-1 transition-colors ${
                        copiedAddressKey === `modal-${selectedApproveWithdrawal.id}`
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      }`}
                    >
                      {copiedAddressKey === `modal-${selectedApproveWithdrawal.id}` ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {copiedAddressKey === `modal-${selectedApproveWithdrawal.id}` ? 'Copied' : 'Copy'}
                      </span>
                    </button>
                  </div>
                </div>
              )}
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">
                  Payout TrxID / Reference:
                </label>
                <input
                  type="text"
                  value={customTxHash}
                  onChange={(e) => setCustomTxHash(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-emerald-400 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="flex space-x-2">
                <button
                  type="button"
                  disabled={isSubmittingModal}
                  onClick={() => setApproveWthId(null)}
                  className="flex-1 py-2 bg-slate-800 text-slate-300 font-bold rounded-xl text-xs disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSubmittingModal}
                  onClick={handleConfirmApproveWithdrawal}
                  className="flex-1 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black rounded-xl text-xs shadow-md disabled:opacity-50"
                >
                  {isSubmittingModal ? 'Processing...' : 'Confirm Settlement'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* REJECT WITHDRAWAL MODAL */}
      {rejectWthId &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl">
              <h3 className="text-sm font-black text-rose-400">Reject Withdrawal & Refund Balance</h3>
              <p className="text-xs text-slate-300">
                Rejecting this request will automatically refund the locked funds back into the user's USDT wallet balance immediately.
              </p>
              <textarea
                value={rejectWthReason}
                onChange={(e) => setRejectWthReason(e.target.value)}
                rows={3}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-rose-500"
              />
              <div className="flex space-x-2">
                <button
                  type="button"
                  disabled={isSubmittingModal}
                  onClick={() => setRejectWthId(null)}
                  className="flex-1 py-2 bg-slate-800 text-slate-300 font-bold rounded-xl text-xs disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSubmittingModal}
                  onClick={handleConfirmRejectWithdrawal}
                  className="flex-1 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl text-xs shadow-md disabled:opacity-50"
                >
                  {isSubmittingModal ? 'Refunding...' : 'Confirm & Refund User'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      {/* PRODUCT PHOTO ZOOM LIGHTBOX MODAL */}
      {previewOrderImage &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setPreviewOrderImage(null)}
          >
            <div
              className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-3.5 border-b border-slate-800 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    {previewOrderImage.title}
                  </div>
                  <div className="text-[10px] font-mono text-cyan-400">
                    Order: {previewOrderImage.orderId}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewOrderImage(null)}
                  className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
                  aria-label="Close image preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="bg-slate-950 p-3 flex items-center justify-center">
                <img
                  src={previewOrderImage.image}
                  alt={previewOrderImage.title}
                  referrerPolicy="no-referrer"
                  className="max-h-[70vh] w-auto rounded-xl object-contain"
                />
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
