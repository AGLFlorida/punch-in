import Database from 'better-sqlite3';
import { createScema, type PunchinDatabase } from '../../main/services/data';

/**
 * Creates an in-memory SQLite database for testing
 */
export function createMockDatabase(): PunchinDatabase {
  const db = new Database(':memory:');
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  
  // Create schema (the production one, so tests cover the real report view)
  createScema(db);

  return db;
}
