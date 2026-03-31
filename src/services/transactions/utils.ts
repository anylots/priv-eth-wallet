/**
 * Transaction utility functions: gas estimation, shield signatures, serialization.
 */
import {
  EVMGasType,
  getEVMGasTypeForTransaction,
  type NetworkName,
  type RailgunERC20AmountRecipient,
  type TransactionGasDetails,
} from '@railgun-community/shared-models';
import { getShieldPrivateKeySignatureMessage } from '@railgun-community/wallet';
import { keccak256, type HDNodeWallet, type Wallet } from 'ethers';

/**
 * Generate the shield private key signature required for shield transactions.
 */
export const getShieldSignature = async (
  wallet: Wallet | HDNodeWallet,
): Promise<string> => {
  const shieldSignatureMessage = getShieldPrivateKeySignatureMessage();
  const shieldPrivateKey = keccak256(
    await wallet.signMessage(shieldSignatureMessage),
  );
  return shieldPrivateKey;
};

/**
 * Create a RailgunERC20AmountRecipient for use in transactions.
 */
export const serializeERC20Transfer = (
  tokenAddress: string,
  amount: bigint,
  recipientAddress: string,
): RailgunERC20AmountRecipient => {
  return { tokenAddress, amount, recipientAddress };
};

/**
 * Get gas details for a transaction by estimating fees from the network.
 *
 * @param network - Target network
 * @param gasEstimate - Estimated gas units
 * @param sendWithPublicWallet - Whether using public wallet (always true in this demo)
 * @param wallet - The ethers wallet for fee estimation
 */
export const getGasDetailsForTransaction = async (
  network: NetworkName,
  gasEstimate: bigint,
  sendWithPublicWallet: boolean,
  wallet: Wallet | HDNodeWallet,
): Promise<TransactionGasDetails> => {
  const evmGasType = getEVMGasTypeForTransaction(network, sendWithPublicWallet);

  // Populate a dummy tx to get current gas prices from the network
  const { maxFeePerGas, maxPriorityFeePerGas } = await wallet.populateTransaction({
    to: wallet.address,
    value: 1n,
  });

  switch (evmGasType) {
    case EVMGasType.Type0:
    case EVMGasType.Type1:
      return {
        evmGasType,
        gasEstimate,
        gasPrice: BigInt(maxFeePerGas?.valueOf() ?? 0),
      };
    case EVMGasType.Type2:
      return {
        evmGasType,
        gasEstimate,
        maxFeePerGas: BigInt(maxFeePerGas?.valueOf() ?? 0),
        maxPriorityFeePerGas: BigInt(maxPriorityFeePerGas?.valueOf() ?? 0),
      };
    default:
      throw new Error(`Unsupported EVMGasType: ${evmGasType as unknown as string}`);
  }
};

/**
 * Get "original" gas details (with zero gas estimate) for unproven transactions.
 * Used as placeholder gas details during proof generation.
 */
export const getOriginalGasDetails = async (
  network: NetworkName,
  sendWithPublicWallet: boolean,
  wallet: Wallet | HDNodeWallet,
): Promise<TransactionGasDetails> => {
  return getGasDetailsForTransaction(network, 0n, sendWithPublicWallet, wallet);
};
