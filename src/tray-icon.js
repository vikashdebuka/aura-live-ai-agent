'use strict';

const zlib = require('zlib');

// Precompute CRC32 table for valid PNG chunk generation.
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Generate a 32x32 glowing cyan orb PNG buffer for the system tray icon
 * without requiring external image assets or native canvas libraries.
 */
function createTrayIconBuffer(size = 32) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const center = (size - 1) / 2;
  const maxR = size / 2;

  for (let y = 0; y < size; y++) {
    const rowOffset = y * (1 + size * 4);
    raw[rowOffset] = 0; // PNG filter type: None
    for (let x = 0; x < size; x++) {
      const dx = (x - center) / maxR;
      const dy = (y - center) / maxR;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const px = rowOffset + 1 + x * 4;

      if (dist >= 1) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
        continue;
      }

      // Soft outer halo + bright holographic core + subtle inner highlight
      const core = Math.max(0, 1 - dist / 0.72);
      const halo = Math.pow(Math.max(0, 1 - dist), 2.1);
      const ring = Math.exp(-Math.pow((dist - 0.68) / 0.08, 2));
      const spec = Math.exp(-Math.pow(Math.hypot(dx + 0.22, dy + 0.24) / 0.28, 2));

      const r = Math.min(255, Math.round(14 + core * 95 + spec * 155 + ring * 65));
      const g = Math.min(255, Math.round(115 + core * 130 + spec * 120 + ring * 140));
      const b = Math.min(255, Math.round(205 + core * 50 + spec * 50 + ring * 50));
      const a = Math.min(255, Math.round((halo * 0.75 + Math.pow(core, 1.3) * 0.95 + ring * 0.55) * 255));

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = a;
    }
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

module.exports = { createTrayIconBuffer };
