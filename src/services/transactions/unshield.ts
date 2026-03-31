/**
 * Unshield ERC-20 tokens from RAILGUN private balances to a public wallet.
 * Requires proof generation before populating the transaction.
 */
import {
  type NetworkName,
  TXIDVersion,
  type RailgunERC20AmountRecipient,
  type TransactionGasDetails,
  calculateGasPrice,
} from '@railgun-community/shared-models';
import {
  gasEstimateForUnprovenUnshield,
  generateUnshieldProof,
  populateProvedUnshield,
} from '@railgun-community/wallet';
import { type HDNodeWallet, type Wallet } from 'ethers';
import { getGasDetailsForTransaction, getOriginalGasDetails } from './utils';

/**
 * Estimate gas for an unshield transaction (before proof generation).
 */
export const unshieldGasEstimate = async (
  network: NetworkName,
  railgunWalletID: string,
  encryptionKey: string,
  erc20AmountRecipients: RailgunERC20AmountRecipient[],
  wallet: Wallet | HDNodeWallet,
): Promise<bigint> => {
  const sendWithPublicWallet = true;
  const originalGasDetails = await getOriginalGasDetails(network, sendWithPublicWallet, wallet);

  const { gasEstimate } = await gasEstimateForUnprovenUnshield(
    TXIDVersion.V2_PoseidonMerkle,
    network,
    railgunWalletID,
    encryptionKey,
    erc20AmountRecipients,
    [], // nftAmountRecipients
    originalGasDetails,
    undefined, // feeTokenDetails (no broadcaster)
    sendWithPublicWallet,
  );

  return gasEstimate;
};

/**
 * Generate the ZK proof for an unshield transaction.
 *
 * @param progressCallback - Called with proof progress (0-1)
 */
export const unshieldGenerateProof = async (
  encryptionKey: string,
  network: NetworkName,
  railgunWalletID: string,
  erc20AmountRecipients: RailgunERC20AmountRecipient[],
  overallBatchMinGasPrice: bigint,
  progressCallback: (progress: number) => void,
): Promise<void> => {
  await generateUnshieldProof(
    TXIDVersion.V2_PoseidonMerkle,
    network,
    railgunWalletID,
    encryptionKey,
    erc20AmountRecipients,
    [], // nftAmountRecipients
    undefined, // broadcasterFeeERC20AmountRecipient
    true, // sendWithPublicWallet
    overallBatchMinGasPrice,
    progressCallback,
  );
};

/**
 * Populate the proved unshield transaction for sending.
 */
export const unshieldPopulateTransaction = async (
  network: NetworkName,
  railgunWalletID: string,
  erc20AmountRecipients: RailgunERC20AmountRecipient[],
  overallBatchMinGasPrice: bigint,
  transactionGasDetails: TransactionGasDetails,
) => {
  return populateProvedUnshield(
    TXIDVersion.V2_PoseidonMerkle,
    network,
    railgunWalletID,
    erc20AmountRecipients,
    [], // nftAmountRecipients
    undefined, // broadcasterFeeERC20AmountRecipient
    true, // sendWithPublicWallet
    overallBatchMinGasPrice,
    transactionGasDetails,
  );
};

/**
 * Full unshield flow: estimate gas → generate proof → populate → return tx.
 */
export const executeUnshield = async (
  network: NetworkName,
  railgunWalletID: string,
  encryptionKey: string,
  erc20AmountRecipients: RailgunERC20AmountRecipient[],
  wallet: Wallet | HDNodeWallet,
  progressCallback: (progress: number) => void,
) => {
  // Step 1: Gas estimate
  const gasEstimate = await unshieldGasEstimate(
    network,
    railgunWalletID,
    encryptionKey,
    erc20AmountRecipients,
    wallet,
  );

  // Step 2: Get transaction gas details
  const transactionGasDetails = await getGasDetailsForTransaction(
    network,
    gasEstimate,
    true,
    wallet,
  );

  const overallBatchMinGasPrice = calculateGasPrice(transactionGasDetails);

  // Step 3: Generate proof
  await unshieldGenerateProof(
    encryptionKey,
    network,
    railgunWalletID,
    erc20AmountRecipients,
    overallBatchMinGasPrice,
    progressCallback,
  );

  // Step 4: Populate transaction
  const populateResult = await unshieldPopulateTransaction(
    network,
    railgunWalletID,
    erc20AmountRecipients,
    overallBatchMinGasPrice,
    transactionGasDetails,
  );

  return { gasEstimate, transactionGasDetails, ...populateResult };
};
