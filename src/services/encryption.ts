/**
 * Encryption key management for RAILGUN wallets (Web environment).
 * Uses a randomly generated key stored in localStorage (no password required).
 */
import { getRandomBytes } from '@railgun-community/wallet';

const ENCRYPTION_KEY_STORAGE_KEY = 'railgun-encryption-key';

/** Store a value to localStorage */
const storeData = (key: string, data: unknown): void => {
  localStorage.setItem(key, JSON.stringify({ data }));
};

/** Read a value from localStorage */
const getData = (key: string): unknown | null => {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw).data;
  } catch {
    return null;
  }
};

/**
 * Get or create a random encryption key stored in localStorage.
 * No password is required; the key is generated once and persisted.
 *
 * @returns The encryption key (hex string, 64 chars)
 */
export const getOrCreateEncryptionKey = (): string => {
  const stored = getData(ENCRYPTION_KEY_STORAGE_KEY) as string | null;
  if (stored) return stored;

  // Generate a new 32-byte (64 hex char) random key
  const keyBytes = getRandomBytes(32);
  // getRandomBytes returns a hex string
  storeData(ENCRYPTION_KEY_STORAGE_KEY, keyBytes);
  return keyBytes;
};
