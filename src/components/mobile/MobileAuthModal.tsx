import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../utils/apiTransport';
import { normalizeReferralCodeInput } from '../../utils/publicUrl';
import {
  X,
  Mail,
  Lock,
  User,
  ArrowRight,
  Gift,
  CheckCircle2,
  ArrowLeft,
  AlertCircle,
  Globe,
  Eye,
  EyeOff,
  Loader2
} from 'lucide-react';
import { LanguageToggle } from '../LanguageToggle';

interface SavedGoogleAccount {
  email: string;
  name: string;
  avatar: string;
}

interface MobileAuthModalProps {
  mandatory?: boolean;
}

const SAVED_GOOGLE_STORAGE_KEY = 'ceg_saved_google_accounts';

const DEFAULT_GOOGLE_ACCOUNTS: SavedGoogleAccount[] = [];

function createInitialAvatarDataUrl(label: string): string {
  const initial = String(label || 'C').trim().charAt(0).toUpperCase() || 'C';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#d97706"/></linearGradient></defs><rect width="96" height="96" rx="48" fill="url(#g)"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#0f172a" font-family="Arial,sans-serif" font-weight="800" font-size="40">${initial}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function loadSavedGoogleAccounts(): SavedGoogleAccount[] {
  if (typeof window === 'undefined') return DEFAULT_GOOGLE_ACCOUNTS;
  try {
    const raw = localStorage.getItem(SAVED_GOOGLE_STORAGE_KEY);
    if (!raw) return DEFAULT_GOOGLE_ACCOUNTS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // ignore parse error
  }
  return DEFAULT_GOOGLE_ACCOUNTS;
}

function saveGoogleAccount(account: SavedGoogleAccount) {
  if (typeof window === 'undefined') return;
  try {
    const current = loadSavedGoogleAccounts();
    const cleanEmail = account.email.trim().toLowerCase();
    const filtered = current.filter((a) => a.email.trim().toLowerCase() !== cleanEmail);
    const updated = [{ ...account, email: cleanEmail }, ...filtered].slice(0, 5);
    localStorage.setItem(SAVED_GOOGLE_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage failure
  }
}

export const MobileAuthModal: React.FC<MobileAuthModalProps> = ({ mandatory = false }) => {
  const {
    currentUser,
    isAuthModalOpen,
    setIsAuthModalOpen,
    loginUser,
    registerUser,
    googleSignIn,
    pendingReferralCode,
    realtimeConnected,
    t,
    tr
  } = useApp();

  const [mode, setMode] = useState<'login' | 'register' | 'google'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [googleEmail, setGoogleEmail] = useState('');
  const [googleName, setGoogleName] = useState('');
  const [savedAccounts, setSavedAccounts] = useState<SavedGoogleAccount[]>(DEFAULT_GOOGLE_ACCOUNTS);
  const [referralCode, setReferralCode] = useState('');
  const [referrerInfo, setReferrerInfo] = useState<{
    valid: boolean;
    referrerName: string | null;
    bonusPercent: number;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const isVisible = mandatory || isAuthModalOpen;
  const isDismissible = !mandatory && Boolean(currentUser);

  useEffect(() => {
    if (isVisible) {
      setSavedAccounts(loadSavedGoogleAccounts());
      setFormError(null);
      if (pendingReferralCode) {
        setMode('register');
        setReferralCode(pendingReferralCode);
      }
    }
  }, [isVisible, pendingReferralCode]);

  useEffect(() => {
    const clean = normalizeReferralCodeInput(referralCode);
    if (clean.length < 3) {
      setReferrerInfo(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      apiFetch(`/api/referrals/validate/${encodeURIComponent(clean)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!cancelled && data) {
            setReferrerInfo({
              valid: Boolean(data.valid),
              referrerName: data.referrerName,
              bonusPercent: data.firstTaskBonusPercent ?? 20
            });
          }
        })
        .catch(() => {});
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [referralCode]);

  if (!isVisible) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setFormError(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setFormError(tr('Please enter a valid email address.', 'অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা লিখুন।'));
      return;
    }
    if (!password || password.length < (mode === 'register' ? 6 : 1)) {
      setFormError(
        mode === 'register'
          ? tr('Please enter a password of at least 6 characters.', 'অন্তত ৬ অক্ষরের পাসওয়ার্ড লিখুন।')
          : tr('Please enter your account password.', 'আপনার অ্যাকাউন্টের পাসওয়ার্ড লিখুন।')
      );
      return;
    }

    setIsLoading(true);
    try {
      if (mode === 'login') {
        const res = await loginUser(cleanEmail, password);
        if (res.success) {
          setIsAuthModalOpen(false);
        } else {
          setFormError(res.error || tr('Invalid email or password.', 'ভুল ইমেইল অথবা পাসওয়ার্ড।'));
        }
      } else {
        const cleanName = name.trim();
        if (!cleanName) {
          setFormError(tr('Please enter your full name.', 'অনুগ্রহ করে আপনার পূর্ণ নাম লিখুন।'));
          return;
        }
        const cleanRef = normalizeReferralCodeInput(referralCode) || undefined;
        const res = await registerUser({
          name: cleanName,
          email: cleanEmail,
          password,
          referralCode: cleanRef
        });
        if (res.success) {
          setIsAuthModalOpen(false);
        } else {
          setFormError(res.error || tr('Registration failed. Please try again.', 'রেজিস্ট্রেশন ব্যর্থ হয়েছে। আবার চেষ্টা করুন।'));
        }
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenGoogleChooser = () => {
    setFormError(null);
    setSavedAccounts(loadSavedGoogleAccounts());
    if (email.trim() && email.includes('@')) {
      setGoogleEmail(email.trim());
    }
    if (name.trim()) {
      setGoogleName(name.trim());
    }
    setMode('google');
  };

  const completeGoogleSignIn = async (account: SavedGoogleAccount) => {
    if (isLoading) return;
    setFormError(null);
    setIsLoading(true);
    try {
      const cleanRef = normalizeReferralCodeInput(referralCode) || undefined;
      const cleanEmail = account.email.trim().toLowerCase();
      const cleanName = account.name.trim() || cleanEmail.split('@')[0];
      const safeAvatar = account.avatar || createInitialAvatarDataUrl(cleanName);
      const res = await googleSignIn({
        email: cleanEmail,
        name: cleanName,
        avatar: safeAvatar,
        referralCode: cleanRef
      });
      if (res.success) {
        saveGoogleAccount({
          email: cleanEmail,
          name: cleanName,
          avatar: safeAvatar
        });
        setSavedAccounts(loadSavedGoogleAccounts());
        setIsAuthModalOpen(false);
      } else {
        setGoogleEmail(cleanEmail);
        setFormError(res.error || 'Google Sign-In failed. Please try again or use Email & Password.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleCustomGoogleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = googleEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setFormError('Please enter a valid Google / Gmail address.');
      return;
    }
    const cleanName = googleName.trim() || cleanEmail.split('@')[0];
    await completeGoogleSignIn({
      email: cleanEmail,
      name: cleanName,
      avatar: createInitialAvatarDataUrl(cleanName)
    });
  };

  const showSwitchToPasswordHint = Boolean(
    formError && formError.toLowerCase().includes('protected by password')
  );
  const showSwitchToGoogleHint = Boolean(
    formError && formError.toLowerCase().includes('uses google sign-in')
  );

  const GoogleLogoSvg = () => (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.98 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
      />
    </svg>
  );

  const authCard = (
    <div
      className={`bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-sm shadow-2xl relative ${
        mandatory ? 'my-auto' : 'max-h-[92vh] overflow-y-auto'
      }`}
    >
      {/* Close Button (Only shown when switching/already signed in; never on mandatory gate) */}
      {isDismissible && (
        <button
          type="button"
          onClick={() => setIsAuthModalOpen(false)}
          className="absolute top-4 right-4 text-slate-400 hover:text-white p-1.5 rounded-full bg-slate-800/80 z-10"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      {/* Header */}
      <div className="p-5 pb-3 text-center border-b border-slate-800/80">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <span className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-slate-950 border border-slate-800 text-[10px] font-bold text-slate-300 truncate">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                realtimeConnected ? 'bg-emerald-400 animate-pulse' : 'bg-emerald-400'
              }`}
            />
            <Globe className="w-3 h-3 text-amber-400 shrink-0" />
            <span className="truncate">
              {realtimeConnected ? t.auth.cloudSyncActive : t.auth.encryptedSyncReady}
            </span>
          </span>
          {!isDismissible && <LanguageToggle compact />}
        </div>

        <img
          src="/assets/aistudio/file_00000000b1a881fa9f8249d48e315dcc_d0d81d28.png"
          alt="Crypto Earn Go Logo"
          className="w-16 h-16 rounded-2xl object-cover mx-auto mb-2.5 border border-amber-500/40 shadow-lg shadow-amber-500/20"
        />
        <h2 className="text-base font-black text-white">Crypto Earn Go</h2>
        <p className="text-xs text-slate-400 mt-0.5">
          {mode === 'google'
            ? t.auth.signInGoogleSubtitle
            : mode === 'login'
            ? t.auth.signInSubtitle
            : t.auth.registerSubtitle}
        </p>
      </div>

      {/* Inline Error Message */}
      {formError && (
        <div className="mx-5 mt-3 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-300 space-y-2">
          <div className="flex items-start space-x-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
          {showSwitchToPasswordHint && (
            <button
              type="button"
              onClick={() => {
                if (googleEmail.trim()) {
                  setEmail(googleEmail.trim().toLowerCase());
                }
                setFormError(null);
                setMode('login');
              }}
              className="w-full py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-bold text-[11px] transition-colors"
            >
              {t.auth.switchToPassword}
            </button>
          )}
          {showSwitchToGoogleHint && (
            <button
              type="button"
              onClick={() => {
                if (email.trim()) {
                  setGoogleEmail(email.trim().toLowerCase());
                }
                setFormError(null);
                setMode('google');
              }}
              className="w-full py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-[11px] transition-colors"
            >
              {t.auth.switchToGoogle}
            </button>
          )}
        </div>
      )}

      {mode === 'google' ? (
        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setMode('login');
              }}
              className="inline-flex items-center space-x-1 text-xs font-bold text-slate-400 hover:text-white"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t.auth.back}</span>
            </button>
            <div className="inline-flex items-center space-x-1.5 text-xs font-bold text-white">
              <GoogleLogoSvg />
              <span>{t.auth.googleAccount}</span>
            </div>
          </div>

          {savedAccounts.length > 0 && (
            <div className="space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                {t.auth.savedAccounts}
              </span>
              <div className="space-y-2">
                {savedAccounts.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    disabled={isLoading}
                    onClick={() => completeGoogleSignIn(acc)}
                    className="w-full p-2.5 rounded-2xl bg-slate-950 hover:bg-slate-800/80 border border-slate-800 hover:border-amber-500/40 flex items-center justify-between text-left transition-all disabled:opacity-50"
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <img
                        src={acc.avatar}
                        alt={acc.name}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = createInitialAvatarDataUrl(acc.name);
                        }}
                        className="w-9 h-9 rounded-full object-cover border border-slate-700 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{acc.name}</div>
                        <div className="text-[11px] text-slate-400 truncate">{acc.email}</div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-amber-400 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Enter Google / Gmail Account */}
          <form
            onSubmit={handleCustomGoogleSubmit}
            className={`${savedAccounts.length > 0 ? 'pt-3 border-t border-slate-800' : ''} space-y-2.5`}
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
              {t.auth.signInWithGoogleEmail}
            </span>
            <div>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                required
                value={googleEmail}
                onChange={(e) => {
                  setGoogleEmail(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="yourname@gmail.com"
                className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <input
                type="text"
                autoComplete="name"
                value={googleName}
                onChange={(e) => {
                  setGoogleName(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder={t.auth.displayNameOptional}
                className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500"
              />
            </div>
            <button
              type="submit"
              disabled={isLoading}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-white hover:bg-slate-100 active:scale-[0.99] text-slate-900 font-bold text-xs flex items-center justify-center space-x-2 transition-all shadow-md disabled:opacity-50"
            >
              {isLoading ? <Loader2 className="w-4 h-4 animate-spin text-slate-700" /> : <GoogleLogoSvg />}
              <span>{isLoading ? t.auth.signingIn : t.auth.continueWithGoogle}</span>
            </button>
          </form>
        </div>
      ) : (
        <>
          {/* Tab switch */}
          <div className="flex px-5 pt-4 space-x-2">
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setMode('login');
              }}
              className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${
                mode === 'login'
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'bg-slate-950 text-slate-400 hover:text-white'
              }`}
            >
              {t.auth.signIn}
            </button>
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setMode('register');
              }}
              className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${
                mode === 'register'
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'bg-slate-950 text-slate-400 hover:text-white'
              }`}
            >
              {t.auth.register}
            </button>
          </div>

          {/* Form Body */}
          <form onSubmit={handleSubmit} className="p-5 space-y-3">
            {mode === 'register' && (
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">{t.auth.fullName}</label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    autoComplete="name"
                    required
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder={t.auth.fullNamePlaceholder}
                    className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="text-[11px] font-bold text-slate-400 block mb-1">{t.auth.emailAddress}</label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="name@example.com"
                  className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-400 block mb-1">
                {t.auth.password} {mode === 'register' && <span className="text-slate-500 font-normal">{t.auth.min6Chars}</span>}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                  minLength={mode === 'register' ? 6 : 1}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder={t.auth.enterPassword}
                  className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-10 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">
                  {t.auth.referralOptional}
                </label>
                <input
                  type="text"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  value={referralCode}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val.includes('?') || val.includes('/') || val.startsWith('http')) {
                      setReferralCode(normalizeReferralCodeInput(val));
                    } else {
                      setReferralCode(val.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24));
                    }
                  }}
                  placeholder={t.auth.referralPlaceholder}
                  className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-amber-400 uppercase placeholder-slate-600 focus:outline-none focus:border-amber-500"
                />
                {referrerInfo?.valid && (
                  <div className="mt-1.5 flex items-center space-x-1.5 text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-2.5 py-1.5 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {tr('Invited by', 'ইনভাইট করেছেন')}{' '}
                      <strong>{referrerInfo.referrerName}</strong> ·{' '}
                      {tr(
                        `Complete your 1st task to trigger their ${referrerInfo.bonusPercent}% referral bonus!`,
                        `প্রথম টাস্ক সম্পন্ন করলে ${referrerInfo.bonusPercent}% রেফারেল বোনাস যুক্ত হবে!`
                      )}
                    </span>
                  </div>
                )}
                {referralCode.trim().length >= 5 && referrerInfo && !referrerInfo.valid && (
                  <div className="mt-1 flex items-center space-x-1 text-[10px] text-slate-400">
                    <Gift className="w-3 h-3 text-amber-400 shrink-0" />
                    <span>
                      {tr(
                        'Optional code not matched — you can still create your account normally.',
                        'কোডটি পাওয়া যায়নি — তবুও আপনি সাধারণভাবে অ্যাকাউন্ট খুলতে পারবেন।'
                      )}
                    </span>
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 active:scale-[0.99] text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center space-x-1.5 disabled:opacity-50 mt-1"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{mode === 'login' ? t.auth.signingIn : t.auth.creatingAccount}</span>
                </>
              ) : (
                <>
                  <span>{mode === 'login' ? t.auth.signIn : t.auth.createFreeAccount}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>

            {/* OR Divider */}
            <div className="flex items-center space-x-2 my-2">
              <div className="flex-1 h-px bg-slate-800" />
              <span className="text-[10px] text-slate-500 font-bold uppercase">{t.auth.orContinueWith}</span>
              <div className="flex-1 h-px bg-slate-800" />
            </div>

            {/* Google Sign-In Account Picker */}
            <button
              type="button"
              disabled={isLoading}
              onClick={handleOpenGoogleChooser}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-[0.99] text-white font-bold text-xs border border-slate-700 flex items-center justify-center space-x-2 transition-all shadow-sm disabled:opacity-50"
            >
              <GoogleLogoSvg />
              <span>{t.auth.googleSignIn}</span>
            </button>
          </form>
        </>
      )}
    </div>
  );

  if (mandatory) {
    return (
      <div className="min-h-full w-full flex flex-col items-center justify-center py-6 px-4 bg-slate-950">
        {authCard}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 p-safe">
      {authCard}
    </div>
  );
};
