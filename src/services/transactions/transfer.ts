/**
 * Private ERC-20 transfers between RAILGUN wallets.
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
    gasEstimateForUnprovenTransfer,
    generateTransferProof,
    populateProvedTransfer,
} from '@railgun-community/wallet';
import { type HDNodeWallet, type Wallet } from 'ethers';
import { getGasDetailsForTransaction, getOriginalGasDetails } from './utils';

/**
 * Estimate gas for a private transfer (before proof generation).
 */
export const transferGasEstimate = async (
    encryptionKey: string,
    network: NetworkName,
    railgunWalletID: string,
    erc20AmountRecipients: RailgunERC20AmountRecipient[],
    wallet: Wallet | HDNodeWallet,
    memoText?: string,
): Promise<bigint> => {
    const sendWithPublicWallet = true;
    const originalGasDetails = await getOriginalGasDetails(network, sendWithPublicWallet, wallet);

    const { gasEstimate } = await gasEstimateForUnprovenTransfer(
        TXIDVersion.V2_PoseidonMerkle,
        network,
        railgunWalletID,
        encryptionKey,
        memoText,
        erc20AmountRecipients,
        [], // nftAmountRecipients
        originalGasDetails,
        undefined, // feeTokenDetails (no broadcaster)
        sendWithPublicWallet,
    );

    return gasEstimate;
};

/**
 * Generate the ZK proof for a private transfer.
 *
 * @param progressCallback - Called with proof progress (0-1)
 */
export const transferGenerateProof = async (
    encryptionKey: string,
    network: NetworkName,
    railgunWalletID: string,
    erc20AmountRecipients: RailgunERC20AmountRecipient[],
    overallBatchMinGasPrice: bigint,
    progressCallback: (progress: number) => void,
    memoText?: string,
): Promise<void> => {
    await generateTransferProof(
        TXIDVersion.V2_PoseidonMerkle,
        network,
        railgunWalletID,
        encryptionKey,
        true, // showSenderAddressToRecipient
        memoText,
        erc20AmountRecipients,
        [], // nftAmountRecipients
        undefined, // broadcasterFeeERC20AmountRecipient
        true, // sendWithPublicWallet
        overallBatchMinGasPrice,
        progressCallback,
    );
};

/**
 * Populate the proved transfer transaction for sending.
 */
export const transferPopulateTransaction = async (
    network: NetworkName,
    railgunWalletID: string,
    erc20AmountRecipients: RailgunERC20AmountRecipient[],
    overallBatchMinGasPrice: bigint,
    transactionGasDetails: TransactionGasDetails,
    memoText?: string,
) => {
    return populateProvedTransfer(
        TXIDVersion.V2_PoseidonMerkle,
        network,
        railgunWalletID,
        true, // showSenderAddressToRecipient
        memoText,
        erc20AmountRecipients,
        [], // nftAmountRecipients
        undefined, // broadcasterFeeERC20AmountRecipient
        true, // sendWithPublicWallet
        overallBatchMinGasPrice,
        transactionGasDetails,
    );
};

/**
 * Full private transfer flow: estimate gas → generate proof → populate → return tx.
 */
export const executeTransfer = async (
    network: NetworkName,
    railgunWalletID: string,
    encryptionKey: string,
    erc20AmountRecipients: RailgunERC20AmountRecipient[],
    wallet: Wallet | HDNodeWallet,
    progressCallback: (progress: number) => void,
    memoText?: string,
) => {
    // Step 1: Gas estimate
    console.log('[Transfer] memoText:', memoText);

    const gasEstimate = await transferGasEstimate(
        encryptionKey,
        network,
        railgunWalletID,
        erc20AmountRecipients,
        wallet,
        memoText,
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
    await transferGenerateProof(
        encryptionKey,
        network,
        railgunWalletID,
        erc20AmountRecipients,
        overallBatchMinGasPrice,
        progressCallback,
        memoText,
    );

    // Step 4: Populate transaction
    const populateResult = await transferPopulateTransaction(
        network,
        railgunWalletID,
        erc20AmountRecipients,
        overallBatchMinGasPrice,
        transactionGasDetails,
        memoText,
    );


    return { gasEstimate, transactionGasDetails, ...populateResult };
};
