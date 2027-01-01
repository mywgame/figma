/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from 'express';
import path from 'path';
import fs from 'fs';
import cookieParser from 'cookie-parser';
import { config } from './server/config/index.ts';
import { logger } from './server/utils/logger.ts';
import { errorHandler } from './server/middlewares/errorHandler.ts';
import { helmetMiddleware, corsMiddleware, rateLimiter } from './server/middlewares/security.ts';
import apiRoutes from './server/routes/index.ts';
import { transactionMonitor } from './server/services/transactionMonitor.ts';
import { rpcDepositScanner } from './server/blockchain/services/RpcDepositScanner.ts';
import { treasuryService } from './server/blockchain/services/TreasuryService.ts';
import { sweepQueueProcessor } from './server/blockchain/services/SweepQueueProcessor.ts';
import { withdrawalService } from './server/blockchain/services/WithdrawalService.ts';
import { boosterService } from './server/services/boosterService.ts';

async function bootstrap() {
  const app = express();
  const PORT = config.port;

  // Enable trust proxy so Express resolves the client's real IP behind Cloud Run reverse proxies
  app.set('trust proxy', true);

  logger.info(`Starting CeFi Platform Foundation in [${config.nodeEnv}] mode...`);

  // 1. Core Security Middlewares
  app.use(helmetMiddleware);
  app.use(corsMiddleware);

  // 2. Body Parsers & Cookie Parser
  app.use(express.json({
    verify: (req: any, res, buf) => {
      req.rawBody = buf;
    }
  }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  // 3. API Routes mounted FIRST (Required to prevent Vite SPA routing collision)
  // Apply rate limiting specifically on API endpoints to prevent static resource/chunk loads from exhausting limits
  app.use('/api', rateLimiter(15 * 60 * 1000, 300), apiRoutes);

  // 4. Vite Dev Middleware / Production Static Asset Handling
  const distPath = path.join(process.cwd(), 'dist');
  const distIndexExists = fs.existsSync(path.join(distPath, 'index.html'));

  if (distIndexExists) {
    logger.info('Serving static assets from dist/ directory...');
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        return next();
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    logger.info('Mounting Vite middleware for SPA serving and Hot-Module development...');
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // 5. Centralized Error Handler (Mounted last)
  app.use(errorHandler);

  // 6. Bind and Listen
  const server = app.listen(PORT, '0.0.0.0', () => {
    logger.info(`Server successfully bound to host 0.0.0.0, listening on port ${PORT}`);
    // Start background routines
    transactionMonitor.start();
    // TODO: Automatic deposit scanning is temporarily disabled to prevent continuous RPC background polling.
    // Re-enable automatic deposit scanning in a future release.
    // rpcDepositScanner.start();
    sweepQueueProcessor.start();

    // Run async background bootstrapping (treasury wallet seeding & withdrawal auto-reconciliation)
    (async () => {
      try {
        await treasuryService.ensureAllTreasuryWallets();
        logger.info('[Bootstrap] Treasury wallets verified/seeded successfully.');
      } catch (err: any) {
        logger.warn('[Bootstrap] Non-fatal: unable to verify treasury wallets:', err.message);
      }

      try {
        const healedCount = await withdrawalService.reconcileStuckProcessingWithdrawals();
        if (healedCount > 0) {
          logger.info(`[Bootstrap] Successfully reconciled and finalized ${healedCount} stuck processing withdrawal(s).`);
        }
      } catch (err: any) {
        logger.warn('[Bootstrap] Non-fatal: unable to reconcile stuck withdrawals at startup:', err.message);
      }

      try {
        await boosterService.ensureOpenCycle();
        logger.info('[Bootstrap] Booster Income schema and active pool cycle verified.');
      } catch (err: any) {
        logger.warn('[Bootstrap] Non-fatal: unable to verify Booster Income cycle at startup:', err.message);
      }
    })();
  });

  // Graceful shutdown handling
  const shutdown = () => {
    logger.info('Received shutdown signal. Commencing graceful termination...');
    transactionMonitor.stop();
    rpcDepositScanner.stop();
    sweepQueueProcessor.stop();
    server.close(() => {
      logger.info('Express server successfully closed. Process exiting.');
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

bootstrap().catch((error) => {
  logger.error('Fatal initialization error during bootstrap sequence:', error);
  process.exit(1);
});
