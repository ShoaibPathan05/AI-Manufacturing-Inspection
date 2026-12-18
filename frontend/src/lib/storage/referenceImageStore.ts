const DB_NAME = 'inspectra_reference_blobs_v1';
const STORE_NAME = 'blobs';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

// Memory fallback when running inside test environments without IndexedDB
const memoryFallbackBlobs = new Map<string, Blob>();

/**
 * Persists a binary image Blob in browser IndexedDB (never JSON-encoding raw files
 * into localStorage/database rows) and returns its lightweight storage URI.
 */
export async function saveReferenceBlob(referenceId: string, file: Blob): Promise<string> {
  const storageKey = `idb-ref://${referenceId}`;
  memoryFallbackBlobs.set(storageKey, file);

  const db = await openDb();
  if (!db) return storageKey;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(file, storageKey);
      tx.oncomplete = () => {
        db.close();
        resolve(storageKey);
      };
      tx.onerror = () => {
        db.close();
        resolve(storageKey);
      };
    } catch {
      db.close();
      resolve(storageKey);
    }
  });
}

export async function saveVideoCropBlob(inspectionId: string, file: Blob): Promise<string> {
  const storageKey = `idb-crop://${inspectionId}`;
  memoryFallbackBlobs.set(storageKey, file);

  const db = await openDb();
  if (!db) return storageKey;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(file, storageKey);
      tx.oncomplete = () => {
        db.close();
        resolve(storageKey);
      };
      tx.onerror = () => {
        db.close();
        resolve(storageKey);
      };
    } catch {
      db.close();
      resolve(storageKey);
    }
  });
}

export async function loadReferenceBlobUrl(storageUri: string): Promise<string | null> {
  if (!storageUri.startsWith('idb-ref://') && !storageUri.startsWith('idb-crop://')) {
    return storageUri || null;
  }

  const memBlob = memoryFallbackBlobs.get(storageUri);
  if (memBlob && typeof URL.createObjectURL === 'function') {
    return URL.createObjectURL(memBlob);
  }

  const db = await openDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(storageUri);
      req.onsuccess = () => {
        db.close();
        const blob = req.result as Blob | undefined;
        if (blob && typeof URL.createObjectURL === 'function') {
          memoryFallbackBlobs.set(storageUri, blob);
          resolve(URL.createObjectURL(blob));
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function deleteReferenceBlob(storageUri: string): Promise<void> {
  memoryFallbackBlobs.delete(storageUri);
  if (!storageUri.startsWith('idb-ref://') && !storageUri.startsWith('idb-crop://')) return;
  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(storageUri);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
