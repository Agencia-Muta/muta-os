#!/usr/bin/env node
/*
 * Miniaturas de los anuncios, livianas y embebibles en el informe.
 *
 * Paso previo (antes de convertir.js): node miniaturas.js <carpeta> --ids imprime los creative_id de los anuncios (salen de
 * conector/anuncios-alcance.json) en tandas de 100. Por cada tanda, ads_get_creatives con creative_ids y fields ["id", "thumbnail_url"],
 * y la respuesta se guarda tal cual como conector/creativos-t1.json, -t2.json... convertir.js las cruza con cada anuncio.
 * Sin esas respuestas no hay imágenes: el informe sale igual, con un recuadro "Sin imagen".
 *
 * Camino normal: el Chrome real del usuario (Claude in Chrome), con el receptor.
 *   1) node miniaturas.js <carpeta>            → escribe <carpeta>/_miniaturas.html
 *   2) node receptor.js <carpeta> 8768         (en segundo plano)
 *      Claude in Chrome: navigate a http://127.0.0.1:8768/pagina/_miniaturas.html
 *      y esperar que la página diga "GUARDADO _miniaturas-nuevas.json".
 *   3) node miniaturas.js <carpeta> --unir      → <carpeta>/miniaturas.json
 *
 * Sin Claude in Chrome: node miniaturas.js <carpeta> --directo  (las baja Node, sin achicarlas).
 *
 * Las URLs salen de ads_get_creatives (thumbnail_url, del conector de Meta) y son firmadas de fbcdn: vencen en pocos días, por eso
 * se bajan el mismo día del análisis. fbcdn responde con Access-Control-Allow-Origin: *, así que el
 * canvas de la página puede achicarlas. Un anuncio queda en 6-15 KB.
 */
const fs = require('fs'), path = require('path');
const dir = path.resolve(process.argv[2] || '.');
const a = process.argv.slice(3);
if (a.includes('--ids')) {
  const { leerConector } = require('./comun');
  const f = path.join(dir, 'conector', 'anuncios-alcance.json');
  if (!fs.existsSync(f)) { console.error('Falta conector/anuncios-alcance.json: guardar antes esa respuesta del conector (consultas.js la lista).'); process.exit(1); }
  const ids = [...new Set(leerConector(f).map(r => r.creative_id).filter(Boolean).map(String))];
  if (!ids.length) { console.error('Los anuncios no traen creative_id: no hay miniaturas que pedir. El informe sale sin imágenes.'); process.exit(0); }
  for (let i = 0; i < ids.length; i += 100) console.log(`Tanda ${i / 100 + 1} → guardar como ${path.join(dir, 'conector', `creativos-t${i / 100 + 1}.json`)}\n  ads_get_creatives creative_ids ${JSON.stringify(ids.slice(i, i + 100))} fields ["id","thumbnail_url"]`);
  process.exit(0);
}
const ancho = 220, calidad = 0.72;
const salida = path.join(dir, 'miniaturas.json'), nuevasF = path.join(dir, '_miniaturas-nuevas.json'), pagina = path.join(dir, '_miniaturas.html');
// Con tipos de resultado (tipos.json) los anuncios están en tipos/<clave>/datos.json: se juntan y las miniaturas quedan en esta carpeta.
const TIPOS = require('./comun').leerTipos(dir);
const d = TIPOS ? { anuncios: TIPOS.flatMap(t => { const f = path.join(dir, 'tipos', t.clave, 'datos.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).anuncios : []; }) } : JSON.parse(fs.readFileSync(path.join(dir, 'datos.json'), 'utf8'));
const previas = fs.existsSync(salida) ? JSON.parse(fs.readFileSync(salida, 'utf8')) : {};
// La misma imagen aparece en varios anuncios con tokens distintos: se baja una vez por ruta.
const clave = u => u.split('?')[0];
const urls = {}; d.anuncios.filter(x => x.imagen_url).forEach(x => { urls[x.id] = x.imagen_url; });
const porRuta = {}; Object.entries(urls).forEach(([id, u]) => (porRuta[clave(u)] ||= { u, ids: [] }).ids.push(id));
const pendientes = Object.fromEntries(Object.entries(porRuta).filter(([, x]) => !x.ids.every(id => previas[id])).map(([k, x]) => [k, x.u]));
const guardar = nuevas => {
  const todas = { ...previas };
  Object.entries(nuevas).forEach(([k, v]) => { if (v && porRuta[k]) porRuta[k].ids.forEach(id => todas[id] = v); });
  fs.writeFileSync(salida, JSON.stringify(todas));
  const fallas = Object.entries(nuevas).filter(([, v]) => !v).length;
  const faltan = Object.keys(urls).filter(id => !todas[id]).length;
  console.log(`OK miniaturas.json · ${Object.keys(todas).length} anuncios con miniatura · ${fallas} imágenes fallidas · faltan ${faltan} · ${Math.round(fs.statSync(salida).size / 1024)} KB`);
};

if (a.includes('--unir')) {
  if (!fs.existsSync(nuevasF)) { console.error('No está _miniaturas-nuevas.json: abrí antes la página en Claude in Chrome (paso 2).'); process.exit(2); }
  guardar(JSON.parse(fs.readFileSync(nuevasF, 'utf8')));
  fs.rmSync(nuevasF); fs.rmSync(pagina, { force: true });
  process.exit(0);
}
console.log(`${Object.keys(urls).length} anuncios con imagen · ${Object.keys(porRuta).length} imágenes distintas · ${Object.keys(pendientes).length} por bajar`);
if (!Object.keys(pendientes).length) { guardar({}); process.exit(0); }

if (a.includes('--directo')) {
  (async () => {
    const res = {};
    for (const [k, u] of Object.entries(pendientes)) {
      try { const r = await fetch(u); if (!r.ok) throw 0; const b = Buffer.from(await r.arrayBuffer()); res[k] = `data:${r.headers.get('content-type') || 'image/jpeg'};base64,${b.toString('base64')}`; }
      catch (e) { res[k] = null; }
      await new Promise(ok => setTimeout(ok, 300));
    }
    guardar(res);
  })();
} else {
  fs.writeFileSync(pagina, `<!doctype html><meta charset=utf-8><title>Miniaturas</title><body style="font:16px sans-serif;padding:30px"><p id=out>Procesando ${Object.keys(pendientes).length} imágenes…</p><script>
const U = ${JSON.stringify(pendientes)}, W = ${ancho}, Q = ${calidad}, res = {};
Promise.all(Object.entries(U).map(([k, u]) => new Promise(ok => {
  const i = new Image(); i.crossOrigin = 'anonymous';
  i.onload = () => { try { const h = Math.round(i.naturalHeight * W / i.naturalWidth), c = document.createElement('canvas'); c.width = W; c.height = h;
    c.getContext('2d').drawImage(i, 0, 0, W, h); res[k] = c.toDataURL('image/jpeg', Q); } catch (e) { res[k] = null; } ok(); };
  i.onerror = () => { res[k] = null; ok(); }; i.src = u; })))
  .then(() => fetch('/guardar/_miniaturas-nuevas.json', { method: 'POST', body: JSON.stringify(res) }))
  .then(x => x.text()).then(t => { document.getElementById('out').textContent = t; });
</script>`);
  console.log(`Listo _miniaturas.html. Con el receptor corriendo (node receptor.js "${dir}" 8768), abrir en Claude in Chrome:
  http://127.0.0.1:8768/pagina/_miniaturas.html
y cuando diga "GUARDADO _miniaturas-nuevas.json": node miniaturas.js "${dir}" --unir`);
}
