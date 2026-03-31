/**
 * Custom hook to fetch ERC-20 token balance via the on-chain balanceOf() call.
 * Returns { balance, loading, error } for the connected wallet.
 */
import { useState, useEffect, useRef } from 'react';
import { Contract, isAddress, formatUnits, type Signer } from 'ethers';

const ERC20_BALANCE_ABI = [
  'function balanceOf(address owner) view returns (uint256)',
];

export interface UseTokenBalanceResult {
  /** Raw balance as bigint (0n while loading or on error) */
  balance: bigint;
  /** Human-readable formatted balance */
  formatted: string;
  /** Whether a fetch is in progress */
  loading: boolean;
  /** Error message, if the call failed */
  error: string | undefined;
}

/**
 * Fetch the ERC-20 balance of the connected signer for the given token.
 *
 * @param tokenAddress - The ERC-20 contract address (or empty string)
 * @param signer       - An ethers Signer connected to a provider
 * @param decimals     - Token decimals for formatting (default 18)
 */
export function useTokenBalance(
  tokenAddress: string,
  signer: Signer | undefined,
  decimals: number = 18,
): UseTokenBalanceResult {
  const [balance, setBalance] = useState<bigint>(0n);
  const [formatted, setFormatted] = useState<string>('0');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const abortRef = useRef(0);

  useEffect(() => {
    const normalised = tokenAddress.trim().toLowerCase();

    if (!normalised || !isAddress(normalised) || !signer) {
      setBalance(0n);
      setFormatted('0');
      setLoading(false);
      setError(undefined);
      return;
    }

    const callId = ++abortRef.current;
    setLoading(true);
    setError(undefined);

    (async () => {
      try {
        const walletAddress = await signer.getAddress();
        const contract = new Contract(normalised, ERC20_BALANCE_ABI, signer);
        const raw: bigint = await contract.balanceOf(walletAddress);

        if (abortRef.current !== callId) return;

        setBalance(raw);
        setFormatted(formatBalance(raw, decimals));
        setLoading(false);
      } catch (err) {
        if (abortRef.current !== callId) return;
        setError(err instanceof Error ? err.message : 'Failed to fetch balance');
        setBalance(0n);
        setFormatted('0');
        setLoading(false);
      }
    })();
  }, [tokenAddress, signer, decimals]);

  return { balance, formatted, loading, error };
}

/** Format a bigint balance to a human-readable string */
function formatBalance(amount: bigint, decimals: number): string {
  try {
    const str = formatUnits(amount, decimals);
    const num = parseFloat(str);
    if (num === 0) return '0';
    if (num < 0.000001) return '<0.000001';
    return num.toFixed(6).replace(/\.?0+$/, '');
  } catch {
    return amount.toString();
  }
}
