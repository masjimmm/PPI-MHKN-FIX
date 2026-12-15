import type { AuditRecord, DocumentLogRecord, SavedDocumentRecord } from '../types/ppi';

const DB_NAME = 'mhk_ppi_permanent_vault_v1';
const DB_VERSION = 1;
const STORE_NAME = 'records';
const VAULT_KEY = 'permanent_snapshot';

export interface PermanentVaultSnapshot {
  audits: AuditRecord[];
  savedDocuments: SavedDocumentRecord[];
  documentLogs: DocumentLogRecord[];
  updatedAt: number;
}

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadPermanentLocalVault(): Promise<PermanentVaultSnapshot | null> {
  const db = await openVaultDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(VAULT_KEY);
      req.onsuccess = () => {
        const val = req.result as PermanentVaultSnapshot | undefined;
        resolve(val && typeof val === 'object' ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function savePermanentLocalVault(snapshot: {
  audits: AuditRecord[];
  savedDocuments: SavedDocumentRecord[];
  documentLogs: DocumentLogRecord[];
}): Promise<void> {
  const db = await openVaultDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const payload: PermanentVaultSnapshot = {
        audits: snapshot.audits.slice(0, 500),
        savedDocuments: snapshot.savedDocuments.slice(0, 500),
        documentLogs: snapshot.documentLogs.slice(0, 500),
        updatedAt: Date.now(),
      };
      store.put(payload, VAULT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
