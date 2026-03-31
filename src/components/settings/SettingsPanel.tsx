/**
 * Settings panel: configure network, RPC URL, PPOI nodes,
 * contract address overrides, and initialize the engine.
 */
import { useState } from 'react';
import { useRailgun } from '@/contexts/RailgunContext';
import {
  SUPPORTED_NETWORKS,
  DEV_NETWORK,
  type AppConfig,
  type ContractOverrides,
} from '@/services/config';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Separator } from '@/components/ui/separator';
import { Loader2, CheckCircle2, XCircle, Settings, ChevronDown, ChevronRight } from 'lucide-react';
import type { NetworkName } from '@railgun-community/shared-models';

export const SettingsPanel = () => {
  const { state, actions } = useRailgun();
  const [localConfig, setLocalConfig] = useState<AppConfig>(state.config);
  const [initError, setInitError] = useState<string>('');
  const [showOverrides, setShowOverrides] = useState(true);

  const isDevNetwork = localConfig.network === DEV_NETWORK;

  const handleNetworkChange = (value: string) => {
    setLocalConfig(prev => ({ ...prev, network: value as NetworkName }));
    // Auto-expand overrides section when Dev network is selected
    if (value === DEV_NETWORK) {
      setShowOverrides(true);
    }
  };

  const handleRpcChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setLocalConfig(prev => ({ ...prev, rpcUrl: e.target.value }));
  };

  const handleOverrideChange = (field: keyof ContractOverrides, value: string) => {
    setLocalConfig(prev => ({
      ...prev,
      contractOverrides: {
        ...prev.contractOverrides,
        [field]: (field === 'deploymentBlock' || field === 'chainId')
          ? (value === '' ? undefined : Number(value))
          : (value.trim() || undefined),
      },
    }));
  };

  const handleSaveAndInit = async () => {
    setInitError('');
    actions.updateConfig(localConfig);
    try {
      // Pass localConfig directly to avoid stale stateRef race condition
      await actions.initEngine(localConfig);
    } catch (err) {
      setInitError(err instanceof Error ? err.message : 'Initialization failed');
    }
  };

  const statusBadge = () => {
    switch (state.engineStatus) {
      case 'idle':
        return <Badge variant="secondary">Not Started</Badge>;
      case 'initializing':
        return <Badge variant="outline" className="text-yellow-600 border-yellow-600"><Loader2 className="mr-1 h-3 w-3 animate-spin" />Initializing...</Badge>;
      case 'ready':
        return <Badge variant="outline" className="text-green-600 border-green-600"><CheckCircle2 className="mr-1 h-3 w-3" />Ready</Badge>;
      case 'error':
        return <Badge variant="destructive"><XCircle className="mr-1 h-3 w-3" />Error</Badge>;
    }
  };

  const overrides = localConfig.contractOverrides ?? {};

  return (
    <div className="space-y-4">
      <Card className="panel-card">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Settings className="h-5 w-5" />
                Engine Configuration
              </CardTitle>
              <CardDescription>Set up network, RPC provider, and contract overrides</CardDescription>
            </div>
            {statusBadge()}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="network">Network</Label>
            <Select value={localConfig.network} onValueChange={handleNetworkChange}>
              <SelectTrigger id="network">
                <SelectValue placeholder="Select network" />
              </SelectTrigger>
              <SelectContent>
                {SUPPORTED_NETWORKS.map(n => (
                  <SelectItem key={n.value} value={n.value}>{n.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="rpc-url">RPC URL</Label>
            <Input
              id="rpc-url"
              placeholder="https://mainnet.infura.io/v3/YOUR_KEY"
              value={localConfig.rpcUrl}
              onChange={handleRpcChange}
            />
            <p className="text-xs text-muted-foreground">
              Public or private RPC endpoint for the selected network
            </p>
          </div>

          <Alert>
            <AlertDescription className="text-xs">
              🛡️ <strong>Demo Mode</strong> — PPOI (Private Proof of Innocence) and Broadcasters are disabled.
              All shielded balances will appear as <em>Spendable</em> immediately after merkletree sync.
            </AlertDescription>
          </Alert>

          {/* Contract Address Overrides (collapsible) */}
          <Separator />
          <button
            type="button"
            className="flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors w-full"
            onClick={() => setShowOverrides(!showOverrides)}
          >
            {showOverrides ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            Privacy Entrypoint Overrides
            <span className="text-xs font-normal">(Advanced)</span>
          </button>

          {showOverrides && (
            <div className="space-y-3 rounded-[1.5rem] border border-white/45 bg-white/52 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]">
              {isDevNetwork ? (
                <p className="text-xs text-yellow-600 font-medium">
                  ⚠ Dev network selected — fill in your custom contract addresses below.
                  These values will override the hardcoded defaults from the SDK.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Override the built-in RAILGUN contract addresses for the selected network.
                  Leave blank to use the defaults from <code className="text-xs">@railgun-community/shared-models</code>.
                </p>
              )}

              <div className="space-y-2">
                <Label htmlFor="override-chainid" className="text-xs">Chain ID</Label>
                <Input
                  id="override-chainid"
                  type="number"
                  className="font-mono text-xs"
                  placeholder="31337"
                  value={overrides.chainId ?? ''}
                  onChange={e => handleOverrideChange('chainId', e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="override-proxy" className="text-xs">Privacy Contract</Label>
                <Input
                  id="override-proxy"
                  className="font-mono text-xs"
                  placeholder="0x0000000000000000000000000000000000000a16"
                  value={overrides.proxyContract ?? ''}
                  onChange={e => handleOverrideChange('proxyContract', e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="override-block" className="text-xs">Deployment Block</Label>
                <Input
                  id="override-block"
                  type="number"
                  className="font-mono text-xs"
                  placeholder="1"
                  value={overrides.deploymentBlock ?? ''}
                  onChange={e => handleOverrideChange('deploymentBlock', e.target.value)}
                />
              </div>
            </div>
          )}

          {(state.engineError || initError) && (
            <Alert variant="destructive">
              <AlertDescription>{state.engineError || initError}</AlertDescription>
            </Alert>
          )}

          <Button
            onClick={handleSaveAndInit}
            disabled={state.engineStatus === 'initializing' || !localConfig.rpcUrl}
            className="w-full"
          >
            {state.engineStatus === 'initializing' ? (
              <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Initializing Engine...</>
            ) : state.engineStatus === 'ready' ? (
              'Re-initialize Engine'
            ) : (
              'Save & Initialize Engine'
            )}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
};
