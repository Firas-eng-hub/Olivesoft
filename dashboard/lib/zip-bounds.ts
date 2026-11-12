import { inflateRawSync } from "node:zlib";

/** Limits for an uploaded DOCX (a zip). Real inflated sizes are measured, never trusted from the headers. */
export const ZIP_MAX_ENTRIES = 1000;
export const ZIP_MAX_ENTRY_BYTES = 32 * 1024 * 1024;
export const ZIP_MAX_TOTAL_BYTES = 64 * 1024 * 1024;

type ZipCheck = { ok: true } | { ok: false; reason: string };

/**
 * Walks the central directory and inflates every entry with a hard output cap, so a decompression bomb is
 * rejected here, before the same bytes reach n8n's Compression node. Only stored and deflate entries are allowed.
 */
export function checkZipBounds(bytes: Uint8Array): ZipCheck {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const bad = (reason: string): ZipCheck => ({ ok: false, reason });
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return bad("no central directory");
  const count = buf.readUInt16LE(eocd + 10), dirSize = buf.readUInt32LE(eocd + 12), dirOffset = buf.readUInt32LE(eocd + 16);
  if (count === 0 || count > ZIP_MAX_ENTRIES) return bad("entry count");
  if (dirOffset + dirSize > eocd) return bad("central directory out of range");
  let at = dirOffset, total = 0;
  for (let n = 0; n < count; n++) {
    if (at + 46 > buf.length || buf.readUInt32LE(at) !== 0x02014b50) return bad("central directory entry");
    const method = buf.readUInt16LE(at + 10), compressed = buf.readUInt32LE(at + 20), declared = buf.readUInt32LE(at + 24);
    const nameLen = buf.readUInt16LE(at + 28), extraLen = buf.readUInt16LE(at + 30), commentLen = buf.readUInt16LE(at + 32);
    const local = buf.readUInt32LE(at + 42);
    at += 46 + nameLen + extraLen + commentLen;
    if (method !== 0 && method !== 8) return bad("compression method");
    if (compressed === 0xffffffff || declared === 0xffffffff || local === 0xffffffff) return bad("zip64 is not supported");
    if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) return bad("local header");
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    if (start + compressed > buf.length) return bad("entry out of range");
    const data = buf.subarray(start, start + compressed);
    let actual: number;
    if (method === 0) actual = data.length;
    else {
      try { actual = inflateRawSync(data, { maxOutputLength: ZIP_MAX_ENTRY_BYTES }).length; }
      catch { return bad("entry is damaged or too large"); }
    }
    total += actual;
    if (actual > ZIP_MAX_ENTRY_BYTES || total > ZIP_MAX_TOTAL_BYTES) return bad("expanded size");
  }
  return { ok: true };
}
