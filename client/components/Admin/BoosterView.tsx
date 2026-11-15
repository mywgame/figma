/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  Rocket,
  Users,
  Award,
  Clock,
  DollarSign,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Search,
  Send,
  Eye,
  AlertCircle,
  Layers,
} from 'lucide-react';
import { Card } from '../ui/index.ts';
import { ThemeTokens } from '../ui/themeTokens.ts';
import { Toast } from '../ui/Feedback/index.tsx';
import { api } from '../../services/api.ts';
import { formatDateTime } from '../../utils/dateFormatter.ts';

interface AdminBoosterViewProps {
  t: ThemeTokens;
  isDark: boolean;
}

const formatUsd = (val: string | number | null | undefined): string => {
  const n = parseFloat(String(val ?? '0'));
  if (isNaN(n)) return '$0.00';
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export const BoosterView: React.FC<AdminBoosterViewProps> = ({ t, isDark }) => {
  const [overview, setOverview] = useState<any>(null);
  const [challenges, setChallenges] = useState<any[]>([]);
  const [challengesTotal, setChallengesTotal] = useState(0);
  const [rewards, setRewards] = useState<any[]>([]);
  const [rewardsTotal, setRewardsTotal] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'CHALLENGES' | 'REWARDS' | 'CYCLES'>('CHALLENGES');

  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  const [previewData, setPreviewData] = useState<any>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [isDistributing, setIsDistributing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ovRes, chRes, rwRes] = await Promise.all([
        api.getAdminBoosterOverview(),
        api.getAdminBoosterChallenges({ status: statusFilter, search: searchQuery, page, limit: 20 }),
        api.getAdminBoosterRewards({ page: 1, limit: 30 }),
      ]);

      if (!ovRes.success) {
        setError(ovRes.error?.message || 'Failed to load Booster Management overview.');
      } else {
        setOverview(ovRes.data);
      }

      if (chRes.success && chRes.data) {
        setChallenges(chRes.data.items || []);
        setChallengesTotal(chRes.data.total || 0);
      }
      if (rwRes.success && rwRes.data) {
        setRewards(rwRes.data.items || []);
        setRewardsTotal(rwRes.data.total || 0);
      }
    } catch (err: any) {
      setError(err.message || 'Error connecting to Booster Management APIs.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery, page]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handlePreviewDistribution = async () => {
    if (!overview?.activeCycle?.id) return;
    setIsPreviewLoading(true);
    try {
      const res = await api.previewAdminBoosterCycle(overview.activeCycle.id);
      if (res.success && res.data) {
        setPreviewData(res.data);
      } else {
        showToast(res.error?.message || 'Could not compute distribution preview.');
      }
    } catch (err: any) {
      showToast(err.message || 'Error previewing Booster Pool distribution.');
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const handleExecuteDistribution = async () => {
    if (!overview?.activeCycle?.id) return;
    setIsDistributing(true);
    try {
      const res = await api.distributeAdminBoosterCycle(overview.activeCycle.id);
      if (res.success && res.data) {
        showToast(
          `Distributed ${formatUsd(res.data.totalDistributedAmount)} across ${res.data.achieversCount} achiever(s). Rollover out: ${formatUsd(res.data.rolloverOutAmount)}.`
        );
        setPreviewData(null);
        await loadAll();
      } else {
        showToast(res.error?.message || 'Failed to execute Booster Pool distribution.');
      }
    } catch (err: any) {
      showToast(err.message || 'Error distributing Booster Pool rewards.');
    } finally {
      setIsDistributing(false);
    }
  };

  const metrics = overview?.metrics;
  const activeCycle = overview?.activeCycle;
  const cycles = overview?.cycles || [];

  if (loading && !overview) {
    return (
      <Card className="p-12 text-center flex flex-col items-center justify-center space-y-3">
        <RefreshCw className="w-8 h-8 text-cyan-500 animate-spin" />
        <p className={`text-xs font-semibold ${t.textMuted}`}>Loading Booster Income Management...</p>
      </Card>
    );
  }

  if (error && !overview) {
    return (
      <Card className="p-8 text-center space-y-4">
        <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
        <p className={`text-sm font-semibold ${t.text}`}>{error}</p>
        <button
          onClick={loadAll}
          className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer"
        >
          Retry
        </button>
      </Card>
    );
  }

  return (
    <div className="space-y-6 text-left">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className={`text-xl font-display font-bold ${t.text}`}>
            Booster Income Management
          </h2>
          <p className={`text-xs mt-0.5 ${t.textSub}`}>
            Monitor 10-Day Booster Challenges, verify Direct 1 &amp; 2 qualifications, and settle the 10% Company Turnover Pool.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={loadAll}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${t.sep} ${t.textSub} hover:text-cyan-500`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          {activeCycle && (
            <button
              onClick={handlePreviewDistribution}
              disabled={isPreviewLoading}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{isPreviewLoading ? 'Calculating...' : 'Preview & Settle Pool'}</span>
            </button>
          )}
        </div>
      </div>

      {/* 8 Executive KPI Metrics */}
      {metrics && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Total Challenges', value: String(metrics.totalChallenges), icon: Rocket, accent: 'text-cyan-500' },
            { label: 'Active Challenges', value: String(metrics.activeChallenges), icon: Clock, accent: 'text-blue-500' },
            { label: 'Eligible Achievers', value: String(metrics.eligibleAchievers), icon: Award, accent: 'text-emerald-500' },
            { label: 'Expired / Not Eligible', value: String(metrics.expiredChallenges), icon: XCircle, accent: 'text-rose-500' },
            { label: 'Eligible Company Turnover', value: formatUsd(metrics.totalEligibleCompanyTurnover), icon: DollarSign, accent: 'text-indigo-500' },
            { label: 'Active Booster Pool (10% + Rollover)', value: formatUsd(metrics.activeCyclePoolBalance), icon: Layers, accent: 'text-cyan-500' },
            { label: 'Total Distributed Rewards', value: formatUsd(metrics.totalDistributedRewards), icon: CheckCircle2, accent: 'text-emerald-500' },
            { label: 'Pending Booster Payouts', value: formatUsd(metrics.pendingBoosterRewards), icon: Send, accent: 'text-amber-500' },
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <Card key={kpi.label} className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[11px] font-medium ${t.textMuted}`}>{kpi.label}</span>
                  <Icon className={`w-4 h-4 ${kpi.accent} shrink-0`} />
                </div>
                <div className={`text-lg font-mono font-bold tabular-nums ${t.text}`}>
                  {kpi.value}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Active Cycle Settlement Summary / Preview Drawer */}
      {activeCycle && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-dashed border-slate-500/20">
            <div>
              <div className={`text-xs font-mono ${t.textMuted}`}>
                Active Open Cycle · {activeCycle.cycleCode} · Started {formatDateTime(activeCycle.startDate).localDate}
              </div>
              <h3 className={`text-base font-display font-bold mt-0.5 ${t.text}`}>
                {activeCycle.title} ({activeCycle.poolPercentage}% of Eligible Turnover)
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
              <span>Turnover: <strong className={t.text}>{formatUsd(activeCycle.eligibleTurnover)}</strong></span>
              <span>Gross 10%: <strong className={t.text}>{formatUsd(activeCycle.grossPoolAmount)}</strong></span>
              <span>Rollover In: <strong className={t.text}>{formatUsd(activeCycle.rolloverInAmount)}</strong></span>
              <span>Total Pool: <strong className="text-cyan-500">{formatUsd(activeCycle.totalAvailablePool)}</strong></span>
            </div>
          </div>

          {previewData && (
            <div className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 flex-grow text-xs">
                  <div>
                    <span className={t.textMuted}>Eligible Achievers</span>
                    <div className={`text-sm font-mono font-bold tabular-nums mt-0.5 ${t.text}`}>
                      {previewData.eligibleAchieversCount}
                    </div>
                  </div>
                  <div>
                    <span className={t.textMuted}>Equal Individual Share</span>
                    <div className={`text-sm font-mono font-bold tabular-nums mt-0.5 ${t.text}`}>
                      {formatUsd(previewData.individualShareAmount)}
                    </div>
                  </div>
                  <div>
                    <span className={t.textMuted}>Total Capped Payout</span>
                    <div className="text-sm font-mono font-bold tabular-nums mt-0.5 text-emerald-500">
                      {formatUsd(previewData.totalDistributedAmount)}
                    </div>
                  </div>
                  <div>
                    <span className={t.textMuted}>Surplus Rollover to Next Cycle</span>
                    <div className="text-sm font-mono font-bold tabular-nums mt-0.5 text-amber-500">
                      {formatUsd(previewData.rolloverOutAmount)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => setPreviewData(null)}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${t.sep} ${t.textSub}`}
                  >
                    Dismiss
                  </button>
                  <button
                    onClick={handleExecuteDistribution}
                    disabled={
                      isDistributing ||
                      previewData.eligibleAchieversCount === 0 ||
                      parseFloat(previewData.totalDistributedAmount) <= 0
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isDistributing ? 'Distributing...' : 'Confirm & Distribute Rewards'}</span>
                  </button>
                </div>
              </div>

              {previewData.allocations?.length > 0 ? (
                <div className="overflow-x-auto border-t pt-3 border-slate-500/20">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className={`border-b ${t.sep} ${t.textMuted}`}>
                        <th className="py-2 pr-4">Achiever</th>
                        <th className="py-2 pr-4 text-right">Package Cap</th>
                        <th className="py-2 pr-4 text-right">Equal Share</th>
                        <th className="py-2 pr-4 text-right">Final Payout</th>
                        <th className="py-2 text-right">Capped Surplus (Rollover)</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${t.sep}`}>
                      {previewData.allocations.map((al: any) => (
                        <tr key={al.challengeId}>
                          <td className={`py-2 pr-4 ${t.text}`}>
                            <span className="font-mono">{al.displayId}</span>
                            <span className={`mx-1.5 ${t.textMuted}`}>·</span>
                            <span className={t.textSub}>{al.email || al.username}</span>
                          </td>
                          <td className={`py-2 pr-4 text-right font-mono tabular-nums ${t.textSub}`}>
                            {formatUsd(al.packageCapAmount)}
                          </td>
                          <td className={`py-2 pr-4 text-right font-mono tabular-nums ${t.textSub}`}>
                            {formatUsd(al.uncappedShareAmount)}
                          </td>
                          <td className="py-2 pr-4 text-right font-mono font-bold tabular-nums text-emerald-500">
                            {formatUsd(al.finalRewardAmount)}
                          </td>
                          <td className="py-2 text-right font-mono tabular-nums text-amber-500">
                            {formatUsd(al.cappedExcessAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className={`text-xs ${t.textMuted}`}>
                  No eligible Booster Achievers ready for payout in the current cycle yet.
                </p>
              )}
            </div>
          )}
        </Card>
      )}

      {/* Sub-Tabs Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className={`inline-flex items-center gap-1 p-1 rounded-xl border ${t.sep} ${isDark ? 'bg-white/5' : 'bg-gray-100'}`}>
          {[
            { id: 'CHALLENGES' as const, label: `Challenges (${challengesTotal})` },
            { id: 'REWARDS' as const, label: `Reward History (${rewardsTotal})` },
            { id: 'CYCLES' as const, label: `Pool Cycles (${cycles.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveSubTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeSubTab === tab.id
                  ? isDark
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-gray-900 shadow-xs'
                  : t.textSub
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeSubTab === 'CHALLENGES' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${t.textMuted}`} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setPage(1);
                  setSearchQuery(e.target.value);
                }}
                placeholder="Search user ID, email..."
                className={`pl-8 pr-3 py-1.5 rounded-xl border text-xs focus:outline-none ${
                  isDark ? 'bg-white/5 border-white/10 text-white' : 'bg-white border-gray-200 text-gray-900'
                }`}
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value);
              }}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer focus:outline-none ${
                isDark ? 'bg-[#0d112b] border-white/10 text-white' : 'bg-white border-gray-200 text-gray-900'
              }`}
            >
              <option value="ALL">All Statuses</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="ELIGIBLE">Eligible</option>
              <option value="NOT_ELIGIBLE">Not Eligible</option>
              <option value="EXPIRED">Expired</option>
              <option value="REWARD_DISTRIBUTED">Reward Distributed</option>
            </select>
          </div>
        )}
      </div>

      {/* Sub-Tab Content */}
      {activeSubTab === 'CHALLENGES' && (
        <Card className="p-5 overflow-x-auto">
          {challenges.length === 0 ? (
            <div className={`py-10 text-center text-xs ${t.textMuted}`}>
              No Booster Challenges match the current filter.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className={`border-b ${t.sep} ${t.textMuted}`}>
                  <th className="py-2.5 pr-4">User</th>
                  <th className="py-2.5 pr-4 text-right">Package</th>
                  <th className="py-2.5 pr-4">Activated / Expires</th>
                  <th className="py-2.5 pr-4">Direct Referral 1</th>
                  <th className="py-2.5 pr-4">Direct Referral 2</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Final Reward</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${t.sep}`}>
                {challenges.map((ch) => (
                  <tr key={ch.id} className="hover:bg-white/5">
                    <td className="py-3 pr-4">
                      <div className={`font-semibold ${t.text}`}>{ch.name || ch.username || ch.displayId}</div>
                      <div className={`font-mono text-[11px] ${t.textMuted}`}>
                        {ch.displayId} · {ch.email}
                      </div>
                    </td>
                    <td className={`py-3 pr-4 text-right font-mono font-bold tabular-nums ${t.text}`}>
                      {formatUsd(ch.packageAmount)}
                    </td>
                    <td className={`py-3 pr-4 whitespace-nowrap ${t.textSub}`}>
                      <div>Start: {formatDateTime(ch.activatedAt).localDate}</div>
                      <div className={t.textMuted}>End: {formatDateTime(ch.expiresAt).localDate}</div>
                    </td>
                    <td className="py-3 pr-4">
                      {ch.direct1User ? (
                        <div>
                          <span className="font-mono text-emerald-500">{formatUsd(ch.direct1PackageAmount)}</span>
                          <div className={`text-[11px] ${t.textMuted}`}>{ch.direct1User.userId}</div>
                        </div>
                      ) : (
                        <span className={t.textMuted}>Pending</span>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      {ch.direct2User ? (
                        <div>
                          <span className="font-mono text-emerald-500">{formatUsd(ch.direct2PackageAmount)}</span>
                          <div className={`text-[11px] ${t.textMuted}`}>{ch.direct2User.userId}</div>
                        </div>
                      ) : (
                        <span className={t.textMuted}>Pending</span>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-semibold">
                      <span
                        className={
                          ch.status === 'ELIGIBLE' || ch.status === 'REWARD_DISTRIBUTED'
                            ? 'text-emerald-500'
                            : ch.status === 'IN_PROGRESS'
                              ? 'text-cyan-500'
                              : 'text-rose-500'
                        }
                      >
                        {ch.displayStatus}
                      </span>
                    </td>
                    <td className="py-3 text-right font-mono font-bold tabular-nums text-emerald-500">
                      {formatUsd(ch.finalRewardAmount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {activeSubTab === 'REWARDS' && (
        <Card className="p-5 overflow-x-auto">
          {rewards.length === 0 ? (
            <div className={`py-10 text-center text-xs ${t.textMuted}`}>
              No Booster Pool rewards have been distributed yet.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className={`border-b ${t.sep} ${t.textMuted}`}>
                  <th className="py-2.5 pr-4">Distributed At</th>
                  <th className="py-2.5 pr-4">Cycle</th>
                  <th className="py-2.5 pr-4">User</th>
                  <th className="py-2.5 pr-4 text-right">Package Cap</th>
                  <th className="py-2.5 pr-4 text-right">Equal Share</th>
                  <th className="py-2.5 pr-4 text-right">Final Paid</th>
                  <th className="py-2.5 text-right">Excess Rollover</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${t.sep}`}>
                {rewards.map((rw) => (
                  <tr key={rw.id} className="hover:bg-white/5">
                    <td className={`py-3 pr-4 whitespace-nowrap ${t.textSub}`}>
                      {formatDateTime(rw.distributedAt).localDate}
                    </td>
                    <td className={`py-3 pr-4 font-mono ${t.text}`}>{rw.cycleCode}</td>
                    <td className="py-3 pr-4">
                      <div className={`font-semibold ${t.text}`}>{rw.username || rw.displayId}</div>
                      <div className={`font-mono text-[11px] ${t.textMuted}`}>{rw.email}</div>
                    </td>
                    <td className={`py-3 pr-4 text-right font-mono tabular-nums ${t.textSub}`}>
                      {formatUsd(rw.packageCapAmount)}
                    </td>
                    <td className={`py-3 pr-4 text-right font-mono tabular-nums ${t.textSub}`}>
                      {formatUsd(rw.uncappedShareAmount)}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono font-bold tabular-nums text-emerald-500">
                      {formatUsd(rw.finalRewardAmount)}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-amber-500">
                      {formatUsd(rw.cappedExcessAmount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {activeSubTab === 'CYCLES' && (
        <Card className="p-5 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className={`border-b ${t.sep} ${t.textMuted}`}>
                <th className="py-2.5 pr-4">Cycle Code</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 pr-4 text-right">Turnover</th>
                <th className="py-2.5 pr-4 text-right">10% Gross Pool</th>
                <th className="py-2.5 pr-4 text-right">Rollover In</th>
                <th className="py-2.5 pr-4 text-right">Distributed</th>
                <th className="py-2.5 text-right">Rollover Out</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${t.sep}`}>
              {cycles.map((c: any) => (
                <tr key={c.id} className="hover:bg-white/5">
                  <td className={`py-3 pr-4 font-mono font-semibold ${t.text}`}>{c.cycleCode}</td>
                  <td className="py-3 pr-4 font-semibold">
                    <span className={c.status === 'OPEN' ? 'text-cyan-500' : 'text-emerald-500'}>
                      {c.status}
                    </span>
                  </td>
                  <td className={`py-3 pr-4 text-right font-mono tabular-nums ${t.textSub}`}>
                    {formatUsd(c.eligibleTurnover)}
                  </td>
                  <td className={`py-3 pr-4 text-right font-mono tabular-nums ${t.textSub}`}>
                    {formatUsd(c.grossPoolAmount)}
                  </td>
                  <td className={`py-3 pr-4 text-right font-mono tabular-nums ${t.textSub}`}>
                    {formatUsd(c.rolloverInAmount)}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono font-bold tabular-nums text-emerald-500">
                    {formatUsd(c.totalDistributedAmount)}
                  </td>
                  <td className="py-3 text-right font-mono tabular-nums text-amber-500">
                    {formatUsd(c.rolloverOutAmount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {toastMessage && (
        <Toast message={toastMessage} variant="success" onClose={() => setToastMessage(null)} />
      )}
    </div>
  );
};

export default BoosterView;
