/**
 * RAILGUN private balance management: callbacks and polling.
 */
import {
  setOnUTXOMerkletreeScanCallback,
  setOnTXIDMerkletreeScanCallback,
  setOnBalanceUpdateCallback,
  refreshBalances,
  rescanFullUTXOMerkletreesAndWallets,
  walletForID,
  getSerializedERC20Balances,
} from '@railgun-community/wallet';
import {
  type MerkletreeScanUpdateEvent,
  type RailgunBalancesEvent,
  RailgunWalletBalanceBucket,
  NETWORK_CONFIG,
  type NetworkName,
  TXIDVersion,
} from '@railgun-community/shared-models';

/** Listener types for UI integration */
export type ScanProgressListener = (event: MerkletreeScanUpdateEvent) => void;
export type BalanceUpdateListener = (event: RailgunBalancesEvent) => void;

/** Internal listeners that can be set by the Context */
let scanProgressListener: ScanProgressListener | null = null;
let balanceUpdateListener: BalanceUpdateListener | null = null;

/** Balance cache keyed by balance bucket */
const balanceCache = new Map<RailgunWalletBalanceBucket, RailgunBalancesEvent>();

/**
 * Set the UI listener for merkletree scan progress updates.
 */
export const setScanProgressListener = (listener: ScanProgressListener | null) => {
  scanProgressListener = listener;
};

/**
 * Set the UI listener for balance update events.
 */
export const setBalanceUpdateListener = (listener: BalanceUpdateListener | null) => {
  balanceUpdateListener = listener;
};

/**
 * Register all balance-related callbacks with the RAILGUN SDK.
 * Call this once after engine initialization.
 */
export const setupBalanceCallbacks = () => {
  setOnUTXOMerkletreeScanCallback((event: MerkletreeScanUpdateEvent) => {
    console.log('[RAILGUN] UTXO scan progress:', (event.progress * 100).toFixed(1) + '%', 'status:', event.scanStatus);
    scanProgressListener?.(event);
  });

  setOnTXIDMerkletreeScanCallback((event: MerkletreeScanUpdateEvent) => {
    console.log('[RAILGUN] TXID scan progress:', (event.progress * 100).toFixed(1) + '%', 'status:', event.scanStatus);
    scanProgressListener?.(event);
  });

  setOnBalanceUpdateCallback((balancesEvent: RailgunBalancesEvent) => {
    console.log('[RAILGUN] Balance update callback fired!');
    console.log('[RAILGUN]   Bucket:', balancesEvent.balanceBucket);
    console.log('[RAILGUN]   Chain:', balancesEvent.chain);
    console.log('[RAILGUN]   Wallet ID:', balancesEvent.railgunWalletID);
    console.log('[RAILGUN]   TxidVersion:', balancesEvent.txidVersion);
    console.log('[RAILGUN]   ERC20 count:', balancesEvent.erc20Amounts.length);
    if (balancesEvent.erc20Amounts.length > 0) {
      balancesEvent.erc20Amounts.forEach((token, i) => {
        console.log(`[RAILGUN]   ERC20[${i}]: ${token.tokenAddress} = ${token.amount.toString()}`);
      });
    } else {
      console.log('[RAILGUN]   ⚠️ No ERC20 balances found in this update. Possible causes:');
      console.log('[RAILGUN]     - Shield commitment was encrypted for a different RAILGUN address');
      console.log('[RAILGUN]     - Contract addresses in config do not match the ones on chain');
      console.log('[RAILGUN]     - Shield event format (V2 vs V3) does not match scan version');
    }
    if (balancesEvent.nftAmounts.length > 0) {
      console.log('[RAILGUN]   NFT count:', balancesEvent.nftAmounts.length);
    }
    balanceCache.set(balancesEvent.balanceBucket, balancesEvent);
    balanceUpdateListener?.(balancesEvent);
  });

  console.log('[RAILGUN] Balance callbacks registered successfully');
};

/**
 * Manually query balances for a wallet and fire the balance listener.
 *
 * The SDK's internal `onBalancesUpdate` callback uses `return promise` (without
 * `await`) inside a try-catch, so errors in `getAllBalancesAsSpendable` bypass
 * the catch and cause unhandled rejections – meaning our balance listener is
 * never called.  This helper provides a fallback that queries the wallet
 * directly and emits the event ourselves.
 */
const manualBalanceQuery = async (
  network: NetworkName,
  walletIds: string[],
): Promise<void> => {
  const chain = NETWORK_CONFIG[network].chain;

  for (const walletId of walletIds) {
    try {
      const wallet = walletForID(walletId);
      const txidVersion = TXIDVersion.V2_PoseidonMerkle;

      // ── Step 1: Check if the wallet has a UTXO merkletree for this chain ──
      const hasMerkletree = (wallet as any).hasUTXOMerkletree?.(txidVersion, chain);
      console.log('[RAILGUN] Manual balance query: hasMerkletree =', hasMerkletree);

      // ── Step 2: Directly query TXOs from the wallet's DB ──
      // This bypasses getTokenBalances() which can fail on local chains
      // due to the SDK's internal .filter() error during POI bucket resolution.
      let txos: any[] = [];
      try {
        txos = await (wallet as any).TXOs(txidVersion, chain);
        console.log('[RAILGUN] Manual balance query: TXOs count =', txos?.length ?? 0);
      } catch (txoErr) {
        console.warn('[RAILGUN] Manual balance query: TXOs() threw:', txoErr);
        // Fall through – try getTokenBalances as fallback
      }

      // ── Step 3: Build balances from TXOs manually if available ──
      if (txos && txos.length > 0) {
        // Manually compute token balances from TXOs (same logic as the engine)
        const tokenBalances: Record<string, { balance: bigint; utxos: any[]; tokenData: any }> = {};
        for (const txo of txos) {
          const tokenHash = txo.note?.tokenHash;
          if (!tokenHash) continue;
          if (!tokenBalances[tokenHash]) {
            tokenBalances[tokenHash] = {
              balance: BigInt(0),
              utxos: [],
              tokenData: txo.note.tokenData,
            };
          }
          const isSpent = txo.spendtxid !== false;
          if (isSpent) continue;
          tokenBalances[tokenHash].utxos.push(txo);
          tokenBalances[tokenHash].balance += txo.note.value;
        }

        const erc20Amounts = getSerializedERC20Balances(tokenBalances);
        console.log('[RAILGUN] Manual balance query (from TXOs): found', erc20Amounts.length, 'ERC20 token(s)');
        if (erc20Amounts.length > 0) {
          erc20Amounts.forEach((token, i) => {
            console.log(`[RAILGUN]   ERC20[${i}]: ${token.tokenAddress} = ${token.amount.toString()}`);
          });
        }

        const balancesEvent: RailgunBalancesEvent = {
          txidVersion,
          chain,
          erc20Amounts,
          nftAmounts: [],
          railgunWalletID: walletId,
          balanceBucket: RailgunWalletBalanceBucket.Spendable,
        };
        balanceCache.set(RailgunWalletBalanceBucket.Spendable, balancesEvent);
        balanceUpdateListener?.(balancesEvent);
        continue;
      }

      // ── Step 4: Fallback – try getTokenBalances() (may fail on local chains) ──
      console.log('[RAILGUN] Manual balance query: no TXOs found directly, trying getTokenBalances...');
      const tokenBalances = await (wallet as any).getTokenBalances(
        txidVersion,
        chain,
        false,
      );

      if (!tokenBalances || typeof tokenBalances !== 'object') {
        console.warn('[RAILGUN] Manual balance query: getTokenBalances returned', tokenBalances);
        continue;
      }

      const erc20Amounts = getSerializedERC20Balances(tokenBalances);
      console.log('[RAILGUN] Manual balance query: found', erc20Amounts.length, 'ERC20 token(s)');

      const balancesEvent: RailgunBalancesEvent = {
        txidVersion,
        chain,
        erc20Amounts,
        nftAmounts: [],
        railgunWalletID: walletId,
        balanceBucket: RailgunWalletBalanceBucket.Spendable,
      };

      balanceCache.set(RailgunWalletBalanceBucket.Spendable, balancesEvent);
      balanceUpdateListener?.(balancesEvent);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("Cannot read properties of undefined (reading 'filter')")) {
        console.warn(
          '[RAILGUN] Manual balance query: SDK .filter() error for wallet', walletId,
          '– UTXO scan may not have completed yet. The onBalancesUpdate callback should fire when ready.',
        );
      } else {
        console.warn('[RAILGUN] Manual balance query failed for wallet', walletId, err);
      }
    }
  }
};

/**
 * Trigger a manual balance refresh for the given wallets on the given network.
 *
 * @param network - The target network
 * @param walletIds - Array of RAILGUN wallet IDs to refresh
 */
export const triggerBalanceRefresh = async (
  network: NetworkName,
  walletIds: string[],
): Promise<void> => {
  const chain = NETWORK_CONFIG[network].chain;
  console.log('[RAILGUN] Refreshing balances on chain', chain, 'for wallets', walletIds);
  console.log('[RAILGUN] Note: SDK will call eth_blockNumber to determine latest block.');
  console.log('[RAILGUN] If chain has not advanced since last scan, no eth_getLogs calls are needed (expected behavior).');
  await refreshBalances(chain, walletIds);
  console.log('[RAILGUN] Balance refresh complete. If no new events found, balances remain unchanged.');

  // Fallback: if the SDK's internal callback didn't fire (known SDK bug for
  // dev chains), manually query balances and push them to the UI.
  await manualBalanceQuery(network, walletIds);
};

/**
 * Force a full rescan of UTXO merkletrees from block 0.
 * This clears the merkletree state and re-scans all blocks, which is useful
 * when the incremental scan missed events (e.g. shield happened before
 * the wallet was created, but after the first scan completed).
 *
 * @param network - The target network
 * @param walletIds - Array of RAILGUN wallet IDs to refresh
 */
export const triggerFullRescan = async (
  network: NetworkName,
  walletIds: string[],
): Promise<void> => {
  const chain = NETWORK_CONFIG[network].chain;
  console.log('[RAILGUN] ⚡ Starting FULL RESCAN of UTXO merkletrees on chain', chain);
  console.log('[RAILGUN] This will clear all merkletree data and re-scan from block 0.');
  try {
    await rescanFullUTXOMerkletreesAndWallets(chain, walletIds);
    console.log('[RAILGUN] ⚡ Full rescan complete.');
  } catch (err) {
    // The SDK may throw from internal async callbacks (floating promises)
    // for networks without graph support.  Log the error but don't re-throw
    // if it's a known benign SDK issue.
    const msg = err instanceof Error ? err.message : String(err);
    if (
      msg.includes("Cannot read properties of undefined (reading 'filter')") ||
      msg.includes('No Graph API hosted service for this network')
    ) {
      console.warn('[RAILGUN] ⚡ Full rescan completed with known SDK warning:', msg);
    } else {
      console.error('[RAILGUN] ⚡ Full rescan error:', err);
      throw err;
    }
  }

  // Fallback: manually query + emit balances after rescan
  await manualBalanceQuery(network, walletIds);
};

/**
 * Get the cached spendable balances.
 */
export const getSpendableBalances = (): RailgunBalancesEvent | undefined => {
  return balanceCache.get(RailgunWalletBalanceBucket.Spendable);
};

/**
 * Get all cached balances organized by bucket.
 */
export const getAllBalances = (): Map<RailgunWalletBalanceBucket, RailgunBalancesEvent> => {
  return new Map(balanceCache);
};
