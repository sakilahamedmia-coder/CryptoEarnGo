import React, { useId } from 'react';
import { ChevronRight } from 'lucide-react';
import { useApp } from '../../context/AppContext';

interface AccountBalanceBannerProps {
  onWithdrawClick?: () => void;
  className?: string;
}

export const AccountBalanceBanner: React.FC<AccountBalanceBannerProps> = ({
  onWithdrawClick,
  className = ''
}) => {
  const { currentUser, settings, openWalletWithdraw, tr } = useApp();
  const uid = useId().replace(/:/g, '');

  const bdtRate = Math.max(1, Number(settings?.bdtExchangeRate || 120));
  const usdBalance = currentUser ? Number(currentUser.balance || 0) : 0;
  const bdtBalance = Number((usdBalance * bdtRate).toFixed(2));
  const formattedBdt = bdtBalance.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  const handleWithdraw = () => {
    if (onWithdrawClick) {
      onWithdrawClick();
    } else {
      openWalletWithdraw();
    }
  };

  const glowId = `bal-glow-${uid}`;
  const rayId = `bal-ray-${uid}`;
  const coinFaceId = `coin-face-${uid}`;
  const coinEdgeId = `coin-edge-${uid}`;
  const coinInnerId = `coin-inner-${uid}`;
  const coinShadowId = `coin-shadow-${uid}`;

  return (
    <div
      className={`relative rounded-2xl overflow-hidden border border-[#F3CF8D] shadow-[0_10px_28px_-10px_rgba(245,158,11,0.35)] bg-[linear-gradient(122deg,#FFFDF8_0%,#FDEFD8_42%,#F9D8A1_76%,#F3C374_100%)] ${className}`}
    >
      {/* Golden Flowing Silk Ribbons & 3D Floating Taka Coins Artwork */}
      <svg
        viewBox="0 0 380 140"
        preserveAspectRatio="xMaxYMid slice"
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none select-none"
      >
        <defs>
          <radialGradient id={glowId} cx="68%" cy="48%" r="48%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
            <stop offset="38%" stopColor="#FFF0C2" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#F4C578" stopOpacity="0" />
          </radialGradient>

          <linearGradient id={rayId} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
            <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#FFFBEB" stopOpacity="0.08" />
          </linearGradient>

          <linearGradient id={coinEdgeId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F59E0B" />
            <stop offset="50%" stopColor="#B45309" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>

          <linearGradient id={coinFaceId} x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stopColor="#FFF7CC" />
            <stop offset="35%" stopColor="#FCD34D" />
            <stop offset="78%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>

          <linearGradient id={coinInnerId} x1="20%" y1="15%" x2="80%" y2="85%">
            <stop offset="0%" stopColor="#FDE68A" />
            <stop offset="55%" stopColor="#FBBF24" />
            <stop offset="100%" stopColor="#EA8A0C" />
          </linearGradient>

          <filter id={coinShadowId} x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="5" stdDeviation="4" floodColor="#B45309" floodOpacity="0.28" />
          </filter>
        </defs>

        {/* Soft Sweeping Curved Ribbons */}
        <path
          d="M120 140 C 195 118, 255 64, 318 -10 L 380 -10 L 380 140 Z"
          fill={ `url(#${rayId})` }
          opacity="0.7"
        />
        <path
          d="M170 140 C 235 95, 290 45, 365 -10"
          stroke="#FFFFFF"
          strokeOpacity="0.48"
          strokeWidth="1.2"
          fill="none"
        />
        <path
          d="M210 140 C 270 95, 325 48, 385 0"
          stroke="#FFFFFF"
          strokeOpacity="0.4"
          strokeWidth="1"
          fill="none"
        />
        <path
          d="M250 140 C 305 102, 345 65, 390 25"
          stroke="#FFFFFF"
          strokeOpacity="0.32"
          strokeWidth="1"
          fill="none"
        />

        {/* Warm Radial Sun Burst Behind Center Coin */}
        <circle cx="255" cy="70" r="88" fill={`url(#${glowId})`} />

        {/* 1. Top Small Tilted Coin */}
        <g transform="translate(208, 35) rotate(-32) scale(0.88, 1)" filter={`url(#${coinShadowId})`}>
          <ellipse cx="4" cy="3" rx="14.5" ry="14.5" fill={`url(#${coinEdgeId})`} />
          <circle cx="0" cy="0" r="14.5" fill={`url(#${coinFaceId})`} stroke="#FFFBEB" strokeWidth="1" />
          <circle cx="0" cy="0" r="11" fill={`url(#${coinInnerId})`} stroke="#D97706" strokeOpacity="0.45" strokeWidth="0.8" />
          <text
            x="0"
            y="4.8"
            textAnchor="middle"
            fontSize="13.5"
            fontWeight="900"
            fill="#9A3412"
            fontFamily="system-ui, sans-serif"
          >
            ৳
          </text>
          <text
            x="-0.4"
            y="4.4"
            textAnchor="middle"
            fontSize="13.5"
            fontWeight="900"
            fill="#FFF7D6"
            opacity="0.7"
            fontFamily="system-ui, sans-serif"
          >
            ৳
          </text>
        </g>

        {/* 2. Hero Large Center-Right Tilted Coin */}
        <g transform="translate(258, 70) rotate(18) scale(0.84, 1)" filter={`url(#${coinShadowId})`}>
          <ellipse cx="-5" cy="3.5" rx="30" ry="30" fill={`url(#${coinEdgeId})`} />
          <circle cx="0" cy="0" r="30" fill={`url(#${coinFaceId})`} stroke="#FFFBEB" strokeWidth="1.4" />
          <circle cx="0" cy="0" r="23.5" fill={`url(#${coinInnerId})`} stroke="#B45309" strokeOpacity="0.4" strokeWidth="1" />
          <path
            d="M-19 -14 A 24 24 0 0 1 12 -21"
            stroke="#FFFFFF"
            strokeOpacity="0.55"
            strokeWidth="2.2"
            strokeLinecap="round"
            fill="none"
          />
          <text
            x="0.5"
            y="10.5"
            textAnchor="middle"
            fontSize="29"
            fontWeight="900"
            fill="#9A3412"
            fontFamily="system-ui, sans-serif"
          >
            ৳
          </text>
          <text
            x="-0.4"
            y="9.6"
            textAnchor="middle"
            fontSize="29"
            fontWeight="900"
            fill="#B45309"
            fontFamily="system-ui, sans-serif"
          >
            ৳
          </text>
        </g>

        {/* 3. Bottom Medium Tilted Coin */}
        <g transform="translate(221, 120) rotate(22) scale(0.88, 1)" filter={`url(#${coinShadowId})`}>
          <ellipse cx="-4" cy="2.5" rx="22" ry="22" fill={`url(#${coinEdgeId})`} />
          <circle cx="0" cy="0" r="22" fill={`url(#${coinFaceId})`} stroke="#FFFBEB" strokeWidth="1.2" />
          <circle cx="0" cy="0" r="16.8" fill={`url(#${coinInnerId})`} stroke="#B45309" strokeOpacity="0.4" strokeWidth="0.9" />
          <text
            x="0.4"
            y="7.6"
            textAnchor="middle"
            fontSize="21"
            fontWeight="900"
            fill="#9A3412"
            fontFamily="system-ui, sans-serif"
          >
            ৳
          </text>
          <text
            x="-0.3"
            y="7"
            textAnchor="middle"
            fontSize="21"
            fontWeight="900"
            fill="#B45309"
            fontFamily="system-ui, sans-serif"
          >
            ৳
          </text>
        </g>

        {/* Subtle 4-Point Glint Sparkles Matching Reference */}
        <g fill="#FFFFFF" opacity="0.95">
          <path d="M196 23 L197.6 28.4 L203 30 L197.6 31.6 L196 37 L194.4 31.6 L189 30 L194.4 28.4 Z" />
          <path d="M279 39 L280.3 43.2 L284.5 44.5 L280.3 45.8 L279 50 L277.7 45.8 L273.5 44.5 L277.7 43.2 Z" opacity="0.88" />
          <path d="M337 32 L338.2 35.8 L342 37 L338.2 38.2 L337 42 L335.8 38.2 L332 37 L335.8 35.8 Z" opacity="0.85" />
          <circle cx="215" cy="14" r="1.4" opacity="0.8" />
          <circle cx="195" cy="82" r="1.2" opacity="0.7" />
        </g>
      </svg>

      {/* Foreground Content: Left Account Balance + Right Charcoal Withdrawal Pill Button */}
      <div className="relative z-10 flex items-center justify-between gap-3 px-4 py-4 min-h-[124px]">
        <div className="min-w-0 flex flex-col justify-between self-stretch py-0.5">
          <span className="text-[13px] font-medium text-[#1F1D1A] tracking-tight">
            {tr('Account Balance', 'অ্যাকাউন্ট ব্যালেন্স')}
          </span>

          <div className="pt-5">
            <div className="text-[28px] sm:text-[32px] font-black text-[#0F0E0D] leading-none tracking-tight tabular-nums">
              ৳{formattedBdt}
            </div>
            <div className="text-[10px] font-bold text-[#78511A]/85 tabular-nums mt-1.5">
              ${usdBalance.toFixed(2)} USDT · $1 = ৳{bdtRate}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleWithdraw}
          className="shrink-0 min-h-[40px] px-3.5 py-2 rounded-full bg-[#2B2825] hover:bg-[#191715] active:scale-[0.97] text-white font-bold text-xs border-[1.5px] border-[#FDE68A] shadow-[0_6px_16px_rgba(92,58,12,0.22)] flex items-center gap-1 transition-all whitespace-nowrap"
        >
          <span>{tr('Withdrawal', 'উত্তোলন')}</span>
          <ChevronRight className="w-3.5 h-3.5 stroke-[2.75]" />
        </button>
      </div>
    </div>
  );
};
