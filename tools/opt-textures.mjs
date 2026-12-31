// After bake-gate or bake-flipbooks: BASISU=/path/to/basisu node tools/opt-textures.mjs [--check]
// Basis Universal 1.16.3, e.g. @gpu-tex-enc/basis@1.16.4/bin/linux-x64/basisu-sse.
// Keep the lossless PNGs for unsupported devices and as sources for subsequent bakes.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { readPng, writePng } from './grade.mjs';
import { reach } from '../src/ktx-sheet.js';

const asset = path => fileURLToPath(new URL('../assets/' + path, import.meta.url));
export function save(file, data) {
  if (process.argv.includes('--check')) {
    if (!readFileSync(file).equals(Buffer.from(data))) throw Error('Rebake ' + file);
  } else writeFileSync(file, data);
  console.log(file, Buffer.byteLength(data), 'bytes,', gzipSync(data, { level: 9 }).length, 'gzipped');
}

// All channels are linear data. Box mips prevent ringing round hard masks.
// Give the two independent signals in the sheet and plan separate ETC1S blocks.
export function encode(files, out, quality, options = []) {
  const args = ['-ktx2', '-linear', '-mipmap', '-mip_filter', 'box', '-no_multithreading',
    '-comp_level', '2', '-q', String(quality), ...options, '-output_file', out];
  for (const f of files) args.push('-file', f);
  execFileSync(process.env.BASISU || 'basisu', args, { stdio: ['ignore', 'pipe', 'inherit'] });
  const data = readFileSync(out);
  if (data.readUInt32LE(20) > 1024 || data.readUInt32LE(24) > 1024) throw Error('Oversized texture ' + out);
  return data;
}

// Shorten the plan in Z without blending numbers from neighbouring stones.
// Keep the 16 tones and the high bit of each stone's seed at the centres
// of 32 bins, so small block errors cannot make the grain turn mid-stone.
function plan(src, file) {
  const { w, h, data } = readPng(src), px = new Uint8Array(w * 1024 * 3);
  for (let y = 0; y < 1024; y++) {
    const v = (y + .5) * h / 1024 - .5, j = Math.floor(v), f = v - j;
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3, i = (j * w + x) * 3;
      // Use the full red range for the bevel, which levels off by +58 mm.
      px[o] = Math.min(255, 2 * Math.round(data[i] * (1 - f) + data[i + w * 3] * f));
      px[o + 1] = (data[(Math.round(v) * w + x) * 3 + 1] & 248) + 4;
    }
  }
  writePng(file, { w, h: 1024, data: px });
  return file;
}

function bake() {
  const dir = mkdtempSync(join(tmpdir(), 'cv-ktx-'));
  try {
    const ra = ['-swizzle', 'rrrg', '-mip_clamp'], sharp = ['-no_endpoint_rdo', '-no_selector_rdo'];
    for (const [name, quality, options] of [
      ['bake/gate_plan', 242, [...ra, ...sharp]],
      ['bake/gate_shade', 196, ['-resample', '512', '512', '-swizzle', 'rggb', '-mip_clamp', ...sharp]],
      ['env/ground/stone', 210, []],
      ['fx/sheet', 170, ra],
    ]) {
      const src = asset(name + '.png');
      const image = name === 'bake/gate_plan' ? plan(src, join(dir, 'plan.png')) : src;
      save(asset(name + '.ktx2'), encode([image], join(dir, 'map.ktx2'), quality, options));
    }
    const sheet = readPng(asset('fx/sheet.png'));
    const bounds = Array.from(reach(sheet.data, 3), r => Math.ceil(r * 1000) / 1000);
    save(asset('fx/extent.js'), '// Written by tools/opt-textures.mjs. Frame radii include the crossfade.\nexport const EXTENT = ' + JSON.stringify(bounds) + ';\n');
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) bake();
