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
  UserPlus,
  X,
  Gift,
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

  // Manual Achiever Modal state
  const [showManualModal, setShowManualModal] = useState(false);
  const [candidateSearch, setCandidateSearch] = useState('');
  const [candidates, setCandidates] = useState<any[]>([]);
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState<any | null>(null);
  const [manualUserIdentifier, setManualUserIdentifier] = useState('');
  const [manualPackageAmount, setManualPackageAmount] = useState('');
  const [manualDirect1, setManualDirect1] = useState('');
  const [manualDirect2, setManualDirect2] = useState('');
  const [manualNotes, setManualNotes] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const [isAddingManual, setIsAddingManual] = useState(false);

  // Manual Reward Distribution Modal state
  const [showManualPayoutModal, setShowManualPayoutModal] = useState(false);
  const [payoutMode, setPayoutMode] = useState<'SINGLE' | 'BATCH_CAP' | 'BATCH_POOL'>('SINGLE');
  const [eligibleAchieversList, setEligibleAchieversList] = useState<any[]>([]);
  const [eligibleListLoading, setEligibleListLoading] = useState(false);
  const [selectedPayoutChallengeId, setSelectedPayoutChallengeId] = useState('');
  const [manualRewardAmount, setManualRewardAmount] = useState('');
  const [customBatchPoolAmount, setCustomBatchPoolAmount] = useState('');
  const [deductFromPool, setDeductFromPool] = useState(false);
  const [payoutNote, setPayoutNote] = useState('');
  const [payoutError, setPayoutError] = useState<string | null>(null);
  const [isPayingManual, setIsPayingManual] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const fetchCandidates = useCallback(async (q: string) => {
    setCandidatesLoading(true);
    try {
      const res = await api.searchAdminBoosterCandidates(q);
      if (res.success && Array.isArray(res.data)) {
        setCandidates(res.data);
      }
    } catch {
      // Non-fatal search error
    } finally {
      setCandidatesLoading(false);
    }
  }, []);

  const openManualModal = (prefillChallenge?: any) => {
    setManualError(null);
    setSelectedCandidate(null);
    if (prefillChallenge) {
      setManualUserIdentifier(prefillChallenge.displayId || prefillChallenge.email || '');
      setManualPackageAmount(String(parseFloat(prefillChallenge.packageAmount || '0') || ''));
      setCandidateSearch(prefillChallenge.displayId || prefillChallenge.email || '');
    } else {
      setManualUserIdentifier('');
      setManualPackageAmount('');
      setCandidateSearch('');
    }
    setManualDirect1('');
    setManualDirect2('');
    setManualNotes('');
    setShowManualModal(true);
    fetchCandidates(prefillChallenge?.displayId || '');
  };

  useEffect(() => {
    if (!showManualModal) return;
    const timer = setTimeout(() => {
      fetchCandidates(candidateSearch);
    }, 250);
    return () => clearTimeout(timer);
  }, [candidateSearch, showManualModal, fetchCandidates]);

  const handleSelectCandidate = (cand: any) => {
    setSelectedCandidate(cand);
    setManualUserIdentifier(cand.displayId || cand.email);
    const defaultPkg = cand.challengePackageAmount || cand.firstRealDepositAmount || '';
    if (defaultPkg) {
      const num = parseFloat(defaultPkg);
      setManualPackageAmount(isNaN(num) ? '' : String(num));
    }
    setManualError(null);
  };

  const handleSubmitManualAchiever = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualUserIdentifier.trim()) {
      setManualError('Please select or enter a User ID, email, or username.');
      return;
    }
    setIsAddingManual(true);
    setManualError(null);
    try {
      const res = await api.addManualAdminBoosterAchiever({
        userIdentifier: manualUserIdentifier.trim(),
        packageAmount: manualPackageAmount.trim() || undefined,
        direct1Identifier: manualDirect1.trim() || undefined,
        direct2Identifier: manualDirect2.trim() || undefined,
        notes: manualNotes.trim() || undefined,
      });
      if (res.success && res.data) {
        setShowManualModal(false);
        setPreviewData(null);
        showToast(
          `Added ${res.data.user?.displayId || manualUserIdentifier} to Booster Pool (${res.data.cycleCode}) with $${parseFloat(res.data.challenge?.packageAmount || '0').toFixed(2)} cap.`
        );
        await loadAll();
      } else {
        setManualError(res.error?.message || 'Failed to add Booster achiever.');
      }
    } catch (err: any) {
      setManualError(err.message || 'Failed to add Booster achiever.');
    } finally {
      setIsAddingManual(false);
    }
  };

  const openManualPayoutModal = async (prefillChallenge?: any) => {
    setPayoutError(null);
    setDeductFromPool(false);
    setPayoutNote('');
    setCustomBatchPoolAmount('');
    setShowManualPayoutModal(true);

    if (prefillChallenge) {
      setPayoutMode('SINGLE');
      setSelectedPayoutChallengeId(prefillChallenge.id);
      const capNum = parseFloat(prefillChallenge.packageAmount || '0');
      setManualRewardAmount(capNum > 0 ? String(capNum) : '');
    } else {
      setPayoutMode('SINGLE');
      setSelectedPayoutChallengeId('');
      setManualRewardAmount('');
    }

    setEligibleListLoading(true);
    try {
      const res = await api.getAdminBoosterChallenges({ status: 'ELIGIBLE', page: 1, limit: 100 });
      if (res.success && Array.isArray(res.data?.items)) {
        const list = res.data.items;
        setEligibleAchieversList(list);
        if (!prefillChallenge && list.length > 0) {
          setSelectedPayoutChallengeId(list[0].id);
          const capNum = parseFloat(list[0].packageAmount || '0');
          setManualRewardAmount(capNum > 0 ? String(capNum) : '');
        }
      }
    } catch {
      // Fallback gracefully if list fails
    } finally {
      setEligibleListLoading(false);
    }
  };

  const handleSelectPayoutAchiever = (challengeId: string) => {
    setSelectedPayoutChallengeId(challengeId);
    const found = eligibleAchieversList.find((c) => c.id === challengeId);
    if (found) {
      const capNum = parseFloat(found.packageAmount || '0');
      setManualRewardAmount(capNum > 0 ? String(capNum) : '');
    }
    setPayoutError(null);
  };

  const handleSubmitManualPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayoutError(null);

    if (payoutMode === 'SINGLE') {
      if (!selectedPayoutChallengeId) {
        setPayoutError('Please select an Eligible Booster Achiever.');
        return;
      }
      const amt = parseFloat(manualRewardAmount);
      if (isNaN(amt) || amt <= 0) {
        setPayoutError('Please enter a valid positive reward amount in USDT.');
        return;
      }
      setIsPayingManual(true);
      try {
        const res = await api.distributeManualAdminBoosterReward(selectedPayoutChallengeId, {
          rewardAmount: manualRewardAmount.trim(),
          deductFromPool,
          notes: payoutNote.trim() || undefined,
        });
        if (res.success && res.data) {
          setShowManualPayoutModal(false);
          setPreviewData(null);
          showToast(
            `Distributed ${formatUsd(res.data.finalRewardAmount)} Booster reward (${res.data.cycleCode}).`
          );
          await loadAll();
        } else {
          setPayoutError(res.error?.message || 'Failed to distribute manual reward.');
        }
      } catch (err: any) {
        setPayoutError(err.message || 'Error distributing manual reward.');
      } finally {
        setIsPayingManual(false);
      }
      return;
    }

    if (payoutMode === 'BATCH_POOL') {
      const poolAmt = parseFloat(customBatchPoolAmount);
      if (isNaN(poolAmt) || poolAmt <= 0) {
        setPayoutError('Please enter a valid positive custom pool amount in USDT.');
        return;
      }
    }

    setIsPayingManual(true);
    try {
      const res = await api.distributeManualAdminBoosterBatch({
        mode: payoutMode === 'BATCH_POOL' ? 'EQUAL_POOL' : 'PACKAGE_CAP',
        customPoolAmount: payoutMode === 'BATCH_POOL' ? customBatchPoolAmount.trim() : undefined,
        deductFromPool,
        notes: payoutNote.trim() || undefined,
      });
      if (res.success && res.data) {
        setShowManualPayoutModal(false);
        setPreviewData(null);
        showToast(
          `Manually distributed ${formatUsd(res.data.totalDistributedAmount)} across ${res.data.achieversCount} achiever(s).`
        );
        await loadAll();
      } else {
        setPayoutError(res.error?.message || 'Failed to execute batch manual distribution.');
      }
    } catch (err: any) {
      setPayoutError(err.message || 'Error executing batch manual distribution.');
    } finally {
      setIsPayingManual(false);
    }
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
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            onClick={loadAll}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${t.sep} ${t.textSub} hover:text-cyan-500`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            onClick={() => openManualModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add Achiever Manually</span>
          </button>
          <button
            onClick={() => openManualPayoutModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
          >
            <Gift className="w-3.5 h-3.5" />
            <span>Distribute Manual Reward</span>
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
                      ) : ch.status === 'ELIGIBLE' || ch.status === 'REWARD_DISTRIBUTED' ? (
                        <span className="text-emerald-500 font-medium">Admin Verified</span>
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
                      ) : ch.status === 'ELIGIBLE' || ch.status === 'REWARD_DISTRIBUTED' ? (
                        <span className="text-emerald-500 font-medium">Admin Verified</span>
                      ) : (
                        <span className={t.textMuted}>Pending</span>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-semibold">
                      <div className="flex items-center gap-2">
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
                        {(ch.status === 'IN_PROGRESS' || ch.status === 'EXPIRED' || ch.status === 'NOT_ELIGIBLE') && (
                          <button
                            onClick={() => openManualModal(ch)}
                            className="px-2 py-0.5 rounded-md bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-500 border border-emerald-500/25 text-[10px] font-bold cursor-pointer whitespace-nowrap"
                            title="Mark Eligible in Booster Pool"
                          >
                            + Pool
                          </button>
                        )}
                        {ch.status === 'ELIGIBLE' && (
                          <button
                            onClick={() => openManualPayoutModal(ch)}
                            className="px-2 py-0.5 rounded-md bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 border border-amber-500/30 text-[10px] font-bold cursor-pointer whitespace-nowrap"
                            title="Manually distribute Booster reward to this achiever"
                          >
                            Pay Reward
                          </button>
                        )}
                      </div>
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

      {showManualModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div
            className={`w-full max-w-xl rounded-2xl border shadow-2xl overflow-hidden ${
              isDark ? 'bg-[#0d112b] border-white/10 text-white' : 'bg-white border-gray-200 text-gray-900'
            }`}
          >
            <div className={`flex items-center justify-between px-5 py-4 border-b ${t.sep}`}>
              <div>
                <h3 className={`text-base font-display font-bold ${t.text}`}>
                  Add Booster Achiever Manually
                </h3>
                <p className={`text-xs mt-0.5 ${t.textMuted}`}>
                  Enroll a pre-launch or verified achiever directly into {activeCycle?.cycleCode || 'the active Booster Pool'}
                </p>
              </div>
              <button
                onClick={() => setShowManualModal(false)}
                className={`p-1.5 rounded-lg hover:bg-white/10 cursor-pointer ${t.textMuted}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitManualAchiever} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              {/* Step 1: Live User Search */}
              <div className="space-y-2">
                <label className={`block text-xs font-semibold ${t.textSub}`}>
                  Search &amp; Select User (User ID, Email, or Username)
                </label>
                <div className="relative">
                  <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${t.textMuted}`} />
                  <input
                    type="text"
                    value={candidateSearch}
                    onChange={(e) => setCandidateSearch(e.target.value)}
                    placeholder="Type user ID, email, or name..."
                    className={`w-full pl-9 pr-3 py-2 rounded-xl border text-xs focus:outline-none ${
                      isDark
                        ? 'bg-white/5 border-white/10 text-white placeholder-gray-500'
                        : 'bg-gray-50 border-gray-200 text-gray-900 placeholder-gray-400'
                    }`}
                  />
                </div>

                {/* Matching Candidates Picker */}
                <div className={`max-h-40 overflow-y-auto rounded-xl border divide-y ${t.sep}`}>
                  {candidatesLoading ? (
                    <div className={`p-3 text-center text-xs ${t.textMuted}`}>Searching users...</div>
                  ) : candidates.length === 0 ? (
                    <div className={`p-3 text-center text-xs ${t.textMuted}`}>No matching users found</div>
                  ) : (
                    candidates.map((cand) => {
                      const blocked =
                        cand.challengeStatus === 'ELIGIBLE' ||
                        cand.challengeStatus === 'REWARD_DISTRIBUTED';
                      const isSelected = selectedCandidate?.id === cand.id;
                      return (
                        <button
                          type="button"
                          key={cand.id}
                          disabled={blocked}
                          onClick={() => handleSelectCandidate(cand)}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                            blocked
                              ? 'opacity-50 cursor-not-allowed'
                              : isSelected
                                ? isDark
                                  ? 'bg-emerald-500/15'
                                  : 'bg-emerald-50'
                                : 'hover:bg-white/5 cursor-pointer'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className={`font-semibold truncate ${t.text}`}>
                              {cand.name}{' '}
                              <span className={`font-mono text-[11px] ${t.textMuted}`}>({cand.displayId})</span>
                            </div>
                            <div className={`text-[11px] truncate ${t.textMuted}`}>{cand.email}</div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className={`font-mono font-bold ${t.text}`}>
                              {cand.firstRealDepositAmount
                                ? formatUsd(cand.firstRealDepositAmount)
                                : 'No Deposit'}
                            </div>
                            <div
                              className={`text-[10px] font-semibold ${
                                cand.challengeStatus === 'ELIGIBLE' || cand.challengeStatus === 'REWARD_DISTRIBUTED'
                                  ? 'text-emerald-500'
                                  : cand.challengeStatus === 'NONE'
                                    ? t.textMuted
                                    : 'text-amber-500'
                              }`}
                            >
                              {cand.challengeStatus === 'NONE' ? 'Not in Booster' : cand.challengeStatus}
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Selected User ID + Package Amount (Cap) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className={`block text-xs font-semibold ${t.textSub}`}>
                    Target User ID / Email *
                  </label>
                  <input
                    type="text"
                    required
                    value={manualUserIdentifier}
                    onChange={(e) => setManualUserIdentifier(e.target.value)}
                    placeholder="e.g. USR12345 or user@mail.com"
                    className={`w-full px-3 py-2 rounded-xl border text-xs font-mono focus:outline-none ${
                      isDark ? 'bg-white/5 border-white/10 text-white' : 'bg-gray-50 border-gray-200 text-gray-900'
                    }`}
                  />
                </div>
                <div className="space-y-1">
                  <label className={`block text-xs font-semibold ${t.textSub}`}>
                    Package Cap (USDT) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={manualPackageAmount}
                    onChange={(e) => setManualPackageAmount(e.target.value)}
                    placeholder="Auto from 1st deposit or e.g. 100"
                    className={`w-full px-3 py-2 rounded-xl border text-xs font-mono focus:outline-none ${
                      isDark ? 'bg-white/5 border-white/10 text-white' : 'bg-gray-50 border-gray-200 text-gray-900'
                    }`}
                  />
                </div>
              </div>

              {/* Optional Direct Referrals */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className={`block text-xs font-semibold ${t.textSub}`}>
                    Direct Referral 1 (Optional)
                  </label>
                  <input
                    type="text"
                    value={manualDirect1}
                    onChange={(e) => setManualDirect1(e.target.value)}
                    placeholder="User ID or email (optional)"
                    className={`w-full px-3 py-2 rounded-xl border text-xs font-mono focus:outline-none ${
                      isDark ? 'bg-white/5 border-white/10 text-white' : 'bg-gray-50 border-gray-200 text-gray-900'
                    }`}
                  />
                </div>
                <div className="space-y-1">
                  <label className={`block text-xs font-semibold ${t.textSub}`}>
                    Direct Referral 2 (Optional)
                  </label>
                  <input
                    type="text"
                    value={manualDirect2}
                    onChange={(e) => setManualDirect2(e.target.value)}
                    placeholder="User ID or email (optional)"
                    className={`w-full px-3 py-2 rounded-xl border text-xs font-mono focus:outline-none ${
                      isDark ? 'bg-white/5 border-white/10 text-white' : 'bg-gray-50 border-gray-200 text-gray-900'
                    }`}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className={`block text-xs font-semibold ${t.textSub}`}>
                  Verification Note (Audit Log)
                </label>
                <input
                  type="text"
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                  placeholder="Pre-launch Booster achiever verified"
                  className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none ${
                    isDark ? 'bg-white/5 border-white/10 text-white' : 'bg-gray-50 border-gray-200 text-gray-900'
                  }`}
                />
              </div>

              {manualError && (
                <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-400 text-xs font-medium">
                  {manualError}
                </div>
              )}

              <div className={`flex items-center justify-end gap-2 pt-3 border-t ${t.sep}`}>
                <button
                  type="button"
                  onClick={() => setShowManualModal(false)}
                  className={`px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${t.sep} ${t.textSub}`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isAddingManual}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{isAddingManual ? 'Adding...' : 'Add to Booster Pool'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showManualPayoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div
            className={`w-full max-w-xl rounded-2xl border shadow-2xl overflow-hidden ${
              isDark ? 'bg-[#0d112b] border-white/10 text-white' : 'bg-white border-gray-200 text-gray-900'
            }`}
          >
            <div className={`flex items-center justify-between px-5 py-4 border-b ${t.sep}`}>
              <div>
                <h3 className={`text-base font-display font-bold ${t.text}`}>
                  Distribute Manual Booster Reward
                </h3>
                <p className={`text-xs mt-0.5 ${t.textMuted}`}>
                  Credit Booster Pool achiever wallets directly (strictly capped at each user&apos;s package amount)
                </p>
              </div>
              <button
                onClick={() => setShowManualPayoutModal(false)}
                className={`p-1.5 rounded-lg hover:bg-white/10 cursor-pointer ${t.textMuted}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitManualPayout} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              {/* Distribution Mode Selector */}
              <div className={`grid grid-cols-3 gap-1.5 p-1 rounded-xl border ${t.sep} ${isDark ? 'bg-white/5' : 'bg-gray-100'}`}>
                {[
                  { id: 'SINGLE' as const, label: 'Single Achiever' },
                  { id: 'BATCH_CAP' as const, label: 'All (Package Cap)' },
                  { id: 'BATCH_POOL' as const, label: 'All (Custom Pool)' },
                ].map((m) => (
                  <button
                    type="button"
                    key={m.id}
                    onClick={() => {
                      setPayoutMode(m.id);
                      setPayoutError(null);
                    }}
                    className={`px-2.5 py-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      payoutMode === m.id
                        ? isDark
                          ? 'bg-amber-600 text-white'
                          : 'bg-white text-gray-900 shadow-xs'
                        : t.textSub
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {eligibleListLoading ? (
                <div className={`py-6 text-center text-xs ${t.textMuted}`}>
                  Loading Eligible Booster Achievers...
                </div>
              ) : eligibleAchieversList.length === 0 ? (
                <div className="px-4 py-5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-400 text-xs text-center">
                  No ELIGIBLE Booster Pool achievers found right now. First qualify or add an achiever using &quot;Add Achiever Manually&quot;.
                </div>
              ) : payoutMode === 'SINGLE' ? (
                (() => {
                  const selectedAch = eligibleAchieversList.find((c) => c.id === selectedPayoutChallengeId);
                  const maxCap = selectedAch ? parseFloat(selectedAch.packageAmount || '0') : 0;
                  return (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <label className={`block text-xs font-semibold ${t.textSub}`}>
                          Select Eligible Achiever ({eligibleAchieversList.length}) *
                        </label>
                        <select
                          value={selectedPayoutChallengeId}
                          onChange={(e) => handleSelectPayoutAchiever(e.target.value)}
                          className={`w-full px-3 py-2.5 rounded-xl border text-xs font-semibold focus:outline-none ${
                            isDark ? 'bg-[#080b1f] border-white/10 text-white' : 'bg-gray-50 border-gray-200 text-gray-900'
                          }`}
                        >
                          {eligibleAchieversList.map((ach) => (
                            <option key={ach.id} value={ach.id}>
                              {ach.name || ach.username || ach.displayId} ({ach.displayId}) — Max Cap: {formatUsd(ach.packageAmount)}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className={`block text-xs font-semibold ${t.textSub}`}>
                            Reward Amount (USDT) *
                          </label>
                          {selectedAch && (
                            <button
                              type="button"
                              onClick={() => setManualRewardAmount(String(maxCap))}
                              className="text-[11px] font-semibold text-amber-500 hover:text-amber-400 cursor-pointer"
                            >
                              Use Full Cap ({formatUsd(maxCap)})
                            </button>
                          )}
                        </div>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          max={maxCap > 0 ? maxCap : undefined}
                          required
                          value={manualRewardAmount}
                          onChange={(e) => setManualRewardAmount(e.target.value)}
                          placeholder="e.g. 100"
                          className={`w-full px-3 py-2.5 rounded-xl border text-xs font-mono font-bold focus:outline-none ${
                            isDark ? 'bg-white/5 border-white/10 text-white' : 'bg-gray-50 border-gray-200 text-gray-900'
                          }`}
                        />
                        {selectedAch && (
                          <p className={`text-[11px] ${t.textMuted}`}>
                            Package Cap limit: <strong className={t.text}>{formatUsd(selectedAch.packageAmount)}</strong> (reward cannot exceed user&apos;s package).
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })()
              ) : (
                (() => {
                  const count = eligibleAchieversList.length;
                  const customPoolNum = parseFloat(customBatchPoolAmount || '0') || 0;
                  const equalShare = payoutMode === 'BATCH_POOL' && count > 0 ? customPoolNum / count : 0;
                  const previewRows = eligibleAchieversList.map((ach) => {
                    const cap = parseFloat(ach.packageAmount || '0') || 0;
                    const rawShare = payoutMode === 'BATCH_POOL' ? equalShare : cap;
                    const finalPay = Math.min(rawShare, cap);
                    return { ...ach, cap, finalPay };
                  });
                  const totalPay = previewRows.reduce((s, r) => s + r.finalPay, 0);

                  return (
                    <div className="space-y-3">
                      {payoutMode === 'BATCH_POOL' && (
                        <div className="space-y-1.5">
                          <label className={`block text-xs font-semibold ${t.textSub}`}>
                            Custom Pool Amount to Distribute Equally (USDT) *
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            value={customBatchPoolAmount}
                            onChange={(e) => setCustomBatchPoolAmount(e.target.value)}
                            placeholder="e.g. 1000"
                            className={`w-full px-3 py-2 rounded-xl border text-xs font-mono font-bold focus:outline-none ${
                              isDark ? 'bg-white/5 border-white/10 text-white' : 'bg-gray-50 border-gray-200 text-gray-900'
                            }`}
                          />
                        </div>
                      )}

                      <div className={`rounded-xl border divide-y max-h-48 overflow-y-auto ${t.sep}`}>
                        {previewRows.map((row) => (
                          <div key={row.id} className="px-3 py-2 flex items-center justify-between text-xs">
                            <div className="min-w-0">
                              <div className={`font-semibold truncate ${t.text}`}>
                                {row.name || row.username || row.displayId}{' '}
                                <span className={`font-mono text-[11px] ${t.textMuted}`}>({row.displayId})</span>
                              </div>
                              <div className={`text-[11px] ${t.textMuted}`}>Cap: {formatUsd(row.cap)}</div>
                            </div>
                            <span className="font-mono font-bold text-emerald-500 shrink-0 ml-2">
                              +{formatUsd(row.finalPay)}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1">
                        <span className={t.textSub}>
                          Total Payout across <strong>{count}</strong> achiever(s):
                        </span>
                        <span className="font-mono font-bold text-emerald-500 text-sm">
                          {formatUsd(totalPay)}
                        </span>
                      </div>
                    </div>
                  );
                })()
              )}

              {eligibleAchieversList.length > 0 && (
                <>
                  {activeCycle && parseFloat(activeCycle.totalAvailablePool || '0') > 0 && (
                    <label className={`flex items-center gap-2 text-xs cursor-pointer select-none ${t.textSub}`}>
                      <input
                        type="checkbox"
                        checked={deductFromPool}
                        onChange={(e) => setDeductFromPool(e.target.checked)}
                        className="rounded border-gray-400"
                      />
                      <span>
                        Deduct payout from Active Booster Pool ({formatUsd(activeCycle.totalAvailablePool)})
                      </span>
                    </label>
                  )}

                  <div className="space-y-1">
                    <label className={`block text-xs font-semibold ${t.textSub}`}>
                      Payout Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={payoutNote}
                      onChange={(e) => setPayoutNote(e.target.value)}
                      placeholder="Manual Booster Pool reward settlement"
                      className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none ${
                        isDark ? 'bg-white/5 border-white/10 text-white' : 'bg-gray-50 border-gray-200 text-gray-900'
                      }`}
                    />
                  </div>
                </>
              )}

              {payoutError && (
                <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-400 text-xs font-medium">
                  {payoutError}
                </div>
              )}

              <div className={`flex items-center justify-end gap-2 pt-3 border-t ${t.sep}`}>
                <button
                  type="button"
                  onClick={() => setShowManualPayoutModal(false)}
                  className={`px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${t.sep} ${t.textSub}`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPayingManual || eligibleAchieversList.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {isPayingManual
                      ? 'Distributing...'
                      : payoutMode === 'SINGLE'
                        ? 'Confirm & Credit Reward'
                        : 'Confirm & Distribute All'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toastMessage && (
        <Toast message={toastMessage} variant="success" onClose={() => setToastMessage(null)} />
      )}
    </div>
  );
};

export default BoosterView;
