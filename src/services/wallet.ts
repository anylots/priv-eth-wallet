/**
 * RAILGUN Wallet management: create, import, and load wallets.
 */
import {
  type NetworkName,
  NETWORK_CONFIG,
  type RailgunWalletInfo,
} from '@railgun-community/shared-models';
import {
  createRailgunWallet,
  loadWalletByID,
} from '@railgun-community/wallet';
import { Mnemonic, randomBytes, JsonRpcProvider, Wallet, type HDNodeWallet } from 'ethers';
import { getOrCreateEncryptionKey } from './encryption';

const WALLET_ID_KEY = 'railgun-wallet-id';

/**
 * Generate a new 12-word mnemonic phrase.
 */
export const createMnemonic = (): string => {
  return Mnemonic.fromEntropy(randomBytes(16)).phrase.trim();
};

/**
 * Create a new RAILGUN private wallet from a mnemonic.
 *
 * @param mnemonic - 12 or 24 word mnemonic phrase
 * @param network - Target network for deployment block optimization
 * @returns Wallet info including railgunAddress and id
 */
export const createPrivateWallet = async (
  mnemonic: string,
  network: NetworkName,
): Promise<RailgunWalletInfo> => {
  const encryptionKey = getOrCreateEncryptionKey();

  const { deploymentBlock } = NETWORK_CONFIG[network];
  const creationBlockMap = {
    [network]: deploymentBlock,
  };

  const railgunWalletInfo = await createRailgunWallet(
    encryptionKey,
    mnemonic,
    creationBlockMap,
  );

  // Load the wallet to ensure it's fully initialized
  const walletInfo = await loadWalletByID(
    encryptionKey,
    railgunWalletInfo.id,
    false, // not a view-only wallet
  );

  // Persist wallet ID for auto-loading on next launch
  localStorage.setItem(WALLET_ID_KEY, walletInfo.id);

  return walletInfo;
};

/**
 * Load an existing RAILGUN wallet from the local DB by its stored ID.
 *
 * @returns Wallet info, or null if no stored wallet ID found
 */
export const loadStoredWallet = async (): Promise<RailgunWalletInfo | null> => {
  const walletId = localStorage.getItem(WALLET_ID_KEY);
  if (!walletId) return null;

  const encryptionKey = getOrCreateEncryptionKey();
  const walletInfo = await loadWalletByID(encryptionKey, walletId, false);
  return walletInfo;
};

/**
 * Get the stored wallet ID (if any).
 */
export const getStoredWalletId = (): string | null => {
  return localStorage.getItem(WALLET_ID_KEY);
};

/**
 * Clear the stored wallet ID (for "logout" or "reset").
 */
export const clearStoredWallet = (): void => {
  localStorage.removeItem(WALLET_ID_KEY);
};

/**
 * Create an ethers.js wallet from a mnemonic, connected to the given RPC.
 * This public wallet is used for signing transactions and paying gas.
 *
 * @param mnemonic - The mnemonic phrase
 * @param rpcUrl - The RPC provider URL
 * @returns Connected ethers HDNodeWallet instance
 */
export const createEthersWallet = (
  mnemonic: string,
  rpcUrl: string,
): HDNodeWallet => {
  const provider = new JsonRpcProvider(rpcUrl);
  return Wallet.fromPhrase(mnemonic, provider);
};
