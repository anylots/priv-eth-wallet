import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { nodePolyfills } from 'vite-plugin-node-polyfills'
import path from 'path'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    nodePolyfills({
      include: ['buffer', 'crypto', 'stream', 'util', 'process', 'path', 'events', 'string_decoder', 'assert', 'os', 'url', 'http', 'https'],
      globals: { Buffer: true, process: true },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      // Force all imports of shared-models (including from @railgun-community/wallet
      // which depends on 7.5.0) to resolve to our single copy (7.6.1).
      // This ensures NETWORK_CONFIG mutations are visible across all modules.
      '@railgun-community/shared-models': path.resolve(__dirname, 'node_modules/@railgun-community/shared-models'),
    },
    dedupe: ['@railgun-community/shared-models'],
  },
  build: {
    target: 'esnext',
  },
  server: {
    proxy: {
      // Proxy /rpc to local Ethereum node to avoid CORS issues.
      // In RPC URL field, use: http://localhost:5173/rpc
      '/rpc': {
        target: 'http://localhost:8545',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/rpc/, ''),
      },
    },
  },
})
