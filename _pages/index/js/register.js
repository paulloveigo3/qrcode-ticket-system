(function () {
  const $ = id => document.getElementById(id), R = Rules, C = FT_CONFIG, KEY = 'ft-register';
  let rid = R.uid();
  const store = createStore();
  const now = new Date().getFullYear();
  const opt = (el, first, a) => el.replaceChildren(new Option(first, ''), ...a.map(([t, v]) => new Option(t, v)));
  opt($('y'), '年', Array.from({ length: 111 }, (_, i) => now - i).map(y => [y > 1911 ? `民國 ${y - 1911} 年（${y}）` : `${y}`, y]));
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
  // 讀到一項就抓住一項，顯示在下面；不對就點上面的標籤，那一項清掉重讀。正反面不分先後，程式自己認
  const NEED = { name: '姓名', birth: '生日', last4: '末四碼', addr: '地址' };
  let loaded = false, sum = {}, no = {};
  const lack = () => Object.keys(NEED).filter(k => !sum[k]);
  const ask = () => { const a = lack(), f = a.filter(k => k !== 'addr'); return !a.length ? '都讀到了，不對就點標籤重讀' : f.length === 3 ? '身分證放進框裡，會自動讀' : f.length ? '正面對準，讀' + f.map(k => NEED[k]).join('、') : '翻到背面，讀地址'; };
  const loading = m => { if (/loading/.test(m.status) && m.progress < 1 && !loaded && !$('cam').hidden) say('準備中 ' + Math.round(m.progress * 100) + '%'); };
  // 一打開頁面就在背景把辨識檔下載好；手機開了省流量就等按下掃描再說
  const preload = () => IdCard.prepare(loading).then(() => { loaded = true; if (!$('cam').hidden && !$('cam').classList.contains('busy')) say(ask()); }, () => {});
  if (!navigator.connection?.saveData) addEventListener('load', () => setTimeout(preload, 300));
  function chips() {
    $('chips').replaceChildren(...Object.entries(NEED).map(([k, t]) => { const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.textContent = (sum[k] ? '✓ ' : '') + t; b.disabled = !sum[k]; if (sum[k]) { b.className = 'ok'; b.setAttribute('aria-label', `${t}不對，重讀`); b.onclick = () => drop(k); } li.append(b); return li; }));
    $('vals').replaceChildren(...Object.keys(NEED).filter(k => sum[k]).flatMap(k => { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = NEED[k]; b.textContent = k === 'birth' ? R.roc(sum[k]) : sum[k]; return [a, b]; }));
    const all = !lack().length; $('next').hidden = !all; $('shot').hidden = $('pick').hidden = all; $('cam').classList.toggle('all', all); $('camClose').textContent = all ? '全部重掃' : Object.keys(sum).length ? '其他自己填' : '取消';
  }
  function hold(k, v) {
    if (sum[k]) return; const x = no[k]; if (x && x.v === v && ++x.n < 3) return; // 剛被點掉的同一個答案先不收；一直都讀到它，才是真的
    sum[k] = v; navigator.vibrate?.(40); chips(); say(ask());
  }
  function drop(k) { no[k] = { v: sum[k], n: 0 }; delete sum[k]; chips(); say(ask()); }
  async function camOn() {
    sum = {}; no = {}; view('cam'); chips(); busy(false); say(loaded ? ask() : '準備中'); $('shot').disabled = true; preload(); const mine = ++shotNo;
    try { const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }); if (mine !== shotNo) return st.getTracks().forEach(t => t.stop()); stream = st; $('video').srcObject = st; await $('video').play(); $('shot').disabled = false;
      st.getVideoTracks()[0].applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {}); auto(mine); }
    catch { if (mine === shotNo) say('相機打不開，可以改按「選照片」拍一張'); }
  }
  // 自動拍：畫面大致停穩就讀，缺哪項讀哪項；四項都有了就停下來等人看，點掉一項又會繼續
  async function auto(mine) {
    const W = 160, H = 101, c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), wait = ms => new Promise(r => setTimeout(r, ms)); c.width = W; c.height = H;
    let old = null, calm = 0, since = Date.now(), n = 0;
    while (mine === shotNo) {
      await wait(150); if (mine !== shotNo) return; if (!loaded || !$('video').videoWidth || !lack().length) { since = Date.now(); continue; }
      const f = framed(n); x.drawImage(f, 0, 0, W, H); const d = x.getImageData(0, 0, W, H).data, g = new Uint8Array(W * H); let move = 0, edge = 0;
      for (let i = 0; i < g.length; i++) { g[i] = (d[i * 4] + d[i * 4 + 1] * 2 + d[i * 4 + 2]) >> 2; if (old) move += Math.abs(g[i] - old[i]); if (i % W) edge += Math.abs(g[i] - g[i - 1]); }
      move /= g.length; edge /= g.length; calm = old && move < 9 ? calm + 1 : 0; old = g;
      // 有字的畫面停一下就讀；光線差或手一直抖時判斷不準，隔兩秒也照樣試一次
      const seen = calm >= 1 && edge > 1.6; if (!seen && Date.now() - since < 2000) { f.width = f.height = 1; continue; }
      if (seen) $('cam').classList.add('look');
      try { await IdCard.scan(f, new Set(lack()), (k, v) => { if (mine === shotNo) hold(k, v); }); } catch { if (mine === shotNo) say('不能自動讀，請按下面的按鈕自己填'); return; }
      if (mine !== shotNo) return; $('cam').classList.remove('look'); since = Date.now(); calm = 0; n++; say(ask());
    }
  }
  // 把畫面上框框的位置換算回相機畫面，只取框裡的部分
  function framed(n = 0) {
    const v = $('video'), b = v.getBoundingClientRect(), q = document.querySelector('.hole i').getBoundingClientRect(), z = [0, .03, -.03, .06][n % 4], h = { left: q.left - q.width * z / 2, top: q.top - q.height * z / 2, width: q.width * (1 + z), height: q.height * (1 + z) }, // 每次框大一點或小一點，同一張也有機會讀到
       k = Math.max(b.width / v.videoWidth, b.height / v.videoHeight), ox = (b.width - v.videoWidth * k) / 2, oy = (b.height - v.videoHeight * k) / 2;
    const c = document.createElement('canvas'); c.width = 1280; c.height = 807; c.getContext('2d').drawImage(v, (h.left - b.left - ox) / k, (h.top - b.top - oy) / k, h.width / k, h.height / k, 0, 0, 1280, 807); return c;
  }
  async function use(card) {
    const mine = ++shotNo; busy(true); say('讀取中'); if (stream) $('video').pause(); let n = -1;
    try { n = await IdCard.scan(card, new Set(lack()), (k, v) => { if (mine === shotNo) hold(k, v); }); } catch {}
    if (mine !== shotNo) return; busy(false); say(n < 0 ? '這支手機不能自動讀，請自己填' : n ? ask() : '讀不到字，靠近一點、避開反光再拍'); if (stream) { $('video').play(); auto(shotNo); }
  }
  function put(r) {
    const mark = (e, v) => { e.value = v; e.classList.toggle('read', !!v); };
    if (r.name) mark($('name'), r.name); if (r.birth) r.birth.split('-').forEach((v, i) => mark($('ymd'[i]), v)); if (r.last4) mark($('idNo'), r.last4); if (r.addr) mark($('addr'), r.addr);
    const miss = Object.entries(NEED).filter(([k]) => !r[k]).map(x => x[1]);
    $('tip').textContent = miss.length ? miss.join('、') + '沒讀到，請自己填' : '已填好，請看一下對不對'; $('tip').hidden = false; view('f'); show({});
  }
  $('scan').onclick = $('rescan').onclick = camOn; $('camClose').onclick = () => { if (!lack().length) { sum = {}; no = {}; chips(); return say(ask()); } shotNo++; if (Object.keys(sum).length) put(sum); else view('start'); };
  $('next').onclick = () => { shotNo++; put(sum); }; $('manual').onclick = () => view('f');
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
