// Pure zero-dependency ZIP (STORE + deflate-raw unpack) & PNG alPk Card Pack bridge
import { inflateRawPure } from './zipInflateRaw.js';

const PNG_SIG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ALPK_TYPE = new Uint8Array([0x61, 0x6c, 0x50, 0x6b]); // 'alPk'
const CLIPBOARD_PREFIX = 'ALICEPACK1:';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    t[i] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function crc32WithPrefix(prefixBytes, dataBytes) {
  let c = 0xffffffff;
  for (let i = 0; i < prefixBytes.length; i++) {
    c = CRC_TABLE[(c ^ prefixBytes[i]) & 0xff] ^ (c >>> 8);
  }
  for (let i = 0; i < dataBytes.length; i++) {
    c = CRC_TABLE[(c ^ dataBytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function sanitizeZipEntryName(name) {
  const raw = String(name || '').replace(/\\/g, '/').trim();
  if (!raw || raw.includes('\0') || raw.startsWith('/')) {
    throw new Error(`Unsafe ZIP entry path: ${name}`);
  }
  const parts = raw.split('/').filter(Boolean);
  if (parts.length === 0 || parts.some((p) => p === '.' || p === '..')) {
    throw new Error(`Unsafe ZIP entry traversal: ${name}`);
  }
  return parts.join('/');
}

export function bytesToBase64(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('base64');
  }
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    bin += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function base64ToBytes(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  if (!clean) return new Uint8Array(0);
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(clean, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function bytesToDataUrl(bytes, mime = 'image/webp') {
  return `data:${mime};base64,${bytesToBase64(bytes)}`;
}

export function encodeStoreZip(entries) {
  const encoder = new TextEncoder();
  const list = Array.isArray(entries) ? entries : [];
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const safeName = sanitizeZipEntryName(item.name);
    const nameBytes = encoder.encode(safeName);
    const dataBytes = typeof item.data === 'string'
      ? encoder.encode(item.data)
      : (item.data instanceof Uint8Array ? item.data : new Uint8Array(item.data || 0));
    const crc = crc32(dataBytes);
    const size = dataBytes.length >>> 0;

    // Local File Header (30 bytes + name)
    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);      // version needed
    lv.setUint16(6, 0x0800, true);  // UTF-8 filename flag
    lv.setUint16(8, 0, true);       // method 0 = STORE
    lv.setUint16(10, 0, true);      // mod time
    lv.setUint16(12, 0x5421, true); // mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);      // extra len
    lfh.set(nameBytes, 30);

    localParts.push(lfh, dataBytes);

    // Central Directory Header (46 bytes + name)
    const cdh = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);      // version made by
    cv.setUint16(6, 20, true);      // version needed
    cv.setUint16(8, 0x0800, true);  // UTF-8 flag
    cv.setUint16(10, 0, true);      // method 0 = STORE
    cv.setUint16(12, 0, true);      // mod time
    cv.setUint16(14, 0x5421, true); // mod date
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);

    centralParts.push(cdh);
    offset += lfh.length + dataBytes.length;
  }

  let cdSize = 0;
  for (const part of centralParts) cdSize += part.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, list.length, true);
  ev.setUint16(10, list.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of localParts) {
    out.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    out.set(part, pos);
    pos += part.length;
  }
  out.set(eocd, pos);
  return out;
}

export async function inflateRawBytes(compressed) {
  const u8 = compressed instanceof Uint8Array ? compressed : new Uint8Array(compressed);
  if (typeof DecompressionStream === 'function' && typeof Response === 'function') {
    try {
      const ds = new DecompressionStream('deflate-raw');
      const readPromise = new Response(ds.readable).arrayBuffer();
      const writer = ds.writable.getWriter();
      await writer.write(u8);
      await writer.close();
      return new Uint8Array(await readPromise);
    } catch (_) {
      return inflateRawPure(u8);
    }
  }
  return inflateRawPure(u8);
}

export async function decodeZipEntries(bytes, opts = {}) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const maxEntries = opts.maxEntries ?? 256;
  const maxEntryBytes = opts.maxEntryBytes ?? (20 * 1024 * 1024);
  const maxTotalBytes = opts.maxTotalBytes ?? (80 * 1024 * 1024);

  if (u8.length < 22) throw new Error('Invalid ZIP: file too small');
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);

  // Locate End of Central Directory (EOCD)
  let eocdOffset = -1;
  const minOffset = Math.max(0, u8.length - 65557);
  for (let i = u8.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('Invalid ZIP: missing EOCD');

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (totalEntries > maxEntries) throw new Error(`ZIP exceeds max entries (${maxEntries})`);

  const decoder = new TextDecoder('utf-8');
  const entries = new Map();
  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (cursor + 46 > u8.length || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error('Invalid ZIP: corrupt central directory');
    }
    const method = view.getUint16(cursor + 10, true);
    const expectedCrc = view.getUint32(cursor + 16, true);
    const compSize = view.getUint32(cursor + 20, true);
    const uncompSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);

    const rawName = decoder.decode(u8.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor += 46 + nameLen + extraLen + commentLen;

    if (rawName.endsWith('/')) continue; // skip directory markers
    const safeName = sanitizeZipEntryName(rawName);
    if (uncompSize > maxEntryBytes) throw new Error(`ZIP entry too large: ${safeName}`);
    totalUncompressed += uncompSize;
    if (totalUncompressed > maxTotalBytes) throw new Error('ZIP total uncompressed size exceeds limit');

    if (localOffset + 30 > u8.length || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error(`Invalid ZIP local header for ${safeName}`);
    }
    const lNameLen = view.getUint16(localOffset + 26, true);
    const lExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    if (dataStart + compSize > u8.length) {
      throw new Error(`Truncated ZIP entry: ${safeName}`);
    }
    const payload = u8.subarray(dataStart, dataStart + compSize);
    let data;
    if (method === 0) {
      data = new Uint8Array(payload);
    } else if (method === 8) {
      data = await inflateRawBytes(payload);
    } else {
      throw new Error(`Unsupported ZIP compression method ${method} for ${safeName}`);
    }
    if (crc32(data) !== expectedCrc) {
      throw new Error(`CRC32 mismatch for ${safeName}`);
    }
    entries.set(safeName, data);
  }
  return entries;
}

function hasPngSignature(u8) {
  if (u8.length < 8) return false;
  for (let i = 0; i < 8; i++) {
    if (u8[i] !== PNG_SIG[i]) return false;
  }
  return true;
}

export function embedZipInPngCard(pngBytes, zipBytes) {
  const png = pngBytes instanceof Uint8Array ? pngBytes : new Uint8Array(pngBytes);
  const zip = zipBytes instanceof Uint8Array ? zipBytes : new Uint8Array(zipBytes);
  if (!hasPngSignature(png)) throw new Error('Invalid PNG signature');

  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let pos = 8;
  let iendPos = -1;
  while (pos + 12 <= png.length) {
    const len = view.getUint32(pos, false);
    const type = view.getUint32(pos + 4, false);
    if (type === 0x49454e44) { // IEND
      iendPos = pos;
      break;
    }
    pos += 12 + len;
  }
  if (iendPos < 0) throw new Error('Invalid PNG: missing IEND chunk');

  const chunk = new Uint8Array(12 + zip.length);
  const cv = new DataView(chunk.buffer);
  cv.setUint32(0, zip.length, false);
  chunk.set(ALPK_TYPE, 4);
  chunk.set(zip, 8);
  cv.setUint32(8 + zip.length, crc32WithPrefix(ALPK_TYPE, zip), false);

  const tail = png.subarray(iendPos);
  const out = new Uint8Array(iendPos + chunk.length + tail.length);
  out.set(png.subarray(0, iendPos), 0);
  out.set(chunk, iendPos);
  out.set(tail, iendPos + chunk.length);
  return out;
}

export function extractZipFromPngCard(pngBytes) {
  const png = pngBytes instanceof Uint8Array ? pngBytes : new Uint8Array(pngBytes);
  if (!hasPngSignature(png)) return null;
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let pos = 8;
  while (pos + 12 <= png.length) {
    const len = view.getUint32(pos, false);
    const type = view.getUint32(pos + 4, false);
    if (pos + 12 + len > png.length) break;
    if (type === 0x616c506b) { // 'alPk'
      const payload = png.subarray(pos + 8, pos + 8 + len);
      const expectedCrc = view.getUint32(pos + 8 + len, false);
      if (crc32WithPrefix(ALPK_TYPE, payload) !== expectedCrc) {
        throw new Error('Corrupt alPk chunk in Portrait Pack Card PNG');
      }
      return new Uint8Array(payload);
    }
    if (type === 0x49454e44) break;
    pos += 12 + len;
  }
  return null;
}

export function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(String(str || ''));
  return bytesToBase64(bytes);
}

export function encodePackClipboardText(zipBytes) {
  return CLIPBOARD_PREFIX + bytesToBase64(zipBytes);
}

const GBOARD_TRUNCATION_MSG = 'Gboard truncated paste at 20,000 chars — tap 📥 Paste Pack directly in the APK, long-press → Android Paste, or use Gboard Parts!';

export function splitPackClipboardText(text, maxChars = 18000) {
  const raw = String(text || '').trim();
  if (raw.length <= maxChars) return [raw];
  const body = raw.startsWith(CLIPBOARD_PREFIX) ? raw.slice(CLIPBOARD_PREFIX.length) : raw;
  const packId = crc32(new TextEncoder().encode(body)).toString(16).padStart(8, '0').slice(0, 6);
  const headerBudget = 34;
  const chunkLen = Math.max(1000, maxChars - headerBudget);
  const total = Math.ceil(body.length / chunkLen);
  const parts = [];
  for (let i = 0; i < total; i++) {
    const chunk = body.slice(i * chunkLen, (i + 1) * chunkLen);
    parts.push(`ALICEPACK1P:${i + 1}/${total}:${packId}:${chunk}`);
  }
  return parts;
}

const pendingPackParts = new Map();

export function resetPendingPackParts() {
  pendingPackParts.clear();
}

function assertNotGboardTruncated(raw) {
  const lines = String(raw || '').split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    if (line.length === 20000 && (/^ALICEPACK1:/i.test(line) || /^ALICEPACK1P:/i.test(line))) {
      throw new Error(GBOARD_TRUNCATION_MSG);
    }
  }
}

function parseMultiPartSegments(raw) {
  const segments = String(raw || '').split(/(?=ALICEPACK1P:)/i);
  const parsed = [];
  for (const seg of segments) {
    const m = seg.trim().match(/^ALICEPACK1P:(\d+)\/(\d+):([a-z0-9]+):([A-Za-z0-9+/=\s]+)$/i);
    if (!m) continue;
    const idx = Number(m[1]);
    const total = Number(m[2]);
    const packId = m[3].toLowerCase();
    const chunk = m[4].replace(/\s+/g, '');
    if (idx >= 1 && idx <= total && total >= 1 && chunk) {
      parsed.push({ idx, total, packId, chunk });
    }
  }
  return parsed;
}

export function ingestPackClipboardText(rawText) {
  const raw = String(rawText || '').trim();
  assertNotGboardTruncated(raw);
  if (raw.startsWith(CLIPBOARD_PREFIX)) {
    return { complete: true, zipBytes: base64ToBytes(raw.slice(CLIPBOARD_PREFIX.length)) };
  }
  const segments = parseMultiPartSegments(raw);
  if (segments.length === 0) {
    throw new Error('Clipboard text is not a valid ALICEPACK1 portrait pack');
  }
  const activePackId = segments[0].packId;
  const activeTotal = segments[0].total;
  let bucket = pendingPackParts.get(activePackId);
  if (!bucket || bucket.total !== activeTotal) {
    bucket = { total: activeTotal, byIdx: new Map() };
    pendingPackParts.set(activePackId, bucket);
  }
  for (const s of segments) {
    if (s.packId === activePackId && s.total === activeTotal) {
      bucket.byIdx.set(s.idx, s.chunk);
    }
  }
  if (bucket.byIdx.size >= bucket.total) {
    let joined = '';
    for (let i = 1; i <= bucket.total; i++) {
      joined += bucket.byIdx.get(i) || '';
    }
    pendingPackParts.delete(activePackId);
    return { complete: true, zipBytes: base64ToBytes(joined) };
  }
  const missingParts = [];
  for (let i = 1; i <= bucket.total; i++) {
    if (!bucket.byIdx.has(i)) missingParts.push(i);
  }
  return {
    complete: false,
    receivedCount: bucket.byIdx.size,
    total: bucket.total,
    missingParts,
    packId: activePackId,
  };
}

export function decodePackClipboardText(text) {
  const raw = String(text || '').trim();
  assertNotGboardTruncated(raw);
  if (raw.startsWith(CLIPBOARD_PREFIX)) {
    return base64ToBytes(raw.slice(CLIPBOARD_PREFIX.length));
  }
  const segments = parseMultiPartSegments(raw);
  if (segments.length > 0) {
    const total = segments[0].total;
    const packId = segments[0].packId;
    const byIdx = new Map();
    for (const s of segments) {
      if (s.total === total && s.packId === packId) byIdx.set(s.idx, s.chunk);
    }
    if (byIdx.size < total) {
      const missing = [];
      for (let i = 1; i <= total; i++) {
        if (!byIdx.has(i)) missing.push(i);
      }
      throw new Error(`Missing Pack Part(s) ${missing.join(', ')} of ${total}`);
    }
    let joined = '';
    for (let i = 1; i <= total; i++) joined += byIdx.get(i);
    return base64ToBytes(joined);
  }
  throw new Error('Clipboard text is not a valid ALICEPACK1 portrait pack');
}

export async function detectAndUnpackPortraitContainer(input) {
  if (typeof input === 'string') {
    const zipBytes = decodePackClipboardText(input);
    return decodeZipEntries(zipBytes);
  }
  const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (u8.length >= 4 && u8[0] === 0x50 && u8[1] === 0x4b) {
    return decodeZipEntries(u8);
  }
  if (hasPngSignature(u8)) {
    const embedded = extractZipFromPngCard(u8);
    if (!embedded) {
      throw new Error('This PNG does not contain an embedded Alice Portrait Pack (alPk chunk)');
    }
    return decodeZipEntries(embedded);
  }
  throw new Error('Unsupported file format — choose a .zip Portrait Pack or .png Pack Card');
}
