// =========================================================================
// CHARACTER-SCOPED PORTRAIT STORE (IndexedDB + In-Memory Fallback)
// Persists custom uploaded 640x640 WebP base photos & generated expressions
// keyed by characterId so switching characters never overwrites "alice".
// =========================================================================

export const PORTRAIT_DB_NAME = 'companion_portraits_db_v1';
export const PORTRAIT_DB_STORE = 'portraits';
export const GENERATED_PORTRAITS_LS_KEY = 'alice_generated_portraits_v1';

const memoryFallbackStore = new Map();

function _readLsPortraitsMap() {
  try {
    const raw = window.localStorage?.getItem(GENERATED_PORTRAITS_LS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

function _writeLsPortraitRecord(record) {
  try {
    const map = _readLsPortraitsMap();
    map[record.id] = record;
    window.localStorage?.setItem(GENERATED_PORTRAITS_LS_KEY, JSON.stringify(map));
    return true;
  } catch (_) {
    return false;
  }
}

function _deleteLsPortraitsForChar(cid) {
  try {
    const map = _readLsPortraitsMap();
    let changed = false;
    for (const [id, rec] of Object.entries(map)) {
      if (rec?.characterId === cid) {
        delete map[id];
        changed = true;
      }
    }
    if (changed) {
      window.localStorage?.setItem(GENERATED_PORTRAITS_LS_KEY, JSON.stringify(map));
    }
  } catch (_) {}
}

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

export function makeGeneratedPortraitRecordId(characterId, outfitKey, exprKey, refId = '') {
  const base = `${String(characterId || 'alice')}::${String(outfitKey || 'red')}::${String(exprKey || 'warm')}`;
  return refId ? `${base}::${String(refId)}` : base;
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
    if (!db) {
      _writeLsPortraitRecord(record);
      return true;
    }
    await new Promise((resolve, reject) => {
      const tx = db.transaction(PORTRAIT_DB_STORE, 'readwrite');
      tx.objectStore(PORTRAIT_DB_STORE).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (_) {
    _writeLsPortraitRecord(record);
    return true;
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
  const lsRec = _readLsPortraitsMap()[id];
  if (lsRec?.dataUrl) {
    memoryFallbackStore.set(id, lsRec);
    return lsRec;
  }
  return memoryFallbackStore.get(id) || null;
}

export async function deleteCharacterBasePhotoFromDB(characterId) {
  if (!characterId) return false;
  const id = makeBasePhotoRecordId(characterId);
  memoryFallbackStore.delete(id);
  try {
    const map = _readLsPortraitsMap();
    if (id in map) {
      delete map[id];
      window.localStorage?.setItem(GENERATED_PORTRAITS_LS_KEY, JSON.stringify(map));
    }
  } catch (_) {}
  try {
    const db = await openPortraitStoreDB();
    if (db) {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(PORTRAIT_DB_STORE, 'readwrite');
        tx.objectStore(PORTRAIT_DB_STORE).delete(id);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    }
    return true;
  } catch (_) {
    return true;
  }
}

export async function saveCharacterPortraitToDB(
  characterId,
  outfitKey,
  exprKey,
  { dataUrl, thumbUrl = '', chromaHint = 'green', refId = '', aspect = 1.0 } = {},
) {
  if (!characterId || !outfitKey || !exprKey || !dataUrl) return false;
  const cid = String(characterId);
  const outfit = String(outfitKey);
  const expr = String(exprKey);
  const resolvedRefId = String(refId || (cid === 'alice' ? 'default' : `base_${cid}`));
  const record = {
    id: makeGeneratedPortraitRecordId(cid, outfit, expr, resolvedRefId),
    characterId: cid,
    kind: 'expr',
    outfit,
    exprKey: expr,
    refId: resolvedRefId,
    chromaHint: String(chromaHint || 'green'),
    aspect: Number.isFinite(Number(aspect)) ? Number(aspect) : 1.0,
    thumbUrl: String(thumbUrl || ''),
    dataUrl: String(dataUrl),
    updatedAt: Date.now(),
  };
  memoryFallbackStore.set(record.id, record);
  try {
    const db = await openPortraitStoreDB();
    if (!db) {
      _writeLsPortraitRecord(record);
      return true;
    }
    await new Promise((resolve, reject) => {
      const tx = db.transaction(PORTRAIT_DB_STORE, 'readwrite');
      tx.objectStore(PORTRAIT_DB_STORE).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (_) {
    _writeLsPortraitRecord(record);
    return true;
  }
}

export async function loadCharacterPortraitFromDB(characterId, outfitKey, exprKey, refId = '') {
  if (!characterId || !outfitKey || !exprKey) return null;
  const cid = String(characterId);
  const outfit = String(outfitKey);
  const expr = String(exprKey);
  const resolvedRefId = String(refId || (cid === 'alice' ? 'default' : `base_${cid}`));
  const candidateIds = [
    makeGeneratedPortraitRecordId(cid, outfit, expr, resolvedRefId),
    makeGeneratedPortraitRecordId(cid, outfit, expr),
  ];

  for (const cand of candidateIds) {
    const mem = memoryFallbackStore.get(cand);
    if (mem?.dataUrl) return mem;
  }

  try {
    const db = await openPortraitStoreDB();
    if (db) {
      for (const cand of candidateIds) {
        const rec = await new Promise((resolve, reject) => {
          const tx = db.transaction(PORTRAIT_DB_STORE, 'readonly');
          const req = tx.objectStore(PORTRAIT_DB_STORE).get(cand);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => reject(req.error);
        });
        if (rec?.dataUrl) {
          memoryFallbackStore.set(rec.id, rec);
          return rec;
        }
      }
    }
  } catch (_) {}

  const lsMap = _readLsPortraitsMap();
  for (const cand of candidateIds) {
    if (lsMap[cand]?.dataUrl) {
      memoryFallbackStore.set(cand, lsMap[cand]);
      return lsMap[cand];
    }
  }
  return null;
}

export async function loadCharacterPortraitsFromDB(characterId) {
  if (!characterId) return [];
  const cid = String(characterId);
  const merged = new Map();
  const absorb = (rows) => {
    for (const r of rows || []) {
      if (!r || r.characterId !== cid || r.kind !== 'expr' || typeof r.dataUrl !== 'string') continue;
      const slotKey = `${r.outfit}::${r.exprKey}::${r.refId || ''}`;
      const existing = merged.get(slotKey);
      if (!existing || (Number(r.updatedAt) || 0) >= (Number(existing.updatedAt) || 0)) {
        merged.set(slotKey, r);
      }
      memoryFallbackStore.set(r.id, r);
    }
  };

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
      absorb(rows);
    }
  } catch (_) {}

  absorb(Object.values(_readLsPortraitsMap()));
  absorb(Array.from(memoryFallbackStore.values()));
  return Array.from(merged.values());
}

export async function deleteCharacterPortraitsFromDB(characterId) {
  if (!characterId) return false;
  const cid = String(characterId);
  for (const [k, v] of Array.from(memoryFallbackStore.entries())) {
    if (v?.characterId === cid) memoryFallbackStore.delete(k);
  }
  _deleteLsPortraitsForChar(cid);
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
