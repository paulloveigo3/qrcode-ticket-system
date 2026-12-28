// 用密碼接上雲端。每支手機第一次輸入，之後就記住；接好的手機看得到目前的密碼，拿來接下一支。
const Pair = (() => {
  const $ = id => document.getElementById(id); let at = '', busy = false;
  const open = () => $('pair-modal').classList.contains('active');
  const show = on => { $('pair-modal').classList.toggle('active', on); $('pair-modal').setAttribute('aria-hidden', String(!on)); if (on) { $('pairIn').value = ''; $('pairErr').textContent = ''; $('pairIn').focus(); } };
  async function go() {
    const code = $('pairIn').value; if (busy || code.length < 4) return; busy = true; $('pairIn').disabled = true; $('pairErr').textContent = '連線中';
    try { const got = await Cloud.pair(at, code); show(false); await Cards.take(got); }
    catch (e) { $('pairErr').textContent = e.busy ? '現在人多，請再輸入一次' : e.message; $('pairIn').value = ''; playErrorBeep(); }
    busy = false; $('pairIn').disabled = false; if (open()) $('pairIn').focus();
  }
  async function ask() { if (Cloud.on()) return; at = at || await Cloud.place(); if (at && !Cloud.on()) show(true); }
  async function reveal() {
    const b = $('pairShow'), out = $('pairCode'); if (!Cloud.on()) { closeTicketSummaryPanel(); return ask(); } b.disabled = true; out.textContent = '讀取中';
    try { const r = await Cloud.pairCode(), n = document.createElement('b'); n.textContent = r.code; out.replaceChildren(n, r.until ? `用到 ${r.until}` : ''); } catch (e) { out.textContent = e.message; } b.disabled = false;
  }
  function init() {
    $('pairIn').addEventListener('input', () => { $('pairIn').value = $('pairIn').value.replace(/\D/g, '').slice(0, 12); $('pairErr').textContent = ''; });
    $('pairForm').addEventListener('submit', e => { e.preventDefault(); go(); }); $('pairLater').onclick = () => { show(false); focusTrap(); }; $('pairShow').onclick = reveal; ask();
  }
  return { init, open };
})();
