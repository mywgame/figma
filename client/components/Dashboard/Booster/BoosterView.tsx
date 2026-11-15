/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  Rocket,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Users,
  Award,
  ArrowUpRight,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { DashboardLayout } from '../Layout/DashboardLayout.tsx';
import { useTheme } from '../../../hooks/useTheme.ts';
import { api } from '../../../services/api.ts';
import { formatDateTime } from '../../../utils/dateFormatter.ts';

interface BoosterViewProps {
  onBack: () => void;
  onNavigateToDeposit: () => void;
  onNavigateToTeam: () => void;
}

interface DirectSlot {
  slot: 1 | 2;
  userId: string | null;
  displayId: string | null;
  name: string | null;
  packageAmount: string | null;
  qualifiedAt: string | null;
  status: 'QUALIFIED' | 'PENDING';
}

interface BoosterPayload {
  serverTime: string;
  launchDate: string;
  challenge: {
    id: string;
    status: string;
    displayStatus: string;
    packageAmount: string;
    activatedAt: string;
    expiresAt: string;
    remainingSeconds: number;
    requiredReferrals: number;
    qualifiedDirectCount: number;
    direct1: DirectSlot;
    direct2: DirectSlot;
    nonQualifyingDirects: Array<{
      userId: string;
      displayId: string;
      name: string;
      registeredAt: string;
      depositAmount: string | null;
      reason: string;
    }>;
    estimatedRewardAmount: string;
    finalRewardAmount: string;
    maxRewardCapAmount: string;
    rewardedAt: string | null;
    rewardTransactionId: string | null;
  } | null;
  pool: {
    cycleId: string;
    cycleCode: string;
    title: string;
    status: string;
    startDate: string;
    poolPercentage: string;
    eligibleTurnover: string;
    grossPoolAmount: string;
    rolloverInAmount: string;
    totalAvailablePool: string;
    eligibleAchieversCount: number;
    estimatedIndividualShare: string;
  };
  rewardHistory: Array<{
    id: string;
    cycleId: string;
    cycleCode: string | null;
    cycleTitle: string | null;
    packageCapAmount: string;
    uncappedShareAmount: string;
    finalRewardAmount: string;
    cappedExcessAmount: string;
    transactionId: string;
    distributedAt: string;
  }>;
}

const formatUsd = (val: string | number | null | undefined): string => {
  const n = parseFloat(String(val ?? '0'));
  if (isNaN(n)) return '$0.00';
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const formatCountdown = (totalSeconds: number): { days: string; hours: string; minutes: string; seconds: string } => {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const d = Math.floor(clamped / 86400);
  const h = Math.floor((clamped % 86400) / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return {
    days: String(d).padStart(2, '0'),
    hours: String(h).padStart(2, '0'),
    minutes: String(m).padStart(2, '0'),
    seconds: String(s).padStart(2, '0'),
  };
};

const getStatusStyle = (status: string, isDark: boolean) => {
  switch (status) {
    case 'ELIGIBLE':
    case 'REWARD_DISTRIBUTED':
      return {
        text: isDark ? 'text-emerald-400' : 'text-emerald-700',
        surface: isDark ? 'bg-emerald-500/10 border-emerald-500/25' : 'bg-emerald-50 border-emerald-200',
        icon: CheckCircle2,
      };
    case 'IN_PROGRESS':
      return {
        text: isDark ? 'text-cyan-400' : 'text-cyan-700',
        surface: isDark ? 'bg-cyan-500/10 border-cyan-500/25' : 'bg-cyan-50 border-cyan-200',
        icon: Clock,
      };
    case 'NOT_ELIGIBLE':
    case 'EXPIRED':
      return {
        text: isDark ? 'text-rose-400' : 'text-rose-700',
        surface: isDark ? 'bg-rose-500/10 border-rose-500/25' : 'bg-rose-50 border-rose-200',
        icon: XCircle,
      };
    default:
      return {
        text: isDark ? 'text-amber-400' : 'text-amber-700',
        surface: isDark ? 'bg-amber-500/10 border-amber-500/25' : 'bg-amber-50 border-amber-200',
        icon: AlertCircle,
      };
  }
};

export const BoosterView: React.FC<BoosterViewProps> = ({
  onBack,
  onNavigateToDeposit,
  onNavigateToTeam,
}) => {
  const { t } = useTheme();
  const [data, setData] = useState<BoosterPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [liveRemainingSeconds, setLiveRemainingSeconds] = useState<number>(0);

  const loadBooster = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getUserBoosterStatus();
      if (res.success && res.data) {
        setData(res.data);
        setLiveRemainingSeconds(res.data.challenge?.remainingSeconds ?? 0);
      } else {
        setError(res.error?.message || 'Unable to load Booster Challenge status.');
      }
    } catch (err: any) {
      setError(err.message || 'Network error while fetching Booster Challenge.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBooster();
  }, [loadBooster]);

  // Server-anchored 1-second tick for countdown
  useEffect(() => {
    if (!data?.challenge || data.challenge.status !== 'IN_PROGRESS') return;
    const expiresMs = new Date(data.challenge.expiresAt).getTime();
    const serverOffsetMs = new Date(data.serverTime).getTime() - Date.now();

    const tick = () => {
      const syncedNowMs = Date.now() + serverOffsetMs;
      const secs = Math.max(0, Math.floor((expiresMs - syncedNowMs) / 1000));
      setLiveRemainingSeconds(secs);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [data]);

  const challenge = data?.challenge || null;
  const pool = data?.pool || null;
  const countdown = formatCountdown(liveRemainingSeconds);

  const renderDirectRow = (slot: DirectSlot, requiredAmount: string) => {
    const qualified = slot.status === 'QUALIFIED';
    return (
      <div
        key={slot.slot}
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-4 border-b last:border-b-0 ${t.sep}`}
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            {qualified ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            ) : (
              <Clock className="w-4 h-4 text-amber-500 shrink-0" />
            )}
            <span className={`text-sm font-semibold ${t.text}`}>
              Direct Referral {slot.slot}
            </span>
            <span className={`text-xs ${t.textMuted}`}>·</span>
            <span className={`text-xs font-medium ${qualified ? 'text-emerald-500' : t.textSub}`}>
              {qualified ? 'Verified & Qualified' : 'Awaiting Qualifying Referral'}
            </span>
          </div>
          <div className={`text-xs ${t.textMuted} flex flex-wrap items-center gap-2`}>
            {qualified ? (
              <>
                <span className="font-mono tabular-nums">{slot.displayId || 'Member'}</span>
                <span aria-hidden="true">·</span>
                <span>{slot.name || 'Direct Partner'}</span>
                {slot.qualifiedAt && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Qualified {formatDateTime(slot.qualifiedAt).localDate}</span>
                  </>
                )}
              </>
            ) : (
              <span>Requires a new Level-1 signup depositing {formatUsd(requiredAmount)} or more within 10 days</span>
            )}
          </div>
        </div>

        <div className="flex items-center sm:flex-col sm:items-end justify-between gap-1 shrink-0">
          <span className={`text-sm font-mono font-bold tabular-nums ${qualified ? 'text-emerald-500' : t.textMuted}`}>
            {qualified ? formatUsd(slot.packageAmount) : '—'}
          </span>
          <span className={`text-[11px] font-mono tabular-nums ${t.textMuted}`}>
            Min Required: {formatUsd(requiredAmount)}
          </span>
        </div>
      </div>
    );
  };

  return (
    <DashboardLayout
      title="Booster Income — 10-Day Challenge"
      description="Activate your package, complete 2 qualifying Level-1 direct referrals within 10 days, and earn an equal share from the Booster Pool."
      onBack={onBack}
    >
      <div className="space-y-6 w-full text-left" id="booster-challenge-view">
        {loading ? (
          <div className={`rounded-2xl border p-8 space-y-4 animate-pulse ${t.card}`}>
            <div className={`h-6 w-56 rounded ${t.skeletonBase}`} />
            <div className={`h-4 w-80 rounded ${t.skeletonBase}`} />
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className={`h-20 rounded-xl ${t.skeletonBase}`} />
              ))}
            </div>
          </div>
        ) : error ? (
          <div className={`rounded-2xl border p-8 text-center space-y-4 ${t.card}`}>
            <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
            <div className="space-y-1">
              <h3 className={`text-base font-bold ${t.text}`}>Could Not Load Booster Challenge</h3>
              <p className={`text-xs ${t.textSub}`}>{error}</p>
            </div>
            <button
              onClick={loadBooster}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : (
          <>
            {/* 1. Primary Challenge Overview & Live Server Countdown */}
            <section className={`rounded-2xl border p-5 sm:p-6 ${t.card}`}>
              {!challenge ? (
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                  <div className="space-y-2 max-w-2xl">
                    <div className={`text-xs font-medium flex items-center gap-2 ${t.textSub}`}>
                      <Rocket className="w-4 h-4 text-cyan-500" />
                      <span>10-Day Booster Challenge</span>
                      <span aria-hidden="true">·</span>
                      <span>Not Activated Yet</span>
                    </div>
                    <h2 className={`text-xl sm:text-2xl font-display font-bold ${t.text}`}>
                      Activate Your First Package to Start the 10-Day Challenge
                    </h2>
                    <p className={`text-xs sm:text-sm leading-relaxed ${t.textSub}`}>
                      Your first completed real USDT deposit sets your Activated Package Amount and opens your 10-day window. Complete 2 new Level-1 direct referrals with the same or higher package to earn an equal share of the 10% Booster Pool (capped up to your package amount).
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <button
                      onClick={onNavigateToDeposit}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Wallet className="w-4 h-4" />
                      <span>Deposit to Activate</span>
                    </button>
                  </div>
                </div>
              ) : (
                (() => {
                  const statusMeta = getStatusStyle(challenge.status, t.isDark);
                  const StatusIcon = statusMeta.icon;
                  const overallEligibility =
                    challenge.status === 'ELIGIBLE' || challenge.status === 'REWARD_DISTRIBUTED'
                      ? 'Eligible for Booster Pool'
                      : challenge.status === 'IN_PROGRESS'
                        ? `${challenge.qualifiedDirectCount} of 2 Direct Referrals Qualified`
                        : 'Not Eligible for Pool Payout';

                  return (
                    <div className="space-y-6">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 pb-5 border-b border-dashed border-slate-500/20">
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold ${statusMeta.surface} ${statusMeta.text}`}>
                              <StatusIcon className="w-3.5 h-3.5" />
                              <span>{challenge.displayStatus}</span>
                            </span>
                            <span className={t.textMuted} aria-hidden="true">·</span>
                            <span className={t.textSub}>{overallEligibility}</span>
                          </div>
                          <h2 className={`text-xl sm:text-2xl font-display font-bold ${t.text}`}>
                            Activated Package:{' '}
                            <span className="font-mono tabular-nums text-cyan-500">
                              {formatUsd(challenge.packageAmount)}
                            </span>
                          </h2>
                          <div className={`flex flex-wrap items-center gap-2 text-xs ${t.textMuted}`}>
                            <span>Started {formatDateTime(challenge.activatedAt).localDate}</span>
                            <span aria-hidden="true">·</span>
                            <span>Expires {formatDateTime(challenge.expiresAt).localDate}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              Max Reward Cap: {formatUsd(challenge.maxRewardCapAmount)}
                            </span>
                          </div>
                        </div>

                        {/* Live Server-Synced Countdown */}
                        <div className="shrink-0">
                          <div className={`text-[11px] font-medium mb-1.5 ${t.textMuted}`}>
                            {challenge.status === 'IN_PROGRESS'
                              ? 'Remaining Time (Server Synced)'
                              : 'Challenge Window Status'}
                          </div>
                          {challenge.status === 'IN_PROGRESS' ? (
                            <div className="grid grid-cols-4 gap-2 text-center">
                              {[
                                { label: 'Days', val: countdown.days },
                                { label: 'Hrs', val: countdown.hours },
                                { label: 'Min', val: countdown.minutes },
                                { label: 'Sec', val: countdown.seconds },
                              ].map((unit) => (
                                <div
                                  key={unit.label}
                                  className={`px-3 py-2 rounded-xl border ${t.sep} ${t.inset}`}
                                >
                                  <div className={`text-base sm:text-lg font-mono font-bold tabular-nums leading-none ${t.text}`}>
                                    {unit.val}
                                  </div>
                                  <div className={`text-[10px] mt-1 ${t.textMuted}`}>{unit.label}</div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className={`px-4 py-2.5 rounded-xl border text-xs font-mono font-semibold ${statusMeta.surface} ${statusMeta.text}`}>
                              {challenge.displayStatus}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* 4 Key Challenge Metrics Strip */}
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="space-y-1">
                          <div className={`text-xs ${t.textMuted}`}>Qualifying Referrals</div>
                          <div className={`text-lg font-mono font-bold tabular-nums ${t.text}`}>
                            {challenge.qualifiedDirectCount} / {challenge.requiredReferrals}
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className={`text-xs ${t.textMuted}`}>Overall Eligibility</div>
                          <div className={`text-sm sm:text-base font-semibold ${statusMeta.text}`}>
                            {challenge.displayStatus}
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className={`text-xs ${t.textMuted}`}>Estimated Booster Reward</div>
                          <div className="text-lg font-mono font-bold tabular-nums text-cyan-500">
                            {formatUsd(challenge.estimatedRewardAmount)}
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className={`text-xs ${t.textMuted}`}>Final Booster Reward</div>
                          <div className="text-lg font-mono font-bold tabular-nums text-emerald-500">
                            {formatUsd(challenge.finalRewardAmount)}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}
            </section>

            {/* 2. Two-Column Split: Direct Referral Qualification + Active Booster Pool */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Left: Direct Referrals 1 & 2 */}
              <section className={`lg:col-span-7 rounded-2xl border p-5 sm:p-6 flex flex-col justify-between ${t.card}`}>
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className={`text-base font-display font-bold ${t.text}`}>
                        Direct Referral Qualification (Level 1)
                      </h3>
                      <p className={`text-xs mt-0.5 ${t.textSub}`}>
                        Only direct Level-1 partners registered after your package activation with equal or higher packages qualify.
                      </p>
                    </div>
                    <button
                      onClick={onNavigateToTeam}
                      className={`inline-flex items-center gap-1 text-xs font-semibold text-cyan-500 hover:text-cyan-400 cursor-pointer shrink-0`}
                    >
                      <span>My Team</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {challenge ? (
                    <div className={`divide-y ${t.sep}`}>
                      {renderDirectRow(challenge.direct1, challenge.packageAmount)}
                      {renderDirectRow(challenge.direct2, challenge.packageAmount)}
                    </div>
                  ) : (
                    <div className={`py-6 text-xs ${t.textMuted}`}>
                      Once you complete your first deposit, your 2 direct referral qualification slots will appear here.
                    </div>
                  )}

                  {challenge && challenge.nonQualifyingDirects.length > 0 && (
                    <div className={`pt-4 border-t ${t.sep} space-y-2`}>
                      <div className={`text-xs font-semibold ${t.textSub}`}>
                        Other Direct Signups During Window (Not Qualified Yet)
                      </div>
                      <div className="space-y-2">
                        {challenge.nonQualifyingDirects.map((nd) => (
                          <div
                            key={nd.userId}
                            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs py-2 border-b last:border-b-0 ${t.sep}`}
                          >
                            <div className="flex items-center gap-2">
                              <span className={`font-mono ${t.text}`}>{nd.displayId}</span>
                              <span className={t.textMuted}>·</span>
                              <span className={t.textSub}>{nd.name}</span>
                            </div>
                            <span className="text-amber-500 font-medium">{nd.reason}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Right: Active Booster Pool Information */}
              <section className={`lg:col-span-5 rounded-2xl border p-5 sm:p-6 flex flex-col justify-between ${t.card}`}>
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className={`text-base font-display font-bold ${t.text}`}>
                        Booster Pool Information
                      </h3>
                      <p className={`text-xs mt-0.5 ${t.textMuted}`}>
                        {pool ? `${pool.cycleCode} · Active Booster Pool Cycle` : 'Active Cycle'}
                      </p>
                    </div>
                    <Award className="w-5 h-5 text-amber-500 shrink-0" />
                  </div>

                  {pool && (
                    <div className={`divide-y ${t.sep}`}>
                      <div className="flex items-center justify-between py-3 text-xs">
                        <span className={t.textSub}>Current Cycle Booster Pool</span>
                        <span className={`font-mono font-bold tabular-nums ${t.text}`}>
                          {formatUsd(pool.grossPoolAmount)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-3 text-xs">
                        <span className={t.textSub}>Previous Cycle Rollover In</span>
                        <span className={`font-mono font-bold tabular-nums ${t.text}`}>
                          {formatUsd(pool.rolloverInAmount)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-3 text-xs">
                        <span className={t.textSub}>Total Available Booster Pool</span>
                        <span className="font-mono font-bold tabular-nums text-cyan-500 text-sm">
                          {formatUsd(pool.totalAvailablePool)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-3 text-xs">
                        <span className={t.textSub}>Current Eligible Achievers</span>
                        <span className={`font-mono font-bold tabular-nums ${t.text}`}>
                          {pool.eligibleAchieversCount}
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-3 text-xs">
                        <span className={t.textSub}>Est. Equal Share (Before Cap)</span>
                        <span className="font-mono font-bold tabular-nums text-emerald-500">
                          {formatUsd(pool.estimatedIndividualShare)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <div className={`mt-4 pt-3 border-t ${t.sep} flex items-center gap-2 text-[11px] ${t.textMuted}`}>
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Every achiever payout is capped at their package amount; excess rolls over to the next pool.</span>
                </div>
              </section>
            </div>

            {/* 3. Program Rules Summary */}
            <section className={`rounded-2xl border p-5 sm:p-6 ${t.card}`}>
              <h3 className={`text-sm font-display font-bold mb-3 ${t.text}`}>
                Program Rules &amp; Reward Cap
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 text-xs">
                <div className={t.textSub}>
                  <span className={`font-semibold ${t.text}`}>01. Package Activation:</span> Your first completed real deposit activates the 10-day challenge.
                </div>
                <div className={t.textSub}>
                  <span className={`font-semibold ${t.text}`}>02. 10-Day Window:</span> Complete 2 qualifying direct referrals before the server countdown expires.
                </div>
                <div className={t.textSub}>
                  <span className={`font-semibold ${t.text}`}>03. Equal or Higher Package:</span> Both direct members must activate a package &ge; yours.
                </div>
                <div className={t.textSub}>
                  <span className={`font-semibold ${t.text}`}>04. Booster Pool:</span> Dedicated Booster Pool funds accumulate for each active cycle.
                </div>
                <div className={t.textSub}>
                  <span className={`font-semibold ${t.text}`}>05. Equal Share:</span> Pool is divided equally across all eligible achievers on cycle settlement.
                </div>
                <div className={t.textSub}>
                  <span className={`font-semibold ${t.text}`}>06. Package Max Cap:</span> Maximum reward is capped at your activated package amount.
                </div>
              </div>
            </section>

            {/* 4. Booster Reward Transaction History */}
            <section className={`rounded-2xl border p-5 sm:p-6 ${t.card}`}>
              <div className="flex items-center justify-between gap-3 mb-4">
                <div>
                  <h3 className={`text-base font-display font-bold ${t.text}`}>
                    Booster Reward Transaction History
                  </h3>
                  <p className={`text-xs ${t.textMuted}`}>
                    Immutable ledger of settled Booster Pool payouts credited to your wallet
                  </p>
                </div>
                <button
                  onClick={loadBooster}
                  className={`p-2 rounded-xl border transition-colors cursor-pointer ${t.sep} ${t.textSub} hover:text-cyan-500`}
                  title="Refresh Booster Status"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>

              {!data?.rewardHistory || data.rewardHistory.length === 0 ? (
                <div className={`py-8 text-center text-xs ${t.textMuted}`}>
                  No Booster Pool rewards distributed to your account yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className={`border-b text-[11px] font-medium ${t.sep} ${t.textMuted}`}>
                        <th className="py-2.5 pr-4">Distributed Date</th>
                        <th className="py-2.5 pr-4">Cycle</th>
                        <th className="py-2.5 pr-4 text-right">Equal Share</th>
                        <th className="py-2.5 pr-4 text-right">Package Cap</th>
                        <th className="py-2.5 pr-4 text-right">Final Reward</th>
                        <th className="py-2.5 text-right">Ledger Ref</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y text-xs ${t.sep}`}>
                      {data.rewardHistory.map((row) => (
                        <tr key={row.id} className="hover:bg-white/5 transition-colors">
                          <td className={`py-3 pr-4 whitespace-nowrap ${t.textSub}`}>
                            {formatDateTime(row.distributedAt).localDate}
                          </td>
                          <td className={`py-3 pr-4 font-mono ${t.text}`}>
                            {row.cycleCode || row.cycleTitle || 'Cycle'}
                          </td>
                          <td className={`py-3 pr-4 text-right font-mono tabular-nums ${t.textSub}`}>
                            {formatUsd(row.uncappedShareAmount)}
                          </td>
                          <td className={`py-3 pr-4 text-right font-mono tabular-nums ${t.textSub}`}>
                            {formatUsd(row.packageCapAmount)}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono font-bold tabular-nums text-emerald-500">
                            +{formatUsd(row.finalRewardAmount)}
                          </td>
                          <td className={`py-3 text-right font-mono text-[11px] ${t.textMuted}`}>
                            {row.transactionId.slice(0, 8)}...
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default BoosterView;
