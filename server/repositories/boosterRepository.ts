/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { eq, and, desc, asc, inArray, lte, sql } from 'drizzle-orm';
import { db, pool } from '../../src/db/index.ts';
import {
  boosterCycles,
  boosterChallenges,
  boosterTurnoverLedger,
  boosterRewards,
  deposits,
  users,
  referralRelationships,
} from '../../src/db/schema.ts';

export class BoosterRepository {
  private tablesReady = false;
  private ensurePromise: Promise<void> | null = null;

  async ensureTables(): Promise<void> {
    if (this.tablesReady) return;
    if (this.ensurePromise) return this.ensurePromise;

    this.ensurePromise = (async () => {
      try {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS booster_cycles (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            cycle_code TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL,
            start_date TIMESTAMP NOT NULL DEFAULT NOW(),
            end_date TIMESTAMP,
            status TEXT NOT NULL DEFAULT 'OPEN',
            pool_percentage NUMERIC(10,4) NOT NULL DEFAULT 10.0000,
            rollover_in_amount NUMERIC(20,8) NOT NULL DEFAULT 0.00000000,
            eligible_turnover NUMERIC(20,8) NOT NULL DEFAULT 0.00000000,
            gross_pool_amount NUMERIC(20,8) NOT NULL DEFAULT 0.00000000,
            total_available_pool NUMERIC(20,8) NOT NULL DEFAULT 0.00000000,
            eligible_achievers_count INTEGER NOT NULL DEFAULT 0,
            individual_share_amount NUMERIC(20,8) NOT NULL DEFAULT 0.00000000,
            total_distributed_amount NUMERIC(20,8) NOT NULL DEFAULT 0.00000000,
            rollover_out_amount NUMERIC(20,8) NOT NULL DEFAULT 0.00000000,
            distributed_by_admin_id TEXT,
            distributed_at TIMESTAMP,
            created_at TIMESTAMP NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMP NOT NULL DEFAULT NOW()
          );
          CREATE INDEX IF NOT EXISTS booster_cycles_status_idx ON booster_cycles(status);
          CREATE INDEX IF NOT EXISTS booster_cycles_start_idx ON booster_cycles(start_date);

          CREATE TABLE IF NOT EXISTS booster_challenges (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id UUID NOT NULL UNIQUE REFERENCES users(id),
            package_deposit_id UUID UNIQUE REFERENCES deposits(id),
            package_amount NUMERIC(20,8) NOT NULL,
            activated_at TIMESTAMP NOT NULL,
            expires_at TIMESTAMP NOT NULL,
            status TEXT NOT NULL DEFAULT 'IN_PROGRESS',
            qualified_direct_count INTEGER NOT NULL DEFAULT 0,
            direct1_user_id UUID REFERENCES users(id),
            direct1_deposit_id UUID REFERENCES deposits(id),
            direct1_package_amount NUMERIC(20,8),
            direct1_qualified_at TIMESTAMP,
            direct2_user_id UUID REFERENCES users(id),
            direct2_deposit_id UUID REFERENCES deposits(id),
            direct2_package_amount NUMERIC(20,8),
            direct2_qualified_at TIMESTAMP,
            eligible_at TIMESTAMP,
            assigned_cycle_id UUID REFERENCES booster_cycles(id),
            final_reward_amount NUMERIC(20,8) NOT NULL DEFAULT 0.00000000,
            reward_transaction_id UUID REFERENCES transactions(id),
            rewarded_at TIMESTAMP,
            created_at TIMESTAMP NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMP NOT NULL DEFAULT NOW()
          );
          ALTER TABLE booster_challenges ALTER COLUMN package_deposit_id DROP NOT NULL;
          CREATE UNIQUE INDEX IF NOT EXISTS booster_challenges_user_uq ON booster_challenges(user_id);
          CREATE INDEX IF NOT EXISTS booster_challenges_status_idx ON booster_challenges(status);
          CREATE INDEX IF NOT EXISTS booster_challenges_expires_idx ON booster_challenges(expires_at);
          CREATE INDEX IF NOT EXISTS booster_challenges_cycle_idx ON booster_challenges(assigned_cycle_id);

          CREATE TABLE IF NOT EXISTS booster_turnover_ledger (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            cycle_id UUID NOT NULL REFERENCES booster_cycles(id),
            user_id UUID NOT NULL REFERENCES users(id),
            deposit_id UUID NOT NULL UNIQUE REFERENCES deposits(id),
            deposit_amount NUMERIC(20,8) NOT NULL,
            pool_contribution_amount NUMERIC(20,8) NOT NULL,
            status TEXT NOT NULL DEFAULT 'ELIGIBLE',
            created_at TIMESTAMP NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMP NOT NULL DEFAULT NOW()
          );
          CREATE UNIQUE INDEX IF NOT EXISTS booster_turnover_deposit_uq ON booster_turnover_ledger(deposit_id);
          CREATE INDEX IF NOT EXISTS booster_turnover_cycle_idx ON booster_turnover_ledger(cycle_id);
          CREATE INDEX IF NOT EXISTS booster_turnover_status_idx ON booster_turnover_ledger(status);

          CREATE TABLE IF NOT EXISTS booster_rewards (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            cycle_id UUID NOT NULL REFERENCES booster_cycles(id),
            user_id UUID NOT NULL REFERENCES users(id),
            challenge_id UUID NOT NULL UNIQUE REFERENCES booster_challenges(id),
            wallet_id UUID NOT NULL REFERENCES wallets(id),
            package_cap_amount NUMERIC(20,8) NOT NULL,
            uncapped_share_amount NUMERIC(20,8) NOT NULL,
            final_reward_amount NUMERIC(20,8) NOT NULL,
            capped_excess_amount NUMERIC(20,8) NOT NULL DEFAULT 0.00000000,
            transaction_id UUID NOT NULL REFERENCES transactions(id),
            distributed_by TEXT NOT NULL,
            distributed_at TIMESTAMP NOT NULL DEFAULT NOW(),
            created_at TIMESTAMP NOT NULL DEFAULT NOW()
          );
          CREATE UNIQUE INDEX IF NOT EXISTS booster_rewards_challenge_uq ON booster_rewards(challenge_id);
          CREATE UNIQUE INDEX IF NOT EXISTS booster_rewards_user_cycle_uq ON booster_rewards(user_id, cycle_id);
          CREATE INDEX IF NOT EXISTS booster_rewards_user_idx ON booster_rewards(user_id);
          CREATE INDEX IF NOT EXISTS booster_rewards_cycle_idx ON booster_rewards(cycle_id);
        `);
        this.tablesReady = true;
      } catch (err) {
        this.ensurePromise = null;
        console.error('[BoosterRepository] Failed to ensure Booster tables:', err);
        throw err;
      }
    })();

    return this.ensurePromise;
  }

  async findOpenCycle(tx: any = db) {
    await this.ensureTables();
    const rows = await tx
      .select()
      .from(boosterCycles)
      .where(eq(boosterCycles.status, 'OPEN'))
      .orderBy(desc(boosterCycles.createdAt))
      .limit(1);
    return rows[0] || null;
  }

  async findCycleById(cycleId: string, tx: any = db) {
    const rows = await tx
      .select()
      .from(boosterCycles)
      .where(eq(boosterCycles.id, cycleId))
      .limit(1);
    return rows[0] || null;
  }

  async findAllCycles(limit = 50, tx: any = db) {
    return tx
      .select()
      .from(boosterCycles)
      .orderBy(desc(boosterCycles.createdAt))
      .limit(limit);
  }

  async countCycles(tx: any = db): Promise<number> {
    const rows = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(boosterCycles);
    return rows[0]?.total ?? 0;
  }

  async createCycle(
    data: {
      cycleCode: string;
      title: string;
      startDate?: Date;
      poolPercentage?: string;
      rolloverInAmount?: string;
      eligibleTurnover?: string;
      grossPoolAmount?: string;
      totalAvailablePool?: string;
    },
    tx: any = db
  ) {
    const rows = await tx
      .insert(boosterCycles)
      .values({
        cycleCode: data.cycleCode,
        title: data.title,
        startDate: data.startDate || new Date(),
        status: 'OPEN',
        poolPercentage: data.poolPercentage || '10.0000',
        rolloverInAmount: data.rolloverInAmount || '0.00000000',
        eligibleTurnover: data.eligibleTurnover || '0.00000000',
        grossPoolAmount: data.grossPoolAmount || '0.00000000',
        totalAvailablePool: data.totalAvailablePool || data.rolloverInAmount || '0.00000000',
      })
      .returning();
    return rows[0];
  }

  async findChallengeByUserId(userId: string, tx: any = db) {
    const rows = await tx
      .select()
      .from(boosterChallenges)
      .where(eq(boosterChallenges.userId, userId))
      .limit(1);
    return rows[0] || null;
  }

  async findChallengeById(id: string, tx: any = db) {
    const rows = await tx
      .select()
      .from(boosterChallenges)
      .where(eq(boosterChallenges.id, id))
      .limit(1);
    return rows[0] || null;
  }

  async countPreviousRealDeposits(userId: string, excludeDepositId: string, tx: any = db): Promise<number> {
    const rows = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(deposits)
      .where(
        and(
          eq(deposits.userId, userId),
          inArray(deposits.status, ['COMPLETED', 'APPROVED']),
          sql`${deposits.id} <> ${excludeDepositId}`,
          sql`(${deposits.adminNotes} IS NULL OR ${deposits.adminNotes} NOT LIKE '%TRIAL_FUND%')`
        )
      );
    return rows[0]?.count ?? 0;
  }

  async countEligibleChallenges(tx: any = db): Promise<number> {
    const rows = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(boosterChallenges)
      .where(eq(boosterChallenges.status, 'ELIGIBLE'));
    return rows[0]?.count ?? 0;
  }

  async findEligibleChallenges(tx: any = db) {
    return tx
      .select()
      .from(boosterChallenges)
      .where(eq(boosterChallenges.status, 'ELIGIBLE'))
      .orderBy(asc(boosterChallenges.eligibleAt), asc(boosterChallenges.createdAt));
  }

  async findOverdueInProgressChallenges(now: Date, tx: any = db) {
    return tx
      .select()
      .from(boosterChallenges)
      .where(
        and(
          eq(boosterChallenges.status, 'IN_PROGRESS'),
          lte(boosterChallenges.expiresAt, now)
        )
      );
  }

  async findRewardsByUserId(userId: string, limit = 50, tx: any = db) {
    return tx
      .select({
        id: boosterRewards.id,
        cycleId: boosterRewards.cycleId,
        cycleCode: boosterCycles.cycleCode,
        cycleTitle: boosterCycles.title,
        packageCapAmount: boosterRewards.packageCapAmount,
        uncappedShareAmount: boosterRewards.uncappedShareAmount,
        finalRewardAmount: boosterRewards.finalRewardAmount,
        cappedExcessAmount: boosterRewards.cappedExcessAmount,
        transactionId: boosterRewards.transactionId,
        distributedBy: boosterRewards.distributedBy,
        distributedAt: boosterRewards.distributedAt,
      })
      .from(boosterRewards)
      .leftJoin(boosterCycles, eq(boosterRewards.cycleId, boosterCycles.id))
      .where(eq(boosterRewards.userId, userId))
      .orderBy(desc(boosterRewards.distributedAt))
      .limit(limit);
  }

  async findTurnoverByDepositId(depositId: string, tx: any = db) {
    const rows = await tx
      .select()
      .from(boosterTurnoverLedger)
      .where(eq(boosterTurnoverLedger.depositId, depositId))
      .limit(1);
    return rows[0] || null;
  }

  async findDirectReferralsWithDepositStats(parentId: string, sinceDate: Date, untilDate: Date) {
    // Get Level-1 direct children registered during [sinceDate, untilDate]
    const directRels = await db
      .select({
        childId: referralRelationships.childId,
        linkedAt: referralRelationships.createdAt,
        uid: users.userId,
        username: users.username,
        name: users.name,
        email: users.email,
        registeredAt: users.createdAt,
      })
      .from(referralRelationships)
      .innerJoin(users, eq(referralRelationships.childId, users.id))
      .where(
        and(
          eq(referralRelationships.parentId, parentId),
          eq(referralRelationships.referralLevel, 1)
        )
      )
      .orderBy(asc(users.createdAt));

    if (directRels.length === 0) return [];

    const childIds = directRels.map((r) => r.childId);
    const childDeposits = await db
      .select()
      .from(deposits)
      .where(
        and(
          inArray(deposits.userId, childIds),
          inArray(deposits.status, ['COMPLETED', 'APPROVED']),
          sql`(${deposits.adminNotes} IS NULL OR ${deposits.adminNotes} NOT LIKE '%TRIAL_FUND%')`
        )
      )
      .orderBy(desc(deposits.amount), asc(deposits.createdAt));

    const depositsByChild = new Map<string, any[]>();
    for (const dep of childDeposits) {
      const list = depositsByChild.get(dep.userId) || [];
      list.push(dep);
      depositsByChild.set(dep.userId, list);
    }

    return directRels.map((rel) => {
      const deps = depositsByChild.get(rel.childId) || [];
      const inWindowDeposits = deps.filter((d) => {
        const depTime = new Date(d.updatedAt || d.createdAt).getTime();
        return depTime >= sinceDate.getTime() && depTime <= untilDate.getTime();
      });
      const regInWindow =
        new Date(rel.registeredAt).getTime() >= sinceDate.getTime() &&
        new Date(rel.registeredAt).getTime() <= untilDate.getTime();

      return {
        ...rel,
        regInWindow,
        bestDepositInWindow: inWindowDeposits[0] || null,
        latestDeposit: deps[0] || null,
      };
    });
  }
}

export const boosterRepository = new BoosterRepository();
export default boosterRepository;
