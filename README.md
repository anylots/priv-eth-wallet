# Privacy payments Wallet

A simple web wallet demo built with the [kohaku-eth/railgun (RAILGUN)'s Core](https://github.com/ethereum/kohaku/blob/master/packages/railgun) Wallet SDK, demonstrating private ERC-20 token transactions on EVM-compatible chains.

## Features

- **Shield** — Deposit public tokens into a private RAILGUN balance
- **Private Transfer** — Send tokens between private (0zk) addresses
- **Unshield** — Withdraw tokens back to a public address
- **Private Balances** — View encrypted token balances
- **Custom Config** — Configure custom RPC endpoints and RAILGUN contract addresses

> **Note:** This is a demo project. Broadcasters and Waku are skipped; users pay gas directly. NFTs are not supported.

## Tech Stack

- React 19 + TypeScript + Vite
- [shadcn/ui](https://ui.shadcn.com) + Tailwind CSS
- [`@railgun-community/wallet`](https://www.npmjs.com/package/@railgun-community/wallet)
- [`@railgun-community/engine`](https://www.npmjs.com/package/@railgun-community/engine)
- `snarkjs` for zk-proof generation

## Getting Started

```bash
# Install dependencies
pnpm install

# Start dev server
pnpm dev
```

Open `http://localhost:5173` in your browser.

## License

For personal technical research only. Not for production or user-facing deployment.
