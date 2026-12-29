// 舊紙票：獨立的「票券 OCR」網頁（web/ticket-ocr），這裡只放連結；兩頁用同一個雲端。
const Paper = (() => {
  const PAGE = '../ticket-ocr/'; // 同一個帳號的另一個 GitHub 網頁，連線密碼共用
  // ---- 照片先存在手機，傳成功才刪 ----
  const db = () => new Promise((ok, bad) => { const q = indexedDB.open('front-paper', 1); q.onupgradeneeded = () => q.result.createObjectStore('photo', { keyPath: 'name' }); q.onsuccess = () => ok(q.result); q.onerror = () => bad(q.error); });
  const act = async (mode, f) => { const d = await db(); try { return await new Promise((ok, bad) => { const t = d.transaction('photo', mode), r = f(t.objectStore('photo')); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => bad(t.error); }); } finally { d.close(); } };
  let sending = false;
  async function send(tell) {
    if (sending || !Cloud.on()) return; sending = true; let n = 0;
    try {
      for (const name of await act('readonly', s => s.getAllKeys())) { const p = await act('readonly', s => s.get(name)), url = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(p.blob); }); await Cloud.call('putPhoto', { name: p.name, note: p.note, jpg: url.slice(url.indexOf(',') + 1) }); await act('readwrite', s => s.delete(name)); n++; }
      if (n) addSystemLog(`舊紙票照片 ${n} 張已存到雲端`, 'st-ok');
    } catch { if (tell) addSystemLog('照片先留在手機，連上會自動補傳'); } finally { sending = false; }
  }
  function init() {
    document.getElementById('paperBtn').onclick = () => { closeCameraScanner(false); location.href = new URL(PAGE, location.href).href; };
    window.addEventListener('pageshow', () => soonSync(1500)); // 拍完回來就更新人數
    window.addEventListener('online', () => send()); setInterval(send, 60000); setTimeout(send, 5000); // 之前留在手機、還沒傳完的照片照樣補傳
  }
  return { init, open: () => false };
})();
