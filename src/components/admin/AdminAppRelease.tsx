import React, { useState, useEffect, useCallback } from 'react';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../utils/apiTransport';
import {
  Smartphone,
  Download,
  RefreshCw,
  Save,
  FileCode,
  ShieldCheck
} from 'lucide-react';
import { buildApkDownloadUrl, resolveAbsoluteApkUrl, PRODUCTION_APP_URL } from '../../utils/publicUrl';

interface ApkSummaryInfo {
  exists: boolean;
  sizeBytes?: number;
  updatedAt?: string;
  sha256?: string;
  bundleScript?: string;
  upToDateWithDist?: boolean;
}

export const AdminAppRelease: React.FC = () => {
  const { settings, updateSettings, addToast, adminToken, currentUser } = useApp();

  const [version, setVersion] = useState(settings?.appVersion || 'v2.5.0');
  const [downloadUrl, setDownloadUrl] = useState(
    resolveAbsoluteApkUrl(settings?.apkDownloadUrl, settings?.appVersion || 'v2.5.0')
  );
  const [releaseNotes, setReleaseNotes] = useState(
    settings?.apkReleaseNotes ||
      'Release v2.5.0: Real-time admin order panel with 1-tap customer field copy, top toast alerts, payment method icons, and instant sync.'
  );
  const [forceUpdate, setForceUpdate] = useState(settings?.forceUpdate || false);
  const [isSyncingApk, setIsSyncingApk] = useState(false);
  const [apkInfo, setApkInfo] = useState<ApkSummaryInfo | null>(null);

  const loadApkInfo = useCallback(async () => {
    if (!adminToken) return;
    try {
      const headers: Record<string, string> = {
        'x-admin-token': adminToken,
        ...(currentUser?.id ? { 'x-user-id': currentUser.id } : {})
      };
      const res = await apiFetch('/api/admin/apk/info', { headers, cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (json.apk) {
          setApkInfo(json.apk);
        }
      }
    } catch {
      // ignore non-blocking inspection fetch
    }
  }, [adminToken, currentUser?.id]);

  useEffect(() => {
    loadApkInfo();
  }, [loadApkInfo]);

  useEffect(() => {
    if (settings) {
      setVersion(settings.appVersion || 'v2.5.0');
      setDownloadUrl(resolveAbsoluteApkUrl(settings.apkDownloadUrl, settings.appVersion));
      setReleaseNotes(
        settings.apkReleaseNotes ||
          'Release v2.5.0: Real-time admin order panel with 1-tap customer field copy, top toast alerts, payment method icons, and instant sync.'
      );
      setForceUpdate(Boolean(settings.forceUpdate));
    }
  }, [settings]);

  const handleSaveRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedDownloadUrl = resolveAbsoluteApkUrl(downloadUrl, version);
    setDownloadUrl(normalizedDownloadUrl);
    await updateSettings({
      appVersion: version.trim(),
      apkDownloadUrl: normalizedDownloadUrl,
      apkReleaseNotes: releaseNotes.trim(),
      forceUpdate
    });
  };

  const handleSyncLatestIntoApk = async () => {
    setIsSyncingApk(true);
    try {
      const headers: Record<string, string> = {
        ...(adminToken ? { 'x-admin-token': adminToken } : {}),
        ...(currentUser?.id ? { 'x-user-id': currentUser.id } : {})
      };
      const res = await apiFetch('/api/admin/apk/sync', { method: 'POST', headers });
      const data = await res.json();
      if (res.ok && data.apk) {
        setApkInfo(data.apk);
        if (!downloadUrl.trim()) {
          setDownloadUrl(buildApkDownloadUrl(version));
        }
        addToast(
          `Latest build synced & signed directly into APK (${data.apk.bundleScript || 'verified'})!`,
          'success'
        );
      } else {
        addToast(data.error || 'Could not sync APK package.', 'error');
      }
    } catch (err: any) {
      addToast(err?.message || 'APK sync failed.', 'error');
    } finally {
      setIsSyncingApk(false);
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-black text-white tracking-tight flex items-center space-x-2">
          <Smartphone className="w-6 h-6 text-amber-400" />
          <span>Android App Release & APK Version Control</span>
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Deploy new application version updates directly into the signed Android APK binary with automated download links.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Form: Version settings */}
        <form onSubmit={handleSaveRelease} className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h2 className="text-sm font-black text-white">APK Release Deployment</h2>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-md shadow-amber-500/20 flex items-center space-x-1.5 transition-all"
            >
              <Save className="w-4 h-4" />
              <span>Publish App Release</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-400 block">
                Latest App Version:
              </label>
              <input
                type="text"
                required
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="e.g. v2.5.0"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono font-bold text-amber-400 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-400 block">
                APK Download URL / Route:
              </label>
              <input
                type="text"
                required
                value={downloadUrl}
                onChange={(e) => setDownloadUrl(e.target.value)}
                placeholder={`${PRODUCTION_APP_URL}/downloads/CryptoEarnGo-v2.5.0.apk`}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-400 block">
              Release Notes & What&apos;s New:
            </label>
            <textarea
              rows={4}
              required
              value={releaseNotes}
              onChange={(e) => setReleaseNotes(e.target.value)}
              placeholder="Detail new features, BEP-20 validator updates, and performance patches..."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white leading-relaxed focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* Force Update Checkbox */}
          <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-white block">
                Enforce Mandatory Update (Force Update)
              </span>
              <span className="text-[11px] text-slate-400">
                When enabled, users must update to the latest APK before accessing balances.
              </span>
            </div>
            <input
              type="checkbox"
              checked={forceUpdate}
              onChange={(e) => setForceUpdate(e.target.checked)}
              className="w-5 h-5 accent-amber-500 rounded cursor-pointer"
            />
          </div>

          {/* Real Live APK Repackage & Sign */}
          <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center space-x-2 text-xs text-slate-400">
              <FileCode className="w-4 h-4 text-emerald-400" />
              <span>Package: com.cryptoearngo.app (v1 + v2 Signed APK)</span>
            </div>
            <button
              type="button"
              disabled={isSyncingApk}
              onClick={handleSyncLatestIntoApk}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 flex items-center space-x-1.5 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${isSyncingApk ? 'animate-spin' : ''}`} />
              <span>{isSyncingApk ? 'Packaging & Signing APK...' : 'Sync Latest Build Into APK'}</span>
            </button>
          </div>
        </form>

        {/* Right Info: Live APK Verification & Tester */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
          <div className="flex items-center space-x-2 text-amber-400">
            <ShieldCheck className="w-5 h-5" />
            <h3 className="text-sm font-black text-white">APK Verification Info</h3>
          </div>

          <div className="space-y-3 text-xs text-slate-300">
            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-1">
              <span className="text-[10px] text-slate-500 uppercase font-bold block">Current Live Version</span>
              <span className="text-base font-black text-amber-400 font-mono">
                {settings?.appVersion || 'v2.5.0'}
              </span>
            </div>

            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-slate-500 uppercase font-bold block">Bundled App Package</span>
                {apkInfo && (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                      apkInfo.upToDateWithDist
                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                    }`}
                  >
                    {apkInfo.upToDateWithDist ? 'Up-to-date' : 'Rebuild Ready'}
                  </span>
                )}
              </div>
              <span className="text-xs font-bold text-emerald-400 font-mono block truncate">
                {apkInfo?.bundleScript ? `${apkInfo.bundleScript} (${((apkInfo.sizeBytes || 0) / (1024 * 1024)).toFixed(2)} MB)` : 'Synced & Ready'}
              </span>
              {apkInfo?.sha256 && (
                <span className="text-[10px] text-slate-500 font-mono block truncate">
                  SHA256: {apkInfo.sha256.slice(0, 16)}...
                </span>
              )}
            </div>

            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-1">
              <span className="text-[10px] text-slate-500 uppercase font-bold block">Target Platform</span>
              <span className="text-xs font-bold text-white">
                Android 7.0+ (API Level 24 to 36)
              </span>
            </div>
          </div>

          <div className="pt-2">
            <a
              href={resolveAbsoluteApkUrl(downloadUrl, version)}
              download="CryptoEarnGo.apk"
              className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-bold flex items-center justify-center space-x-2 transition-colors shadow-md"
            >
              <Download className="w-4 h-4" />
              <span>Test Download Live APK Binary</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
