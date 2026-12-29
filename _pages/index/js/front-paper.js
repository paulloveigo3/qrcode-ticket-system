// 舊紙票：用原本那套「票券 OCR」，自己獨立一頁，這裡只放連結；收好的票由雲端讀進來。網址由雲端給，不寫在網頁裡。
const Paper = (() => {
  const page = () => { const u = String(state.systemSettings.paper || ''); return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u) ? u : ''; };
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
    document.getElementById('paperBtn').onclick = () => {
      const u = page(); if (!u) { closeCameraScanner(false); playErrorBeep(); setDisplay('還沒接上舊紙票', 'warning'); showUserInfo('請按下面的「同步」再試一次'); soonSync(200); return; }
      const w = window.open(u, '_blank'); closeCameraScanner(false); if (w) w.opener = null; else location.href = u; // 擋彈出視窗的手機就在同一頁打開
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden && page()) soonSync(1500); }); // 拍完回來就更新人數
    window.addEventListener('online', () => send()); setInterval(send, 60000); setTimeout(send, 5000); // 之前留在手機、還沒傳完的照片照樣補傳
  }
  return { init, open: () => false };
})();
