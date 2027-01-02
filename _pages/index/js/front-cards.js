// 洄游卡：掃登記憑證就發卡，掃卡就入館，舊卡可以直接換新卡。畫面沿用原本的元件。
const Cards = (() => {
  const $ = id => document.getElementById(id), R = Rules, store = createStore(); let job = null, others = {};
  try { others = JSON.parse(localStorage.getItem('ft_front_v1:members') || '{}'); } catch {}
  const cardDays = () => Number(state.systemSettings.cardDays) || FT_CONFIG.cardDays;
  const blank = m => ({ phone: '', email: '', addr: '', name: '', idNo: '', birth: '', oldCards: [], ...m });
  // 別台換過卡的，以雲端為準；這台留的只補雲端沒給的欄位
  const fresh = m => { const c = m && Object.values(others).find(x => x.id === m.id && x.cardNo !== m.cardNo && x.oldCards.includes(m.cardNo)); return c ? { ...m, ...c } : m; };
  const byCard = async no => { const m = fresh(await store.memberByCard(no)); if (m && m.cardNo === no) return m; const o = others[no]; return !o || (await store.members()).some(x => x.id === o.id && (x.oldCards || []).includes(no)) ? null : blank(o); }; // 這台剛換掉的舊卡，雲端還沒更新也不算
  const byOld = async no => Object.values(others).map(blank).find(m => m.oldCards.includes(no)) || await store.memberByOldCard(no) || null;
  const byPerson = async p => fresh(await store.memberByPerson(p)) || Object.values(others).map(blank).find(m => m.name === p.name && m.birth === p.birth && m.idNo === p.idNo) || null;
  const typing = () => $('find-modal').classList.contains('active'), open = () => $('card-modal').classList.contains('active') || typing();
  function shut() { job = null; $('card-modal').classList.remove('active'); $('card-modal').setAttribute('aria-hidden', 'true'); focusTrap(); }
  async function ask(title, person, old) {
    job = { person, old }; hideUserInfo(); $('cardTitle').textContent = title; $('cardErr').textContent = ''; $('cardNo').value = '';
    $('cardFacts').replaceChildren(...[['姓名', person.name], ['生日', R.roc(person.birth)], ['末四碼', person.idNo], ['電話', person.phone], ['地址', person.addr], ['職業', person.job], ['學歷', person.edu], ['原卡', old ? old.cardNo : person.oldCard]].filter(x => x[1]).flatMap(([a, b]) => { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = a; d.textContent = b; return [t, d]; }));
    const n = await store.nextCard(), b = $('cardNext'); b.hidden = !n || !!others[n]; b.textContent = '用下一張 ' + n; b.onclick = () => save(n);
    // 民眾登記時已經掃過卡片上的 QR，就先填好；那張有問題才請前台換一張
    const w = R.cardNo(person.newCard), own = w && (await byCard(w) || await byOld(w)); if (own) $('cardErr').textContent = `${w} 已經給${own.name}了，請換一張`; else if (w) $('cardNo').value = w; if (w) b.hidden = true;
    $('card-modal').classList.add('active'); $('card-modal').setAttribute('aria-hidden', 'false'); $('cardNo').focus();
  }
  const bad = t => { if (job && job.beep) { const m = job.old; job = null; playErrorBeep(); arm(m, t); return; } $('cardErr').textContent = t; playErrorBeep(); $('cardNo').value = ''; $('cardNo').focus(); };
  async function save(v) {
    if (!job || job.busy) return; const no = R.cardNo(v), { person: p, old } = job;
    if (!no) return bad('卡號不對，例如 R000123'); if (old && (no === old.cardNo || old.oldCards.includes(no))) return bad(no + ' 是舊的那張，請掃新的');
    const t = others[no]; if (t && t.id !== (old && old.id)) return bad(`${no} 已經給${t.name}了`);
    job.busy = true; let r; const { rid, at, oldCard, newCard, ...data } = p, now = new Date().toISOString();
    try {
      r = await store.saveMember({ ...(old || {}), ...data, cardNo: no, oldCards: [...new Set([...(old ? [...old.oldCards, old.cardNo] : []), ...(oldCard ? [oldCard] : [])])].filter(x => x !== no), rids: [...((old && old.rids) || []), ...(rid ? [rid] : [])], registeredAt: at || (old && old.registeredAt) || now, appliedAt: R.day(), issuedAt: now, history: [...((old && old.history) || []), ...(old ? [{ cardNo: old.cardNo, from: old.appliedAt, to: R.day() }] : [])] });
    } catch (e) { if (job) job.busy = false; return bad('沒有存成功，請再試一次'); }
    if (job) job.busy = false; if (r.taken) return bad(`${no} 已經給${r.taken.name}了`); if (r.exists) return bad('這個人已經有卡，請重新掃一次');
    shut(); if (rid && !state.localHistory.some(x => x.status === 'ok' && (x.code === no || r.row.oldCards.includes(x.code)))) { const n = getNowParts(); pushRecord({ code: no, time: n.time, fullTime: n.fullTime, status: 'ok', className: 'st-ok', kind: 'card', ticketCategory: 'RC' }, no); } // 登記完等於刷過一次
    playSuccessBeeps(1); setDisplayWithSubline(old ? '換卡完成' : '發卡完成', old ? `${old.cardNo} 換成 ${no}` : no, 'success'); showUserInfo(p.name, no); addSystemLog(`${no} 已給${p.name}`, 'st-ok'); Cloud.on() ? soonSync(200) : forceSync({ silent: true });
  }
  // 登記憑證、連線碼在這裡處理；回傳 true 表示已經處理完
  async function take(raw) {
    if (typing()) return true;
    if (open()) { save(raw); return true; }
    if (R.idOk(raw)) { type(String(raw).trim().toUpperCase()); return true; }
    if (/^FTSET1\./.test(raw)) { const ok = Cloud.set(raw); ok ? playSuccessBeeps(2) : playErrorBeep(); hideUserInfo(); setDisplay(ok ? '雲端已接上' : '連線碼不對', ok ? 'success' : 'error'); if (ok) { performSystemCheck(); loadAgencyAesBootstrap(true, true); forceSync(); } focusTrap(); return true; }
    if (/^HYQ1\./.test(raw)) { const q = R.decodeAsk(raw); if (q) await found(q); else { playErrorBeep(); hideUserInfo(); setDisplayWithSubline('沒掃完整', '請再掃一次', 'error'); } focusTrap(); return true; }
    if (armed() && R.cardNo(raw)) { // 按過「換卡」：嗶到沒人用過的卡就直接換；嗶到別人的卡照平常過票
      const no = R.cardNo(raw), m = wait.m; disarm(); if (!await byCard(no) && !await byOld(no)) { job = { person: m, old: m, beep: true }; await save(no); focusTrap(); return true; }
    } else disarm();
    if (!/^HYK1\./i.test(raw)) return false;
    clearLastArmableTicket(); const p = R.decodeVoucher(raw);
    if (!p) { playErrorBeep(); setDisplayWithSubline('登記憑證沒掃完整', '請再掃一次', 'error'); hideUserInfo(); focusTrap(); return true; }
    const done = await store.memberByRid(p.rid) || Object.values(others).find(m => (m.rids || []).includes(p.rid)); if (done) { playDuplicateSound(); setDisplayWithSubline('這張登記收過了', done.cardNo, 'warning'); showUserInfo(done.name, done.cardNo); return true; }
    const old = await byPerson(p); playSuccessBeeps(1);
    if (old && R.day() <= R.expiry(old, cardDays())) { hideUserInfo(); setDisplayWithSubline('已存在卡號', old.cardNo, 'success'); showUserInfo(`${old.name} | ${R.roc(old.birth)}`, `到期日 ${R.expiry(old, cardDays())}`); swap(old, { ...old, ...p, oldCard: '' }); enter(old); return true; }
    await ask(old ? '換發洄游卡' : '發洄游卡', p, old); return true;
  }
  // 查到人之後按「換卡」：回主畫面顯示他的名字，下一張嗶到的新卡直接換給他。兩分鐘沒嗶、按取消、嗶了別的，就不算
  let wait = null;
  const armed = () => !!wait && Date.now() < wait.until && !!document.getElementById('cardArm');
  function disarm() { wait = null; document.getElementById('cardArm')?.remove(); }
  function arm(m, note) {
    hideUserInfo(); clearLastArmableTicket(); setDisplayWithSubline('請嗶新卡', note || `原卡 ${m.cardNo}`, note ? 'error' : 'warning'); showUserInfo([m.name, m.gender, R.roc(m.birth)].filter(Boolean).join(' | '), '換新卡');
    wait = { m, until: Date.now() + 120000 }; const b = document.createElement('button'); b.id = 'cardArm'; b.type = 'button'; b.textContent = '取消換卡'; b.onclick = e => { e.stopPropagation(); disarm(); hideUserInfo(); setDisplay('READY', 'waiting'); focusTrap(); }; $('displayCard').append(b); focusTrap();
  }
  function swap(m, p = m) { document.getElementById('cardSwap')?.remove(); const b = document.createElement('button'); b.id = 'cardSwap'; b.type = 'button'; b.textContent = '換新卡'; b.onclick = e => { e.stopPropagation(); ask(m.name + '換新卡', p, m); }; $('displayCard').append(b); }
  async function admit(raw, original, time, fullTime) {
    const no = R.cardNo(raw), m = await byCard(no);
    if (!m) { const now = await byOld(no); playErrorBeep(); setDisplay(now ? '這張已換掉' : '無效卡片', 'error'); showUserInfo(now ? now.name : '查無資料', now ? '現在用 ' + now.cardNo : '請洽管理員'); addLogToUI({ time, code: `${no} (無效)`, className: 'st-exp' }); return; }
    const exp = R.expiry(m, cardDays()), line = [m.name, m.gender, R.roc(m.birth)].filter(Boolean).join(' | ');
    if (R.day() > exp) { playErrorBeep(); setDisplay('洄游卡過期', 'error'); showUserInfo(line, '到期日 ' + exp); swap(m); addLogToUI({ time, code: `${no} (過期)`, className: 'st-exp' }); Boss.offer({ code: no, type: 'RC', why: '洄游卡過期' }); return; }
    const mine = new Set([no, ...m.oldCards]);
    if (state.localHistory.some(x => x.status === 'ok' && mine.has(x.code))) { playDuplicateSound(); setDisplay('重複入場', 'warning'); showUserInfo(line, no); swap(m); addLogToUI({ time, code: `${no} (重複)`, className: 'st-warn' }); Boss.offer({ code: no, type: 'RC', why: '重複入場' }); return; }
    playSuccessBeeps(1); setDisplay('驗證通過', 'success'); showUserInfo(line, no); swap(m); pushRecord({ code: no, time, fullTime, status: 'ok', className: 'st-ok', kind: 'card', ticketCategory: 'RC' }, original);
  }
  function enter(m, time) { const b = document.createElement('button'); b.id = 'cardEnter'; b.type = 'button'; b.textContent = '入館'; b.onclick = e => { e.stopPropagation(); const n = getNowParts(); admit(m.cardNo, m.cardNo, n.time, n.fullTime); }; $('displayCard').append(b); }
  // ---- 沒帶卡：讀身分證正面，用生日＋末四碼找人，再對姓名。照片只在這支手機上讀，不存也不傳 ----
  let idRun = 0, got = {}, votes = {};
  const reading = () => idRun > 0, video = () => document.querySelector('#qr-reader video');
  function stopId() { idRun = 0; $('scanIdBtn').setAttribute('aria-pressed', 'false'); $('scanIdBtn').textContent = '沒帶卡，掃身分證'; document.querySelector('.scanner-title').textContent = '請將 QR Code 對準框內'; }
  // 掃不起來就用打的：只拿末四碼和生日去比對，完整號碼不存也不傳
  function type(id = '') { hideUserInfo(); clearLastArmableTicket(); $('findId').value = id; $('findBirth').value = ''; $('findErr').textContent = ''; $('findSay').textContent = ''; listNames(); $('find-modal').classList.add('active'); $('find-modal').setAttribute('aria-hidden', 'false'); $(id ? 'findBirth' : 'findId').focus(); }
  function typed() { turn++; $('findList').replaceChildren(); $('findId').value = $('findBirth').value = ''; $('find-modal').classList.remove('active'); $('find-modal').setAttribute('aria-hidden', 'true'); }
  const everyone = async () => { const all = new Map(Object.values(others).map(m => [m.id, blank(m)])); for (const m of await store.members()) all.set(m.id, fresh(m)); return [...all.values()]; };
  // 打的是名字還是號碼：有中文，或兩個以上英文字母而且沒有數字，就是名字
  const nameIn = v => /[\u3400-\u9fff]/.test(v) || (/^[A-Za-z][A-Za-z .,'-]+$/.test(v.trim())), plain = v => String(v || '').replace(/[\s.,'-]/g, '').replace(/台/g, '臺').toUpperCase();
  let turn = 0;
  async function listNames(sync) {
    const mine = ++turn, raw = $('findId').value, byName = nameIn(raw), box = $('findList'); $('findBirthRow').hidden = $('findGo').hidden = byName; box.hidden = !byName; if (!byName) return box.replaceChildren();
    const q = plain(raw), hit = (await everyone()).filter(m => plain(m.name).includes(q)).sort((a, b) => plain(a.name).indexOf(q) - plain(b.name).indexOf(q) || a.name.localeCompare(b.name, 'zh-TW')); if (mine !== turn) return;
    const say = t => { const e = document.createElement('p'); e.textContent = t; return e; };
    if (!hit.length && !sync && Cloud.on()) { box.replaceChildren(say('查詢中')); await forceSync({ silent: true }); return mine === turn && listNames(true); } // 可能是別台剛登記的
    box.replaceChildren(...hit.slice(0, 20).map(m => {
      const row = document.createElement('div'), t = document.createElement('div'), a = document.createElement('b'), d = document.createElement('span'), b = document.createElement('button'), dead = R.day() > R.expiry(m, cardDays());
      a.textContent = m.name; d.textContent = `${R.roc(m.birth)}　${m.cardNo}${dead ? '　過期' : ''}`; t.append(a, d); b.type = 'button'; b.textContent = '換卡'; b.setAttribute('aria-label', `${m.name} ${m.cardNo} 換卡`); b.onclick = () => { typed(); arm(m); }; row.append(t, b); return row;
    }), ...(hit.length ? hit.length > 20 ? [say(`還有 ${hit.length - 20} 位，名字再打多一點`)] : [] : [say('沒有這個名字')]));
  }
  async function lookup() {
    if (nameIn($('findId').value)) return listNames();
    const id = $('findId').value.replace(/\s/g, '').toUpperCase(), birth = R.birthOf($('findBirth').value), last4 = id.slice(-4);
    const wrong = id.length === 10 && !R.idOk(id) ? ['身分證號碼打錯了，請再對一次', 'findId'] : !/^\d{4}$/.test(last4) || (id.length !== 4 && id.length !== 10) ? ['請打名字、完整號碼，或最後四個數字', 'findId'] : !birth ? ['生日不對，例如 75 年 3 月 12 日打 0750312', 'findBirth'] : null;
    if (wrong) { $('findErr').textContent = wrong[0]; return $(wrong[1]).focus(); }
    typed(); await found({ birth, last4, name: '' }); focusTrap();
  }
  const camReady = () => { $('scanIdBtn').hidden = $('typeIdBtn').hidden = !!job; }; // 正在掃新卡時不出現
  async function startId() {
    if (reading()) { stopId(); $('scannerHint').textContent = '掃描成功後會自動返回主畫面並驗證'; return; }
    const mine = idRun = Date.now(), say = t => { if (idRun === mine) $('scannerHint').textContent = t; }; got = {}; votes = {};
    $('scanIdBtn').setAttribute('aria-pressed', 'true'); $('scanIdBtn').textContent = '改掃 QR'; document.querySelector('.scanner-title').textContent = '身分證正面橫放，占滿畫面寬度'; say('準備中');
    video()?.srcObject?.getVideoTracks()[0]?.applyConstraints({ width: { ideal: 1920 }, height: { ideal: 1080 } }).catch(() => {});
    try { await IdCard.prepare(v => say('準備中 ' + Math.round(v * 100) + '%')); } catch { return say('這支手機不能讀身分證，請到 alphaUMa 用姓名查'); }
    say('對準就會自動讀'); let extra = 0;
    while (idRun === mine) {
      const v = video(); if (!v || !v.videoWidth) { await new Promise(r => setTimeout(r, 200)); continue; }
      const w = v.videoWidth, h = Math.min(v.videoHeight, w * .72), c = document.createElement('canvas'), k = Math.min(1, 1600 / w); c.width = w * k; c.height = h * k; c.getContext('2d').drawImage(v, 0, (v.videoHeight - h) / 2, w, h, 0, 0, c.width, c.height);
      try { await IdCard.scan(c, new Set(['name', 'birth', 'last4']), (key, val, conf) => { const q = votes[key] ||= {}; q[val] = (q[val] || 0) + (conf >= .97 ? 2 : 1); if (q[val] >= 2 && !got[key]) got[key] = val; }); } catch { return say('這支手機不能讀身分證，請到 alphaUMa 用姓名查'); }
      if (idRun !== mine) return; if (got.birth && got.last4 && (got.name || ++extra > 2)) break;
      say(got.birth || got.last4 ? '讀到一部分，再停一下' : '對準就會自動讀'); await new Promise(r => setTimeout(r, 80));
    }
    if (idRun !== mine) return; const p = { ...got }; await closeCameraScanner(false); found(p);
  }
  async function found(p, again) {
    hideUserInfo(); clearLastArmableTicket(); const same = (await everyone()).filter(m => m.birth === p.birth && String(m.idNo).slice(-4) === p.last4), m = same.find(x => x.name === p.name) || (same.length === 1 ? same[0] : null);
    if (!m && !again && Cloud.on()) { setDisplay('查詢中', 'waiting'); await forceSync({ silent: true }); return found(p, true); } // 可能是別台剛發的
    if (!m && same.length > 1) { playErrorBeep(); setDisplayWithSubline('有兩位以上', '生日和末四碼都一樣', 'warning'); showUserInfo(same.map(x => x.name).join('、'), '請到 alphaUMa 用姓名查'); return; }
    if (!m) { playErrorBeep(); setDisplayWithSubline('查無此卡號', p.name || '', 'error'); showUserInfo(R.roc(p.birth) + '　末四碼 ' + p.last4, p.name === '' ? '請核對生日和末四碼；沒辦過請他登記' : '讀錯了就再掃一次；沒辦過請他登記'); return; }
    const exp = R.expiry(m, cardDays()), dead = R.day() > exp, differ = p.name && p.name !== m.name; dead ? playErrorBeep() : playSuccessBeeps(1);
    setDisplayWithSubline(dead ? '洄游卡過期' : '已存在卡號', m.cardNo, dead ? 'error' : 'success'); showUserInfo(`${m.name} | ${R.roc(m.birth)}`, differ ? `證件讀到「${p.name}」，請核對姓名` : `到期日 ${exp}`); swap(m); if (!dead) enter(m);
  }
  function init() { $('scanIdBtn').onclick = startId; $('typeIdBtn').onclick = async () => { await closeCameraScanner(false); type(); }; $('findForm').onsubmit = e => { e.preventDefault(); lookup(); }; $('findCancel').onclick = () => { typed(); focusTrap(); }; $('findBirth').oninput = () => { const b = R.birthOf($('findBirth').value); $('findSay').textContent = b ? R.roc(b) : ''; $('findErr').textContent = ''; }; $('findId').oninput = () => { $('findErr').textContent = ''; listNames(); }; $('cardForm').onsubmit = e => { e.preventDefault(); save($('cardNo').value); }; $('cardCancel').onclick = shut; $('cardCam').onclick = () => openCamera(); }
  const nameOf = no => (others[no] || {}).name || '';
  return { nameOf, type, reading, stopId, camReady, init, open, take, admit, cloud: m => { others = m; localStorage.setItem('ft_front_v1:members', JSON.stringify(m)); } };
})();
