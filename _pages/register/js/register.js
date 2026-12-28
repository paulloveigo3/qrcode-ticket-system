(function () {
  const $ = id => document.getElementById(id), R = Rules, C = FT_CONFIG, KEY = 'ft-register';
  let rid = R.uid();
  const store = createStore();
  const now = new Date().getFullYear();
  const opt = (el, first, a) => el.replaceChildren(new Option(first, ''), ...a.map(([t, v]) => new Option(t, v)));
  opt($('y'), '年', Array.from({ length: 111 }, (_, i) => now - i).map(y => [y > 1911 ? `${y}（民國 ${y - 1911}）` : `${y}`, y]));
  opt($('m'), '月', Array.from({ length: 12 }, (_, i) => [i + 1, R.pad(i + 1)])); opt($('d'), '日', Array.from({ length: 31 }, (_, i) => [i + 1, R.pad(i + 1)]));
  const T = v => v || '〔待館方填寫〕';
  [`蒐集者：${T(C.org)}`, '用途：洄游卡申請、換發、入館核對與聯絡。', '項目：姓名、生日、證件末四碼、地址、電話，以及您自願填的 Email 與舊卡號。掃證件只在這支手機上讀文字，照片、完整證件號碼、背面的父母與配偶姓名都不保存。',
    `期間、地區、對象與方式：保存${C.retention ? ' ' + C.retention : '期限' + T('')}，在臺灣境內由館方人員以電子方式使用。`,
    `您的權利：可要求查詢、閱覽、複製、補充、更正、停止使用或刪除。聯絡：${T(C.contact)}`, '不提供必填資料，就無法辦理洄游卡。']
    .forEach(t => { const p = document.createElement('p'); p.textContent = t; $('notice').append(p); });
  const read = () => ({ rid, at: new Date().toISOString(), name: $('name').value.trim(), birth: $('y').value && $('m').value && $('d').value ? `${$('y').value}-${$('m').value}-${$('d').value}` : '',
    idKind: 'last4', idNo: $('idNo').value.trim().toUpperCase(), addr: $('addr').value.replace(/\s+/g, ''), phone: R.phone($('phone').value) || $('phone').value, email: $('email').value.trim(), oldCard: R.cardNo($('oldCard').value) || $('oldCard').value.trim() });
  function show(e) {
    let first; for (const k of ['name', 'birth', 'idNo', 'addr', 'phone', 'oldCard', 'email', 'agree']) {
      const el = $(k === 'birth' ? 'y' : k); $('e-' + k).textContent = e[k] || ''; el.setAttribute('aria-invalid', !!e[k]); if (e[k] && !first) first = el;
    } if (first) { const d = first.closest('details'); if (d) d.open = true; first.focus(); first.scrollIntoView({ block: 'center' }); } return !first;
  }
  const view = v => { for (const k of ['start', 'cam', 'f', 'done', 'bye']) $(k).hidden = k !== v; if (v !== 'cam') camOff(); scrollTo(0, 0); };
  function finish(r) { drawQr($('qr'), r.text); view('done'); $('done').focus(); }
  $('form').onsubmit = async ev => {
    ev.preventDefault(); const p = read(), e = R.checkPerson(p); if (!$('agree').checked) e.agree = '請先閱讀並勾選同意'; if (!show(e)) return;
    $('go').disabled = true; try { const r = await store.submitRegistration(p); try { sessionStorage.setItem(KEY, r.text); } catch {} finish(r); } finally { $('go').disabled = false; }
  };
  // 重新整理後憑證還在；只存在這個分頁
  function fill(p) { $('name').value = p.name; [$('y').value, $('m').value, $('d').value] = p.birth.split('-'); $('idNo').value = p.idNo; $('addr').value = p.addr; $('phone').value = p.phone; $('email').value = p.email; $('oldCard').value = p.oldCard; rid = p.rid; }
  let saved = null; try { saved = sessionStorage.getItem(KEY); } catch {}
  // ---- 掃證件 ----
  let stream = null, shotNo = 0;
  function camOff() { shotNo++; if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; $('video').srcObject = null; }
  const say = t => { $('hint').textContent = t; };
  function busy(on) { $('cam').classList.toggle('busy', on); $('shot').disabled = on; $('pick').disabled = on; }
  // 兩面依序掃：正面拿姓名、生日、末四碼，背面只拿住址
  const SIDE = { front: { ask: '身分證正面放進框裡，會自動讀', need: { name: '姓名', birth: '生日', last4: '末四碼' }, read: (c, f) => IdCard.read(c, f) }, back: { ask: '翻到背面，讀地址', need: { addr: '地址' }, read: (c, f) => IdCard.readBack(c, f) } };
  let loaded = false, side = 'front', got = {}, sum = {};
  const loading = m => { if (/loading/.test(m.status) && m.progress < 1 && !loaded && !$('cam').hidden) say('準備中 ' + Math.round(m.progress * 100) + '%'); };
  // 一打開頁面就在背景把辨識檔下載好；手機開了省流量就等按下掃描再說
  const preload = () => IdCard.prepare(loading).then(() => { loaded = true; if (!$('cam').hidden && !$('cam').classList.contains('busy')) say(SIDE[side].ask); }, () => {});
  if (!navigator.connection?.saveData) addEventListener('load', () => setTimeout(preload, 300));
  const most = a => a.slice().sort((p, q) => a.filter(v => v === q).length - a.filter(v => v === p).length || q.length - p.length)[0] || '';
  function chips() { $('chips').replaceChildren(...Object.entries({ ...SIDE.front.need, ...SIDE.back.need }).map(([k, t]) => { const li = document.createElement('li'); li.textContent = (sum[k] ? '✓ ' : '') + t; if (sum[k]) li.className = 'ok'; return li; })); }
  function note(r) { for (const k in r) if (r[k]) { (got[k] ||= []).push(r[k]); sum[k] = most(got[k]); } chips(); }
  const has = () => Object.keys(SIDE[side].need).every(k => sum[k]);
  // 這一面好了：正面換背面，背面就去核對
  function turn() { navigator.vibrate?.(60); if (side === 'back') { shotNo++; return put(sum); } side = 'back'; $('camClose').textContent = '不掃背面'; $('cam').classList.remove('look'); busy(false); say(SIDE.back.ask); if (stream) { $('video').play(); auto(++shotNo); } }
  async function camOn() {
    side = 'front'; got = {}; sum = {}; $('camClose').textContent = '取消'; view('cam'); chips(); busy(false); say(loaded ? SIDE.front.ask : '準備中'); $('shot').disabled = true; preload(); const mine = ++shotNo;
    try { const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }); if (mine !== shotNo) return st.getTracks().forEach(t => t.stop()); stream = st; $('video').srcObject = st; await $('video').play(); $('shot').disabled = false;
      st.getVideoTracks()[0].applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {}); auto(mine); }
    catch { if (mine === shotNo) say('相機打不開，可以改按「選照片」拍一張'); }
  }
  // 自動拍：畫面大致停穩就讀；一張沒讀齊就再讀下一張，把幾次的結果湊起來。背面多等一下，讓人有時間翻面
  async function auto(mine) {
    const W = 160, H = 101, c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), wait = ms => new Promise(r => setTimeout(r, ms)), back = side === 'back'; c.width = W; c.height = H;
    let old = null, calm = 0, since = Date.now(), tries = 0, hits = 0; if (back) await wait(1200);
    while (mine === shotNo) {
      await wait(180); if (mine !== shotNo) return; if (!loaded || !$('video').videoWidth) { since = Date.now(); continue; }
      const f = framed(tries); x.drawImage(f, 0, 0, W, H); const d = x.getImageData(0, 0, W, H).data, g = new Uint8Array(W * H); let move = 0, edge = 0;
      for (let i = 0; i < g.length; i++) { g[i] = (d[i * 4] + d[i * 4 + 1] * 2 + d[i * 4 + 2]) >> 2; if (old) move += Math.abs(g[i] - old[i]); if (i % W) edge += Math.abs(g[i] - g[i - 1]); }
      move /= g.length; edge /= g.length; calm = old && move < 9 ? calm + 1 : 0; old = g;
      // 有字的畫面停一下就讀；光線差或手一直抖時判斷不準，隔兩秒也照樣試一次
      const seen = calm >= 2 && edge > 1.6; if (!seen && Date.now() - since < 2000) { f.width = f.height = 1; continue; }
      if (seen) { $('cam').classList.add('look'); say('讀取中，請拿穩'); }
      let r; try { r = await SIDE[side].read(f, loading); } catch { return say('不能自動讀，請按「取消」自己填'); }
      if (mine !== shotNo) return; $('cam').classList.remove('look'); since = Date.now(); calm = 0; tries++; const any = Object.values(r).some(Boolean); if (any) hits++; note(r);
      // 地址字多，要兩次一樣或讀過三次才算；正面三項齊了就好，卡在一項時不讓人一直等
      if (back ? hits && (got.addr.filter(v => v === sum.addr).length > 1 || hits >= 3) : has() || hits >= 4 && Object.keys(sum).length > 1) return turn();
      say(any ? '快好了，再拿穩一下' : seen ? '再靠近一點，避開反光' : SIDE[side].ask);
    }
  }
  // 把畫面上框框的位置換算回相機畫面，只取框裡的部分
  function framed(n = 0) {
    const v = $('video'), b = v.getBoundingClientRect(), q = document.querySelector('.hole i').getBoundingClientRect(), z = [0, .03, -.03, .06][n % 4], h = { left: q.left - q.width * z / 2, top: q.top - q.height * z / 2, width: q.width * (1 + z), height: q.height * (1 + z) }, // 每次框大一點或小一點，同一張也有機會讀到
       k = Math.max(b.width / v.videoWidth, b.height / v.videoHeight), ox = (b.width - v.videoWidth * k) / 2, oy = (b.height - v.videoHeight * k) / 2;
    const c = document.createElement('canvas'); c.width = 1280; c.height = 807; c.getContext('2d').drawImage(v, (h.left - b.left - ox) / k, (h.top - b.top - oy) / k, h.width / k, h.height / k, 0, 0, 1280, 807); return c;
  }
  async function use(card) {
    const mine = ++shotNo; busy(true); say('讀取中'); $('video').pause();
    let r; try { r = await SIDE[side].read(card, loading); } catch { r = null; }
    if (mine !== shotNo) return; if (r) note(r);
    if (!r || !Object.values(r).some(Boolean)) { busy(false); say(r ? '讀不到字，靠近一點、避開反光再拍' : '這支手機不能自動讀，請按「取消」自己填'); if (stream) { $('video').play(); auto(shotNo); } return; }
    turn();
  }
  function put(r) {
    const mark = (e, v) => { e.value = v; e.classList.toggle('read', !!v); };
    if (r.name) mark($('name'), r.name); if (r.birth) r.birth.split('-').forEach((v, i) => mark($('ymd'[i]), v)); if (r.last4) mark($('idNo'), r.last4); if (r.addr) mark($('addr'), r.addr);
    const miss = Object.entries({ ...SIDE.front.need, ...SIDE.back.need }).filter(([k]) => !r[k]).map(x => x[1]);
    $('tip').textContent = miss.length ? miss.join('、') + '沒讀到，請自己填' : '已填好，請看一下對不對'; $('tip').hidden = false; view('f'); show({});
  }
  $('scan').onclick = $('rescan').onclick = camOn; $('camClose').onclick = () => { shotNo++; if (Object.keys(sum).length) put(sum); else view('f'); }; $('manual').onclick = () => view('f');
  $('shot').onclick = () => use(framed()); $('pick').onclick = () => $('file').click();
  $('file').onchange = async () => { const f = $('file').files[0]; $('file').value = ''; if (!f) return; let b; try { b = await createImageBitmap(f); } catch { return say('這張照片打不開，換一張試試'); }
    // 照片沒有框線可對：取正中間、證件比例的最大範圍
    const w = b.width * .94, h = Math.min(b.height, w / 1.586), c = document.createElement('canvas'); c.width = 1280; c.height = 807; c.getContext('2d').drawImage(b, (b.width - w) / 2, (b.height - h) / 2, w, h, 0, 0, 1280, 807); b.close(); use(c); };
  for (const k of ['name', 'y', 'm', 'd', 'idNo', 'addr']) $(k).addEventListener('input', () => $(k).classList.remove('read'));
  document.addEventListener('visibilitychange', () => { if (document.hidden && !$('cam').hidden && !$('cam').classList.contains('busy')) view('start'); });
  const old = saved && R.decodeVoucher(saved); if (old) { fill(old); $('agree').checked = true; finish({ text: saved }); }
  $('edit').onclick = () => view('f');
  function wipe() { try { sessionStorage.removeItem(KEY); } catch {} $('form').reset(); $('tip').hidden = true; document.querySelectorAll('.read').forEach(e => e.classList.remove('read')); rid = R.uid(); $('qr').width = 1; show({}); }
  $('clear').onclick = () => { wipe(); view('bye'); }; $('again').onclick = () => view('start');
})();
