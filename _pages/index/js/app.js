(function () {
  const $ = id => document.getElementById(id), R = Rules, C = FT_CONFIG, store = createStore();
  let S, tab = 'scan', cart = {}, stream = null, camTimer = 0, toastTimer = 0;
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(k => k != null)); return n; };
  const money = n => n.toLocaleString('zh-TW') + ' 元';

  // 提示音
  let ac; function beep(f, ms, at = 0) { try { ac = ac || new AudioContext(); if (ac.state === 'suspended') ac.resume(); const o = ac.createOscillator(), v = ac.createGain(), t = ac.currentTime + at / 1000; o.type = 'square'; o.frequency.value = f; v.gain.setValueAtTime(.1, t); v.gain.exponentialRampToValueAtTime(.01, t + ms / 1000); o.connect(v).connect(ac.destination); o.start(t); o.stop(t + ms / 1000); } catch {} }
  const sound = { ok: n => { for (let i = 0; i < n; i++) beep(900, 180, i * 220); }, dup: () => { beep(880, 100); beep(440, 300, 120); }, bad: () => beep(440, 900) };

  function toast(msg, undo, ms = 3000) { clearTimeout(toastTimer); const t = $('toast'), b = t.querySelector('button'); t.firstChild.textContent = msg; b.hidden = !undo; b.onclick = async () => { t.hidden = true; await undo(); refresh(); }; t.hidden = false; toastTimer = setTimeout(() => t.hidden = true, ms); }
  function open(...kids) { const d = $('dlg'); d.replaceChildren(el('div', { className: 'stack' }, ...kids)); if (!d.open) d.showModal(); }
  const close = () => $('dlg').close();
  const facts = a => { const d = el('dl', { className: 'facts' }); for (const [k, v] of a) if (v) d.append(el('dt', { textContent: k }), v instanceof Node ? el('dd', {}, v) : el('dd', { textContent: v })); return d; };
  const btn = (textContent, onclick, className = '') => el('button', { type: 'button', textContent, onclick, className });
  const guard = fn => async (...a) => { try { return await fn(...a); } catch (e) { console.error(e); sound.bad(); toast('沒有存成功：' + (e && e.message || e), null, 6000); } };

  function result(cls, big, ...lines) { $('result').className = 'result ' + cls; $('result').replaceChildren(el('b', { textContent: big }), ...lines.filter(Boolean).map(t => el('span', { textContent: t }))); }
  function go(t) { tab = t; document.querySelectorAll('nav button').forEach(b => b.toggleAttribute('aria-current', false) || (b.dataset.tab === t && b.setAttribute('aria-current', 'page'))); for (const k of ['scan', 'sell', 'card', 'log', 'set']) $('t-' + k).hidden = k !== t; if (t !== 'scan') camStop(); if (t === 'set') drawSettings(); refresh(); }

  // ---- 掃描主流程：排隊處理，避免連掃時互相搶 ----
  let line = Promise.resolve(); const scan = raw => (line = line.then(guard(() => doScan(raw))));
  async function doScan(raw) {
    if ($('dlg').open) { if (busyDialog) { toast('先完成目前這一筆'); return; } close(); }
    const x = R.parseScan(raw, S.types); if (x.kind === 'empty') return;
    if (x.kind === 'voucher') return collect(x.person);
    if (x.kind === 'card' && tab === 'card') { const m = await store.memberByCard(x.no) || await store.memberByOldCard(x.no); return m ? showMember(m) : (sound.bad(), toast(x.no + ' 查無資料')); }
    if (tab !== 'scan') go('scan');
    if (x.kind === 'bad') { sound.bad(); return result('bad', x.msg, x.hint); }
    if (x.kind === 'card') { const m = await store.memberByCard(x.no); if (!m) { sound.bad(); const now = await store.memberByOldCard(x.no); return now ? result('bad', '這張已換掉', `${now.name}現在用 ${now.cardNo}`) : result('bad', '查無此卡', x.no); } return admitCard(m); }
    const own = /^[A-Z]+-([0-9A-Z]+)-\d+$/.exec(x.code), sale = own && await store.sale(own[1]);
    if (sale && sale.voided) { sound.bad(); return result('bad', '這張票已退', x.code); }
    const r = await store.addEntry({ id: x.key, type: x.type, code: x.code, via: 'scan' });
    if (r.dup) { sound.dup(); return result('warn', '重複入場', x.type + ' ' + x.code, r.dup.date + ' ' + r.dup.time); }
    sound.ok(x.beeps); result('ok', x.type, x.code, x.note); refresh();
  }
  async function admitCard(m) {
    const exp = R.expiry(m, C.cardDays), swap = () => $('result').append(btn('換新卡', () => renew(m), 'main')); if (R.day() > exp) { sound.bad(); result('bad', '洄游卡過期', m.cardNo + ' ' + m.name, '到期日 ' + exp); return swap(); }
    const r = await store.addEntry({ id: `c:${m.id}:${R.day()}`, type: '洄游卡', code: m.cardNo, via: 'card' });
    if (r.dup) { sound.dup(); result('warn', '今天來過了', m.cardNo + ' ' + m.name, r.dup.time); swap(); return r; }
    sound.ok(1); result('ok', m.name, m.cardNo, '生日 ' + R.roc(m.birth)); swap(); refresh(); return r;
  }
  // 重辦：掃舊卡後按「換新卡」，再掃新卡就好。人的資料沿用，舊卡留在紀錄裡
  async function renew(m) {
    busyDialog = true; const next = await store.nextCard(), late = R.day() > R.expiry(m, C.cardDays), i = el('input', { placeholder: '掃新卡', autocomplete: 'off', maxLength: 12, spellcheck: false }), err = el('div', { className: 'err' }); i.setAttribute('aria-label', '新卡號'); let on = false;
    const save = guard(async no => {
      no = R.cardNo(no); if (!no) { err.textContent = '這不是洄游卡，例如 R000123'; sound.bad(); return i.select(); } if (no === m.cardNo) { err.textContent = '這是原來那張，請掃新的'; sound.bad(); return i.select(); } if ((m.oldCards || []).includes(no)) { err.textContent = no + ' 是以前換掉的，請掃新的'; sound.bad(); return i.select(); } if (on) return; on = true;
      const at = new Date().toISOString(), row = { ...m, cardNo: no, oldCards: [...new Set([...(m.oldCards || []), m.cardNo])], history: [...(m.history || []), { cardNo: m.cardNo, from: m.appliedAt, to: R.day() }], appliedAt: R.day(), issuedAt: at };
      const r = await store.saveMember(row); on = false; if (r.taken) { err.textContent = `${no} 已經給${r.taken.name}了`; sound.bad(); return i.select(); }
      close(); if (late) await admitCard(r.row); else { sound.ok(1); result('ok', m.name, `${m.cardNo} 換成 ${no}`); refresh(); } toast('已換成 ' + no, () => store.saveMember(m), 6000);
    });
    open(el('h2', { textContent: m.name + '換新卡' }), el('p', { className: 'sub', textContent: '原卡 ' + m.cardNo }), el('form', { className: 'stack', onsubmit: ev => { ev.preventDefault(); const v = i.value; i.value = ''; save(v); } }, i, err),
      el('div', { className: 'row' }, btn('取消', close), next ? btn('用下一張 ' + next, () => save(next), 'main push') : null)); i.focus();
  }

  // 掃描槍：不必先點輸入框
  let buf = '', last = 0;
  addEventListener('keydown', e => {
    const a = document.activeElement; if (a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && a.type !== 'checkbox') return;
    if (e.ctrlKey || e.altKey || e.metaKey) return; const n = performance.now(); if (n - last > 300) buf = ''; last = n;
    if (e.key === 'Process') { if (tab === 'scan') result('bad', '輸入法不對', '請切換成英文再掃'); return; }
    if (e.key === 'Enter') { if (buf.length >= 4) { e.preventDefault(); e.stopPropagation(); const s = buf; buf = ''; scan(s); } return; }
    if (e.key.length === 1) { buf += e.key; if (e.key === ' ' && buf.length > 1) e.preventDefault(); }
  }, true);
  $('manual').onsubmit = e => { e.preventDefault(); const v = $('code').value; $('code').value = ''; let t = v.trim(); if (/^\d{1,6}$/.test(t)) t = R.cardNo(t) || t; scan(t); };

  // 相機
  async function camStart(onText, video = $('video'), err = $('camErr')) {
    camStop(); err.textContent = '';
    try { if (!navigator.mediaDevices) throw 0; stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } }); } catch { err.textContent = '相機打不開。請允許使用相機，並用 https 網址開啟。'; return; }
    video.srcObject = stream; await video.play(); const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true }); let prev = '', at = 0; const mine = stream;
    (function tick() { if (stream !== mine) return; if (video.videoWidth) { const k = Math.min(1, 900 / video.videoWidth); cv.width = video.videoWidth * k; cv.height = video.videoHeight * k; cx.drawImage(video, 0, 0, cv.width, cv.height); const q = jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' }); if (q && q.data) { const n = Date.now(); if (q.data !== prev || n - at > 4000) onText(q.data); prev = q.data; at = n; } } camTimer = setTimeout(tick, 150); })();
  }
  function camStop() { clearTimeout(camTimer); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; $('cam').hidden = true; }
  $('camOn').onclick = () => { $('cam').hidden = false; const h = $('cam'); camStart(scan).then(() => h.hidden = false); }; $('camOff').onclick = camStop;

  // ---- 購票 ----
  function drawTypes() {
    $('types').replaceChildren(...S.types.filter(t => t.enabled).map(t => { const n = cart[t.code] || 0, set = d => { cart[t.code] = Math.min(200, Math.max(0, n + d)); drawTypes(); $('types').querySelector(`[data-k="${t.code}${d}"]`)?.focus(); }; const mk = (s, d, l) => { const b = btn(s, () => set(d)); b.setAttribute('aria-label', t.name + l); b.dataset.k = t.code + d; return b; };
      return el('div', { className: 'type' + (n ? ' on' : '') }, el('div', {}, el('strong', { textContent: t.name }), el('span', { className: 'sub', textContent: t.price == null ? '未設票價' : money(t.price) })), el('div', { className: 'step' }, mk('−', -1, '減一張'), el('output', { textContent: n }), mk('＋', 1, '加一張'))); }));
    total();
  }
  function total() {
    const a = S.types.filter(t => t.enabled && cart[t.code]), qty = a.reduce((s, t) => s + cart[t.code], 0), unset = a.filter(t => t.price == null), amt = a.reduce((s, t) => s + cart[t.code] * (t.price || 0), 0);
    const raw = $('cash').value.trim(), cash = raw === '' ? null : /^\d+$/.test(raw) ? Number(raw) : NaN, short = cash !== null && !(cash >= amt);
    $('qty').textContent = qty; $('amt').textContent = unset.length ? '—' : amt.toLocaleString('zh-TW'); $('change').textContent = cash === null || short || unset.length ? '—' : (cash - amt).toLocaleString('zh-TW');
    $('sellErr').textContent = unset.length ? unset.map(t => t.name).join('、') + '還沒設票價，請到設定填寫' : short ? '收到的現金不夠' : ''; const ok = qty && !unset.length && !short; $('sellIn').disabled = $('sellPrint').disabled = !ok;
    return { items: a, qty, amt, cash, ok };
  }
  let selling = false;
  const sell = print => guard(async () => {
    const t = total(); if (!t.ok || selling) return; selling = true; $('sellIn').disabled = $('sellPrint').disabled = true;
    try {
      const id = await store.nextSerial(), d = R.day().replace(/-/g, ''); let i = 0; const tk = t.items.flatMap(x => Array.from({ length: cart[x.code] }, () => ({ code: `${x.code}-${id}-${++i}`, type: x.name })));
      const keys = tk.map(k => `t:${k.code}:${d}`);
      await store.addSale({ id, items: t.items.map(x => ({ code: x.code, name: x.name, qty: cart[x.code], price: x.price })), qty: t.qty, amount: t.amt, cash: t.cash, printed: print, entryIds: keys }, print ? [] : tk.map((k, n) => ({ id: keys[n], type: k.type, code: k.code, via: 'sale' })));
      cart = {}; $('cash').value = ''; drawTypes(); toast(`${t.qty} 張，${money(t.amt)}`, () => store.voidSale(id, true));
      if (print) { $('print').replaceChildren(...tk.map(k => { const c = el('canvas', { className: 'qr' }); drawQr(c, `${k.code},${d}`); return el('div', { className: 'tk' }, el('h1', { textContent: k.type }), c, el('p', { textContent: k.code }), el('p', { textContent: R.day() + '，限當日' })); })); window.print(); }
      refresh();
    } finally { selling = false; total(); }
  });
  $('sellIn').onclick = sell(false); $('sellPrint').onclick = sell(true); $('cash').oninput = total; $('sellClear').onclick = () => { cart = {}; $('cash').value = ''; drawTypes(); };

  // ---- 洄游卡 ----
  let busyDialog = false; $('dlg').addEventListener('close', () => { busyDialog = false; if (stream && tab !== 'scan') camStop(); });
  $('collect').onclick = () => { const v = el('video', { playsInline: true, muted: true }), e = el('div', { className: 'err' }), i = el('input', { placeholder: '或用掃描槍掃這裡', autocomplete: 'off' }); i.setAttribute('aria-label', '登記憑證');
    open(el('h2', { textContent: '掃民眾手機上的 QR' }), v, e, el('form', { onsubmit: ev => { ev.preventDefault(); const t = i.value; i.value = ''; take(t); } }, i), btn('取消', close, 'quiet')); i.focus(); camStart(take, v, e).then(() => { if (e.textContent) v.hidden = true; });
    function take(t) { const p = R.decodeVoucher(t.trim()); if (!p) { sound.bad(); e.textContent = '這不是洄游卡登記憑證，請再掃一次'; return; } camStop(); guard(collect)(p); } };
  const collect = async p => {
    const done = await store.memberByRid(p.rid); if (done) { sound.dup(); toast('這張登記收過了'); return showMember(done); }
    const old = await store.memberByPerson(p); sound.ok(1); memberForm(p, old);
  };
  async function memberForm(p, old) {
    busyDialog = true; const next = await store.nextCard(); const card = el('input', { placeholder: 'R000123', autocomplete: 'off', maxLength: 12, spellcheck: false }), err = el('div', { className: 'err' });
    open(el('h2', { textContent: old ? '換發洄游卡' : '發洄游卡' }), facts([['姓名', p.name], ['生日', R.roc(p.birth)], ['證件末四碼', p.idNo], ['地址', p.addr], ['電話', p.phone], ['Email', p.email], ['職業', p.job], ['學歷', p.edu], ['原卡', old ? old.cardNo : p.oldCard]]),
      el('p', { className: 'sub', textContent: '請核對證件本人與內容' }),
      el('form', { className: 'stack', onsubmit: ev => { ev.preventDefault(); save(); } }, el('label', {}, el('span', { textContent: '新卡號' }), card, err), next && next !== '' ? btn('用下一張 ' + next, () => { card.value = next; save(); }) : null, el('div', { className: 'row' }, btn('取消', close), el('button', { className: 'main push', textContent: '發卡' })))); card.focus();
    let on = false; const save = guard(async () => {
      const no = R.cardNo(card.value); if (!no) { err.textContent = '卡號不對，例如 R000123'; card.setAttribute('aria-invalid', true); return card.select(); } if (on) return; on = true;
      const { rid, at, oldCard, ...data } = p, prev = old ? { ...old } : null;
      const olds = [...new Set([...(old ? [...(old.oldCards || []), old.cardNo] : []), ...(oldCard ? [oldCard] : [])])].filter(x => x !== no);
      const r = await store.saveMember({ ...(old || {}), ...data, cardNo: no, oldCards: olds, rids: [...(old ? old.rids || [] : []), ...(rid ? [rid] : [])], registeredAt: at || new Date().toISOString(), appliedAt: R.day(), issuedAt: new Date().toISOString(), history: [...(old?.history || []), ...(old ? [{ cardNo: old.cardNo, from: old.appliedAt, to: R.day() }] : [])] }); on = false;
      if (r.taken) { err.textContent = `${no} 已經是${r.taken.name}的卡`; sound.bad(); return card.select(); } if (r.exists) { err.textContent = '這個人已經有卡，請重新開啟'; return; }
      close(); toast(no + ' 已發給' + p.name, async () => { if (prev) await store.saveMember(prev); else await store.setVoid('members', r.row.id, true); }); refresh();
    });
  }
  $('add').onclick = () => { busyDialog = true; const F = {}, f = (k, l, o = {}) => { const i = el('input', { autocomplete: 'off', ...o }), e = el('div', { className: 'err' }); F[k] = [i, e]; return el('label', {}, el('span', { textContent: l }), i, e); };
    open(el('h2', { textContent: '手動新增' }), el('form', { className: 'stack', noValidate: true, onsubmit: guard(async ev => { ev.preventDefault(); const p = { name: F.name[0].value.trim(), birth: F.birth[0].value, idNo: F.idNo[0].value.trim().toUpperCase(), addr: F.addr[0].value.trim(), phone: R.phone(F.phone[0].value), email: F.email[0].value.trim(), oldCard: '' }; p.idKind = 'last4'; const e = R.checkPerson(p); let first; for (const k in F) { F[k][1].textContent = e[k] || ''; F[k][0].setAttribute('aria-invalid', !!e[k]); if (e[k] && !first) first = F[k][0]; } if (first) return first.focus(); memberForm(p, await store.memberByPerson(p)); }) },
      f('name', '姓名', { maxLength: 40 }), f('birth', '生日', { type: 'date', min: '1900-01-01', max: R.day() }), f('idNo', '證件末四碼', { maxLength: 4 }), f('addr', '地址', { maxLength: 80 }), f('phone', '電話', { inputMode: 'tel' }), f('email', 'Email，可不填'), el('div', { className: 'row' }, btn('取消', close), el('button', { className: 'main push', textContent: '下一步' })))); F.name[0].focus(); };
  function showMember(m) {
    const exp = R.expiry(m, C.cardDays), dead = R.day() > exp;
    open(el('h2', { textContent: m.name }), facts([['卡號', m.cardNo], ['到期', exp + (dead ? '，已過期' : '')], ['生日', R.roc(m.birth)], ['證件末四碼', m.idNo], ['地址', m.addr], ['電話', m.phone], ['Email', m.email], ['職業', m.job], ['學歷', m.edu], ['舊卡', (m.oldCards || []).join('、')]]),
      el('div', { className: 'row' }, dead ? btn('換新卡', () => renew(m), 'main') : btn('入館', guard(async () => { close(); go('scan'); await admitCard(m); }), 'main'), dead ? null : btn('換新卡', () => renew(m)), btn('刪除', guard(async () => { close(); await store.setVoid('members', m.id, true); refresh(); toast('已刪除' + m.name, () => store.setVoid('members', m.id, false)); })), btn('關閉', close, 'quiet push')));
  }
  let qn = 0; async function drawMembers() { const n = ++qn, a = await store.members($('q').value); if (n !== qn) return; $('members').replaceChildren(...(a.length ? a.slice(0, 100).map(m => { const dead = R.day() > R.expiry(m, C.cardDays); return el('li', {}, el('div', { className: 'grow' }, el('strong', { textContent: m.name }), el('div', { className: 'sub', textContent: m.cardNo + (dead ? '，已過期' : '') })), btn('查看', () => showMember(m))); }) : [el('li', { className: 'sub', textContent: $('q').value ? '查無資料' : '還沒有洄游卡資料' })])); if (a.length > 100) $('members').append(el('li', { className: 'sub', textContent: `還有 ${a.length - 100} 筆，請輸入關鍵字` })); }
  $('q').oninput = drawMembers;
  const formUrl = () => S.formUrl || new URL('register.html', location.href.split(/[?#]/)[0]).href;
  $('qrOpen').onclick = () => { const u = formUrl(), local = !/^https:/.test(u) || /\/\/(localhost|127\.|\[::1\])/.test(u), c = el('canvas', { className: 'qr' }); drawQr(c, u);
    open(el('h2', { textContent: '洄游卡登記' }), c, el('p', { className: 'sub', textContent: u }), local ? el('p', { className: 'err', textContent: '這個網址民眾的手機打不開。請到設定填入正式網址。' }) : null, el('div', { className: 'row' }, btn('列印', () => { const k = el('canvas', { className: 'qr' }); drawQr(k, u); $('print').replaceChildren(el('div', { className: 'poster' }, el('h1', { textContent: '洄游卡登記' }), k, el('p', { textContent: '用手機掃描填寫，完成後給櫃台掃描' }))); window.print(); }, 'main'), btn('關閉', close, 'push'))); };

  // ---- 紀錄 ----
  const entryLi = (r, act) => el('li', {}, el('span', { className: 'sub', textContent: r.time.slice(0, 5) }), el('div', { className: 'grow' + (r.voided ? ' void' : ''), textContent: `${r.type} ${r.code}` }), act && !r.voided ? btn('作廢', guard(async () => { await store.setVoid('entries', r.id, true); refresh(); toast('已作廢 ' + r.code, () => store.setVoid('entries', r.id, false)); }), 'quiet') : null);
  async function drawLog() {
    const d = $('date').value; if (!d) return; const [e, s] = [await store.entries(d), await store.sales(d)], live = e.filter(x => !x.voided), by = {}; live.forEach(x => by[x.type] = (by[x.type] || 0) + 1);
    $('logN').textContent = live.length; $('saleN').textContent = money(s.filter(x => !x.voided).reduce((n, x) => n + x.amount, 0)); $('logs').replaceChildren(...e.slice(0, 300).map(x => entryLi(x, true))); if (e.length > 300) $('logs').append(el('li', { className: 'sub', textContent: `只列最近 300 筆，完整內容請匯出` }));
    $('byType').replaceChildren(...(live.length ? Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, n]) => el('li', {}, el('span', { className: 'grow', textContent: k }), el('strong', { textContent: n }))) : [el('li', { className: 'sub', textContent: '這天沒有入館' })]));
    $('sales').replaceChildren(...s.map(x => el('li', {}, el('span', { className: 'sub', textContent: x.time.slice(0, 5) }), el('div', { className: 'grow' + (x.voided ? ' void' : ''), textContent: x.items.map(i => i.name + ' ' + i.qty).join('、') + '，' + money(x.amount) }), x.voided ? null : btn('退票', guard(async () => { await store.voidSale(x.id, true); refresh(); toast('已退票', () => store.voidSale(x.id, false)); }), 'quiet'))));
  }
  $('date').onchange = guard(drawLog);
  const save = (name, text, type) => { const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  $('csv').onclick = guard(async () => { const d = $('date').value, q = v => { v = String(v); if (/^[=+\-@]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; }; const a = (await store.entries(d)).reverse(); save(`入館_${d}.csv`, '\ufeff' + [['日期', '時間', '票種', '號碼', '狀態'], ...a.map(x => [x.date, x.time, x.type, x.code, x.voided ? '作廢' : '有效'])].map(r => r.map(q).join(',')).join('\r\n'), 'text/csv'); });

  // ---- 設定 ----
  function typeRow(t) { const c = el('input', { type: 'checkbox', checked: t.enabled }), n = el('input', { value: t.name, maxLength: 12 }), k = el('input', { value: t.code, maxLength: 4 }), p = el('input', { value: t.price ?? '', inputMode: 'numeric' }), b = el('input', { value: t.beeps, inputMode: 'numeric' }); [[c, '販售'], [n, '名稱'], [k, '代號'], [p, '票價'], [b, '嗶聲次數']].forEach(([i, l]) => i.setAttribute('aria-label', l)); return el('tr', {}, ...[c, n, k, p, b].map(i => el('td', {}, i))); }
  function drawSettings() { $('typeRows').replaceChildren(...S.types.map(typeRow)); $('url').value = S.formUrl; $('url').placeholder = formUrl(); $('typeErr').textContent = $('urlErr').textContent = ''; }
  $('typeAdd').onclick = () => { $('typeRows').append(typeRow({ name: '', code: '', price: null, beeps: 1, enabled: true })); $('typeRows').lastChild.querySelectorAll('input')[1].focus(); };
  $('typeSave').onclick = guard(async () => { const a = [...$('typeRows').children].map(r => { const [c, n, k, p, b] = [...r.querySelectorAll('input')]; return { enabled: c.checked, name: n.value.trim(), code: k.value.trim().toUpperCase(), price: p.value.trim(), beeps: b.value.trim() }; }).filter(t => t.name || t.code); let m = ''; if (a.some(t => !t.name)) m = '有票種沒有名稱'; else if (a.some(t => !/^[A-Z]{1,4}$/.test(t.code))) m = '代號要 1 到 4 個英文字母'; else if (new Set(a.map(t => t.code)).size < a.length || new Set(a.map(t => t.name)).size < a.length) m = '名稱或代號重複了'; else if (a.some(t => !/^\d{0,6}$/.test(t.price))) m = '票價只能填數字'; else if (a.some(t => !/^[0-5]$/.test(t.beeps))) m = '嗶聲次數要 0 到 5'; $('typeErr').textContent = m; if (m) return;
    S = { ...await store.settings(), types: a.map(t => ({ ...t, price: t.price === '' ? null : Number(t.price), beeps: Number(t.beeps) })) }; await store.saveSettings(S); cart = {}; drawTypes(); drawSettings(); toast('已儲存'); });
  $('urlForm').onsubmit = guard(async e => { e.preventDefault(); let u = $('url').value.trim(); if (u) { try { if (new URL(u).protocol !== 'https:') throw 0; } catch { $('urlErr').textContent = '要填 https 開頭的完整網址'; return; } } S = { ...await store.settings(), formUrl: u }; await store.saveSettings(S); drawSettings(); toast('已儲存'); });
  $('urlForm').noValidate = true;
  $('cloudForm').onsubmit = e => { e.preventDefault(); const ok = Cloud.set($('cloudCode').value.trim()); $('cloudCode').value = ''; $('cloudMsg').textContent = ok ? '' : '連線碼不對，請整串重新複製'; if (ok) toast('已接上，回前台過票按同步'); };
  $('cloudQr').onclick = () => { const t = Cloud.code(); if (!t) return void ($('cloudMsg').textContent = '這台還沒有連線碼'); const c = el('canvas', { className: 'qr' }); drawQr(c, t); open(el('h2', { textContent: '用前台的相機掃這張' }), c, el('p', { className: 'sub', textContent: '只給自己人掃，掃到就能讀寫入館與洄游卡資料。' }), btn('關閉', close)); };
  $('exp').onclick = guard(async () => save(`前場票務備份_${R.day()}.json`, JSON.stringify(await store.exportAll()), 'application/json')); $('imp').onclick = () => $('file').click();
  $('file').onchange = guard(async () => { const f = $('file').files[0]; $('file').value = ''; if (!f) return; let d; try { d = JSON.parse(await f.text()); } catch { throw Error('這不是本系統的備份檔'); } const n = await store.importAll(d); toast(`已合併 ${n} 筆`); refresh(); });

  async function refresh() { const a = await store.entries(R.day()); $('today').textContent = a.filter(x => !x.voided).length; $('recent').replaceChildren(...a.slice(0, 8).map(x => entryLi(x, true))); if (tab === 'card') await drawMembers(); if (tab === 'log') await drawLog(); }
  $('nav').onclick = e => { const b = e.target.closest('button'); if (b) go(b.dataset.tab); };
  guard(async () => { S = await store.settings(); await store.saveSettings(S); if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); $('date').value = R.day(); drawTypes(); go('sell'); })();
})();
