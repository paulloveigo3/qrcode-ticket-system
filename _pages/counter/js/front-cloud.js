// 新的雲端連線。網址和通行碼不寫在網頁裡，由「連線碼」設定，只存在這台。
(function (g) {
  const K = 'ft_front_v1:', get = k => { try { return localStorage.getItem(K + k) || ''; } catch { return ''; } };
  const unb = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
  function parse(code) { const m = /^FTSET1\.([\w-]+)$/.exec(code || ''); if (!m) return null; try { const [u, k] = JSON.parse(unb(m[1])); return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u) && /^[\w-]{20,}$/.test(k) ? { u, k } : null; } catch { return null; } }
  let conf = parse(get('cloud'));
  function device() { let d = get('device'); if (!/^[0-9a-f]{12}$/.test(d)) { d = [...crypto.getRandomValues(new Uint8Array(6))].map(b => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem(K + 'device', d); } return d; }
  async function call(action, payload = {}) {
    if (!conf) throw Error('還沒接雲端');
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 45000); let d;
    try { const r = await fetch(conf.u, { method: 'POST', redirect: 'follow', signal: stop.signal, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: conf.k, action, payload }) }); d = JSON.parse(await r.text()); }
    catch (e) { throw Error(e.name === 'AbortError' ? '等太久沒有回應' : e instanceof SyntaxError ? '雲端回應不對，請檢查部署' : '連不上網路'); } finally { clearTimeout(t); }
    if (!d.ok) { const e = Error(d.message || '雲端執行失敗'); e.busy = !!d.busy; throw e; } return d;
  }
  g.Cloud = { on: () => !!conf, code: () => conf ? get('cloud') : '', set: c => { const p = parse(c); if (!p) return false; localStorage.setItem(K + 'cloud', c); conf = p; return true; }, call, device };
  // 其他頁做的事先放這裡，前台頁同步時一起帶走
  const read = () => { try { return JSON.parse(get('outbox') || '[]'); } catch { return []; } };
  g.Outbox = { device, push: x => localStorage.setItem(K + 'outbox', JSON.stringify([...read().filter(q => q.id !== x.id), x])), drain: () => { const a = read(); if (a.length) localStorage.removeItem(K + 'outbox'); return a; } };
})(window);
