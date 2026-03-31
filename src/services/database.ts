/**
 * LevelDB database creation for Web environment.
 * Uses level-js which stores data in IndexedDB.
 */
import LevelDB from 'level-js';

/**
 * Creates a new web database instance backed by IndexedDB.
 * @param dbLocationPath - A logical name for the database
 * @returns A LevelDB (level-js) instance compatible with RAILGUN Engine
 */
export const createWebDatabase = (dbLocationPath: string) => {
  console.log('[RAILGUN] Creating web database at path:', dbLocationPath);
  const db = new LevelDB(dbLocationPath);
  return db;
};
