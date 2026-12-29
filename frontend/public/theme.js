// Its own file, loaded before the page is drawn: the server's Content-Security-Policy blocks inline scripts.
try { const t = localStorage.getItem('theme'); if (t) document.documentElement.dataset.theme = t; } catch {}
