// 主管模式：掃主管碼才會出現。通行碼只放在這一頁的記憶體，重整、閒置十分鐘或按離開就沒了。
const Boss = (() => {
  const $ = id => document.getElementById(id); let secret = '', last = 0, timer = 0;
  const on = () => !!secret && Date.now() - last < 600000, touch = () => { last = Date.now(); };
  const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x !== undefined) n.textContent = x; return n; };
  const call = (what, more = {}) => apiRequest('boss', { secret, do: what, ...more });
  function leave(say = true) { secret = ''; clearInterval(timer); $('bossBar')?.remove(); $('bossForce')?.remove(); $('boss-modal').classList.remove('active'); if (say) addSystemLog('已離開主管模式'); }
  function apply(r) { state.localHistory = fromCloud(r.data); state.todayTicketSummary = r.todayTicketSummary; state.localSoundRules = r.soundRules; state.systemSettings = { ...state.systemSettings, autoSyncMinutes: r.autoSyncMinutes, cardDays: r.cardDays }; applyAutoSyncInterval(r.autoSyncMinutes); state.todayVisitorCount = getLocalSuccessCount(); saveToStorage(); renderLogList(); renderTodayVisitorCount(); }
  async function take(raw) {
    const m = /^FTBOSS1\.([\w-]{30,80})$/.exec(raw); if (!m) return false; hideUserInfo(); setDisplay('確認中', 'waiting'); secret = m[1];
    try { const r = await call('open'); touch(); playSuccessBeeps(2); setDisplayWithSubline('主管模式', '十分鐘沒用會自動離開', 'success'); bar(); clearInterval(timer); timer = setInterval(() => { if (!on()) leave(); }, 5000); sheet(r); }
    catch (e) { secret = ''; playErrorBeep(); setDisplayWithSubline('不能進主管模式', e.message, 'error'); } return true;
  }
  function bar() { $('bossBar')?.remove(); const b = el('div'), s = el('button', '', '改規則'), x = el('button', '', '離開主管模式'); b.id = 'bossBar'; s.type = x.type = 'button'; s.onclick = async () => { s.disabled = true; try { sheet(await call('open')); touch(); } catch (e) { addSystemLog(e.message, 'st-exp'); } s.disabled = false; }; x.onclick = () => leave(); b.append(s, x); $('displayCard').before(b); }
  function sheet(r) {
    const rows = el('div', 'boss-rows'), add = v => { const d = el('div', 'boss-row'); [['名稱', 12], ['代號', 6], ['叫聲', 1]].forEach(([l, n], i) => { const x = el('input'); x.value = v[i] ?? ''; x.maxLength = n; x.setAttribute('aria-label', l); if (i === 2) x.inputMode = 'numeric'; d.append(x); }); const k = el('button', '', '✕'); k.type = 'button'; k.setAttribute('aria-label', '移除這個票種'); k.onclick = () => d.remove(); d.append(k); rows.append(d); return d; };
    r.types.forEach(add); const mins = el('input'), days = el('input'), err = el('div', 'card-err'), box = $('bossBody'), lab = (t, i, v) => { const l = el('label', 'boss-num'); i.value = v; i.inputMode = 'numeric'; l.append(el('span', '', t), i); return l; };
    const more = el('button', 'secondary-btn', '加一個票種'), save = el('button', 'primary-btn', '儲存，全部手機一起換'), head = el('div', 'boss-row boss-head'); ['名稱', '代號', '叫聲', ''].forEach(t => head.append(el('span', '', t))); more.type = save.type = 'button'; more.onclick = () => add(['', '', 1]).querySelector('input').focus();
    save.onclick = async () => { const types = [...rows.children].map(d => [...d.querySelectorAll('input')].map(i => i.value.trim())); save.disabled = true; err.textContent = ''; try { apply(await call('save', { types, autoSyncMinutes: mins.value, cardDays: days.value })); touch(); $('boss-modal').classList.remove('active'); playSuccessBeeps(1); setDisplayWithSubline('規則已更新', '其他手機下次同步就會換', 'success'); } catch (e) { err.textContent = e.message; } save.disabled = false; };
    box.replaceChildren(head, rows, more, lab('幾分鐘同步一次', mins, r.autoSyncMinutes), lab('洄游卡幾天到期', days, r.cardDays), err, save); $('boss-modal').classList.add('active');
  }
  // 被擋下的票：主管模式才看得到「強制放行」，雲端會記下是主管放的、原本為什麼被擋
  function offer(t) { if (!on()) return; $('bossForce')?.remove(); const b = el('button', '', '強制放行'); b.id = 'bossForce'; b.type = 'button'; b.onclick = async e => { e.stopPropagation(); b.disabled = true; try { apply(await call('force', t)); touch(); playSuccessBeeps(1); hideUserInfo(); setDisplayWithSubline('已強制放行', t.code, 'success'); } catch (x) { b.disabled = false; addSystemLog(x.message, 'st-exp'); } }; $('displayCard').append(b); }
  function init() { $('bossClose').onclick = () => $('boss-modal').classList.remove('active'); }
  return { init, take, offer, on, open: () => $('boss-modal').classList.contains('active') };
})();
