'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// Precompute CRC32 for valid PNG chunks.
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

function clamp(v, lo = 0, hi = 255) {
  return Math.max(lo, Math.min(hi, Math.round(v)));
}

function blendPixel(buf, size, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= size || y >= size || a <= 0) return;
  const idx = (y * size + x) * 4;
  const sa = a / 255;
  const da = buf[idx + 3] / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return;
  buf[idx] = clamp((r * sa + buf[idx] * da * (1 - sa)) / outA);
  buf[idx + 1] = clamp((g * sa + buf[idx + 1] * da * (1 - sa)) / outA);
  buf[idx + 2] = clamp((b * sa + buf[idx + 2] * da * (1 - sa)) / outA);
  buf[idx + 3] = clamp(outA * 255);
}

function fillEllipse(buf, size, cx, cy, rx, ry, r, g, b, a = 255) {
  const minX = Math.max(0, Math.floor(cx - rx - 1));
  const maxX = Math.min(size - 1, Math.ceil(cx + rx + 1));
  const minY = Math.max(0, Math.floor(cy - ry - 1));
  const maxY = Math.min(size - 1, Math.ceil(cy + ry + 1));
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= 1.0) {
        const edge = d > 0.88 ? (1 - d) / 0.12 : 1;
        blendPixel(buf, size, x, y, r, g, b, a * edge);
      }
    }
  }
}

function fillTriangle(buf, size, p1, p2, p3, r, g, b, a = 255) {
  const minX = Math.max(0, Math.floor(Math.min(p1[0], p2[0], p3[0])));
  const maxX = Math.min(size - 1, Math.ceil(Math.max(p1[0], p2[0], p3[0])));
  const minY = Math.max(0, Math.floor(Math.min(p1[1], p2[1], p3[1])));
  const maxY = Math.min(size - 1, Math.ceil(Math.max(p1[1], p2[1], p3[1])));
  const sign = (x1, y1, x2, y2, x3, y3) => (x1 - x3) * (y2 - y3) - (x2 - x3) * (y1 - y3);

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const d1 = sign(x, y, p1[0], p1[1], p2[0], p2[1]);
      const d2 = sign(x, y, p2[0], p2[1], p3[0], p3[1]);
      const d3 = sign(x, y, p3[0], p3[1], p1[0], p1[1]);
      const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
      const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
      if (!(hasNeg && hasPos)) {
        blendPixel(buf, size, x, y, r, g, b, a);
      }
    }
  }
}

/**
 * Draw the glowing Aura sky-spirit creature icon into an RGBA pixel buffer
 * and encode it as a PNG buffer.
 */
function createCreaturePng(size = 256) {
  const rgba = Buffer.alloc(size * size * 4);
  const s = size / 256;

  // Ambient circular cyan halo background
  const cx = 128 * s;
  const cy = 136 * s;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot(x - cx, y - cy) / (118 * s);
      if (dist < 1) {
        const a = Math.pow(1 - dist, 1.8) * 145;
        blendPixel(rgba, size, x, y, 22, 165, 228, a);
      }
    }
  }

  // Rounded dark sapphire badge behind creature so Windows taskbar icon pops sharply
  fillEllipse(rgba, size, cx, 130 * s, 108 * s, 108 * s, 10, 22, 42, 240);
  fillEllipse(rgba, size, cx, 128 * s, 101 * s, 101 * s, 16, 42, 74, 180);

  // Perked fox-sprite ears
  fillTriangle(rgba, size, [72 * s, 118 * s], [64 * s, 40 * s], [118 * s, 88 * s], 218, 247, 255, 255);
  fillTriangle(rgba, size, [184 * s, 118 * s], [192 * s, 40 * s], [138 * s, 88 * s], 218, 247, 255, 255);
  fillTriangle(rgba, size, [79 * s, 108 * s], [74 * s, 58 * s], [110 * s, 90 * s], 72, 228, 255, 235);
  fillTriangle(rgba, size, [177 * s, 108 * s], [182 * s, 58 * s], [146 * s, 90 * s], 72, 228, 255, 235);

  // Small translucent side wings
  fillEllipse(rgba, size, 52 * s, 154 * s, 26 * s, 14 * s, 140, 236, 255, 195);
  fillEllipse(rgba, size, 204 * s, 154 * s, 26 * s, 14 * s, 140, 236, 255, 195);

  // Marshmallow spirit body (cool rim + luminous white-cyan face)
  fillEllipse(rgba, size, cx, 142 * s, 72 * s, 74 * s, 76, 186, 238, 255);
  fillEllipse(rgba, size, 124 * s, 134 * s, 66 * s, 66 * s, 212, 246, 255, 255);
  fillEllipse(rgba, size, 120 * s, 122 * s, 48 * s, 42 * s, 246, 253, 255, 220);

  // Rosy cheeks
  fillEllipse(rgba, size, 88 * s, 148 * s, 12 * s, 7 * s, 255, 146, 182, 135);
  fillEllipse(rgba, size, 168 * s, 148 * s, 12 * s, 7 * s, 255, 146, 182, 135);

  // Glossy obsidian eyes with cyan iris glow + catchlights
  [102 * s, 154 * s].forEach((ex) => {
    fillEllipse(rgba, size, ex, 132 * s, 12.5 * s, 14.5 * s, 12, 31, 56, 255);
    fillEllipse(rgba, size, ex, 138 * s, 8 * s, 4.5 * s, 56, 232, 255, 195);
    fillEllipse(rgba, size, ex - 4 * s, 126 * s, 4.2 * s, 4.2 * s, 255, 255, 255, 255);
    fillEllipse(rgba, size, ex + 4 * s, 136 * s, 2.0 * s, 2.0 * s, 255, 255, 255, 255);
  });

  // Sweet smiling mouth & glowing chest star
  fillEllipse(rgba, size, cx, 158 * s, 8 * s, 4 * s, 14, 34, 61, 255);
  fillEllipse(rgba, size, cx, 156 * s, 8 * s, 3 * s, 212, 246, 255, 255);
  fillEllipse(rgba, size, cx, 186 * s, 9 * s, 9 * s, 56, 232, 255, 235);
  fillEllipse(rgba, size, cx, 186 * s, 4.5 * s, 4.5 * s, 255, 255, 255, 255);

  // Encode PNG scanlines
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    raw[y * (1 + size * 4)] = 0;
    rgba.copy(raw, y * (1 + size * 4) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', zlib.deflateSync(raw)),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

/**
 * Wrap multiple PNG icon sizes into a valid Windows .ico binary file.
 * Modern Windows Vista+ natively supports PNG-compressed entries inside .ico.
 */
function createMultiSizeIco(sizes = [256, 64, 48, 32, 16]) {
  const images = sizes.map((sz) => ({ size: sz, png: createCreaturePng(sz) }));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // icon type
  header.writeUInt16LE(images.length, 4);

  const dirEntries = [];
  let offset = 6 + images.length * 16;

  for (const img of images) {
    const entry = Buffer.alloc(16);
    entry[0] = img.size >= 256 ? 0 : img.size;
    entry[1] = img.size >= 256 ? 0 : img.size;
    entry[2] = 0; // palette count
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(img.png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += img.png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...images.map((i) => i.png)]);
}

function generateAssets(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const png256 = createCreaturePng(256);
  const ico = createMultiSizeIco([256, 64, 48, 32, 16]);
  const pngPath = path.join(outDir, 'icon.png');
  const icoPath = path.join(outDir, 'icon.ico');
  fs.writeFileSync(pngPath, png256);
  fs.writeFileSync(icoPath, ico);
  return { pngPath, icoPath, pngSize: png256.length, icoSize: ico.length };
}

if (require.main === module) {
  const targetDir = path.join(__dirname, '..', 'assets');
  const result = generateAssets(targetDir);
  console.log(`Generated Aura icons: ${result.pngPath} (${result.pngSize} bytes), ${result.icoPath} (${result.icoSize} bytes)`);
}

module.exports = { createCreaturePng, createMultiSizeIco, generateAssets };
