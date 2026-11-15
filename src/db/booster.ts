/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  pgTable,
  uuid,
  integer,
  text,
  numeric,
  timestamp,
  index,
  uniqueIndex,
  check,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './users.ts';
import { deposits } from './deposits.ts';
import { wallets } from './wallets.ts';
import { transactions } from './transactions.ts';

/**
 * Periodic Booster Pool Cycles (10% of Eligible Company Turnover + Rollover In)
 * Admin previews and manually executes equal capped distribution per cycle.
 */
export const boosterCycles = pgTable(
  'booster_cycles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    cycleCode: text('cycle_code').notNull().unique(),
    title: text('title').notNull(),
    startDate: timestamp('start_date').defaultNow().notNull(),
    endDate: timestamp('end_date'),
    status: text('status').default('OPEN').notNull(), // OPEN, DISTRIBUTED, CANCELLED
    poolPercentage: numeric('pool_percentage', { precision: 10, scale: 4 }).default('10.0000').notNull(),
    rolloverInAmount: numeric('rollover_in_amount', { precision: 20, scale: 8 }).default('0.00000000').notNull(),
    eligibleTurnover: numeric('eligible_turnover', { precision: 20, scale: 8 }).default('0.00000000').notNull(),
    grossPoolAmount: numeric('gross_pool_amount', { precision: 20, scale: 8 }).default('0.00000000').notNull(),
    totalAvailablePool: numeric('total_available_pool', { precision: 20, scale: 8 }).default('0.00000000').notNull(),
    eligibleAchieversCount: integer('eligible_achievers_count').default(0).notNull(),
    individualShareAmount: numeric('individual_share_amount', { precision: 20, scale: 8 }).default('0.00000000').notNull(),
    totalDistributedAmount: numeric('total_distributed_amount', { precision: 20, scale: 8 }).default('0.00000000').notNull(),
    rolloverOutAmount: numeric('rollover_out_amount', { precision: 20, scale: 8 }).default('0.00000000').notNull(),
    distributedByAdminId: text('distributed_by_admin_id'),
    distributedAt: timestamp('distributed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('booster_cycles_status_idx').on(table.status),
    index('booster_cycles_start_idx').on(table.startDate),
    check('booster_cycles_pct_valid', sql`${table.poolPercentage} > 0 AND ${table.poolPercentage} <= 100`),
    check('booster_cycles_rollover_in_non_neg', sql`${table.rolloverInAmount} >= 0`),
    check('booster_cycles_turnover_non_neg', sql`${table.eligibleTurnover} >= 0`),
    check('booster_cycles_gross_pool_non_neg', sql`${table.grossPoolAmount} >= 0`),
    check('booster_cycles_total_pool_non_neg', sql`${table.totalAvailablePool} >= 0`),
    check('booster_cycles_distributed_non_neg', sql`${table.totalDistributedAmount} >= 0`),
    check('booster_cycles_rollover_out_non_neg', sql`${table.rolloverOutAmount} >= 0`),
  ]
);

/**
 * 10-Day Booster Challenge per User (activated strictly on user's first completed real deposit)
 */
export const boosterChallenges = pgTable(
  'booster_challenges',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id)
      .unique(),
    packageDepositId: uuid('package_deposit_id')
      .notNull()
      .references(() => deposits.id)
      .unique(),
    packageAmount: numeric('package_amount', { precision: 20, scale: 8 }).notNull(),
    activatedAt: timestamp('activated_at').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    status: text('status').default('IN_PROGRESS').notNull(), // IN_PROGRESS, ELIGIBLE, NOT_ELIGIBLE, EXPIRED, REWARD_DISTRIBUTED
    qualifiedDirectCount: integer('qualified_direct_count').default(0).notNull(),

    direct1UserId: uuid('direct1_user_id').references(() => users.id),
    direct1DepositId: uuid('direct1_deposit_id').references(() => deposits.id),
    direct1PackageAmount: numeric('direct1_package_amount', { precision: 20, scale: 8 }),
    direct1QualifiedAt: timestamp('direct1_qualified_at'),

    direct2UserId: uuid('direct2_user_id').references(() => users.id),
    direct2DepositId: uuid('direct2_deposit_id').references(() => deposits.id),
    direct2PackageAmount: numeric('direct2_package_amount', { precision: 20, scale: 8 }),
    direct2QualifiedAt: timestamp('direct2_qualified_at'),

    eligibleAt: timestamp('eligible_at'),
    assignedCycleId: uuid('assigned_cycle_id').references(() => boosterCycles.id),
    finalRewardAmount: numeric('final_reward_amount', { precision: 20, scale: 8 }).default('0.00000000').notNull(),
    rewardTransactionId: uuid('reward_transaction_id').references(() => transactions.id),
    rewardedAt: timestamp('rewarded_at'),

    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('booster_challenges_user_uq').on(table.userId),
    index('booster_challenges_status_idx').on(table.status),
    index('booster_challenges_expires_idx').on(table.expiresAt),
    index('booster_challenges_cycle_idx').on(table.assignedCycleId),
    check('booster_pkg_amount_positive', sql`${table.packageAmount} > 0`),
    check('booster_qualified_count_range', sql`${table.qualifiedDirectCount} >= 0 AND ${table.qualifiedDirectCount} <= 2`),
    check('booster_final_reward_non_neg', sql`${table.finalRewardAmount} >= 0`),
  ]
);

/**
 * Append-Only Eligible Company Turnover Attribution Ledger
 * unique(depositId) prevents double-counting a deposit across cycles.
 */
export const boosterTurnoverLedger = pgTable(
  'booster_turnover_ledger',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    cycleId: uuid('cycle_id')
      .notNull()
      .references(() => boosterCycles.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    depositId: uuid('deposit_id')
      .notNull()
      .references(() => deposits.id)
      .unique(),
    depositAmount: numeric('deposit_amount', { precision: 20, scale: 8 }).notNull(),
    poolContributionAmount: numeric('pool_contribution_amount', { precision: 20, scale: 8 }).notNull(),
    status: text('status').default('ELIGIBLE').notNull(), // ELIGIBLE, REVERSED
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('booster_turnover_deposit_uq').on(table.depositId),
    index('booster_turnover_cycle_idx').on(table.cycleId),
    index('booster_turnover_status_idx').on(table.status),
    check('booster_turnover_deposit_positive', sql`${table.depositAmount} > 0`),
    check('booster_turnover_contrib_non_neg', sql`${table.poolContributionAmount} >= 0`),
  ]
);

/**
 * Immutable Booster Reward Payout Records (Idempotent per Challenge and Cycle)
 */
export const boosterRewards = pgTable(
  'booster_rewards',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    cycleId: uuid('cycle_id')
      .notNull()
      .references(() => boosterCycles.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    challengeId: uuid('challenge_id')
      .notNull()
      .references(() => boosterChallenges.id)
      .unique(),
    walletId: uuid('wallet_id')
      .notNull()
      .references(() => wallets.id),
    packageCapAmount: numeric('package_cap_amount', { precision: 20, scale: 8 }).notNull(),
    uncappedShareAmount: numeric('uncapped_share_amount', { precision: 20, scale: 8 }).notNull(),
    finalRewardAmount: numeric('final_reward_amount', { precision: 20, scale: 8 }).notNull(),
    cappedExcessAmount: numeric('capped_excess_amount', { precision: 20, scale: 8 }).default('0.00000000').notNull(),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.id),
    distributedBy: text('distributed_by').notNull(),
    distributedAt: timestamp('distributed_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('booster_rewards_challenge_uq').on(table.challengeId),
    uniqueIndex('booster_rewards_user_cycle_uq').on(table.userId, table.cycleId),
    index('booster_rewards_user_idx').on(table.userId),
    index('booster_rewards_cycle_idx').on(table.cycleId),
    check('booster_reward_positive', sql`${table.finalRewardAmount} > 0`),
    check('booster_reward_capped_by_pkg', sql`${table.finalRewardAmount} <= ${table.packageCapAmount}`),
    check('booster_reward_excess_non_neg', sql`${table.cappedExcessAmount} >= 0`),
  ]
);
