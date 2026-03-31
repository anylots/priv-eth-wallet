/**
 * Balances panel: display private balance sync progress and token balances.
 */
import { useRailgun } from '@/contexts/RailgunContext';
import { RailgunWalletBalanceBucket } from '@railgun-community/shared-models';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import { Loader2, RefreshCw, RotateCcw, Coins, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { formatUnits } from 'ethers';
import { useTokenDecimals } from '@/hooks/useTokenDecimals';

/** Human-readable names for balance buckets */
const BUCKET_LABELS: Record<string, string> = {
  [RailgunWalletBalanceBucket.Spendable]: '🟢 Spendable',
  [RailgunWalletBalanceBucket.ShieldBlocked]: '🔴 Shield Blocked',
  [RailgunWalletBalanceBucket.ShieldPending]: '🟡 Shield Pending',
  [RailgunWalletBalanceBucket.ProofSubmitted]: '🔵 Proof Submitted',
  [RailgunWalletBalanceBucket.MissingInternalPOI]: '⚠️ Missing Internal POI',
  [RailgunWalletBalanceBucket.MissingExternalPOI]: '⚠️ Missing External POI',
  [RailgunWalletBalanceBucket.Spent]: '⚫ Spent',
};

export const BalancesPanel = () => {
  const { state, actions } = useRailgun();
  const [refreshing, setRefreshing] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  if (state.engineStatus !== 'ready') {
    return (
      <Card className="panel-card">
        <CardContent className="pt-6">
          <Alert>
            <AlertDescription>
              Please initialize the engine in the Settings tab first.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    );
  }

  if (!state.walletInfo) {
    return (
      <Card className="panel-card">
        <CardContent className="pt-6">
          <Alert>
            <AlertDescription>
              Please create or import a wallet in the Wallet tab first.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    );
  }

  const handleRefresh = async () => {
    setRefreshing(true);
    setLastError(null);
    try {
      await actions.refreshBalances();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Balance refresh error:', err);
      setLastError(msg);
    } finally {
      setRefreshing(false);
    }
  };

  const handleFullRescan = async () => {
    setRefreshing(true);
    setLastError(null);
    try {
      await actions.fullRescan();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Full rescan error:', err);
      setLastError(msg);
    } finally {
      setRefreshing(false);
    }
  };

  const syncPercent = Math.round(state.syncProgress * 100);
  const isSyncing = state.syncProgress > 0 && state.syncProgress < 1;

  return (
    <div className="space-y-4">
      {/* Sync Progress */}
      <Card className="panel-card">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5" />
                Merkle Tree Sync
              </CardTitle>
              <CardDescription>
                {isSyncing
                  ? `Syncing private balances... ${syncPercent}%`
                  : state.syncProgress >= 1
                  ? 'Sync complete'
                  : 'Not started'}
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleRefresh}
                disabled={refreshing}
                title="Incremental refresh: only scans new blocks since last sync"
              >
                {refreshing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                <span className="ml-1">Refresh</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleFullRescan}
                disabled={refreshing}
                title="Full rescan: clears merkletree and re-scans all blocks from 0"
              >
                {refreshing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RotateCcw className="h-4 w-4" />
                )}
                <span className="ml-1">Full Rescan</span>
              </Button>
            </div>
          </div>
        </CardHeader>
        {isSyncing && (
          <CardContent>
            <Progress value={syncPercent} className="h-2" />
            <p className="text-xs text-muted-foreground mt-1">{state.syncStatus}</p>
          </CardContent>
        )}
        {lastError && (
          <CardContent className="pt-0">
            <Alert>
              <AlertDescription className="text-xs">
                ⚠️ {lastError}
              </AlertDescription>
            </Alert>
          </CardContent>
        )}
      </Card>

      {/* Balance Display */}
      <Card className="panel-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Coins className="h-5 w-5" />
            Private Balances
          </CardTitle>
          <CardDescription>ERC-20 token balances in your RAILGUN wallet</CardDescription>
        </CardHeader>
        <CardContent>
          {state.balances.size === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No balances yet. Shield some tokens or wait for sync to complete.
            </p>
          ) : (
            <div className="space-y-4">
              {Array.from(state.balances.entries()).map(([bucket, event]) => {
                if (event.erc20Amounts.length === 0) return null;
                return (
                  <div key={bucket}>
                    <div className="flex items-center gap-2 mb-2">
                      <Badge variant="outline">{BUCKET_LABELS[bucket] ?? bucket}</Badge>
                    </div>
                    <div className="space-y-2">
                      {event.erc20Amounts.map((token, idx) => (
                        <TokenBalanceRow
                          key={`${token.tokenAddress}-${idx}`}
                          tokenAddress={token.tokenAddress}
                          amount={token.amount}
                          signer={state.publicWallet}
                        />
                      ))}
                    </div>
                    <Separator className="mt-3" />
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

/** Format a bigint token amount with given decimals */
function formatTokenAmount(amount: bigint, decimals: number = 18): string {
  try {
    const formatted = formatUnits(amount, decimals);
    // Show up to 6 decimal places
    const num = parseFloat(formatted);
    if (num === 0) return '0';
    if (num < 0.000001) return '<0.000001';
    return num.toFixed(6).replace(/\.?0+$/, '');
  } catch {
    return amount.toString();
  }
}

/** Individual token balance row that queries the on-chain decimals */
function TokenBalanceRow({
  tokenAddress,
  amount,
  signer,
}: {
  tokenAddress: string;
  amount: bigint;
  signer: import('ethers').Signer | undefined;
}) {
  const { decimals, loading } = useTokenDecimals(tokenAddress, signer);

  return (
    <div className="flex items-center justify-between rounded-2xl border border-white/45 bg-white/62 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]">
      <div className="flex-1 min-w-0">
        <p className="font-mono text-xs truncate">{tokenAddress}</p>
      </div>
      <p className="font-mono text-sm font-medium ml-4">
        {loading ? '...' : formatTokenAmount(amount, decimals)}
      </p>
    </div>
  );
}
