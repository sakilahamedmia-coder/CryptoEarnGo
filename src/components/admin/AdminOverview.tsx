import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../context/AppContext';
import {
  TrendingUp,
  CreditCard,
  Users,
  ShoppingBag,
  ArrowDownToLine,
  ArrowUpFromLine,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  ExternalLink,
  ShieldCheck,
  DollarSign,
  Copy,
  Check,
  RefreshCw,
  UserPlus,
  User as UserIcon,
  Phone,
  MapPin,
  FileText,
  Wifi,
  Package,
  Truck,
  Mail,
  X,
  ZoomIn
} from 'lucide-react';
import { AdminTab } from './AdminSidebar';
import { DepositMarketLogo } from '../DepositMarketLogo';
import { resolveProductImage } from '../../utils/productImages';
import { DepositRequest, WithdrawalRequest } from '../../types';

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

interface AdminOverviewProps {
  setActiveTab: (
    tab: AdminTab,
    financialsSubTab?: 'deposits' | 'withdrawals' | 'orders' | 'transactions' | 'settings'
  ) => void;
}

export const AdminOverview: React.FC<AdminOverviewProps> = ({ setActiveTab }) => {
  const {
    adminStats,
    allDeposits,
    allWithdrawals,
    allUsers,
    allOrders,
    products,
    refreshAllData,
    approveDeposit,
    rejectDeposit,
    approveWithdrawal,
    rejectWithdrawal,
    resolveAdminOrder,
    settings,
    addToast
  } = useApp();

  const [copiedWthId, setCopiedWthId] = useState<string | null>(null);
  const [copiedOrderField, setCopiedOrderField] = useState<string | null>(null);
  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null);
  const [processingDepIds, setProcessingDepIds] = useState<Record<string, boolean>>({});
  const [processingWthIds, setProcessingWthIds] = useState<Record<string, boolean>>({});
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [previewOrderImage, setPreviewOrderImage] = useState<{
    image: string;
    title: string;
    orderId: string;
  } | null>(null);
  const [failedOrderImgIds, setFailedOrderImgIds] = useState<Record<string, boolean>>({});

  const handleDepositAction = async (
    depId: string,
    mode: 'approve' | 'reject',
    noteOrReason: string
  ) => {
    if (processingDepIds[depId]) return;
    setProcessingDepIds((prev) => ({ ...prev, [depId]: true }));
    try {
      if (mode === 'approve') {
        await approveDeposit(depId, noteOrReason);
      } else {
        await rejectDeposit(depId, noteOrReason);
      }
    } finally {
      setProcessingDepIds((prev) => {
        const next = { ...prev };
        delete next[depId];
        return next;
      });
    }
  };

  const handleWithdrawalAction = async (
    wthId: string,
    mode: 'approve' | 'reject',
    reason?: string
  ) => {
    if (processingWthIds[wthId]) return;
    setProcessingWthIds((prev) => ({ ...prev, [wthId]: true }));
    try {
      if (mode === 'approve') {
        await approveWithdrawal(wthId);
      } else {
        await rejectWithdrawal(wthId, reason || 'Account under compliance review');
      }
    } finally {
      setProcessingWthIds((prev) => {
        const next = { ...prev };
        delete next[wthId];
        return next;
      });
    }
  };

  const handleAdminOrderAction = async (orderId: string, action: 'complete' | 'cancel') => {
    setProcessingOrderId(orderId);
    try {
      await resolveAdminOrder(orderId, action);
    } finally {
      setProcessingOrderId((prev) => (prev === orderId ? null : prev));
    }
  };

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    await refreshAllData();
    setIsRefreshing(false);
    addToast('Admin records synchronized with server.', 'success');
  };

  const handleCopyAddress = async (wthId: string, address: string) => {
    const ok = await copyTextReliably(address);
    if (ok) {
      setCopiedWthId(wthId);
      addToast('Withdrawal address copied to clipboard!', 'success');
      setTimeout(() => setCopiedWthId((prev) => (prev === wthId ? null : prev)), 2000);
    } else {
      addToast('Could not copy automatically. Please copy manually.', 'warning');
    }
  };

  const handleCopyOrderField = async (key: string, value: string, label: string) => {
    if (!value) {
      addToast(`${label} is empty.`, 'warning');
      return;
    }
    const ok = await copyTextReliably(value);
    if (ok) {
      setCopiedOrderField(key);
      addToast(`${label} copied!`, 'success');
      setTimeout(() => setCopiedOrderField((prev) => (prev === key ? null : prev)), 1800);
    } else {
      addToast('Could not copy automatically. Please copy manually.', 'warning');
    }
  };

  const bdtRate = Math.max(1, Number(settings?.bdtExchangeRate || 120));
  const pendingDeposits = [...allDeposits]
    .filter(d => d.status === 'pending')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const pendingWithdrawals = [...allWithdrawals]
    .filter(w => w.status === 'pending')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const pendingOrders = [...allOrders]
    .filter(o => o.status === 'processing')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const pendingOrdersAmount = pendingOrders.reduce(
    (sum, o) => sum + Number(o.paidAmount !== undefined ? o.paidAmount : o.productPrice || 0),
    0
  );
  const recentUsers = [...allUsers]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 5);
  const recentOrders = [...allOrders]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 8);

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight">
            Crypto Earn Go Executive Overview
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Real-time synchronization console connected to Android production instances & Binance Smart Chain BEP-20.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-mono px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-bold flex items-center space-x-1.5">
            <Wifi className="w-3.5 h-3.5 text-emerald-400" />
            <span>Live Sync Active</span>
          </span>
          <span className="text-xs font-mono px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 font-bold">
            App Release: {settings?.appVersion || 'v2.5.0'}
          </span>
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            className="text-xs font-bold px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 flex items-center space-x-1.5 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-amber-400' : ''}`} />
            <span>{isRefreshing ? 'Syncing...' : 'Sync Now'}</span>
          </button>
        </div>
      </div>

      {/* KPI METRIC CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Total Volume */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
              Total BEP-20 Volume
            </span>
            <span className="text-2xl font-black text-white mt-1 block tabular-nums">
              ${adminStats?.totalVolume.toFixed(2) || '0.00'}{' '}
              <span className="text-xs font-semibold text-amber-400">USDT</span>
            </span>
            <span className="text-[11px] text-emerald-400 font-medium flex items-center space-x-1 mt-1">
              <TrendingUp className="w-3 h-3" />
              <span>Processed from real blockchain deposits</span>
            </span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
            <DollarSign className="w-6 h-6" />
          </div>
        </div>

        {/* Pending Product Orders */}
        <div
          onClick={() => setActiveTab('orders')}
          className="bg-slate-900 border border-slate-800 hover:border-cyan-500/40 rounded-2xl p-4 shadow-lg flex items-center justify-between cursor-pointer transition-colors"
        >
          <div>
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
              Pending Orders
            </span>
            <span className="text-2xl font-black text-cyan-400 mt-1 block tabular-nums">
              {adminStats?.pendingOrdersCount ?? pendingOrders.length}
            </span>
            <span className="text-[11px] text-slate-400 mt-1 block tabular-nums">
              Paid: ${(adminStats?.pendingOrdersAmount ?? pendingOrdersAmount).toFixed(2)} USDT
            </span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-cyan-500/20 text-cyan-400 flex items-center justify-center shrink-0">
            <ShoppingBag className="w-6 h-6" />
          </div>
        </div>

        {/* Pending Deposits */}
        <div
          onClick={() => setActiveTab('financials', 'deposits')}
          className="bg-slate-900 border border-slate-800 hover:border-amber-500/40 rounded-2xl p-4 shadow-lg flex items-center justify-between cursor-pointer transition-colors"
        >
          <div>
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
              Pending Deposits
            </span>
            <span className="text-2xl font-black text-amber-400 mt-1 block tabular-nums">
              {adminStats?.pendingDepositsCount || 0}
            </span>
            <span className="text-[11px] text-slate-400 mt-1 block tabular-nums">
              Volume: ${adminStats?.pendingDepositsAmount.toFixed(2) || '0.00'} USDT
            </span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
            <ArrowDownToLine className="w-6 h-6" />
          </div>
        </div>

        {/* Pending Withdrawals */}
        <div
          onClick={() => setActiveTab('financials', 'withdrawals')}
          className="bg-slate-900 border border-slate-800 hover:border-emerald-500/40 rounded-2xl p-4 shadow-lg flex items-center justify-between cursor-pointer transition-colors"
        >
          <div>
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
              Pending Withdrawals
            </span>
            <span className="text-2xl font-black text-emerald-400 mt-1 block tabular-nums">
              {adminStats?.pendingWithdrawalsCount || 0}
            </span>
            <span className="text-[11px] text-slate-400 mt-1 block tabular-nums">
              Required: ${adminStats?.pendingWithdrawalsAmount.toFixed(2) || '0.00'} USDT
            </span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
            <ArrowUpFromLine className="w-6 h-6" />
          </div>
        </div>

        {/* Registered Users */}
        <div
          onClick={() => setActiveTab('users')}
          className="bg-slate-900 border border-slate-800 hover:border-purple-500/40 rounded-2xl p-4 shadow-lg flex items-center justify-between cursor-pointer transition-colors"
        >
          <div>
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
              Registered Accounts
            </span>
            <span className="text-2xl font-black text-purple-400 mt-1 block tabular-nums">
              {adminStats?.totalUsers || 0}
            </span>
            <span className="text-[11px] text-slate-400 mt-1 block tabular-nums">
              Active: {adminStats?.activeUsers || 0} • Banned: {adminStats?.bannedUsers || 0}
            </span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center shrink-0">
            <Users className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* LIVE NEW / PENDING PRODUCT ORDERS OPENING QUEUE */}
      {pendingOrders.length > 0 && (
        <div className="bg-slate-900 border border-cyan-500/40 rounded-2xl p-5 space-y-4 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center space-x-2.5">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-black text-white uppercase tracking-wider">
                  New &amp; Pending Product Orders ({pendingOrders.length})
                </h2>
                <p className="text-[11px] text-slate-400">
                  Confirm delivery / mark Success or Cancel &amp; Refund immediately to buyer wallet.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className="text-xs text-cyan-400 hover:underline font-bold whitespace-nowrap shrink-0"
            >
              Open Full Order History
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {pendingOrders.slice(0, 6).map((ord) => {
              const buyer = allUsers.find((u) => u.id === ord.userId);
              const catalogProduct = products.find((p) => p.id === ord.productId);
              const rawImg = ord.productImage || catalogProduct?.image || '';
              const orderImageSrc = rawImg ? resolveProductImage(rawImg) : '';
              const imgBroken = Boolean(failedOrderImgIds[ord.id]) || !orderImageSrc;
              const qty = ord.quantity && ord.quantity > 0 ? ord.quantity : 1;
              const isDeliveryOnly = ord.paymentMode === 'delivery_only';
              const deliveryFee = typeof ord.deliveryCharge === 'number' ? ord.deliveryCharge : 0;
              const deliveryBdt = Math.round(deliveryFee * bdtRate);
              const paidAmt = ord.paidAmount !== undefined ? ord.paidAmount : ord.productPrice;
              const paidBdt = Math.round(paidAmt * bdtRate);
              const codDue = ord.dueOnDelivery ?? 0;
              const codDueBdt = Math.round(codDue * bdtRate);
              const customerName = ord.shippingInfo?.fullName || buyer?.name || 'Member';
              const customerPhone = ord.shippingInfo?.phone || buyer?.whatsappNumber || '';
              const customerAddress = ord.shippingInfo?.address || '';
              const customerCity = ord.shippingInfo?.city || '';
              const optionSummary = ord.selectedOptions
                ? Object.entries(ord.selectedOptions)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(' · ')
                : '';
              const quickCopyText = [
                `Order ID: ${ord.id}`,
                `Product: ${ord.productTitle}${optionSummary ? ` (${optionSummary})` : ''} ×${qty}`,
                `Paid: $${paidAmt.toFixed(2)} USDT (৳${paidBdt.toLocaleString()})${isDeliveryOnly ? ` | COD Due: $${codDue.toFixed(2)} (৳${codDueBdt.toLocaleString()})` : ''}`,
                `Customer: ${customerName}`,
                `Phone: ${customerPhone || 'N/A'}`,
                customerCity ? `City: ${customerCity}` : null,
                `Address: ${customerAddress || 'N/A'}`
              ]
                .filter(Boolean)
                .join('\n');
              const isBusy = processingOrderId === ord.id;

              return (
                <div
                  key={`pending-${ord.id}`}
                  className="bg-slate-950 rounded-xl p-3.5 border border-slate-800 space-y-3 text-xs"
                >
                  <div className="flex items-start gap-3">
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
                      className="relative w-14 h-14 rounded-xl overflow-hidden bg-slate-900 border border-slate-700 shrink-0 group disabled:cursor-default"
                      title={imgBroken ? 'No image' : 'Click to enlarge'}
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
                          <span className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                            <ZoomIn className="w-4 h-4" />
                          </span>
                        </>
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-500">
                          <Package className="w-6 h-6" />
                        </div>
                      )}
                    </button>

                    <div className="flex-1 min-w-0 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span className="font-bold text-white text-sm leading-snug">
                            {ord.productTitle}
                          </span>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700 tabular-nums">
                            ×{qty}
                          </span>
                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md uppercase bg-amber-500/20 text-amber-400 border border-amber-500/30">
                            PENDING
                          </span>
                        </div>
                        {optionSummary && (
                          <div className="text-[11px] text-cyan-300 font-medium mt-0.5">
                            {optionSummary}
                          </div>
                        )}
                        <div className="text-[10px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2">
                          <span className="font-mono text-cyan-400 font-bold">{ord.id}</span>
                          <span>·</span>
                          <span>{customerName}</span>
                          {customerPhone && (
                            <>
                              <span>·</span>
                              <span className="font-mono text-emerald-400">{customerPhone}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0 tabular-nums">
                        <div className="text-xs font-black text-amber-400">
                          ${paidAmt.toFixed(2)}
                        </div>
                        <div className="text-[11px] font-bold text-emerald-400">
                          ৳{paidBdt.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900/80 border border-slate-800 px-2.5 py-2 text-[11px]">
                    <span className={isDeliveryOnly ? 'text-cyan-300 font-bold' : 'text-emerald-400 font-bold'}>
                      {isDeliveryOnly
                        ? `Delivery Charge Paid ($${deliveryFee.toFixed(2)} / ৳${deliveryBdt.toLocaleString()}) · COD: $${codDue.toFixed(2)} (৳${codDueBdt.toLocaleString()})`
                        : deliveryFee > 0
                        ? `Full Paid (incl. $${deliveryFee.toFixed(2)} delivery)`
                        : 'Full Paid (Free delivery)'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyOrderField(`pq-all-${ord.id}`, quickCopyText, 'Order Summary')
                      }
                      className={`px-2 py-1 rounded-md text-[10px] font-bold inline-flex items-center space-x-1 border whitespace-nowrap shrink-0 transition-colors ${
                        copiedOrderField === `pq-all-${ord.id}`
                          ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                          : 'bg-slate-800 hover:bg-slate-700 text-amber-400 border-slate-700'
                      }`}
                    >
                      {copiedOrderField === `pq-all-${ord.id}` ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedOrderField === `pq-all-${ord.id}` ? 'Copied' : 'Copy Details'}</span>
                    </button>
                  </div>

                  {customerAddress && (
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300 bg-slate-900/60 px-2.5 py-1.5 rounded-lg border border-slate-800/80">
                      <span className="truncate select-all">
                        <MapPin className="w-3 h-3 text-cyan-400 inline mr-1" />
                        {customerCity ? `${customerCity} — ` : ''}
                        {customerAddress}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyOrderField(
                            `pq-addr-${ord.id}`,
                            `${customerCity ? `${customerCity}, ` : ''}${customerAddress}`,
                            'Delivery Address'
                          )
                        }
                        className="shrink-0 whitespace-nowrap px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[10px] font-bold"
                      >
                        {copiedOrderField === `pq-addr-${ord.id}` ? 'Copied' : 'Copy Addr'}
                      </button>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                    <span className="text-[10px] text-slate-500 tabular-nums">
                      {new Date(ord.createdAt).toLocaleString()}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAdminOrderAction(ord.id, 'cancel')}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 font-bold text-xs border border-rose-500/30 inline-flex items-center space-x-1 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{isBusy ? 'Working...' : 'Cancel & Refund'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAdminOrderAction(ord.id, 'complete')}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-md inline-flex items-center space-x-1 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
                      >
                        <CheckCircle className="w-3.5 h-3.5" />
                        <span>{isBusy ? 'Saving...' : 'Mark Success'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* IMMEDIATE APPROVAL ACTION QUEUES */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Pending Deposits Queue */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 shadow-lg">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <ArrowDownToLine className="w-5 h-5 text-amber-400" />
              <h2 className="text-sm font-black text-white uppercase tracking-wider">
                Pending Deposits Verification ({pendingDeposits.length})
              </h2>
            </div>
            <button
              onClick={() => setActiveTab('financials', 'deposits')}
              className="text-xs text-amber-400 hover:underline font-bold"
            >
              View All
            </button>
          </div>

          {pendingDeposits.length > 0 ? (
            <div className="space-y-3">
              {pendingDeposits.slice(0, 5).map((dep) => {
                const depBdt = dep.amountBdt ?? Number((dep.amount * (dep.bdtRate || bdtRate)).toFixed(2));
                const methodLabel = dep.network || 'USDT BEP-20';
                const fullDepTx = formatFullDepositTx(dep, bdtRate);
                return (
                  <div
                    key={dep.id}
                    className="bg-slate-950 rounded-xl p-3.5 border border-slate-800 space-y-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center space-x-2.5 min-w-0">
                        <DepositMarketLogo network={dep.network} className="w-9 h-9 rounded-xl shrink-0" />
                        <div className="min-w-0">
                          <div className="flex items-center flex-wrap gap-1.5">
                            <span className="font-bold text-white text-sm tabular-nums">
                              +${dep.amount.toFixed(2)} USDT
                            </span>
                            <span className="text-[11px] font-bold text-cyan-300 tabular-nums">
                              (৳{depBdt.toLocaleString()} BDT)
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-amber-300">
                              {methodLabel}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-400 block truncate mt-0.5">
                            from {dep.userName} ({dep.userId}) · <span className="font-mono text-cyan-400">{dep.id}</span>
                          </span>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/20 text-amber-400 font-bold border border-amber-500/30 shrink-0">
                        PENDING
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-300 bg-slate-900/60 p-1.5 rounded border border-slate-800/80">
                      <span className="break-all select-all leading-snug">
                        TrxID / TxHash: {dep.txHash}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyOrderField(`dep-hash-${dep.id}`, dep.txHash, 'Deposit TrxID / TxHash')}
                        className={`shrink-0 whitespace-nowrap px-2 py-1 rounded-md text-[10px] font-sans font-bold flex items-center space-x-1 transition-colors ${
                          copiedOrderField === `dep-hash-${dep.id}`
                            ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                            : 'bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700'
                        }`}
                      >
                        {copiedOrderField === `dep-hash-${dep.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedOrderField === `dep-hash-${dep.id}` ? 'Copied' : 'Copy TrxID'}</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-slate-500">
                          {new Date(dep.createdAt).toLocaleString()}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyOrderField(`dep-full-${dep.id}`, fullDepTx, 'Full Deposit Transaction')}
                          className={`whitespace-nowrap px-2 py-1 rounded-md text-[10px] font-bold flex items-center space-x-1 border transition-colors ${
                            copiedOrderField === `dep-full-${dep.id}`
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                              : 'bg-slate-900 hover:bg-slate-800 text-cyan-300 border-slate-700'
                          }`}
                        >
                          {copiedOrderField === `dep-full-${dep.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedOrderField === `dep-full-${dep.id}` ? 'Copied Full Tx' : 'Copy Full Tx'}</span>
                        </button>
                      </div>
                      <div className="flex space-x-2">
                        <button
                          type="button"
                          disabled={Boolean(processingDepIds[dep.id])}
                          onClick={() => handleDepositAction(dep.id, 'reject', 'Invalid TxHash or zero confirmation on BSC')}
                          className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 font-bold text-xs border border-rose-500/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {processingDepIds[dep.id] ? 'Working...' : 'Reject'}
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(processingDepIds[dep.id])}
                          onClick={() => handleDepositAction(dep.id, 'approve', `Verified (${methodLabel})`)}
                          className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {processingDepIds[dep.id] ? 'Processing...' : `Approve (${methodLabel})`}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-8 bg-slate-950/40 rounded-xl border border-slate-800/60 text-xs text-slate-500">
              <CheckCircle className="w-8 h-8 text-emerald-500/60 mx-auto mb-2" />
              All deposit requests have been processed.
            </div>
          )}
        </div>

        {/* Pending Withdrawals Queue */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 shadow-lg">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <ArrowUpFromLine className="w-5 h-5 text-emerald-400" />
              <h2 className="text-sm font-black text-white uppercase tracking-wider">
                Pending Withdrawals Payout ({pendingWithdrawals.length})
              </h2>
            </div>
            <button
              onClick={() => setActiveTab('financials', 'withdrawals')}
              className="text-xs text-emerald-400 hover:underline font-bold"
            >
              View All
            </button>
          </div>

          {pendingWithdrawals.length > 0 ? (
            <div className="space-y-3">
              {pendingWithdrawals.slice(0, 5).map((wth) => {
                const isBdt = wth.currency === 'BDT' || typeof wth.amountBdt === 'number';
                const methodLabel = wth.network || wth.methodId || 'USDT';
                const grossDisplay = isBdt
                  ? `৳${Number(wth.amountBdt ?? 0).toFixed(0)} BDT`
                  : `$${wth.amount.toFixed(2)} USDT`;
                const netDisplay = isBdt
                  ? `৳${Number(wth.finalAmountBdt ?? 0).toFixed(2)} BDT`
                  : `$${wth.finalAmount.toFixed(2)} USDT`;
                const fullWthTx = formatFullWithdrawalTx(wth, bdtRate);
                return (
                  <div
                    key={wth.id}
                    className="bg-slate-950 rounded-xl p-3.5 border border-slate-800 space-y-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center space-x-2.5 min-w-0">
                        <DepositMarketLogo
                          network={wth.methodId || wth.network}
                          className="w-9 h-9 rounded-xl shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center flex-wrap gap-1.5">
                            <span className="font-bold text-white text-sm tabular-nums">
                              {grossDisplay}
                            </span>
                            {isBdt && (
                              <span className="text-[11px] text-slate-400 tabular-nums">
                                (-${wth.amount.toFixed(2)} USDT)
                              </span>
                            )}
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-emerald-300">
                              {methodLabel}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-400 block truncate mt-0.5">
                            Payout to {wth.userName} ({wth.userId}) · <span className="font-mono text-cyan-400">{wth.id}</span>
                          </span>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/30 shrink-0 tabular-nums">
                        NET: {netDisplay}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-300 bg-slate-900/60 p-1.5 rounded border border-slate-800/80">
                      <span className="break-all select-all leading-snug">
                        {isBdt ? `${methodLabel} Account:` : 'To Address:'} {wth.toAddress}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyAddress(wth.id, wth.toAddress)}
                        className={`shrink-0 whitespace-nowrap px-2 py-1 rounded-md text-[10px] font-sans font-bold flex items-center space-x-1 transition-colors ${
                          copiedWthId === wth.id
                            ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                            : 'bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700'
                        }`}
                      >
                        {copiedWthId === wth.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedWthId === wth.id ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-slate-500">
                          {new Date(wth.createdAt).toLocaleString()}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyOrderField(`wth-full-${wth.id}`, fullWthTx, 'Full Withdrawal Transaction')}
                          className={`whitespace-nowrap px-2 py-1 rounded-md text-[10px] font-bold flex items-center space-x-1 border transition-colors ${
                            copiedOrderField === `wth-full-${wth.id}`
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                              : 'bg-slate-900 hover:bg-slate-800 text-cyan-300 border-slate-700'
                          }`}
                        >
                          {copiedOrderField === `wth-full-${wth.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedOrderField === `wth-full-${wth.id}` ? 'Copied Full Tx' : 'Copy Full Tx'}</span>
                        </button>
                      </div>
                      <div className="flex space-x-2">
                        <button
                          type="button"
                          disabled={Boolean(processingWthIds[wth.id])}
                          onClick={() => handleWithdrawalAction(wth.id, 'reject', 'Account under compliance review')}
                          className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 font-bold text-xs border border-rose-500/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {processingWthIds[wth.id] ? 'Working...' : 'Reject & Refund'}
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(processingWthIds[wth.id])}
                          onClick={() => handleWithdrawalAction(wth.id, 'approve')}
                          className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {processingWthIds[wth.id] ? 'Processing...' : `Approve (${methodLabel})`}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-8 bg-slate-950/40 rounded-xl border border-slate-800/60 text-xs text-slate-500">
              <CheckCircle className="w-8 h-8 text-emerald-500/60 mx-auto mb-2" />
              All withdrawal requests have been settled.
            </div>
          )}
        </div>
      </div>

      {/* LIVE REGISTRATIONS & ORDERS FEEDS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Latest User Registrations */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 shadow-lg">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <UserPlus className="w-5 h-5 text-purple-400" />
              <h2 className="text-sm font-black text-white uppercase tracking-wider">
                Latest User Registrations ({allUsers.length})
              </h2>
            </div>
            <button
              onClick={() => setActiveTab('users')}
              className="text-xs text-purple-400 hover:underline font-bold"
            >
              View All Users
            </button>
          </div>

          {recentUsers.length > 0 ? (
            <div className="space-y-2.5">
              {recentUsers.map((usr) => (
                <div
                  key={usr.id}
                  className="bg-slate-950 rounded-xl p-3 border border-slate-800 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    <img
                      src={usr.avatar}
                      alt={usr.name}
                      className="w-9 h-9 rounded-full object-cover border border-slate-700 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center space-x-1.5">
                        <span className="font-bold text-white truncate">{usr.name}</span>
                        <span className="text-[10px] font-mono text-amber-400 font-bold shrink-0">
                          {usr.id}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">{usr.email}</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] font-bold text-emerald-400 tabular-nums">
                      ${usr.balance.toFixed(2)} USDT
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {new Date(usr.createdAt).toLocaleString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8 bg-slate-950/40 rounded-xl border border-slate-800/60 text-xs text-slate-500">
              No registered users recorded yet.
            </div>
          )}
        </div>

        {/* Latest Product Orders */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <ShoppingBag className="w-5 h-5 text-cyan-400" />
              <h2 className="text-sm font-black text-white uppercase tracking-wider">
                Latest Product Orders ({allOrders.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className="text-xs text-cyan-400 hover:underline font-bold whitespace-nowrap shrink-0"
            >
              View All Orders
            </button>
          </div>

          {recentOrders.length > 0 ? (
            <div className="space-y-3 max-h-[680px] overflow-y-auto pr-0.5">
              {recentOrders.map((ord) => {
                const buyer = allUsers.find((u) => u.id === ord.userId);
                const catalogProduct = products.find((p) => p.id === ord.productId);
                const rawImg = ord.productImage || catalogProduct?.image || '';
                const orderImageSrc = rawImg ? resolveProductImage(rawImg) : '';
                const imgBroken = Boolean(failedOrderImgIds[ord.id]) || !orderImageSrc;

                const qty = ord.quantity && ord.quantity > 0 ? ord.quantity : 1;
                const isDeliveryOnly = ord.paymentMode === 'delivery_only';
                const deliveryFee = typeof ord.deliveryCharge === 'number' ? ord.deliveryCharge : 0;
                const deliveryBdt = Math.round(deliveryFee * bdtRate);
                const paidAmt = ord.paidAmount !== undefined ? ord.paidAmount : ord.productPrice;
                const paidBdt = Math.round(paidAmt * bdtRate);
                const subtotalBdt = Math.round(ord.productPrice * bdtRate);
                const codDue = ord.dueOnDelivery ?? 0;
                const codDueBdt = Math.round(codDue * bdtRate);

                const customerName = ord.shippingInfo?.fullName || buyer?.name || 'Member';
                const customerPhone = ord.shippingInfo?.phone || buyer?.whatsappNumber || '';
                const customerCity = ord.shippingInfo?.city || '';
                const customerPostal = ord.shippingInfo?.postalCode || '';
                const customerAddress = ord.shippingInfo?.address || '';
                const customerNote = ord.shippingInfo?.note || '';
                const customerEmail = ord.userEmail || buyer?.email || '';
                const optionSummary = ord.selectedOptions
                  ? Object.entries(ord.selectedOptions)
                      .map(([k, v]) => `${k}: ${v}`)
                      .join(' · ')
                  : '';
                const productCopyText = `${ord.productTitle}${optionSummary ? ` (${optionSummary})` : ''} x${qty}`;

                const paymentSummaryLabel = isDeliveryOnly
                  ? 'Delivery Charge Paid Only (Cash on Delivery Due)'
                  : deliveryFee > 0
                  ? 'Full Payment Completed (Product + Delivery Charge Paid)'
                  : 'Full Payment Completed (Free Delivery / No Charge)';

                const allCopyText = [
                  `Order ID: ${ord.id}`,
                  `Product: ${productCopyText}`,
                  `Payment Type: ${paymentSummaryLabel}`,
                  `Product Subtotal: $${ord.productPrice.toFixed(2)} USDT (৳${subtotalBdt.toLocaleString()})`,
                  `Delivery Charge: ${deliveryFee > 0 ? `$${deliveryFee.toFixed(2)} USDT (৳${deliveryBdt.toLocaleString()}) Paid` : 'Free / $0.00'}`,
                  `Paid Now: $${paidAmt.toFixed(2)} USDT (৳${paidBdt.toLocaleString()})`,
                  codDue > 0 ? `COD Due on Delivery: $${codDue.toFixed(2)} USDT (৳${codDueBdt.toLocaleString()})` : null,
                  `Customer Name: ${customerName}`,
                  `Phone Number: ${customerPhone || 'N/A'}`,
                  `Email: ${customerEmail || 'N/A'}`,
                  `User ID: ${ord.userId}`,
                  customerCity ? `City: ${customerCity}` : null,
                  customerPostal ? `Postal Code: ${customerPostal}` : null,
                  `Address: ${customerAddress || 'N/A'}`,
                  customerNote ? `Note: ${customerNote}` : null
                ]
                  .filter(Boolean)
                  .join('\n');

                return (
                  <div
                    key={ord.id}
                    className="bg-slate-950 rounded-xl p-3.5 border border-slate-800 space-y-3 text-xs"
                  >
                    {/* Order Summary Top Row with Product Picture */}
                    <div className="flex items-start gap-3">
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
                        className="relative w-16 h-16 rounded-xl overflow-hidden bg-slate-900 border border-slate-700 shrink-0 group disabled:cursor-default"
                        title={imgBroken ? 'No image' : 'Click to enlarge product photo'}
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
                            <span className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                              <ZoomIn className="w-4 h-4" />
                            </span>
                          </>
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-500">
                            <Package className="w-6 h-6" />
                          </div>
                        )}
                      </button>

                      <div className="flex-1 min-w-0 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center flex-wrap gap-1.5">
                            <span className="font-bold text-white text-sm leading-snug">
                              {ord.productTitle}
                            </span>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700 tabular-nums">
                              ×{qty}
                            </span>
                            <span
                              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md uppercase ${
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
                          {optionSummary && (
                            <div className="text-[11px] text-cyan-300 font-medium mt-0.5">
                              {optionSummary}
                            </div>
                          )}
                          <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[10px] text-slate-400 mt-1">
                            <span className="font-mono text-cyan-400 font-bold">{ord.id}</span>
                            <span>·</span>
                            <span>Account: {ord.userId}</span>
                            <span>·</span>
                            <span>{new Date(ord.createdAt).toLocaleString()}</span>
                          </div>
                        </div>

                        <div className="text-right shrink-0 tabular-nums">
                          <div className="text-xs font-black text-amber-400">
                            Paid: ${paidAmt.toFixed(2)}
                          </div>
                          <div className="text-[11px] font-bold text-emerald-400">
                            ৳{paidBdt.toLocaleString()} BDT
                          </div>
                          {codDue > 0 && (
                            <div className="text-[10px] font-bold text-cyan-300">
                              COD: ${codDue.toFixed(2)} (৳{codDueBdt.toLocaleString()})
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Explicit Payment & Delivery Charge Breakdown */}
                    <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-bold ${
                            isDeliveryOnly ? 'text-cyan-300' : 'text-emerald-400'
                          }`}
                        >
                          {isDeliveryOnly ? (
                            <Truck className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{paymentSummaryLabel}</span>
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded border tabular-nums ${
                            deliveryFee > 0
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : 'bg-slate-800 text-slate-300 border-slate-700'
                          }`}
                        >
                          {deliveryFee > 0
                            ? `Delivery Charge Paid: $${deliveryFee.toFixed(2)} (৳${deliveryBdt.toLocaleString()})`
                            : 'Delivery Charge: Free ($0.00)'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1.5 border-t border-slate-800/80 text-[10px] tabular-nums">
                        <div>
                          <span className="text-slate-500 block">Product Price</span>
                          <span className="text-white font-bold">
                            ${ord.productPrice.toFixed(2)} (৳{subtotalBdt.toLocaleString()})
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Delivery Charge</span>
                          <span className={deliveryFee > 0 ? 'text-emerald-400 font-bold' : 'text-slate-300 font-semibold'}>
                            {deliveryFee > 0 ? `$${deliveryFee.toFixed(2)} Paid` : 'Free ($0.00)'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Paid Online</span>
                          <span className="text-amber-400 font-bold">
                            ${paidAmt.toFixed(2)} (৳{paidBdt.toLocaleString()})
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Due on Delivery</span>
                          <span className={codDue > 0 ? 'text-cyan-300 font-bold' : 'text-emerald-400 font-bold'}>
                            {codDue > 0 ? `$${codDue.toFixed(2)} (৳${codDueBdt.toLocaleString()})` : '৳0 (Full Paid)'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Individual Copyable Customer Details */}
                    <div className="border-t border-slate-800/90 pt-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          Customer &amp; Delivery Details (1-Tap Copy)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyOrderField(`${ord.id}-all`, allCopyText, 'Full Order & Customer Details')
                          }
                          className={`px-2.5 py-1 rounded-md text-[10px] font-bold flex items-center space-x-1 whitespace-nowrap shrink-0 transition-colors border ${
                            copiedOrderField === `${ord.id}-all`
                              ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                              : 'bg-slate-800 hover:bg-slate-700 text-amber-400 border-slate-700'
                          }`}
                        >
                          {copiedOrderField === `${ord.id}-all` ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedOrderField === `${ord.id}-all` ? 'Copied All' : 'Copy All'}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {/* Recipient Name */}
                        <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[9px] font-bold text-slate-500 uppercase flex items-center space-x-1">
                              <UserIcon className="w-2.5 h-2.5 text-amber-400" />
                              <span>Customer Name</span>
                            </span>
                            <span className="text-[11px] font-bold text-white block truncate select-all">
                              {customerName}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyOrderField(`${ord.id}-name`, customerName, 'Customer Name')
                            }
                            className={`shrink-0 whitespace-nowrap px-2 py-1 rounded-md text-[10px] font-bold flex items-center space-x-1 border transition-colors ${
                              copiedOrderField === `${ord.id}-name`
                                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                            }`}
                          >
                            {copiedOrderField === `${ord.id}-name` ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedOrderField === `${ord.id}-name` ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>

                        {/* Phone Number */}
                        <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[9px] font-bold text-slate-500 uppercase flex items-center space-x-1">
                              <Phone className="w-2.5 h-2.5 text-emerald-400" />
                              <span>Phone Number</span>
                            </span>
                            <span className="text-[11px] font-mono font-bold text-emerald-400 block truncate select-all">
                              {customerPhone || 'Not provided'}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={!customerPhone}
                            onClick={() =>
                              handleCopyOrderField(`${ord.id}-phone`, customerPhone, 'Phone Number')
                            }
                            className={`shrink-0 whitespace-nowrap px-2 py-1 rounded-md text-[10px] font-bold flex items-center space-x-1 border transition-colors disabled:opacity-40 ${
                              copiedOrderField === `${ord.id}-phone`
                                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                            }`}
                          >
                            {copiedOrderField === `${ord.id}-phone` ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedOrderField === `${ord.id}-phone` ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>

                        {/* City / District */}
                        <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[9px] font-bold text-slate-500 uppercase block">
                              City / District
                            </span>
                            <span className="text-[11px] font-semibold text-slate-200 block truncate select-all">
                              {customerCity || 'Not provided'}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={!customerCity}
                            onClick={() =>
                              handleCopyOrderField(`${ord.id}-city`, customerCity, 'City / District')
                            }
                            className={`shrink-0 whitespace-nowrap px-2 py-1 rounded-md text-[10px] font-bold flex items-center space-x-1 border transition-colors disabled:opacity-40 ${
                              copiedOrderField === `${ord.id}-city`
                                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                            }`}
                          >
                            {copiedOrderField === `${ord.id}-city` ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedOrderField === `${ord.id}-city` ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>

                        {/* Postal Code (if provided) */}
                        {customerPostal && (
                          <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[9px] font-bold text-slate-500 uppercase block">
                                Postal Code
                              </span>
                              <span className="text-[11px] font-mono font-bold text-slate-200 block truncate select-all">
                                {customerPostal}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyOrderField(`${ord.id}-postal`, customerPostal, 'Postal Code')
                              }
                              className={`shrink-0 whitespace-nowrap px-2 py-1 rounded-md text-[10px] font-bold flex items-center space-x-1 border transition-colors ${
                                copiedOrderField === `${ord.id}-postal`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                              }`}
                            >
                              {copiedOrderField === `${ord.id}-postal` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedOrderField === `${ord.id}-postal` ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                        )}

                        {/* Email */}
                        <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[9px] font-bold text-slate-500 uppercase flex items-center space-x-1">
                              <Mail className="w-2.5 h-2.5 text-cyan-400" />
                              <span>Customer Email</span>
                            </span>
                            <span className="text-[11px] text-slate-200 block truncate select-all">
                              {customerEmail || 'Not provided'}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={!customerEmail}
                            onClick={() =>
                              handleCopyOrderField(`${ord.id}-email`, customerEmail, 'Customer Email')
                            }
                            className={`shrink-0 whitespace-nowrap px-2 py-1 rounded-md text-[10px] font-bold flex items-center space-x-1 border transition-colors disabled:opacity-40 ${
                              copiedOrderField === `${ord.id}-email`
                                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                            }`}
                          >
                            {copiedOrderField === `${ord.id}-email` ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedOrderField === `${ord.id}-email` ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>

                        {/* User ID */}
                        <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[9px] font-bold text-slate-500 uppercase block">
                              User ID
                            </span>
                            <span className="text-[11px] font-mono font-bold text-amber-400 block truncate select-all">
                              {ord.userId}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyOrderField(`${ord.id}-uid`, ord.userId, 'User ID')
                            }
                            className={`shrink-0 whitespace-nowrap px-2 py-1 rounded-md text-[10px] font-bold flex items-center space-x-1 border transition-colors ${
                              copiedOrderField === `${ord.id}-uid`
                                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                            }`}
                          >
                            {copiedOrderField === `${ord.id}-uid` ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedOrderField === `${ord.id}-uid` ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>

                        {/* Order ID */}
                        <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[9px] font-bold text-slate-500 uppercase block">
                              Order ID
                            </span>
                            <span className="text-[11px] font-mono font-bold text-cyan-400 block truncate select-all">
                              {ord.id}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyOrderField(`${ord.id}-orderId`, ord.id, 'Order ID')
                            }
                            className={`shrink-0 whitespace-nowrap px-2 py-1 rounded-md text-[10px] font-bold flex items-center space-x-1 border transition-colors ${
                              copiedOrderField === `${ord.id}-orderId`
                                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                            }`}
                          >
                            {copiedOrderField === `${ord.id}-orderId` ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedOrderField === `${ord.id}-orderId` ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>

                        {/* Full Address */}
                        <div className="sm:col-span-2 bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[9px] font-bold text-slate-500 uppercase flex items-center space-x-1">
                              <MapPin className="w-2.5 h-2.5 text-cyan-400" />
                              <span>Full Address</span>
                            </span>
                            <span className="text-[11px] text-slate-200 block break-words select-all leading-snug">
                              {customerAddress || 'Not provided'}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={!customerAddress}
                            onClick={() =>
                              handleCopyOrderField(`${ord.id}-address`, customerAddress, 'Delivery Address')
                            }
                            className={`shrink-0 whitespace-nowrap px-2 py-1 rounded-md text-[10px] font-bold flex items-center space-x-1 border transition-colors disabled:opacity-40 ${
                              copiedOrderField === `${ord.id}-address`
                                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                            }`}
                          >
                            {copiedOrderField === `${ord.id}-address` ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedOrderField === `${ord.id}-address` ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>

                        {/* Delivery Note (if present) */}
                        {customerNote && (
                          <div className="sm:col-span-2 bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[9px] font-bold text-slate-500 uppercase flex items-center space-x-1">
                                <FileText className="w-2.5 h-2.5 text-amber-400" />
                                <span>Delivery Note</span>
                              </span>
                              <span className="text-[11px] text-amber-300 block break-words select-all leading-snug">
                                {customerNote}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyOrderField(`${ord.id}-note`, customerNote, 'Delivery Note')
                              }
                              className={`shrink-0 whitespace-nowrap px-2 py-1 rounded-md text-[10px] font-bold flex items-center space-x-1 border transition-colors ${
                                copiedOrderField === `${ord.id}-note`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                              }`}
                            >
                              {copiedOrderField === `${ord.id}-note` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedOrderField === `${ord.id}-note` ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Admin Order Action Controls (Success / Cancel & Refund) */}
                    {ord.status !== 'cancelled' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-800/90">
                        <span className="text-[10px] text-slate-400">
                          {ord.status === 'processing'
                            ? 'Awaiting admin decision (Confirm Success or Cancel & Refund).'
                            : 'Order marked successful. Admin can still cancel & refund if needed.'}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={processingOrderId === ord.id}
                            onClick={() => handleAdminOrderAction(ord.id, 'cancel')}
                            className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 font-bold text-xs border border-rose-500/30 inline-flex items-center space-x-1 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>{processingOrderId === ord.id ? 'Working...' : 'Cancel & Refund'}</span>
                          </button>
                          {ord.status === 'processing' && (
                            <button
                              type="button"
                              disabled={processingOrderId === ord.id}
                              onClick={() => handleAdminOrderAction(ord.id, 'complete')}
                              className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-md inline-flex items-center space-x-1 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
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
          ) : (
            <div className="text-center py-8 bg-slate-950/40 rounded-xl border border-slate-800/60 text-xs text-slate-500">
              No product orders placed yet.
            </div>
          )}
        </div>
      </div>

      {/* Product Photo Zoom Modal */}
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
