import React, { useState, useMemo } from 'react';
import { Capacitor } from '@capacitor/core';
import { Download, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  buildTrackedApkDownloadUrl,
  extractReferralCodeFromLocation,
  resolveAbsoluteApkUrl
} from '../../utils/publicUrl';

const DISMISS_STORAGE_KEY = 'ceg_apk_banner_dismissed';

export const FloatingApkInstallBanner: React.FC = () => {
  const {
    currentUser,
    activeMobileTab,
    isProfileAdminOpen,
    settings,
    addToast,
    tr
  } = useApp();

  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(DISMISS_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const isNative = useMemo(() => {
    if (typeof window === 'undefined') return false;
    if (Capacitor.isNativePlatform()) return true;
    const proto = window.location?.protocol || '';
    return proto === 'capacitor:' || proto === 'file:';
  }, []);

  const appVersion = settings?.appVersion || 'v2.5.0';
  const cleanVer = appVersion.replace(/[^a-zA-Z0-9._-]/g, '') || 'v2.5.0';
  const apkFileName = `CryptoEarnGo-${cleanVer}.apk`;

  const apkDownloadUrl = useMemo(() => {
    const refCode = extractReferralCodeFromLocation();
    if (refCode) {
      return buildTrackedApkDownloadUrl(settings?.apkDownloadUrl, appVersion, refCode);
    }
    return resolveAbsoluteApkUrl(settings?.apkDownloadUrl, appVersion);
  }, [settings?.apkDownloadUrl, appVersion]);

  const isAdminPanelOpen = Boolean(
    currentUser?.isVerified && isProfileAdminOpen && activeMobileTab === 'profile'
  );
  const isBanned = Boolean(
    currentUser && (currentUser.status === 'banned' || currentUser.status === 'suspended')
  );

  if (isNative || dismissed || isAdminPanelOpen || isBanned) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  const handleInstallClick = () => {
    addToast(
      tr(
        'Starting direct APK download...',
        'সরাসরি APK ডাউনলোড শুরু হচ্ছে...'
      ),
      'success'
    );
  };

  const hasBottomNav = Boolean(currentUser);

  return (
    <aside
      aria-label="Download Android App"
      className={`fixed left-3 right-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-md z-40 transition-all duration-200 ${
        hasBottomNav
          ? 'bottom-[calc(4.35rem+env(safe-area-inset-bottom,0px))] sm:bottom-4'
          : 'bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:bottom-4'
      }`}
    >
      <div className="bg-slate-900/95 backdrop-blur-md border border-amber-500/35 rounded-2xl px-3 py-2 shadow-2xl shadow-black/70 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/assets/aistudio/file_00000000b1a881fa9f8249d48e315dcc_d0d81d28.png"
            alt="Crypto Earn Go"
            className="w-9 h-9 rounded-xl object-cover border border-amber-500/35 shrink-0"
          />
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-white truncate">
              Crypto Earn Go
            </div>
            <div className="text-[11px] text-slate-400 truncate flex items-center gap-1">
              <span>Android APK</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-amber-400">{cleanVer}</span>
              <span aria-hidden="true">·</span>
              <span>{tr('Direct Download', 'সরাসরি ডাউনলোড')}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <a
            href={apkDownloadUrl}
            download={apkFileName}
            onClick={handleInstallClick}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 font-extrabold text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all shadow-md shadow-amber-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Install App</span>
          </a>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label={tr('Close install banner', 'ব্যানার বন্ধ করুন')}
            className="min-w-[36px] min-h-[36px] rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/80 flex items-center justify-center transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
};
