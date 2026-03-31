/**
 * Artifact storage for Web environment.
 * Uses IndexedDB to persist RAILGUN proof artifact files.
 * These files are large (50MB+) and are downloaded on-demand by the SDK.
 */
import { ArtifactStore } from '@railgun-community/wallet';

const DB_NAME = 'railgun-artifacts';
const STORE_NAME = 'files';

/**
 * Open (or create) the IndexedDB database for artifact storage.
 */
const openArtifactDB = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

/**
 * Generic helper: get a value from IndexedDB.
 */
const idbGet = async (key: string): Promise<unknown> => {
  const db = await openArtifactDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const request = store.get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

/**
 * Generic helper: set a value in IndexedDB.
 */
const idbSet = async (key: string, value: unknown): Promise<void> => {
  const db = await openArtifactDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const request = store.put(value, key);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
};

/**
 * Creates an ArtifactStore that persists files in IndexedDB.
 * The SDK will call getFile, storeFile, and fileExists as needed.
 *
 * @param prefix - A prefix key namespace (e.g., "artifacts")
 * @returns An ArtifactStore instance for use with startRailgunEngine
 */
export const createArtifactStore = (prefix: string): ArtifactStore => {
  const makeKey = (path: string) => `${prefix}/${path}`;

  const getFile = async (path: string): Promise<string | Buffer | null> => {
    const data = await idbGet(makeKey(path));
    if (data == null) {
      return null;
    }
    if (typeof data === 'string') {
      return data;
    }
    if (data instanceof Uint8Array) {
      return Buffer.from(data);
    }
    if (data instanceof ArrayBuffer) {
      return Buffer.from(new Uint8Array(data));
    }
    return null;
  };

  const storeFile = async (
    dir: string,
    path: string,
    item: string | Uint8Array,
  ) => {
    // dir is not needed for IndexedDB (no directory concept), but SDK passes it
    await idbSet(makeKey(path), item);
  };

  const fileExists = async (path: string): Promise<boolean> => {
    try {
      const data = await idbGet(makeKey(path));
      return data !== undefined;
    } catch {
      return false;
    }
  };

  return new ArtifactStore(getFile, storeFile, fileExists);
};
