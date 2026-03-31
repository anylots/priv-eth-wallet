import { RailgunProvider } from '@/contexts/RailgunContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SettingsPanel } from '@/components/settings/SettingsPanel';
import { WalletPanel } from '@/components/wallet/WalletPanel';
import { BalancesPanel } from '@/components/balances/BalancesPanel';
import { TransactionsPanel } from '@/components/transactions/TransactionsPanel';
import { Settings, Wallet, Coins, ArrowRightLeft, ShieldCheck } from 'lucide-react';

function AppContent() {
  return (
    <div className="min-h-screen text-foreground">
      <header className="relative px-4 pt-6 sm:px-6 lg:px-8">
        <div className="wallet-shell wallet-grid mx-auto max-w-5xl px-6 py-6 sm:px-8">
          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/50 bg-white/60 px-3 py-1 text-[11px] font-medium tracking-[0.24em] text-muted-foreground uppercase backdrop-blur">
                <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                Zero-Knowledge Wallet
              </div>
              <div className="space-y-2">
                <h1 className="max-w-xl font-heading text-4xl leading-none tracking-tight text-balance sm:text-5xl">
                  Privacy ETH Wallet
                </h1>
                <p className="max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">
                  
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:w-[24rem]">
              <div className="panel-note">
                <p className="text-[11px] tracking-[0.18em] text-muted-foreground uppercase">Privacy</p>
                <p className="mt-2 text-sm">Private transactions using zero-knowledge proofs</p>
              </div>
              <div className="panel-note">
                <p className="text-[11px] tracking-[0.18em] text-muted-foreground uppercase">Engine</p>
                <p className="mt-2 text-sm">
                  Powered by <a href="https://github.com/ethereum/kohaku/tree/master/packages/railgun" target="_blank" rel="noopener noreferrer" className="underline decoration-primary/40 underline-offset-4 hover:text-foreground">@kohaku-eth/railgun</a>
                </p>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-5xl">
          <Tabs defaultValue="settings" className="gap-6">
            <TabsList className="grid w-full grid-cols-2 gap-2 p-1 sm:grid-cols-4">
            <TabsTrigger value="settings" className="gap-1.5">
              <Settings className="h-4 w-4" />
              <span className="hidden sm:inline">Settings</span>
            </TabsTrigger>
            <TabsTrigger value="wallet" className="gap-1.5">
              <Wallet className="h-4 w-4" />
              <span className="hidden sm:inline">Wallet</span>
            </TabsTrigger>
            <TabsTrigger value="balances" className="gap-1.5">
              <Coins className="h-4 w-4" />
              <span className="hidden sm:inline">Balances</span>
            </TabsTrigger>
            <TabsTrigger value="transactions" className="gap-1.5">
              <ArrowRightLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Payments</span>
            </TabsTrigger>
            </TabsList>

            <TabsContent value="settings" forceMount className="data-[state=inactive]:hidden">
              <SettingsPanel />
            </TabsContent>
            <TabsContent value="wallet" forceMount className="data-[state=inactive]:hidden">
              <WalletPanel />
            </TabsContent>
            <TabsContent value="balances" forceMount className="data-[state=inactive]:hidden">
              <BalancesPanel />
            </TabsContent>
            <TabsContent value="transactions" forceMount className="data-[state=inactive]:hidden">
              <TransactionsPanel />
            </TabsContent>
          </Tabs>
        </div>
      </main>

      <footer className="px-4 pb-8 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 border-t border-border/70 pt-5 text-center text-xs text-muted-foreground">
          <div>Powered by RAILGUN Wallet SDK • Not for production use • Self-signed transactions (no Broadcaster)</div>
          <div>
            Reference: <a href="https://github.com/ethereum/kohaku/tree/master/packages/railgun" target="_blank" rel="noopener noreferrer" className="underline decoration-primary/40 underline-offset-4 hover:text-foreground">ethereum/@kohaku-eth/railgun</a>
          </div>
        </div>
      </footer>
    </div>
  );
}

function App() {
  return (
    <RailgunProvider>
      <AppContent />
    </RailgunProvider>
  );
}

export default App;
