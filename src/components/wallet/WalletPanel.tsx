/**
 * Wallet management panel: create, import, or load a RAILGUN wallet.
 */
import { useState } from 'react';
import { useRailgun } from '@/contexts/RailgunContext';
import { createMnemonic } from '@/services/wallet';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Loader2, Wallet, Plus, Import, Copy, CheckCircle2, LogOut } from 'lucide-react';

export const WalletPanel = () => {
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

  if (state.walletStatus === 'ready' && state.walletInfo) {
    return <WalletInfo />;
  }

  return <WalletSetup />;
};

/** Display wallet info when wallet is loaded */
const WalletInfo = () => {
  const { state, actions } = useRailgun();
  const [copied, setCopied] = useState<string>('');

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopied(label);
    setTimeout(() => setCopied(''), 2000);
  };

  return (
    <Card className="panel-card">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Wallet className="h-5 w-5" />
              RAILGUN Wallet
            </CardTitle>
            <CardDescription>Your private wallet is active</CardDescription>
          </div>
          <Badge variant="outline" className="text-green-600 border-green-600">
            <CheckCircle2 className="mr-1 h-3 w-3" />Connected
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label>RAILGUN Address</Label>
          <div className="flex gap-2">
            <Input
              readOnly
              value={state.walletInfo?.railgunAddress ?? ''}
              className="font-mono text-xs"
            />
            <Button
              variant="outline"
              size="icon"
              onClick={() => copyToClipboard(state.walletInfo?.railgunAddress ?? '', 'railgun')}
            >
              {copied === 'railgun' ? <CheckCircle2 className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Share this address to receive private transfers
          </p>
        </div>

        <div className="space-y-2">
          <Label>Wallet ID</Label>
          <div className="flex gap-2">
            <Input
              readOnly
              value={state.walletInfo?.id ?? ''}
              className="font-mono text-xs"
            />
            <Button
              variant="outline"
              size="icon"
              onClick={() => copyToClipboard(state.walletInfo?.id ?? '', 'id')}
            >
              {copied === 'id' ? <CheckCircle2 className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        {state.publicWallet && (
          <div className="space-y-2">
            <Label>Public Wallet (Gas Payer)</Label>
            <div className="flex gap-2">
              <Input
                readOnly
                value={state.publicWallet.address}
                className="font-mono text-xs"
              />
              <Button
                variant="outline"
                size="icon"
                onClick={() => copyToClipboard(state.publicWallet?.address ?? '', 'public')}
              >
                {copied === 'public' ? <CheckCircle2 className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              This wallet signs transactions and pays gas fees
            </p>
          </div>
        )}

        <Separator />

        <Button variant="outline" onClick={actions.logout} className="w-full">
          <LogOut className="mr-2 h-4 w-4" />
          Disconnect Wallet
        </Button>
      </CardContent>
    </Card>
  );
};

/** Wallet creation / import form */
const WalletSetup = () => {
  const { state, actions } = useRailgun();
  const [mnemonic, setMnemonic] = useState('');
  const [generatedMnemonic, setGeneratedMnemonic] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleCreate = async () => {
    setError('');
    setLoading(true);
    try {
      const newMnemonic = generatedMnemonic || createMnemonic();
      setGeneratedMnemonic(newMnemonic);
      // Store mnemonic in session for re-creating ethers wallet on reload
      sessionStorage.setItem('railgun-mnemonic', newMnemonic);
      await actions.createWallet(newMnemonic);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create wallet');
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async () => {
    setError('');
    if (!mnemonic.trim()) {
      setError('Please enter a mnemonic phrase');
      return;
    }
    setLoading(true);
    try {
      sessionStorage.setItem('railgun-mnemonic', mnemonic.trim());
      await actions.createWallet(mnemonic.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import wallet');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateMnemonic = () => {
    const m = createMnemonic();
    setGeneratedMnemonic(m);
  };

  const isCreatingOrLoading = loading || state.walletStatus === 'creating' || state.walletStatus === 'loading';

  return (
    <Card className="panel-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wallet className="h-5 w-5" />
          Wallet Setup
        </CardTitle>
        <CardDescription>Create a new wallet or import an existing one</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <Tabs defaultValue="create">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="create"><Plus className="mr-1 h-4 w-4" />Create New</TabsTrigger>
            <TabsTrigger value="import"><Import className="mr-1 h-4 w-4" />Import</TabsTrigger>
          </TabsList>

          <TabsContent value="create" className="space-y-4">
            {generatedMnemonic && (
              <div className="panel-note space-y-2">
                <Label>Generated Mnemonic</Label>
                <div className="rounded-xl border border-white/45 bg-white/70 p-3">
                  <p className="font-mono text-sm break-all">{generatedMnemonic}</p>
                </div>
                <Alert>
                  <AlertDescription>
                    ⚠️ Write down this mnemonic and store it safely. It cannot be recovered.
                  </AlertDescription>
                </Alert>
              </div>
            )}

            <div className="flex gap-2">
              {!generatedMnemonic && (
                <Button variant="outline" onClick={handleGenerateMnemonic} className="flex-1">
                  Generate Mnemonic
                </Button>
              )}
              <Button
                onClick={handleCreate}
                disabled={isCreatingOrLoading || !generatedMnemonic}
                className="flex-1"
              >
                {isCreatingOrLoading ? (
                  <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Creating...</>
                ) : (
                  'Create Wallet'
                )}
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="import" className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="import-mnemonic">Mnemonic Phrase</Label>
              <Textarea
                id="import-mnemonic"
                placeholder="Enter your 12 or 24 word mnemonic phrase..."
                value={mnemonic}
                onChange={e => setMnemonic(e.target.value)}
                rows={3}
              />
            </div>
            <Button
              onClick={handleImport}
              disabled={isCreatingOrLoading || !mnemonic.trim()}
              className="w-full"
            >
              {isCreatingOrLoading ? (
                <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Importing...</>
              ) : (
                'Import Wallet'
              )}
            </Button>
          </TabsContent>
        </Tabs>

        {error && (
          <Alert variant="destructive" className="mt-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
};
