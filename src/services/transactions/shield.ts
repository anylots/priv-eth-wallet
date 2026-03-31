/**
 * Shield ERC-20 tokens into RAILGUN private balances.
 * Shield transactions are public (sent from a public wallet).
 */
import {
  NETWORK_CONFIG,
  type NetworkName,
  TXIDVersion,
  type RailgunERC20AmountRecipient,
} from '@railgun-community/shared-models';
import {
  gasEstimateForShield,
  populateShield,
} from '@railgun-community/wallet';
import { Contract, type HDNodeWallet, type Wallet } from 'ethers';
import { getShieldSignature, getGasDetailsForTransaction } from './utils';

/**
 * Estimate gas for a shield transaction.
 */
export const shieldGasEstimate = async (
  network: NetworkName,
  wallet: Wallet | HDNodeWallet,
  erc20AmountRecipients: RailgunERC20AmountRecipient[],
): Promise<bigint> => {
  const shieldPrivateKey = await getShieldSignature(wallet);
  const fromWalletAddress = wallet.address;

  const { gasEstimate } = await gasEstimateForShield(
    TXIDVersion.V2_PoseidonMerkle,
    network,
    shieldPrivateKey,
    erc20AmountRecipients,
    [], // nftAmountRecipients
    fromWalletAddress,
  );

  return gasEstimate;
};

/**
 * Approve tokens and populate a shield transaction, ready to send.
 *
 * @param network - Target network
 * @param wallet - Public wallet for signing and paying gas
 * @param erc20AmountRecipients - Tokens to shield with their RAILGUN recipient
 * @returns Populated transaction object
 */
export const populateShieldTransaction = async (
  network: NetworkName,
  wallet: Wallet | HDNodeWallet,
  erc20AmountRecipients: RailgunERC20AmountRecipient[],
) => {
  // Approve tokens to the RAILGUN proxy contract
  const spender = NETWORK_CONFIG[network].proxyContract;

  for (const amountRecipient of erc20AmountRecipients) {
    const contract = new Contract(
      amountRecipient.tokenAddress,
      [
        'function allowance(address owner, address spender) view returns (uint256)',
        'function approve(address spender, uint256 amount) external returns (bool)',
      ],
      wallet,
    );
    const allowance = await contract.allowance(wallet.address, spender);
    if (allowance >= amountRecipient.amount) {
      console.log('[Shield] Sufficient allowance already exists');
      continue;
    }
    console.log('[Shield] Approving token...');
    const tx = await contract.approve(spender, amountRecipient.amount);
    await tx.wait();
    console.log('[Shield] Token approved');
  }

  // Estimate gas
  const gasEstimate = await shieldGasEstimate(network, wallet, erc20AmountRecipients);

  // Get shield signature
  const shieldPrivateKey = await getShieldSignature(wallet);

  // Get gas details
  const gasDetails = await getGasDetailsForTransaction(
    network,
    gasEstimate,
    true, // sendWithPublicWallet
    wallet,
  );

  // Populate the shield transaction
  const { transaction, nullifiers } = await populateShield(
    TXIDVersion.V2_PoseidonMerkle,
    network,
    shieldPrivateKey,
    erc20AmountRecipients,
    [], // nftAmountRecipients
    gasDetails,
  );

  return { gasEstimate, gasDetails, transaction, nullifiers };
};
