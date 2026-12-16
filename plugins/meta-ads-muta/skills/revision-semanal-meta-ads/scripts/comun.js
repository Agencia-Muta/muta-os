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

// ---------- Tipos de resultado ----------
// Cada conjunto se mide con el resultado de su propio objetivo de optimización (el que Meta muestra en la columna
// "Resultados": campo "results" del conector oficial) y se compara solo con los conjuntos de su mismo tipo.
// Con un solo tipo de resultado por cuenta quedaban sin analizar las campañas de mensajes, visitas al perfil o video.
// La compra se sigue contando como siempre (compras(): omni > purchase > pixel), para no mover los números de venta.
function resultadoDe(e) {
  let r = e?.results;
  if (typeof r === 'string') { try { r = JSON.parse(r); } catch (_) { r = null; } }
  if (Array.isArray(r)) r = r[0];
  if (!r || typeof r !== 'object') return { indicador: null, n: 0 };
  const vs = Array.isArray(r.values) ? r.values : null;
  const v = vs ? (vs.find(x => (x.attribution_windows || []).includes('default')) || vs[0])?.value : r.value;
  return { indicador: r.indicator || null, n: +v || 0 };
}
const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// Indicador de Meta -> clave fija (nombre de la carpeta del tipo: tiene que ser la misma todas las semanas) y nombre para el equipo.
const TIPOS_CONOCIDOS = [
  [/purchase/i, 'compras', 'Compras'],
  [/^lead$/i, 'leads', 'Clientes potenciales'],
  [/lead_grouped/i, 'leads-formulario', 'Clientes potenciales del formulario'],
  [/fb_pixel_lead/i, 'leads-web', 'Clientes potenciales en la web'],
  [/messaging_conversation_started/i, 'conversaciones', 'Conversaciones por mensaje'],
  [/messaging_first_reply/i, 'primeras-respuestas', 'Primeras respuestas por mensaje'],
  [/add_to_cart/i, 'carrito', 'Agregados al carrito'],
  [/initiate_?d?_checkout/i, 'pago-iniciado', 'Pagos iniciados'],
  [/complete_registration/i, 'registros', 'Registros'],
  [/thruplay/i, 'thruplay', 'Reproducciones de video (ThruPlay)'],
  [/profile_visit/i, 'visitas-perfil', 'Visitas al perfil'],
  [/landing_page_view/i, 'visitas-web', 'Visitas a la página'],
  [/link_click/i, 'clics', 'Clics en el enlace'],
  [/post_engagement/i, 'interaccion', 'Interacción con la publicación'],
  [/follow/i, 'seguidores', 'Seguidores'],
  [/^reach$/i, 'alcance', 'Alcance'],
  [/^impressions$/i, 'impresiones', 'Impresiones']
];
function tipoDeIndicador(ind) {
  const base = String(ind || '').replace(/^(actions|conversions):/, '');
  const custom = base.match(/fb_pixel_custom\.(.+)$/);
  if (custom) return { clave: 'evento-' + slug(custom[1]), nombre: `Evento "${custom[1]}" del sitio`, modo: 'leads' };
  const t = TIPOS_CONOCIDOS.find(([re]) => re.test(base));
  if (t) return { clave: t[1], nombre: t[2], modo: t[1] === 'compras' ? 'ecommerce' : 'leads' };
  return { clave: slug(base) || 'otro', nombre: `Resultado "${base}"`, modo: 'leads' };
}
// El cruce con GA4 va a un solo tipo: en e-commerce, compras; en leads, el que diga config.ga4_tipo o, si no, el de config.resultado.
const tipoGA4 = cfg => (cfg.modo || 'ecommerce') === 'leads' ? (cfg.ga4_tipo || (cfg.resultado ? tipoDeIndicador(cfg.resultado).clave : null)) : 'compras';
// Config de un tipo, derivada de la del cliente cada vez (la fuente de verdad es siempre la config del cliente).
function configDeTipo(cfg, t, dir) {
  const path = require('path');
  const td = path.join(dir, 'tipos', t.clave);
  const propio = cfg.tipos?.[t.clave] || {};
  const compras = t.modo === 'ecommerce';
  const resPadre = (cfg.modo || 'ecommerce') === 'leads' && cfg.resultado && tipoDeIndicador(cfg.resultado).clave === t.clave;
  const conj = {};
  t.conjuntos.forEach(id => { const c = cfg.conjuntos?.[id]; if (c && c.funcion !== 'excluir') conj[id] = c; });
  let anterior = null;
  if (cfg.corrida_anterior) {
    const a = path.resolve(dir, cfg.corrida_anterior);
    let base = a; try { if (!fs.statSync(a).isDirectory()) base = path.dirname(a); } catch (_) { }
    const delTipo = path.join(base, 'tipos', t.clave, 'metricas.json');
    anterior = fs.existsSync(delTipo) ? delTipo : fs.existsSync(path.join(base, 'metricas.json')) ? path.join(base, 'metricas.json') : a;
  }
  const ga4 = tipoGA4(cfg) === t.clave;
  return {
    ...cfg, tipos: undefined, modo: t.modo, resultado: compras ? null : 'results', objetivos: null,
    cpa_objetivo: propio.cpa_objetivo ?? (compras || resPadre ? cfg.cpa_objetivo ?? null : null),
    roas_piso: compras ? (propio.roas_piso ?? cfg.roas_piso ?? null) : null,
    ticket_promedio: compras ? cfg.ticket_promedio ?? null : null,
    cuentas: { ...(cfg.cuentas || {}), ga4: ga4 ? cfg.cuentas?.ga4 ?? null : null },
    ga4_evento: ga4 ? cfg.ga4_evento ?? null : null,
    corrida_anterior: anterior,
    conjuntos: conj, conjuntos_confirmados: !!cfg.conjuntos_confirmados,
    _tipo: { clave: t.clave, nombre: t.nombre, indicador: t.indicador, conjuntos: t.conjuntos, ga4_en: !ga4 && cfg.cuentas?.ga4 ? tipoGA4(cfg) : null, conector: path.relative(td, path.join(dir, 'conector')) }
  };
}
// tipos.json de la carpeta del análisis (lo escribe convertir.js si el conector trajo "results"); null si es una corrida de un solo tipo.
function leerTipos(dir) {
  const f = require('path').join(dir, 'tipos.json');
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
}
// Prepara la carpeta de un tipo (config y consultas derivadas) y corre un script ahí. Devuelve { code, out }.
function correrTipo(script, dir, t, extra = []) {
  const path = require('path'), { spawnSync } = require('child_process');
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  const Q = JSON.parse(fs.readFileSync(path.join(dir, 'consultas.json'), 'utf8'));
  const td = path.join(dir, 'tipos', t.clave);
  fs.mkdirSync(td, { recursive: true });
  const ct = configDeTipo(cfg, t, dir);
  fs.writeFileSync(path.join(td, 'config.json'), JSON.stringify(ct, null, 1));
  fs.writeFileSync(path.join(td, 'consultas.json'), JSON.stringify({ ...Q, ga4: ct.cuentas.ga4 ? Q.ga4 : null }, null, 1));
  const r = spawnSync(process.execPath, [script, td, ...extra], { encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || ''), dir: td };
}

module.exports = { resultadoDe, tipoDeIndicador, tipoGA4, configDeTipo, leerTipos, correrTipo, desenvolver, compras, tieneCompra, FUENTES_COMPRA, dinero, simboloMoneda, decimalesMoneda, montoTxt, dia, iso, sumar, hoyAR, ventanas, M_CONECTOR, CAMPOS, leerRespuesta, leerConector, leerGA4, esPautaMeta, fechaGA, numC, fechaMM, num };
