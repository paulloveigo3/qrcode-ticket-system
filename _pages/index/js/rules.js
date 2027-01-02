// 純規則：不碰畫面、不碰儲存
(function (g) {
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const day = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const uid = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => pad(b.toString(16))).join('');
  const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return day(new Date(y, m - 1, d + n)); };

  const TYPES = [
    ['全票', 'AD', 1], ['團體票', 'GP', 0], ['優待票', 'PM', 2], ['愛心票', 'RS', 2],
    ['殘障殘陪', 'DC', 3], ['未滿六歲', 'US', 3], ['白沙居民', 'WR', 3], ['其他', 'OR', 3]
  ].map(([name, code, beeps]) => ({ name, code, beeps, price: null, enabled: true }));

  // 卡號：RTC718、FF000718、718 都整理成 R000718
  function cardNo(v) {
    const m = String(v || '').trim().toUpperCase().match(/^(?:RTC|FF|R)?0*(\d{1,6})$/);
    return m && Number(m[1]) ? 'R' + pad(m[1], 6) : '';
  }
  const looksCard = v => /^(?:RTC|FF|R)\d{1,}$/i.test(v) && !!cardNo(v);

  // 身分證與居留證檢查碼
  function idOk(v) {
    v = String(v || '').trim().toUpperCase();
    if (/^[A-Z][A-D]\d{8}$/.test(v)) return true; // 舊式居留證
    if (!/^[A-Z][1289]\d{8}$/.test(v)) return false;
    const n = 'ABCDEFGHJKLMNPQRSTUVXYWZIO'.indexOf(v[0]) + 10;
    let s = Math.floor(n / 10) + (n % 10) * 9;
    for (let i = 1; i < 9; i++) s += Number(v[i]) * (9 - i);
    return (s + Number(v[9])) % 10 === 0;
  }
  function phone(v) {
    const s = String(v || '').replace(/[\s\-()]/g, '');
    return /^(09\d{8}|0[2-8]\d{7,8}|\+\d{8,15})$/.test(s) ? s : '';
  }
  const mailOk = v => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  function birthOk(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); if (!m) return false;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.getMonth() === +m[2] - 1 && s <= day() && +m[1] >= 1900;
  }
  const roc = s => { const [y, m, d] = (s || '').split('-').map(Number); return y > 1911 ? `民國 ${y - 1911} 年 ${m} 月 ${d} 日` : s || ''; };
  // 生日用數字打：0750312、75/3/12、19860312 都認得；看不懂或日期不存在回空的
  function birthOf(v) {
    const s = String(v || '').trim(), p = s.split(/[^\d]+/).filter(Boolean), d = s.replace(/\D/g, '');
    const [y, m, n] = p.length === 3 ? p : d.length === 8 ? [d.slice(0, 4), d.slice(4, 6), d.slice(6)] : d.length === 7 || d.length === 6 ? [d.slice(0, -4), d.slice(-4, -2), d.slice(-2)] : [];
    if (!n) return ''; const b = `${Number(y) < 200 ? Number(y) + 1911 : y}-${pad(Number(m))}-${pad(Number(n))}`; return birthOk(b) ? b : '';
  }
  // 可不填的兩題；要改選項改這裡
  const JOBS = ['學生', '軍公教', '農林漁牧', '製造、營造', '商業、服務', '金融、保險', '資訊、科技', '醫療', '自由業', '家管', '退休', '其他'];
  const EDUS = ['國小以下', '國中', '高中職', '專科', '大學', '研究所以上'];
  function checkPerson(p) {
    const e = {};
    if (!p.name || p.name.trim().length < 2) e.name = '請填完整姓名';
    if (!birthOk(p.birth)) e.birth = '請選正確的生日';
    if (!/^[A-Z0-9]{4}$/.test(p.idNo || '')) e.idNo = '請填證件號碼最後四個字';
    if (!p.addr || p.addr.trim().length < 6) e.addr = '請填完整地址';
    if (!phone(p.phone)) e.phone = '電話不對，例如 0912345678';
    if (!mailOk(p.email)) e.email = 'Email 格式不對';
    if (p.oldCard && !cardNo(p.oldCard)) e.oldCard = '卡號不對，例如 R000123';
    if (p.newCard && !cardNo(p.newCard)) e.newCard = '卡號不對，例如 R000123';
    return e;
  }

  // 登記憑證：個資只在 QR 圖裡，不放進網址
  const HEAD = 'HYK1.';
  const b64 = u8 => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  function sum(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return pad(h.toString(16), 8); }
  function encodeVoucher(p) {
    const body = b64(new TextEncoder().encode(JSON.stringify([p.rid, p.at, p.name, p.birth, p.idKind, p.idNo, p.phone, p.email || '', p.oldCard || '', p.addr || '', p.job || '', p.edu || '', p.newCard || ''])));
    return HEAD + body + '.' + sum(body);
  }
  // 查詢憑證：只有姓名、生日、末四碼，給前台手機比對用
  const encodeAsk = p => { const b = b64(new TextEncoder().encode(JSON.stringify([p.name || '', p.birth, p.last4]))); return 'HYQ1.' + b + '.' + sum(b); };
  function decodeAsk(s) { const m = /^HYQ1\.([\w-]+)\.([0-9a-f]{8})$/.exec(s); if (!m || sum(m[1]) !== m[2]) return null; try { const [name, birth, last4] = JSON.parse(new TextDecoder().decode(unb64(m[1]))); return birthOk(birth) && /^\d{4}$/.test(last4) ? { name: String(name).slice(0, 40), birth, last4 } : null; } catch { return null; } }
  function decodeVoucher(s) {
    const m = /^HYK1\.([\w-]+)\.([0-9a-f]{8})$/.exec(s);
    if (!m || sum(m[1]) !== m[2]) return null;
    try {
      const [rid, at, name, birth, idKind, idNo, ph, email, oldCard, addr, job, edu, newCard] = JSON.parse(new TextDecoder().decode(unb64(m[1])));
      const p = { rid, at, name, birth, idKind, idNo, phone: ph, email, oldCard, addr, job: JOBS.includes(job) ? job : '', edu: EDUS.includes(edu) ? edu : '', newCard: cardNo(newCard) };
      const e = checkPerson(p); if (!p.addr) delete e.addr; // 兩頁可以分開更新，舊版登記頁沒有地址也收
      return /^[0-9a-f]{16}$/.test(rid) && Object.keys(e).length === 0 ? p : null;
    } catch { return null; }
  }

  // 掃到的內容是什麼
  function parseScan(raw, types, today = day()) {
    const s = String(raw || '').trim();
    if (!s) return { kind: 'empty' };
    if (/^HYK1\./i.test(s)) { const v = decodeVoucher(s); return v ? { kind: 'voucher', person: v } : { kind: 'bad', msg: '登記憑證沒掃完整', hint: '再掃一次；掃描槍請關閉 Caps Lock' }; }
    if (/[^\x20-\x7e]/.test(s)) return { kind: 'bad', msg: '輸入法不對', hint: '請切換成英文再掃' };
    if (s.includes(',')) {
      const [c, d] = s.split(',').map(x => x.trim()); const code = c.toUpperCase();
      const prefix = (code.match(/^[A-Z]+/) || [''])[0]; const t = types.find(x => x.code === prefix);
      if (!t || !/^\d{8}$/.test(d || '')) return { kind: 'bad', msg: '不認識的票', hint: code };
      if (d !== today.replace(/-/g, '')) return { kind: 'bad', msg: '不是今天的票', hint: `${d.slice(0, 4)}/${d.slice(4, 6)}/${d.slice(6)}` };
      return { kind: 'ticket', key: `t:${code}:${d}`, code, type: t.name, beeps: t.beeps };
    }
    if (/^B\d{7}$/i.test(s)) return { kind: 'ticket', key: 'b:' + s.toUpperCase(), code: s.toUpperCase(), type: '全票B', beeps: 1, note: '旅行社未核對' };
    if (looksCard(s)) return { kind: 'card', no: cardNo(s) };
    if (/^[0-9A-F]{32,}$/i.test(s) || /^[A-Za-z0-9+/]{20,}={0,2}$/.test(s)) return { kind: 'bad', msg: '加密票還不能讀', hint: '請改輸入票面上的 B 開頭票號' };
    return { kind: 'bad', msg: '不認識的內容', hint: s.slice(0, 40) };
  }
  const expiry = (m, days) => addDays(m.appliedAt, days);
  const mask = s => { s = String(s || ''); return s.length < 7 ? s : s.slice(0, 3) + '•'.repeat(s.length - 6) + s.slice(-3); };
  g.Rules = { TYPES, JOBS, EDUS, looksCard, pad, day, time, uid, addDays, cardNo, idOk, birthOf, phone, checkPerson, roc, encodeVoucher, decodeVoucher, encodeAsk, decodeAsk, parseScan, expiry, mask };
})(window);
