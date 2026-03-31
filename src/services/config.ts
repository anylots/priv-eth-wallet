/**
 * Network configuration management for Privacy ETH Wallet.
 * Supports custom RPC URLs, network selection, and contract address overrides.
 */
import {
  NETWORK_CONFIG,
  NetworkName,
  RailgunProxyContract,
  RelayAdaptContract,
  RailgunProxyDeploymentBlock,
  BaseTokenWrappedAddress,
  RailgunPoseidonMerkleAccumulatorV3Contract,
  RailgunPoseidonMerkleVerifierV3Contract,
  RailgunTokenVaultV3Contract,

} from '@railgun-community/shared-models';

/**
 * The Dev network reuses `NetworkName.Hardhat` internally but allows
 * full user-specified contract addresses, overriding the hardcoded defaults.
 */
export const DEV_NETWORK = NetworkName.Hardhat;

/** Supported networks for the Demo wallet */
export const SUPPORTED_NETWORKS: { name: string; value: NetworkName }[] = [
  { name: 'Ethereum', value: NetworkName.Ethereum },
  { name: 'Polygon', value: NetworkName.Polygon },
  { name: 'Arbitrum', value: NetworkName.Arbitrum },
  { name: 'BNB Chain', value: NetworkName.BNBChain },
  { name: 'Dev (Custom Contracts)', value: NetworkName.Hardhat },
];

/** Default PPOI aggregator node for testing (disabled for dev demo) */
export const DEFAULT_POI_NODE = '';

/**
 * Optional contract address overrides.
 * When set, these values will be patched into NETWORK_CONFIG **and** all
 * individual lookup maps at runtime before the RAILGUN engine is initialized.
 */
export interface ContractOverrides {
  /** Override the EVM chain ID (useful for custom local chains) */
  chainId?: number;
  /** Override the main RAILGUN proxy contract (used for shield/unshield approvals) */
  proxyContract?: string;
  /** Override the relay-adapt contract */
  relayAdaptContract?: string;
  /** Override the deployment block (scan start block) */
  deploymentBlock?: number;
  /** Override the Poseidon Merkle Accumulator V3 contract */
  poseidonMerkleAccumulatorV3Contract?: string;
  /** Override the Poseidon Merkle Verifier V3 contract */
  poseidonMerkleVerifierV3Contract?: string;
  /** Override the Token Vault V3 contract */
  tokenVaultV3Contract?: string;
  /** Override the wrapped base token address (e.g. WETH) */
  baseTokenWrappedAddress?: string;
}

/** Application configuration persisted in localStorage */
export interface AppConfig {
  network: NetworkName;
  rpcUrl: string;
  poiNodeUrls: string[];
  /** Optional per-network contract address overrides */
  contractOverrides?: ContractOverrides;
}

const CONFIG_STORAGE_KEY = 'railgun-demo-config';

/** Default config values */
export const DEFAULT_CONFIG: AppConfig = {
  network: NetworkName.Hardhat,
  rpcUrl: 'http://127.0.0.1:8545',
  poiNodeUrls: [],   // Empty: PPOI disabled for dev demo
  contractOverrides: {
    chainId: 31337,
    proxyContract: '0x0000000000000000000000000000000000000a16',
    deploymentBlock: 1,
  },
};

/** Load configuration from localStorage, with defaults */
export const loadConfig = (): AppConfig => {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppConfig>;
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        // Deep-merge contractOverrides so individual default fields are preserved
        contractOverrides: {
          ...DEFAULT_CONFIG.contractOverrides,
          ...(parsed.contractOverrides ?? {}),
        },
      };
    }
  } catch {
    // Ignore parse errors
  }
  return { ...DEFAULT_CONFIG };
};

/** Save configuration to localStorage */
export const saveConfig = (config: AppConfig): void => {
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
};

/** Get the chain info for the configured network */
export const getChainForNetwork = (network: NetworkName) => {
  return NETWORK_CONFIG[network].chain;
};

/** Get the wrapped base token address for a network */
export const getBaseTokenForNetwork = (network: NetworkName) => {
  return NETWORK_CONFIG[network].baseToken.wrappedAddress;
};

/** Get deployment block for a network (used for wallet creation) */
export const getDeploymentBlock = (network: NetworkName) => {
  return NETWORK_CONFIG[network].deploymentBlock;
};

/** Get proxy contract address for a network (used for token approvals) */
export const getProxyContract = (network: NetworkName) => {
  return NETWORK_CONFIG[network].proxyContract;
};

/**
 * Apply contract address overrides to NETWORK_CONFIG **and** all individual
 * lookup maps exported by `@railgun-community/shared-models`.
 *
 * The SDK may read contract addresses from either `NETWORK_CONFIG[network]`
 * or from the individual lookup maps (`RailgunProxyContract`, etc.).
 * We patch **both** to guarantee the overrides take effect.
 *
 * Additionally, for the dev demo, we **delete** the `poi` field from the
 * network config so that PPOI is never required and all balances are returned
 * as `Spendable`.
 *
 * Call this **before** `startRailgunEngine()` / `loadProvider()`.
 */
export const applyContractOverrides = (
  network: NetworkName,
  overrides?: ContractOverrides,
): void => {
  const cfg = NETWORK_CONFIG[network];
  if (!cfg) {
    console.warn(`[Config] Unknown network "${network}", skipping overrides`);
    return;
  }

  // ── Disable PPOI for dev demo ──────────────────────────────────────────
  // Removing the `poi` field causes `POIRequired.isRequiredForNetwork()` to
  // return false, so all scanned balances are emitted as `Spendable`.
  if ('poi' in cfg) {
    console.log(`[Config] Removing POI config for ${network} (dev demo mode)`);
    delete (cfg as Record<string, unknown>)['poi'];
  }

  // ── Disable V3 for dev chain ───────────────────────────────────────────
  // priv-eth only has a single precompile (SmartWallet at 0x111161) and does
  // not deploy separate V3 Poseidon Merkle Accumulator / Verifier contracts.
  // Setting supportsV3=false prevents the engine from trying to scan V3
  // merkle trees and validating roots against a non-existent V3 contract.
  if (network === DEV_NETWORK && cfg.supportsV3) {
    console.log(`[Config] Disabling V3 for ${network} (dev chain only has V2 precompile)`);
    (cfg as Record<string, unknown>)['supportsV3'] = false;
  }

  if (!overrides) return;

  if (overrides.chainId !== undefined && overrides.chainId > 0) {
    console.log(`[Config] Overriding chain.id for ${network}: ${overrides.chainId}`);
    cfg.chain = { ...cfg.chain, id: overrides.chainId };
  }

  if (overrides.proxyContract) {
    console.log(`[Config] Overriding proxyContract for ${network}: ${overrides.proxyContract}`);
    cfg.proxyContract = overrides.proxyContract;
    RailgunProxyContract[network] = overrides.proxyContract;
  }

  if (overrides.relayAdaptContract) {
    console.log(`[Config] Overriding relayAdaptContract for ${network}: ${overrides.relayAdaptContract}`);
    cfg.relayAdaptContract = overrides.relayAdaptContract;
    RelayAdaptContract[network] = overrides.relayAdaptContract;
  }

  if (overrides.deploymentBlock !== undefined && overrides.deploymentBlock >= 0) {
    console.log(`[Config] Overriding deploymentBlock for ${network}: ${overrides.deploymentBlock}`);
    cfg.deploymentBlock = overrides.deploymentBlock;
    RailgunProxyDeploymentBlock[network] = overrides.deploymentBlock;
  }

  if (overrides.poseidonMerkleAccumulatorV3Contract) {
    console.log(`[Config] Overriding poseidonMerkleAccumulatorV3Contract for ${network}: ${overrides.poseidonMerkleAccumulatorV3Contract}`);
    cfg.poseidonMerkleAccumulatorV3Contract = overrides.poseidonMerkleAccumulatorV3Contract;
    RailgunPoseidonMerkleAccumulatorV3Contract[network] = overrides.poseidonMerkleAccumulatorV3Contract;
  }

  if (overrides.poseidonMerkleVerifierV3Contract) {
    console.log(`[Config] Overriding poseidonMerkleVerifierV3Contract for ${network}: ${overrides.poseidonMerkleVerifierV3Contract}`);
    cfg.poseidonMerkleVerifierV3Contract = overrides.poseidonMerkleVerifierV3Contract;
    RailgunPoseidonMerkleVerifierV3Contract[network] = overrides.poseidonMerkleVerifierV3Contract;
  }

  if (overrides.tokenVaultV3Contract) {
    console.log(`[Config] Overriding tokenVaultV3Contract for ${network}: ${overrides.tokenVaultV3Contract}`);
    cfg.tokenVaultV3Contract = overrides.tokenVaultV3Contract;
    RailgunTokenVaultV3Contract[network] = overrides.tokenVaultV3Contract;
  }

  if (overrides.baseTokenWrappedAddress) {
    console.log(`[Config] Overriding baseToken.wrappedAddress for ${network}: ${overrides.baseTokenWrappedAddress}`);
    cfg.baseToken = { ...cfg.baseToken, wrappedAddress: overrides.baseTokenWrappedAddress };
    BaseTokenWrappedAddress[network] = overrides.baseTokenWrappedAddress;
  }

  // Log the final effective config for debugging
  console.log(`[Config] Final NETWORK_CONFIG[${network}]:`, {
    chainId: cfg.chain.id,
    proxyContract: cfg.proxyContract,
    relayAdaptContract: cfg.relayAdaptContract,
    deploymentBlock: cfg.deploymentBlock,
    poseidonMerkleAccumulatorV3Contract: cfg.poseidonMerkleAccumulatorV3Contract,
    poseidonMerkleVerifierV3Contract: cfg.poseidonMerkleVerifierV3Contract,
    tokenVaultV3Contract: cfg.tokenVaultV3Contract,
    baseTokenWrappedAddress: cfg.baseToken.wrappedAddress,
  });
};

/**
 * Read the current (possibly overridden) contract addresses for display.
 */
export const getCurrentContracts = (network: NetworkName) => {
  const cfg = NETWORK_CONFIG[network];
  return {
    chainId: cfg.chain.id,
    proxyContract: cfg.proxyContract,
    relayAdaptContract: cfg.relayAdaptContract,
    deploymentBlock: cfg.deploymentBlock,
    poseidonMerkleAccumulatorV3Contract: cfg.poseidonMerkleAccumulatorV3Contract,
    poseidonMerkleVerifierV3Contract: cfg.poseidonMerkleVerifierV3Contract,
    tokenVaultV3Contract: cfg.tokenVaultV3Contract,
    baseTokenWrappedAddress: cfg.baseToken.wrappedAddress,
  };
};
