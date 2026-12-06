import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import QRCode from 'qrcode';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Copy,
  Check,
  Clock,
  ShieldCheck,
  Info,
  DollarSign,
  ChevronDown,
  X,
  AlertTriangle,
  Network,
  UserCheck,
  Search,
  RefreshCw,
  Landmark
} from 'lucide-react';
import { DepositNetworkConfig, WithdrawalMethodConfig, PaymentMethodBadge } from '../../types';
import { DepositMarketLogo } from '../DepositMarketLogo';
import { VerifiedBadge } from '../VerifiedBadge';
import { VolumeVBadge } from '../VolumeVBadge';
import { AccountBalanceBanner } from './AccountBalanceBanner';
import {
  PaymentBadgeChip,
  PaymentMethodSvg,
  VerifiedContactChips
} from '../PaymentMethodLogos';
import { CountryFlag, getCountryByCode } from '../CountrySelector';

const FALLBACK_DEPOSIT_NETWORKS: DepositNetworkConfig[] = [
  {
    id: 'BEP20',
    code: 'BSC (BEP20)',
    name: 'BNB Smart Chain (BEP20)',
    shortLabel: 'USDT BEP-20',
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

function isBinanceDepositMarket(net: DepositNetworkConfig): boolean {
  const idLower = String(net.id || '').toLowerCase();
  const logoLower = String(net.logoKey || '').toLowerCase();
  const nameLower = String(net.name || '').toLowerCase();
  return logoLower === 'binance' || idLower.includes('binance') || nameLower.includes('binance');
}

function isBdBankingDepositMarket(net: DepositNetworkConfig): boolean {
  const idLower = String(net.id || '').toLowerCase();
  const logoLower = String(net.logoKey || '').toLowerCase();
  const nameLower = String(net.name || '').toLowerCase();
  return (
    idLower.startsWith('bd_') ||
    ['bkash', 'nagad', 'rocket', 'upay'].includes(logoLower) ||
    ['bkash', 'nagad', 'rocket', 'upay'].some((k) => idLower.includes(k) || nameLower.includes(k))
  );
}

const FALLBACK_BD_WITHDRAWAL_METHODS: WithdrawalMethodConfig[] = [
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

function resolveBdBadgeMethod(methodIdOrNetwork?: string): PaymentMethodBadge {
  const key = String(methodIdOrNetwork || '').trim().toLowerCase();
  if (key.includes('bkash')) return 'bkash';
  if (key.includes('nagad')) return 'nagad';
  if (key.includes('rocket')) return 'rocket';
  if (key.includes('upay')) return 'upay';
  return 'crypto';
}

const UsdtLogo: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-label="USDT Tether Logo"
  >
    <circle cx="16" cy="16" r="16" fill="#26A17B" />
    <path
      d="M17.922 17.383v-.002c-.11.008-.677.042-1.942.042-1.01 0-1.721-.03-1.971-.042v.003c-3.888-.171-6.79-.848-6.79-1.658 0-.809 2.902-1.486 6.79-1.66v2.644c.254.018.982.061 1.988.061 1.207 0 1.812-.05 1.925-.06v-2.643c3.88.173 6.775.85 6.775 1.658 0 .81-2.895 1.485-6.775 1.657m0-3.59v-2.366h5.414V7.819H8.595v3.608h5.414v2.365c-4.4.202-7.709 1.074-7.709 2.118 0 1.044 3.309 1.915 7.709 2.118v7.582h3.913v-7.584c4.393-.202 7.694-1.073 7.694-2.116 0-1.043-3.301-1.914-7.694-2.117"
      fill="#FFFFFF"
    />
  </svg>
);

export const MobileWallet: React.FC = () => {
  const {
    currentUser,
    settings,
    userDeposits,
    userWithdrawals,
    verifiedAgents,
    fetchVerifiedAgents,
    markNotificationsRead,
    submitDeposit,
    submitWithdrawal,
    addToast,
    setIsAuthModalOpen,
    walletFocusTab,
    setWalletFocusTab,
    t,
    tr
  } = useApp();

  const [activeTab, setActiveTab] = useState<'deposit' | 'withdraw' | 'agent'>('deposit');

  useEffect(() => {
    if (walletFocusTab) {
      setActiveTab(walletFocusTab);
      setWalletFocusTab(null);
    }
  }, [walletFocusTab, setWalletFocusTab]);
  const [depositChannel, setDepositChannel] = useState<'usdt' | 'binance' | 'bd'>('usdt');
  const [selectedNetworkId, setSelectedNetworkId] = useState<string>('BEP20');
  const [selectedBinanceId, setSelectedBinanceId] = useState<string>('BINANCE_PAY');
  const [selectedBdMethodId, setSelectedBdMethodId] = useState<string>('BD_BKASH');
  const [isNetworkSheetOpen, setIsNetworkSheetOpen] = useState<boolean>(false);

  const [depositAmount, setDepositAmount] = useState<string>('25');
  const [txHash, setTxHash] = useState<string>('');
  const [isSubmittingDeposit, setIsSubmittingDeposit] = useState(false);

  const [withdrawAmount, setWithdrawAmount] = useState<string>('100');
  const [withdrawAddress, setWithdrawAddress] = useState<string>('');
  const [selectedWithdrawMethodId, setSelectedWithdrawMethodId] = useState<string>('BKASH');
  const [isSubmittingWithdraw, setIsSubmittingWithdraw] = useState(false);

  const [depositQrUrl, setDepositQrUrl] = useState<string>('');
  const [copiedAddress, setCopiedAddress] = useState(false);

  const [agentQuery, setAgentQuery] = useState<string>('');
  const [copiedAgentId, setCopiedAgentId] = useState<string | null>(null);
  const [isRefreshingAgents, setIsRefreshingAgents] = useState<boolean>(false);

  const availableNetworks = useMemo<DepositNetworkConfig[]>(() => {
    const rawList =
      Array.isArray(settings?.depositNetworks)
        ? settings.depositNetworks
        : FALLBACK_DEPOSIT_NETWORKS.map((net) =>
            net.id === 'BEP20'
              ? {
                  ...net,
                  logoKey: 'bep20',
                  walletAddress: settings?.usdtBep20Address || net.walletAddress,
                  minDeposit: settings?.minDeposit || net.minDeposit
                }
              : { ...net }
          );
    return rawList.filter((n) => n.enabled);
  }, [settings]);

  const usdtNetworks = useMemo<DepositNetworkConfig[]>(
    () => availableNetworks.filter((n) => !isBinanceDepositMarket(n) && !isBdBankingDepositMarket(n)),
    [availableNetworks]
  );

  const binanceNetworks = useMemo<DepositNetworkConfig[]>(
    () => availableNetworks.filter((n) => isBinanceDepositMarket(n)),
    [availableNetworks]
  );

  const bdDepositNetworks = useMemo<DepositNetworkConfig[]>(
    () => availableNetworks.filter((n) => isBdBankingDepositMarket(n)),
    [availableNetworks]
  );

  const activeUsdtNetwork = useMemo<DepositNetworkConfig | null>(() => {
    if (usdtNetworks.length === 0) return null;
    return usdtNetworks.find((n) => n.id === selectedNetworkId) || usdtNetworks[0];
  }, [usdtNetworks, selectedNetworkId]);

  const activeBinanceNetwork = useMemo<DepositNetworkConfig | null>(() => {
    if (binanceNetworks.length === 0) return null;
    return binanceNetworks.find((n) => n.id === selectedBinanceId) || binanceNetworks[0];
  }, [binanceNetworks, selectedBinanceId]);

  const activeBdDepositNetwork = useMemo<DepositNetworkConfig | null>(() => {
    if (bdDepositNetworks.length === 0) return null;
    return bdDepositNetworks.find((n) => n.id === selectedBdMethodId) || bdDepositNetworks[0];
  }, [bdDepositNetworks, selectedBdMethodId]);

  const activeNetwork = useMemo<DepositNetworkConfig | null>(() => {
    if (depositChannel === 'binance') return activeBinanceNetwork;
    if (depositChannel === 'bd') return activeBdDepositNetwork;
    return activeUsdtNetwork;
  }, [depositChannel, activeBinanceNetwork, activeBdDepositNetwork, activeUsdtNetwork]);

  useEffect(() => {
    if (usdtNetworks.length > 0 && !usdtNetworks.some((n) => n.id === selectedNetworkId)) {
      setSelectedNetworkId(usdtNetworks[0].id);
    }
  }, [usdtNetworks, selectedNetworkId]);

  useEffect(() => {
    if (binanceNetworks.length > 0 && !binanceNetworks.some((n) => n.id === selectedBinanceId)) {
      setSelectedBinanceId(binanceNetworks[0].id);
    }
  }, [binanceNetworks, selectedBinanceId]);

  useEffect(() => {
    if (bdDepositNetworks.length > 0 && !bdDepositNetworks.some((n) => n.id === selectedBdMethodId)) {
      setSelectedBdMethodId(bdDepositNetworks[0].id);
    }
  }, [bdDepositNetworks, selectedBdMethodId]);

  const withdrawalsEnabled = settings?.withdrawalsEnabled !== false;
  const bdtRate = Math.max(1, Number(settings?.bdtExchangeRate || 120));

  const availableWithdrawalMethods = useMemo<WithdrawalMethodConfig[]>(() => {
    const rawList =
      Array.isArray(settings?.withdrawalMethods) &&
      settings.withdrawalMethods.some((m) => ['BKASH', 'NAGAD', 'ROCKET', 'UPAY'].includes(m.id.toUpperCase()))
        ? settings.withdrawalMethods
        : FALLBACK_BD_WITHDRAWAL_METHODS;
    return rawList.filter((m) => m.enabled);
  }, [settings]);

  const activeWithdrawalMethod = useMemo<WithdrawalMethodConfig | null>(() => {
    if (!withdrawalsEnabled || availableWithdrawalMethods.length === 0) return null;
    return (
      availableWithdrawalMethods.find((m) => m.id === selectedWithdrawMethodId) ||
      availableWithdrawalMethods[0]
    );
  }, [withdrawalsEnabled, availableWithdrawalMethods, selectedWithdrawMethodId]);

  useEffect(() => {
    if (
      availableWithdrawalMethods.length > 0 &&
      !availableWithdrawalMethods.some((m) => m.id === selectedWithdrawMethodId)
    ) {
      setSelectedWithdrawMethodId(availableWithdrawalMethods[0].id);
    }
  }, [availableWithdrawalMethods, selectedWithdrawMethodId]);

  const activeDepositAddress = activeNetwork?.walletAddress || '';
  const minDeposit = activeNetwork?.minDeposit || settings?.minDeposit || 10;
  const minWithdrawalBdt = Number(
    activeWithdrawalMethod?.minWithdrawal ?? settings?.minWithdrawalBdt ?? 100
  );
  const feePercent = Number(
    activeWithdrawalMethod?.feePercent ?? settings?.withdrawalFeePercent ?? 2.0
  );

  // Generate QR for currently selected deposit address / Binance Pay ID
  useEffect(() => {
    if (activeDepositAddress) {
      QRCode.toDataURL(activeDepositAddress, {
        width: 200,
        margin: 1,
        errorCorrectionLevel: 'H',
        color: {
          dark: '#0B0E11',
          light: '#FFFFFF'
        }
      })
        .then((url) => setDepositQrUrl(url))
        .catch((e) => console.error(e));
    } else {
      setDepositQrUrl('');
    }
  }, [activeDepositAddress]);

  useEffect(() => {
    markNotificationsRead();
  }, [markNotificationsRead]);

  const copyWallet = () => {
    if (!activeDepositAddress || !activeNetwork) return;
    navigator.clipboard.writeText(activeDepositAddress);
    setCopiedAddress(true);
    addToast(
      depositChannel === 'binance'
        ? 'Binance Pay ID / UID copied!'
        : depositChannel === 'bd'
        ? `${activeNetwork.shortLabel} account number copied!`
        : `${activeNetwork.shortLabel} address copied!`,
      'success'
    );
    setTimeout(() => setCopiedAddress(false), 2000);
  };

  const handleSwitchDepositChannel = (channel: 'usdt' | 'binance' | 'bd') => {
    setDepositChannel(channel);
    setIsNetworkSheetOpen(false);
    setCopiedAddress(false);
    const targetNet =
      channel === 'binance'
        ? activeBinanceNetwork
        : channel === 'bd'
        ? activeBdDepositNetwork
        : activeUsdtNetwork;
    if (targetNet) {
      const currentAmt = Number(depositAmount);
      if (!isNaN(currentAmt) && currentAmt < targetNet.minDeposit) {
        setDepositAmount(String(targetNet.minDeposit));
      }
    }
  };

  const handleSelectNetwork = (net: DepositNetworkConfig) => {
    if (isBinanceDepositMarket(net)) {
      setSelectedBinanceId(net.id);
    } else if (isBdBankingDepositMarket(net)) {
      setSelectedBdMethodId(net.id);
    } else {
      setSelectedNetworkId(net.id);
    }
    setIsNetworkSheetOpen(false);
    const currentAmt = Number(depositAmount);
    if (!isNaN(currentAmt) && currentAmt < net.minDeposit) {
      setDepositAmount(String(net.minDeposit));
    }
  };

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      setIsAuthModalOpen(true);
      return;
    }

    if (!activeNetwork) {
      addToast(
        depositChannel === 'binance'
          ? 'Binance deposits are currently disabled.'
          : depositChannel === 'bd'
          ? 'Bangladesh Banking deposits are currently disabled.'
          : 'No USDT deposit network is currently enabled.',
        'error'
      );
      return;
    }

    const num = Number(depositAmount);
    if (isNaN(num) || num < minDeposit) {
      addToast(`Minimum deposit on ${activeNetwork.shortLabel} is $${minDeposit} USDT.`, 'error');
      return;
    }

    if (!txHash.trim() || txHash.trim().length < 6) {
      addToast(
        depositChannel === 'binance'
          ? 'Please enter a valid Binance Order ID / Internal TxID.'
          : depositChannel === 'bd'
          ? `Please enter a valid ${activeNetwork.shortLabel} TrxID.`
          : 'Please enter a valid Transaction Hash / TxID.',
        'error'
      );
      return;
    }

    setIsSubmittingDeposit(true);
    const res = await submitDeposit(num, txHash.trim(), activeNetwork.id);
    setIsSubmittingDeposit(false);

    if (res.success) {
      setTxHash('');
      setActiveTab('deposit');
    }
  };

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      setIsAuthModalOpen(true);
      return;
    }

    if (!withdrawalsEnabled || !activeWithdrawalMethod) {
      addToast('Withdrawals are currently turned off by Admin.', 'error');
      return;
    }

    const numBdt = Number(withdrawAmount);
    if (isNaN(numBdt) || numBdt < minWithdrawalBdt) {
      addToast(`Minimum withdrawal for ${activeWithdrawalMethod.name} is ৳${minWithdrawalBdt} BDT.`, 'error');
      return;
    }

    const cleanNumber = withdrawAddress.replace(/[\s-]/g, '').trim();
    const validPhone =
      activeWithdrawalMethod.id === 'ROCKET'
        ? /^01[3-9]\d{8,9}$/.test(cleanNumber)
        : /^01[3-9]\d{8}$/.test(cleanNumber);
    if (!validPhone) {
      addToast(
        activeWithdrawalMethod.id === 'ROCKET'
          ? 'Enter a valid 11 or 12-digit Bangladeshi Rocket number (e.g. 017XXXXXXXX).'
          : `Enter a valid 11-digit Bangladeshi ${activeWithdrawalMethod.name} number (e.g. 017XXXXXXXX).`,
        'error'
      );
      return;
    }

    const usdtRequired = Number((numBdt / bdtRate).toFixed(2));
    if (currentUser.balance < usdtRequired) {
      addToast(
        `Insufficient balance. Need $${usdtRequired.toFixed(2)} USDT (৳${numBdt.toFixed(0)} BDT). Available: $${currentUser.balance.toFixed(2)} USDT.`,
        'error'
      );
      return;
    }

    setIsSubmittingWithdraw(true);
    const res = await submitWithdrawal(numBdt, cleanNumber, activeWithdrawalMethod.id);
    setIsSubmittingWithdraw(false);

    if (res.success) {
      setWithdrawAddress('');
      setWithdrawAmount(String(minWithdrawalBdt));
    }
  };

  const filteredAgents = useMemo(() => {
    const q = agentQuery.trim().toLowerCase();
    if (!q) return verifiedAgents;
    return verifiedAgents.filter((agent) => {
      const countryName = getCountryByCode(agent.country)?.name?.toLowerCase() || '';
      const countryCode = agent.country?.toLowerCase() || '';
      return (
        agent.name.toLowerCase().includes(q) ||
        agent.id.toLowerCase().includes(q) ||
        countryName.includes(q) ||
        countryCode.includes(q)
      );
    });
  }, [verifiedAgents, agentQuery]);

  const handleCopyAgentId = (agentId: string) => {
    navigator.clipboard.writeText(agentId);
    setCopiedAgentId(agentId);
    addToast(`Agent ID ${agentId} copied!`, 'success');
    setTimeout(() => {
      setCopiedAgentId((prev) => (prev === agentId ? null : prev));
    }, 2000);
  };

  const handleRefreshAgents = async () => {
    setIsRefreshingAgents(true);
    await fetchVerifiedAgents();
    setIsRefreshingAgents(false);
  };

  const maxBdtAvailable = currentUser ? Math.floor(currentUser.balance * bdtRate) : 0;
  const numWithdrawBdt = Math.max(0, Number(withdrawAmount) || 0);
  const calculatedFeeBdt = Number(((numWithdrawBdt * feePercent) / 100).toFixed(2));
  const finalReceiveBdt = Math.max(0, Number((numWithdrawBdt - calculatedFeeBdt).toFixed(2)));
  const requiredUsdtCost = Number((numWithdrawBdt / bdtRate).toFixed(2));

  return (
    <div className="pb-24 space-y-4 px-3 pt-3">
      {/* 1. ACCOUNT BALANCE BANNER & SUMMARY */}
      <div className="space-y-2.5">
        <AccountBalanceBanner onWithdrawClick={() => setActiveTab('withdraw')} />

        <div className="grid grid-cols-2 gap-2">
          <div className="bg-slate-900 rounded-xl p-2.5 border border-slate-800">
            <span className="text-[10px] text-slate-400 block font-medium">{t.wallet.totalDeposited}</span>
            <span className="text-xs font-black text-emerald-400 tabular-nums block">
              ${currentUser ? currentUser.totalDeposited.toFixed(2) : '0.00'} USDT
            </span>
            <span className="text-[10px] font-bold text-emerald-300/80 tabular-nums block mt-0.5">
              ≈ ৳{currentUser ? (currentUser.totalDeposited * bdtRate).toLocaleString(undefined, { maximumFractionDigits: 2 }) : '0'} BDT
            </span>
          </div>

          <div className="bg-slate-900 rounded-xl p-2.5 border border-slate-800">
            <span className="text-[10px] text-slate-400 block font-medium">{t.wallet.totalWithdrawn}</span>
            <span className="text-xs font-black text-slate-300 tabular-nums block">
              ${currentUser ? currentUser.totalWithdrawn.toFixed(2) : '0.00'} USDT
            </span>
            <span className="text-[10px] font-bold text-slate-400 tabular-nums block mt-0.5">
              ≈ ৳{currentUser ? (currentUser.totalWithdrawn * bdtRate).toLocaleString(undefined, { maximumFractionDigits: 2 }) : '0'} BDT
            </span>
          </div>
        </div>
      </div>

      {/* 2. TAB CONTROLS */}
      <div className="flex bg-slate-900 p-1 rounded-xl border border-slate-800">
        <button
          onClick={() => setActiveTab('deposit')}
          className={`flex-1 min-h-[44px] py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center space-x-1.5 whitespace-nowrap ${
            activeTab === 'deposit'
              ? 'bg-[#F0B90B] text-slate-950 shadow-md shadow-amber-500/20'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <ArrowDownToLine className="w-3.5 h-3.5" />
          <span>{t.wallet.depositTab}</span>
        </button>

        <button
          onClick={() => setActiveTab('withdraw')}
          className={`flex-1 min-h-[44px] py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center space-x-1.5 whitespace-nowrap ${
            activeTab === 'withdraw'
              ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <ArrowUpFromLine className="w-3.5 h-3.5" />
          <span>{t.wallet.withdrawTab}</span>
        </button>

        <button
          onClick={() => {
            setActiveTab('agent');
            fetchVerifiedAgents();
          }}
          className={`flex-1 min-h-[44px] py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center space-x-1.5 whitespace-nowrap ${
            activeTab === 'agent'
              ? 'bg-sky-500 text-slate-950 shadow-md shadow-sky-500/20'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <UserCheck className="w-3.5 h-3.5" />
          <span>{t.wallet.agentTab}</span>
        </button>
      </div>

      {/* 3. DEPOSIT TAB: TOP USDT | BINANCE | BD BANKING SWITCHER + MODAL NETWORK SELECTOR */}
      {activeTab === 'deposit' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#181A20] border border-[#2B3139] p-4 space-y-4 shadow-xl">
            {/* Top 3-Way Asset Switcher: [ USDT ] [ Binance ] [ BD Banking ] */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#0B0E11] border border-[#2B3139]">
              <button
                type="button"
                onClick={() => handleSwitchDepositChannel('usdt')}
                className={`min-h-[44px] px-2 py-2 rounded-lg text-[11px] font-black transition-all flex items-center justify-center space-x-1.5 whitespace-nowrap ${
                  depositChannel === 'usdt'
                    ? 'bg-[#26A17B] text-white shadow-md shadow-[#26A17B]/25'
                    : 'text-slate-300 hover:text-white hover:bg-[#181A20]'
                }`}
              >
                <UsdtLogo className="w-4 h-4 shrink-0" />
                <span>{t.wallet.usdtChannel}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSwitchDepositChannel('binance')}
                className={`min-h-[44px] px-2 py-2 rounded-lg text-[11px] font-black transition-all flex items-center justify-center space-x-1.5 whitespace-nowrap ${
                  depositChannel === 'binance'
                    ? 'bg-[#F0B90B] text-slate-950 shadow-md shadow-[#F0B90B]/25'
                    : 'text-slate-300 hover:text-white hover:bg-[#181A20]'
                }`}
              >
                <DepositMarketLogo logoKey="binance" className="w-4 h-4 shrink-0" />
                <span>{t.wallet.binanceChannel}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSwitchDepositChannel('bd')}
                className={`min-h-[44px] px-2 py-2 rounded-lg text-[11px] font-black transition-all flex items-center justify-center space-x-1.5 whitespace-nowrap ${
                  depositChannel === 'bd'
                    ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/25'
                    : 'text-slate-300 hover:text-white hover:bg-[#181A20]'
                }`}
              >
                <Landmark className="w-4 h-4 shrink-0" />
                <span>{t.wallet.bdBankingChannel}</span>
              </button>
            </div>

            {!activeNetwork ? (
              <div className="rounded-xl bg-[#0B0E11] border border-[#2B3139] p-6 text-center space-y-2.5">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-[#F0B90B]">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <h3 className="text-sm font-black text-white">
                  {depositChannel === 'binance'
                    ? tr('Binance Deposits Temporarily Paused', 'Binance ডিপোজিট সাময়িকভাবে বন্ধ আছে')
                    : depositChannel === 'bd'
                    ? tr('Bangladesh Banking Deposits Paused', 'বাংলাদেশ ব্যাংকিং ডিপোজিট সাময়িকভাবে বন্ধ আছে')
                    : tr('USDT Deposit Networks Disabled', 'USDT ডিপোজিট নেটওয়ার্ক বন্ধ রয়েছে')}
                </h3>
                <p className="text-xs text-slate-400">
                  {depositChannel === 'binance'
                    ? tr(
                        'Binance Pay transfers are currently disabled by Admin. Try USDT or BD Banking deposit.',
                        'Binance Pay ট্রান্সফার বর্তমানে অ্যাডমিন কর্তৃক বন্ধ আছে। USDT বা BD ব্যাংকিং ব্যবহার করুন।'
                      )
                    : depositChannel === 'bd'
                    ? tr(
                        'bKash, Nagad, Rocket, and Upay deposit channels are currently disabled by Admin.',
                        'বিকাশ, নগদ, রকেট ও উপায় ডিপোজিট চ্যানেল বর্তমানে অ্যাডমিন কর্তৃক বন্ধ রয়েছে।'
                      )
                    : tr(
                        'Networks will appear once an admin enables a USDT deposit network.',
                        'অ্যাডমিন নেটওয়ার্ক চালু করলে এখানে দেখা যাবে।'
                      )}
                </p>
              </div>
            ) : (
              <>
                {/* Asset & Mode Header */}
                <div className="flex items-center justify-between pb-3 border-b border-[#2B3139]">
                  <div className="flex items-center space-x-3">
                    {depositChannel === 'bd' ? (
                      <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shrink-0 shadow-md">
                        <Landmark className="w-5 h-5" />
                      </div>
                    ) : depositChannel === 'binance' ? (
                      <DepositMarketLogo network={activeNetwork} className="w-9 h-9 shrink-0 shadow-md" />
                    ) : (
                      <UsdtLogo className="w-9 h-9 shrink-0 shadow-md" />
                    )}
                    <div>
                      <div className="flex items-center space-x-1.5">
                        <h3 className="text-base font-black text-white tracking-tight">
                          {depositChannel === 'bd'
                            ? t.wallet.bangladeshBanking
                            : depositChannel === 'binance'
                            ? t.wallet.depositViaBinance
                            : t.wallet.depositUsdt}
                        </h3>
                        <span className="text-[11px] font-medium text-slate-400">
                          {depositChannel === 'bd'
                            ? activeNetwork.shortLabel
                            : depositChannel === 'binance'
                            ? 'Binance Pay'
                            : 'TetherUS'}
                        </span>
                      </div>
                      <p
                        className={`text-[11px] font-semibold ${
                          depositChannel === 'bd' ? 'text-emerald-400' : 'text-[#F0B90B]'
                        }`}
                      >
                        {depositChannel === 'bd'
                          ? tr('bKash · Nagad · Rocket · Upay (BDT → USDT)', 'বিকাশ · নগদ · রকেট · উপায় (টাকা → USDT)')
                          : depositChannel === 'binance'
                          ? tr('Instant Binance Pay / UID Transfer', 'তাৎক্ষণিক Binance Pay / UID ট্রান্সফার')
                          : tr('Multi-Chain On-Chain Deposit', 'মাল্টি-চেইন অন-চেইন ডিপোজিট')}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 block">{t.wallet.minimum}</span>
                    <span className="text-xs font-black text-[#F0B90B] tabular-nums">
                      {minDeposit} USDT
                    </span>
                    <span className="text-[10px] text-emerald-400 font-bold block tabular-nums">
                      ৳{(minDeposit * bdtRate).toLocaleString()} BDT
                    </span>
                  </div>
                </div>

                {/* BD Banking Wallet Selector (bKash / Nagad / Rocket / Upay) */}
                {depositChannel === 'bd' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-300 flex items-center space-x-1.5">
                        <Landmark className="w-3.5 h-3.5 text-emerald-400" />
                        <span>{t.wallet.selectMobileBanking}</span>
                      </span>
                      <span className="text-[10px] text-emerald-400 font-bold tabular-nums">
                        $1 = ৳{bdtRate} BDT
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {bdDepositNetworks.map((net) => {
                        const isSelected = net.id === activeNetwork.id;
                        return (
                          <button
                            key={net.id}
                            type="button"
                            onClick={() => handleSelectNetwork(net)}
                            className={`p-2.5 rounded-xl border text-left transition-all flex items-center space-x-2.5 min-h-[54px] ${
                              isSelected
                                ? 'bg-emerald-500/15 border-emerald-500 shadow-md shadow-emerald-500/10'
                                : 'bg-[#0B0E11] border-[#2B3139] hover:border-slate-600'
                            }`}
                          >
                            <DepositMarketLogo network={net} className="w-8 h-8 rounded-lg shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-black text-white truncate">
                                  {net.shortLabel}
                                </span>
                                {isSelected && (
                                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 stroke-[3]" />
                                )}
                              </div>
                              <div className="text-[10px] text-slate-400 tabular-nums truncate">
                                Min ${net.minDeposit} · ৳{(net.minDeposit * bdtRate).toLocaleString()}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Network / Change Network Control (USDT & multi-channel Binance): NO inline network list below — tap inside to view & select */}
                {((depositChannel === 'usdt') || (depositChannel === 'binance' && binanceNetworks.length > 1)) && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-300 flex items-center space-x-1.5">
                        <Network className="w-3.5 h-3.5 text-[#F0B90B]" />
                        <span>
                          {depositChannel === 'binance' ? t.wallet.binanceChannelLabel : t.wallet.network}
                        </span>
                      </span>
                      <span className="text-[10px] text-slate-400 tabular-nums">
                        {depositChannel === 'binance' ? binanceNetworks.length : usdtNetworks.length}{' '}
                        {tr('available', 'টি উপলব্ধ')}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsNetworkSheetOpen(true)}
                      className="w-full min-h-[56px] px-3.5 py-3 rounded-xl bg-[#0B0E11] border border-[#2B3139] hover:border-[#F0B90B]/70 active:scale-[0.99] transition-all flex items-center justify-between gap-3 text-left"
                    >
                      <div className="flex items-center space-x-3 min-w-0">
                        <DepositMarketLogo
                          network={activeNetwork}
                          className="w-8 h-8 shrink-0 rounded-full shadow-sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center space-x-1.5">
                            <span className="text-xs font-black text-white whitespace-nowrap">
                              {activeNetwork.code}
                            </span>
                            <span className="text-slate-500">·</span>
                            <span className="text-[11px] text-slate-300 truncate">
                              {activeNetwork.name}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5 flex items-center space-x-2 tabular-nums">
                            <span>{t.wallet.minimum}: {activeNetwork.minDeposit} USDT</span>
                            <span>·</span>
                            <span className="text-emerald-400 font-semibold">
                              {activeNetwork.estimatedTime}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center space-x-1 shrink-0 text-[#F0B90B]">
                        <span className="text-[10px] font-bold whitespace-nowrap">{t.wallet.changeNetwork}</span>
                        <ChevronDown className="w-4 h-4" />
                      </div>
                    </button>
                  </div>
                )}

                {/* QR Code (USDT & Binance) & Copyable Receiving Account / Address */}
                <div className="flex flex-col items-center justify-center p-4 bg-[#0B0E11] rounded-xl border border-[#2B3139] space-y-3">
                  {depositChannel !== 'bd' && depositQrUrl && (
                    <div className="relative p-2.5 bg-white rounded-xl shadow-md">
                      <img
                        src={depositQrUrl}
                        alt={
                          depositChannel === 'binance'
                            ? 'Binance Pay Deposit QR'
                            : `${activeNetwork.name} Deposit QR`
                        }
                        className="w-36 h-36"
                      />
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="p-1 bg-white rounded-full shadow">
                          <DepositMarketLogo network={activeNetwork} className="w-7 h-7" />
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="w-full space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span className="flex items-center space-x-1.5">
                        <DepositMarketLogo network={activeNetwork} className="w-4 h-4 shrink-0 rounded" />
                        <span>
                          {depositChannel === 'bd'
                            ? `${activeNetwork.shortLabel} ${t.wallet.receivingNumber}`
                            : depositChannel === 'binance'
                            ? t.wallet.binancePayId
                            : `${t.wallet.depositAddress} (${activeNetwork.code})`}
                        </span>
                      </span>
                      <span className="text-emerald-400 font-semibold">{activeNetwork.estimatedTime}</span>
                    </div>
                    <div className="flex items-center space-x-2 bg-[#181A20] border border-[#2B3139] rounded-xl px-3 py-2">
                      <span
                        className={`font-mono text-white break-all flex-1 leading-relaxed select-all ${
                          depositChannel === 'bd' ? 'text-sm font-black tracking-wider text-emerald-300' : 'text-[11px]'
                        }`}
                      >
                        {activeDepositAddress}
                      </span>
                      <button
                        type="button"
                        onClick={copyWallet}
                        className={`min-w-[40px] min-h-[40px] rounded-lg transition-colors shrink-0 flex items-center justify-center ${
                          depositChannel === 'bd'
                            ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400'
                            : 'bg-[#F0B90B]/15 hover:bg-[#F0B90B]/25 text-[#F0B90B]'
                        }`}
                        title={
                          depositChannel === 'bd'
                            ? 'Copy Number'
                            : depositChannel === 'binance'
                            ? 'Copy Binance Pay ID'
                            : 'Copy Address'
                        }
                      >
                        {copiedAddress ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Parameters Summary */}
                <div className="rounded-xl bg-[#0B0E11] border border-[#2B3139] divide-y divide-[#2B3139] text-xs">
                  <div className="flex items-center justify-between px-3 py-2.5 gap-2">
                    <span className="text-slate-400">
                      {depositChannel === 'bd'
                        ? t.wallet.paymentChannel
                        : depositChannel === 'binance'
                        ? t.wallet.paymentMethod
                        : t.wallet.selectedNetwork}
                    </span>
                    <span className="font-bold text-white flex items-center space-x-1.5 text-right">
                      <DepositMarketLogo network={activeNetwork} className="w-4 h-4 shrink-0 rounded" />
                      <span>{activeNetwork.name}</span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-slate-400">{t.wallet.minimumDeposit}</span>
                    <span className="font-black text-[#F0B90B] tabular-nums">
                      {minDeposit.toFixed(2)} USDT{' '}
                      <span className="text-emerald-400 font-bold">
                        (৳{(minDeposit * bdtRate).toLocaleString()} BDT)
                      </span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-slate-400">{t.wallet.exchangeRate}</span>
                    <span className="font-bold text-emerald-400 tabular-nums">1 USDT = ৳{bdtRate} BDT</span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-slate-400 flex items-center space-x-1">
                      <Clock className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{t.wallet.estimatedArrival}</span>
                    </span>
                    <span className="font-bold text-emerald-400">{activeNetwork.estimatedTime}</span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-slate-400">{t.wallet.confirmationsFee}</span>
                    <span className="font-medium text-slate-200">
                      {activeNetwork.confirmations} · {activeNetwork.feeLabel}
                    </span>
                  </div>
                </div>

                {/* Instructions Notice */}
                <div
                  className={`rounded-xl p-3 text-[11px] space-y-1 border ${
                    depositChannel === 'bd'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                      : 'bg-[#F0B90B]/10 border-[#F0B90B]/30 text-amber-200'
                  }`}
                >
                  <p
                    className={`font-bold flex items-center space-x-1.5 ${
                      depositChannel === 'bd' ? 'text-emerald-400' : 'text-[#F0B90B]'
                    }`}
                  >
                    <DepositMarketLogo network={activeNetwork} className="w-4 h-4 shrink-0 rounded" />
                    <span>
                      {depositChannel === 'bd'
                        ? tr(
                            `${activeNetwork.shortLabel} Deposit Instructions:`,
                            `${activeNetwork.shortLabel} ডিপোজিট নির্দেশিকা:`
                          )
                        : depositChannel === 'binance'
                        ? tr('Binance Pay Instructions:', 'Binance Pay নির্দেশিকা:')
                        : tr(
                            `Important Notice (${activeNetwork.code}):`,
                            `গুরুত্বপূর্ণ নির্দেশনা (${activeNetwork.code}):`
                          )}
                    </span>
                  </p>
                  {depositChannel === 'bd' ? (
                    <>
                      <p>
                        {tr(
                          '1. Copy the ',
                          '১. উপরের '
                        )}
                        <strong className="text-white">{activeNetwork.shortLabel}</strong>
                        {tr(
                          ' number above and open your ',
                          ' নম্বরটি কপি করুন এবং আপনার '
                        )}
                        <strong className="text-white">
                          {activeNetwork.shortLabel} {tr('App', 'অ্যাপ')}
                        </strong>
                        {tr(
                          ' to complete Send Money / Cash In.',
                          ' থেকে Send Money / Cash In সম্পন্ন করুন।'
                        )}
                      </p>
                      <p>
                        {tr(
                          '2. Send the exact BDT amount shown below (',
                          '২. নিচে দেখানো সঠিক টাকা পাঠান ('
                        )}
                        <strong className="text-emerald-300 tabular-nums">$1 = ৳{bdtRate} BDT</strong>
                        {tr('), minimum ', '), সর্বনিম্ন ')}
                        <strong className="text-[#F0B90B] tabular-nums">
                          ৳{(minDeposit * bdtRate).toLocaleString()} BDT
                        </strong>
                        .
                      </p>
                      <p>
                        {tr('3. Copy the Transaction ID (', '৩. ট্রানজেকশন আইডি (')}
                        <strong className="text-white">TrxID</strong>
                        {tr(') and submit below.', ') কপি করে নিচে সাবমিট করুন।')}
                      </p>
                    </>
                  ) : depositChannel === 'binance' ? (
                    <>
                      <p>
                        {tr('1. Open your ', '১. আপনার ')}
                        <strong className="text-white">Binance App</strong>
                        {tr(', go to ', ' খুলে ')}
                        <strong className="text-white">Pay → Send</strong>
                        {tr(
                          ', and enter the Binance Pay ID / UID or scan the QR code above.',
                          ' এ গিয়ে উপরের Binance Pay ID / UID দিন অথবা QR কোড স্ক্যান করুন।'
                        )}
                      </p>
                      <p>
                        {tr('2. Send at least ', '২. সর্বনিম্ন ')}
                        <strong className="text-[#F0B90B] tabular-nums">{minDeposit} USDT</strong>
                        {tr(' with ', ' পাঠান ')}
                        <strong className="text-emerald-400">
                          {tr('0 transfer fee', '০ ট্রান্সফার ফি সহ')}
                        </strong>
                        .
                      </p>
                      <p>
                        {tr('3. Copy the Binance ', '৩. Binance ')}
                        <strong className="text-white">Order ID / Transaction ID</strong>
                        {tr(
                          ' and submit it below for instant credit.',
                          ' কপি করে নিচে সাবমিট করুন।'
                        )}
                      </p>
                    </>
                  ) : (
                    <>
                      <p>
                        {tr('1. Please send USDT only via the ', '১. শুধুমাত্র ')}
                        <strong className="text-white">{activeNetwork.name}</strong>
                        {tr(
                          ' network. Sending through a wrong network will not be credited.',
                          ' নেটওয়ার্কের মাধ্যমে USDT পাঠান। ভুল নেটওয়ার্কে পাঠালে ব্যালেন্স যোগ হবে না।'
                        )}
                      </p>
                      <p>
                        {tr('2. Minimum deposit is ', '২. সর্বনিম্ন ডিপোজিট ')}
                        <strong className="text-[#F0B90B] tabular-nums">{minDeposit} USDT</strong>
                        {tr(' and estimated arrival is ', ' এবং আনুমানিক সময় ')}
                        <strong className="text-emerald-400">{activeNetwork.estimatedTime}</strong>.
                      </p>
                      <p>
                        {tr(
                          '3. After transferring, submit your TxHash / TxID and amount below.',
                          '৩. পাঠানোর পর নিচে আপনার TxHash / TxID ও পরিমাণ সাবমিট করুন।'
                        )}
                      </p>
                    </>
                  )}
                </div>

                {/* Submission Form */}
                <form onSubmit={handleDepositSubmit} className="space-y-3 pt-1">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="text-[11px] font-bold text-slate-300">
                        {t.wallet.depositAmountLabel} — {t.wallet.minimum} {minDeposit} USDT
                      </label>
                      <span className="text-[11px] font-black text-emerald-400 tabular-nums shrink-0">
                        ৳{Math.max(0, Number(((Number(depositAmount) || 0) * bdtRate).toFixed(2))).toLocaleString()} BDT
                      </span>
                    </div>
                    <div className="relative">
                      <DollarSign className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="number"
                        min={minDeposit}
                        step="0.01"
                        value={depositAmount}
                        onChange={(e) => setDepositAmount(e.target.value)}
                        required
                        placeholder={`${t.wallet.minimum} ${minDeposit} USDT`}
                        className="w-full min-h-[44px] bg-[#0B0E11] border border-[#2B3139] rounded-xl pl-9 pr-3 py-2 text-xs text-white tabular-nums placeholder-slate-500 focus:outline-none focus:border-[#F0B90B]"
                      />
                    </div>
                    <div className="mt-1.5 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-300 font-semibold">
                        {t.wallet.payableInBdt} ({t.wallet.adminRateLabel}: $1 = ৳{bdtRate})
                      </span>
                      <span className="font-black text-emerald-400 tabular-nums shrink-0">
                        ৳{Math.max(0, Number(((Number(depositAmount) || 0) * bdtRate).toFixed(2))).toLocaleString()} BDT
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-300 block mb-1">
                      {depositChannel === 'bd'
                        ? `${activeNetwork.shortLabel} ${tr('Transaction ID (TrxID)', 'ট্রানজেকশন আইডি (TrxID)')}`
                        : depositChannel === 'binance'
                        ? tr('Binance Order ID / Internal Transaction ID', 'Binance অর্ডার আইডি / ট্রানজেকশন আইডি')
                        : tr('Transaction ID / Hash (TxHash / TxID)', 'ট্রানজেকশন আইডি / হ্যাশ (TxHash / TxID)')}
                    </label>
                    <input
                      type="text"
                      value={txHash}
                      onChange={(e) => setTxHash(e.target.value)}
                      required
                      placeholder={
                        depositChannel === 'bd'
                          ? `${activeNetwork.shortLabel} TrxID (e.g. BGD8A4X91Z)...`
                          : depositChannel === 'binance'
                          ? tr('Enter Binance Order ID / Internal TxID...', 'Binance অর্ডার আইডি / TxID লিখুন...')
                          : activeNetwork.id === 'TRC20'
                          ? 'TRC-20 TxID...'
                          : activeNetwork.id === 'SOL'
                          ? 'Solana Signature / TxID...'
                          : 'e.g. 0x3a9b1c7849f283d8e901bca293847fec...'
                      }
                      className="w-full min-h-[44px] bg-[#0B0E11] border border-[#2B3139] rounded-xl px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-[#F0B90B]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmittingDeposit}
                    className={`w-full min-h-[48px] py-2.5 rounded-xl disabled:opacity-50 text-slate-950 text-xs font-black shadow-lg transition-all flex items-center justify-center space-x-2 ${
                      depositChannel === 'bd'
                        ? 'bg-emerald-500 hover:bg-emerald-400 shadow-emerald-500/20'
                        : 'bg-[#F0B90B] hover:bg-[#FCD535] shadow-amber-500/15'
                    }`}
                  >
                    <DepositMarketLogo network={activeNetwork} className="w-4 h-4 shrink-0 rounded" />
                    <span className="tabular-nums">
                      {isSubmittingDeposit
                        ? tr('Submitting...', 'জমা হচ্ছে...')
                        : depositChannel === 'bd'
                        ? tr(
                            `Submit ${activeNetwork.shortLabel} Deposit (৳${Math.max(0, Number(((Number(depositAmount) || 0) * bdtRate).toFixed(2))).toLocaleString()} BDT)`,
                            `${activeNetwork.shortLabel} ডিপোজিট জমা দিন (৳${Math.max(0, Number(((Number(depositAmount) || 0) * bdtRate).toFixed(2))).toLocaleString()} টাকা)`
                          )
                        : depositChannel === 'binance'
                        ? tr(
                            `Submit Binance Deposit (৳${Math.max(0, Number(((Number(depositAmount) || 0) * bdtRate).toFixed(2))).toLocaleString()} BDT)`,
                            `Binance ডিপোজিট জমা দিন (৳${Math.max(0, Number(((Number(depositAmount) || 0) * bdtRate).toFixed(2))).toLocaleString()} টাকা)`
                          )
                        : tr(
                            `Submit ${activeNetwork.shortLabel} Deposit (৳${Math.max(0, Number(((Number(depositAmount) || 0) * bdtRate).toFixed(2))).toLocaleString()} BDT)`,
                            `${activeNetwork.shortLabel} ডিপোজিট জমা দিন (৳${Math.max(0, Number(((Number(depositAmount) || 0) * bdtRate).toFixed(2))).toLocaleString()} টাকা)`
                          )}
                    </span>
                  </button>
                </form>
              </>
            )}
          </div>

          {/* User's Deposit Requests Status */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-300 px-1">
              {t.wallet.depositHistoryTitle}
            </h4>
            {userDeposits.length > 0 ? (
              <div className="space-y-2">
                {userDeposits.map((dep) => {
                  const depRate = dep.bdtRate && dep.bdtRate > 0 ? dep.bdtRate : bdtRate;
                  const depBdt =
                    typeof dep.amountBdt === 'number'
                      ? dep.amountBdt
                      : Number((dep.amount * depRate).toFixed(2));
                  return (
                    <div
                      key={dep.id}
                      className="rounded-xl bg-slate-900 border border-slate-800 p-3 space-y-1.5 text-xs shadow-md"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center space-x-2 min-w-0">
                          <DepositMarketLogo network={dep.network} className="w-6 h-6 shrink-0" />
                          <div className="min-w-0">
                            <span className="font-extrabold text-white text-sm tabular-nums block">
                              +${dep.amount.toFixed(2)} USDT
                            </span>
                            <span className="text-[11px] font-bold text-emerald-400 tabular-nums block">
                              +৳{depBdt.toLocaleString(undefined, { maximumFractionDigits: 2 })} BDT{' '}
                              <span className="text-[10px] font-medium text-slate-400">
                                ($1 = ৳{depRate})
                              </span>
                            </span>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-bold text-right shrink-0 ${
                            dep.status === 'approved'
                              ? 'text-emerald-400'
                              : dep.status === 'pending'
                              ? 'text-amber-400'
                              : 'text-rose-400'
                          }`}
                        >
                          {dep.status.toUpperCase()} · {dep.network || 'USDT BEP-20'}
                        </span>
                      </div>

                      <div className="text-[10px] font-mono text-slate-400 truncate">
                        Tx: {dep.txHash}
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-800/80">
                        <span>{new Date(dep.createdAt).toLocaleString()}</span>
                        {dep.notes && <span className="text-slate-300 truncate max-w-[170px]">{dep.notes}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-6 bg-slate-900/40 rounded-xl border border-slate-800 text-xs text-slate-500">
                {t.wallet.noDepositsYet}
              </div>
            )}
          </div>
        </div>
      )}

      {/* BINANCE-STYLE CHOOSE / CHANGE NETWORK BOTTOM SHEET / MODAL */}
      {isNetworkSheetOpen && activeNetwork && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center pt-safe px-safe sm:p-4"
          onClick={() => setIsNetworkSheetOpen(false)}
        >
          <div
            className="w-full max-w-md bg-[#181A20] border-t sm:border border-[#2B3139] rounded-t-3xl sm:rounded-2xl p-4 pb-[max(1.5rem,var(--app-inset-bottom))] space-y-3 shadow-2xl max-h-[82vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-slate-600 rounded-full mx-auto mb-1 sm:hidden" />
            <div className="flex items-center justify-between pb-2 border-b border-[#2B3139]">
              <div className="flex items-center space-x-2.5">
                {depositChannel === 'binance' ? (
                  <DepositMarketLogo logoKey="binance" className="w-6 h-6" />
                ) : (
                  <UsdtLogo className="w-6 h-6" />
                )}
                <div>
                  <h3 className="text-sm font-black text-white">
                    {depositChannel === 'binance' ? t.wallet.selectBinanceChannel : t.wallet.chooseChangeNetwork}
                  </h3>
                  <p className="text-[10px] text-slate-400">
                    {t.wallet.tapToSwitchNetwork}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsNetworkSheetOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-[#2B3139]/60 hover:bg-[#2B3139] text-slate-300 flex items-center justify-center"
                aria-label="Close network selector"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-[#0B0E11] border border-[#2B3139] rounded-xl p-2.5 text-[11px] text-slate-300 flex items-start space-x-2">
              <Info className="w-4 h-4 text-[#F0B90B] shrink-0 mt-0.5" />
              <span>
                {t.wallet.networkMatchTip}
              </span>
            </div>

            <div className="space-y-2">
              {(depositChannel === 'binance' ? binanceNetworks : usdtNetworks).map((net) => {
                const isSelected = net.id === activeNetwork.id;
                return (
                  <button
                    key={net.id}
                    type="button"
                    onClick={() => handleSelectNetwork(net)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'bg-[#F0B90B]/10 border-[#F0B90B]'
                        : 'bg-[#0B0E11] border-[#2B3139] hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center space-x-3 min-w-0">
                      <DepositMarketLogo
                        network={net}
                        className="w-9 h-9 shrink-0 rounded-full shadow-sm"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center space-x-2">
                          <span className="text-xs font-black text-white">{net.code}</span>
                          <span className="text-[11px] text-slate-400 truncate">{net.name}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                          <span>
                            Min Deposit:{' '}
                            <strong className="text-[#F0B90B]">
                              {net.minDeposit} USDT (৳{(net.minDeposit * bdtRate).toLocaleString()} BDT)
                            </strong>
                          </span>
                          <span>·</span>
                          <span>
                            Est. Time: <strong className="text-emerald-400">{net.estimatedTime}</strong>
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {net.confirmations} · Fee: {net.feeLabel}
                        </div>
                      </div>
                    </div>

                    <div
                      className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-[#F0B90B] border-[#F0B90B] text-slate-950'
                          : 'border-slate-600'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 4. BANGLADESHI BDT WITHDRAWAL TAB (bKash, Nagad, Rocket, Upay) */}
      {activeTab === 'withdraw' && (
        <div className="space-y-4">
          {!withdrawalsEnabled || !activeWithdrawalMethod ? (
            <div className="rounded-2xl bg-[#181A20] border border-[#2B3139] p-6 text-center space-y-2.5 shadow-xl">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center mx-auto text-rose-400">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-black text-white">
                {!withdrawalsEnabled
                  ? t.wallet.withdrawPaused
                  : t.wallet.withdrawMethodsDisabled}
              </h3>
              <p className="text-xs text-slate-400">
                {t.wallet.withdrawDisabledDesc}
              </p>
            </div>
          ) : (
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3.5 shadow-lg">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center space-x-2.5 min-w-0">
                  <PaymentMethodSvg
                    method={resolveBdBadgeMethod(activeWithdrawalMethod.logoKey || activeWithdrawalMethod.id)}
                    className="w-8 h-8 rounded-lg shrink-0 shadow-sm"
                  />
                  <div className="min-w-0">
                    <h3 className="text-xs font-black text-white uppercase tracking-wider truncate">
                      {tr(`Withdraw BDT (${activeWithdrawalMethod.name})`, `টাকা উত্তোলন (${activeWithdrawalMethod.name})`)}
                    </h3>
                    <span className="text-[10px] text-emerald-400 font-semibold block">
                      {tr('Bangladeshi Mobile Banking', 'বাংলাদেশি মোবাইল ব্যাংকিং')} · {activeWithdrawalMethod.estimatedTime}
                    </span>
                  </div>
                </div>
                <span className="text-[10px] bg-emerald-500/20 text-emerald-400 font-bold px-2.5 py-1 rounded-full border border-emerald-500/30 tabular-nums shrink-0">
                  {t.wallet.minimum}: ৳{minWithdrawalBdt}
                </span>
              </div>

              {/* Balance & Exchange Rate Card */}
              <div className="rounded-xl bg-slate-950 p-3 border border-slate-800 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] text-slate-400 block font-medium">
                    {t.wallet.availableBalance} (1 USDT = ৳{bdtRate} BDT)
                  </span>
                  <div className="flex items-baseline space-x-2 mt-0.5">
                    <span className="text-base font-black text-emerald-400 tabular-nums">
                      ৳{maxBdtAvailable.toLocaleString()} BDT
                    </span>
                    <span className="text-[11px] font-bold text-amber-400 tabular-nums">
                      (${currentUser ? currentUser.balance.toFixed(2) : '0.00'})
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setWithdrawAmount(String(maxBdtAvailable))}
                  className="text-[11px] font-bold text-amber-400 bg-amber-500/10 hover:bg-amber-500/20 px-2.5 py-1.5 rounded-lg border border-amber-500/30 transition-colors shrink-0"
                >
                  {t.wallet.maxBdt}
                </button>
              </div>

              {/* Bangladeshi Payment Method Selector */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-300 block">
                  {t.wallet.selectPayoutMethod}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {availableWithdrawalMethods.map((method) => {
                    const isSelected = method.id === activeWithdrawalMethod.id;
                    return (
                      <button
                        key={method.id}
                        type="button"
                        onClick={() => {
                          setSelectedWithdrawMethodId(method.id);
                          const currentVal = Number(withdrawAmount);
                          if (!isNaN(currentVal) && currentVal < method.minWithdrawal) {
                            setWithdrawAmount(String(method.minWithdrawal));
                          }
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-all flex items-center space-x-2.5 ${
                          isSelected
                            ? 'bg-emerald-500/15 border-emerald-500 shadow-md shadow-emerald-500/10'
                            : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <PaymentMethodSvg
                          method={resolveBdBadgeMethod(method.logoKey || method.id)}
                          className="w-8 h-8 rounded-lg shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-black text-white truncate">
                              {method.name}
                            </span>
                            {isSelected && (
                              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 stroke-[3]" />
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 tabular-nums truncate">
                            Min ৳{method.minWithdrawal} · {t.wallet.charge} {method.feePercent}%
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <form onSubmit={handleWithdrawSubmit} className="space-y-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    {activeWithdrawalMethod.accountLabel || `${activeWithdrawalMethod.name} Number`}
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={withdrawAddress}
                    onChange={(e) => setWithdrawAddress(e.target.value)}
                    required
                    placeholder={activeWithdrawalMethod.accountPlaceholder || '01XXXXXXXXX'}
                    className="w-full min-h-[44px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-bold text-slate-300">
                      {t.wallet.amountBdtLabel} — {t.wallet.minimum} ৳{minWithdrawalBdt}
                    </label>
                    <span className="text-[10px] font-semibold text-amber-400 tabular-nums">
                      {t.wallet.charge}: {feePercent}%
                    </span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-black text-emerald-400 select-none">
                      ৳
                    </span>
                    <input
                      type="number"
                      min={minWithdrawalBdt}
                      max={Math.max(minWithdrawalBdt, maxBdtAvailable)}
                      step="1"
                      value={withdrawAmount}
                      onChange={(e) => setWithdrawAmount(e.target.value)}
                      required
                      placeholder={`${t.wallet.minimum} ৳${minWithdrawalBdt}`}
                      className="w-full min-h-[44px] bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-14 py-2 text-xs font-bold text-white placeholder-slate-500 tabular-nums focus:outline-none focus:border-emerald-500"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-extrabold text-slate-400">
                      BDT
                    </span>
                  </div>

                  {/* Quick BDT Presets */}
                  <div className="grid grid-cols-4 gap-1.5 mt-2">
                    {[100, 300, 500, 1000].map((presetBdt) => {
                      const effectiveVal = Math.max(minWithdrawalBdt, presetBdt);
                      return (
                        <button
                          key={presetBdt}
                          type="button"
                          onClick={() => setWithdrawAmount(String(effectiveVal))}
                          className={`py-1.5 rounded-lg text-[11px] font-bold border tabular-nums transition-colors ${
                            Number(withdrawAmount) === effectiveVal
                              ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                              : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          ৳{effectiveVal}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Transaction Charge & Net BDT Payout Breakdown */}
                <div className="bg-slate-950 rounded-xl p-3 border border-slate-800 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-300">
                    <span>{t.wallet.withdrawalAmount}</span>
                    <span className="font-bold tabular-nums">৳{numWithdrawBdt.toFixed(2)} BDT</span>
                  </div>
                  <div className="flex justify-between text-amber-400">
                    <span>{t.wallet.transactionCharge} ({feePercent}%):</span>
                    <span className="font-bold tabular-nums">-৳{calculatedFeeBdt.toFixed(2)} BDT</span>
                  </div>
                  <div className="flex justify-between text-slate-400 text-[11px]">
                    <span>{t.wallet.walletDeduction} ($1 = ৳{bdtRate}):</span>
                    <span className="tabular-nums">-${requiredUsdtCost.toFixed(2)} USDT</span>
                  </div>
                  <div className="flex justify-between font-bold text-white pt-1.5 border-t border-slate-800/80">
                    <span>{t.wallet.netPayout} ({activeWithdrawalMethod.name}):</span>
                    <span className="text-emerald-400 text-sm font-black tabular-nums">
                      ৳{finalReceiveBdt.toFixed(2)} BDT
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={
                    isSubmittingWithdraw ||
                    !currentUser ||
                    maxBdtAvailable < minWithdrawalBdt ||
                    numWithdrawBdt < minWithdrawalBdt ||
                    currentUser.balance < requiredUsdtCost
                  }
                  className="w-full min-h-[48px] py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-400 hover:from-emerald-400 hover:to-emerald-300 disabled:opacity-50 text-slate-950 text-xs font-black shadow-lg shadow-emerald-500/20 transition-all flex items-center justify-center space-x-1.5"
                >
                  <ArrowUpFromLine className="w-4 h-4" />
                  <span>
                    {isSubmittingWithdraw
                      ? t.wallet.submittingRequest
                      : tr(
                          `Withdraw ৳${finalReceiveBdt.toFixed(0)} BDT (${activeWithdrawalMethod.name})`,
                          `৳${finalReceiveBdt.toFixed(0)} টাকা উত্তোলন করুন (${activeWithdrawalMethod.name})`
                        )}
                  </span>
                </button>
              </form>
            </div>
          )}

          {/* User's Withdrawal Requests Status */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider px-1">
              {t.wallet.yourWithdrawalsTitle}
            </h4>
            {userWithdrawals.length > 0 ? (
              <div className="space-y-2">
                {userWithdrawals.map((wth) => {
                  const isBdt = wth.currency === 'BDT' || typeof wth.amountBdt === 'number';
                  return (
                    <div
                      key={wth.id}
                      className="rounded-xl bg-slate-900 border border-slate-800 p-3 space-y-1.5 text-xs shadow-md"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center space-x-2 min-w-0">
                          <PaymentMethodSvg
                            method={resolveBdBadgeMethod(wth.methodId || wth.network)}
                            className="w-6 h-6 rounded-md shrink-0"
                          />
                          <div className="min-w-0">
                            <span className="font-extrabold text-white text-sm tabular-nums">
                              {isBdt
                                ? `৳${Number(wth.amountBdt ?? 0).toFixed(0)} BDT`
                                : `-$${wth.amount.toFixed(2)} USDT`}
                            </span>
                            <span className="text-[10px] font-bold text-slate-300 ml-1.5">
                              · {wth.network}
                            </span>
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full shrink-0 ${
                            wth.status === 'approved'
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              : wth.status === 'pending'
                              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                              : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                          }`}
                        >
                          {wth.status.toUpperCase()}
                        </span>
                      </div>

                      <div className="text-[10px] font-mono text-slate-300 truncate">
                        {wth.network} No: {wth.toAddress}
                      </div>

                      {isBdt && (
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span>
                            {t.wallet.netPayout}:{' '}
                            <strong className="text-emerald-400 tabular-nums">
                              ৳{Number(wth.finalAmountBdt ?? 0).toFixed(2)} BDT
                            </strong>
                          </span>
                          <span className="tabular-nums text-amber-400">
                            {t.wallet.charge} ({Number(wth.feePercent ?? 2).toFixed(1)}%): ৳
                            {Number(wth.feeBdt ?? 0).toFixed(2)} BDT
                          </span>
                        </div>
                      )}

                      {wth.txHash && (
                        <div className="text-[10px] font-mono text-emerald-400 truncate">
                          TrxID: {wth.txHash}
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-800/80">
                        <span>{new Date(wth.createdAt).toLocaleString()}</span>
                        <span className="tabular-nums">-${wth.amount.toFixed(2)} USDT</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-6 bg-slate-900/40 rounded-xl border border-slate-800 text-xs text-slate-500">
                {t.wallet.noWithdrawalsYet}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. VERIFIED AGENTS TAB */}
      {activeTab === 'agent' && (
        <div className="space-y-3">
          {/* Header Banner */}
          <div className="rounded-2xl bg-[#181A20] border border-[#2B3139] p-4 space-y-3 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center space-x-1.5">
                    <h3 className="text-sm font-black text-white">{t.wallet.verifiedAgentsTitle}</h3>
                    <VerifiedBadge size="sm" variant="colorful" />
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {t.wallet.verifiedAgentsSubtitle}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleRefreshAgents}
                disabled={isRefreshingAgents}
                className="min-w-[36px] min-h-[36px] rounded-xl bg-[#0B0E11] border border-[#2B3139] hover:border-sky-500/50 text-slate-300 hover:text-sky-400 flex items-center justify-center transition-colors shrink-0"
                title="Refresh Verified Agents"
                aria-label="Refresh Verified Agents"
              >
                <RefreshCw className={`w-4 h-4 ${isRefreshingAgents ? 'animate-spin text-sky-400' : ''}`} />
              </button>
            </div>

            {/* Quick Search + Verified Count */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={agentQuery}
                  onChange={(e) => setAgentQuery(e.target.value)}
                  placeholder={t.wallet.searchAgentsPlaceholder}
                  className="w-full min-h-[40px] bg-[#0B0E11] border border-[#2B3139] rounded-xl pl-8 pr-8 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
                {agentQuery && (
                  <button
                    type="button"
                    onClick={() => setAgentQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="px-2.5 py-2 rounded-xl bg-sky-500/10 border border-sky-500/30 text-[11px] font-bold text-sky-300 tabular-nums shrink-0">
                {verifiedAgents.length} {t.wallet.verifiedCountLabel}
              </div>
            </div>
          </div>

          {/* Verified Agents List */}
          {filteredAgents.length > 0 ? (
            <div className="space-y-3">
              {filteredAgents.map((agent) => {
                const hasContacts = Boolean(agent.whatsappNumber || agent.telegramLink);
                return (
                  <div
                    key={agent.id}
                    className="rounded-2xl bg-[#181A20] border border-[#2B3139] p-4 space-y-3 shadow-lg"
                  >
                    {/* Agent Identity Row */}
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center space-x-3 min-w-0">
                        <div className="relative shrink-0">
                          <img
                            src={agent.avatar}
                            alt={agent.name}
                            className="w-11 h-11 rounded-full object-cover border-2 border-sky-400/70 bg-slate-900"
                          />
                          <span
                            className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-[#181A20]"
                            title={tr('Active Verified Agent', 'সক্রিয় ভেরিফাইড এজেন্ট')}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center space-x-1.5 flex-wrap min-w-0">
                              <span className="text-sm font-black text-white truncate">
                                {agent.name}
                              </span>
                              <VerifiedBadge size="sm" variant="colorful" />
                              {agent.hasVolumeVBadge && <VolumeVBadge size="sm" />}
                            </div>
                            {agent.isVerified && agent.country && (
                              <span
                                className="shrink-0"
                                title={getCountryByCode(agent.country)?.name || agent.country}
                              >
                                <CountryFlag code={agent.country} className="w-5 h-3.5" />
                              </span>
                            )}
                          </div>

                          <div className="flex items-center space-x-2 mt-1">
                            <button
                              type="button"
                              onClick={() => handleCopyAgentId(agent.id)}
                              className="inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-md bg-[#0B0E11] border border-[#2B3139] hover:border-sky-500/50 text-[10px] font-mono font-bold text-slate-300 transition-colors"
                              title={tr('Copy Agent User ID', 'এজেন্ট আইডি কপি করুন')}
                            >
                              <span>ID: {agent.id}</span>
                              {copiedAgentId === agent.id ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3 text-slate-400" />
                              )}
                            </button>
                            <span className="text-[10px] font-semibold text-emerald-400">
                              {t.wallet.adminVerified}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Payment Methods */}
                    <div className="pt-2.5 border-t border-[#2B3139] space-y-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        {t.wallet.acceptedPaymentMethods}
                      </span>
                      {agent.paymentBadges.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {agent.paymentBadges.map((method) => (
                            <PaymentBadgeChip key={method} method={method} compact />
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-500">
                          {tr('No payment badges configured yet.', 'কোনো পেমেন্ট মাধ্যম যুক্ত করা হয়নি।')}
                        </p>
                      )}
                    </div>

                    {/* Contact Buttons (WhatsApp / Telegram) */}
                    <div className="pt-2.5 border-t border-[#2B3139] space-y-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        {tr('Direct Agent Contact', 'সরাসরি এজেন্ট যোগাযোগ')}
                      </span>
                      {hasContacts ? (
                        <div className="flex flex-wrap gap-2">
                          <VerifiedContactChips
                            whatsappNumber={agent.whatsappNumber}
                            telegramLink={agent.telegramLink}
                            compact
                            showMessageHint
                          />
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-500">
                          {tr('Contact handle not added by agent yet.', 'এজেন্ট এখনো যোগাযোগের তথ্য দেননি।')}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl bg-[#181A20] border border-[#2B3139] p-8 text-center space-y-2 shadow-md">
              <div className="w-11 h-11 rounded-2xl bg-slate-800/80 border border-slate-700 flex items-center justify-center mx-auto text-slate-400">
                <UserCheck className="w-5 h-5" />
              </div>
              <h4 className="text-xs font-black text-white">
                {agentQuery
                  ? tr('No matching verified agents found', 'মিল পাওয়া কোনো ভেরিফাইড এজেন্ট নেই')
                  : tr('No verified agents available yet', 'এখনো কোনো ভেরিফাইড এজেন্ট নেই')}
              </h4>
              <p className="text-[11px] text-slate-400 max-w-[260px] mx-auto">
                {agentQuery
                  ? tr(
                      'Try clearing your search or entering another agent name or User ID.',
                      'সার্চ মুছে দেখুন অথবা অন্য এজেন্টের নাম বা ইউজার আইডি লিখুন।'
                    )
                  : tr(
                      'Accounts verified by an Admin will appear automatically in this directory.',
                      'অ্যাডমিন দ্বারা ভেরিফাই করা অ্যাকাউন্টগুলো স্বয়ংক্রিয়ভাবে এখানে দেখা যাবে।'
                    )}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
