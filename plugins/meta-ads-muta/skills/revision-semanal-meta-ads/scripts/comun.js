// Utilidades compartidas: ventanas de fechas, campos del conector de Meta y lectura de respuestas.
const fs = require('fs');

// Fechas en ISO (AAAA-MM-DD), siempre en UTC para que no las mueva el huso de la máquina.
const dia = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const iso = t => new Date(t).toISOString().slice(0, 10);
const sumar = (s, n) => iso(dia(s) + n * 864e5);
const hoyAR = () => iso(Date.now() - 3 * 36e5); // hora argentina

// Ventanas del análisis: 4 semanas móviles (semana 4 = ayer y los 6 días anteriores), 30 vs 30.
function ventanas(fechaAnalisis) {
  const corte = sumar(fechaAnalisis, -1);
  const W = {};
  for (let i = 0; i < 4; i++) W['S' + (4 - i)] = [sumar(corte, -7 * i - 6), sumar(corte, -7 * i)];
  W.ult30 = [sumar(corte, -29), corte];
  W.prev30 = [sumar(corte, -59), sumar(corte, -30)];
  return { corte, W };
}

// Campos del conector oficial de Meta (ads_get_ad_entities), en el orden en que los lee armar.js.
// En modo leads el resultado ocupa el lugar de las compras: config.resultado es el nombre del campo del conector
// (por ejemplo "lead", o "results"), que se valida con ads_get_field_context antes de pedirlo.
const M_CONECTOR = {
  ecommerce: ['amount_spent', 'impressions', 'link_click', 'outbound_clicks', 'omni_add_to_cart', 'omni_initiated_checkout', 'omni_purchase', 'omni_purchase_values'],
  leads: r => ['amount_spent', 'impressions', 'link_click', 'outbound_clicks', r]
};
const CAMPOS = ['spend', 'impr', 'linkc', 'outc', 'atc', 'ic', 'pur', 'val'];

// Formato de crudo/ (tablas): filas [breakdown..., métrica...] con números como texto y fechas MM/DD/AAAA.
function leerRespuesta(ruta) {
  let t = fs.readFileSync(ruta, 'utf8').trim();
  if (t.startsWith('Error')) throw new Error(`${ruta}: la consulta devolvió un error`);
  let j = JSON.parse(t);
  if (!Array.isArray(j)) j = j.data || j.rows || j.result || [];
  if (j.length && typeof j[0] === 'string') { try { j = JSON.parse(j[0]); } catch (e) { } }
  return j;
}
// Los conectores remotos de claude.ai pueden envolver la respuesta en {"result": "<texto>"}: se desenvuelve.
function desenvolver(j) {
  if (j && !Array.isArray(j) && typeof j.result === 'string' && Object.keys(j).length === 1) {
    const t = j.result.trim();
    if (!/^[\[{]/.test(t)) throw new Error(`la consulta devolvió un aviso en vez de datos: ${t.slice(0, 200)}`);
    return JSON.parse(t);
  }
  return j;
}
// Respuesta del conector de Meta guardada tal cual: { ad_entities: "<JSON en texto>", pagination } o directamente la lista.
// Una consulta con varias páginas se guarda como <archivo>.json, <archivo>-p2.json, <archivo>-p3.json...
function leerConector(ruta) {
  const paginas = [ruta]; const base = ruta.replace(/\.json$/, '');
  for (let n = 2; fs.existsSync(`${base}-p${n}.json`); n++) paginas.push(`${base}-p${n}.json`);
  const filas = []; let sigue = false;
  paginas.forEach(p => {
    const t = fs.readFileSync(p, 'utf8').trim();
    if (/^Error/i.test(t)) throw new Error(`${p}: la consulta devolvió un error`);
    let j;
    try { j = desenvolver(JSON.parse(t)); } catch (e) { throw new Error(`${p}: ${e.message}`); }
    sigue = !!j?.pagination?.next_cursor;
    if (!Array.isArray(j)) j = j.ad_entities ?? j.data ?? [];
    if (typeof j === 'string') j = JSON.parse(j);
    if (!Array.isArray(j)) throw new Error(`${p}: no trae una lista de entidades`);
    filas.push(...j);
  });
  if (sigue) throw new Error(`${path_(ruta)}: la última página trae "next_cursor": falta pedir la página siguiente y guardarla como ${path_(base)}-p${paginas.length + 1}.json`);
  return filas;
}
const path_ = p => p.split('/').pop();
// Los importes vienen como { value, unit, formatted }; los conteos como texto; lo que no hay, como null.
const numC = v => v == null || v === '' ? 0 : typeof v === 'object' ? (Array.isArray(v) ? numC(v[0]) : numC(v.value)) : +v || 0;
const fechaMM = s => /^\d{2}\/\d{2}\/\d{4}$/.test(s) ? `${s.slice(6)}-${s.slice(0, 2)}-${s.slice(3, 5)}` : s;
const num = v => v == null || v === '' || v === 'Not Set' ? 0 : +v;

// Respuesta de run_report del conector de Google Analytics guardada tal cual (en snake_case; también acepta camelCase).
// Devuelve filas { d: { <dimensión>: valor }, m: { <métrica>: número } }. Páginas siguientes: <archivo>-p2.json...
function leerGA4(ruta) {
  const paginas = [ruta]; const base = ruta.replace(/\.json$/, '');
  for (let n = 2; fs.existsSync(`${base}-p${n}.json`); n++) paginas.push(`${base}-p${n}.json`);
  const filas = []; let total = null; let moneda = null;
  paginas.forEach(p => {
    const t = fs.readFileSync(p, 'utf8').trim();
    if (/^Error/i.test(t)) throw new Error(`${path_(p)}: el reporte devolvió un error`);
    const j = JSON.parse(t);
    const dh = (j.dimension_headers || j.dimensionHeaders || []).map(h => h.name), mh = (j.metric_headers || j.metricHeaders || []).map(h => h.name);
    if (!dh.length && !mh.length) throw new Error(`${path_(p)}: no parece una respuesta de run_report (faltan los encabezados)`);
    total = j.row_count ?? j.rowCount ?? total;
    moneda = moneda || j.metadata?.currency_code || j.metadata?.currencyCode || null;
    (j.rows || []).forEach(r => {
      const dv = r.dimension_values || r.dimensionValues || [], mv = r.metric_values || r.metricValues || [];
      filas.push({ d: Object.fromEntries(dh.map((k, i) => [k, dv[i]?.value ?? ''])), m: Object.fromEntries(mh.map((k, i) => [k, +(mv[i]?.value) || 0])) });
    });
  });
  filas.moneda = moneda;
  if (total != null && filas.length < total) throw new Error(`${path_(ruta)}: trae ${filas.length} de ${total} filas: falta pedir la página siguiente (offset ${filas.length}) y guardarla como ${path_(base)}-p${paginas.length + 1}.json`);
  return filas;
}
// ¿Esta fuente / medio de GA4 es pauta de Meta? Dos convenciones a la vez:
//  1) la de Muta: la fuente es MetaAds (sin distinguir mayúsculas) y vale SIN mirar el medio (el medio es el nombre de la campaña);
//  2) la clásica (anuncios y clientes nuevos): fuente de Meta + medio de pago, según reglas.json > atribucion.
const esPautaMeta = (fuente, medio, A) => new RegExp(A.fuente_muta, 'i').test(fuente || '') || (new RegExp(A.fuentes_meta, 'i').test(fuente || '') && new RegExp(A.medios_pagos, 'i').test(medio || ''));
// Fecha de GA4 (AAAAMMDD) a AAAA-MM-DD.
const fechaGA = s => /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : s;

// Compras: UNA sola fuente por fila, con prioridad omni_purchase > purchase > offsite_conversion.fb_pixel_purchase (el primero que no es null).
// Nunca se suman: las tres cuentan la misma compra. El valor sale del campo "_values" de la misma fuente.
const FUENTES_COMPRA = [['omni_purchase', 'omni_purchase_values'], ['purchase', 'purchase_values'], ['offsite_conversion.fb_pixel_purchase', 'offsite_conversion.fb_pixel_purchase_values']];
function compras(e) {
  for (const [c, v] of FUENTES_COMPRA) if (e[c] != null && e[c] !== '') return { pur: numC(e[c]), val: numC(e[v]) };
  return { pur: 0, val: 0 };
}
const tieneCompra = e => FUENTES_COMPRA.some(([c]) => e[c] !== undefined);
// Dinero del conector: { value, unit, formatted }. Devuelve { monto, moneda } y frena si "value" y "formatted" no cuentan lo mismo
// (por ejemplo si el presupuesto viniera en centavos), porque un presupuesto mal leído arma un tope de 20% equivocado.
function dinero(v, etiqueta = 'monto') {
  if (v == null || v === '') return null;
  const monto = typeof v === 'object' ? +v.value : +v, moneda = typeof v === 'object' ? (v.unit || null) : null;
  if (!isFinite(monto)) return null;
  if (typeof v === 'object' && typeof v.formatted === 'string') {
    const t = v.formatted.replace(/[^0-9.,-]/g, ''), cand = [parseFloat(t.replace(/,/g, '')), parseFloat(t.replace(/\./g, '').replace(',', '.'))].filter(isFinite);
    if (cand.length && !cand.some(f => Math.abs(f - monto) <= Math.max(0.011, Math.abs(f) * 0.01))) throw new Error(`${etiqueta}: "value" (${v.value}) y "formatted" (${v.formatted}) no coinciden: puede venir en otra unidad. Revisar antes de seguir.`);
  }
  return { monto, moneda };
}
// Moneda: símbolo y decimales. Fuerte (dólar, euro...) con 2 decimales; en pesos y monedas con valores grandes, sin decimales.
const SIMBOLO = { USD: 'US$', ARS: '$', EUR: '€' };
const SIN_DECIMALES = ['ARS', 'CLP', 'COP', 'PYG', 'UYU', 'VES', 'IDR', 'JPY', 'KRW'];
const simboloMoneda = m => !m ? '' : (SIMBOLO[String(m).toUpperCase()] || String(m).toUpperCase());
const decimalesMoneda = (m, tipico) => m && SIN_DECIMALES.includes(String(m).toUpperCase()) ? 0 : m ? 2 : (tipico != null && tipico >= 1000 ? 0 : 2);
const montoTxt = (x, m, dec) => x == null || isNaN(x) ? 'n/d' : [simboloMoneda(m), (+x).toLocaleString('es-AR', { minimumFractionDigits: dec, maximumFractionDigits: dec })].filter(Boolean).join(' ');

module.exports = { desenvolver, compras, tieneCompra, FUENTES_COMPRA, dinero, simboloMoneda, decimalesMoneda, montoTxt, dia, iso, sumar, hoyAR, ventanas, M_CONECTOR, CAMPOS, leerRespuesta, leerConector, leerGA4, esPautaMeta, fechaGA, numC, fechaMM, num };
