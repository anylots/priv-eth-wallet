/**
 * RAILGUN Privacy Engine initialization for Web environment.
 * Orchestrates database, artifact store, prover, provider, and callbacks.
 *
 * NOTE: The RAILGUN SDK internally uses fire-and-forget promises
 * (floating promises) for background operations like GraphQL mesh sync
 * and TXID merkletree updates. On dev/custom chains without graph
 * support, these can produce unhandled rejections such as
 * "Cannot read properties of undefined (reading 'filter')".
 * We install a global handler to suppress known SDK-internal errors.
 */

// ── BigInt JSON serialization polyfill ──────────────────────────────────
// The RAILGUN engine's ecies.js calls JSON.stringify() on objects that
// contain BigInt values (e.g. when encrypting sender address / memo data
// during transfer proof generation).  Native JSON.stringify throws
// "Do not know how to serialize a BigInt".  This polyfill makes BigInt
// automatically convert to a decimal string during serialization.
// Must be installed before any engine code runs.
Object.defineProperty(BigInt.prototype, 'toJSON', {
  value: function (this: bigint) {
    return this.toString();
  },
  writable: true,
  configurable: true,
});

import {
  startRailgunEngine,
  stopRailgunEngine,
  loadProvider,
  setLoggers,
  getProver,
  type SnarkJSGroth16,
} from '@railgun-community/wallet';
import {
  type FallbackProviderJsonConfig,
  type NetworkName,
  type POIList,
  NETWORK_CONFIG,
} from '@railgun-community/shared-models';
import {
  POI,
  POINodeInterface,
  RailgunEngine,
} from '@railgun-community/engine';
import { groth16 } from 'snarkjs';
import { ethers } from 'ethers';
import { createWebDatabase } from './database';
import { createArtifactStore } from './artifacts';
import { DEV_NETWORK, type AppConfig } from './config';

// ── No-op POI node interface for dev/local chains ───────────────────────
// When poiNodeURLs is undefined we skip WalletPOI.init(), but the engine's
// TransactionBatch still calls POI.getSpendableBalanceBuckets() →
// POI.isRequiredForChain() → nodeInterface.isRequired() which crashes if
// nodeInterface was never set.  We fix this by manually calling POI.init()
// with a no-op implementation that always returns "not required".
class NoOpPOINodeInterface extends POINodeInterface {
  isActive(): boolean { return false; }
  async isRequired(): Promise<boolean> { return false; }
  async getPOIsPerList(): Promise<Record<string, never>> { return {}; }
  async getPOIMerkleProofs(): Promise<never[]> { return []; }
  async validatePOIMerkleroots(): Promise<boolean> { return true; }
  async submitPOI(): Promise<void> { /* no-op */ }
  async submitLegacyTransactProofs(): Promise<void> { /* no-op */ }
}

// ── Global handler for SDK floating-promise rejections ──────────────────
// The RAILGUN wallet SDK fires several async callbacks without awaiting
// them (marked "// eslint-disable-next-line @typescript-eslint/no-floating-promises"
// in the SDK source).  On networks without full graph support (e.g. Hardhat /
// custom dev chains) these can produce:
//   TypeError: Cannot read properties of undefined (reading 'filter')
// because the GraphQL mesh config has no `sources` for unknown networks.
//
// Since the main scan still completes successfully, we catch & log these
// as warnings instead of letting them appear as uncaught errors.
let _rejectionHandlerInstalled = false;
const installSdkRejectionHandler = () => {
  if (_rejectionHandlerInstalled) return;
  _rejectionHandlerInstalled = true;
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg = reason instanceof Error ? reason.message : String(reason);
    // Recognise known SDK-internal floating-promise errors
    if (
      msg.includes("Cannot read properties of undefined (reading 'filter')") ||
      msg.includes('No Graph API hosted service for this network') ||
      msg.includes("can't generate schema")
    ) {
      event.preventDefault();   // suppress uncaught-error noise in console
      console.warn('[RAILGUN SDK – suppressed]', msg);
    }
  });
};

/**
 * Initialize the RAILGUN Engine with Web-compatible storage.
 *
 * @param config - Application configuration (network, rpcUrl, poiNodeUrls)
 * @returns Promise that resolves when engine is ready
 */
export const initializeEngine = async (config: AppConfig): Promise<void> => {
  // Install handler for SDK-internal floating-promise rejections
  installSdkRejectionHandler();

  // Wallet source name (max 16 chars, lowercase)
  const walletSource = 'railgun demo';

  // Create a LevelDB-compatible database using IndexedDB (level-js)
  const db = createWebDatabase('railgun-engine-db');

  // Create artifact store backed by IndexedDB
  const artifactStore = createArtifactStore('railgun-artifacts');

  // Browser uses WASM artifacts, not native
  const useNativeArtifacts = false;

  // We want full merkletree scans for private balances
  const skipMerkletreeScans = false;

  // PPOI nodes – pass undefined to completely disable POI for dev demo.
  // Passing an empty array [] would still trigger WalletPOI.init() because
  // isDefined([]) === true, which leads to POST requests to "undefined" URLs.
  // Hardcoded to undefined regardless of config to prevent stale localStorage
  // values from re-enabling POI.
  const poiNodeURLs: string[] | undefined = undefined;

  const customPOILists: POIList[] = [];

  const shouldDebug = true;
  const verboseScanLogging = false;

  // Start the engine
  await startRailgunEngine(
    walletSource,
    db,
    shouldDebug,
    artifactStore,
    useNativeArtifacts,
    skipMerkletreeScans,
    poiNodeURLs,
    customPOILists,
    verboseScanLogging,
  );

  // ── Ensure POI.nodeInterface is always initialized ──────────────────
  // When poiNodeURLs is undefined the SDK skips WalletPOI.init(), leaving
  // POI.nodeInterface = undefined.  The engine's TransactionBatch still
  // calls POI.getSpendableBalanceBuckets() during transfers, which crashes
  // with "Cannot read properties of undefined (reading 'isRequired')".
  // Manually initialising POI with a no-op interface that always returns
  // false for isRequired fixes this and makes all balance buckets spendable.
  POI.init([], new NoOpPOINodeInterface());
  console.log('[Engine] Initialized POI with no-op node interface (POI disabled)');

  // Set up debug loggers
  setLoggers(
    (msg: string) => console.log(`[RAILGUN Engine] ${msg}`),
    (err: string) => console.error(`[RAILGUN Engine Error]`+ err),
  );

  // Set up Groth16 prover (snarkjs for browser)
  // Type cast needed due to minor snarkjs / SDK type mismatches
  getProver().setSnarkJSGroth16(groth16 as unknown as SnarkJSGroth16);
};

/**
 * Load an RPC provider for the configured network.
 *
 * @param network - The network to connect to
 * @param rpcUrl - The RPC provider URL
 */
export const loadEngineProvider = async (
  network: NetworkName,
  rpcUrl: string,
): Promise<void> => {
  const chainId = NETWORK_CONFIG[network].chain.id;

  const providerConfig: FallbackProviderJsonConfig = {
    chainId,
    providers: [
      {
        provider: rpcUrl,
        priority: 1,
        weight: 2,
        maxLogsPerBatch: 1,
      },
    ],
  };

  const pollingInterval = 1000 * 60 * 5; // 5 minutes

  await loadProvider(providerConfig, network, pollingInterval);
};

/**
 * Patch the RAILGUN engine's merkle root validator for the dev chain.
 *
 * On the priv-eth dev chain the precompile contract's `rootHistory` mapping
 * may not be compatible with the root computed by the JS engine (different
 * Poseidon hash implementation or uninitialized state).  This causes every
 * `insertLeaves` call to throw "Cannot insert leaves. Invalid merkle root."
 * which is then wrapped as "Failed to process merkletree write queue".
 *
 * For the dev demo we bypass the on-chain root validation entirely by
 * monkey-patching `RailgunEngine.validateMerkleroot` to always return `true`.
 * This is safe for a local dev chain where we control all transactions.
 *
 * IMPORTANT: Only call this for dev/local chains – never for mainnet.
 */
export const patchDevChainMerklerootValidator = (): void => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const engine = RailgunEngine as unknown as Record<string, unknown>;
  if (typeof engine['validateMerkleroot'] === 'function') {
    engine['validateMerkleroot'] = async (
      _txidVersion: unknown,
      _chain: unknown,
      _tree: unknown,
      _index: unknown,
      _merkleroot: unknown,
    ): Promise<boolean> => {
      // Always accept any merkle root on the dev chain.
      return true;
    };
    console.log('[Engine] Patched RailgunEngine.validateMerkleroot → always true (dev chain)');
  }
};

/**
 * Gracefully stop the RAILGUN engine.
 */
export const shutdownEngine = async (): Promise<void> => {
  await stopRailgunEngine();
};

/**
 * Initialize the on-chain precompile contract for the dev chain.
 *
 * The priv-eth dev chain uses a stateful precompile at the proxy contract
 * address. Its `initialize()` function (selector `0x8129fc1c`) must be called
 * once before the RAILGUN engine can validate merkle roots.
 *
 * This sends a real transaction to the precompile so that:
 *  - The Merkle Tree zeros / filledSubTrees are populated
 *  - The initial empty-tree root is written into `rootHistory`
 *
 * The function is idempotent – the precompile's `initialize_once()` checks
 * an `initialized` flag and returns immediately if already initialized.
 *
 * @param rpcUrl   - RPC endpoint of the dev chain
 * @param proxyContract - Address of the precompile (e.g. 0x…111161)
 */
export const initializeDevPrecompile = async (
  rpcUrl: string,
  proxyContract: string,
): Promise<void> => {
  console.log(`[Engine] Sending initialize() tx to precompile ${proxyContract} …`);

  // Use the first Hardhat test account
  // Mnemonic: test test test test test test test test test test test junk
  // Account 0: 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
  const HARDHAT_PRIVATE_KEY =
    '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';

  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const signer = new ethers.Wallet(HARDHAT_PRIVATE_KEY, provider);

  // ABI-encoded calldata for `initialize()` — selector only, no params
  const initializeSelector = '0x8129fc1c';

  const tx = await signer.sendTransaction({
    to: proxyContract,
    data: initializeSelector,
    gasLimit: 5_000_000,
  });

  console.log(`[Engine] initialize() tx sent: ${tx.hash}`);
  const receipt = await tx.wait();
  console.log(`[Engine] initialize() confirmed in block ${receipt?.blockNumber}`);
};

/**
 * Automatically initialize the dev-chain precompile if using the Dev network.
 * Should be called after `loadEngineProvider()` and before wallet creation /
 * balance scanning.
 */
export const maybeInitDevChain = async (config: AppConfig): Promise<void> => {
  if (config.network !== DEV_NETWORK) return;

  const proxyAddress =
    config.contractOverrides?.proxyContract ??
    NETWORK_CONFIG[DEV_NETWORK].proxyContract;

  if (!proxyAddress) {
    console.warn('[Engine] No proxy contract configured for dev chain, skipping initialize');
    return;
  }

  try {
    await initializeDevPrecompile(config.rpcUrl, proxyAddress);
  } catch (err) {
    // Non-fatal: if already initialized, the tx succeeds silently (idempotent).
    // If the chain is unreachable, the engine will fail later anyway.
    console.warn('[Engine] Dev precompile initialize failed (may already be initialized):', err);
  }
};
