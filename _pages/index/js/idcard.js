// 證件辨識：找字和認字都在這支手機上跑（vendor/ocr2）。圖片只在記憶體裡，辨識完就清掉，不存檔、不上傳。
(function (g) {
  const R = g.Rules; let ready = null, w = null, no = 0, tell = () => {}; const wait = new Map();
  function prepare(onProgress) {
    if (onProgress) tell = onProgress;
    return ready ||= new Promise((ok, bad) => {
      w = new Worker('vendor/ocr2/worker.js'); const fail = e => { ready = null; w.terminate(); wait.forEach(q => q[1](e)); wait.clear(); bad(e); };
      w.onerror = fail; w.onmessage = ({ data: d }) => { if (d.id) { const q = wait.get(d.id); wait.delete(d.id); d.error ? q[1](Error(d.error)) : q[0](d.lines); } else if (d.ready) ok(); else if (d.failed) fail(Error(d.failed)); else tell(d.progress); };
    });
  }
  const DIGIT = { O: 0, Q: 0, D: 0, I: 1, L: 1, '|': 1, Z: 2, S: 5, B: 8, G: 6 };
  // 整行就是一個號碼、檢查碼也對，才算數
  function findId(t) {
    const s = t.toUpperCase().replace(/[^A-Z0-9|]/g, ''); if (s.length !== 10) return '';
    const c = ({ 0: 'O', 1: 'I', 2: 'Z', 5: 'S', 8: 'B' }[s[0]] || s[0]) + [...s.slice(1)].map(x => DIGIT[x] ?? x).join(''); return /^[A-Z][1289]\d{8}$/.test(c) && R.idOk(c) ? c : '';
  }
  function date(t) {
    const m = /(\d{1,3})年(\d{1,2})月(\d{1,2})日?/.exec(t.replace(/\s/g, '').replace(/[Oo〇]/g, '0').replace(/[Il|]/g, '1')); if (!m || !+m[2] || +m[2] > 12 || !+m[3] || +m[3] > 31) return '';
    const v = `${+m[1] + 1911}-${R.pad(m[2])}-${R.pad(m[3])}`; return v <= R.day() && +m[1] + 1911 >= new Date().getFullYear() - 110 ? v : '';
  }
  const mid = l => (l.box[1] + l.box[3]) / 2, tall = l => l.box[3] - l.box[1], han = t => t.replace(/[^\u4e00-\u9fff]/g, '');
  const LABEL = /姓名|出生|民國|中華|身分|統一|編號|性別|發證|日期|年月|換發|補發|^[男女]$/;
  function front(L) {
    const out = {}, id = L.map(l => [findId(l.text), l]).filter(q => q[0]).sort((a, b) => b[1].conf - a[1].conf)[0]; if (id) out.last4 = [id[0].slice(-4), id[1].conf];
    // 證件上有出生和發證兩個日期：看到兩個取上面那個；只看到一個，下面要有性別欄，而且那行沒有換發字樣，才確定是生日
    const D = L.map(l => [date(l.text), l]).filter(q => q[0]).sort((a, b) => mid(a[1]) - mid(b[1])), two = new Set(D.map(q => q[0])).size > 1, b = D[0];
    if (b && !/[發証證換補(（]/.test(b[1].text) && (two || L.some(l => mid(l) > mid(b[1]) && /性別|^[男女]$/.test(l.text)))) out.birth = [b[0], b[1].conf];
    // 姓名：生日上面、標題下面，字最大的那一行
    const top = b && b[1], head = L.find(l => /中華|國民身/.test(l.text)), n = L.map(l => [han(l.text).replace(/^姓[名多各夕]?|^名/, ''), l]).filter(([t, l]) => t.length >= 2 && t.length <= 6 && !LABEL.test(t) && (!top || mid(l) < mid(top)) && (!head || mid(l) > mid(head)) && (top || head)).sort((a, b) => tall(b[1]) - tall(a[1]))[0];
    if (n && !/[A-Za-z0-9]/.test(n[1].text)) out.name = [n[0], n[1].conf, n[1], top];
    return out;
  }
  // 背面只找住址：從縣市開始、到幾號幾樓為止；父母、配偶、出生地都不取
  const CITY = '臺北市 新北市 桃園市 臺中市 臺南市 高雄市 基隆市 新竹市 嘉義市 新竹縣 苗栗縣 彰化縣 南投縣 雲林縣 嘉義縣 屏東縣 宜蘭縣 花蓮縣 臺東縣 澎湖縣 金門縣 連江縣'.split(' ');
  function findAddr(t) {
    const s = t.replace(/[^\u4e00-\u9fff0-9\-\n]/g, '').replace(/\n+/g, '\n').replace(/台([北中南東])/g, '臺$1').replace(/^.*出生地?.*$/gm, '').replace(/^(?:臺灣省)?.{2}[縣市]$/gm, '').replace(/^.*臺灣省.*$/gm, '').replace(/住址/g, '').replace(/([里村]\n?\d{1,3})[^\d鄰\n]/g, '$1鄰'); let best = '';
    for (let i = 0; i + 8 < s.length; i++) {
      const w = s.slice(i, i + 3), c = CITY.find(q => q === w) || CITY.find(q => q[2] === w[2] && (q[0] === w[0]) + (q[1] === w[1]) === 1); if (!c) continue;
      const m = /^[^號]{4,46}?\d[^號\n]{0,4}號(?:之\d{1,2})?(?:[\d一二三四五六七八九十]{1,3}樓)?(?:之\d{1,2})?(?:[\d-]{1,5}室)?/.exec(s.slice(i + 3)); if (m && /[鄉鎮市區]/.test(m[0].slice(0, 6))) best = c + m[0].replace(/\n/g, '');
    }
    return best;
  }
  function back(L) {
    const rows = []; for (const l of [...L].sort((a, b) => mid(a) - mid(b))) { const r = rows.at(-1); if (r && Math.abs(mid(r[0]) - mid(l)) < Math.min(tall(r[0]), tall(l)) * .5) r.push(l); else rows.push([l]); }
    const v = findAddr(rows.map(r => r.sort((a, b) => a.box[0] - b.box[0]).map(l => l.text).join('')).join('\n')); if (!v) return {};
    const c = L.filter(l => han(l.text).length > 2 && han(v).includes(han(l.text).replace(/^住?址/, '').slice(-3))).map(l => l.conf); return { addr: [v, c.length ? Math.min(...c) : 0] };
  }
  // 一次一張。找到的每一項用 tell(哪一項, 內容, 把握) 交出去；正反面不用先說
  async function scan(card, want, tell) {
    await prepare(); const see = async only => { const id = ++no, bmp = await createImageBitmap(card); return new Promise((a, b) => { wait.set(id, [a, b]); w.postMessage({ id, bmp, only }, [bmp]); }); };
    const L = await see(), r = { ...front(L), ...back(L) }; let n = 0;
    if (r.name) { // 姓名和生日的左邊是對齊的；姓名明顯縮在右邊，就是姓沒框到，往左拉回來重讀
      const [t, , a, b] = r.name, h = tall(a) * card.height / card.width; r.name.length = 2;
      if (b && a.box[0] > b.box[0] + h * .8) { const [q] = await see([Math.max(0, b.box[0] - h * .3), a.box[1], a.box[2], a.box[3]]), v = q && han(q.text).replace(/^姓[名多各夕]?|^名/, ''); if (v && v.length > t.length && v.endsWith(t)) r.name = [v, q.conf]; else r.name[1] = Math.min(r.name[1], .9); }
      if (r.name[0].length < 3) r.name[1] = Math.min(r.name[1], .9); // 兩個字的名字很少，要多讀一次才收
    }
    card.width = card.height = 1;
    for (const k in r) if (want.has(k)) { n++; tell(k, ...r[k]); } return n;
  }
  // 整張圖讀成一行一行的字（舊紙票用）
  async function lines(bmp) { await prepare(); const id = ++no; return new Promise((a, b) => { wait.set(id, [a, b]); w.postMessage({ id, bmp }, [bmp]); }); }
  g.IdCard = { prepare, scan, lines };
})(window);
