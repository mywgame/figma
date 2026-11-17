/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { TrendingUp, ArrowUpRight, Eye, EyeOff } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme.ts';
import { useAvatar } from '../../hooks/useAvatar.ts';
import { useLocalization } from '../../contexts/LocalizationContext.tsx';
import usdtIcon from '../../../assets/icons/usdt-svg.svg';

interface HeroBalanceCardProps {
  totalBalance: number;
  totalEarned: number;
  totalWithdrawn: number;
  identity?: {
    name: string;
    id: string;
    rankLabel: string;
    rankColor: string;
    rankBg: string;
    rankIcon: string;
  };
  booster?: {
    status: string;
    qualifiedDirectCount: number;
    daysRemaining: number;
  };
  onBoosterClick?: () => void;
}

const getBoosterBadgeMeta = (
  booster: HeroBalanceCardProps['booster'] | undefined,
  isDark: boolean
) => {
  const status = booster?.status || 'NONE';

  if (status === 'ELIGIBLE') {
    return {
      prefix: 'Booster Status:',
      value: 'Active',
      suffix: '⚡',
      title: 'Booster Pool Active — Click to view details',
      isAchiever: true,
      className: isDark
        ? 'bg-amber-500/15 text-amber-300 border-amber-400/40 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
        : 'bg-amber-50 text-amber-700 border-amber-300 shadow-xs',
    };
  }

  if (status === 'REWARD_DISTRIBUTED') {
    return {
      prefix: 'Booster Status:',
      value: 'Achieved',
      suffix: '🏆',
      title: 'Booster Pool Reward Achieved — Click to view details',
      isAchiever: true,
      className: isDark
        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
        : 'bg-emerald-50 text-emerald-700 border-emerald-300 shadow-xs',
    };
  }

  if (status === 'IN_PROGRESS') {
    const count = booster?.qualifiedDirectCount ?? 0;
    const days = booster?.daysRemaining ?? 0;
    return {
      prefix: 'Booster Status:',
      value: `${count}/2`,
      suffix: '⏳',
      title: `10-Day Booster Challenge in progress (${count}/2 referrals, ${days} days left)`,
      isAchiever: false,
      className: isDark
        ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/35'
        : 'bg-cyan-50 text-cyan-700 border-cyan-300',
    };
  }

  if (status === 'EXPIRED' || status === 'NOT_ELIGIBLE') {
    return {
      prefix: 'Booster Status:',
      value: 'Expired',
      suffix: '',
      title: '10-Day Booster Challenge window ended — Click to view details',
      isAchiever: false,
      className: isDark
        ? 'bg-rose-500/10 text-rose-300/90 border-rose-500/25'
        : 'bg-rose-50 text-rose-600 border-rose-200',
    };
  }

  return {
    prefix: 'Booster Status:',
    value: 'None',
    suffix: '',
    title: 'Deposit to activate your 10-Day Booster Challenge',
    isAchiever: false,
    className: isDark
      ? 'bg-white/5 text-slate-300 border-white/15'
      : 'bg-slate-100 text-slate-600 border-slate-300',
  };
};

/**
 * Total Balance hero card — now with User Profile integrated as requested.
 * Shows the user avatar, name, user ID, VIP level, Booster Pool status, wallet balance, total earned, and total withdrawn,
 * along with an interactive Eye toggle for balance privacy and real-time localized currency formatting.
 */
export const HeroBalanceCard: React.FC<HeroBalanceCardProps> = ({
  totalBalance,
  totalEarned,
  totalWithdrawn,
  identity,
  booster,
  onBoosterClick,
}) => {
  const { t } = useTheme();
  const { avatarUrl } = useAvatar();
  const { formatCurrency, t: translate } = useLocalization();

  const boosterMeta = getBoosterBadgeMeta(booster, t.isDark);

  // Balance privacy state persisted in localStorage
  const [isBalanceHidden, setIsBalanceHidden] = useState<boolean>(() => {
    try {
      return localStorage.getItem('metafirm_hide_balance') === 'true';
    } catch {
      return false;
    }
  });

  const toggleBalancePrivacy = () => {
    setIsBalanceHidden((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('metafirm_hide_balance', String(next));
      } catch {}
      return next;
    });
  };

  const subStats = [
    {
      label: translate('totalEarned', 'Total Earned'),
      value: isBalanceHidden ? '••••••' : formatCurrency(totalEarned),
      color: 'text-emerald-500',
      Icon: TrendingUp,
    },
    {
      label: translate('totalWithdrawn', 'Total Withdrawn'),
      value: isBalanceHidden ? '••••••' : formatCurrency(totalWithdrawn),
      color: 'text-red-400',
      Icon: ArrowUpRight,
    },
  ];

  return (
    <div className={`relative backdrop-blur-xl rounded-3xl border overflow-hidden transition-all duration-300 ${t.card}`} id="total-balance-card">
      {/* Decorative glow blobs */}
      <div className={`absolute -right-16 -top-16 w-64 h-64 rounded-full blur-3xl pointer-events-none ${t.isDark ? 'bg-cyan-500/20' : 'bg-violet-400/20'}`} />
      <div className={`absolute -left-10 -bottom-10 w-48 h-48 rounded-full blur-3xl pointer-events-none ${t.isDark ? 'bg-purple-600/20' : 'bg-sky-400/20'}`} />

      <div className="relative flex flex-col p-5 sm:p-7 space-y-6">
        
        {/* Top: User Avatar, Name, User ID, VIP Level & Booster Status */}
        {identity && (
          <div className={`flex items-center justify-between gap-2 sm:gap-3 pb-5 border-b ${t.sep}`}>
            <div className="flex items-center gap-3 sm:gap-4 min-w-0">
              <div
                className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br ${identity.rankBg} flex items-center justify-center shrink-0 overflow-hidden shadow-lg shadow-black/10 ${
                  boosterMeta.isAchiever
                    ? 'ring-2 ring-amber-400/80 border border-amber-300/60'
                    : 'border border-white/20'
                }`}
              >
                <img src={avatarUrl} alt={identity.name} className="w-full h-full object-cover" />
              </div>
              <div className="flex flex-col leading-tight text-left min-w-0">
                <span className={`font-bold text-sm sm:text-lg truncate max-w-[130px] sm:max-w-xs ${t.text}`}>
                  {identity.name}
                </span>
                <span className={`text-[11px] sm:text-xs font-mono mt-0.5 ${t.textSub}`}>
                  {identity.id}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1.5 sm:gap-2 shrink-0">
              <div
                className="flex items-center gap-1 px-2.5 sm:px-3 py-1 rounded-xl font-bold text-xs sm:text-sm shadow-sm whitespace-nowrap"
                style={{ color: identity.rankColor, background: `${identity.rankColor}15`, border: `1px solid ${identity.rankColor}25` }}
              >
                <span>{identity.rankIcon}</span>
                <span>{identity.rankLabel}</span>
              </div>

              <button
                type="button"
                onClick={onBoosterClick}
                title={boosterMeta.title}
                className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-xl border text-[10px] sm:text-xs transition-transform active:scale-95 cursor-pointer whitespace-nowrap ${boosterMeta.className}`}
              >
                <span className="opacity-80 font-medium">{boosterMeta.prefix}</span>
                <span className="font-bold">{boosterMeta.value}</span>
                {boosterMeta.suffix && <span aria-hidden="true">{boosterMeta.suffix}</span>}
              </button>
            </div>
          </div>
        )}

        {/* Bottom content: Balance + Substats */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          {/* Left: label + Eye Toggle + big number */}
          <div className="text-left">
            <div className="flex items-center gap-2 mb-2">
              <div className={`p-2 rounded-xl ${t.isDark ? 'bg-cyan-500/20' : 'bg-cyan-500/15'}`}>
                <img src={usdtIcon} alt="USDT" className="w-5 h-5 object-contain" />
              </div>
              <span className={`text-xs font-semibold uppercase tracking-widest ${t.textSub}`}>
                {translate('totalBalance', 'Total Balance')}
              </span>
              <button
                type="button"
                onClick={toggleBalancePrivacy}
                className={`p-1.5 rounded-lg transition-all cursor-pointer focus:outline-none ${
                  t.isDark
                    ? 'hover:bg-white/10 text-slate-400 hover:text-white'
                    : 'hover:bg-slate-200 text-slate-500 hover:text-slate-900'
                }`}
                title={isBalanceHidden ? 'Show Balance' : 'Hide Balance'}
                aria-label={isBalanceHidden ? 'Show Balance' : 'Hide Balance'}
                id="toggle-balance-privacy-btn"
              >
                {isBalanceHidden ? (
                  <EyeOff className="w-4 h-4 text-cyan-400" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
            <p className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-none bg-gradient-to-r from-cyan-400 to-purple-400 bg-clip-text text-transparent select-none">
              {isBalanceHidden ? (
                '••••••••'
              ) : (
                formatCurrency(totalBalance)
              )}
            </p>
            <p className={`text-xs mt-2 ${t.textSub}`}>USDT · MetaFirm Wallet</p>
          </div>

          {/* Right: sub-stats card */}
          <div className={`flex-shrink-0 w-full sm:w-auto rounded-2xl border px-5 py-4 backdrop-blur-sm transition-all duration-300 ${t.isDark ? 'bg-white/5 border-white/10' : 'bg-black/4 border-black/8'}`}>
            <div className="grid grid-cols-2 gap-0">
              {subStats.map(({ label, value, color, Icon }, i) => (
                <div key={label} className={`flex flex-col items-center text-center px-4 sm:px-6 ${i > 0 ? `border-l ${t.sep}` : ''}`}>
                  <div className={`p-1.5 rounded-lg mb-2 ${t.isDark ? 'bg-white/8' : 'bg-black/6'}`}>
                    <Icon className={`w-3.5 h-3.5 ${color}`} />
                  </div>
                  <p className={`text-base font-extrabold select-none ${color}`}>{value}</p>
                  <p className={`text-[10px] uppercase tracking-wider mt-0.5 ${t.textMuted}`}>{label}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};

export default HeroBalanceCard;
