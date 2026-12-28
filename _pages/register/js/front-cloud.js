// 新的雲端連線。網址和通行碼不寫在網頁裡，由「連線碼」設定，只存在這台。
(function (g) {
  const K = 'ft_front_v1:', get = k => { try { return localStorage.getItem(K + k) || ''; } catch { return ''; } };
  const unb = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
  function parse(code) { const m = /^FTSET1\.([\w-]+)$/.exec(code || ''); if (!m) return null; try { const [u, k] = JSON.parse(unb(m[1])); return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u) && /^[\w-]{20,}$/.test(k) ? { u, k } : null; } catch { return null; } }
  let conf = parse(get('cloud'));
  function device() { let d = get('device'); if (!/^[0-9a-f]{12}$/.test(d)) { d = [...crypto.getRandomValues(new Uint8Array(6))].map(b => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem(K + 'device', d); } return d; }
  // 民眾的手機沒有鑰匙：海報上的網址帶著雲端位置，只能登記和查自己的卡號
  const pub = /^#c=([\w-]{20,120})$/.exec(location.hash); const openUrl = pub && `https://script.google.com/macros/s/${pub[1]}/exec`;
  const call = (action, payload = {}) => conf ? send(conf.u, { v: 1, key: conf.k, requestId: crypto.randomUUID(), payload: { action, payload } }) : Promise.reject(Error('還沒接雲端'));
  const open = (action, payload = {}) => openUrl ? send(openUrl, { v: 1, open: true, payload: { action, payload } }) : Promise.reject(Error('還沒接雲端'));
  async function send(url, body) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 45000); let d;
    try { const r = await fetch(url, { method: 'POST', redirect: 'follow', signal: stop.signal, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) }); d = JSON.parse(await r.text()); }
    catch (e) { throw Error(e.name === 'AbortError' ? '等太久沒有回應' : e instanceof SyntaxError ? '雲端回應不對，請檢查部署' : '連不上網路'); } finally { clearTimeout(t); }
    if (d.ok) d = d.result || { ok: false }; else d = { ok: false, message: d.error === 'KEY_REJECTED' ? '連線碼不對，請重新掃一次' : d.detail || d.error };
    if (!d.ok) { const e = Error(d.message || '雲端執行失敗'); e.busy = !!d.busy; throw e; } return d;
  }
  // 密碼接手機：雲端位置在上傳網頁時附上（data/cloud.json），鑰匙用密碼向雲端換
  const place = async () => { try { const r = await fetch('data/cloud.json', { cache: 'no-store' }), d = r.ok && await r.json(); return d && /^[\w-]{20,120}$/.test(d.c) ? `https://script.google.com/macros/s/${d.c}/exec` : ''; } catch { return ''; } };
  const pair = async (u, code) => { const r = await send(u, { v: 1, open: true, payload: { action: 'pair', payload: { code, device: device() } } }); return 'FTSET1.' + btoa(JSON.stringify([u, r.key])).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  g.Cloud = { place, pair, pairCode: () => call('pairCode', { key: conf && conf.k }), on: () => !!conf, code: () => conf ? get('cloud') : '', set: c => { const p = parse(c); if (!p) return false; localStorage.setItem(K + 'cloud', c); conf = p; return true; }, call, open, canOpen: !!openUrl, device };
  // 其他頁做的事先放這裡，前台頁同步時一起帶走
  const read = () => { try { return JSON.parse(get('outbox') || '[]'); } catch { return []; } };
  g.Outbox = { device, push: x => localStorage.setItem(K + 'outbox', JSON.stringify([...read().filter(q => q.id !== x.id), x])), drain: () => { const a = read(); if (a.length) localStorage.removeItem(K + 'outbox'); return a; } };
})(window);
