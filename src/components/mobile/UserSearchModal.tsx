import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../utils/apiTransport';
import { PublicUserProfile, Product } from '../../types';
import { VerifiedBadge } from '../VerifiedBadge';
import { VolumeVBadge } from '../VolumeVBadge';
import { PaymentBadgeChip, VerifiedContactChips } from '../PaymentMethodLogos';
import { CountryFlag, getCountryByCode } from '../CountrySelector';
import {
  Search,
  X,
  Loader2,
  AlertCircle,
  Layers,
  Award,
  Wallet,
  ListChecks,
  ShoppingBag,
  User as UserIcon,
  ChevronRight,
  Package
} from 'lucide-react';

interface UserSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type SearchMode = 'all' | 'products' | 'user';

export const UserSearchModal: React.FC<UserSearchModalProps> = ({ isOpen, onClose }) => {
  const { products, settings, openProductInCatalog, t, tr } = useApp();
  const [searchMode, setSearchMode] = useState<SearchMode>('all');
  const [searchText, setSearchText] = useState('');
  const [isSearchingUser, setIsSearchingUser] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchedProfile, setSearchedProfile] = useState<PublicUserProfile | null>(null);
  const [hasSubmittedSearch, setHasSubmittedSearch] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const inputRef = useRef<HTMLInputElement>(null);

  const bdtRate = Math.max(1, Number(settings?.bdtExchangeRate || 120));

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 60);
    } else {
      setSearchError(null);
      setHasSubmittedSearch(false);
    }
  }, [isOpen]);

  const availableProducts = useMemo(
    () => products.filter((p) => p.isAvailable !== false),
    [products]
  );

  const matchingProducts = useMemo(() => {
    if (searchMode === 'user') return [];
    const q = searchText.trim().toLowerCase();
    if (!q) return [];
    return availableProducts.filter((p) => {
      const title = (p.title || '').toLowerCase();
      const cat = (p.category || '').toLowerCase();
      const desc = (p.description || '').toLowerCase();
      return title.includes(q) || cat.includes(q) || desc.includes(q);
    });
  }, [availableProducts, searchText, searchMode]);

  const featuredProducts = useMemo(
    () => availableProducts.slice(0, 4),
    [availableProducts]
  );

  const runUserLookup = async (rawQuery: string, options?: { silentIfNotFound?: boolean }) => {
    const cleaned = rawQuery.trim();
    if (!cleaned || cleaned.includes('@')) {
      if (!options?.silentIfNotFound) {
        setSearchedProfile(null);
        setSearchError(
          cleaned.includes('@')
            ? tr(
                'Search is strictly by User ID only (email addresses are not allowed).',
                'শুধুমাত্র ইউজার আইডি দিয়েই সার্চ করা যাবে (ইমেইল নয়)।'
              )
            : tr('Please enter a User ID (e.g. CEG-882941).', 'অনুগ্রহ করে একটি ইউজার আইডি লিখুন (যেমন: CEG-882941)।')
        );
      }
      return null;
    }

    setIsSearchingUser(true);
    if (!options?.silentIfNotFound) {
      setSearchError(null);
    }
    try {
      const res = await apiFetch(`/api/users/search?userId=${encodeURIComponent(cleaned)}`);
      const data = await res.json();
      if (res.ok && data?.profile) {
        setSearchedProfile(data.profile);
        setSearchError(null);
        return data.profile as PublicUserProfile;
      }
      setSearchedProfile(null);
      if (!options?.silentIfNotFound) {
        setSearchError(
          data?.error || tr('No profile found for this User ID.', 'এই ইউজার আইডির কোনো প্রোফাইল পাওয়া যায়নি।')
        );
      }
      return null;
    } catch {
      if (!options?.silentIfNotFound) {
        setSearchError(
          tr('Could not connect to server. Please try again.', 'সার্ভারের সাথে সংযোগ করা যায়নি। আবার চেষ্টা করুন।')
        );
      }
      return null;
    } finally {
      setIsSearchingUser(false);
    }
  };

  // Auto-lookup User ID when user types an ID-shaped code (e.g. CEG-882941)
  useEffect(() => {
    if (!isOpen || searchMode === 'products') return;
    const cleaned = searchText.trim();
    if (!/^[a-z]{2,8}-\d{2,}$/i.test(cleaned)) {
      if (!cleaned) {
        setSearchedProfile(null);
      }
      return;
    }
    const timer = setTimeout(() => {
      void runUserLookup(cleaned, { silentIfNotFound: searchMode === 'all' });
    }, 240);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText, searchMode, isOpen]);

  if (!isOpen) return null;

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = searchText.trim();
    setHasSubmittedSearch(true);

    if (!cleaned) {
      setSearchedProfile(null);
      setSearchError(
        searchMode === 'products'
          ? tr('Please enter a product name to search.', 'অনুগ্রহ করে প্রোডাক্টের নাম লিখুন।')
          : searchMode === 'user'
          ? tr('Please enter a User ID (e.g. CEG-882941).', 'অনুগ্রহ করে একটি ইউজার আইডি লিখুন (যেমন: CEG-882941)।')
          : tr(
              'Enter a product name or User ID (e.g. CEG-882941).',
              'প্রোডাক্টের নাম অথবা ইউজার আইডি (যেমন: CEG-882941) লিখুন।'
            )
      );
      return;
    }

    if (searchMode === 'products') {
      setSearchedProfile(null);
      if (matchingProducts.length === 0) {
        setSearchError(
          tr('No matching products found.', 'এই নামে কোনো প্রোডাক্ট পাওয়া যায়নি।')
        );
      } else {
        setSearchError(null);
      }
      return;
    }

    if (searchMode === 'user') {
      await runUserLookup(cleaned, { silentIfNotFound: false });
      return;
    }

    // Unified "all" mode: search products AND lookup User ID
    const profile = await runUserLookup(cleaned, { silentIfNotFound: true });
    if (!profile && matchingProducts.length === 0) {
      setSearchError(
        cleaned.includes('@')
          ? tr(
              'No product matched. User search accepts User ID only (not email).',
              'কোনো প্রোডাক্ট পাওয়া যায়নি। ইউজার খুঁজতে শুধুমাত্র ইউজার আইডি ব্যবহার করুন।'
            )
          : tr(
              'No matching product or User ID found.',
              'এই নামে কোনো প্রোডাক্ট বা ইউজার আইডি পাওয়া যায়নি।'
            )
      );
    } else {
      setSearchError(null);
    }
  };

  const handleSelectProduct = (product: Product) => {
    openProductInCatalog(product.id);
    onClose();
  };

  const handleSwitchMode = (nextMode: SearchMode) => {
    setSearchMode(nextMode);
    setSearchError(null);
    setHasSubmittedSearch(false);
    if (nextMode === 'products') {
      setSearchedProfile(null);
    }
    setTimeout(() => inputRef.current?.focus(), 40);
  };

  const placeholderText =
    searchMode === 'products'
      ? tr('Search product name or category...', 'প্রোডাক্টের নাম বা ক্যাটাগরি লিখুন...')
      : searchMode === 'user'
      ? t.home.enterUserIdPlaceholder
      : tr('Product name or User ID (e.g. CEG-882941)...', 'প্রোডাক্টের নাম বা ইউজার আইডি (যেমন: CEG-882941)...');

  const showProductSection = searchMode !== 'user' && matchingProducts.length > 0;
  const showUserSection = searchMode !== 'products' && Boolean(searchedProfile);
  const isEmptyQuery = searchText.trim().length === 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-end sm:items-center justify-center pt-safe px-safe sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-3xl w-full max-w-md max-h-[88vh] flex flex-col shadow-2xl overflow-hidden pb-safe sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-4 py-3 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2">
            <Search className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-extrabold text-white">
              {searchedProfile
                ? t.home.userProfileView
                : tr('Search Products & User ID', 'প্রোডাক্ট ও ইউজার আইডি সার্চ')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors"
            aria-label="Close Search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Controls */}
        <div className="p-3.5 border-b border-slate-800/80 bg-slate-950/40 space-y-2.5 shrink-0">
          {/* Segmented Mode Tabs: All / Products / User ID */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800">
            <button
              type="button"
              onClick={() => handleSwitchMode('all')}
              className={`min-h-[36px] px-2 rounded-lg text-[11px] font-bold flex items-center justify-center space-x-1 transition-colors ${
                searchMode === 'all'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Search className="w-3 h-3 shrink-0" />
              <span>{tr('Both', 'সবগুলো')}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('products')}
              className={`min-h-[36px] px-2 rounded-lg text-[11px] font-bold flex items-center justify-center space-x-1 transition-colors ${
                searchMode === 'products'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ShoppingBag className="w-3 h-3 shrink-0" />
              <span>{t.nav.products}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('user')}
              className={`min-h-[36px] px-2 rounded-lg text-[11px] font-bold flex items-center justify-center space-x-1 transition-colors ${
                searchMode === 'user'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <UserIcon className="w-3 h-3 shrink-0" />
              <span>{tr('User ID', 'ইউজার আইডি')}</span>
            </button>
          </div>

          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <input
                ref={inputRef}
                type="text"
                value={searchText}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  if (searchError) setSearchError(null);
                  if (hasSubmittedSearch) setHasSubmittedSearch(false);
                }}
                placeholder={placeholderText}
                aria-label={tr('Search product name or User ID', 'প্রোডাক্টের নাম বা ইউজার আইডি সার্চ')}
                className="w-full min-h-[44px] bg-slate-950 border border-slate-800 rounded-xl pl-3 pr-9 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchText('');
                    setSearchError(null);
                    setSearchedProfile(null);
                    setHasSubmittedSearch(false);
                    setTimeout(() => inputRef.current?.focus(), 30);
                  }}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-white rounded-lg"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={isSearchingUser}
              className="min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-extrabold text-xs flex items-center justify-center space-x-1.5 shrink-0 shadow-md shadow-amber-500/15 disabled:opacity-60 transition-all"
            >
              {isSearchingUser ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>{t.home.search}</span>
            </button>
          </form>

          <div className="flex items-center justify-between text-[10px] text-slate-400 px-0.5">
            <span>
              {searchMode === 'products'
                ? tr(
                    `${availableProducts.length} products available`,
                    `${availableProducts.length}টি প্রোডাক্ট রয়েছে`
                  )
                : tr('Example ID: CEG-882941 · Or type product name', 'উদাহরণ আইডি: CEG-882941 · অথবা প্রোডাক্টের নাম লিখুন')}
            </span>
            {(searchedProfile || searchText) && (
              <button
                type="button"
                onClick={() => {
                  setSearchedProfile(null);
                  setSearchText('');
                  setSearchError(null);
                  setHasSubmittedSearch(false);
                  setTimeout(() => inputRef.current?.focus(), 40);
                }}
                className="text-amber-400 hover:underline font-semibold shrink-0 ml-2"
              >
                {tr('Reset', 'রিসেট')}
              </button>
            )}
          </div>

          {searchError && (
            <div className="flex items-center space-x-1.5 text-[11px] text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-xl px-2.5 py-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{searchError}</span>
            </div>
          )}
        </div>

        {/* Scrollable Result Body */}
        <div className="p-4 space-y-4 overflow-y-auto">
          {/* 1. MATCHING PRODUCTS SECTION */}
          {showProductSection && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-extrabold text-white flex items-center space-x-1.5">
                  <ShoppingBag className="w-3.5 h-3.5 text-amber-400" />
                  <span>
                    {tr('Matching Products', 'মিলে যাওয়া প্রোডাক্ট')} ({matchingProducts.length})
                  </span>
                </h4>
                <span className="text-[10px] text-slate-400">
                  {tr('Tap to view & order', 'দেখতে বা অর্ডার করতে ট্যাপ করুন')}
                </span>
              </div>

              <div className="space-y-2">
                {matchingProducts.map((product) => {
                  const bdtPrice = Number((product.price * bdtRate).toFixed(0));
                  const imgBroken = Boolean(failedImages[product.id]) || !product.image;
                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => handleSelectProduct(product)}
                      className="w-full min-h-[68px] p-2.5 rounded-2xl bg-slate-950/90 hover:bg-slate-800/90 border border-slate-800 hover:border-amber-500/50 flex items-center justify-between gap-3 text-left transition-all group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-xl bg-slate-900 border border-slate-800 overflow-hidden shrink-0 flex items-center justify-center">
                          {imgBroken ? (
                            <Package className="w-5 h-5 text-slate-500" />
                          ) : (
                            <img
                              src={product.image}
                              alt={product.title}
                              onError={() =>
                                setFailedImages((prev) => ({ ...prev, [product.id]: true }))
                              }
                              className="w-full h-full object-cover"
                            />
                          )}
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-extrabold text-white truncate group-hover:text-amber-300 transition-colors">
                            {product.title}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {product.category}
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums">
                              {product.stock > 0
                                ? tr(`Stock: ${product.stock}`, `স্টক: ${product.stock}`)
                                : tr('Out of Stock', 'স্টক শেষ')}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-xs font-black tabular-nums">
                            <span className="text-amber-400">${product.price.toFixed(2)}</span>
                            <span className="text-slate-600">·</span>
                            <span className="text-emerald-400 text-[11px]">
                              ৳{bdtPrice.toLocaleString()}
                            </span>
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-amber-400 shrink-0 transition-colors" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. MATCHED USER PROFILE SECTION */}
          {showUserSection && searchedProfile && (
            <>
              {/* Identity Header: 1st Blue/Verified Badge, 2nd V-Badge, LAST (far right side) Country Flag */}
              <div className="flex items-center space-x-3.5 bg-slate-950/80 border border-slate-800 rounded-2xl p-3">
                <img
                  src={searchedProfile.avatar}
                  alt={searchedProfile.name}
                  className="w-14 h-14 rounded-2xl object-cover border-2 border-amber-500/40 shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center space-x-1.5 flex-wrap min-w-0">
                      <h4 className="text-base font-extrabold text-white truncate max-w-[155px]">
                        {searchedProfile.name}
                      </h4>
                      {searchedProfile.isVerified && (
                        <VerifiedBadge variant="colorful" size="md" />
                      )}
                      {searchedProfile.hasVolumeVBadge && (
                        <VolumeVBadge size="md" />
                      )}
                    </div>
                    {searchedProfile.isVerified && searchedProfile.country && (
                      <span
                        className="shrink-0"
                        title={getCountryByCode(searchedProfile.country)?.name || searchedProfile.country}
                      >
                        <CountryFlag code={searchedProfile.country} className="w-6 h-4" />
                      </span>
                    )}
                  </div>
                  <div className="flex items-center flex-wrap gap-x-2 gap-y-1 mt-1">
                    <span className="text-[11px] font-mono font-bold text-amber-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                      {searchedProfile.id}
                    </span>
                    <span
                      className={`text-[10px] font-bold uppercase ${
                        searchedProfile.status === 'active'
                          ? 'text-emerald-400'
                          : searchedProfile.status === 'suspended'
                          ? 'text-amber-400'
                          : 'text-rose-400'
                      }`}
                    >
                      · {searchedProfile.status}
                    </span>
                    {searchedProfile.isVerified && searchedProfile.country && (
                      <span className="text-[11px] font-semibold text-slate-300">
                        · {getCountryByCode(searchedProfile.country)?.name || searchedProfile.country}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Level & Badge Summary */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-1">
                  <div className="flex items-center space-x-1.5 text-[10px] font-bold text-slate-400 uppercase">
                    <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span>Level</span>
                  </div>
                  <div className="text-sm font-black text-white tabular-nums">
                    Level {searchedProfile.level}
                  </div>
                  <div className="text-[11px] font-bold text-sky-400">
                    {searchedProfile.levelTitle}
                  </div>
                </div>

                <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-1">
                  <div className="flex items-center space-x-1.5 text-[10px] font-bold text-slate-400 uppercase">
                    <Award className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>Badge</span>
                  </div>
                  <div className="text-xs font-extrabold text-amber-300 leading-snug pt-0.5 flex items-center space-x-1.5">
                    <span>{searchedProfile.badgeTitle}</span>
                    {searchedProfile.hasVolumeVBadge && <VolumeVBadge size="sm" />}
                  </div>
                  <div className="text-[10px] text-slate-400 tabular-nums">
                    {searchedProfile.hasVolumeVBadge
                      ? 'Colorful V-Badge ($200+ Deposit VIP)'
                      : `Total Volume: $${searchedProfile.totalTransactionVolume.toFixed(2)}`}
                  </div>
                </div>
              </div>

              {/* Colorful V-Badge Showcase Banner */}
              {searchedProfile.hasVolumeVBadge && (
                <div className="rounded-xl bg-gradient-to-r from-amber-500/15 via-rose-500/10 to-emerald-500/15 border border-amber-500/35 p-3 flex items-center space-x-3">
                  <VolumeVBadge size="lg" showTooltip={false} />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-amber-300">
                      $200+ Deposit Colorful V-Badge
                    </div>
                    <div className="text-[11px] text-slate-300 tabular-nums">
                      Total Volume: ${searchedProfile.totalTransactionVolume.toFixed(2)} USDT
                    </div>
                  </div>
                </div>
              )}

              {/* Verified User Wallet Logos & Direct Contact */}
              {searchedProfile.isVerified &&
                (searchedProfile.paymentBadges.length > 0 ||
                  searchedProfile.whatsappNumber ||
                  searchedProfile.telegramLink) && (
                  <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-2.5">
                    <div className="flex items-center space-x-1.5 text-[11px] font-bold text-slate-300">
                      <Wallet className="w-3.5 h-3.5 text-amber-400" />
                      <span>Payment Methods & Direct Contact</span>
                    </div>
                    {searchedProfile.paymentBadges.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {searchedProfile.paymentBadges.map((method) => (
                          <PaymentBadgeChip key={method} method={method} compact />
                        ))}
                      </div>
                    )}
                    {(searchedProfile.whatsappNumber || searchedProfile.telegramLink) && (
                      <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                        <div className="text-[10px] font-bold text-slate-400">
                          Tap logo to message directly:
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <VerifiedContactChips
                            whatsappNumber={searchedProfile.whatsappNumber}
                            telegramLink={searchedProfile.telegramLink}
                            showMessageHint
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

              {/* Financial & Tasks Stats Grid */}
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-2.5 text-center">
                  <div className="text-[10px] font-bold text-emerald-300">Total Deposit</div>
                  <div className="text-sm font-black text-white tabular-nums mt-1">
                    ${searchedProfile.totalDeposited.toFixed(2)}
                  </div>
                  <div className="text-[9px] text-emerald-400/80 font-mono">USDT</div>
                </div>

                <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-2.5 text-center">
                  <div className="text-[10px] font-bold text-amber-300">Total Withdrawn</div>
                  <div className="text-sm font-black text-white tabular-nums mt-1">
                    ${searchedProfile.totalWithdrawn.toFixed(2)}
                  </div>
                  <div className="text-[9px] text-amber-400/80 font-mono">USDT</div>
                </div>

                <div className="rounded-xl bg-sky-500/10 border border-sky-500/25 p-2.5 text-center">
                  <div className="text-[10px] font-bold text-sky-300">Tasks Done</div>
                  <div className="text-sm font-black text-white tabular-nums mt-1">
                    {searchedProfile.completedTasksCount}
                  </div>
                  <div className="text-[9px] text-sky-400/80">Claims Completed</div>
                </div>
              </div>

              {/* Completed Tasks List */}
              <div className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
                <div className="px-3 py-2.5 border-b border-slate-800 flex items-center justify-between">
                  <div className="flex items-center space-x-1.5 text-xs font-bold text-white">
                    <ListChecks className="w-4 h-4 text-emerald-400" />
                    <span>Completed Tasks</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-900 text-slate-300 tabular-nums">
                    Total {searchedProfile.completedTasksCount}
                  </span>
                </div>

                {searchedProfile.recentCompletedTasks.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500">
                    This user has not completed any tasks yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/70 max-h-48 overflow-y-auto">
                    {searchedProfile.recentCompletedTasks.map((task) => (
                      <div
                        key={task.id}
                        className="px-3 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-200 truncate">
                            {task.title}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {new Date(task.completedAt).toLocaleString()}
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] font-extrabold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded-lg tabular-nums">
                          +${task.rewardAmount.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* 3. EMPTY / QUICK GUIDE & POPULAR PRODUCTS STATE */}
          {!showProductSection && !showUserSection && (
            <div className="space-y-4">
              {isEmptyQuery ? (
                <>
                  <div className="py-3 text-center space-y-1.5">
                    <div className="w-11 h-11 rounded-full bg-slate-800/80 border border-slate-700 flex items-center justify-center mx-auto text-amber-400">
                      <Search className="w-5 h-5" />
                    </div>
                    <p className="text-xs font-bold text-white">
                      {searchMode === 'products'
                        ? tr('Search Any Product', 'যেকোনো প্রোডাক্ট খুঁজুন')
                        : searchMode === 'user'
                        ? t.home.userIdSearch
                        : tr('One Search for Products & Users', 'এক সার্চেই প্রোডাক্ট ও ইউজার খুঁজুন')}
                    </p>
                    <p className="text-[11px] text-slate-400 max-w-[265px] mx-auto">
                      {searchMode === 'products'
                        ? tr(
                            'Type a product name or category to jump straight to it.',
                            'যেকোনো প্রোডাক্টের নাম বা ক্যাটাগরি লিখে সহজেই খুঁজে বের করুন।'
                          )
                        : searchMode === 'user'
                        ? tr(
                            'Enter any User ID above to view their verified badges and profile info.',
                            'যেকোনো ইউজারের ব্যাজ ও প্রোফাইল দেখতে উপরে ইউজার আইডি লিখুন।'
                          )
                        : tr(
                            'Type a product name to browse items, or enter a User ID (like CEG-882941) to inspect a user profile.',
                            'প্রোডাক্টের নাম লিখে পণ্য খুঁজুন অথবা ইউজার আইডি (যেমন: CEG-882941) দিয়ে ইউজার প্রোফাইল দেখুন।'
                          )}
                    </p>
                  </div>

                  {searchMode !== 'products' && (
                    <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-slate-300">
                          {tr('Quick User ID Lookup', 'দ্রুত ইউজার আইডি টেস্ট করুন')}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono">CEG-882941</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchText('CEG-882941');
                          setHasSubmittedSearch(true);
                          void runUserLookup('CEG-882941', { silentIfNotFound: false });
                        }}
                        className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-400 text-[11px] font-bold shrink-0 transition-colors"
                      >
                        {tr('Check CEG-882941', 'চেক করুন')}
                      </button>
                    </div>
                  )}

                  {searchMode !== 'user' && featuredProducts.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold text-slate-400">
                        {tr('Popular Products', 'জনপ্রিয় প্রোডাক্টসমূহ')}
                      </div>
                      <div className="space-y-2">
                        {featuredProducts.map((product) => {
                          const bdtPrice = Number((product.price * bdtRate).toFixed(0));
                          const imgBroken = Boolean(failedImages[product.id]) || !product.image;
                          return (
                            <button
                              key={product.id}
                              type="button"
                              onClick={() => handleSelectProduct(product)}
                              className="w-full min-h-[60px] p-2.5 rounded-2xl bg-slate-950/90 hover:bg-slate-800/90 border border-slate-800 hover:border-amber-500/40 flex items-center justify-between gap-3 text-left transition-all group"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 overflow-hidden shrink-0 flex items-center justify-center">
                                  {imgBroken ? (
                                    <Package className="w-4 h-4 text-slate-500" />
                                  ) : (
                                    <img
                                      src={product.image}
                                      alt={product.title}
                                      onError={() =>
                                        setFailedImages((prev) => ({ ...prev, [product.id]: true }))
                                      }
                                      className="w-full h-full object-cover"
                                    />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-white truncate group-hover:text-amber-300">
                                    {product.title}
                                  </div>
                                  <div className="text-[10px] text-slate-400 tabular-nums">
                                    ${product.price.toFixed(2)} · ৳{bdtPrice.toLocaleString()}
                                  </div>
                                </div>
                              </div>
                              <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-amber-400 shrink-0" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                !isSearchingUser && (
                  <div className="py-8 text-center space-y-2">
                    <div className="w-11 h-11 rounded-full bg-slate-800/80 border border-slate-700 flex items-center justify-center mx-auto text-slate-400">
                      <Search className="w-5 h-5" />
                    </div>
                    <p className="text-xs font-bold text-slate-300">
                      {searchMode === 'products'
                        ? tr('No matching products found', 'কোনো প্রোডাক্ট পাওয়া যায়নি')
                        : hasSubmittedSearch
                        ? tr('No matching product or User ID found', 'কোনো প্রোডাক্ট বা ইউজার আইডি পাওয়া যায়নি')
                        : searchMode === 'user'
                        ? tr('Press Search to look up this User ID', 'এই ইউজার আইডি খুঁজতে Search বাটনে চাপুন')
                        : tr('No product matched — tap Search to check User ID', 'প্রোডাক্ট পাওয়া যায়নি — ইউজার আইডি খুঁজতে Search চাপুন')}
                    </p>
                  </div>
                )
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
