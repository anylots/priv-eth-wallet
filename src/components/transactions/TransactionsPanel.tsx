/**
 * Transactions panel: Shield / Unshield / Private Transfer sub-tabs.
 */
import { useState, useMemo } from 'react';
import { useRailgun } from '@/contexts/RailgunContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Loader2, ShieldPlus, ShieldMinus, ArrowRightLeft, CheckCircle2, ExternalLink, Wallet } from 'lucide-react';
import { parseUnits, formatUnits, isAddress } from 'ethers';
import { RailgunWalletBalanceBucket } from '@railgun-community/shared-models';
import { populateShieldTransaction } from '@/services/transactions/shield';
import { executeUnshield } from '@/services/transactions/unshield';
import { executeTransfer } from '@/services/transactions/transfer';
import { serializeERC20Transfer } from '@/services/transactions/utils';
import { useTokenDecimals } from '@/hooks/useTokenDecimals';
import { useTokenBalance } from '@/hooks/useTokenBalance';

export const TransactionsPanel = () => {
  const { state } = useRailgun();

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

  if (!state.walletInfo || !state.publicWallet) {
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

  return (
    <Tabs defaultValue="shield">
      <TabsList className="grid w-full grid-cols-3">
        <TabsTrigger value="shield"><ShieldPlus className="mr-1 h-4 w-4" />Shield</TabsTrigger>
        <TabsTrigger value="unshield"><ShieldMinus className="mr-1 h-4 w-4" />Unshield</TabsTrigger>
        <TabsTrigger value="transfer"><ArrowRightLeft className="mr-1 h-4 w-4" />Transfer</TabsTrigger>
      </TabsList>

      <TabsContent value="shield" forceMount className="data-[state=inactive]:hidden">
        <ShieldForm />
      </TabsContent>
      <TabsContent value="unshield" forceMount className="data-[state=inactive]:hidden">
        <UnshieldForm />
      </TabsContent>
      <TabsContent value="transfer" forceMount className="data-[state=inactive]:hidden">
        <TransferForm />
      </TabsContent>
    </Tabs>
  );
};

// ─── Shield Form ─────────────────────────────────────────────────────────────

const ShieldForm = () => {
  const { state, actions } = useRailgun();
  const [tokenAddress, setTokenAddress] = useState('');
  const [amount, setAmount] = useState('');
  const [status, setStatus] = useState<'idle' | 'approving' | 'submitting' | 'success' | 'error'>('idle');
  const [txHash, setTxHash] = useState('');
  const [error, setError] = useState('');
  const { decimals: tokenDecimals, loading: decimalsLoading } = useTokenDecimals(tokenAddress, state.publicWallet);
  const { formatted: publicBalance, loading: balanceLoading } = useTokenBalance(tokenAddress, state.publicWallet, tokenDecimals);

  const handleShield = async () => {
    if (!state.publicWallet || !state.walletInfo) return;
    setError('');
    setStatus('approving');

    try {
      const amountBigInt = parseUnits(amount, tokenDecimals);
      const recipients = [
        serializeERC20Transfer(tokenAddress, amountBigInt, state.walletInfo.railgunAddress),
      ];

      setStatus('submitting');
      const { transaction } = await populateShieldTransaction(
        state.config.network,
        state.publicWallet,
        recipients,
      );

      const tx = await state.publicWallet.sendTransaction(transaction);
      setTxHash(tx.hash);
      await tx.wait();
      setStatus('success');
      // transaction success, refresh balances
      actions.refreshBalances().catch(console.error);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Shield transaction failed');
      setStatus('error');
    }
  };

  return (
    <Card className="panel-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldPlus className="h-5 w-5" />
          Shield ERC-20 Tokens
        </CardTitle>
        <CardDescription>
          Move tokens from your public wallet into RAILGUN private balance
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="shield-token">Token Contract Address</Label>
          <Input
            id="shield-token"
            placeholder="0x..."
            value={tokenAddress}
            onChange={e => setTokenAddress(e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="shield-amount">Amount</Label>
          <Input
            id="shield-amount"
            type="number"
            placeholder="0.0"
            value={amount}
            onChange={e => setAmount(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            {decimalsLoading ? 'Fetching token decimals...' : `Token decimals: ${tokenDecimals}`}
          </p>
          {tokenAddress && isAddress(tokenAddress) && (
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <Wallet className="h-3 w-3" />
              Public balance: {balanceLoading ? 'Loading...' : publicBalance}
            </p>
          )}
        </div>

        <TxResult status={status} txHash={txHash} error={error} />

        <Button
          onClick={handleShield}
          disabled={status === 'approving' || status === 'submitting' || !tokenAddress || !amount}
          className="w-full"
        >
          {status === 'approving' ? (
            <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Approving Token...</>
          ) : status === 'submitting' ? (
            <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Shielding...</>
          ) : (
            'Shield Tokens'
          )}
        </Button>
      </CardContent>
    </Card>
  );
};

// ─── Unshield Form ───────────────────────────────────────────────────────────

const UnshieldForm = () => {
  const { state, actions } = useRailgun();
  const [tokenAddress, setTokenAddress] = useState('');
  const [amount, setAmount] = useState('');
  const [toAddress, setToAddress] = useState('');
  const [status, setStatus] = useState<'idle' | 'proving' | 'submitting' | 'success' | 'error'>('idle');
  const [proofProgress, setProofProgress] = useState(0);
  const [txHash, setTxHash] = useState('');
  const [error, setError] = useState('');
  const { decimals: tokenDecimals, loading: decimalsLoading } = useTokenDecimals(tokenAddress, state.publicWallet);

  // Get RAILGUN spendable private balance for this token
  const privateBalance = useMemo(() => {
    if (!tokenAddress || !isAddress(tokenAddress)) return null;
    const spendable = state.balances.get(RailgunWalletBalanceBucket.Spendable);
    if (!spendable) return '0';
    const normalised = tokenAddress.trim().toLowerCase();
    const token = spendable.erc20Amounts.find(
      t => t.tokenAddress.toLowerCase() === normalised,
    );
    if (!token) return '0';
    try {
      const num = parseFloat(formatUnits(token.amount, tokenDecimals));
      if (num === 0) return '0';
      if (num < 0.000001) return '<0.000001';
      return num.toFixed(6).replace(/\.?0+$/, '');
    } catch {
      return token.amount.toString();
    }
  }, [tokenAddress, state.balances, tokenDecimals]);

  const handleUnshield = async () => {
    if (!state.publicWallet || !state.walletInfo || !state.encryptionKey) return;
    setError('');
    setStatus('proving');
    setProofProgress(0);

    try {
      const amountBigInt = parseUnits(amount, tokenDecimals);
      const recipients = [
        serializeERC20Transfer(tokenAddress, amountBigInt, toAddress),
      ];

      const result = await executeUnshield(
        state.config.network,
        state.walletInfo.id,
        state.encryptionKey,
        recipients,
        state.publicWallet,
        (progress) => setProofProgress(progress),
      );

      setStatus('submitting');
      const tx = await state.publicWallet.sendTransaction(result.transaction);
      setTxHash(tx.hash);
      await tx.wait();
      setStatus('success');
      // transaction success, refresh balances
      actions.refreshBalances().catch(console.error);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unshield transaction failed');
      setStatus('error');
    }
  };

  return (
    <Card className="panel-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldMinus className="h-5 w-5" />
          Unshield ERC-20 Tokens
        </CardTitle>
        <CardDescription>
          Move tokens from RAILGUN private balance to a public wallet
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="unshield-token">Token Contract Address</Label>
          <Input
            id="unshield-token"
            placeholder="0x..."
            value={tokenAddress}
            onChange={e => setTokenAddress(e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="unshield-amount">Amount</Label>
          <Input
            id="unshield-amount"
            type="number"
            placeholder="0.0"
            value={amount}
            onChange={e => setAmount(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            {decimalsLoading ? 'Fetching token decimals...' : `Token decimals: ${tokenDecimals}`}
          </p>
          {privateBalance !== null && (
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <Wallet className="h-3 w-3" />
              Private spendable balance: {privateBalance}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="unshield-to">Destination Public Address</Label>
          <Input
            id="unshield-to"
            placeholder="0x..."
            value={toAddress}
            onChange={e => setToAddress(e.target.value)}
          />
        </div>

        {status === 'proving' && (
          <div className="space-y-1">
            <p className="text-sm text-muted-foreground">Generating ZK proof...</p>
            <Progress value={proofProgress * 100} className="h-2" />
            <p className="text-xs text-muted-foreground">{Math.round(proofProgress * 100)}%</p>
          </div>
        )}

        <TxResult status={status} txHash={txHash} error={error} />

        <Button
          onClick={handleUnshield}
          disabled={status === 'proving' || status === 'submitting' || !tokenAddress || !amount || !toAddress || !state.encryptionKey}
          className="w-full"
        >
          {status === 'proving' ? (
            <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Generating Proof...</>
          ) : status === 'submitting' ? (
            <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Submitting...</>
          ) : (
            'Unshield Tokens'
          )}
        </Button>
      </CardContent>
    </Card>
  );
};

// ─── Transfer Form ───────────────────────────────────────────────────────────

const TransferForm = () => {
  const { state, actions } = useRailgun();
  const [tokenAddress, setTokenAddress] = useState('');
  const [amount, setAmount] = useState('');
  const [toRailgunAddress, setToRailgunAddress] = useState('');
  const [memoText, setMemoText] = useState('');
  const [status, setStatus] = useState<'idle' | 'proving' | 'submitting' | 'success' | 'error'>('idle');
  const [proofProgress, setProofProgress] = useState(0);
  const [txHash, setTxHash] = useState('');
  const [error, setError] = useState('');
  const { decimals: tokenDecimals, loading: decimalsLoading } = useTokenDecimals(tokenAddress, state.publicWallet);

  // Get RAILGUN spendable private balance for this token
  const privateBalance = useMemo(() => {
    if (!tokenAddress || !isAddress(tokenAddress)) return null;
    const spendable = state.balances.get(RailgunWalletBalanceBucket.Spendable);
    if (!spendable) return '0';
    const normalised = tokenAddress.trim().toLowerCase();
    const token = spendable.erc20Amounts.find(
      t => t.tokenAddress.toLowerCase() === normalised,
    );
    if (!token) return '0';
    try {
      const num = parseFloat(formatUnits(token.amount, tokenDecimals));
      if (num === 0) return '0';
      if (num < 0.000001) return '<0.000001';
      return num.toFixed(6).replace(/\.?0+$/, '');
    } catch {
      return token.amount.toString();
    }
  }, [tokenAddress, state.balances, tokenDecimals]);

  const handleTransfer = async () => {
    if (!state.publicWallet || !state.walletInfo || !state.encryptionKey) return;
    setError('');
    setStatus('proving');
    setProofProgress(0);

    try {
      const amountBigInt = parseUnits(amount, tokenDecimals);
      const recipients = [
        serializeERC20Transfer(tokenAddress, amountBigInt, toRailgunAddress),
      ];

      const result = await executeTransfer(
        state.config.network,
        state.walletInfo.id,
        state.encryptionKey,
        recipients,
        state.publicWallet,
        (progress) => setProofProgress(progress),
        memoText || undefined,
      );

      setStatus('submitting');
      const tx = await state.publicWallet.sendTransaction(result.transaction);
      setTxHash(tx.hash);
      await tx.wait();
      setStatus('success');
      // transaction success, refresh balances
      actions.refreshBalances().catch(console.error);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transfer failed');
      setStatus('error');
    }
  };

  return (
    <Card className="panel-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ArrowRightLeft className="h-5 w-5" />
          Private Transfer
        </CardTitle>
        <CardDescription>
          Transfer tokens privately to another RAILGUN wallet
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="transfer-token">Token Contract Address</Label>
          <Input
            id="transfer-token"
            placeholder="0x..."
            value={tokenAddress}
            onChange={e => setTokenAddress(e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="transfer-amount">Amount</Label>
          <Input
            id="transfer-amount"
            type="number"
            placeholder="0.0"
            value={amount}
            onChange={e => setAmount(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            {decimalsLoading ? 'Fetching token decimals...' : `Token decimals: ${tokenDecimals}`}
          </p>
          {privateBalance !== null && (
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <Wallet className="h-3 w-3" />
              Private spendable balance: {privateBalance}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="transfer-to">Recipient RAILGUN Address</Label>
          <Input
            id="transfer-to"
            placeholder="0zk..."
            value={toRailgunAddress}
            onChange={e => setToRailgunAddress(e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="transfer-memo">Memo (Optional)</Label>
          <Textarea
            id="transfer-memo"
            placeholder="Optional encrypted message to recipient"
            value={memoText}
            onChange={e => setMemoText(e.target.value)}
            rows={2}
          />
        </div>

        {status === 'proving' && (
          <div className="space-y-1">
            <p className="text-sm text-muted-foreground">Generating ZK proof...</p>
            <Progress value={proofProgress * 100} className="h-2" />
            <p className="text-xs text-muted-foreground">{Math.round(proofProgress * 100)}%</p>
          </div>
        )}

        <TxResult status={status} txHash={txHash} error={error} />

        <Button
          onClick={handleTransfer}
          disabled={status === 'proving' || status === 'submitting' || !tokenAddress || !amount || !toRailgunAddress || !state.encryptionKey}
          className="w-full"
        >
          {status === 'proving' ? (
            <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Generating Proof...</>
          ) : status === 'submitting' ? (
            <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Submitting...</>
          ) : (
            'Send Private Transfer'
          )}
        </Button>
      </CardContent>
    </Card>
  );
};

// ─── Shared TX Result ────────────────────────────────────────────────────────

const TxResult = ({
  status,
  txHash,
  error,
}: {
  status: string;
  txHash: string;
  error: string;
}) => (
  <>
    {status === 'success' && txHash && (
      <Alert>
        <CheckCircle2 className="h-4 w-4 text-green-500" />
        <AlertDescription className="flex items-center gap-2">
          Transaction confirmed!
          <code className="text-xs font-mono">{txHash.slice(0, 10)}...{txHash.slice(-8)}</code>
          <a
            href={`https://etherscan.io/tx/${txHash}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center"
          >
            <ExternalLink className="h-3 w-3" />
          </a>
        </AlertDescription>
      </Alert>
    )}
    {error && (
      <Alert variant="destructive">
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    )}
  </>
);
