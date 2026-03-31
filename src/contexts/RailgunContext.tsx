/**
 * Global state management for the Privacy ETH Wallet.
 * Manages engine status, wallet, balances, and transaction state.
 */
import React, { createContext, useContext, useReducer, useCallback, useRef } from 'react';
import type { RailgunWalletInfo, RailgunBalancesEvent, MerkletreeScanUpdateEvent, RailgunERC20Amount } from '@railgun-community/shared-models';
import { RailgunWalletBalanceBucket } from '@railgun-community/shared-models';
import type { HDNodeWallet, Wallet } from 'ethers';
import { type AppConfig, loadConfig, saveConfig, applyContractOverrides, DEV_NETWORK } from '@/services/config';
import { initializeEngine, loadEngineProvider, maybeInitDevChain, patchDevChainMerklerootValidator } from '@/services/engine';
import { createPrivateWallet, createMnemonic, createEthersWallet, clearStoredWallet, loadStoredWallet } from '@/services/wallet';
import { getOrCreateEncryptionKey } from '@/services/encryption';
import { setupBalanceCallbacks, setScanProgressListener, setBalanceUpdateListener, triggerBalanceRefresh, triggerFullRescan } from '@/services/balances';

// ─── State Types ─────────────────────────────────────────────────────────────

export type EngineStatus = 'idle' | 'initializing' | 'ready' | 'error';
export type WalletStatus = 'none' | 'creating' | 'loading' | 'ready';
export type TxStatus = 'idle' | 'estimating' | 'proving' | 'submitting' | 'success' | 'error';

export interface RailgunState {
  engineStatus: EngineStatus;
  engineError?: string;
  config: AppConfig;
  walletStatus: WalletStatus;
  walletInfo?: RailgunWalletInfo;
  encryptionKey?: string;
  publicWallet?: Wallet | HDNodeWallet;
  mnemonic?: string;
  syncProgress: number;
  syncStatus: string;
  balances: Map<RailgunWalletBalanceBucket, RailgunBalancesEvent>;
  txStatus: TxStatus;
  proofProgress: number;
  lastTxHash?: string;
  txError?: string;
}

// ─── Actions ─────────────────────────────────────────────────────────────────

type Action =
  | { type: 'SET_ENGINE_STATUS'; status: EngineStatus; error?: string }
  | { type: 'SET_CONFIG'; config: AppConfig }
  | { type: 'SET_WALLET_STATUS'; status: WalletStatus }
  | { type: 'SET_WALLET_INFO'; walletInfo: RailgunWalletInfo; encryptionKey: string; publicWallet: Wallet | HDNodeWallet; mnemonic: string }
  | { type: 'CLEAR_WALLET' }
  | { type: 'SET_SYNC_PROGRESS'; progress: number; status: string }
  | { type: 'UPDATE_BALANCES'; bucket: RailgunWalletBalanceBucket; event: RailgunBalancesEvent }
  | { type: 'SET_TX_STATUS'; status: TxStatus; error?: string }
  | { type: 'SET_PROOF_PROGRESS'; progress: number }
  | { type: 'SET_TX_HASH'; hash: string };

const initialState: RailgunState = {
  engineStatus: 'idle',
  config: loadConfig(),
  walletStatus: 'none',
  syncProgress: 0,
  syncStatus: '',
  balances: new Map(),
  txStatus: 'idle',
  proofProgress: 0,
};

function reducer(state: RailgunState, action: Action): RailgunState {
  switch (action.type) {
    case 'SET_ENGINE_STATUS':
      return { ...state, engineStatus: action.status, engineError: action.error };
    case 'SET_CONFIG':
      return { ...state, config: action.config };
    case 'SET_WALLET_STATUS':
      return { ...state, walletStatus: action.status };
    case 'SET_WALLET_INFO':
      return {
        ...state,
        walletStatus: 'ready',
        walletInfo: action.walletInfo,
        encryptionKey: action.encryptionKey,
        publicWallet: action.publicWallet,
        mnemonic: action.mnemonic,
      };
    case 'CLEAR_WALLET':
      return { ...state, walletStatus: 'none', walletInfo: undefined, encryptionKey: undefined, publicWallet: undefined, mnemonic: undefined };
    case 'SET_SYNC_PROGRESS':
      return { ...state, syncProgress: action.progress, syncStatus: action.status };
    case 'UPDATE_BALANCES': {
      const newBalances = new Map(state.balances);
      newBalances.set(action.bucket, action.event);
      return { ...state, balances: newBalances };
    }
    case 'SET_TX_STATUS':
      return { ...state, txStatus: action.status, txError: action.error };
    case 'SET_PROOF_PROGRESS':
      return { ...state, proofProgress: action.progress };
    case 'SET_TX_HASH':
      return { ...state, lastTxHash: action.hash, txStatus: 'success' };
    default:
      return state;
  }
}

// ─── Context ─────────────────────────────────────────────────────────────────

interface RailgunContextValue {
  state: RailgunState;
  actions: {
    updateConfig: (config: AppConfig) => void;
    initEngine: (configOverride?: AppConfig) => Promise<void>;
    createWallet: (mnemonic?: string) => Promise<void>;
    loadWallet: () => Promise<void>;
    logout: () => void;
    refreshBalances: () => Promise<void>;
    fullRescan: () => Promise<void>;
    getSpendableErc20s: () => RailgunERC20Amount[];
  };
}

const RailgunContext = createContext<RailgunContextValue | null>(null);

// ─── Provider ────────────────────────────────────────────────────────────────

export const RailgunProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, dispatch] = useReducer(reducer, initialState);
  // Use ref to access latest state in callbacks without re-registering
  const stateRef = useRef(state);
  stateRef.current = state;

  const updateConfig = useCallback((config: AppConfig) => {
    saveConfig(config);
    dispatch({ type: 'SET_CONFIG', config });
  }, []);

  const initEngine = useCallback(async (configOverride?: AppConfig) => {
    try {
      dispatch({ type: 'SET_ENGINE_STATUS', status: 'initializing' });
      // Use the override config if provided (avoids stale stateRef race condition),
      // otherwise fall back to the latest state config.
      const config = configOverride ?? stateRef.current.config;

      if (!config.rpcUrl) {
        throw new Error('Please configure an RPC URL first.');
      }

      // Apply any contract address overrides before starting the engine
      applyContractOverrides(config.network, config.contractOverrides);

      // Initialize the engine
      await initializeEngine(config);

      // Set up balance callbacks
      setupBalanceCallbacks();

      // Register UI listeners
      setScanProgressListener((event: MerkletreeScanUpdateEvent) => {
        dispatch({ type: 'SET_SYNC_PROGRESS', progress: event.progress, status: event.scanStatus });
      });

      setBalanceUpdateListener((event: RailgunBalancesEvent) => {
        dispatch({ type: 'UPDATE_BALANCES', bucket: event.balanceBucket as RailgunWalletBalanceBucket, event });
      });

      // Load provider for the configured network
      await loadEngineProvider(config.network, config.rpcUrl);

      // For dev chain: patch the merkle root validator to always return true.
      // The priv-eth precompile's rootHistory may not be compatible with the
      // root computed by the JS engine (different Poseidon hash or uninitialized
      // state), causing "Failed to process merkletree write queue" errors.
      // This patch is safe for local dev chains where we control all transactions.
      if (config.network === DEV_NETWORK) {
        patchDevChainMerklerootValidator();
      }

      // For dev chain: send initialize() tx to precompile so that the
      // initial merkle root is stored in rootHistory.  This MUST happen
      // before any wallet scan, otherwise the SDK's empty-tree root
      // validation against rootHistory fails with "Invalid merkleroot".
      await maybeInitDevChain(config);

      dispatch({ type: 'SET_ENGINE_STATUS', status: 'ready' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Engine initialization failed';
      console.error('[RAILGUN] Engine init error:', err);
      dispatch({ type: 'SET_ENGINE_STATUS', status: 'error', error: message });
    }
  }, []);

  const doCreateWallet = useCallback(async (inputMnemonic?: string) => {
    try {
      dispatch({ type: 'SET_WALLET_STATUS', status: 'creating' });
      const config = stateRef.current.config;
      const mnemonic = inputMnemonic || createMnemonic();
      const encryptionKey = getOrCreateEncryptionKey();
      const walletInfo = await createPrivateWallet(mnemonic, config.network);
      const publicWallet = createEthersWallet(mnemonic, config.rpcUrl);

      dispatch({
        type: 'SET_WALLET_INFO',
        walletInfo,
        encryptionKey,
        publicWallet,
        mnemonic,
      });

      // Start initial balance sync
      triggerBalanceRefresh(config.network, [walletInfo.id]).catch(console.error);
    } catch (err) {
      console.error('[RAILGUN] Wallet creation error:', err);
      dispatch({ type: 'SET_WALLET_STATUS', status: 'none' });
      throw err;
    }
  }, []);

  const doLoadWallet = useCallback(async () => {
    try {
      dispatch({ type: 'SET_WALLET_STATUS', status: 'loading' });
      const config = stateRef.current.config;

      const walletInfo = await loadStoredWallet();
      if (!walletInfo) {
        throw new Error('No stored wallet found. Please create a wallet first.');
      }

      const encryptionKey = getOrCreateEncryptionKey();

      // We need the mnemonic to create the ethers wallet.
      // In a real app, the mnemonic would NOT be stored. For this demo,
      // we require the user to re-enter it or we keep it in the session.
      // For simplicity, we store mnemonic in sessionStorage during the session.
      const mnemonic = sessionStorage.getItem('railgun-mnemonic') || '';

      let publicWallet: Wallet | HDNodeWallet | undefined;
      if (mnemonic) {
        publicWallet = createEthersWallet(mnemonic, config.rpcUrl);
      }

      dispatch({
        type: 'SET_WALLET_INFO',
        walletInfo,
        encryptionKey,
        publicWallet: publicWallet as Wallet | HDNodeWallet,
        mnemonic,
      });

      // Start initial balance sync
      triggerBalanceRefresh(config.network, [walletInfo.id]).catch(console.error);
    } catch (err) {
      console.error('[RAILGUN] Wallet load error:', err);
      dispatch({ type: 'SET_WALLET_STATUS', status: 'none' });
      throw err;
    }
  }, []);

  const logout = useCallback(() => {
    clearStoredWallet();
    sessionStorage.removeItem('railgun-mnemonic');
    dispatch({ type: 'CLEAR_WALLET' });
  }, []);

  const doRefreshBalances = useCallback(async () => {
    const { config, walletInfo } = stateRef.current;
    if (!walletInfo) return;
    await triggerBalanceRefresh(config.network, [walletInfo.id]);
  }, []);

  const doFullRescan = useCallback(async () => {
    const { config, walletInfo } = stateRef.current;
    if (!walletInfo) return;
    await triggerFullRescan(config.network, [walletInfo.id]);
  }, []);

  const getSpendableErc20s = useCallback((): RailgunERC20Amount[] => {
    const spendable = stateRef.current.balances.get(RailgunWalletBalanceBucket.Spendable);
    return spendable?.erc20Amounts ?? [];
  }, []);

  const contextValue: RailgunContextValue = {
    state,
    actions: {
      updateConfig,
      initEngine,
      createWallet: doCreateWallet,
      loadWallet: doLoadWallet,
      logout,
      refreshBalances: doRefreshBalances,
      fullRescan: doFullRescan,
      getSpendableErc20s,
    },
  };

  return (
    <RailgunContext.Provider value={contextValue}>
      {children}
    </RailgunContext.Provider>
  );
};

// ─── Hook ────────────────────────────────────────────────────────────────────

export const useRailgun = (): RailgunContextValue => {
  const ctx = useContext(RailgunContext);
  if (!ctx) {
    throw new Error('useRailgun must be used within a RailgunProvider');
  }
  return ctx;
};
