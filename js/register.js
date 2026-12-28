(function () {
  const $ = id => document.getElementById(id), R = Rules, C = FT_CONFIG, KEY = 'ft-register';
  let rid = R.uid();
  const store = createStore();
  const now = new Date().getFullYear();
  const opt = (el, first, a) => el.replaceChildren(new Option(first, ''), ...a.map(([t, v]) => new Option(t, v)));
  opt($('y'), '年', Array.from({ length: 111 }, (_, i) => now - i).map(y => [y > 1911 ? `${y}（民國 ${y - 1911}）` : `${y}`, y]));
  opt($('m'), '月', Array.from({ length: 12 }, (_, i) => [i + 1, R.pad(i + 1)])); opt($('d'), '日', Array.from({ length: 31 }, (_, i) => [i + 1, R.pad(i + 1)]));
  const T = v => v || '〔待館方填寫〕';
  [`蒐集者：${T(C.org)}`, '用途：洄游卡申請、換發、入館核對與聯絡。', '項目：姓名、生日、證件末四碼、電話，以及您自願填的 Email 與舊卡號。掃證件只在這支手機上讀文字，照片與完整證件號碼都不保存。',
    `期間、地區、對象與方式：保存${C.retention ? ' ' + C.retention : '期限' + T('')}，在臺灣境內由館方人員以電子方式使用。`,
    `您的權利：可要求查詢、閱覽、複製、補充、更正、停止使用或刪除。聯絡：${T(C.contact)}`, '不提供必填資料，就無法辦理洄游卡。']
    .forEach(t => { const p = document.createElement('p'); p.textContent = t; $('notice').append(p); });
  const read = () => ({ rid, at: new Date().toISOString(), name: $('name').value.trim(), birth: $('y').value && $('m').value && $('d').value ? `${$('y').value}-${$('m').value}-${$('d').value}` : '',
    idKind: 'last4', idNo: $('idNo').value.trim().toUpperCase(), phone: R.phone($('phone').value) || $('phone').value, email: $('email').value.trim(), oldCard: R.cardNo($('oldCard').value) || $('oldCard').value.trim() });
  function show(e) {
    let first; for (const k of ['name', 'birth', 'idNo', 'phone', 'oldCard', 'email', 'agree']) {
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
  function fill(p) { $('name').value = p.name; [$('y').value, $('m').value, $('d').value] = p.birth.split('-'); $('idNo').value = p.idNo; $('phone').value = p.phone; $('email').value = p.email; $('oldCard').value = p.oldCard; rid = p.rid; }
  let saved = null; try { saved = sessionStorage.getItem(KEY); } catch {}
  // ---- 掃證件 ----
  let stream = null, shotNo = 0;
  function camOff() { shotNo++; if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; $('video').srcObject = null; }
  const say = t => { $('hint').textContent = t; };
  function busy(on) { $('cam').classList.toggle('busy', on); $('shot').disabled = on; $('pick').disabled = on; }
  async function camOn() {
    view('cam'); busy(false); say('身分證正面放進框裡'); $('shot').disabled = true; IdCard.prepare().catch(() => {}); const mine = ++shotNo;
    try { const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }); if (mine !== shotNo) return st.getTracks().forEach(t => t.stop()); stream = st; $('video').srcObject = st; await $('video').play(); $('shot').disabled = false; }
    catch { if (mine === shotNo) say('相機打不開，可以改按「選照片」拍一張'); }
  }
  // 把畫面上框框的位置換算回相機畫面，只取框裡的部分
  function framed() {
    const v = $('video'), b = v.getBoundingClientRect(), h = document.querySelector('.hole i').getBoundingClientRect(), k = Math.max(b.width / v.videoWidth, b.height / v.videoHeight), ox = (b.width - v.videoWidth * k) / 2, oy = (b.height - v.videoHeight * k) / 2;
    const c = document.createElement('canvas'); c.width = 1280; c.height = 807; c.getContext('2d').drawImage(v, (h.left - b.left - ox) / k, (h.top - b.top - oy) / k, h.width / k, h.height / k, 0, 0, 1280, 807); return c;
  }
  async function use(card) {
    const mine = ++shotNo; busy(true); say('讀取中'); $('video').pause();
    let r; try { r = await IdCard.read(card, m => { if (mine === shotNo && /loading/.test(m.status) && m.progress < 1) say('第一次使用，準備中 ' + Math.round(m.progress * 100) + '%'); }); } catch { r = null; }
    if (mine !== shotNo) return;
    if (!r || !(r.name || r.birth || r.last4)) { busy(false); say(r ? '讀不到字，靠近一點、避開反光再拍' : '這支手機不能自動讀，請按「取消」自己填'); if (stream) $('video').play(); return; }
    const mark = (e, v) => { e.value = v; e.classList.toggle('read', !!v); };
    if (r.name) mark($('name'), r.name); if (r.birth) r.birth.split('-').forEach((v, i) => mark($('ymd'[i]), v)); if (r.last4) mark($('idNo'), r.last4);
    const miss = [[r.name, '姓名'], [r.birth, '生日'], [r.last4, '證件末四碼']].filter(x => !x[0]).map(x => x[1]);
    $('tip').textContent = miss.length ? miss.join('、') + '沒讀到，請自己填' : '已填好，請看一下對不對'; $('tip').hidden = false; view('f'); show({});
  }
  $('trial').hidden = !C.trial;
  $('scan').onclick = $('rescan').onclick = camOn; $('camClose').onclick = () => { view('f'); }; $('manual').onclick = () => view('f');
  $('shot').onclick = () => use(framed()); $('pick').onclick = () => $('file').click();
  $('file').onchange = async () => { const f = $('file').files[0]; $('file').value = ''; if (!f) return; let b; try { b = await createImageBitmap(f); } catch { return say('這張照片打不開，換一張試試'); }
    // 照片沒有框線可對：取正中間、證件比例的最大範圍
    const w = b.width * .94, h = Math.min(b.height, w / 1.586), c = document.createElement('canvas'); c.width = 1280; c.height = 807; c.getContext('2d').drawImage(b, (b.width - w) / 2, (b.height - h) / 2, w, h, 0, 0, 1280, 807); b.close(); use(c); };
  for (const k of ['name', 'y', 'm', 'd', 'idNo']) $(k).addEventListener('input', () => $(k).classList.remove('read'));
  document.addEventListener('visibilitychange', () => { if (document.hidden && !$('cam').hidden && !$('cam').classList.contains('busy')) view('start'); });
  const old = saved && R.decodeVoucher(saved); if (old) { fill(old); $('agree').checked = true; finish({ text: saved }); }
  $('edit').onclick = () => view('f');
  function wipe() { try { sessionStorage.removeItem(KEY); } catch {} $('form').reset(); $('tip').hidden = true; document.querySelectorAll('.read').forEach(e => e.classList.remove('read')); rid = R.uid(); $('qr').width = 1; show({}); }
  $('clear').onclick = () => { wipe(); view('bye'); }; $('again').onclick = () => view('start');
})();
