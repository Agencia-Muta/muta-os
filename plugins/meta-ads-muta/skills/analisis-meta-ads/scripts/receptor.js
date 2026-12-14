#!/usr/bin/env node
/*
 * Puente navegador ↔ disco: guarda en la carpeta del análisis lo que manda una pestaña del navegador del usuario.
 *
 *   node receptor.js <carpeta> [puerto=8769]      (dejarlo corriendo en segundo plano)
 *
 * Corre solo en 127.0.0.1 y rechaza los POST que vienen de otra página (cabecera Origin distinta de la propia).
 * Los datos viajan en el hash de la URL: la pestaña navega a
 *   http://localhost:<puerto>/#<archivo.json>|<json codificado con encodeURIComponent>
 * y esta página los guarda en <carpeta>. El hash no sale a la red y aguanta ~2 MB.
 *
 * Además:
 *   GET  /archivo/<nombre>   → devuelve <carpeta>/<nombre>
 *   GET  /pagina/<nombre>    → sirve <carpeta>/<nombre> como HTML (p. ej. _miniaturas.html)
 *   POST /guardar/<nombre>   → escribe el cuerpo en <carpeta>/<nombre>
 */
const http = require('http'), fs = require('fs'), path = require('path');
const dir = path.resolve(process.argv[2] || '.');
const puerto = +process.argv[3] || 8769;
const pagina = `<!doctype html><meta charset=utf-8><title>Receptor</title><body style="font:16px sans-serif;padding:30px">esperando datos…<script>
(async () => { const h = location.hash.slice(1); if (!h) return; const i = h.indexOf('|');
  const nombre = decodeURIComponent(h.slice(0, i)), datos = decodeURIComponent(h.slice(i + 1));
  const r = await fetch('/guardar/' + encodeURIComponent(nombre), { method: 'POST', body: datos });
  document.body.textContent = await r.text(); history.replaceState(null, '', '/'); })();
</script>`;
http.createServer((q, r) => {
  const nombre = f => path.join(dir, path.basename(decodeURIComponent(f.split('?')[0])));
  if (q.method === 'POST' && q.url.startsWith('/guardar/')) {
    const o = q.headers.origin; if (o && o !== 'http://127.0.0.1:' + puerto && o !== 'http://localhost:' + puerto) { r.writeHead(403); return r.end('origen no permitido'); }
    let b = ''; q.setEncoding('utf8');
    q.on('data', d => b += d).on('end', () => {
      const f = nombre(q.url.slice(9));
      fs.writeFileSync(f, b); console.log('guardado', f, b.length); r.end('GUARDADO ' + path.basename(f) + ' · ' + b.length + ' caracteres');
    });
  } else if (q.method === 'GET' && (q.url.startsWith('/archivo/') || q.url.startsWith('/pagina/'))) {
    const html = q.url.startsWith('/pagina/');
    const f = nombre(q.url.slice(html ? 8 : 9));
    if (!fs.existsSync(f)) { r.writeHead(404); return r.end('no existe ' + path.basename(f)); }
    r.writeHead(200, { 'Content-Type': (html ? 'text/html' : 'application/json') + '; charset=utf-8' }); r.end(fs.readFileSync(f));
  } else { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(pagina); }
}).listen(puerto, '127.0.0.1', () => console.log('receptor en http://127.0.0.1:' + puerto + ' → ' + dir));
