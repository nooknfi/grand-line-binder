// Builds market/art.json: a small "fingerprint" of every card's artwork, so the app can recognise
// cards by their picture (binder scan and scanner). Runs in GitHub Actions after the price update.
// Only cards that aren't in the file yet are processed, so after the first run it takes seconds.
// Fingerprint recipe (must match artFp() in index.html): card resized to 240x336, box-averaged to 60x84;
// art area = columns 4-55, rows 4-51 -> 13x12 grey (z-normalised, x40, as bytes) + 3x3 colour (r and g share of r+g+b).
import fs from 'node:fs';
import sharp from 'sharp';
const SRC = 'https://raw.githubusercontent.com/buhbbl/punk-records/main/';
const OUT = 'market/art.json', FP = 174, PER_RUN = +(process.env.ART_MAX || 8000), LOCAL = process.env.ART_LOCAL || '';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function json(u) { for (let i = 0; i < 3; i++) { try { const r = await fetch(u); if (r.ok) return r.json(); } catch {} await sleep(1500); } throw new Error('failed ' + u); }
function fpFromRaw(px, W, H, ch) { // px: 240x336 RGB(A)
  const S = 60, T = 84, g = new Float64Array(S * T), cr = new Float64Array(S * T * 3);
  for (let y = 0; y < T; y++) for (let x = 0; x < S; x++) {
    let r = 0, gg = 0, b = 0;
    for (let yy = 0; yy < 4; yy++) for (let xx = 0; xx < 4; xx++) { const i = ((y * 4 + yy) * W + (x * 4 + xx)) * ch; r += px[i]; gg += px[i + 1]; b += px[i + 2]; }
    r /= 16; gg /= 16; b /= 16; const k = y * S + x; g[k] = r * .3 + gg * .59 + b * .11; cr[k * 3] = r; cr[k * 3 + 1] = gg; cr[k * 3 + 2] = b;
  }
  return pack(g, cr, S);
}
export function pack(g, cr, S) {
  const out = new Uint8Array(FP), cells = [];
  for (let by = 0; by < 12; by++) for (let bx = 0; bx < 13; bx++) { let s = 0; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) s += g[(4 + by * 4 + y) * S + 4 + bx * 4 + x]; cells.push(s / 16); }
  const m = cells.reduce((a, b) => a + b) / cells.length, sd = Math.sqrt(cells.reduce((a, b) => a + (b - m) ** 2, 0) / cells.length) || 1;
  cells.forEach((v, i) => out[i] = Math.max(0, Math.min(255, Math.round((v - m) / sd * 40) + 128)));
  let o = 156;
  for (let cy = 0; cy < 3; cy++) for (let cx = 0; cx < 3; cx++) { let r = 0, gg = 0, b = 0; for (let y = 4 + cy * 16; y < 4 + cy * 16 + 16; y++) for (let x = 4 + Math.round(cx * 52 / 3); x < 4 + Math.round((cx + 1) * 52 / 3); x++) { const k = (y * S + x) * 3; r += cr[k]; gg += cr[k + 1]; b += cr[k + 2]; } const t = r + gg + b || 1; out[o++] = Math.round(r / t * 255); out[o++] = Math.round(gg / t * 255); }
  return out;
}
async function fpOf(buf) { const { data, info } = await sharp(buf).removeAlpha().resize(240, 336, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer({ resolveWithObject: true }); return fpFromRaw(data, info.width, info.height, info.channels); }
async function imgBuf(url) {
  if (LOCAL) return fs.readFileSync(LOCAL + '/' + url);
  const tries = ['https://wsrv.nl/?url=' + encodeURIComponent(url) + '&w=330&output=png', url];
  for (const u of tries) for (let i = 0; i < 2; i++) { try { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); if (r.ok) return Buffer.from(await r.arrayBuffer()); } catch {} await sleep(800); }
  return null;
}
async function main() {
  let cards = [];
  if (LOCAL) cards = JSON.parse(fs.readFileSync(LOCAL + '/cards.json', 'utf8'));
  else {
    const packs = await json(SRC + 'english/packs.json');
    for (const id of Object.keys(packs)) { const d = await json(SRC + 'english/data/' + id + '.json'); for (const c of (Array.isArray(d) ? d : Object.values(d))) { const u = c.img_full_url || (c.img_url ? new URL(c.img_url, 'https://en.onepiece-cardgame.com/images/cardlist/').href : ''); if (u) cards.push({ id: c.id, url: u }); } }
  }
  const seen = new Set(); cards = cards.filter(c => !seen.has(c.id) && seen.add(c.id));
  let old = { ids: [], fp: '' }; try { old = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch {}
  const have = new Map(); const ob = Buffer.from(old.fp || '', 'base64'); (old.ids || []).forEach((id, i) => have.set(id, ob.subarray(i * FP, (i + 1) * FP)));
  const todo = cards.filter(c => !have.has(c.id)).slice(0, PER_RUN);
  console.log(cards.length, 'cards,', have.size, 'already done,', todo.length, 'to do now');
  let done = 0, fail = 0, i = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (i < todo.length) { const c = todo[i++]; const b = await imgBuf(c.url); if (!b) { fail++; continue; } try { have.set(c.id, Buffer.from(await fpOf(b))); done++; } catch { fail++; } if ((done + fail) % 250 == 0) console.log(done + fail, '/', todo.length); } }));
  const ids = [...have.keys()].filter(id => seen.has(id)).sort();
  const fp = Buffer.concat(ids.map(id => have.get(id))).toString('base64');
  if (!done && ids.length == (old.ids || []).length) { console.log('nothing new'); return; }
  fs.mkdirSync('market', { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ v: 1, updated: new Date().toISOString(), size: FP, ids, fp }));
  console.log('saved', ids.length, 'fingerprints (', done, 'new,', fail, 'failed)');
}
if (process.argv[1] && process.argv[1].endsWith('build-art.mjs')) main().catch(e => { console.error(e); process.exit(1); });
