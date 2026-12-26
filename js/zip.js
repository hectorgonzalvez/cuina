// Minimal ZIP reader and writer. Entries are stored uncompressed: photos are
// already compressed, and the file still opens in any ZIP program.

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

// files: [{ name, bytes: Uint8Array }] → Blob
export function writeZip(files, now = new Date()) {
  const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1;
  const date = (now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate();
  const parts = [], central = [];
  let offset = 0, size = 0;
  for (const { name, bytes } of files) {
    const id = new TextEncoder().encode(name), crc = crc32(bytes);
    // Fields shared by the local and the central header, from "version needed" on
    const common = v => {
      v.setUint16(0, 20, true); v.setUint16(2, 0x0800, true); v.setUint16(6, time, true); v.setUint16(8, date, true);
      v.setUint32(10, crc, true); v.setUint32(14, bytes.length, true); v.setUint32(18, bytes.length, true); v.setUint16(22, id.length, true);
    };
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    common(new DataView(local.buffer, 4));
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); entry.setUint32(42, offset, true);
    common(new DataView(entry.buffer, 6));
    parts.push(local.buffer, id, bytes);
    central.push(entry.buffer, id);
    offset += 30 + id.length + bytes.length;
    size += 46 + id.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}

async function inflate(bytes) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
}

// Returns Map name → Uint8Array. Throws if the file is damaged.
export async function readZip(buffer) {
  const v = new DataView(buffer), all = new Uint8Array(buffer), out = new Map();
  let end = buffer.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a zip');
  let p = v.getUint32(end + 16, true);
  for (let i = v.getUint16(end + 10, true); i > 0; i--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('bad zip entry');
    const method = v.getUint16(p + 10, true), crc = v.getUint32(p + 16, true), size = v.getUint32(p + 20, true);
    const n = v.getUint16(p + 28, true), local = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(all.subarray(p + 46, p + 46 + n));
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = all.subarray(start, start + size);
    if (method !== 0 && method !== 8) throw new Error('unsupported zip method');
    const bytes = method === 8 ? await inflate(raw) : raw;
    if (crc32(bytes) !== crc) throw new Error('damaged zip entry');
    if (!name.endsWith('/')) out.set(name, bytes);
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}
