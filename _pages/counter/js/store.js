// 資料層。畫面只呼叫這裡的方法；之後接共用後端，只要換掉 createStore 傳回的物件。
// 介面說明見 README.md「資料層介面」。
(function (g) {
  const R = g.Rules;
  function openDb() {
    return new Promise((ok, no) => {
      const q = indexedDB.open('front-ticketing-v1', 1);
      q.onupgradeneeded = () => {
        const d = q.result;
        d.createObjectStore('entries', { keyPath: 'id' }).createIndex('date', 'date');
        d.createObjectStore('sales', { keyPath: 'id' }).createIndex('date', 'date');
        const m = d.createObjectStore('members', { keyPath: 'id' }); m.createIndex('cardNo', 'cardNo'); m.createIndex('idNo', 'idNo');
        d.createObjectStore('kv');
      };
      q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
    });
  }
  const p = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

  const box = g.Outbox; if (!box) throw Error('front-cloud.js 要先載入'); const sendMember = m => box.push({ id: 'm:' + m.id, time: m.updatedAt, kind: 'member', content: m.cardNo, member: m });
  const sendEntry = e => box.push({ id: `${box.device()}:${e.code}:${e.date}`, time: `${e.date} ${e.time}`, kind: e.voided ? 'void' : 'counter', content: e.code, raw: e.code, ticketCategory: e.type });
  class LocalStore {
    constructor() { this.shared = false; this.ready = openDb(); }
    async tx(names, mode, fn) {
      const db = await this.ready, t = db.transaction(names, mode);
      const done = new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error || Error('儲存失敗')); });
      let out; try { out = await fn(...[].concat(names).map(n => t.objectStore(n))); } catch (e) { done.catch(() => {}); try { t.abort(); } catch {} throw e; }
      await done; return out;
    }
    // 設定
    async settings() {
      const s = (await this.tx('kv', 'readonly', k => p(k.get('settings')))) || {};
      return { types: R.TYPES.map(t => ({ ...t })), formUrl: '', device: R.uid().slice(0, 2).toUpperCase(), seq: 0, ...s };
    }
    saveSettings(s) { return this.tx('kv', 'readwrite', k => p(k.put(s, 'settings'))); }
    async nextSerial() {
      const s = await this.settings();
      return this.tx('kv', 'readwrite', async k => { const c = (await p(k.get('settings'))) || s; c.seq = (c.seq || 0) + 1; await p(k.put(c, 'settings')); return c.device + R.pad(c.seq, 5); });
    }
    // 入館：同一個 key 只會成立一次；作廢過的可以重新入館
    addEntry(e) {
      return this.tx('entries', 'readwrite', async s => {
        const old = await p(s.get(e.id)); if (old && !old.voided) return { dup: old };
        const now = new Date(); const row = { date: R.day(now), time: R.time(now), at: now.toISOString(), ...e, voided: false, updatedAt: now.toISOString() };
        await p(s.put(row)); return { row };
      }).then(r => { if (r.row) sendEntry(r.row); return r; });
    }
    async setVoid(store, id, voided) {
      const r = await this.tx(store, 'readwrite', async s => { const r = await p(s.get(id)); if (!r) return; r.voided = voided; r.updatedAt = new Date().toISOString(); await p(s.put(r)); return r; });
      if (r) store === 'members' ? sendMember(r) : sendEntry(r);
    }
    async entries(date) { const a = await this.tx('entries', 'readonly', s => p(s.index('date').getAll(date))); return a.sort((x, y) => y.at.localeCompare(x.at)); }
    // 購票：銷售與入館同時成立或同時失敗
    addSale(sale, entries) {
      return this.tx(['sales', 'entries'], 'readwrite', async (s, en) => {
        const now = new Date(), base = { date: R.day(now), time: R.time(now), at: now.toISOString(), voided: false, updatedAt: now.toISOString() };
        await p(s.add({ ...base, ...sale })); for (const e of entries) await p(en.add({ ...base, ...e }));
        return [{ ...base, ...sale }, entries.map(e => ({ ...base, ...e }))];
      }).then(([r, a]) => { a.forEach(sendEntry); return r; });
    }
    async voidSale(id, voided) {
      return this.tx(['sales', 'entries'], 'readwrite', async (s, en) => {
        const at = new Date().toISOString(), r = await p(s.get(id)); r.voided = voided; r.updatedAt = at; await p(s.put(r));
        const a = []; for (const k of r.entryIds) { const e = await p(en.get(k)); if (e && e.voided !== voided) { e.voided = voided; e.updatedAt = at; await p(en.put(e)); a.push(e); } } return a;
      }).then(a => a.forEach(sendEntry));
    }
    sale(id) { return this.tx('sales', 'readonly', s => p(s.get(id))); }
    async sales(date) { const a = await this.tx('sales', 'readonly', s => p(s.index('date').getAll(date))); return a.sort((x, y) => y.at.localeCompare(x.at)); }
    // 洄游卡
    async memberByCard(no) { return (await this.tx('members', 'readonly', s => p(s.index('cardNo').getAll(no)))).find(m => !m.voided); }
    // 同一個人：姓名、生日、證件末四碼都一樣
    async memberByPerson(x) { return (await this.tx('members', 'readonly', s => p(s.index('idNo').getAll(x.idNo)))).find(m => !m.voided && m.name === x.name && m.birth === x.birth); }
    // 已經換掉的舊卡號，查得到現在是哪一張
    async memberByOldCard(no) { return (await this.tx('members', 'readonly', s => p(s.getAll()))).find(m => !m.voided && (m.oldCards || []).includes(no)); }
    // 連號：最近發出的那張加一，跳過用過的
    async nextCard() {
      const a = (await this.tx('members', 'readonly', s => p(s.getAll()))).filter(m => !m.voided); if (!a.length) return '';
      const used = new Set(a.flatMap(m => [m.cardNo, ...(m.oldCards || [])])), last = a.reduce((x, y) => (x.issuedAt || '') >= (y.issuedAt || '') ? x : y).cardNo;
      for (let n = Number(last.slice(1)) + 1; n < 1e6; n++) { const c = 'R' + R.pad(n, 6); if (!used.has(c)) return c; } return '';
    }
    async members(q = '') {
      const a = (await this.tx('members', 'readonly', s => p(s.getAll()))).filter(m => !m.voided).sort((x, y) => y.updatedAt.localeCompare(x.updatedAt));
      q = q.trim().toUpperCase(); if (!q) return a; const c = R.cardNo(q);
      return a.filter(m => m.cardNo === c || m.cardNo.includes(q) || m.name.toUpperCase().includes(q) || m.idNo.includes(q) || m.phone.includes(q));
    }
    // 同一張證件只有一份會員；同一個卡號不能給兩個人
    saveMember(m) {
      return this.tx('members', 'readwrite', async s => {
        const live = x => x.find(v => !v.voided && v.id !== m.id);
        const c = live(await p(s.index('cardNo').getAll(m.cardNo))) || live((await p(s.getAll())).filter(v => (v.oldCards || []).includes(m.cardNo))); if (c) return { taken: c };
        const d = live((await p(s.index('idNo').getAll(m.idNo))).filter(v => v.name === m.name && v.birth === m.birth)); if (d) return { exists: d };
        const row = { voided: false, oldCards: [], rids: [], ...m, id: m.id || R.uid(), updatedAt: new Date().toISOString() };
        await p(s.put(row)); return { row };
      }).then(r => { if (r.row) sendMember(r.row); return r; });
    }
    async memberByRid(rid) { return (await this.tx('members', 'readonly', s => p(s.getAll()))).find(m => !m.voided && (m.rids || []).includes(rid)); }
    // 備份
    async exportAll() {
      const [entries, sales, members] = await this.tx(['entries', 'sales', 'members'], 'readonly', (a, b, c) => Promise.all([p(a.getAll()), p(b.getAll()), p(c.getAll())]));
      return { format: 'front-ticketing.v1', exportedAt: new Date().toISOString(), entries, sales, members };
    }
    importAll(d) {
      if (!d || d.format !== 'front-ticketing.v1' || !['entries', 'sales', 'members'].every(k => Array.isArray(d[k]) && d[k].every(r => r && typeof r.id === 'string' && typeof r.updatedAt === 'string'))) throw Error('這不是本系統的備份檔');
      return this.tx(['entries', 'sales', 'members'], 'readwrite', async (...st) => {
        let n = 0; for (const [i, k] of ['entries', 'sales', 'members'].entries()) for (const r of d[k]) { const o = await p(st[i].get(r.id)); if (!o || o.updatedAt < r.updatedAt) { await p(st[i].put(r)); n++; } } return n;
      });
    }
    // 民眾登記：沒有共用後端時，交回憑證文字由手機顯示成 QR
    async submitRegistration(person) { return { mode: 'voucher', text: R.encodeVoucher(person) }; }
  }
  g.createStore = () => new LocalStore();
})(window);
