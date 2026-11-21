/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { eq, and, desc, asc, inArray, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  boosterCycles,
  boosterChallenges,
  boosterTurnoverLedger,
  boosterRewards,
  deposits,
  wallets,
  transactions,
  incomeHistory,
  users,
  referralRelationships,
  auditLogs,
  notifications,
} from '../../src/db/schema.ts';
import { boosterRepository } from '../repositories/boosterRepository.ts';
import { settingsRepository } from '../repositories/settingsRepository.ts';
import {
  toMicroUnits,
  fromMicroUnits,
  percentOfMicro,
  minMicro,
} from '../utils/decimalMath.ts';
import { cleanEnv } from '../utils/envUtils.ts';

const TEN_DAYS_MS = 10 * 24 * 60 * 60 * 1000;
const DEFAULT_POOL_PERCENTAGE = '10.0000';

export interface BoosterChallengeDirectSlotDTO {
  slot: 1 | 2;
  userId: string | null;
  displayId: string | null;
  name: string | null;
  packageAmount: string | null;
  qualifiedAt: string | null;
  status: 'QUALIFIED' | 'PENDING';
}

export interface BoosterDashboardDTO {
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
    direct1: BoosterChallengeDirectSlotDTO;
    direct2: BoosterChallengeDirectSlotDTO;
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

export class BoosterService {
  /**
   * Resolve or bootstrap the Booster Challenge Launch Cutoff date.
   * Defaults to start of current UTC day on first activation so historical deposits
   * do not generate retroactively expired challenges.
   */
  async getBoosterLaunchDate(): Promise<Date> {
    const envLaunch = cleanEnv(process.env.BOOSTER_LAUNCH_DATE);
    if (envLaunch) {
      const parsed = new Date(envLaunch);
      if (!isNaN(parsed.getTime())) return parsed;
    }

    const setting = await settingsRepository.findSystemSettingByKey('BOOSTER_LAUNCH_DATE');
    if (setting?.value) {
      const parsed = new Date(setting.value);
      if (!isNaN(parsed.getTime())) return parsed;
    }

    const now = new Date();
    const defaultStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
    );

    try {
      await settingsRepository.upsertSystemSetting({
        key: 'BOOSTER_LAUNCH_DATE',
        value: defaultStart.toISOString(),
        description: 'Timestamp cutoff after which first real completed deposits activate the 10-Day Booster Challenge.',
        updatedBy: 'SYSTEM',
      });
    } catch {
      // Non-fatal if concurrent insert occurred
    }

    return defaultStart;
  }

  /**
   * Resolve configurable Booster Pool percentage (defaults to 10.0000%)
   */
  async getPoolPercentage(): Promise<string> {
    const setting = await settingsRepository.findSystemSettingByKey('BOOSTER_POOL_PERCENTAGE');
    if (setting?.value) {
      const val = setting.value.trim();
      if (/^\d+(\.\d+)?$/.test(val) && parseFloat(val) > 0 && parseFloat(val) <= 100) {
        return parseFloat(val).toFixed(4);
      }
    }
    return DEFAULT_POOL_PERCENTAGE;
  }

  /**
   * Ensure an active OPEN Booster Pool cycle exists in DB.
   */
  async ensureOpenCycle(tx: any = db) {
    await boosterRepository.ensureTables();
    const existing = await boosterRepository.findOpenCycle(tx);
    if (existing) return existing;

    const poolPercentage = await this.getPoolPercentage();
    const now = new Date();
    const dateStamp = now.toISOString().slice(0, 10).replace(/-/g, '');
    const totalCycles = await boosterRepository.countCycles(tx);
    const nextNum = totalCycles + 1;
    const seq = String(nextNum).padStart(3, '0');
    const cycleCode = `BST-${dateStamp}-${seq}`;

    return boosterRepository.createCycle(
      {
        cycleCode,
        title: `Booster Cycle #${nextNum}`,
        startDate: now,
        poolPercentage,
        rolloverInAmount: '0.00000000',
        eligibleTurnover: '0.00000000',
        grossPoolAmount: '0.00000000',
        totalAvailablePool: '0.00000000',
      },
      tx
    );
  }

  /**
   * Lazily expire overdue IN_PROGRESS challenges past expiresAt (server-side authoritative)
   */
  async expireOverdueChallenges(now: Date = new Date()): Promise<number> {
    await boosterRepository.ensureTables();
    const overdue = await boosterRepository.findOverdueInProgressChallenges(now);
    if (overdue.length === 0) return 0;

    let count = 0;
    for (const challenge of overdue) {
      const nextStatus = challenge.qualifiedDirectCount >= 2
        ? 'ELIGIBLE'
        : challenge.qualifiedDirectCount > 0
          ? 'NOT_ELIGIBLE'
          : 'EXPIRED';

      const updated = await db
        .update(boosterChallenges)
        .set({
          status: nextStatus,
          eligibleAt: nextStatus === 'ELIGIBLE' ? now : challenge.eligibleAt,
          updatedAt: now,
        })
        .where(
          and(
            eq(boosterChallenges.id, challenge.id),
            eq(boosterChallenges.status, 'IN_PROGRESS')
          )
        )
        .returning();

      if (updated.length > 0) {
        count++;
        await db.insert(notifications).values({
          userId: challenge.userId,
          message: JSON.stringify({
            title:
              nextStatus === 'ELIGIBLE'
                ? 'Booster Challenge Qualified'
                : '10-Day Booster Challenge Expired',
            description:
              nextStatus === 'ELIGIBLE'
                ? 'Your 10-Day Booster Challenge met all requirements and is eligible for the active Booster Pool distribution.'
                : `Your 10-Day Booster Challenge window ended with ${challenge.qualifiedDirectCount}/2 qualifying direct referrals.`,
            icon: nextStatus === 'ELIGIBLE' ? 'Award' : 'Clock',
            type: 'referral',
          }),
          priority: 'MEDIUM',
        });

        await db.insert(auditLogs).values({
          actorUid: 'SYSTEM',
          userId: challenge.userId,
          action: 'BOOSTER_CHALLENGE_STATUS_UPDATED',
          resource: `booster_challenges/${challenge.id}`,
          oldValue: 'IN_PROGRESS',
          newValue: nextStatus,
        });
      }
    }
    return count;
  }

  /**
   * Hook called immediately after a real deposit transitions to COMPLETED.
   * Atomically handles:
   * 1) Eligible Company Turnover attribution (10% into active Booster Pool, deduplicated by depositId)
   * 2) Activating the depositor's 10-Day Booster Challenge if this is their first completed real deposit
   * 3) Checking & qualifying the depositor's Level-1 upline sponsor's active Booster Challenge
   */
  async handleDepositCompleted(depositId: string, actorUid: string = 'SYSTEM'): Promise<void> {
    try {
      await boosterRepository.ensureTables();
      const depositRows = await db
        .select()
        .from(deposits)
        .where(eq(deposits.id, depositId))
        .limit(1);

      const deposit = depositRows[0];
      if (!deposit) return;

      // Never include non-completed or trial fund entries
      if (deposit.status !== 'COMPLETED' && deposit.status !== 'APPROVED') return;
      if (deposit.adminNotes?.includes('TRIAL_FUND')) return;

      const depositAmountMicro = toMicroUnits(deposit.amount);
      if (depositAmountMicro <= 0n) return;

      const launchDate = await this.getBoosterLaunchDate();
      const depositTime = new Date(deposit.createdAt);
      if (depositTime.getTime() < launchDate.getTime()) {
        return;
      }

      const now = new Date();
      await this.expireOverdueChallenges(now);

      await db.transaction(async (tx) => {
        // Ensure active OPEN cycle exists and lock it for consistent turnover aggregation
        let activeCycle = await boosterRepository.findOpenCycle(tx);
        if (!activeCycle) {
          activeCycle = await this.ensureOpenCycle(tx);
        }

        const lockedCycleRows = await tx
          .select()
          .from(boosterCycles)
          .where(eq(boosterCycles.id, activeCycle.id))
          .for('update');
        const cycle = lockedCycleRows[0] || activeCycle;

        // 1. Idempotent Turnover Attribution (unique on depositId)
        const existingTurnover = await boosterRepository.findTurnoverByDepositId(deposit.id, tx);
        if (!existingTurnover) {
          const poolContribMicro = percentOfMicro(depositAmountMicro, cycle.poolPercentage);
          const insertedTurnover = await tx
            .insert(boosterTurnoverLedger)
            .values({
              cycleId: cycle.id,
              userId: deposit.userId,
              depositId: deposit.id,
              depositAmount: fromMicroUnits(depositAmountMicro),
              poolContributionAmount: fromMicroUnits(poolContribMicro),
              status: 'ELIGIBLE',
            })
            .onConflictDoNothing({ target: boosterTurnoverLedger.depositId })
            .returning();

          if (insertedTurnover.length > 0) {
            const newTurnoverMicro = toMicroUnits(cycle.eligibleTurnover) + depositAmountMicro;
            const newGrossPoolMicro = percentOfMicro(newTurnoverMicro, cycle.poolPercentage);
            const newTotalAvailableMicro = toMicroUnits(cycle.rolloverInAmount) + newGrossPoolMicro;

            await tx
              .update(boosterCycles)
              .set({
                eligibleTurnover: fromMicroUnits(newTurnoverMicro),
                grossPoolAmount: fromMicroUnits(newGrossPoolMicro),
                totalAvailablePool: fromMicroUnits(newTotalAvailableMicro),
                updatedAt: now,
              })
              .where(eq(boosterCycles.id, cycle.id));
          }
        }

        // 2. First Completed Real Deposit -> Activate Depositor's 10-Day Booster Challenge
        const existingUserChallenge = await boosterRepository.findChallengeByUserId(deposit.userId, tx);
        if (!existingUserChallenge) {
          const prevRealCount = await boosterRepository.countPreviousRealDeposits(deposit.userId, deposit.id, tx);
          if (prevRealCount === 0) {
            const activatedAt = now;
            const expiresAt = new Date(activatedAt.getTime() + TEN_DAYS_MS);

            const insertedChallenge = await tx
              .insert(boosterChallenges)
              .values({
                userId: deposit.userId,
                packageDepositId: deposit.id,
                packageAmount: fromMicroUnits(depositAmountMicro),
                activatedAt,
                expiresAt,
                status: 'IN_PROGRESS',
                qualifiedDirectCount: 0,
                assignedCycleId: cycle.id,
              })
              .onConflictDoNothing({ target: boosterChallenges.userId })
              .returning();

            if (insertedChallenge.length > 0) {
              await tx.insert(notifications).values({
                userId: deposit.userId,
                message: JSON.stringify({
                  title: '10-Day Booster Challenge Activated',
                  description: `Your $${fromMicroUnits(depositAmountMicro).replace(/\.0+$/, '')} package activated the 10-Day Booster Challenge. Complete 2 qualifying direct referrals before ${expiresAt.toISOString().slice(0, 10)} UTC to share the Booster Pool.`,
                  icon: 'Rocket',
                  type: 'referral',
                }),
                priority: 'HIGH',
              });

              await tx.insert(auditLogs).values({
                actorUid,
                userId: deposit.userId,
                action: 'BOOSTER_CHALLENGE_ACTIVATED',
                resource: `booster_challenges/${insertedChallenge[0].id}`,
                newValue: JSON.stringify({
                  packageDepositId: deposit.id,
                  packageAmount: fromMicroUnits(depositAmountMicro),
                  activatedAt: activatedAt.toISOString(),
                  expiresAt: expiresAt.toISOString(),
                }),
              });
            }
          }
        }

        // 3. Evaluate Direct Level-1 Upline Sponsor's Active Booster Challenge
        const childUserRows = await tx
          .select()
          .from(users)
          .where(eq(users.id, deposit.userId))
          .limit(1);
        const childUser = childUserRows[0];
        if (!childUser) return;

        let sponsorId: string | null = null;
        const relRows = await tx
          .select()
          .from(referralRelationships)
          .where(
            and(
              eq(referralRelationships.childId, deposit.userId),
              eq(referralRelationships.referralLevel, 1)
            )
          )
          .limit(1);

        if (relRows[0]) {
          sponsorId = relRows[0].parentId;
        } else if (childUser.parentReferralId) {
          sponsorId = childUser.parentReferralId;
        }

        if (!sponsorId || sponsorId === deposit.userId) return;

        const sponsorChallengeRows = await tx
          .select()
          .from(boosterChallenges)
          .where(eq(boosterChallenges.userId, sponsorId))
          .for('update');
        const sponsorChallenge = sponsorChallengeRows[0];
        if (!sponsorChallenge) return;

        // Only active IN_PROGRESS challenges within 10-day window can gain referrals
        if (sponsorChallenge.status !== 'IN_PROGRESS') return;
        const activatedMs = new Date(sponsorChallenge.activatedAt).getTime();
        const expiresMs = new Date(sponsorChallenge.expiresAt).getTime();
        const nowMs = now.getTime();
        if (nowMs < activatedMs || nowMs > expiresMs) return;

        // Confirmed Rule: Referral must be a NEW signup after parent's challenge activation
        const childCreatedMs = new Date(childUser.createdAt).getTime();
        if (childCreatedMs < activatedMs || childCreatedMs > expiresMs) return;

        // Cannot qualify the same direct referral twice
        if (
          sponsorChallenge.direct1UserId === deposit.userId ||
          sponsorChallenge.direct2UserId === deposit.userId
        ) {
          return;
        }

        // Direct referral's package amount must be >= sponsor's package amount
        const sponsorPkgMicro = toMicroUnits(sponsorChallenge.packageAmount);
        if (depositAmountMicro < sponsorPkgMicro) {
          return;
        }

        if (!sponsorChallenge.direct1UserId) {
          await tx
            .update(boosterChallenges)
            .set({
              direct1UserId: deposit.userId,
              direct1DepositId: deposit.id,
              direct1PackageAmount: fromMicroUnits(depositAmountMicro),
              direct1QualifiedAt: now,
              qualifiedDirectCount: 1,
              updatedAt: now,
            })
            .where(eq(boosterChallenges.id, sponsorChallenge.id));

          await tx.insert(notifications).values({
            userId: sponsorId,
            message: JSON.stringify({
              title: 'Booster Referral 1/2 Qualified',
              description: `Direct referral ${childUser.username || childUser.userId} activated a $${fromMicroUnits(depositAmountMicro).replace(/\.0+$/, '')} package. 1 more qualifying direct referral needed within your 10-day window!`,
              icon: 'Users',
              type: 'referral',
            }),
            priority: 'MEDIUM',
          });

          await tx.insert(auditLogs).values({
            actorUid,
            userId: sponsorId,
            action: 'BOOSTER_DIRECT_QUALIFIED',
            resource: `booster_challenges/${sponsorChallenge.id}`,
            newValue: JSON.stringify({
              slot: 1,
              childUserId: deposit.userId,
              depositId: deposit.id,
              packageAmount: fromMicroUnits(depositAmountMicro),
            }),
          });
        } else if (!sponsorChallenge.direct2UserId) {
          await tx
            .update(boosterChallenges)
            .set({
              direct2UserId: deposit.userId,
              direct2DepositId: deposit.id,
              direct2PackageAmount: fromMicroUnits(depositAmountMicro),
              direct2QualifiedAt: now,
              qualifiedDirectCount: 2,
              status: 'ELIGIBLE',
              eligibleAt: now,
              assignedCycleId: sponsorChallenge.assignedCycleId || cycle.id,
              updatedAt: now,
            })
            .where(eq(boosterChallenges.id, sponsorChallenge.id));

          await tx.insert(notifications).values({
            userId: sponsorId,
            message: JSON.stringify({
              title: 'Booster Challenge Eligible!',
              description: `Congratulations! Both direct referrals qualified within 10 days. You are now an Eligible Booster Achiever for ${cycle.title}.`,
              icon: 'Award',
              type: 'referral',
            }),
            priority: 'HIGH',
          });

          await tx.insert(auditLogs).values({
            actorUid,
            userId: sponsorId,
            action: 'BOOSTER_CHALLENGE_ELIGIBLE',
            resource: `booster_challenges/${sponsorChallenge.id}`,
            oldValue: 'IN_PROGRESS',
            newValue: JSON.stringify({
              status: 'ELIGIBLE',
              slot: 2,
              childUserId: deposit.userId,
              depositId: deposit.id,
              packageAmount: fromMicroUnits(depositAmountMicro),
            }),
          });
        }
      });
    } catch (err) {
      console.error(`[BoosterService] Error processing deposit ${depositId}:`, err);
    }
  }

  /**
   * Reverse turnover attribution if an admin/system ever rejects/reverses a deposit that was previously counted.
   */
  async reverseTurnoverForDeposit(depositId: string, actorUid: string = 'SYSTEM'): Promise<void> {
    await db.transaction(async (tx) => {
      const ledger = await boosterRepository.findTurnoverByDepositId(depositId, tx);
      if (!ledger || ledger.status === 'REVERSED') return;

      const cycleRows = await tx
        .select()
        .from(boosterCycles)
        .where(eq(boosterCycles.id, ledger.cycleId))
        .for('update');
      const cycle = cycleRows[0];
      if (!cycle || cycle.status !== 'OPEN') return;

      const depMicro = toMicroUnits(ledger.depositAmount);
      const currTurnoverMicro = toMicroUnits(cycle.eligibleTurnover);
      const newTurnoverMicro = currTurnoverMicro > depMicro ? currTurnoverMicro - depMicro : 0n;
      const newGrossPoolMicro = percentOfMicro(newTurnoverMicro, cycle.poolPercentage);
      const newTotalAvailableMicro = toMicroUnits(cycle.rolloverInAmount) + newGrossPoolMicro;

      await tx
        .update(boosterTurnoverLedger)
        .set({ status: 'REVERSED', updatedAt: new Date() })
        .where(eq(boosterTurnoverLedger.id, ledger.id));

      await tx
        .update(boosterCycles)
        .set({
          eligibleTurnover: fromMicroUnits(newTurnoverMicro),
          grossPoolAmount: fromMicroUnits(newGrossPoolMicro),
          totalAvailablePool: fromMicroUnits(newTotalAvailableMicro),
          updatedAt: new Date(),
        })
        .where(eq(boosterCycles.id, cycle.id));

      await tx.insert(auditLogs).values({
        actorUid,
        userId: ledger.userId,
        action: 'BOOSTER_TURNOVER_REVERSED',
        resource: `booster_turnover_ledger/${ledger.id}`,
        newValue: JSON.stringify({ depositId, depositAmount: ledger.depositAmount }),
      });
    });
  }

  /**
   * Map raw DB challenge status + count into the exact UI display status
   */
  private getDisplayStatus(status: string, qualifiedCount: number): string {
    if (status === 'IN_PROGRESS') {
      return qualifiedCount === 1 ? '1/2 Referrals Completed' : 'In Progress';
    }
    if (status === 'ELIGIBLE') return 'Eligible';
    if (status === 'NOT_ELIGIBLE') return 'Not Eligible';
    if (status === 'EXPIRED') return 'Expired';
    if (status === 'REWARD_DISTRIBUTED') return 'Reward Distributed';
    return status;
  }

  /**
   * User-facing Booster Income dashboard payload (all calculations server-side)
   */
  async getUserBoosterDashboard(userId: string): Promise<BoosterDashboardDTO> {
    const now = new Date();
    await this.expireOverdueChallenges(now);
    const launchDate = await this.getBoosterLaunchDate();

    const activeCycle = await this.ensureOpenCycle();
    const eligibleAchieversCount = await boosterRepository.countEligibleChallenges();

    const totalPoolMicro = toMicroUnits(activeCycle.totalAvailablePool);
    const estimatedShareMicro =
      eligibleAchieversCount > 0 ? totalPoolMicro / BigInt(eligibleAchieversCount) : totalPoolMicro;

    const challenge = await boosterRepository.findChallengeByUserId(userId);
    const rewardHistoryRows = await boosterRepository.findRewardsByUserId(userId, 50);

    let challengeDTO: BoosterDashboardDTO['challenge'] = null;

    if (challenge) {
      const expiresMs = new Date(challenge.expiresAt).getTime();
      const remainingSeconds =
        challenge.status === 'IN_PROGRESS' ? Math.max(0, Math.floor((expiresMs - now.getTime()) / 1000)) : 0;

      // Hydrate Direct 1 & Direct 2 user labels cleanly
      const directUserIds = [challenge.direct1UserId, challenge.direct2UserId].filter(
        Boolean
      ) as string[];
      const directUsersMap = new Map<string, any>();
      if (directUserIds.length > 0) {
        const directUsers = await db
          .select({ id: users.id, userId: users.userId, username: users.username, name: users.name })
          .from(users)
          .where(inArray(users.id, directUserIds));
        for (const u of directUsers) {
          directUsersMap.set(u.id, u);
        }
      }

      const d1User = challenge.direct1UserId ? directUsersMap.get(challenge.direct1UserId) : null;
      const d2User = challenge.direct2UserId ? directUsersMap.get(challenge.direct2UserId) : null;

      // Also collect non-qualifying directs in window (e.g. deposited < User Package) for transparent UI
      const directsWithStats = await boosterRepository.findDirectReferralsWithDepositStats(
        userId,
        new Date(challenge.activatedAt),
        new Date(challenge.expiresAt)
      );
      const pkgMicro = toMicroUnits(challenge.packageAmount);
      const nonQualifyingDirects = directsWithStats
        .filter((d) => d.childId !== challenge.direct1UserId && d.childId !== challenge.direct2UserId)
        .filter((d) => d.regInWindow)
        .map((d) => {
          const depAmt = d.bestDepositInWindow?.amount || d.latestDeposit?.amount || null;
          let reason = 'No qualifying deposit yet';
          if (depAmt) {
            const depMicro = toMicroUnits(depAmt);
            if (depMicro < pkgMicro) {
              reason = `Package $${fromMicroUnits(depMicro).replace(/\.0+$/, '')} is below required $${fromMicroUnits(pkgMicro).replace(/\.0+$/, '')}`;
            } else if (!d.bestDepositInWindow) {
              reason = 'Deposit completed outside 10-day window';
            }
          }
          return {
            userId: d.childId,
            displayId: d.uid,
            name: d.username || d.name || d.uid,
            registeredAt: new Date(d.registeredAt).toISOString(),
            depositAmount: depAmt,
            reason,
          };
        });

      const shareForEstimationMicro =
        challenge.status === 'ELIGIBLE'
          ? estimatedShareMicro
          : totalPoolMicro / BigInt(Math.max(1, eligibleAchieversCount + 1));

      const estimatedRewardMicro = minMicro(shareForEstimationMicro, pkgMicro);

      challengeDTO = {
        id: challenge.id,
        status: challenge.status,
        displayStatus: this.getDisplayStatus(challenge.status, challenge.qualifiedDirectCount),
        packageAmount: challenge.packageAmount,
        activatedAt: new Date(challenge.activatedAt).toISOString(),
        expiresAt: new Date(challenge.expiresAt).toISOString(),
        remainingSeconds,
        requiredReferrals: 2,
        qualifiedDirectCount: challenge.qualifiedDirectCount,
        direct1: {
          slot: 1,
          userId: challenge.direct1UserId || null,
          displayId: d1User?.userId || null,
          name: d1User?.username || d1User?.name || null,
          packageAmount: challenge.direct1PackageAmount || null,
          qualifiedAt: challenge.direct1QualifiedAt
            ? new Date(challenge.direct1QualifiedAt).toISOString()
            : null,
          status: challenge.direct1UserId ? 'QUALIFIED' : 'PENDING',
        },
        direct2: {
          slot: 2,
          userId: challenge.direct2UserId || null,
          displayId: d2User?.userId || null,
          name: d2User?.username || d2User?.name || null,
          packageAmount: challenge.direct2PackageAmount || null,
          qualifiedAt: challenge.direct2QualifiedAt
            ? new Date(challenge.direct2QualifiedAt).toISOString()
            : null,
          status: challenge.direct2UserId ? 'QUALIFIED' : 'PENDING',
        },
        nonQualifyingDirects,
        estimatedRewardAmount:
          challenge.status === 'REWARD_DISTRIBUTED'
            ? challenge.finalRewardAmount
            : challenge.status === 'EXPIRED' || challenge.status === 'NOT_ELIGIBLE'
              ? '0.00000000'
              : fromMicroUnits(estimatedRewardMicro),
        finalRewardAmount: challenge.finalRewardAmount,
        maxRewardCapAmount: challenge.packageAmount,
        rewardedAt: challenge.rewardedAt ? new Date(challenge.rewardedAt).toISOString() : null,
        rewardTransactionId: challenge.rewardTransactionId || null,
      };
    }

    return {
      serverTime: now.toISOString(),
      launchDate: launchDate.toISOString(),
      challenge: challengeDTO,
      pool: {
        cycleId: activeCycle.id,
        cycleCode: activeCycle.cycleCode,
        title: activeCycle.title,
        status: activeCycle.status,
        startDate: new Date(activeCycle.startDate).toISOString(),
        poolPercentage: activeCycle.poolPercentage,
        eligibleTurnover: activeCycle.eligibleTurnover,
        grossPoolAmount: activeCycle.grossPoolAmount,
        rolloverInAmount: activeCycle.rolloverInAmount,
        totalAvailablePool: activeCycle.totalAvailablePool,
        eligibleAchieversCount,
        estimatedIndividualShare: fromMicroUnits(estimatedShareMicro),
      },
      rewardHistory: rewardHistoryRows.map((r: any) => ({
        id: r.id,
        cycleId: r.cycleId,
        cycleCode: r.cycleCode || null,
        cycleTitle: r.cycleTitle || null,
        packageCapAmount: r.packageCapAmount,
        uncappedShareAmount: r.uncappedShareAmount,
        finalRewardAmount: r.finalRewardAmount,
        cappedExcessAmount: r.cappedExcessAmount,
        transactionId: r.transactionId,
        distributedAt: new Date(r.distributedAt).toISOString(),
      })),
    };
  }

  /**
   * Admin Overview KPIs + Cycles list
   */
  async getAdminOverview() {
    await boosterRepository.ensureTables();
    const now = new Date();
    await this.expireOverdueChallenges(now);
    const activeCycle = await this.ensureOpenCycle();

    const [challengeStats, turnoverStats, rewardStats, cycles] = await Promise.all([
      db
        .select({
          status: boosterChallenges.status,
          count: sql<number>`count(*)::int`,
        })
        .from(boosterChallenges)
        .groupBy(boosterChallenges.status),
      db
        .select({
          totalTurnover: sql<string>`COALESCE(SUM(${boosterTurnoverLedger.depositAmount}), '0')`,
          totalPoolContrib: sql<string>`COALESCE(SUM(${boosterTurnoverLedger.poolContributionAmount}), '0')`,
        })
        .from(boosterTurnoverLedger)
        .where(eq(boosterTurnoverLedger.status, 'ELIGIBLE')),
      db
        .select({
          totalDistributed: sql<string>`COALESCE(SUM(${boosterRewards.finalRewardAmount}), '0')`,
          rewardCount: sql<number>`count(*)::int`,
        })
        .from(boosterRewards),
      boosterRepository.findAllCycles(30),
    ]);

    const counts: Record<string, number> = {
      IN_PROGRESS: 0,
      ELIGIBLE: 0,
      NOT_ELIGIBLE: 0,
      EXPIRED: 0,
      REWARD_DISTRIBUTED: 0,
    };
    let totalChallenges = 0;
    for (const row of challengeStats) {
      counts[row.status] = row.count;
      totalChallenges += row.count;
    }

    const activePoolMicro = toMicroUnits(activeCycle.totalAvailablePool);
    const eligibleCount = counts.ELIGIBLE || 0;
    const preview = await this.previewCycleDistribution(activeCycle.id);

    return {
      metrics: {
        totalChallenges,
        activeChallenges: counts.IN_PROGRESS,
        eligibleAchievers: eligibleCount,
        expiredChallenges: counts.EXPIRED + counts.NOT_ELIGIBLE,
        notEligibleChallenges: counts.NOT_ELIGIBLE,
        rewardDistributedChallenges: counts.REWARD_DISTRIBUTED,
        totalEligibleCompanyTurnover: fromMicroUnits(toMicroUnits(turnoverStats[0]?.totalTurnover || '0')),
        totalBoosterPoolHistorical: fromMicroUnits(toMicroUnits(turnoverStats[0]?.totalPoolContrib || '0')),
        activeCyclePoolBalance: fromMicroUnits(activePoolMicro),
        totalDistributedRewards: fromMicroUnits(toMicroUnits(rewardStats[0]?.totalDistributed || '0')),
        pendingBoosterRewards: preview.totalDistributedAmount,
        projectedRolloverOut: preview.rolloverOutAmount,
      },
      activeCycle,
      cycles,
    };
  }

  /**
   * Admin paginated & filterable challenges list with referral qualification details
   */
  async getAdminChallenges(params: {
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    await boosterRepository.ensureTables();
    const now = new Date();
    await this.expireOverdueChallenges(now);

    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));
    const offset = (page - 1) * limit;

    const conditions: any[] = [];
    if (params.status && params.status !== 'ALL') {
      conditions.push(eq(boosterChallenges.status, params.status));
    }
    if (params.search && params.search.trim()) {
      const q = `%${params.search.trim()}%`;
      conditions.push(
        sql`(${users.email} ILIKE ${q} OR ${users.username} ILIKE ${q} OR ${users.userId} ILIKE ${q} OR ${users.name} ILIKE ${q})`
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, countRows] = await Promise.all([
      db
        .select({
          id: boosterChallenges.id,
          userId: boosterChallenges.userId,
          displayId: users.userId,
          username: users.username,
          name: users.name,
          email: users.email,
          packageDepositId: boosterChallenges.packageDepositId,
          packageAmount: boosterChallenges.packageAmount,
          activatedAt: boosterChallenges.activatedAt,
          expiresAt: boosterChallenges.expiresAt,
          status: boosterChallenges.status,
          qualifiedDirectCount: boosterChallenges.qualifiedDirectCount,
          direct1UserId: boosterChallenges.direct1UserId,
          direct1PackageAmount: boosterChallenges.direct1PackageAmount,
          direct1QualifiedAt: boosterChallenges.direct1QualifiedAt,
          direct2UserId: boosterChallenges.direct2UserId,
          direct2PackageAmount: boosterChallenges.direct2PackageAmount,
          direct2QualifiedAt: boosterChallenges.direct2QualifiedAt,
          eligibleAt: boosterChallenges.eligibleAt,
          assignedCycleId: boosterChallenges.assignedCycleId,
          finalRewardAmount: boosterChallenges.finalRewardAmount,
          rewardedAt: boosterChallenges.rewardedAt,
        })
        .from(boosterChallenges)
        .innerJoin(users, eq(boosterChallenges.userId, users.id))
        .where(whereClause)
        .orderBy(desc(boosterChallenges.createdAt))
        .limit(limit)
        .offset(offset),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(boosterChallenges)
        .innerJoin(users, eq(boosterChallenges.userId, users.id))
        .where(whereClause),
    ]);

    // Batch-resolve direct1 and direct2 display names
    const directIds = Array.from(
      new Set(
        rows.flatMap((r) => [r.direct1UserId, r.direct2UserId]).filter(Boolean) as string[]
      )
    );
    const directMap = new Map<string, any>();
    if (directIds.length > 0) {
      const directUsers = await db
        .select({ id: users.id, userId: users.userId, username: users.username, email: users.email })
        .from(users)
        .where(inArray(users.id, directIds));
      for (const du of directUsers) {
        directMap.set(du.id, du);
      }
    }

    const items = rows.map((r) => ({
      ...r,
      displayStatus: this.getDisplayStatus(r.status, r.qualifiedDirectCount),
      direct1User: r.direct1UserId ? directMap.get(r.direct1UserId) || null : null,
      direct2User: r.direct2UserId ? directMap.get(r.direct2UserId) || null : null,
    }));

    return {
      items,
      total: countRows[0]?.total ?? 0,
      page,
      limit,
    };
  }

  /**
   * Admin paginated Reward Distribution History
   */
  async getAdminRewardsHistory(params: { page?: number; limit?: number; cycleId?: string }) {
    await boosterRepository.ensureTables();
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 25));
    const offset = (page - 1) * limit;

    const whereClause = params.cycleId ? eq(boosterRewards.cycleId, params.cycleId) : undefined;

    const [items, countRows] = await Promise.all([
      db
        .select({
          id: boosterRewards.id,
          cycleId: boosterRewards.cycleId,
          cycleCode: boosterCycles.cycleCode,
          cycleTitle: boosterCycles.title,
          userId: boosterRewards.userId,
          displayId: users.userId,
          username: users.username,
          email: users.email,
          packageCapAmount: boosterRewards.packageCapAmount,
          uncappedShareAmount: boosterRewards.uncappedShareAmount,
          finalRewardAmount: boosterRewards.finalRewardAmount,
          cappedExcessAmount: boosterRewards.cappedExcessAmount,
          transactionId: boosterRewards.transactionId,
          distributedBy: boosterRewards.distributedBy,
          distributedAt: boosterRewards.distributedAt,
        })
        .from(boosterRewards)
        .innerJoin(users, eq(boosterRewards.userId, users.id))
        .leftJoin(boosterCycles, eq(boosterRewards.cycleId, boosterCycles.id))
        .where(whereClause)
        .orderBy(desc(boosterRewards.distributedAt))
        .limit(limit)
        .offset(offset),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(boosterRewards)
        .where(whereClause),
    ]);

    return {
      items,
      total: countRows[0]?.total ?? 0,
      page,
      limit,
    };
  }

  /**
   * Dry-Run Preview of Booster Pool Equal + Capped Distribution (zero DB writes)
   */
  async previewCycleDistribution(cycleId: string) {
    const now = new Date();
    await this.expireOverdueChallenges(now);

    const cycle = await boosterRepository.findCycleById(cycleId);
    if (!cycle) {
      throw new Error('Booster Pool cycle not found.');
    }

    const totalPoolMicro = toMicroUnits(cycle.totalAvailablePool);
    const eligibleChallenges = await boosterRepository.findEligibleChallenges();
    const achieversCount = eligibleChallenges.length;

    const individualShareMicro =
      achieversCount > 0 ? totalPoolMicro / BigInt(achieversCount) : 0n;

    // Fetch user identities for preview breakdown
    const achieverUserIds = eligibleChallenges.map((c) => c.userId);
    const userMap = new Map<string, any>();
    if (achieverUserIds.length > 0) {
      const userRows = await db
        .select({ id: users.id, userId: users.userId, username: users.username, email: users.email })
        .from(users)
        .where(inArray(users.id, achieverUserIds));
      for (const u of userRows) userMap.set(u.id, u);
    }

    let totalDistributedMicro = 0n;
    const allocations = eligibleChallenges.map((ch) => {
      const pkgCapMicro = toMicroUnits(ch.packageAmount);
      const finalMicro = minMicro(individualShareMicro, pkgCapMicro);
      const excessMicro = individualShareMicro - finalMicro;
      totalDistributedMicro += finalMicro;
      const u = userMap.get(ch.userId);
      return {
        challengeId: ch.id,
        userId: ch.userId,
        displayId: u?.userId || ch.userId,
        username: u?.username || u?.email || 'User',
        email: u?.email || '',
        packageCapAmount: fromMicroUnits(pkgCapMicro),
        uncappedShareAmount: fromMicroUnits(individualShareMicro),
        finalRewardAmount: fromMicroUnits(finalMicro),
        cappedExcessAmount: fromMicroUnits(excessMicro),
        isCapped: individualShareMicro > pkgCapMicro,
      };
    });

    const rolloverOutMicro = totalPoolMicro - totalDistributedMicro;

    return {
      cycleId: cycle.id,
      cycleCode: cycle.cycleCode,
      title: cycle.title,
      status: cycle.status,
      eligibleTurnover: cycle.eligibleTurnover,
      poolPercentage: cycle.poolPercentage,
      grossPoolAmount: cycle.grossPoolAmount,
      rolloverInAmount: cycle.rolloverInAmount,
      totalAvailablePool: fromMicroUnits(totalPoolMicro),
      eligibleAchieversCount: achieversCount,
      individualShareAmount: fromMicroUnits(individualShareMicro),
      totalDistributedAmount: fromMicroUnits(totalDistributedMicro),
      rolloverOutAmount: fromMicroUnits(rolloverOutMicro),
      allocations,
    };
  }

  /**
   * Atomic, Idempotent Admin Settlement & Distribution Execution
   */
  async distributeCycleRewards(cycleId: string, adminUid: string) {
    const now = new Date();
    await this.expireOverdueChallenges(now);

    return db.transaction(async (tx) => {
      // 1. Lock target cycle row exclusively
      const cycleRows = await tx
        .select()
        .from(boosterCycles)
        .where(eq(boosterCycles.id, cycleId))
        .for('update');
      const cycle = cycleRows[0];

      if (!cycle) {
        throw new Error('Booster Pool cycle not found.');
      }
      if (cycle.status !== 'OPEN') {
        throw new Error(`Cycle ${cycle.cycleCode} has already been finalized (${cycle.status}).`);
      }

      const totalPoolMicro = toMicroUnits(cycle.totalAvailablePool);

      // 2. Lock all currently ELIGIBLE challenges exclusively
      const eligibleChallenges = await tx
        .select()
        .from(boosterChallenges)
        .where(eq(boosterChallenges.status, 'ELIGIBLE'))
        .orderBy(asc(boosterChallenges.eligibleAt), asc(boosterChallenges.createdAt))
        .for('update');

      const achieversCount = eligibleChallenges.length;
      if (achieversCount === 0) {
        throw new Error('No eligible Booster Achievers ready for distribution in this cycle.');
      }
      if (totalPoolMicro <= 0n) {
        throw new Error('Active Booster Pool balance is 0.00 USDT. Wait for eligible company turnover before distributing.');
      }

      const individualShareMicro = totalPoolMicro / BigInt(achieversCount);
      if (individualShareMicro <= 0n) {
        throw new Error('Booster Pool share per achiever is less than 0.00000001 USDT.');
      }

      let totalDistributedMicro = 0n;
      const payoutSummary: Array<{ userId: string; finalRewardAmount: string; transactionId: string }> = [];

      // 3. Distribute atomically per eligible achiever
      for (const ch of eligibleChallenges) {
        const pkgCapMicro = toMicroUnits(ch.packageAmount);
        const finalRewardMicro = minMicro(individualShareMicro, pkgCapMicro);
        const cappedExcessMicro = individualShareMicro - finalRewardMicro;

        if (finalRewardMicro <= 0n) continue;

        const walletRows = await tx
          .select()
          .from(wallets)
          .where(eq(wallets.userId, ch.userId))
          .for('update');
        const wallet = walletRows[0];
        if (!wallet) {
          throw new Error(`Wallet missing for eligible user ${ch.userId}`);
        }

        const balBeforeMicro = toMicroUnits(wallet.availableBalance);
        const balAfterMicro = balBeforeMicro + finalRewardMicro;
        const finalRewardStr = fromMicroUnits(finalRewardMicro);

        // Credit wallet atomically
        await tx
          .update(wallets)
          .set({
            availableBalance: sql`${wallets.availableBalance} + ${finalRewardStr}`,
            incentiveIncome: sql`${wallets.incentiveIncome} + ${finalRewardStr}`,
            totalEarned: sql`${wallets.totalEarned} + ${finalRewardStr}`,
            updatedAt: now,
          })
          .where(eq(wallets.id, wallet.id));

        // Append-only ledger transaction
        const txnRows = await tx
          .insert(transactions)
          .values({
            userId: ch.userId,
            walletId: wallet.id,
            type: 'BOOSTER_INCOME',
            referenceId: cycle.cycleCode,
            status: 'COMPLETED',
            description: `10-Day Booster Challenge Reward (${cycle.cycleCode}): ${finalRewardStr} USDT (Package Cap: $${ch.packageAmount}).`,
            amount: finalRewardStr,
            balanceBefore: fromMicroUnits(balBeforeMicro),
            balanceAfter: fromMicroUnits(balAfterMicro),
            createdBy: adminUid,
          })
          .returning();
        const txn = txnRows[0];

        // Income history record (grouped under INCENTIVE income category)
        await tx.insert(incomeHistory).values({
          userId: ch.userId,
          walletId: wallet.id,
          type: 'INCENTIVE',
          amount: finalRewardStr,
          description: `Booster Income Reward (${cycle.cycleCode})`,
          transactionId: txn.id,
        });

        // Immutable booster_rewards ledger record (unique constraint on challengeId)
        await tx.insert(boosterRewards).values({
          cycleId: cycle.id,
          userId: ch.userId,
          challengeId: ch.id,
          walletId: wallet.id,
          packageCapAmount: fromMicroUnits(pkgCapMicro),
          uncappedShareAmount: fromMicroUnits(individualShareMicro),
          finalRewardAmount: finalRewardStr,
          cappedExcessAmount: fromMicroUnits(cappedExcessMicro),
          transactionId: txn.id,
          distributedBy: adminUid,
          distributedAt: now,
        });

        // Update challenge status to REWARD_DISTRIBUTED
        await tx
          .update(boosterChallenges)
          .set({
            status: 'REWARD_DISTRIBUTED',
            assignedCycleId: cycle.id,
            finalRewardAmount: finalRewardStr,
            rewardTransactionId: txn.id,
            rewardedAt: now,
            updatedAt: now,
          })
          .where(eq(boosterChallenges.id, ch.id));

        // Notify achiever
        await tx.insert(notifications).values({
          userId: ch.userId,
          message: JSON.stringify({
            title: 'Booster Reward Distributed!',
            description: `Congratulations! You received ${finalRewardStr} USDT from ${cycle.title} for completing your 10-Day Booster Challenge.`,
            icon: 'Award',
            type: 'referral',
          }),
          priority: 'HIGH',
        });

        totalDistributedMicro += finalRewardMicro;
        payoutSummary.push({
          userId: ch.userId,
          finalRewardAmount: finalRewardStr,
          transactionId: txn.id,
        });
      }

      const rolloverOutMicro = totalPoolMicro - totalDistributedMicro;
      const rolloverOutStr = fromMicroUnits(rolloverOutMicro);

      // 4. Finalize current Booster Pool cycle
      const finalizedCycleRows = await tx
        .update(boosterCycles)
        .set({
          status: 'DISTRIBUTED',
          endDate: now,
          eligibleAchieversCount: achieversCount,
          individualShareAmount: fromMicroUnits(individualShareMicro),
          totalDistributedAmount: fromMicroUnits(totalDistributedMicro),
          rolloverOutAmount: rolloverOutStr,
          distributedByAdminId: adminUid,
          distributedAt: now,
          updatedAt: now,
        })
        .where(eq(boosterCycles.id, cycle.id))
        .returning();

      // 5. Open next Booster Pool cycle carrying forward any capped surplus rollover
      const totalCycles = await boosterRepository.countCycles(tx);
      const nextNum = totalCycles + 1;
      const dateStamp = now.toISOString().slice(0, 10).replace(/-/g, '');
      const nextCycleCode = `BST-${dateStamp}-${String(nextNum).padStart(3, '0')}`;

      const nextCycle = await boosterRepository.createCycle(
        {
          cycleCode: nextCycleCode,
          title: `Booster Cycle #${nextNum}`,
          startDate: now,
          poolPercentage: cycle.poolPercentage,
          rolloverInAmount: rolloverOutStr,
          eligibleTurnover: '0.00000000',
          grossPoolAmount: '0.00000000',
          totalAvailablePool: rolloverOutStr,
        },
        tx
      );

      // 6. Comprehensive Admin Audit Log
      await tx.insert(auditLogs).values({
        actorUid: adminUid,
        action: 'BOOSTER_CYCLE_DISTRIBUTED',
        resource: `booster_cycles/${cycle.id}`,
        oldValue: JSON.stringify({ status: 'OPEN', totalAvailablePool: cycle.totalAvailablePool }),
        newValue: JSON.stringify({
          status: 'DISTRIBUTED',
          achieversCount,
          individualShareAmount: fromMicroUnits(individualShareMicro),
          totalDistributedAmount: fromMicroUnits(totalDistributedMicro),
          rolloverOutAmount: rolloverOutStr,
          nextCycleCode: nextCycle.cycleCode,
        }),
      });

      return {
        distributedCycle: finalizedCycleRows[0],
        nextCycle,
        achieversCount,
        individualShareAmount: fromMicroUnits(individualShareMicro),
        totalDistributedAmount: fromMicroUnits(totalDistributedMicro),
        rolloverOutAmount: rolloverOutStr,
        payouts: payoutSummary,
      };
    });
  }

  /**
   * Resolve a user by UUID, display userId (USR.../MF...), email, or username
   */
  private async resolveUserByIdentifier(identifier: string, executor: any = db) {
    const clean = identifier.trim();
    if (!clean) return null;

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean);
    const rows = await executor
      .select()
      .from(users)
      .where(
        isUuid
          ? eq(users.id, clean)
          : sql`(LOWER(${users.userId}) = LOWER(${clean}) OR LOWER(${users.email}) = LOWER(${clean}) OR LOWER(${users.username}) = LOWER(${clean}))`
      )
      .limit(1);

    return rows[0] || null;
  }

  /**
   * Search users for Admin manual Booster Pool addition (returns deposit + challenge status)
   */
  async searchManualAchieverCandidates(search: string) {
    await boosterRepository.ensureTables();
    const trimmed = (search || '').trim();

    const matchedUsers = await db
      .select({
        id: users.id,
        userId: users.userId,
        username: users.username,
        name: users.name,
        email: users.email,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(
        trimmed
          ? sql`(${users.email} ILIKE ${'%' + trimmed + '%'} OR ${users.username} ILIKE ${'%' + trimmed + '%'} OR ${users.userId} ILIKE ${'%' + trimmed + '%'} OR ${users.name} ILIKE ${'%' + trimmed + '%'})`
          : undefined
      )
      .orderBy(desc(users.createdAt))
      .limit(12);

    if (matchedUsers.length === 0) return [];

    const userIds = matchedUsers.map((u) => u.id);

    const [challengeRows, realDepositRows] = await Promise.all([
      db
        .select({
          userId: boosterChallenges.userId,
          status: boosterChallenges.status,
          packageAmount: boosterChallenges.packageAmount,
          qualifiedDirectCount: boosterChallenges.qualifiedDirectCount,
        })
        .from(boosterChallenges)
        .where(inArray(boosterChallenges.userId, userIds)),
      db
        .select({
          id: deposits.id,
          userId: deposits.userId,
          amount: deposits.amount,
          status: deposits.status,
          adminNotes: deposits.adminNotes,
          createdAt: deposits.createdAt,
        })
        .from(deposits)
        .where(
          and(
            inArray(deposits.userId, userIds),
            inArray(deposits.status, ['COMPLETED', 'APPROVED'])
          )
        )
        .orderBy(asc(deposits.createdAt)),
    ]);

    const challengeMap = new Map<string, any>();
    for (const c of challengeRows) challengeMap.set(c.userId, c);

    const depositMap = new Map<string, { firstAmount: string | null; totalMicro: bigint }>();
    for (const d of realDepositRows) {
      if (d.adminNotes?.includes('TRIAL_FUND')) continue;
      const amtMicro = toMicroUnits(d.amount);
      if (amtMicro <= 0n) continue;
      const cur = depositMap.get(d.userId) || { firstAmount: null, totalMicro: 0n };
      if (!cur.firstAmount) cur.firstAmount = fromMicroUnits(amtMicro);
      cur.totalMicro += amtMicro;
      depositMap.set(d.userId, cur);
    }

    return matchedUsers.map((u) => {
      const ch = challengeMap.get(u.id);
      const dep = depositMap.get(u.id);
      return {
        id: u.id,
        displayId: u.userId,
        username: u.username,
        name: u.name || u.username || u.userId,
        email: u.email,
        firstRealDepositAmount: dep?.firstAmount || null,
        totalRealDeposited: dep ? fromMicroUnits(dep.totalMicro) : '0.00000000',
        challengeStatus: ch?.status || 'NONE',
        challengePackageAmount: ch?.packageAmount || null,
        qualifiedDirectCount: ch?.qualifiedDirectCount ?? 0,
      };
    });
  }

  /**
   * Admin Manual Override: Add a pre-launch or verified Booster Achiever directly to the active Booster Pool
   */
  async addManualAchiever(input: {
    userIdentifier: string;
    packageAmount?: string;
    direct1Identifier?: string;
    direct2Identifier?: string;
    notes?: string;
    adminUid: string;
  }) {
    await boosterRepository.ensureTables();

    const targetUser = await this.resolveUserByIdentifier(input.userIdentifier);
    if (!targetUser) {
      throw new Error('Target user not found. Please check the User ID, email, or username.');
    }

    let direct1User: any = null;
    let direct2User: any = null;

    if (input.direct1Identifier?.trim()) {
      direct1User = await this.resolveUserByIdentifier(input.direct1Identifier);
      if (!direct1User) {
        throw new Error(`Direct Referral 1 user "${input.direct1Identifier}" was not found.`);
      }
      if (direct1User.id === targetUser.id) {
        throw new Error('Direct Referral 1 cannot be the same as the achiever.');
      }
    }

    if (input.direct2Identifier?.trim()) {
      direct2User = await this.resolveUserByIdentifier(input.direct2Identifier);
      if (!direct2User) {
        throw new Error(`Direct Referral 2 user "${input.direct2Identifier}" was not found.`);
      }
      if (direct2User.id === targetUser.id) {
        throw new Error('Direct Referral 2 cannot be the same as the achiever.');
      }
      if (direct1User && direct2User.id === direct1User.id) {
        throw new Error('Direct Referral 1 and Direct Referral 2 must be two distinct users.');
      }
    }

    const requestedPkgMicro = input.packageAmount?.trim()
      ? toMicroUnits(input.packageAmount.trim())
      : 0n;
    if (input.packageAmount?.trim() && requestedPkgMicro <= 0n) {
      throw new Error('Package Amount (Reward Cap) must be greater than 0 USDT.');
    }

    const now = new Date();

    return db.transaction(async (tx) => {
      // 1. Ensure and lock OPEN Booster Pool cycle
      let activeCycle = await boosterRepository.findOpenCycle(tx);
      if (!activeCycle) {
        activeCycle = await this.ensureOpenCycle(tx);
      }
      const lockedCycleRows = await tx
        .select()
        .from(boosterCycles)
        .where(eq(boosterCycles.id, activeCycle.id))
        .for('update');
      const cycle = lockedCycleRows[0] || activeCycle;

      // 2. Prevent duplicate rewards or re-adding an already eligible achiever
      const existingReward = await tx
        .select()
        .from(boosterRewards)
        .where(eq(boosterRewards.userId, targetUser.id))
        .limit(1);
      if (existingReward.length > 0) {
        throw new Error('This user has already received a Booster Pool reward and cannot be added again.');
      }

      const existingChallengeRows = await tx
        .select()
        .from(boosterChallenges)
        .where(eq(boosterChallenges.userId, targetUser.id))
        .for('update');
      const existingChallenge = existingChallengeRows[0];

      if (existingChallenge?.status === 'REWARD_DISTRIBUTED') {
        throw new Error('This user already received their Booster Pool reward.');
      }
      if (existingChallenge?.status === 'ELIGIBLE') {
        throw new Error('This user is already marked Eligible in the active Booster Pool.');
      }

      // 3. Find user's first completed real deposit (for linkage + default package cap)
      const userDeposits = await tx
        .select()
        .from(deposits)
        .where(
          and(
            eq(deposits.userId, targetUser.id),
            inArray(deposits.status, ['COMPLETED', 'APPROVED'])
          )
        )
        .orderBy(asc(deposits.createdAt));

      const firstRealDeposit = userDeposits.find(
        (d) => !d.adminNotes?.includes('TRIAL_FUND') && toMicroUnits(d.amount) > 0n
      );

      let finalPkgMicro = requestedPkgMicro;
      if (finalPkgMicro <= 0n && existingChallenge) {
        finalPkgMicro = toMicroUnits(existingChallenge.packageAmount);
      }
      if (finalPkgMicro <= 0n && firstRealDeposit) {
        finalPkgMicro = toMicroUnits(firstRealDeposit.amount);
      }
      if (finalPkgMicro <= 0n) {
        throw new Error(
          'User has no completed real deposit on record. Please enter their Package Amount (Reward Cap in USDT).'
        );
      }

      const finalPkgStr = fromMicroUnits(finalPkgMicro);
      const cleanPkgLabel = finalPkgStr.replace(/\.0+$/, '');

      // Check if firstRealDeposit is already claimed by another challenge (safety check)
      let linkDepositId: string | null = null;
      if (!existingChallenge && firstRealDeposit) {
        const depUsed = await tx
          .select({ id: boosterChallenges.id })
          .from(boosterChallenges)
          .where(eq(boosterChallenges.packageDepositId, firstRealDeposit.id))
          .limit(1);
        if (depUsed.length === 0) {
          linkDepositId = firstRealDeposit.id;
        }
      }

      let savedChallenge: any;
      if (existingChallenge) {
        const updated = await tx
          .update(boosterChallenges)
          .set({
            packageAmount: finalPkgStr,
            status: 'ELIGIBLE',
            qualifiedDirectCount: 2,
            direct1UserId: direct1User ? direct1User.id : existingChallenge.direct1UserId,
            direct1PackageAmount: direct1User
              ? finalPkgStr
              : existingChallenge.direct1PackageAmount,
            direct1QualifiedAt: direct1User
              ? existingChallenge.direct1QualifiedAt || now
              : existingChallenge.direct1QualifiedAt,
            direct2UserId: direct2User ? direct2User.id : existingChallenge.direct2UserId,
            direct2PackageAmount: direct2User
              ? finalPkgStr
              : existingChallenge.direct2PackageAmount,
            direct2QualifiedAt: direct2User
              ? existingChallenge.direct2QualifiedAt || now
              : existingChallenge.direct2QualifiedAt,
            eligibleAt: now,
            assignedCycleId: cycle.id,
            updatedAt: now,
          })
          .where(eq(boosterChallenges.id, existingChallenge.id))
          .returning();
        savedChallenge = updated[0];
      } else {
        const activatedAt = firstRealDeposit ? new Date(firstRealDeposit.createdAt) : now;
        const expiresAt = new Date(activatedAt.getTime() + TEN_DAYS_MS);
        const inserted = await tx
          .insert(boosterChallenges)
          .values({
            userId: targetUser.id,
            packageDepositId: linkDepositId,
            packageAmount: finalPkgStr,
            activatedAt,
            expiresAt,
            status: 'ELIGIBLE',
            qualifiedDirectCount: 2,
            direct1UserId: direct1User?.id || null,
            direct1PackageAmount: direct1User ? finalPkgStr : null,
            direct1QualifiedAt: direct1User ? now : null,
            direct2UserId: direct2User?.id || null,
            direct2PackageAmount: direct2User ? finalPkgStr : null,
            direct2QualifiedAt: direct2User ? now : null,
            eligibleAt: now,
            assignedCycleId: cycle.id,
          })
          .returning();
        savedChallenge = inserted[0];
      }

      // 4. Notify user and log admin audit trail
      await tx.insert(notifications).values({
        userId: targetUser.id,
        message: JSON.stringify({
          title: 'Booster Challenge Qualified',
          description: `Your account has been verified as an Eligible Booster Achiever for ${cycle.title} (Max Reward Cap: $${cleanPkgLabel}).`,
          icon: 'Award',
          type: 'referral',
        }),
        priority: 'HIGH',
      });

      await tx.insert(auditLogs).values({
        actorUid: input.adminUid,
        userId: targetUser.id,
        action: 'BOOSTER_MANUAL_ACHIEVER_ADDED',
        resource: `booster_challenges/${savedChallenge.id}`,
        oldValue: existingChallenge
          ? JSON.stringify({
              status: existingChallenge.status,
              packageAmount: existingChallenge.packageAmount,
            })
          : null,
        newValue: JSON.stringify({
          status: 'ELIGIBLE',
          packageAmount: finalPkgStr,
          cycleCode: cycle.cycleCode,
          direct1UserId: direct1User?.id || null,
          direct2UserId: direct2User?.id || null,
          notes: input.notes?.trim() || 'Pre-launch / manual admin verification',
        }),
      });

      return {
        challenge: savedChallenge,
        user: {
          id: targetUser.id,
          displayId: targetUser.userId,
          name: targetUser.name || targetUser.username || targetUser.userId,
          email: targetUser.email,
        },
        cycleCode: cycle.cycleCode,
      };
    });
  }

  /**
   * Admin Manual Payout: Credit a verified ELIGIBLE Booster Pool achiever directly (capped at their package amount)
   */
  async distributeManualReward(input: {
    challengeId: string;
    rewardAmount: string;
    deductFromPool?: boolean;
    notes?: string;
    adminUid: string;
  }) {
    await boosterRepository.ensureTables();
    const now = new Date();
    await this.expireOverdueChallenges(now);

    const rewardMicro = toMicroUnits((input.rewardAmount || '').trim());
    if (rewardMicro <= 0n) {
      throw new Error('Reward amount must be greater than 0 USDT.');
    }

    return db.transaction(async (tx) => {
      // 1. Ensure and lock OPEN Booster Pool cycle
      let activeCycle = await boosterRepository.findOpenCycle(tx);
      if (!activeCycle) {
        activeCycle = await this.ensureOpenCycle(tx);
      }
      const lockedCycleRows = await tx
        .select()
        .from(boosterCycles)
        .where(eq(boosterCycles.id, activeCycle.id))
        .for('update');
      const cycle = lockedCycleRows[0] || activeCycle;

      // 2. Lock target Booster Challenge exclusively
      const chRows = await tx
        .select()
        .from(boosterChallenges)
        .where(eq(boosterChallenges.id, input.challengeId))
        .for('update');
      const ch = chRows[0];

      if (!ch) {
        throw new Error('Booster Challenge record not found.');
      }
      if (ch.status === 'REWARD_DISTRIBUTED') {
        throw new Error('Booster reward has already been distributed to this achiever.');
      }
      if (ch.status !== 'ELIGIBLE') {
        throw new Error(`Only ELIGIBLE Booster Pool achievers can receive a payout (current status: ${ch.status}).`);
      }

      // 3. Enforce Package Cap rule (finalReward <= packageAmount)
      const pkgCapMicro = toMicroUnits(ch.packageAmount);
      if (rewardMicro > pkgCapMicro) {
        throw new Error(
          `Manual reward cannot exceed the user's activated package cap of $${fromMicroUnits(pkgCapMicro).replace(/\.0+$/, '')} USDT.`
        );
      }

      // 4. Duplicate payout guard
      const existingReward = await tx
        .select({ id: boosterRewards.id })
        .from(boosterRewards)
        .where(eq(boosterRewards.challengeId, ch.id))
        .limit(1);
      if (existingReward.length > 0) {
        throw new Error('A Booster reward record already exists for this challenge.');
      }

      // 5. Optional active pool deduction
      if (input.deductFromPool) {
        const availPoolMicro = toMicroUnits(cycle.totalAvailablePool);
        if (availPoolMicro < rewardMicro) {
          throw new Error(
            `Active Booster Pool balance ($${fromMicroUnits(availPoolMicro)}) is less than $${fromMicroUnits(rewardMicro)}. Uncheck "Deduct from Active Pool" to pay from company reserve.`
          );
        }
        await tx
          .update(boosterCycles)
          .set({
            totalAvailablePool: fromMicroUnits(availPoolMicro - rewardMicro),
            totalDistributedAmount: fromMicroUnits(toMicroUnits(cycle.totalDistributedAmount) + rewardMicro),
            updatedAt: now,
          })
          .where(eq(boosterCycles.id, cycle.id));
      }

      // 6. Lock and credit user wallet atomically
      const walletRows = await tx
        .select()
        .from(wallets)
        .where(eq(wallets.userId, ch.userId))
        .for('update');
      const wallet = walletRows[0];
      if (!wallet) {
        throw new Error(`Wallet missing for eligible user ${ch.userId}`);
      }

      const balBeforeMicro = toMicroUnits(wallet.availableBalance);
      const balAfterMicro = balBeforeMicro + rewardMicro;
      const finalRewardStr = fromMicroUnits(rewardMicro);
      const cleanNote = input.notes?.trim() || 'Manual Admin Booster Reward Settlement';

      await tx
        .update(wallets)
        .set({
          availableBalance: sql`${wallets.availableBalance} + ${finalRewardStr}`,
          incentiveIncome: sql`${wallets.incentiveIncome} + ${finalRewardStr}`,
          totalEarned: sql`${wallets.totalEarned} + ${finalRewardStr}`,
          updatedAt: now,
        })
        .where(eq(wallets.id, wallet.id));

      // 7. Append-only ledger transaction
      const txnRows = await tx
        .insert(transactions)
        .values({
          userId: ch.userId,
          walletId: wallet.id,
          type: 'BOOSTER_INCOME',
          referenceId: cycle.cycleCode,
          status: 'COMPLETED',
          description: `Booster Pool Reward (${cycle.cycleCode}): ${finalRewardStr} USDT — ${cleanNote}`,
          amount: finalRewardStr,
          balanceBefore: fromMicroUnits(balBeforeMicro),
          balanceAfter: fromMicroUnits(balAfterMicro),
          createdBy: input.adminUid,
        })
        .returning();
      const txn = txnRows[0];

      // 8. Income history record (INCENTIVE category)
      await tx.insert(incomeHistory).values({
        userId: ch.userId,
        walletId: wallet.id,
        type: 'INCENTIVE',
        amount: finalRewardStr,
        description: `Booster Income Reward (${cycle.cycleCode})`,
        transactionId: txn.id,
      });

      // 9. Immutable booster_rewards ledger record
      await tx.insert(boosterRewards).values({
        cycleId: cycle.id,
        userId: ch.userId,
        challengeId: ch.id,
        walletId: wallet.id,
        packageCapAmount: fromMicroUnits(pkgCapMicro),
        uncappedShareAmount: finalRewardStr,
        finalRewardAmount: finalRewardStr,
        cappedExcessAmount: '0.00000000',
        transactionId: txn.id,
        distributedBy: input.adminUid,
        distributedAt: now,
      });

      // 10. Finalize challenge status
      await tx
        .update(boosterChallenges)
        .set({
          status: 'REWARD_DISTRIBUTED',
          assignedCycleId: cycle.id,
          finalRewardAmount: finalRewardStr,
          rewardTransactionId: txn.id,
          rewardedAt: now,
          updatedAt: now,
        })
        .where(eq(boosterChallenges.id, ch.id));

      // 11. Notify user and log admin audit trail
      await tx.insert(notifications).values({
        userId: ch.userId,
        message: JSON.stringify({
          title: 'Booster Reward Distributed!',
          description: `Congratulations! You received ${finalRewardStr} USDT from the Booster Pool (${cycle.cycleCode}).`,
          icon: 'Award',
          type: 'referral',
        }),
        priority: 'HIGH',
      });

      await tx.insert(auditLogs).values({
        actorUid: input.adminUid,
        userId: ch.userId,
        action: 'BOOSTER_MANUAL_REWARD_DISTRIBUTED',
        resource: `booster_challenges/${ch.id}`,
        oldValue: JSON.stringify({ status: 'ELIGIBLE', packageAmount: ch.packageAmount }),
        newValue: JSON.stringify({
          status: 'REWARD_DISTRIBUTED',
          finalRewardAmount: finalRewardStr,
          cycleCode: cycle.cycleCode,
          deductFromPool: Boolean(input.deductFromPool),
          transactionId: txn.id,
          notes: cleanNote,
        }),
      });

      return {
        challengeId: ch.id,
        userId: ch.userId,
        cycleCode: cycle.cycleCode,
        finalRewardAmount: finalRewardStr,
        transactionId: txn.id,
      };
    });
  }

  /**
   * Admin Manual Batch Payout: Distribute rewards manually across all currently ELIGIBLE Booster Pool achievers
   * Supports either PACKAGE_CAP (pay each up to their package cap) or EQUAL_POOL (split a custom pool equally, capped by package)
   */
  async distributeManualBatch(input: {
    mode: 'PACKAGE_CAP' | 'EQUAL_POOL';
    customPoolAmount?: string;
    deductFromPool?: boolean;
    notes?: string;
    adminUid: string;
  }) {
    await boosterRepository.ensureTables();
    const now = new Date();
    await this.expireOverdueChallenges(now);

    const customPoolMicro =
      input.mode === 'EQUAL_POOL' ? toMicroUnits((input.customPoolAmount || '').trim()) : 0n;
    if (input.mode === 'EQUAL_POOL' && customPoolMicro <= 0n) {
      throw new Error('Custom pool amount must be greater than 0 USDT.');
    }

    return db.transaction(async (tx) => {
      let activeCycle = await boosterRepository.findOpenCycle(tx);
      if (!activeCycle) {
        activeCycle = await this.ensureOpenCycle(tx);
      }
      const lockedCycleRows = await tx
        .select()
        .from(boosterCycles)
        .where(eq(boosterCycles.id, activeCycle.id))
        .for('update');
      const cycle = lockedCycleRows[0] || activeCycle;

      const eligibleChallenges = await tx
        .select()
        .from(boosterChallenges)
        .where(eq(boosterChallenges.status, 'ELIGIBLE'))
        .orderBy(asc(boosterChallenges.eligibleAt), asc(boosterChallenges.createdAt))
        .for('update');

      if (eligibleChallenges.length === 0) {
        throw new Error('No eligible Booster Pool achievers ready for manual distribution.');
      }

      const achieversCount = eligibleChallenges.length;
      const equalShareMicro =
        input.mode === 'EQUAL_POOL' ? customPoolMicro / BigInt(achieversCount) : 0n;
      if (input.mode === 'EQUAL_POOL' && equalShareMicro <= 0n) {
        throw new Error('Calculated equal share per achiever is less than 0.00000001 USDT.');
      }

      const plan = eligibleChallenges.map((ch) => {
        const pkgCapMicro = toMicroUnits(ch.packageAmount);
        const uncappedMicro = input.mode === 'EQUAL_POOL' ? equalShareMicro : pkgCapMicro;
        const finalMicro = minMicro(uncappedMicro, pkgCapMicro);
        const excessMicro = uncappedMicro > finalMicro ? uncappedMicro - finalMicro : 0n;
        return { ch, pkgCapMicro, uncappedMicro, finalMicro, excessMicro };
      });

      const totalPaidMicro = plan.reduce((acc, item) => acc + item.finalMicro, 0n);
      if (totalPaidMicro <= 0n) {
        throw new Error('Total manual payout amount must be greater than 0 USDT.');
      }

      if (input.deductFromPool) {
        const availPoolMicro = toMicroUnits(cycle.totalAvailablePool);
        if (availPoolMicro < totalPaidMicro) {
          throw new Error(
            `Active Booster Pool balance ($${fromMicroUnits(availPoolMicro)}) is less than total payout ($${fromMicroUnits(totalPaidMicro)}).`
          );
        }
        await tx
          .update(boosterCycles)
          .set({
            totalAvailablePool: fromMicroUnits(availPoolMicro - totalPaidMicro),
            totalDistributedAmount: fromMicroUnits(toMicroUnits(cycle.totalDistributedAmount) + totalPaidMicro),
            updatedAt: now,
          })
          .where(eq(boosterCycles.id, cycle.id));
      }

      const cleanNote =
        input.notes?.trim() ||
        (input.mode === 'EQUAL_POOL'
          ? `Manual Equal Pool Distribution ($${fromMicroUnits(customPoolMicro)})`
          : 'Manual Package-Cap Batch Distribution');

      const payouts: Array<{ userId: string; finalRewardAmount: string; transactionId: string }> = [];

      for (const item of plan) {
        if (item.finalMicro <= 0n) continue;
        const { ch, pkgCapMicro, uncappedMicro, finalMicro, excessMicro } = item;

        const walletRows = await tx
          .select()
          .from(wallets)
          .where(eq(wallets.userId, ch.userId))
          .for('update');
        const wallet = walletRows[0];
        if (!wallet) {
          throw new Error(`Wallet missing for eligible user ${ch.userId}`);
        }

        const balBeforeMicro = toMicroUnits(wallet.availableBalance);
        const balAfterMicro = balBeforeMicro + finalMicro;
        const finalRewardStr = fromMicroUnits(finalMicro);

        await tx
          .update(wallets)
          .set({
            availableBalance: sql`${wallets.availableBalance} + ${finalRewardStr}`,
            incentiveIncome: sql`${wallets.incentiveIncome} + ${finalRewardStr}`,
            totalEarned: sql`${wallets.totalEarned} + ${finalRewardStr}`,
            updatedAt: now,
          })
          .where(eq(wallets.id, wallet.id));

        const txnRows = await tx
          .insert(transactions)
          .values({
            userId: ch.userId,
            walletId: wallet.id,
            type: 'BOOSTER_INCOME',
            referenceId: cycle.cycleCode,
            status: 'COMPLETED',
            description: `Booster Pool Reward (${cycle.cycleCode}): ${finalRewardStr} USDT — ${cleanNote}`,
            amount: finalRewardStr,
            balanceBefore: fromMicroUnits(balBeforeMicro),
            balanceAfter: fromMicroUnits(balAfterMicro),
            createdBy: input.adminUid,
          })
          .returning();
        const txn = txnRows[0];

        await tx.insert(incomeHistory).values({
          userId: ch.userId,
          walletId: wallet.id,
          type: 'INCENTIVE',
          amount: finalRewardStr,
          description: `Booster Income Reward (${cycle.cycleCode})`,
          transactionId: txn.id,
        });

        await tx.insert(boosterRewards).values({
          cycleId: cycle.id,
          userId: ch.userId,
          challengeId: ch.id,
          walletId: wallet.id,
          packageCapAmount: fromMicroUnits(pkgCapMicro),
          uncappedShareAmount: fromMicroUnits(uncappedMicro),
          finalRewardAmount: finalRewardStr,
          cappedExcessAmount: fromMicroUnits(excessMicro),
          transactionId: txn.id,
          distributedBy: input.adminUid,
          distributedAt: now,
        });

        await tx
          .update(boosterChallenges)
          .set({
            status: 'REWARD_DISTRIBUTED',
            assignedCycleId: cycle.id,
            finalRewardAmount: finalRewardStr,
            rewardTransactionId: txn.id,
            rewardedAt: now,
            updatedAt: now,
          })
          .where(eq(boosterChallenges.id, ch.id));

        await tx.insert(notifications).values({
          userId: ch.userId,
          message: JSON.stringify({
            title: 'Booster Reward Distributed!',
            description: `Congratulations! You received ${finalRewardStr} USDT from the Booster Pool (${cycle.cycleCode}).`,
            icon: 'Award',
            type: 'referral',
          }),
          priority: 'HIGH',
        });

        payouts.push({
          userId: ch.userId,
          finalRewardAmount: finalRewardStr,
          transactionId: txn.id,
        });
      }

      await tx.insert(auditLogs).values({
        actorUid: input.adminUid,
        action: 'BOOSTER_MANUAL_BATCH_DISTRIBUTED',
        resource: `booster_cycles/${cycle.id}`,
        newValue: JSON.stringify({
          mode: input.mode,
          achieversCount: payouts.length,
          totalDistributedAmount: fromMicroUnits(totalPaidMicro),
          deductFromPool: Boolean(input.deductFromPool),
          cycleCode: cycle.cycleCode,
          notes: cleanNote,
        }),
      });

      return {
        cycleCode: cycle.cycleCode,
        achieversCount: payouts.length,
        totalDistributedAmount: fromMicroUnits(totalPaidMicro),
        payouts,
      };
    });
  }
}

export const boosterService = new BoosterService();
export default boosterService;
