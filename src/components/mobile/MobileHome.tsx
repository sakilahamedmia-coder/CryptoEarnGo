import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { VerifiedBadge } from '../VerifiedBadge';
import { VolumeVBadge } from '../VolumeVBadge';
import { DepositMarketLogo, resolveDepositLogoKey } from '../DepositMarketLogo';
import {
  DEFAULT_VIDEO_THUMBNAIL,
  getYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
  isYouTubeUrl,
  resolveVideoThumbnailUrl
} from '../../utils/videoUrl';
import {
  Zap,
  Play,
  X,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Activity
} from 'lucide-react';

export const MobileHome: React.FC = () => {
  const {
    banners,
    videoBanners,
    settings,
    publicFeed,
    t
  } = useApp();

  const liveBdtRate = Math.max(1, Number(settings?.bdtExchangeRate || 120));

  const [activeBannerIdx, setActiveBannerIdx] = useState(0);
  const [activeTickerIdx, setActiveTickerIdx] = useState(0);
  const [selectedVideo, setSelectedVideo] = useState<any | null>(null);

  // Auto slide banners
  useEffect(() => {
    if (banners.length <= 1) return;
    const interval = setInterval(() => {
      setActiveBannerIdx(prev => (prev + 1) % banners.length);
    }, 4500);
    return () => clearInterval(interval);
  }, [banners.length]);

  // Continuous live highlight rotation across real approved deposits & withdrawals
  useEffect(() => {
    if (!publicFeed || publicFeed.length <= 1) return;
    const interval = setInterval(() => {
      setActiveTickerIdx(prev => (prev + 1) % publicFeed.length);
    }, 2800);
    return () => clearInterval(interval);
  }, [publicFeed]);

  const currentHighlight =
    publicFeed && publicFeed.length > 0
      ? publicFeed[activeTickerIdx % publicFeed.length]
      : null;

  // Duplicate list for seamless continuous vertical scroll loop when items exist
  const loopingFeed =
    publicFeed && publicFeed.length > 0
      ? [...publicFeed, ...publicFeed]
      : [];

  return (
    <div className="pb-24 space-y-4 px-3 pt-3">
      {/* 1. ANNOUNCEMENT TICKER (Updated live from admin) */}
      {settings?.announcement && (
        <div className="bg-gradient-to-r from-amber-500/15 via-emerald-500/10 to-amber-500/15 border border-amber-500/30 rounded-xl px-3 py-2 flex items-center space-x-2 text-xs text-amber-300">
          <Zap className="w-4 h-4 text-amber-400 shrink-0 animate-bounce" />
          <div className="overflow-hidden whitespace-nowrap text-ellipsis flex-1 text-[11px] font-medium">
            {settings.announcement}
          </div>
        </div>
      )}

      {/* 2. PROMOTIONAL IMAGE BANNERS CAROUSEL (Admin dynamic) */}
      {banners.length > 0 && (
        <div className="relative rounded-2xl overflow-hidden shadow-xl border border-slate-800 bg-slate-900 group">
          <div className="relative h-44 sm:h-48 w-full overflow-hidden">
            <img
              src={banners[activeBannerIdx]?.imageUrl}
              alt={banners[activeBannerIdx]?.title}
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-transparent flex flex-col justify-end p-4">
              {banners[activeBannerIdx]?.badge && (
                <span className="self-start text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 uppercase tracking-wider mb-1.5 shadow-md">
                  {banners[activeBannerIdx]?.badge}
                </span>
              )}
              <h3 className="text-white font-black text-base sm:text-lg leading-tight drop-shadow">
                {banners[activeBannerIdx]?.title}
              </h3>
              {banners[activeBannerIdx]?.subtitle && (
                <p className="text-slate-300 text-xs mt-1 drop-shadow line-clamp-1">
                  {banners[activeBannerIdx]?.subtitle}
                </p>
              )}
            </div>
          </div>

          {/* Dots Indicator */}
          {banners.length > 1 && (
            <div className="absolute bottom-2 right-4 flex space-x-1.5 z-10">
              {banners.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setActiveBannerIdx(i)}
                  className={`h-1.5 rounded-full transition-all ${
                    activeBannerIdx === i ? 'w-5 bg-amber-400' : 'w-1.5 bg-white/40'
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3. PROMOTIONAL VIDEO BANNERS (Admin configurable without APK update) */}
      {videoBanners.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center space-x-1.5">
              <Play className="w-4 h-4 text-amber-400 fill-amber-400" />
              <h2 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                {t.home.videoGuides}
              </h2>
            </div>
            <span className="text-[10px] text-slate-400">{t.home.streamedFromCloud}</span>
          </div>

          <div className="flex space-x-3 overflow-x-auto pb-2 scrollbar-none snap-x">
            {videoBanners.map((video) => {
              const cardThumb = resolveVideoThumbnailUrl(video.videoUrl, video.thumbnail);
              const isYt = isYouTubeUrl(video.videoUrl);
              return (
              <div
                key={video.id}
                onClick={() => setSelectedVideo(video)}
                className="shrink-0 w-64 snap-start rounded-xl overflow-hidden bg-slate-900 border border-slate-800 hover:border-amber-500/40 transition-all cursor-pointer group shadow-lg"
              >
                <div className="relative h-32 w-full bg-slate-950">
                  <img
                    src={cardThumb}
                    alt={video.title}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      const fallbackYt = getYouTubeThumbnailUrl(video.videoUrl);
                      const target = e.currentTarget;
                      if (fallbackYt && target.src !== fallbackYt) {
                        target.src = fallbackYt;
                      } else if (!target.src.endsWith(DEFAULT_VIDEO_THUMBNAIL)) {
                        target.src = DEFAULT_VIDEO_THUMBNAIL;
                      }
                    }}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-slate-950/40 group-hover:bg-slate-950/20 flex items-center justify-center transition-colors">
                    <div className={`w-10 h-10 rounded-full ${isYt ? 'bg-rose-600/95 text-white' : 'bg-amber-500/90 text-slate-950'} flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform`}>
                      <Play className={`w-5 h-5 ${isYt ? 'fill-white' : 'fill-slate-950'} ml-0.5`} />
                    </div>
                  </div>
                  {isYt && (
                    <span className="absolute top-2 left-2 text-[10px] font-extrabold bg-rose-600/95 text-white px-1.5 py-0.5 rounded uppercase tracking-wide shadow">
                      YouTube
                    </span>
                  )}
                  {video.duration && (
                    <span className="absolute bottom-2 right-2 text-[10px] bg-slate-950/80 text-white px-1.5 py-0.5 rounded font-mono">
                      {video.duration}
                    </span>
                  )}
                </div>
                <div className="p-2.5">
                  <h4 className="text-xs font-bold text-white line-clamp-1 group-hover:text-amber-400 transition-colors">
                    {video.title}
                  </h4>
                  <p className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">
                    {video.description}
                  </p>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. CONTINUOUS LIVE SUCCESSFUL DEPOSITS & WITHDRAWALS FEED (Bottom of Home Screen) */}
      <div className="rounded-2xl bg-gradient-to-b from-slate-900 to-slate-950 border border-slate-800/90 shadow-xl overflow-hidden">
        {/* Section Header */}
        <div className="px-3.5 py-2.5 border-b border-slate-800/80 bg-slate-950/60 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
            </span>
            <h2 className="text-xs font-extrabold text-white tracking-tight flex items-center space-x-1.5">
              <span>{t.home.liveDepositsWithdrawals}</span>
              <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-bold uppercase">
                {t.home.liveSuccess}
              </span>
            </h2>
          </div>
          <div className="flex items-center space-x-1 text-[10px] text-slate-400">
            <Activity className="w-3 h-3 text-emerald-400" />
            <span>{t.home.bep20Verified}</span>
          </div>
        </div>

        {/* Live Spotlight Ticker */}
        {currentHighlight && (() => {
          const hlRate = currentHighlight.bdtRate || liveBdtRate;
          const hlBdt =
            typeof currentHighlight.amountBdt === 'number'
              ? currentHighlight.amountBdt
              : Number((currentHighlight.amount * hlRate).toFixed(2));
          const hlSuccess = currentHighlight.status === 'Success';
          const hlIsDeposit = currentHighlight.type === 'deposit';
          const hlNetworkKey = resolveDepositLogoKey(
            [currentHighlight.network, currentHighlight.methodId].filter(Boolean).join(' ')
          );
          const hlIsBdtPrimary =
            currentHighlight.currency === 'BDT' ||
            ['bkash', 'nagad', 'rocket', 'upay'].includes(hlNetworkKey);
          return (
            <div className="px-3 py-2 bg-emerald-950/25 border-b border-emerald-500/15 flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center space-x-2 min-w-0">
                <DepositMarketLogo
                  logoKey={hlNetworkKey}
                  network={currentHighlight.network}
                  className="w-5 h-5 rounded-md shrink-0 shadow-sm"
                />
                <span className="text-slate-200 font-semibold truncate">
                  {currentHighlight.userName} ({currentHighlight.userIdMasked})
                </span>
                {currentHighlight.hasVolumeVBadge && <VolumeVBadge size="xs" />}
                <span
                  className={`text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                    hlSuccess
                      ? hlIsDeposit
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-sky-500/20 text-sky-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {hlIsDeposit
                    ? hlSuccess
                      ? t.home.depositSuccess
                      : t.home.depositPending
                    : hlSuccess
                    ? t.home.withdrawalSuccess
                    : t.home.withdrawalPending}
                </span>
              </div>
              <div className="text-right shrink-0 ml-2 tabular-nums">
                {hlIsBdtPrimary ? (
                  <>
                    <span className="font-black text-emerald-400">
                      ৳{hlBdt.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                    </span>
                    <span className="text-[10px] text-slate-400 font-semibold ml-1">
                      (${currentHighlight.amount.toFixed(2)})
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-black text-white">
                      ${currentHighlight.amount.toFixed(2)}
                    </span>
                    <span className="text-[10px] text-emerald-400 font-semibold ml-1">
                      (৳{hlBdt.toLocaleString(undefined, { maximumFractionDigits: 0 })})
                    </span>
                  </>
                )}
              </div>
            </div>
          );
        })()}

        {/* Continuous Vertical Auto-Scrolling Stream */}
        {loopingFeed.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            {t.home.noLiveFeed}
          </div>
        ) : (
          <div className="relative h-56 overflow-hidden bg-slate-950/40">
            <div className="animate-marquee-y divide-y divide-slate-800/50">
              {loopingFeed.map((item, idx) => {
                const isDeposit = item.type === 'deposit';
                const isSuccess = item.status === 'Success';
                const itemRate = item.bdtRate || liveBdtRate;
                const itemBdt =
                  typeof item.amountBdt === 'number'
                    ? item.amountBdt
                    : Number((item.amount * itemRate).toFixed(2));
                const itemLogoKey = resolveDepositLogoKey(
                  [item.network, item.methodId].filter(Boolean).join(' ')
                );
                const isBdtPrimary =
                  item.currency === 'BDT' ||
                  ['bkash', 'nagad', 'rocket', 'upay'].includes(itemLogoKey);

                const formattedTime = new Date(item.timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit'
                });
                const formattedDate = new Date(item.timestamp).toLocaleDateString([], {
                  month: 'short',
                  day: 'numeric'
                });

                return (
                  <div
                    key={`${item.id}-${idx}`}
                    className="px-3.5 py-2.5 flex items-center justify-between hover:bg-slate-900/60 transition-colors"
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <div className="relative shrink-0">
                        <DepositMarketLogo
                          logoKey={itemLogoKey}
                          network={item.network}
                          className="w-8 h-8 rounded-lg shadow-sm"
                        />
                        <span
                          className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center border border-slate-950 ${
                            isDeposit
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-amber-400 text-slate-950'
                          }`}
                        >
                          {isDeposit ? (
                            <ArrowDownLeft className="w-2.5 h-2.5 stroke-[3]" />
                          ) : (
                            <ArrowUpRight className="w-2.5 h-2.5 stroke-[3]" />
                          )}
                        </span>
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center space-x-1.5">
                          <span className="text-xs font-bold text-white truncate">
                            {item.userName}
                          </span>
                          {item.isVerified && <VerifiedBadge variant="colorful" size="sm" />}
                          {item.hasVolumeVBadge && <VolumeVBadge size="xs" />}
                          <span className="text-[9px] font-mono text-slate-400 bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800">
                            {item.userIdMasked}
                          </span>
                        </div>
                        <div className="flex items-center space-x-1.5 text-[10px] text-slate-400 mt-0.5 truncate">
                          <span
                            className={`font-semibold ${
                              isDeposit ? 'text-emerald-400' : 'text-amber-400'
                            }`}
                          >
                            {isDeposit ? t.home.deposit : t.home.withdrawal}
                          </span>
                          <span>•</span>
                          <span className="font-semibold text-slate-200">{item.network}</span>
                          <span>•</span>
                          <span>{formattedDate}, {formattedTime}</span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 pl-2 tabular-nums">
                      {isBdtPrimary ? (
                        <>
                          <div className="text-xs font-black text-white">
                            ৳{itemBdt.toLocaleString(undefined, { maximumFractionDigits: 0 })}{' '}
                            <span className="text-[9px] text-emerald-400 font-bold">BDT</span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-semibold">
                            ${item.amount.toFixed(2)} USDT
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="text-xs font-black text-white">
                            ${item.amount.toFixed(2)}{' '}
                            <span className="text-[9px] text-slate-400 font-semibold">USDT</span>
                          </div>
                          <div className="text-[10px] text-emerald-400 font-bold">
                            ৳{itemBdt.toLocaleString(undefined, { maximumFractionDigits: 0 })} BDT
                          </div>
                        </>
                      )}
                      <span
                        className={`inline-flex items-center space-x-1 text-[9px] font-bold px-1.5 py-0.5 rounded border mt-0.5 ${
                          isSuccess
                            ? 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30'
                            : 'text-amber-400 bg-amber-500/15 border-amber-500/30'
                        }`}
                      >
                        {isSuccess ? (
                          <CheckCircle2 className="w-2.5 h-2.5" />
                        ) : (
                          <Clock className="w-2.5 h-2.5" />
                        )}
                        <span>{isSuccess ? t.home.success : t.home.pending}</span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Subtle Top & Bottom Fade Gradients */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-3 bg-gradient-to-b from-slate-950/70 to-transparent" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-4 bg-gradient-to-t from-slate-950/90 to-transparent" />
          </div>
        )}
      </div>

      {/* VIDEO MODAL PLAYER */}
      {selectedVideo && (() => {
        const ytEmbedUrl = getYouTubeEmbedUrl(selectedVideo.videoUrl, true);
        return (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 p-safe">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800">
              <span className="text-xs font-bold text-white truncate max-w-[260px]">
                {selectedVideo.title}
              </span>
              <button
                type="button"
                onClick={() => setSelectedVideo(null)}
                aria-label="Close video player"
                className="text-slate-400 hover:text-white min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative aspect-video bg-black">
              {ytEmbedUrl ? (
                <iframe
                  src={ytEmbedUrl}
                  title={selectedVideo.title || 'YouTube Video Guide'}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              ) : (
                <video
                  src={selectedVideo.videoUrl}
                  controls
                  autoPlay
                  playsInline
                  className="w-full h-full object-contain"
                />
              )}
            </div>
            {selectedVideo.description && (
              <div className="p-3 text-xs text-slate-300">
                <p>{selectedVideo.description}</p>
              </div>
            )}
          </div>
        </div>
        );
      })()}
    </div>
  );
};

