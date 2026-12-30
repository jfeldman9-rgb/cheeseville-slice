// Measures a picture the way GRAPHICS_PLAN.md does, and puts pictures side by side. Node only, no packages.
//   node tools/grade.mjs picture.png [more.png ...]                 the numbers, one line each
//   node tools/grade.mjs --beside=out.png before.png after.png      the pictures next to each other
// L* is brightness as the eye sees it: 0 is black, 100 is white.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';

// Eight-bit RGB and RGBA pictures without interlacing, which is what Chrome writes.
export function readPng(file) {
  const b = fs.readFileSync(file), parts = []; let at = 8, w, h, n;
  while (at < b.length) { const len = b.readUInt32BE(at), type = b.toString('latin1', at + 4, at + 8), d = b.subarray(at + 8, at + 8 + len); at += len + 12; if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); n = { 2: 3, 6: 4 }[d[9]]; if (d[8] !== 8 || !n || d[12]) throw new Error(`${file}: only plain 8-bit RGB or RGBA`); } else if (type === 'IDAT') parts.push(d); }
  const raw = zlib.inflateSync(Buffer.concat(parts)), row = w * n, px = Buffer.alloc(row * h), out = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)], s = y * (row + 1) + 1, o = y * row;
    for (let x = 0; x < row; x++) {
      const a = x >= n ? px[o + x - n] : 0, u = y ? px[o + x - row] : 0, c = x >= n && y ? px[o + x - row - n] : 0; let p = 0;
      if (f === 1) p = a; else if (f === 2) p = u; else if (f === 3) p = a + u >> 1; else if (f === 4) { const q = a + u - c, da = Math.abs(q - a), du = Math.abs(q - u), dc = Math.abs(q - c); p = da <= du && da <= dc ? a : du <= dc ? u : c; }
      px[o + x] = raw[s + x] + p;
    }
  }
  for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = px[i * n + k];
  return { w, h, data: out };
}
const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const v of b) c = TABLE[(c ^ v) & 255] ^ c >>> 8; return (c ^ 0xffffffff) >>> 0; };
export function writePng(file, { w, h, data }) {
  const raw = Buffer.alloc((w * 3 + 1) * h), chunk = (type, d) => { const t = Buffer.concat([Buffer.from(type, 'latin1'), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(t)); return Buffer.concat([l, t, c]); };
  for (let y = 0; y < h; y++) Buffer.from(data.buffer, data.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]));
}

const LIN = Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
export const lightness = (r, g, b) => { const y = LIN[r] * 0.2126 + LIN[g] * 0.7152 + LIN[b] * 0.0722; return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : y * 24389 / 27; };
// median: the middle L*. dark, bright: share of pixels under L* 15 and over L* 90. warm: share with a hue from 15 to 60 degrees and some colour in it.
export function stats({ data }, [from, to] = [0, data.length / 3]) {
  const seen = new Uint32Array(101), n = to - from; let sat = 0, warm = 0;
  for (let i = from; i < to; i++) {
    const r = data[i * 3], g = data[i * 3 + 1], b = data[i * 3 + 2], hi = Math.max(r, g, b), d = hi - Math.min(r, g, b); seen[Math.min(100, Math.round(lightness(r, g, b)))]++;
    if (!hi) continue; sat += d / hi; const hue = !d ? -1 : hi === r ? 60 * ((g - b) / d + 6) % 360 : hi === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4); if (d / hi > 0.08 && hue >= 15 && hue <= 60) warm++;
  }
  const part = q => { let c = 0; for (let l = 0; l <= 100; l++) if ((c += seen[l]) >= n * q) return l; return 100; }, share = (a, b) => { let c = 0; for (let l = a; l <= b; l++) c += seen[l]; return +(c / n * 100).toFixed(1); };
  return { median: part(0.5), low: part(0.1), high: part(0.9), dark: share(0, 14), bright: share(91, 100), warm: +(warm / n * 100).toFixed(1), saturation: +(sat / n * 100).toFixed(1) };
}
// Pictures next to each other with a thin gap. They must be equally tall.
export function beside(list, gap = 8) {
  const h = Math.max(...list.map(p => p.h)), w = list.reduce((a, p) => a + p.w, gap * (list.length - 1)), data = new Uint8Array(w * h * 3).fill(12); let x = 0;
  for (const p of list) { for (let y = 0; y < p.h; y++) data.set(p.data.subarray(y * p.w * 3, (y + 1) * p.w * 3), (y * w + x) * 3); x += p.w + gap; }
  return { w, h, data };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), out = args.find(a => a.startsWith('--beside='))?.slice(9), files = args.filter(a => !a.startsWith('--'));
  if (out) writePng(out, beside(files.map(readPng))); else for (const f of files) console.log(f.split('/').pop().padEnd(34), JSON.stringify(stats(readPng(f))));
}
