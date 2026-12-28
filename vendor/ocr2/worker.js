// 認字引擎：PaddleOCR PP-OCRv6 的兩個小模型（找字＋認字），用 ONNX Runtime 在手機上跑，不連到別的網站。
// 收到一張圖，回傳每一行字、位置和把握程度。模型檔用 gzip 存，載入時解開。
importScripts('ort.wasm.min.js');
let det, rec, dict, RATIO = 1.586;
async function load(name) {
  const cache = await caches.open('ocr2-1').catch(() => null), url = new URL(name, location.href).href; let r = cache && await cache.match(url);
  if (!r) { r = await fetch(url); if (!r.ok) throw Error(name); if (cache) await cache.put(url, r.clone()).catch(() => {}); }
  const b = await r.arrayBuffer(), h = new Uint8Array(b, 0, 2);
  return h[0] === 31 && h[1] === 139 ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b;
}
async function init() {
  let n = 0; const step = async p => { const v = await p; postMessage({ progress: ++n / 6 }); return v; };
  const [w, d, r, t] = await Promise.all([step(load('ort.bin')), step(load('det.bin')), step(load('rec.bin')), step(fetch('dict.json').then(x => x.json()))]);
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = w; ort.env.wasm.wasmPaths = new URL('./', location.href).href; dict = t;
  det = await step(ort.InferenceSession.create(d, { executionProviders: ['wasm'] })); rec = await step(ort.InferenceSession.create(r, { executionProviders: ['wasm'] }));
}
const ready = init();
const px = (bmp, W, H, sx, sy, sw, sh, tw = W) => { const c = new OffscreenCanvas(W, H), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, sx, sy, sw, sh, 0, 0, tw, H); return x.getImageData(0, 0, W, H).data; };
// 找字：縮到 32 的倍數，得到每一點「像不像字」，再把連在一起的框起來
async function find(bmp) {
  RATIO = bmp.width / bmp.height;
  const W = 960, H = Math.round(W * bmp.height / bmp.width / 32) * 32, d = px(bmp, W, H, 0, 0, bmp.width, bmp.height), n = W * H, a = new Float32Array(n * 3), M = [.485, .456, .406], S = [.229, .224, .225];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) a[k * n + i] = (d[i * 4 + 2 - k] / 255 - M[k]) / S[k];
  const o = (await det.run({ [det.inputNames[0]]: new ort.Tensor('float32', a, [1, 3, H, W]) }))[det.outputNames[0]].data, seen = new Uint8Array(n), st = new Int32Array(n), out = [];
  for (let s = 0; s < n; s++) {
    if (seen[s] || o[s] < .3) continue; let p = 0, x0 = W, x1 = 0, y0 = H, y1 = 0, sum = 0, m = 0; st[p++] = s; seen[s] = 1;
    while (p) { const i = st[--p], x = i % W, y = i / W | 0; sum += o[i]; m++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; for (const q of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (q >= 0 && q < n && !seen[q] && o[q] >= .3) { seen[q] = 1; st[p++] = q; } }
    const w = x1 - x0 + 1, h = y1 - y0 + 1; if (w < 8 || h < 6 || sum / m < .5) continue;
    const g = m * 1.6 / (2 * (w + h)) * 1.05 + 1; out.push([Math.max(0, x0 - g) / W, Math.max(0, y0 - g) / H, Math.min(W, x1 + g) / W, Math.min(H, y1 + g) / H]);
  }
  return join(out);
}
// 證件上的姓名字距很寬，會被拆成一個字一塊；同一排、差不多高、靠得夠近的接回一行，姓才不會掉
function join(a) {
  a.sort((p, q) => p[0] - q[0]);
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
    const p = a[i], q = a[j], h = p[3] - p[1], k = q[3] - q[1], m = Math.min(h, k); if (m / Math.max(h, k) < .62 || Math.abs(p[1] + p[3] - q[1] - q[3]) / 2 > m * .4 || (q[0] - p[2]) * RATIO > m * 2.6) continue;
    a[i] = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.max(p[3], q[3])]; a.splice(j, 1); j = i;
  }
  return a;
}
// 認字：每一行縮到高 48，逐格挑最可能的字；挑的時候只看臺灣用的字
async function read(bmp, [x0, y0, x1, y1]) {
  const sw = (x1 - x0) * bmp.width, sh = (y1 - y0) * bmp.height, tw = Math.max(16, Math.min(1600, Math.round(48 * sw / sh))), W = Math.max(160, Math.ceil(tw / 8) * 8), d = px(bmp, W, 48, x0 * bmp.width, y0 * bmp.height, sw, sh, tw), n = W * 48, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) if (i % W < tw) for (let k = 0; k < 3; k++) a[k * n + i] = d[i * 4 + 2 - k] / 127.5 - 1;
  const t = (await rec.run({ [rec.inputNames[0]]: new ort.Tensor('float32', a, [1, 3, 48, W]) }))[rec.outputNames[0]], [, T, C] = t.dims, v = t.data; let s = '', last = 0, conf = 0, m = 0;
  for (let i = 0; i < T; i++) { let b = 0, p = v[i * C], f = 0; for (let k = 1; k < C; k++) { const q = v[i * C + k]; if (q > p && (k > dict.length || dict[k - 1])) { p = q; b = k; } } if (b && b !== last) { s += k2(b); conf += p; m++; } last = b; }
  return { text: s.trim(), conf: m ? conf / m : 0 };
}
const k2 = b => b <= dict.length ? dict[b - 1] : ' ';
onmessage = async e => {
  const { id, bmp, only } = e.data; if (!bmp) return;
  try { await ready; const boxes = only ? [only] : await find(bmp), lines = []; for (const b of boxes) { const r = await read(bmp, b); if (r.text) lines.push({ ...r, box: b }); } postMessage({ id, lines }); }
  catch (x) { postMessage({ id, error: String(x) }); } finally { bmp.close?.(); }
};
ready.then(() => postMessage({ ready: 1 }), x => postMessage({ failed: String(x) }));
