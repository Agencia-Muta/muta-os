#!/usr/bin/env node
/*
 * Control del copiado: compara, conjunto por conjunto, la suma de las filas diarias de crudo/ (conjuntos-diario y
 * anuncios-diario, dentro de los últimos 30 días) contra los totales de 30 días que devolvió el conector
 * (conector/totales-conjuntos-ult30.json, una consulta sin desglose por día). Lo llama convertir.js al final.
 *
 *   node verificar-totales.js <carpeta-del-analisis>
 *
 * Escribe <carpeta>/verificacion-totales.json. Sale con 4 si algún conjunto no cierra.
 * Tolerancia de importes: max(0,02, 0,1% del total del conjunto), por el redondeo de sumar valores diarios de a centavo.
 * Impresiones: 0,1% del total (con las filas diarias y los totales pedidos en días distintos difirieron de 1 a 11 en
 * conjuntos de miles). Compras y resultados: exactos.
 */
const fs = require('fs'), path = require('path');
const { leerConector, numC, compras, fechaMM } = require('./comun');
const ARCHIVO = 'totales-conjuntos-ult30.json';
const tol = x => Math.max(0.02, Math.abs(x) * 0.001);
const r2 = x => Math.round(x * 100) / 100;

function verificar(dir) {
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  const Q = JSON.parse(fs.readFileSync(path.join(dir, 'consultas.json'), 'utf8'));
  const modo = cfg.modo || 'ecommerce';
  // Dentro de un tipo de resultado (tipos/<clave>/): los totales están en la carpeta del conector del cliente y se miran solo los
  // conjuntos de este tipo. Se comparan gasto e impresiones; las compras y los resultados cambian de columna según el tipo y no se comparan.
  const TIPO = cfg._tipo || null, soloGasto = !!TIPO;
  const enTipo = TIPO ? new Set(TIPO.conjuntos.map(String)) : null;
  const [desde, hasta] = Q.ventanas.ult30;
  const salida = { ok: null, ventana: [desde, hasta], tolerancia: 'importes: max(0,02, 0,1% del total); impresiones: 0,1%; compras y resultados: exactos', conjuntos_revisados: 0, diferencias: [] };
  const fuente = path.join(TIPO ? path.resolve(dir, TIPO.conector) : path.join(dir, 'conector'), ARCHIVO);
  if (!fs.existsSync(fuente)) {
    salida.aviso = `No está conector/${ARCHIVO}: no se verificó el copiado contra totales.`;
    fs.writeFileSync(path.join(dir, 'verificacion-totales.json'), JSON.stringify(salida, null, 1));
    return salida;
  }
  // Totales del conector, por ID de conjunto. Mismas reglas que convertir.js para leer el resultado.
  const T = {};
  leerConector(fuente).filter(e => !enTipo || enTipo.has(String(e.id))).forEach(e => {
    const c = compras(e);
    T[e.id] = { nombre: e.name, gasto: numC(e.amount_spent), impr: numC(e.impressions), res: modo === 'leads' ? numC(e[cfg.resultado]) : c.pur, val: modo === 'leads' ? null : c.val };
  });
  // Sumas de crudo/ dentro de la ventana. Columnas: conjuntos-diario [fecha, obj, campaña, conjunto, ...m, {s}]; anuncios-diario [fecha, obj, conjunto, id, nombre, ...m, {s}].
  const enVentana = f => { const d = fechaMM(f); return d >= desde && d <= hasta; };
  const leerCrudo = a => JSON.parse(fs.readFileSync(path.join(dir, 'crudo', a), 'utf8'));
  const D = {}, A = {};
  leerCrudo('conjuntos-diario.json').filter(r => enVentana(r[0])).forEach(r => {
    const id = r[r.length - 1]?.s, m = r.slice(4, -1), x = D[id] ||= { nombre: r[3], gasto: 0, impr: 0, res: 0, val: 0 };
    x.gasto += +m[0] || 0; x.impr += +m[1] || 0;
    if (modo === 'leads') x.res += +m[4] || 0; else { x.res += +m[6] || 0; x.val += +m[7] || 0; }
  });
  leerCrudo('anuncios-diario.json').filter(r => enVentana(r[0])).forEach(r => {
    const id = r[r.length - 1]?.s, x = A[id] ||= { nombre: r[2], gasto: 0 };
    x.gasto += +r[5] || 0;
  });
  const ids = [...new Set([...Object.keys(T), ...Object.keys(D), ...Object.keys(A)])].filter(id => !enTipo || enTipo.has(String(id)));
  const dif = (id, nombre, tabla, campo, esperado, encontrado, importe) => {
    const malo = importe ? Math.abs(esperado - encontrado) > tol(esperado) : esperado !== encontrado;
    if (malo) salida.diferencias.push({ id, nombre, tabla, campo, esperado: importe ? r2(esperado) : esperado, encontrado: importe ? r2(encontrado) : encontrado });
  };
  ids.forEach(id => {
    const t = T[id] || { gasto: 0, impr: 0, res: 0, val: 0 }, d = D[id] || { gasto: 0, impr: 0, res: 0, val: 0 }, a = A[id] || { gasto: 0 };
    const nombre = T[id]?.nombre || D[id]?.nombre || A[id]?.nombre || id;
    if (!(t.gasto || t.impr || d.gasto || d.impr || a.gasto)) return;
    salida.conjuntos_revisados++;
    dif(id, nombre, 'conjuntos-diario', 'gasto', t.gasto, d.gasto, true);
    dif(id, nombre, 'conjuntos-diario', 'impresiones', t.impr, d.impr, true);
    if (!soloGasto) dif(id, nombre, 'conjuntos-diario', modo === 'leads' ? 'resultados' : 'compras', t.res, d.res, false);
    if (!soloGasto && modo !== 'leads') dif(id, nombre, 'conjuntos-diario', 'valor de compras', t.val, d.val, true);
    dif(id, nombre, 'anuncios-diario', 'gasto', t.gasto, a.gasto, true);
  });
  salida.ok = !salida.diferencias.length;
  fs.writeFileSync(path.join(dir, 'verificacion-totales.json'), JSON.stringify(salida, null, 1));
  return salida;
}

// Mensaje en castellano para quien corre el análisis: qué conjunto volver a pedir y en qué consulta.
function mensaje(v) {
  if (v.ok === null) return 'AVISO ' + v.aviso;
  if (v.ok) return `OK copiado verificado contra totales: ${v.conjuntos_revisados} conjuntos cierran (${v.ventana.join(' a ')}).`;
  const porConj = {};
  v.diferencias.forEach(x => (porConj[x.id] ||= { nombre: x.nombre, l: [] }).l.push(x));
  return ['NO CIERRA el copiado contra los totales del conector. No seguir con estos datos.',
    ...Object.entries(porConj).map(([id, c]) => `  · Conjunto "${c.nombre}" {id ${id}}: ${c.l.map(x => `${x.tabla} ${x.campo} esperado ${x.esperado}, encontrado ${x.encontrado}`).join('; ')}. Volvé a pedir las filas diarias de este conjunto (${[...new Set(c.l.map(x => x.tabla + '.json'))].join(' y ')}, filtrando por su ID), reemplazalas en conector/ y corré convertir.js de nuevo.`)].join('\n');
}

if (require.main === module) {
  const dir = path.resolve(process.argv[2] || '.');
  const v = verificar(dir);
  console.log(mensaje(v));
  if (v.ok === false) process.exit(4);
}
module.exports = { verificar, mensaje };
