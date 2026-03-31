/**
 * Polyfills for Node.js globals needed by RAILGUN SDK in browser environment.
 * This file must be imported before any SDK usage.
 */
import { Buffer } from 'buffer';

// Ensure Buffer is available globally
if (typeof globalThis.Buffer === 'undefined') {
  globalThis.Buffer = Buffer;
}

// Ensure process is available globally
if (typeof globalThis.process === 'undefined') {
  // @ts-expect-error - minimal process shim
  globalThis.process = { env: {}, browser: true };
}

// Ensure global is available
if (typeof (globalThis as Record<string, unknown>).global === 'undefined') {
  (globalThis as Record<string, unknown>).global = globalThis;
}
