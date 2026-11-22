// =========================================================================
// CHARACTER-SCOPED PORTRAIT STORE (IndexedDB + In-Memory Fallback)
// Persists custom uploaded 640x640 WebP base photos & generated expressions
// keyed by characterId so switching characters never overwrites "alice".
// =========================================================================

export const PORTRAIT_DB_NAME = 'companion_portraits_db_v1';
export const PORTRAIT_DB_STORE = 'portraits';

const memoryFallbackStore = new Map();

export function openPortraitStoreDB() {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    try {
      const req = indexedDB.open(PORTRAIT_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(PORTRAIT_DB_STORE)) {
          const store = db.createObjectStore(PORTRAIT_DB_STORE, { keyPath: 'id' });
          store.createIndex('by_character', 'characterId', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (_) {
      resolve(null);
    }
  });
}

export function makeBasePhotoRecordId(characterId) {
  return `${String(characterId || 'alice')}::base`;
}

export function makeGeneratedPortraitRecordId(characterId, outfitKey, exprKey) {
  return `${String(characterId || 'alice')}::${String(outfitKey || 'red')}::${String(exprKey || 'warm')}`;
}

export async function saveCharacterBasePhotoToDB(characterId, refPhoto) {
  if (!characterId || !refPhoto?.dataUrl) return false;
  const record = {
    id: makeBasePhotoRecordId(characterId),
    characterId: String(characterId),
    kind: 'base',
    name: String(refPhoto.name || 'character_photo.webp'),
    mimeType: String(refPhoto.mimeType || 'image/webp'),
    dataUrl: String(refPhoto.dataUrl),
    updatedAt: Date.now(),
  };
  memoryFallbackStore.set(record.id, record);
  try {
    const db = await openPortraitStoreDB();
    if (!db) return true;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(PORTRAIT_DB_STORE, 'readwrite');
      tx.objectStore(PORTRAIT_DB_STORE).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (_) {
    return false;
  }
}

export async function loadCharacterBasePhotoFromDB(characterId) {
  if (!characterId) return null;
  const id = makeBasePhotoRecordId(characterId);
  try {
    const db = await openPortraitStoreDB();
    if (db) {
      const rec = await new Promise((resolve, reject) => {
        const tx = db.transaction(PORTRAIT_DB_STORE, 'readonly');
        const req = tx.objectStore(PORTRAIT_DB_STORE).get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
      if (rec?.dataUrl) {
        memoryFallbackStore.set(id, rec);
        return rec;
      }
    }
  } catch (_) {}
  return memoryFallbackStore.get(id) || null;
}

export async function saveCharacterPortraitToDB(characterId, outfitKey, exprKey, { dataUrl, chromaHint = 'green' } = {}) {
  if (!characterId || !outfitKey || !exprKey || !dataUrl) return false;
  const record = {
    id: makeGeneratedPortraitRecordId(characterId, outfitKey, exprKey),
    characterId: String(characterId),
    kind: 'expr',
    outfit: String(outfitKey),
    exprKey: String(exprKey),
    chromaHint: String(chromaHint || 'green'),
    dataUrl: String(dataUrl),
    updatedAt: Date.now(),
  };
  memoryFallbackStore.set(record.id, record);
  try {
    const db = await openPortraitStoreDB();
    if (!db) return true;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(PORTRAIT_DB_STORE, 'readwrite');
      tx.objectStore(PORTRAIT_DB_STORE).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (_) {
    return false;
  }
}

export async function loadCharacterPortraitsFromDB(characterId) {
  if (!characterId) return [];
  const cid = String(characterId);
  try {
    const db = await openPortraitStoreDB();
    if (db) {
      const rows = await new Promise((resolve, reject) => {
        const tx = db.transaction(PORTRAIT_DB_STORE, 'readonly');
        const store = tx.objectStore(PORTRAIT_DB_STORE);
        const req = store.indexNames.contains('by_character')
          ? store.index('by_character').getAll(cid)
          : store.getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
      return rows.filter((r) => r && r.characterId === cid && r.kind === 'expr' && typeof r.dataUrl === 'string');
    }
  } catch (_) {}
  return Array.from(memoryFallbackStore.values()).filter(
    (r) => r && r.characterId === cid && r.kind === 'expr'
  );
}

export async function deleteCharacterPortraitsFromDB(characterId) {
  if (!characterId) return false;
  const cid = String(characterId);
  for (const [k, v] of Array.from(memoryFallbackStore.entries())) {
    if (v?.characterId === cid) memoryFallbackStore.delete(k);
  }
  try {
    const db = await openPortraitStoreDB();
    if (!db) return true;
    const rows = await new Promise((resolve, reject) => {
      const tx = db.transaction(PORTRAIT_DB_STORE, 'readonly');
      const req = tx.objectStore(PORTRAIT_DB_STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction(PORTRAIT_DB_STORE, 'readwrite');
      const store = tx.objectStore(PORTRAIT_DB_STORE);
      for (const r of rows) {
        if (r && r.characterId === cid) store.delete(r.id);
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (_) {
    return false;
  }
}
