// 洄游卡：掃登記憑證就發卡，掃卡就入館，舊卡可以直接換新卡。畫面沿用原本的元件。
const Cards = (() => {
  const $ = id => document.getElementById(id), R = Rules, store = createStore(); let job = null, others = {};
  try { others = JSON.parse(localStorage.getItem('ft_front_v1:members') || '{}'); } catch {}
  const blank = m => ({ phone: '', email: '', addr: '', name: '', idNo: '', birth: '', oldCards: [], ...m });
  // 別台換過卡的，以雲端為準；這台留的只補雲端沒給的欄位
  const fresh = m => { const c = m && Object.values(others).find(x => x.id === m.id && x.cardNo !== m.cardNo && x.oldCards.includes(m.cardNo)); return c ? { ...m, ...c } : m; };
  const byCard = async no => { const m = fresh(await store.memberByCard(no)); return m && m.cardNo === no ? m : others[no] ? blank(others[no]) : null; };
  const byOld = async no => Object.values(others).map(blank).find(m => m.oldCards.includes(no)) || await store.memberByOldCard(no) || null;
  const byPerson = async p => fresh(await store.memberByPerson(p)) || Object.values(others).map(blank).find(m => m.name === p.name && m.birth === p.birth && m.idNo === p.idNo) || null;
  const open = () => $('card-modal').classList.contains('active');
  function shut() { job = null; $('card-modal').classList.remove('active'); $('card-modal').setAttribute('aria-hidden', 'true'); focusTrap(); }
  async function ask(title, person, old) {
    job = { person, old }; hideUserInfo(); $('cardTitle').textContent = title; $('cardErr').textContent = ''; $('cardNo').value = '';
    $('cardFacts').replaceChildren(...[['姓名', person.name], ['生日', R.roc(person.birth)], ['末四碼', person.idNo], ['電話', person.phone], ['地址', person.addr], ['職業', person.job], ['學歷', person.edu], ['原卡', old ? old.cardNo : person.oldCard]].filter(x => x[1]).flatMap(([a, b]) => { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = a; d.textContent = b; return [t, d]; }));
    const n = await store.nextCard(), b = $('cardNext'); b.hidden = !n || !!others[n]; b.textContent = '用下一張 ' + n; b.onclick = () => save(n);
    $('card-modal').classList.add('active'); $('card-modal').setAttribute('aria-hidden', 'false'); $('cardNo').focus();
  }
  const bad = t => { $('cardErr').textContent = t; playErrorBeep(); $('cardNo').value = ''; $('cardNo').focus(); };
  async function save(v) {
    if (!job || job.busy) return; const no = R.cardNo(v), { person: p, old } = job;
    if (!no) return bad('卡號不對，例如 R000123'); if (old && (no === old.cardNo || old.oldCards.includes(no))) return bad(no + ' 是舊的那張，請掃新的');
    const t = others[no]; if (t && t.id !== (old && old.id)) return bad(`${no} 已經給${t.name}了`);
    job.busy = true; let r; const { rid, at, oldCard, ...data } = p, now = new Date().toISOString();
    try {
      r = await store.saveMember({ ...(old || {}), ...data, cardNo: no, oldCards: [...new Set([...(old ? [...old.oldCards, old.cardNo] : []), ...(oldCard ? [oldCard] : [])])].filter(x => x !== no), rids: [...((old && old.rids) || []), ...(rid ? [rid] : [])], registeredAt: at || (old && old.registeredAt) || now, appliedAt: R.day(), issuedAt: now, history: [...((old && old.history) || []), ...(old ? [{ cardNo: old.cardNo, from: old.appliedAt, to: R.day() }] : [])] });
    } catch (e) { if (job) job.busy = false; return bad('沒有存成功，請再試一次'); }
    if (job) job.busy = false; if (r.taken) return bad(`${no} 已經給${r.taken.name}了`); if (r.exists) return bad('這個人已經有卡，請重新掃一次');
    shut(); playSuccessBeeps(1); setDisplayWithSubline(old ? '換卡完成' : '發卡完成', old ? `${old.cardNo} 換成 ${no}` : no, 'success'); showUserInfo(p.name, no); addSystemLog(`${no} 已給${p.name}`, 'st-ok'); Cloud.on() ? soonSync(200) : forceSync({ silent: true });
  }
  // 登記憑證、連線碼在這裡處理；回傳 true 表示已經處理完
  async function take(raw) {
    if (open()) { save(raw); return true; }
    if (/^FTSET1\./.test(raw)) { const ok = Cloud.set(raw); ok ? playSuccessBeeps(2) : playErrorBeep(); hideUserInfo(); setDisplay(ok ? '雲端已接上' : '連線碼不對', ok ? 'success' : 'error'); if (ok) { performSystemCheck(); loadAgencyAesBootstrap(true, true); forceSync(); } focusTrap(); return true; }
    if (!/^HYK1\./i.test(raw)) return false;
    clearLastArmableTicket(); const p = R.decodeVoucher(raw);
    if (!p) { playErrorBeep(); setDisplayWithSubline('登記憑證沒掃完整', '請再掃一次', 'error'); hideUserInfo(); focusTrap(); return true; }
    const done = await store.memberByRid(p.rid); if (done) { playDuplicateSound(); setDisplayWithSubline('這張登記收過了', done.cardNo, 'warning'); showUserInfo(done.name, done.cardNo); return true; }
    playSuccessBeeps(1); const old = await byPerson(p); await ask(old ? '換發洄游卡' : '發洄游卡', p, old); return true;
  }
  function swap(m) { document.getElementById('cardSwap')?.remove(); const b = document.createElement('button'); b.id = 'cardSwap'; b.type = 'button'; b.textContent = '換新卡'; b.onclick = e => { e.stopPropagation(); ask(m.name + '換新卡', m, m); }; $('displayCard').append(b); }
  async function admit(raw, original, time, fullTime) {
    const no = R.cardNo(raw), m = await byCard(no);
    if (!m) { const now = await byOld(no); playErrorBeep(); setDisplay(now ? '這張已換掉' : '無效卡片', 'error'); showUserInfo(now ? now.name : '查無資料', now ? '現在用 ' + now.cardNo : '請洽管理員'); addLogToUI({ time, code: `${no} (無效)`, className: 'st-exp' }); return; }
    const exp = R.expiry(m, FT_CONFIG.cardDays), line = [m.name, m.gender, R.roc(m.birth)].filter(Boolean).join(' | ');
    if (R.day() > exp) { playErrorBeep(); setDisplay('洄游卡過期', 'error'); showUserInfo(line, '到期日 ' + exp); swap(m); addLogToUI({ time, code: `${no} (過期)`, className: 'st-exp' }); return; }
    const mine = new Set([no, ...m.oldCards]);
    if (state.localHistory.some(x => x.status === 'ok' && mine.has(x.code))) { playDuplicateSound(); setDisplay('重複入場', 'warning'); showUserInfo(line, no); swap(m); addLogToUI({ time, code: `${no} (重複)`, className: 'st-warn' }); return; }
    playSuccessBeeps(1); setDisplay('驗證通過', 'success'); showUserInfo(line, no); swap(m); pushRecord({ code: no, time, fullTime, status: 'ok', className: 'st-ok', kind: 'card', ticketCategory: 'RC' }, original);
  }
  function init() { $('cardForm').onsubmit = e => { e.preventDefault(); save($('cardNo').value); }; $('cardCancel').onclick = shut; $('cardCam').onclick = () => openCamera(); }
  return { init, open, take, admit, cloud: m => { others = m; localStorage.setItem('ft_front_v1:members', JSON.stringify(m)); } };
})();
