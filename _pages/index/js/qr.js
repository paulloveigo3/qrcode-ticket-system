(function (g) {
  g.drawQr = (cv, text) => {
    const q = qrcode(0, 'M'); q.addData(text, 'Byte'); q.make();
    const n = q.getModuleCount(), k = Math.max(4, Math.floor(720 / n)), pad = k * 4; cv.width = cv.height = n * k + pad * 2;
    const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = '#000';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) c.fillRect(pad + x * k, pad + y * k, k, k);
  };
})(window);
