// 舊紙票（門票兌換券）：拍一張照，手機自己讀出上面每一張的 7 位數號碼，核對張數就收。照片存進自己的雲端硬碟；沒網路先留在手機，連上再補傳。
const Paper = (() => {
  const $ = id => document.getElementById(id); let items = new Map(), shots = [], busy = 0, run = 0;
  const open = () => $('paper-modal').classList.contains('active'), tip = t => { $('paperTip').textContent = t; };
  const mine = no => state.localHistory.some(x => x.status === 'ok' && x.code === 'B' + no), good = () => [...items].filter(([, v]) => !v.used).map(x => x[0]);
  function shut() { run++; items = new Map(); shots = []; busy = 0; $('paperShots').replaceChildren(); $('paper-modal').classList.remove('active'); $('paper-modal').setAttribute('aria-hidden', 'true'); focusTrap(); }
  // 號碼都是 0 開頭的 7 位數；同一排的兩張會被連成 14 位，照 7 位拆開
  function numbers(text) {
    const out = []; for (const m of text.replace(/[OoQD]/g, '0').replace(/\s/g, '').matchAll(/\d+/g)) { if (m[0].length % 7) continue; const a = m[0].match(/\d{7}/g); if (a.every(x => x[0] === '0' && +x)) out.push(...a); } return out;
  }
  const turn = async (src, deg) => { const side = deg % 180, c = document.createElement('canvas'), w = src.width, h = src.height; c.width = side ? h : w; c.height = side ? w : h; const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2); x.rotate(deg * Math.PI / 180); x.drawImage(src, -w / 2, -h / 2); return c; };
  async function read(cv) { // 橫的照片分左右兩半讀，字才夠大；中間重疊，跨在中線的不會漏
    const w = cv.width, h = cv.height, parts = w > h ? [[0, w * .6], [w * .4, w * .6]] : [[0, w]], hit = new Map();
    for (const [x, pw] of parts) for (const l of await IdCard.lines(await createImageBitmap(cv, x, 0, pw, h))) for (const no of numbers(l.text)) if (!hit.has(no)) hit.set(no, [(x + l.box[0] * pw) / w, l.box[1], (x + l.box[2] * pw) / w, l.box[3]]);
    return hit;
  }
  async function add(file) {
    if (!file) return; const me = run; busy++; draw(); tip('讀號碼中');
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, 3200 / Math.max(bmp.width, bmp.height)), base = document.createElement('canvas'); base.width = bmp.width * k; base.height = bmp.height * k; base.getContext('2d').drawImage(bmp, 0, 0, base.width, base.height); bmp.close();
      let cv = base, hit = await read(base); for (const d of [90, 270, 180]) { if (hit.size || me !== run) break; tip('換個方向再讀'); cv = await turn(base, d); hit = await read(cv); } if (me !== run) return; if (!hit.size) cv = base;
      const s = Math.min(1, 2000 / Math.max(cv.width, cv.height)), c = document.createElement('canvas'); c.width = cv.width * s; c.height = cv.height * s; const x = c.getContext('2d'); x.drawImage(cv, 0, 0, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .72)); if (me !== run) return; shots.push({ blob, nos: [...hit.keys()] });
      x.strokeStyle = '#00e676'; x.lineWidth = Math.max(4, c.width / 220); for (const b of hit.values()) x.strokeRect(b[0] * c.width - 8, b[1] * c.height - 8, (b[2] - b[0]) * c.width + 16, (b[3] - b[1]) * c.height + 16); $('paperShots').prepend(c);
      hit.forEach((_, no) => { if (!items.has(no)) items.set(no, { used: mine(no) ? '今天收過' : '' }); }); hit.size ? playSuccessBeeps(1) : playErrorBeep(); check();
    } catch (e) { if (me === run) { playErrorBeep(); tip('這張照片讀不出來，請再拍一次，或直接輸入號碼'); } } finally { if (me === run) { busy--; draw(); } }
  }
  async function check() { // 問雲端哪幾張用過；沒網路就先收，同步時還會再擋一次
    const me = run, ask = [...items].filter(([, v]) => !v.used && !v.asked).map(([n]) => 'B' + n); if (!ask.length || !Cloud.on()) return;
    try { const r = await Cloud.call('usedOf', { codes: ask }); if (me !== run) return; ask.forEach(c => { const v = items.get(c.slice(1)); if (v) { v.asked = 1; if (r.used[c]) v.used = /^0000/.test(r.used[c]) ? '舊系統用過' : r.used[c].slice(5, 16) + ' 用過'; } }); draw(); } catch { /* 同步時會再擋 */ }
  }
  function draw() {
    $('paperList').replaceChildren(...[...items].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([no, v]) => { const d = document.createElement('div'), s = document.createElement('span'), x = document.createElement('button'); d.className = 'paper-no' + (v.used ? ' used' : ''); s.textContent = no; x.type = 'button'; x.textContent = '✕'; x.setAttribute('aria-label', '拿掉 ' + no); x.onclick = () => { items.delete(no); draw(); }; d.append(s, x); if (v.used) { const m = document.createElement('small'); m.textContent = v.used; d.append(m); } return d; }));
    const n = good().length, u = items.size - n; $('paperTake').textContent = `收 ${n} 張`; $('paperTake').disabled = !n || busy > 0; $('paperMore').disabled = busy > 0;
    if (!busy) tip(items.size ? `讀到 ${items.size} 張，跟手上的張數對一下` + (u ? `；${u} 張用過，不會收` : '') : shots.length ? '沒看到號碼，請拍清楚一點，或直接輸入' : '');
  }
  function take() {
    const list = good().filter(n => !mine(n)); if (!list.length || busy) return; const t = getNowParts(), stamp = t.fullTime.replace(/[-:]/g, '').replace(' ', '_');
    const keep = shots.map((s, i) => ({ name: `舊紙票_${stamp}_${Cloud.device()}_${i + 1}`, note: s.nos.join('、'), blob: s.blob }));
    const typed = list.filter(n => !shots.some(s => s.nos.includes(n))); if (typed.length && keep[0]) keep[0].note += '；手動輸入 ' + typed.join('、');
    list.forEach(n => pushRecord({ code: 'B' + n, time: t.time, fullTime: t.fullTime, status: 'ok', className: 'st-ok', kind: 'paper', ticketCategory: 'ABO' }, n)); shut();
    clearLastArmableTicket(); hideUserInfo(); playSuccessBeeps(1); setDisplayWithSubline(`收了 ${list.length} 張`, '舊紙票', 'success'); soonSync(200); save(keep);
  }
  // ---- 照片先存在手機，傳成功才刪 ----
  const db = () => new Promise((ok, bad) => { const q = indexedDB.open('front-paper', 1); q.onupgradeneeded = () => q.result.createObjectStore('photo', { keyPath: 'name' }); q.onsuccess = () => ok(q.result); q.onerror = () => bad(q.error); });
  const act = async (mode, f) => { const d = await db(); try { return await new Promise((ok, bad) => { const t = d.transaction('photo', mode), r = f(t.objectStore('photo')); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => bad(t.error); }); } finally { d.close(); } };
  async function save(list) { try { for (const p of list) await act('readwrite', s => s.put(p)); } catch { addSystemLog('手機空間不夠，照片沒有留下', 'st-exp'); } send(true); }
  let sending = false;
  async function send(tell) {
    if (sending || !Cloud.on()) return; sending = true; let n = 0;
    try {
      for (const name of await act('readonly', s => s.getAllKeys())) { const p = await act('readonly', s => s.get(name)), url = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(p.blob); }); await Cloud.call('putPhoto', { name: p.name, note: p.note, jpg: url.slice(url.indexOf(',') + 1) }); await act('readwrite', s => s.delete(name)); n++; }
      if (n) addSystemLog(`舊紙票照片 ${n} 張已存到雲端`, 'st-ok');
    } catch { if (tell) addSystemLog('照片先留在手機，連上會自動補傳'); } finally { sending = false; }
  }
  function init() {
    const shoot = () => { $('paperFile').value = ''; $('paperFile').click(); };
    $('paperBtn').onclick = () => { shoot(); closeCameraScanner(false); $('paper-modal').classList.add('active'); $('paper-modal').setAttribute('aria-hidden', 'false'); draw(); tip('拍照，或直接輸入號碼'); IdCard.prepare().catch(() => {}); };
    $('paperMore').onclick = shoot; $('paperFile').onchange = e => add(e.target.files[0]); $('paperClose').onclick = shut; $('paperTake').onclick = take;
    $('paperAdd').onsubmit = e => { e.preventDefault(); const v = $('paperNo').value.replace(/\D/g, ''); if (v.length !== 7 || !+v) { playErrorBeep(); return tip('號碼是 7 位數'); } if (!items.has(v)) items.set(v, { used: mine(v) ? '今天收過' : '' }); $('paperNo').value = ''; draw(); check(); };
    window.addEventListener('online', () => send()); setInterval(send, 60000); setTimeout(send, 5000);
  }
  return { init, open };
})();
