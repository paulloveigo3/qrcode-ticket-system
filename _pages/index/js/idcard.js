// 證件辨識：整段都在這支手機上跑。圖片只在記憶體裡，辨識完就清掉，不存檔、不上傳。
(function (g) {
  const BASE = new URL('vendor/ocr/', location.href).href, R = g.Rules; let ready = null, tell = () => {};
  function prepare(onProgress) {
    if (onProgress) tell = onProgress;
    return ready ||= Tesseract.createWorker(['chi_tra', 'eng'], 1, { workerPath: BASE + 'worker.min.js', corePath: BASE, langPath: BASE, workerBlobURL: false, gzip: true, logger: m => tell(m) })
      .catch(e => { ready = null; throw e; });
  }
  // 灰階＋依畫面明暗自動拉開對比；證件底紋淡掉，字留下來
  function clean(cv) {
    const cx = cv.getContext('2d', { willReadFrequently: true }), im = cx.getImageData(0, 0, cv.width, cv.height), d = im.data, h = new Uint32Array(256), n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) { const v = d[i] * .5 + d[i + 1] * .4 + d[i + 2] * .1 | 0; d[i] = v; h[v]++; }
    let a = 0, lo = 0; while (lo < 255 && (a += h[lo]) < n * .02) lo++; let b = 0, hi = 255; while (hi > 0 && (b += h[hi]) < n * .35) hi--;
    const k = 255 / Math.max(30, hi - lo); for (let i = 0; i < d.length; i += 4) { const v = Math.max(0, Math.min(255, (d[i] - lo) * k)); d[i] = d[i + 1] = d[i + 2] = v; } cx.putImageData(im, 0, 0); return cv;
  }
  const crop = (cv, x, y, w, h, up = 1) => { const o = document.createElement('canvas'); o.width = cv.width * w * up; o.height = cv.height * h * up; o.getContext('2d').drawImage(cv, cv.width * x, cv.height * y, cv.width * w, cv.height * h, 0, 0, o.width, o.height); return o; };
  const DIGIT = { O: 0, Q: 0, D: 0, I: 1, L: 1, '|': 1, Z: 2, S: 5, B: 8, G: 6 };
  function findId(t) {
    const s = t.toUpperCase().replace(/[^A-Z0-9|]/g, '');
    for (let i = 0; i + 10 <= s.length; i++) { const c = s[i].replace('0', 'O').replace('1', 'I').replace('8', 'B').replace('5', 'S').replace('2', 'Z') + [...s.slice(i + 1, i + 10)].map(x => DIGIT[x] ?? x).join(''); if (/^[A-Z][1289]\d{8}$/.test(c) && R.idOk(c)) return c; }
    return '';
  }
  // 證件上有出生和發證兩個日期。一次看到兩個就取早的；只看到一個時，要確定不是發證日期才用，寧可留白也不填錯
  function findBirth(t, whole) {
    const all = [], lo = new Date().getFullYear() - 110;
    for (const line of t.split('\n')) {
      const s = line.replace(/\s/g, '').replace(/[Oo]/g, '0').replace(/[Il|]/g, '1');
      for (const m of s.matchAll(/(\d{1,3})[年乍午牛][^\d]{0,2}(\d{1,2})[月用目][^\d]{0,2}(\d{1,2})/g)) { const y = +m[1] + 1911, v = `${y}-${R.pad(m[2])}-${R.pad(m[3])}`; if (y >= lo && +m[2] && +m[2] < 13 && +m[3] && +m[3] < 32 && v <= R.day()) all.push([v, /[發証證換補市縣()（）]/.test(s)]); }
    }
    if (new Set(all.map(x => x[0])).size > 1) return all.map(x => x[0]).sort()[0];
    return all.length && !all[0][1] && !whole ? all[0][0] : '';
  }
  const LABEL = /姓|名|出生|民國|中華|身分|統一|編號|性別|男|女|發證|日期|年|月/;
  function findName(t) {
    const lines = t.split('\n').map(l => l.replace(/[^\u4e00-\u9fff]/g, '')).filter(Boolean);
    for (const l of lines) { const m = /名([\u4e00-\u9fff]{2,4})$/.exec(l); if (m && !LABEL.test(m[1])) return m[1]; }
    return lines.filter(l => l.length >= 2 && l.length <= 4 && !LABEL.test(l)).sort((a, b) => b.length - a.length)[0] || '';
  }
  const AZ = { tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789' };
  const see = async (cv, psm, extra = {}) => { const w = await prepare(); await w.setParameters({ tessedit_pageseg_mode: psm, tessedit_char_whitelist: '', ...extra }); const t = (await w.recognize(cv)).data.text; cv.width = cv.height = 1; return t; };
  const part = (card, [x, y, ww, hh, up, psm, extra]) => see(crop(card, x, y, ww, hh, up), psm, extra);
  // 每一項由近到遠試幾種看法，讀到就停；順序是在各種歪斜、模糊、陰影的測試圖上排出來的
  const tries = async (card, find, list) => { for (const q of list) { const v = find(await part(card, q)); if (v) return v; } return ''; };
  // 版面固定：姓名在左上、生日在中間、號碼在右下。先各看各的，沒讀到再看整張
  async function front(card, want, tell) {
    let n = 0; const got = (k, v) => { if (v) { n++; tell(k, v); } return v; };
    if (want.has('birth')) got('birth', await tries(card, findBirth, [[0, .4, .8, .3, .8, '6'], [.1, .44, .62, .2, 1, '7'], [.14, .47, .5, .16, .7, '7'], [0, .42, .75, .28, .5, '6'], [.1, .44, .62, .22, 1.4, '6']]));
    if (want.has('last4')) got('last4', (await tries(card, findId, [[.5, .74, .5, .26, 1, '6', AZ], [.55, .8, .45, .18, .7, '7', AZ], [.4, .68, .6, .32, .8, '11', AZ]])).slice(-4));
    if (want.has('name')) {
      const names = []; for (const q of [[0, .12, .72, .34, .55, '6'], [.13, .16, .56, .22, .55, '7'], [0, .12, .72, .34, 1, '6'], [.13, .12, .58, .3, .4, '11']]) { const v = findName(await part(card, q)); if (v) names.push(v); if (v.length >= 3 && names.filter(q => q === v).length > 1 || names.length > 2) break; }
      got('name', names.sort((a, b) => names.filter(q => q === b).length - names.filter(q => q === a).length || b.length - a.length)[0]);
    }
    return n;
  }
  // 背面只找住址：從縣市開始、到幾號幾樓為止；父母、配偶、出生地都不取
  const CITY = '臺北市 新北市 桃園市 臺中市 臺南市 高雄市 基隆市 新竹市 嘉義市 新竹縣 苗栗縣 彰化縣 南投縣 雲林縣 嘉義縣 屏東縣 宜蘭縣 花蓮縣 臺東縣 澎湖縣 金門縣 連江縣'.split(' ');
  function findAddr(t) {
    // 換行先留著：門牌後面不跨行，才不會把下一行的雜點接上去
    const s = t.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 65248)).replace(/[^\u4e00-\u9fff0-9\-\n]/g, '').replace(/\n+/g, '\n').replace(/台([北中南東])/g, '臺$1').replace(/住址/g, '').replace(/([里村]\n?\d{1,3})[^\d鄰\n]/g, '$1鄰'); let best = '';
    for (let i = 0; i + 8 < s.length; i++) {
      const w = s.slice(i, i + 3), c = CITY.find(q => q === w) || CITY.find(q => q[2] === w[2] && (q[0] === w[0]) + (q[1] === w[1]) === 1); if (!c) continue;
      const m = /^[^號]{4,46}?\d[^號\n]{0,4}號(?:之\d{1,2})?(?:[\d一二三四五六七八九十]{1,3}樓)?(?:之\d{1,2})?(?:[\d-]{1,5}室)?/.exec(s.slice(i + 3)); if (m) best = c + m[0].replace(/\n/g, ''); // 取最靠近門牌的那個縣市
    }
    return best;
  }
  async function back(card, want, tell) {
    if (!want.has('addr')) return 0; const v = await tries(card, findAddr, [[0, .46, 1, .34, 1, '6'], [.1, .4, .9, .42, .7, '6'], [0, .3, 1, .6, .8, '11']]); if (v) tell('addr', v); return v ? 1 : 0;
  }
  // 一次只讀一張；同時讀會互相蓋掉設定
  let line = Promise.resolve();
  const scan = (card, want, tell) => { const next = line.then(async () => {
    await prepare(); clean(card); const a = ['name', 'birth', 'last4'].some(k => want.has(k)), b = want.has('addr'); let n = 0, turn = a ? [front, back] : [back];
    if (a && b) { const t = (await part(card, [0, 0, 1, 1, .5, '11'])).replace(/\s/g, ''), f = (t.match(/姓名|性別|統一|編號|發證|換發|年月日/g) || []).length, r = (t.match(/配偶|役別|出生地|住址|父|母/g) || []).length; if (r > f) turn = [back]; else if (f > r) turn = [front]; }
    else if (a) turn = [front];
    for (const go of turn) if (n = await go(card, want, tell)) break;
    card.width = card.height = 1; return n;
  }); line = next.catch(() => {}); return next; };
  g.IdCard = { prepare, scan, _: { findAddr, findId, findBirth, findName } };
})(window);
