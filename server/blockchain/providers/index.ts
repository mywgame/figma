/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { BlockchainProvider } from '../interfaces/BlockchainProvider.ts';
import { RpcProvider } from './RpcProvider.ts';

export const activeBlockchainProvider: BlockchainProvider = new RpcProvider();

console.log('[BlockchainProvider] Active blockchain provider initialized: RPC');

export default activeBlockchainProvider;
