/**
 * Custom hook to fetch ERC-20 token decimals via the on-chain decimals() call.
 * Returns { decimals, loading, error } and caches results by token address.
 */
import { useState, useEffect, useRef } from 'react';
import { Contract, isAddress, type Signer } from 'ethers';

const ERC20_DECIMALS_ABI = ['function decimals() view returns (uint8)'];

/** Module-level cache so repeated renders / forms don't re-fetch. */
const decimalsCache = new Map<string, number>();

export interface UseTokenDecimalsResult {
  /** Resolved decimals (defaults to 18 while loading or on error) */
  decimals: number;
  /** Whether a fetch is in progress */
  loading: boolean;
  /** Error message, if the call failed */
  error: string | undefined;
}

/**
 * Fetch the decimals for an ERC-20 token.
 *
 * @param tokenAddress - The ERC-20 contract address (or empty string)
 * @param signer       - An ethers Signer connected to a provider
 */
export function useTokenDecimals(
  tokenAddress: string,
  signer: Signer | undefined,
): UseTokenDecimalsResult {
  const [decimals, setDecimals] = useState<number>(18);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const abortRef = useRef(0); // simple counter to ignore stale results

  useEffect(() => {
    const normalised = tokenAddress.trim().toLowerCase();

    // Reset when address is empty or invalid
    if (!normalised || !isAddress(normalised) || !signer) {
      setDecimals(18);
      setLoading(false);
      setError(undefined);
      return;
    }

    // Return from cache immediately
    if (decimalsCache.has(normalised)) {
      setDecimals(decimalsCache.get(normalised)!);
      setLoading(false);
      setError(undefined);
      return;
    }

    const callId = ++abortRef.current;
    setLoading(true);
    setError(undefined);

    const contract = new Contract(normalised, ERC20_DECIMALS_ABI, signer);

    contract
      .decimals()
      .then((result: bigint) => {
        if (abortRef.current !== callId) return; // stale
        const d = Number(result);
        decimalsCache.set(normalised, d);
        setDecimals(d);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (abortRef.current !== callId) return;
        setError(err instanceof Error ? err.message : 'Failed to fetch decimals');
        setDecimals(18); // fallback
        setLoading(false);
      });
  }, [tokenAddress, signer]);

  return { decimals, loading, error };
}
