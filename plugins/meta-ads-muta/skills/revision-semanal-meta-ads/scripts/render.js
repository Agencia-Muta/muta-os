#!/usr/bin/env node
/*
 * Informe HTML del análisis semanal, con la marca de Muta. Valida la narrativa contra las reglas y los datos
 * antes de escribir: si hay errores no genera el informe (salvo --borrador).
 *
 *   node render.js <carpeta-del-analisis> [--borrador]
 *
 * Lee metricas.json, narrativa.json y (si existe) miniaturas.json. Escribe el informe y bitacora.txt.
 * Los gráficos son SVG escritos en el HTML: se ven igual en el panel de vista previa, en el navegador
 * y publicados como Artifact, sin librerías externas.
 */
const fs = require('fs'), path = require('path');
const dir = path.resolve(process.argv[2] || '.');
const BORRADOR = process.argv.includes('--borrador');
const leer = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const { leerTipos } = require('./comun');
const MINI = fs.existsSync(path.join(dir, 'miniaturas.json')) ? leer('miniaturas.json') : {};
const ASSETS = path.join(__dirname, '..', 'assets');
// Sin el archivo del logo (por ejemplo, en una copia que no trae los .png), el informe sale igual, sin logo.
const b64 = f => { try { return 'data:image/png;base64,' + fs.readFileSync(path.join(ASSETS, f)).toString('base64'); } catch (e) { return ''; } };
// Un informe por tipo de resultado. P es el prefijo de ids y clases (vacío en un informe de un solo tipo); S acota los selectores del script a su tipo.
function renderTipo(M, N, MINI, P = '') {
const S = P ? '#' + P + 'raiz ' : '';
const LEADS = M.meta.modo === 'leads', R = M.reglas;
const G = R.anuncios?.guarderia_gasto_en_cpas ?? 2; // gasto en CPA por debajo del cual un anuncio está en guardería
const PLAT = ({ meta: 'Meta Ads', google: 'Google Ads', tiktok: 'TikTok Ads' })[M.meta.plataforma] || M.meta.plataforma;

// ---------- formato ----------
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtN = (x, d = 0) => x == null || isNaN(x) ? '-' : x.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
// La moneda sale de la cuenta (M.meta.moneda): 2 decimales en moneda fuerte, ninguno en pesos. Nunca un "US$" fijo.
const { montoTxt, decimalesMoneda } = require('./comun');
const MON = M.meta.moneda ?? null, DEC = M.meta.decimales ?? decimalesMoneda(MON, null);
const money = x => x == null || isNaN(x) ? '-' : montoTxt(x, MON, DEC);
const MON_GA = M.tienda?.moneda ?? MON, moneyG = x => x == null || isNaN(x) ? '-' : montoTxt(x, MON_GA, decimalesMoneda(MON_GA, M.tienda?.ult30?.ticket));
const pct = (x, d = 1) => x == null || isNaN(x) ? '-' : fmtN(x * 100, d) + '%';
const f2 = x => fmtN(x, 2);
const fecha = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '-';
const limpio = n => String(n).replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '').replace(/^[\s\-–|·:]+/, '').replace(/\s+/g, ' ').trim();
const NF = { frio: 'Frío', tibio: 'Tibio', caliente: 'Caliente' };
const NFL = { frio: 'Frío · prospecting', tibio: 'Tibio · engaged', caliente: 'Caliente · existing' };
const RES = LEADS ? 'Resultados' : 'Compras', CPAt = LEADS ? 'Costo por resultado' : 'Costo por compra';

// ---------- validación (bloquea el render) ----------
const errores = [], avisos = [];
const req = ['titulo', 'estado_sugerido', 'estado_motivo', 'resumen', 'segmentos', 'embudo', 'conjuntos', 'anuncios', 'alertas', 'acciones', 'verificar'];
req.forEach(k => { if (N[k] == null) errores.push(`narrativa.json: falta "${k}"`); });
if (!LEADS && M.tienda && N.tienda == null) errores.push('narrativa.json: falta "tienda" (la cuenta tiene datos del sitio: GA4 o la tienda)');
if (Array.isArray(N.resumen) && N.resumen.length !== 3) avisos.push(`El resumen tiene ${N.resumen.length} ideas: el manual pide 3 (inversión, facturación y eficiencia)`);
if (Array.isArray(N.alertas) && N.alertas.length > 3) errores.push(`Hay ${N.alertas.length} alertas: el manual pide solo las 3 más importantes`);
const { validarAcciones, CATEGORIAS } = require('./validar-acciones');
const VA = validarAcciones(N, M);
VA.errores.forEach(e => errores.push(e)); VA.avisos.forEach(e => avisos.push(e));
const ACC = VA.acciones;
const nombresC = M.conjuntos.map(c => c.n);
(N.conjuntos || []).forEach(c => { if (!nombresC.includes(c.n)) errores.push(`narrativa.conjuntos: "${c.n}" no es un conjunto del análisis (${nombresC.join(', ')})`); });
nombresC.forEach(n => { if (!(N.conjuntos || []).some(c => c.n === n)) avisos.push(`narrativa.conjuntos no comenta "${n}"`); });
const todo = JSON.stringify(N).toLowerCase();
[['la plata', 'decir costo, presupuesto, precio o precio cobrado'], ['blended', 'no se sacan conclusiones con el blended: hablar por segmento (si es el ROAS de la tienda, llamarlo así)']].forEach(([w, m]) => { if (todo.includes(w)) errores.push(`La narrativa dice "${w}": ${m}`); });
// Los ROAS que cita la narrativa tienen que existir en las métricas.
const roasM = new Set(); JSON.stringify(M, (k, v) => { if (typeof v === 'number' && /roas/i.test(k)) roasM.add(v.toFixed(2)); return v; });
M.anuncios.forEach(a => a.roas != null && roasM.add(a.roas.toFixed(2)));
const textoN = JSON.stringify(N);
[...textoN.matchAll(/ROAS(?: de| en| del| a)?(?: [a-záéíóú0-9 ]{0,20})? (\d{1,3},\d{2})/gi)].forEach(m => { const v = m[1].replace(',', '.'); if (![...roasM].some(x => Math.abs(+x - +v) < 0.015)) avisos.push(`La narrativa cita ROAS ${m[1]} y no está en las métricas: revisar que salga de resumen.txt`); });

// ---------- gráficos SVG ----------
const COL = ['#232323', '#FAD70B', '#8c8a84', '#B3401E', '#5c5a55', '#b8a008', '#c9c7c1', '#e0a48a'];
function lineas(series, labels, fmt, alto = 230) {
  const W = 520, H = alto, pl = 58, pr = 34, pt = 14, pb = 30;
  const vals = series.flatMap(s => s.data).filter(v => v != null && isFinite(v));
  if (!vals.length) return '<p class="vacio">Sin datos</p>';
  let mx = Math.max(...vals), mn = Math.min(0, ...vals); if (mx === mn) mx = mn + 1;
  const x = i => pl + (labels.length === 1 ? 0 : i * (W - pl - pr) / (labels.length - 1)), y = v => pt + (H - pt - pb) * (1 - (v - mn) / (mx - mn));
  const ticks = [0, .25, .5, .75, 1].map(t => mn + t * (mx - mn));
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" class="ch">`;
  ticks.forEach(t => s += `<line x1="${pl}" x2="${W - pr}" y1="${y(t)}" y2="${y(t)}" stroke="#ececec"/><text x="${pl - 6}" y="${y(t) + 4}" text-anchor="end" class="ax">${esc(fmt(t))}</text>`);
  labels.forEach((l, i) => s += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="ax">${esc(l)}</text>`);
  series.forEach((se, k) => {
    const pts = se.data.map((v, i) => v == null || !isFinite(v) ? null : [x(i), y(v)]);
    const d = pts.map((p, i) => p ? (i && pts[i - 1] ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1) : '').join(' ');
    s += `<path d="${d}" fill="none" stroke="${se.color || COL[k % COL.length]}" stroke-width="${se.dash ? 2 : 2.5}"${se.dash ? ' stroke-dasharray="5 4"' : ''}/>`;
    pts.forEach((p, i) => { if (p) s += `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="${se.color || COL[k % COL.length]}"><title>${esc(se.label)} · ${esc(labels[i])}: ${esc(fmt(se.data[i]))}</title></circle>`; });
  });
  return s + '</svg>' + leyenda(series);
}
function barras(grupos, series, fmt, alto = 230) {
  const W = 520, H = alto, pl = 58, pr = 34, pt = 14, pb = 30;
  const vals = series.flatMap(s => s.data).filter(v => v != null && isFinite(v));
  if (!vals.length) return '<p class="vacio">Sin datos</p>';
  const mx = Math.max(...vals, 0) || 1;
  const gw = (W - pl - pr) / grupos.length, bw = Math.min(24, (gw - 12) / series.length);
  const y = v => pt + (H - pt - pb) * (1 - v / mx);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" class="ch">`;
  [0, .5, 1].forEach(t => s += `<line x1="${pl}" x2="${W - pr}" y1="${y(t * mx)}" y2="${y(t * mx)}" stroke="#ececec"/><text x="${pl - 6}" y="${y(t * mx) + 4}" text-anchor="end" class="ax">${esc(fmt(t * mx))}</text>`);
  grupos.forEach((g, i) => {
    const x0 = pl + i * gw + (gw - bw * series.length) / 2;
    series.forEach((se, k) => { const v = se.data[i]; if (v == null) return; s += `<rect x="${x0 + k * bw}" y="${y(v)}" width="${bw - 2}" height="${Math.max(0, H - pb - y(v))}" rx="3" fill="${se.color || COL[k]}"><title>${esc(se.label)} · ${esc(g)}: ${esc(fmt(v))}</title></rect>`; });
    s += `<text x="${pl + i * gw + gw / 2}" y="${H - 8}" text-anchor="middle" class="ax">${esc(g)}</text>`;
  });
  return s + '</svg>' + leyenda(series);
}
const leyenda = series => `<div class="ley">${series.map((s, k) => `<span><i style="background:${s.color || COL[k % COL.length]}"></i>${esc(s.label)}</span>`).join('')}</div>`;
function apilada(filas) { // [{label, partes:[{label,v,color}]}]
  return filas.map(f => { const t = f.partes.reduce((s, p) => s + p.v, 0) || 1; return `<div class="ap"><span class="apl">${esc(f.label)}</span><div class="apb">${f.partes.filter(p => p.v > 0).map(p => `<i style="width:${(p.v / t * 100).toFixed(1)}%;background:${p.color}" title="${esc(p.label)}: ${pct(p.v / t)}">${p.v / t >= .1 ? pct(p.v / t, 0) : ''}</i>`).join('')}</div></div>`; }).join('');
}

// ---------- piezas ----------
const flecha = (o, k) => {
  if (!o || o.var == null) return '<span class="eq">sin comparación</span>';
  if (Math.abs(o.var) < 0.02) return '<span class="eq">= estable</span>';
  const menor = ['cpa', 'cpc', 'c_atc', 'c_ic', 'cpm'].includes(k), vol = ['spend'].includes(k);
  const bueno = menor ? o.var < 0 : o.var > 0;
  return `<span class="${vol ? 'eq' : bueno ? 'up' : 'dn'}">${o.var > 0 ? '▲' : '▼'} ${pct(Math.abs(o.var), 0)}</span>`;
};
const TILES = LEADS
  ? [['spend', 'Inversión', money], ['pur', RES, fmtN], ['cpa', CPAt, money], ['ctr', 'CTR saliente', x => pct(x, 2)], ['cpc', 'CPC saliente', money], ['cpm', 'CPM', money]]
  : [['spend', 'Inversión', money], ['pur', RES, fmtN], ['roas', 'ROAS Meta', f2], ['cpa', CPAt, money], ['ticket', 'Ticket', money], ['ctr', 'CTR saliente', x => pct(x, 2)], ['cpc', 'CPC saliente', money], ['c_atc', 'Costo por carrito', money], ['c_ic', 'Costo pago iniciado', money], ['cpm', 'CPM', money]];
const tiles = w => TILES.map(([k, l, f]) => { const o = M.comp[w][k]; return `<div class="tile"><div class="l">${l}</div><div class="v">${f(o.actual)}</div><div class="dl">${flecha(o, k)} <span class="vs">vs ${f(o.anterior)}</span></div></div>`; }).join('');
const tilesTienda = () => {
  if (!M.tienda) return '';
  const T = M.tienda, A = M.atribucion;
  const t = [['Venta online de la tienda', moneyG(T.ult7.v), 'vs ' + moneyG(T.prev7.v) + ' la semana anterior'], ['Pedidos pagos online', fmtN(T.ult7.o), 'vs ' + fmtN(T.prev7.o)], ['Ticket de la tienda', moneyG(T.ult7.ticket), 'vs ' + moneyG(T.prev7.ticket)], ['ROAS de la tienda · 7 días', f2(A.roas_tienda_7), 'vs ' + f2(A.roas_tienda_prev7) + ' · venta online / gasto total en Meta']];
  return t.map(([l, v, d]) => `<div class="tile tt"><div class="l">${l}</div><div class="v">${v}</div><div class="dl"><span class="vs">${d}</span></div></div>`).join('');
};
const semLab = M.semanas.map(s => fecha(s.desde) + '–' + fecha(s.hasta));

// Segmentos operativos
const funcs = Object.keys(M.segmentos_operativos.ult30);
const filaSeg = (f, w, wp) => { const a = M.segmentos_operativos[w][f], p = M.segmentos_operativos[wp][f]; if (!a) return ''; const c = (k) => flecha({ var: p && p[k] != null && a[k] != null && p[k] ? a[k] / p[k] - 1 : null }, k); return `<tr><td><b>${NFL[f]}</b><br><small>${a.conjuntos} conjunto(s)</small></td><td class="r">${money(a.spend)}</td><td class="r">${fmtN(a.pur)}<br><small>${c('pur')}</small></td><td class="r">${money(a.cpa)}<br><small>${c('cpa')}</small></td>${LEADS ? '' : `<td class="r">${f2(a.roas)}<br><small>${c('roas')}</small></td>`}<td class="r">${pct(a.ctr, 2)}<br><small>${c('ctr')}</small></td><td class="r">${money(a.cpc)}<br><small>${c('cpc')}</small></td><td class="r">${money(a.cpm)}</td>${LEADS ? '' : `<td class="r">${money(a.c_atc)}<br><small>${c('c_atc')}</small></td><td class="r">${money(a.c_ic)}<br><small>${c('c_ic')}</small></td>`}<td class="r">${f2(a.freq)}${a.freq_aprox ? '*' : ''}</td></tr>`; };
const tablaSeg = (w, wp) => `<div class="tw"><table><thead><tr><th>Segmento</th><th class="r">Inversión</th><th class="r">${RES}</th><th class="r">${LEADS ? 'Costo/res.' : 'CPA'}</th>${LEADS ? '' : '<th class="r">ROAS</th>'}<th class="r">CTR</th><th class="r">CPC</th><th class="r">CPM</th>${LEADS ? '' : '<th class="r">C/carrito</th><th class="r">C/pago ini.</th>'}<th class="r">Frec.</th></tr></thead><tbody>${funcs.map(f => filaSeg(f, w, wp)).join('')}</tbody></table></div>`;
// Objetivo que vino de la planilla "Objetivos por cliente" (objetivos.js): se dice de dónde sale y de cuándo es.
const OO = M.objetivos_negocio?.origen;
const origenObj = k => OO?.fuente === 'planilla' && (OO.campos || []).includes(k) ? `objetivo de la planilla, actualizado ${OO.actualizado ? OO.actualizado.slice(8) + '/' + OO.actualizado.slice(5, 7) : 'sin fecha'}` : null;
const vara = `<div class="tw"><table><thead><tr><th>Segmento</th><th class="r">Inversión 30 d</th><th class="r">% de la inversión</th><th class="r">${RES}</th><th class="r">Vara (${LEADS ? 'costo por resultado' : 'CPA'})</th><th>De dónde sale</th></tr></thead><tbody>${Object.entries(M.vara).map(([f, v]) => `<tr><td><b>${NFL[f]}</b></td><td class="r">${money(v.spend)}</td><td class="r">${pct(v.share)}</td><td class="r">${fmtN(v.pur)}</td><td class="r"><b>${money(v.cpa)}</b></td><td><small>${v.tipo_vara === 'roas' && v.roas_piso != null ? `ROAS ${f2(v.roas_piso)}: ${v.roas_piso_origen === 'agencia' ? 'piso general de Muta, no el del cliente' : 'ROAS de equilibrio del cliente' + (origenObj('roas_piso') ? ', ' + origenObj('roas_piso') : '')}. ` : ''}${v.cpa_objetivo ? (origenObj('cpa_objetivo') || 'CPA objetivo de la ficha') : v.usa_cuenta ? 'sin compras en el segmento: CPA de la cuenta' : 'CPA promedio del segmento en 30 días'}</small></td></tr>`).join('')}</tbody></table></div>`;
const SEGC = { nuevo: ['Público nuevo', '#232323'], activo: ['Público activo', '#FAD70B'], actuales: ['Clientes actuales', '#5c5a55'], sin_clasificar: ['Sin clasificar', '#ececec'] };
const repartoMeta = apilada(Object.entries(M.segmentos_meta.ult30 || {}).map(([set, g]) => ({ label: set, partes: Object.entries(SEGC).map(([k, [l, c]]) => ({ label: l, v: g[k]?.spend || 0, color: c })) })));

// Embudo
const ETAPAS = LEADS ? [['tasa_pur', 'Clic → resultado']] : [['tasa_atc', 'Clic → carrito'], ['tasa_ic', 'Carrito → pago iniciado'], ['tasa_pur', 'Pago iniciado → compra']];
const embudoSvg = w => barras(ETAPAS.map(e => e[1]), [{ label: 'Actual', data: ETAPAS.map(([k]) => M.comp[w][k].actual), color: '#232323' }, { label: 'Anterior', data: ETAPAS.map(([k]) => M.comp[w][k].anterior), color: '#c9c7c1' }], v => pct(v, 0), 210);
const casos = [...M.embudo.c7, ...Object.values(M.embudo.por_funcion).flat()].filter((e, i, a) => a.findIndex(x => x.caso + x.txt === e.caso + e.txt) === i);

// Anuncios: miniaturas como clases CSS (la misma imagen se escribe una sola vez).
const claseMini = {}, cssMini = [];
Object.entries(MINI).forEach(([id, data]) => { let k = cssMini.findIndex(x => x === data); if (k < 0) { cssMini.push(data); k = cssMini.length - 1; } claseMini[id] = P + 'm' + k; });
const thumb = (a, chico) => claseMini[a.id] ? `<div class="th ${claseMini[a.id]}${chico ? ' chico' : ''}" role="img" aria-label="${esc(limpio(a.n))}"></div>` : `<div class="th sin${chico ? ' chico' : ''}">${chico ? '' : 'Sin imagen'}</div>`;
const vsSeg = a => { const v = M.vara[a.funcion]; return v?.cpa && a.cpa ? a.cpa / v.cpa - 1 : null; };
// Video y relevancia: dato para leer el anuncio (qué iterar), no cambia el estado.
const RK_R = { ABOVE_AVERAGE: 'arriba del promedio', AVERAGE: 'en el promedio', BELOW_AVERAGE_35: 'debajo del promedio', BELOW_AVERAGE_20: 'debajo del promedio', BELOW_AVERAGE_10: 'debajo del promedio' };
const RK_NR = { calidad: 'calidad', interaccion: 'interacción', conversion: 'conversión' };
const videoTxt = a => {
  const v = a.video, rk = a.relevancia;
  if (!v && !rk) return '';
  const p = x => x == null ? '-' : Math.round(x * 100) + '%';
  const vt = v ? `<b>Video:</b> llega al 25% el ${p(v.llegan_25)} · de esos termina el ${p(v.sostiene)} · ${v.segundos ?? '-'} s promedio.${v.lectura_texto ? ' ' + esc(v.lectura_texto) : ''}` : '';
  const rt = rk ? `<b>Relevancia de Meta:</b> ${Object.entries(rk).map(([k, x]) => RK_NR[k] + ' ' + (RK_R[x] || x)).join(', ')}.` : '';
  return `<p class="mot">${[vt, rt].filter(Boolean).join(' ')}</p>`;
};
function card(a) {
  const d = vsSeg(a);
  const m = LEADS
    ? [['Inversión', money(a.spend)], [RES, fmtN(a.pur)], ['Costo/res.', money(a.cpa) + (d != null ? ` <em class="${d < 0 ? 'up' : 'dn'}">${d < 0 ? '' : '+'}${pct(d, 0)}</em>` : '')], ['CTR', pct(a.ctr, 2)], ['CPC', money(a.cpc)], ['Frecuencia', a.freq30 ? f2(a.freq30) : '-']]
    : [['Inversión', money(a.spend)], ['Compras', fmtN(a.pur)], ['CPA', money(a.cpa) + (d != null ? ` <em class="${d < 0 ? 'up' : 'dn'}">${d < 0 ? '' : '+'}${pct(d, 0)}</em>` : '')], ['ROAS', a.pur ? f2(a.roas) : '-'], ['CTR', pct(a.ctr, 2)], ['C/carrito', money(a.c_atc)], ['Ticket', money(a.ticket)], ['Frecuencia', a.freq30 ? f2(a.freq30) : '-']];
  const s4 = a.s4 ? `Última semana: ${money(a.s4.spend)} · ${fmtN(a.s4.pur)} ${LEADS ? 'res.' : 'compras'}${!LEADS && a.s4.pur ? ' · ROAS ' + f2(a.s4.roas) : ''}` : 'Sin gasto la última semana';
  return `<article class="ad">${thumb(a)}<div class="adb"><div class="adh"><span class="bdg e-${a.estado}">${esc(a.etiqueta)}</span>${(a.etiquetas || []).map(x => ` <span class="bdg e-tag">${esc(x)}</span>`).join('')}<span class="dd">${a.dias} días</span></div><h4 title="${esc(a.n)}">${esc(limpio(a.n))}</h4><p class="cj">${esc(a.conjunto)} · ${NF[a.funcion]}</p><dl>${m.map(([l, v]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join('')}</dl><p class="mot">${esc(a.motivo)}</p>${a.estado === 'decidir_a_mano' ? `<p class="mot"><b>Peso en el conjunto:</b> ${pct(a.pct_gasto_conjunto ?? a.share, 0)} del gasto${a.pct_facturacion_conjunto != null ? ` y ${pct(a.pct_facturacion_conjunto, 0)} de la facturación` : a.pct_resultados_conjunto != null ? ` y ${pct(a.pct_resultados_conjunto, 0)} de los resultados` : ''}.</p>` : ''}${a.rol_texto ? `<p class="mot"><b>Rol:</b> ${esc(a.rol_texto)}</p>` : ''}${videoTxt(a)}<p class="s4">${s4}</p></div></article>`;
}
// Glosario: una línea por etiqueta que aparece en este informe, con los números de reglas.json.
const RA_ = R.anuncios || {}, ST_ = RA_.sin_traccion || {}, p0 = x => Math.round(x * 100) + '%';
const V = LEADS ? 'resultado' : 'venta', Vs = LEADS ? 'resultados' : 'ventas';
const GLOSARIO = [
  [null, 'Vara', `el costo por ${V} contra el que se compara cada anuncio: el objetivo del cliente si está cargado; si no, el promedio de su grupo (frío, tibio o caliente) en 30 días.`],
  [['techo_alto', 'ganador'], 'Ganador', `${RA_.min_compras_para_juzgar ?? 3} ${Vs} o más y un costo por ${V} al menos ${p0(1 - (RA_.ganador_cpa_vs_segmento ?? 0.8))} más barato que la vara${LEADS ? '' : `, con un retorno de al menos ${p0(RA_.ganador_roas_vs_segmento ?? 0.8)} del de su grupo`}. Si la última semana se cae, pasa a capilla para hacerle una versión nueva del creativo: no se apaga.`],
  ['ballena', 'Vende ticket alto', `2 ventas o más, un ticket ${p0((RA_.ballena_ticket_vs_segmento ?? 1.3) - 1)} más alto que el de su grupo y un retorno de al menos ${p0(RA_.ballena_roas_vs_segmento ?? 0.9)} del de su grupo: se mira lo que factura, no solo lo que cuesta cada venta.`],
  ['fatigado', 'Fatigado', `frecuencia arriba del tope y, contra la semana anterior, el CTR cae ${p0(RA_.fatiga_caida_ctr ?? 0.15)} o más${LEADS ? '' : ` o el retorno cae ${p0(RA_.fatiga_caida_roas ?? 0.2)} o más`}: se renueva el creativo o se cambia el ángulo.`],
  ['poda', 'Poda', `gastó ${G} veces la vara sin ${Vs}, o su costo por ${V} duplica la vara${LEADS ? '' : ', o retorna menos de la mitad que su grupo'}: se apaga.`],
  ['decidir_a_mano', 'Decidir a mano', `está para poda, pero se lleva ${p0(RA_.peso_alto_conjunto_gasto ?? 0.4)} o más del gasto de su conjunto. Ahí Meta concentró la entrega: apagarlo obliga a repartir de nuevo y puede bajar el rendimiento de todo el conjunto, pero también puede estar llevándose la plata sin dejar crecer al resto. Puede salir para cualquiera de los dos lados, así que lo decide una persona.`],
  ['sin_traccion', 'Sin entrega', `lleva ${ST_.dias_min ?? 14} días o más y en las últimas dos semanas Meta casi no le dio inversión (gastó menos de media vara y menos del ${p0(ST_.share14_max ?? 0.05)} de su conjunto): se apaga o se le da un empujón para probarlo.`],
  ['capilla', 'En capilla', `cuesta entre ${p0((RA_.capilla_cpa_vs_segmento ?? 1.5) - 1)} y ${p0((RA_.poda_cpa_vs_segmento ?? 2) - 1)} más que la vara, o tiene 1 ${V} después de gastar entre ${G} y ${RA_.capilla_una_venta_max_cpas ?? 3} veces la vara. Se mira una semana más: si no mejora, pasa a poda. También va acá el ganador que se cayó la última semana, para renovarle el creativo.`],
  ['pocos_datos', 'Pocos datos', `tiene menos de ${RA_.min_compras_para_juzgar ?? 3} ${Vs}: alcanza para no apagarlo, no para sacar conclusiones.`],
  ['sin_vara', 'Sin vara', `no hay contra qué compararlo: su grupo no tuvo ${Vs} en 30 días y no hay objetivo cargado.`],
  ['guarderia', 'En prueba', `lleva menos de ${RA_.guarderia_dias ?? 7} días o gastó menos de ${G} veces la vara: todavía no se puede juzgar y no se apaga.`],
  ['pausado', 'Pausado', `no gastó en los últimos ${RA_.pausado_sin_gasto_dias ?? 7} días: sirve para comparar y no se le proponen cambios.`],
  ['normal', 'Normal', 'rinde cerca de la vara: ni para escalar ni para apagar.'],
  ['embudo', 'Top funnel', `en un conjunto frío no ${LEADS ? 'trae resultados' : 'vende'}, pero consigue ${LEADS ? `clics al menos ${p0(1 - (RA_.embudo_cpc_vs_segmento ?? 0.8))} más baratos y un CTR igual o mejor` : 'carritos y pagos iniciados (o clics y carritos) más baratos'} que su grupo. Abre mercado: no va a poda.`]
];
const hayEtq = e => e === null || [].concat(e).some(x => M.anuncios_por_estado[x]);
const glosarioHTML = `<details class="gl"><summary>Qué quiere decir cada etiqueta de este informe</summary><dl>${GLOSARIO.filter(([e]) => hayEtq(e)).map(([, t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}</dl></details>`;
// Grupos del informe. Las claves son las del método (manual de Lisandro); el título es el nombre que ve el equipo. Techo alto y ganador se muestran juntos.
const GRUPOS = [
  [['techo_alto', 'ganador'], 'Ganadores', `${LEADS ? 'Costo por resultado' : 'CPA'} al menos 20% mejor que su segmento, con 3 ${LEADS ? 'resultados' : 'compras'} o más${LEADS ? '' : ' y ROAS defendible'}.`],
  ['ballena', 'Venden ticket alto', 'CPA más alto, pero ticket 30% arriba del segmento y ROAS que se sostiene: no se juzgan con la vara del producto barato.'],
  ['fatigado', 'Fatigados', 'Frecuencia arriba del tope de su público y CTR o ROAS en caída: renovar el creativo o cambiar el ángulo.'],
  ['poda', 'La poda', `Cruzaron ${G} CPA de su segmento sin ${LEADS ? 'resultados' : 'ventas'}, o con un CPA que duplica el del segmento: se apagan.`],
  ['sin_traccion', 'Sin entrega', `Llevan ${R.anuncios?.sin_traccion?.dias_min ?? 14} días o más y en las últimas dos semanas casi no recibieron inversión: se apagan o se les da push para testearlos.`],
  ['capilla', 'En capilla', 'CPA entre 50% y 100% peor que el segmento: una semana más bajo la lupa.'],
  ['embudo', 'Top funnel', `${LEADS ? 'Costo por resultado' : 'ROAS'} flojo en un conjunto frío, pero ${LEADS ? 'clic más barato y CTR igual o mejor' : 'clic, carrito y pago iniciado más baratos'} que el segmento: abren mercado y siguen.`],
  ['decidir_a_mano', 'Decidir a mano', `Están para poda, pero cada uno se lleva ${pct(R.anuncios?.peso_alto_conjunto_gasto ?? 0.4, 0)} o más del gasto de su conjunto. Ahí Meta concentró la entrega: apagarlo obliga a repartir de nuevo y puede bajar el rendimiento de todo el conjunto, pero también puede estar llevándose la plata sin dejar crecer al resto. Puede salir para cualquiera de los dos lados, así que lo decide una persona.`],
  ['sin_vara', 'Sin vara', 'No hay con qué juzgarlos: su segmento no tuvo resultados y no hay CPA objetivo ni ROAS de equilibrio cargado.'],
  ['guarderia', 'En prueba', `Gastaron menos de ${G} CPA de su segmento o llevan menos de ${R.anuncios?.guarderia_dias ?? 7} días: no se apagan todavía.`],
  ['pausado', 'Pausados', 'Sin gasto en los últimos 7 días. Sirven para comparar, pero no se les proponen cambios: por algo se pausaron.']
];
const gruposHTML = GRUPOS.map(([e, t, d]) => {
  const es = [].concat(e);
  const l = M.anuncios.filter(a => es.includes(a.estado)).sort((a, b) => b.spend - a.spend);
  if (!l.length) return '';
  const max = es.includes('guarderia') || es.includes('pausado') ? 6 : 12;
  return `<div class="grp"><h3>${t} <span class="cnt">${l.length}</span></h3><p class="gd">${d}</p><div class="ads">${l.slice(0, max).map(card).join('')}</div>${l.length > max ? `<details><summary>Ver ${l.length - max} más</summary><div class="ads">${l.slice(max).map(card).join('')}</div></details>` : ''}</div>`;
}).join('');
const filaAd = a => `<tr data-e="${a.estado}"><td>${thumb(a, true)}</td><td><b>${esc(limpio(a.n))}</b><br><small>${esc(a.conjunto)} · ${NF[a.funcion]} · ${a.dias} días</small></td><td class="r" data-v="${a.spend}">${money(a.spend)}<br><small>${pct(a.share, 0)} del conjunto</small></td><td class="r" data-v="${a.pur}">${fmtN(a.pur)}</td><td class="r" data-v="${a.cpa ?? 1e15}">${money(a.cpa)}</td>${LEADS ? '' : `<td class="r" data-v="${a.roas ?? -1}">${a.pur ? f2(a.roas) : '-'}</td>`}<td class="r" data-v="${a.ctr ?? -1}">${pct(a.ctr, 2)}</td><td class="r" data-v="${a.cpc ?? 1e15}">${money(a.cpc)}</td>${LEADS ? '' : `<td class="r" data-v="${a.c_atc ?? 1e15}">${money(a.c_atc)}</td>`}<td class="r" data-v="${a.freq30 ?? -1}">${a.freq30 ? f2(a.freq30) : '-'}</td><td><span class="bdg e-${a.estado}">${esc(a.etiqueta)}</span>${a.rol_texto ? `<br><small>${esc(a.rol_texto)}</small>` : ''}</td></tr>`;
const tablaAds = `<div class="flt" id="${P}fl"><button class="chip" aria-pressed="true" data-e="">Todos</button>${GRUPOS.concat([['pocos_datos', 'Pocos datos'], ['normal', 'Normal']]).map(([e, t]) => [[].concat(e), t]).filter(([es]) => es.some(x => M.anuncios_por_estado[x])).map(([es, t]) => `<button class="chip" aria-pressed="false" data-e="${es.join(' ')}">${t} (${es.reduce((s, x) => s + (M.anuncios_por_estado[x] || 0), 0)})</button>`).join('')}</div><div class="tw"><table id="${P}tad"><thead><tr><th></th><th>Anuncio</th><th class="r so">Inversión 30 d</th><th class="r so">${RES}</th><th class="r so">${LEADS ? 'Costo/res.' : 'CPA'}</th>${LEADS ? '' : '<th class="r so">ROAS</th>'}<th class="r so">CTR</th><th class="r so">CPC</th>${LEADS ? '' : '<th class="r so">C/carrito</th>'}<th class="r so">Frec.</th><th>Lectura</th></tr></thead><tbody>${[...M.anuncios].sort((a, b) => b.spend - a.spend).map(filaAd).join('')}</tbody></table></div>`;

// Conjuntos
const narC = Object.fromEntries((N.conjuntos || []).map(c => [c.n, c]));
const conjHTML = M.conjuntos.map(c => {
  const n = narC[c.n] || {};
  const k = c.k30, k7 = c.k7;
  return `<article class="set"><div class="top"><b>${esc(c.n)}</b><span>${NFL[c.funcion]}${c.funcion_sin_confirmar ? ' (sin confirmar)' : ''}${c.publico ? ' · ' + ({ rmk_web: 'remarketing web', rmk_redes: 'remarketing de redes', existing: 'clientes actuales' })[c.publico] : ''} · ${pct(c.share30, 0)} de la inversión</span></div>
<div class="kp"><div><dt>Inversión 30 d</dt><dd>${money(k.spend)}</dd></div><div><dt>${RES} 30 d</dt><dd>${fmtN(k.pur)}</dd></div>${LEADS ? `<div><dt>Costo/res. 30 d</dt><dd>${money(k.cpa)}</dd></div><div><dt>Costo/res. 7 d</dt><dd>${money(k7?.cpa)}</dd></div>` : `<div><dt>ROAS 30 d</dt><dd>${f2(k.roas)}</dd></div><div><dt>ROAS 14 d</dt><dd>${f2(c.k14.roas)}</dd></div><div><dt>ROAS 7 d</dt><dd>${k7 ? f2(k7.roas) : '-'}</dd></div>`}<div><dt>Frecuencia 30 d</dt><dd class="${c.fatiga || c.sobre_tope ? 'dn' : ''}">${f2(c.freq30)} <small>/ ${c.cap_frecuencia}</small></dd></div></div>
<div class="bd">${n.lectura ? `<p>${esc(n.lectura)}</p>` : ''}<p class="pr"><b>Presupuesto:</b> ${c.presupuesto_dia != null ? money(c.presupuesto_dia) + ' por día' + (c.presupuesto_en === 'campaña' ? ' (de la campaña, CBO)' : '') : c.presupuesto_vitalicio ? 'vitalicio, sin dato diario' : 'sin dato en el conector'}</p>${c.apunta ? `<p class="pr"><b>A quién apunta</b> (según su configuración, no a quién le llegó): ${esc(c.apunta)}</p>` : ''}${c.nombre_no_coincide ? `<p class="dn"><b>El nombre no coincide:</b> ${esc(c.nombre_no_coincide)}</p>` : ''}${c.cruce_config_meta ? `<p class="pr"><b>Configuración y entrega de Meta:</b> ${esc(c.cruce_config_meta)}</p>` : ''}${!c.entrega_ultima_semana ? '<p class="dn">Sin entrega la última semana: se toma como pausado y no se le proponen cambios.</p>' : ''}<p class="pr"><b>Anuncios activos:</b> ${c.anuncios_activos}${c.anuncios_rango ? ` (recomendado de ${c.anuncios_rango[0]} a ${c.anuncios_rango[1]} con unos US$ ${fmtN(c.usd_dia)} por día (equivalente en dólares, el manual mide en dólares))` : ''}${c.anuncios_juicio && c.anuncios_juicio !== 'ok' ? ` <span class="dn">${c.anuncios_juicio === 'pocos' ? 'Faltan anuncios' : 'Sobran anuncios'}</span>` : ''}${c.ultimo_cambio ? ` · <b>Último cambio de presupuesto:</b> hace ${c.dias_desde_cambio} días${c.presupuesto_bloqueado ? ' <span class="dn">(no tocar todavía)</span>' : ''}` : ''}</p></div></article>`;
}).join('');
const moverTxt = M.mover.map(m => `<li>${NFL[m.funcion]}: <b>${esc(m.mejor)}</b> rinde ${pct(m.ventaja, 0)} más que <b>${esc(m.peor)}</b> en 14 días (${m.metrica}). ${m.recomendar ? `Alcanza para mover presupuesto, hasta ${pct(m.pct_max, 0)}.` : m.freno ? `No mover: ${esc(m.freno)}.` : `No alcanza: la regla pide más de ${pct(R.presupuesto.mover_solo_si_ventaja_14d, 0)} sostenido en 14 días.`}</li>`).join('') + M.escalar.map(e => `<li>Push de ${pct(e.pct, 0)} por ${e.dias} días en <b>${esc(e.n)}</b>: ${LEADS ? 'costo por resultado' : 'ROAS'} de 14 días arriba de su segmento, sostenido la última semana y con frecuencia ${f2(e.freq30)} de ${e.cap}.</li>`).join('');

// Modo automático: funciones que propuso armar.js y nadie confirmó (incluye los conjuntos que quedaron afuera del análisis).
const NFX = { ...NF, excluir: 'Fuera del análisis' };
const SCF = M.conjuntos_sin_confirmar || [];
const sinConfHTML = SCF.length ? `<div class="box ba"><h4>Conjuntos con función propuesta, sin confirmar</h4><p>La propuso el análisis automático y nadie la revisó. La vara de sus anuncios depende de esto: confirmarla antes de ejecutar acciones sobre ellos.</p><ul>${SCF.map(c => `<li><b>${esc(c.n)}</b> → ${esc(NFX[c.funcion] || c.funcion)}${c.publico ? ' (' + esc(({ rmk_web: 'remarketing web', rmk_redes: 'remarketing de redes', existing: 'clientes actuales' })[c.publico] || c.publico) + ')' : ''}${c.por_que ? `: ${esc(c.por_que)}` : ''}</li>`).join('')}</ul></div>` : '';

// Tienda
const tiendaHTML = !M.tienda ? '' : (() => {
  const T = M.tienda, A = M.atribucion;
  const t = [['Pedidos pagos online · 30 d', fmtN(T.ult30.o), 'vs ' + fmtN(T.prev30.o)], ['Venta online · 30 d', moneyG(T.ult30.v), 'vs ' + moneyG(T.prev30.v)], ['Ticket de la tienda', moneyG(T.ult30.ticket), 'vs ' + moneyG(T.prev30.ticket)], ['ROAS de la tienda · 30 d', f2(A.roas_tienda), 'vs ' + f2(A.roas_tienda_prev)], ['Compras que se atribuye Meta', fmtN(A.meta_compras), '30 días'], ['Pedidos con UTM paga de Meta', fmtN(A.utm_pedidos), moneyG(A.utm_valor)]];
  const utm = T.utm.slice(0, 12).map(u => `<tr><td>${esc(u.fuente)} / ${esc(u.medio)}${u.meta ? ' <span class="bdg e-ganador">pauta Meta</span>' : ''}</td><td class="r">${fmtN(u.o)}</td><td class="r">${moneyG(u.v)}</td><td class="r">${pct(u.v / T.ult30.v)}</td></tr>`).join('');
  return `<div class="tiles">${t.map(([l, v, d]) => `<div class="tile"><div class="l">${l}</div><div class="v">${v}</div><div class="dl"><span class="vs">${d}</span></div></div>`).join('')}</div>
<div class="grid2" style="margin-top:16px"><div class="cc"><h3>Compras de Meta y pedidos de la tienda</h3><p class="sub">Por semana móvil · pedidos pagos online</p>${barras(semLab, [{ label: 'Compras que se atribuye Meta', data: M.semanas.map(s => s.total.pur), color: '#232323' }, { label: 'Pedidos pagos online', data: T.sem.map(s => s.o), color: '#FAD70B' }], v => fmtN(v))}</div>
<div class="cc"><h3>Origen de la venta online</h3><p class="sub">Fuente / medio UTM de los pedidos pagos, 30 días</p><div class="tw"><table><thead><tr><th>Fuente / medio</th><th class="r">Pedidos</th><th class="r">Venta</th><th class="r">%</th></tr></thead><tbody>${utm}</tbody></table></div></div></div>`;
})();

// Acciones
const accHTML = CATEGORIAS.map(t => { const l = ACC.filter(a => a.categoria === t); if (!l.length) return ''; return `<div class="acg"><h3 class="ac-${t}">${t[0].toUpperCase() + t.slice(1)}</h3>${l.map(a => `<div class="dc"><b>${esc(a.frase)}</b><span class="why">${esc(a.porque)}</span>${a.condicion ? `<span class="ex"><b>Condición:</b> ${esc(a.condicion)}</span>` : ''}${a.banderas && a.banderas.length ? `<span class="ex"><b>Confirmado por quien corrió el análisis:</b> ${esc(a.banderas.join('; '))}</span>` : ''}${a.reemplazo && a.tipo !== 'reemplazar_anuncio' ? `<span class="ex"><b>Plan:</b> ${esc(a.reemplazo)}</span>` : ''}${a.sin_confirmar && a.sin_confirmar.length ? `<span class="ex sc"><b>Función del conjunto sin confirmar:</b> ${esc(a.sin_confirmar.join(', '))}. Confirmarla antes de ejecutar.</span>` : ''}</div>`).join('')}</div>`; }).join('');
const preguntas = N.preguntas || M.preguntas;

// ---------- texto para la bitácora del equipo (Monday, ClickUp, Notion…; acá sí van emojis) ----------
const lista = (e, emoji) => M.anuncios.filter(a => a.estado === e).sort((a, b) => b.spend - a.spend).map(a => `${emoji} ${limpio(a.n)} [${a.conjunto}] · ${money(a.spend)} · ${a.pur} ${LEADS ? 'res.' : 'compras'}${LEADS ? '' : ' · ROAS ' + f2(a.roas)}`);
const EM = { escalar: '🚀', sostener: '🤝', testear: '🧪', corregir: '🔧' };
const monday = [
  `${N.titulo} · análisis ${fecha(M.meta.fecha)} (corte ${fecha(M.meta.corte)})`, `Estado sugerido: ${N.estado_sugerido}`, '',
  'Paneo general:', ...(M.contexto.length ? M.contexto.map(x => '* ' + x) : ['* (sin contexto cargado)']), '',
  '📊 Resumen', ...N.resumen.map(x => '* ' + x), '', '🎯 Por segmento', N.segmentos, '', '🔍 Embudo', N.embudo, '',
  ...(N.tienda ? ['🛍️ Tienda', N.tienda, ''] : []),
  '-'.repeat(50), 'Optimizaciones conjuntos:', '',
  ...M.conjuntos.flatMap(c => { const n = narC[c.n] || {}; return [`${c.n} (${NF[c.funcion]})`, `FR 30 d ${f2(c.freq30)} ${c.sobre_tope ? '❌' : '✅'} · ${LEADS ? 'costo/res. 7 d ' + money(c.k7?.cpa) : 'ROAS 7 d ' + (c.k7 ? f2(c.k7.roas) : '-')}`, `Presupuesto: ${c.presupuesto_dia != null ? money(c.presupuesto_dia) + ' por día' + (c.presupuesto_en === 'campaña' ? ' (campaña, CBO)' : '') : 'sin dato'}`, ...lista('poda', '🔪').filter(x => x.includes(`[${c.n}]`)).map(x => 'Desactivar: ' + x.slice(3)), ...lista('capilla', '📹').filter(x => x.includes(`[${c.n}]`)).map(x => 'En capilla: ' + x.slice(3)), ...lista('sin_traccion', '🪫').filter(x => x.includes(`[${c.n}]`)).map(x => 'Sin entregacción (apagar o push): ' + x.slice(3)), `Anuncios activos: ${c.anuncios_activos}${c.anuncios_rango ? ` (recomendado ${c.anuncios_rango[0]}-${c.anuncios_rango[1]})${c.anuncios_juicio !== 'ok' ? ' ⚠️' : ' ✅'}` : ''}`, '-'.repeat(50)]; }),
  '🚀 Ganadores:', ...lista('techo_alto', '🚀'), ...lista('ganador', '🚀'), '', '🐳 Venden ticket alto:', ...lista('ballena', '🐳'), '', '😮‍💨 Fatigados:', ...lista('fatigado', '😮‍💨'), '',
  `👶 En prueba: ${M.anuncios_por_estado.guarderia} anuncio(s) sin gasto suficiente para juzgar`, '',
  '⚠️ Alertas:', ...N.alertas.map(x => '* ' + x), '', '✅ Acciones:', ...ACC.map(a => `${EM[a.categoria] || '*'} ${a.categoria.toUpperCase()}: ${a.frase} ${a.porque}${a.condicion ? ' · Condición: ' + a.condicion : ''}${a.reemplazo && a.tipo !== 'reemplazar_anuncio' ? ' · Plan: ' + a.reemplazo : ''}${a.banderas && a.banderas.length ? ' · Confirmado por quien corrió el análisis: ' + a.banderas.join('; ') : ''}${a.sin_confirmar && a.sin_confirmar.length ? ' · Función del conjunto sin confirmar: ' + a.sin_confirmar.join(', ') : ''}`), '',
  'REVISAR próximo análisis:', ...N.verificar.map(x => '* ' + x)
].join('\n');

// ---------- HTML ----------
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(N.titulo)} · Análisis ${fecha(M.meta.fecha)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Jost:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
:root{--p:#232323;--po:#232323;--d:#FAD70B;--do:#FAD70B;--ot:#232323;--t:#232323;--g:#6b6a66;--l:#ececec;--f:#f5f4f1;--w:#fff;--s:#f5f4f1;--so:#fffbe6;--a:#B3401E;--as:#FDF1EC;--ok:#1F6B4E;--oks:#EEF6F2;color-scheme:light}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;background:var(--f);color:var(--t);font-family:'Avenir Next','Jost','Century Gothic','Futura',system-ui,sans-serif;font-size:15px;line-height:1.55;-webkit-font-smoothing:antialiased;font-variant-numeric:tabular-nums}
.wrap{max-width:1200px;margin:0 auto;background:var(--w)}
.hd{background:#232323;color:#fff;padding:36px 48px 30px;position:relative;overflow:hidden}
.logo{position:absolute;top:14px;right:36px;width:150px;height:140px;background:url("${b64('logo-principal-negativo.png')}") right center/contain no-repeat}
.k{font-size:11.5px;letter-spacing:.2em;text-transform:uppercase;color:var(--d);font-weight:600;margin:0 0 10px}
.hd h1{font-size:38px;font-weight:800;letter-spacing:-1.1px;line-height:1.1;margin:0 0 10px;max-width:calc(100% - 200px)}
.hd p{margin:0;color:#c9c7c1}
.st{display:inline-block;margin-top:14px;background:rgba(255,255,255,.13);border-radius:20px;padding:5px 14px;font-size:13px}.st b{color:var(--d)}
.bar{position:sticky;top:0;z-index:10;background:var(--w);border-bottom:1px solid var(--l);display:flex;gap:4px;overflow-x:auto;padding:8px 32px;scrollbar-width:none}
.bar a{white-space:nowrap;text-decoration:none;color:var(--g);font-size:13px;font-weight:600;padding:6px 12px;border-radius:20px}.bar a:hover{background:var(--s);color:var(--po)}
section{padding:38px 48px;border-bottom:1px solid var(--l);scroll-margin-top:52px}
.sh{display:flex;align-items:center;gap:12px;margin-bottom:6px}.pn{background:var(--d);color:#232323;border-radius:20px;font-size:12px;font-weight:700;padding:3px 12px}
h2{font-size:27px;font-weight:800;letter-spacing:-.7px;margin:0}
h3{font-size:17px;margin:26px 0 6px}
.intro{color:var(--g);margin:0 0 18px;max-width:85ch}
.lead{font-size:16.5px;color:#33474B;display:flex;flex-direction:column;gap:10px;margin:0 0 20px;padding:0;list-style:none}.lead li{padding-left:16px;border-left:3px solid var(--d)}
.tg{display:inline-flex;background:var(--f);border-radius:20px;padding:3px;gap:2px;margin-bottom:14px}
.tg button{font:inherit;font-size:13px;font-weight:600;border:0;background:none;color:var(--g);padding:5px 14px;border-radius:20px;cursor:pointer}.tg button[aria-pressed=true]{background:var(--p);color:#fff}
.vw:not(.on){display:none!important}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px}
.tile{border:1px solid var(--l);border-radius:12px;padding:14px 16px;min-width:0}.tile.tt{background:var(--so);border-color:#f1e7a8}
.tile .l{font-size:11px;color:var(--g);text-transform:uppercase;letter-spacing:.07em;font-weight:600}
.tile .v{font-size:25px;font-weight:800;color:var(--p);letter-spacing:-.6px;line-height:1.2;margin-top:4px}.tile.tt .v{color:var(--ot)}
.tile .dl{font-size:12.5px;font-weight:600;margin-top:2px}.vs{color:var(--g);font-weight:400}
.up{color:var(--ok)}.dn{color:var(--a)}.eq{color:var(--g)}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,470px),1fr));gap:16px}
.cc{border:1px solid var(--l);border-radius:12px;padding:16px 18px;min-width:0}.cc h3{font-size:15px;margin:0 0 2px}.cc .sub{font-size:12.5px;color:var(--g);margin:0 0 8px}
.ch{width:100%;height:auto;max-height:300px;display:block}.ch .ax{font-size:11px;fill:var(--g)}
.ley{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;color:var(--g);margin-top:6px}.ley i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;vertical-align:-1px}
.vacio{color:var(--g);font-size:13px}
.ap{display:grid;grid-template-columns:minmax(120px,30%) 1fr;gap:10px;align-items:center;margin:7px 0;font-size:13px}.apl{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.apb{display:flex;height:24px;border-radius:6px;overflow:hidden;background:var(--f)}.apb i{display:flex;align-items:center;justify-content:center;color:#fff;font-style:normal;font-size:11px;font-weight:600}
.box{border-radius:12px;padding:16px 20px;border-left:4px solid;margin-top:16px}.box h4{margin:0 0 6px;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.06em}
.box p,.box ul{margin:0;font-size:14.5px}.box ul{padding-left:18px;display:flex;flex-direction:column;gap:6px}
.bk{background:var(--s);border-color:var(--d)}.bk h4{color:var(--po)}.bg{background:var(--so);border-color:var(--do)}.bg h4{color:var(--ot)}.ba{background:var(--as);border-color:var(--a)}.ba h4{color:var(--a)}.bo{background:var(--oks);border-color:var(--ok)}.bo h4{color:var(--ok)}
table{width:100%;border-collapse:collapse;font-size:13.5px}
thead th{background:var(--p);color:#fff;text-align:left;font-weight:600;padding:9px 10px;font-size:12.5px;white-space:nowrap}th.so{cursor:pointer}th.so:hover{background:var(--po)}
tbody td{padding:8px 10px;border-bottom:1px solid var(--l);vertical-align:top}tbody tr:nth-child(even){background:#f5f4f1}
td.r,th.r{text-align:right}td small{color:var(--g)}
.tw{overflow-x:auto;border:1px solid var(--l);border-radius:10px}
.gl{margin:14px 0 4px;font-size:13px}.gl summary{cursor:pointer;font-weight:600}.gl dl{margin:10px 0 0;display:grid;gap:6px}.gl dt{display:inline;font-weight:700}.gl dt::after{content:': '}.gl dd{display:inline;margin:0}.e-tag{background:#F1EFE9;color:#5c5a55}
.bdg{display:inline-block;font-size:11.5px;font-weight:600;border-radius:20px;padding:2px 9px;white-space:nowrap}
.e-techo_alto,.e-ganador{background:var(--oks);color:var(--ok)}.e-ballena{background:#E8F1FB;color:#1D4E89}.e-fatigado{background:#FFF1E0;color:#9A5B00}.e-poda{background:var(--as);color:var(--a)}.e-embudo{background:var(--s);color:var(--po)}.e-capilla{background:var(--so);color:var(--ot)}.e-guarderia{background:#F1EEF8;color:#5B4B8A}.e-sin_traccion{background:#FCEFEA;color:#8A3B1E}.e-pausado{background:#ececec;color:#6b6a66}.e-decidir_a_mano{background:#fffbe6;color:#232323;box-shadow:inset 0 0 0 1px #FAD70B}.e-sin_vara{background:#f5f4f1;color:#6b6a66}.e-pocos_datos,.e-normal{background:var(--f);color:var(--g)}
.sets{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,500px),1fr));gap:16px}
.set{border:1px solid var(--l);border-radius:12px;overflow:hidden}.set .top{background:var(--po);color:#fff;padding:12px 18px}.set .top b{display:block;font-size:14.5px}.set .top span{font-size:12px;color:var(--d)}
.kp{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:1px;background:var(--l);border-bottom:1px solid var(--l)}.kp div{background:var(--f);padding:8px 12px}.kp dt{font-size:10.5px;color:var(--g);text-transform:uppercase;letter-spacing:.05em}.kp dd{margin:0;font-weight:700;font-size:15px}
.set .bd{padding:12px 18px;font-size:14px}.set .bd p{margin:0 0 8px}.pr{background:var(--so);border-radius:8px;padding:8px 10px}
.grp{margin-top:24px}.grp h3{display:flex;align-items:center;gap:8px;margin:0 0 2px}.cnt{background:var(--f);color:var(--g);font-size:12px;border-radius:20px;padding:1px 9px}.gd{color:var(--g);font-size:13.5px;margin:0 0 12px}
.ads{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,370px),1fr));gap:12px}
.ad{display:grid;grid-template-columns:118px 1fr;gap:14px;border:1px solid var(--l);border-radius:12px;padding:12px;min-width:0;background:var(--w)}
.th{width:118px;height:150px;border-radius:8px;background:#edeae4 center top/cover no-repeat}.th.sin{display:grid;place-items:center;color:var(--g);font-size:11px}
.th.chico{width:44px;height:56px;border-radius:6px}
.adb{min-width:0}.adh{display:flex;justify-content:space-between;align-items:center;gap:8px}.dd{font-size:11.5px;color:var(--g)}
.ad h4{font-size:13.5px;line-height:1.3;margin:6px 0 2px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.cj{font-size:11.5px;color:var(--g);margin:0 0 6px}
.ad dl{display:grid;grid-template-columns:repeat(4,1fr);gap:4px 8px;margin:0}.ad dl div{min-width:0}.ad dt{font-size:10px;color:var(--g);text-transform:uppercase;letter-spacing:.04em}.ad dd{margin:0;font-weight:700;font-size:13px;white-space:nowrap}.ad dd em{display:block;font-style:normal;font-size:10.5px;font-weight:600;line-height:1.1}
.mot{font-size:12px;margin:8px 0 0;color:#33474B}.s4{font-size:11.5px;color:var(--g);margin:2px 0 0}
details summary{cursor:pointer;color:var(--p);font-weight:600;font-size:13.5px;margin:12px 0}
.flt{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 12px}.chip{font:inherit;font-size:12.5px;border:1px solid var(--l);background:var(--f);border-radius:20px;padding:4px 11px;cursor:pointer}.chip[aria-pressed=true]{background:var(--p);color:#fff;border-color:var(--p)}
.acg h3{margin:18px 0 8px;padding-left:10px;border-left:4px solid}.ac-escalar{border-color:var(--ok)!important}.ac-sostener{border-color:var(--p)!important}.ac-testear{border-color:var(--do)!important}.ac-corregir{border-color:var(--a)!important}
.dc{border:1px solid var(--l);border-radius:12px;padding:14px 16px;display:grid;gap:5px;margin-bottom:10px}.dc b{font-size:15px}.dc .why{font-size:13.5px;color:#33474B}.dc .ex{font-size:13px;background:var(--so);border-radius:8px;padding:7px 10px;color:var(--ot)}
.al{display:grid;gap:10px}.al div{border-left:4px solid var(--a);background:var(--as);border-radius:10px;padding:12px 16px;font-size:14.5px}
.chk{list-style:none;padding:0!important}.chk li{display:flex;gap:10px}.chk input{margin-top:4px;accent-color:var(--p)}
pre{white-space:pre-wrap;font-family:inherit;font-size:13px;background:var(--f);border:1px solid var(--l);border-radius:10px;padding:16px;max-height:440px;overflow:auto;margin:0}
.btn{font:inherit;font-size:13px;font-weight:600;border:0;background:var(--p);color:#fff;border-radius:8px;padding:8px 14px;cursor:pointer;margin-top:12px}
.ft{background:var(--f);color:var(--g);border-top:1px solid var(--l);text-align:center;padding:28px 20px;font-size:13px}.ft small{display:block;margin-top:6px;font-size:12px}.ft .iso{width:34px;height:36px;margin:0 auto 10px;background:url("${b64('isologo-muta.png')}") center/contain no-repeat}.ft strong{color:var(--t)}
.ex.sc{background:var(--as);color:var(--a)}
.borr{background:var(--a);color:#fff;text-align:center;padding:8px;font-size:13px;font-weight:600}
${cssMini.map((d, i) => `.${P}m${i}{background-image:url("${d}")}`).join('\n')}
@media (max-width:820px){.hd{padding:24px 18px}.hd h1{font-size:27px;max-width:none}.logo{position:static;margin-bottom:12px;background-position:left center}section{padding:26px 16px}.bar{padding:8px 16px}h2{font-size:22px}.ad{grid-template-columns:92px 1fr}.th{width:92px;height:122px}.ad dl{grid-template-columns:repeat(2,1fr)}}
</style></head><body><div class="wrap">
${errores.length ? `<div class="borr">BORRADOR: la narrativa tiene ${errores.length} error(es) de validación</div>` : ''}
<header class="hd"><div class="logo" role="img" aria-label="Muta Digital"></div>
<p class="k">Revisión semanal de cuenta · ${esc(PLAT)} · Borrador para validar</p>
<h1>${esc(N.titulo)}</h1>
<p>Análisis del ${fecha(M.meta.fecha)} · semana móvil ${fecha(M.meta.ventanas.S4[0])} a ${fecha(M.meta.corte)} · 7, 14 y 30 días contra el período anterior</p>
<div class="st">Estado sugerido: <b>${esc(N.estado_sugerido)}</b></div></header>
<nav class="bar"><a href="#${P}resumen">Resumen</a><a href="#${P}segmentos">Por segmento</a><a href="#${P}embudo">Embudo</a><a href="#${P}semanas">Semana a semana</a><a href="#${P}conjuntos">Conjuntos</a><a href="#${P}anuncios">Anuncios</a>${M.tienda ? `<a href="#${P}tienda">Tienda</a>` : ''}<a href="#${P}alertas">Alertas</a><a href="#${P}acciones">Próximos pasos</a><a href="#${P}monday">Texto para la bitácora</a></nav>

<section id="${P}resumen"><div class="sh"><span class="pn">01</span><h2>Resumen ejecutivo</h2></div>
<p class="intro">${esc(N.estado_motivo)}</p>
<ul class="lead">${N.resumen.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
${glosarioHTML}
<div class="tg" role="group" aria-label="Ventana"><button data-v="c7" aria-pressed="true">7 vs 7</button><button data-v="c14" aria-pressed="false">14 vs 14</button><button data-v="c30" aria-pressed="false">30 vs 30</button></div>
${['c7', 'c14', 'c30'].map(w => `<div class="vw tiles${w === 'c7' ? ' on' : ''}" data-v="${w}">${tiles(w)}</div>`).join('')}
${M.tienda ? `<div class="tiles" style="margin-top:12px">${tilesTienda()}</div>` : ''}
<p class="intro" style="margin-top:12px;font-size:12.5px">${M.meta.tipo ? `Solo los conjuntos cuyo resultado en Meta es ${esc(M.meta.tipo.nombre.toLowerCase())}` : `Solo campañas de ${LEADS ? 'leads o mensajes' : 'venta'}`}. El período anterior toma los mismos conjuntos que siguen activos${M.apagados.length ? `; ${M.apagados.length} conjunto(s) apagado(s) se listan en Conjuntos` : ''}.</p>
${M.contexto.length ? `<div class="box bk"><h4>Contexto de la cuenta</h4><ul>${M.contexto.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}</section>

<section id="${P}segmentos"><div class="sh"><span class="pn">02</span><h2>Meta por segmento</h2></div>
<p class="intro">${esc(N.segmentos)}</p>
<h3>La vara de medición</h3><p class="intro">Cada anuncio se compara contra el ${LEADS ? 'costo por resultado' : 'CPA'} de su segmento, nunca contra el promedio de la cuenta.</p>${vara}
${(M.avisos || []).length ? `<div class="box bg"><h4>Avisos sobre los datos</h4><ul>${M.avisos.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
<h3>Última semana contra la anterior</h3>${tablaSeg('ult7', 'prev7')}
<h3>30 días contra los 30 anteriores</h3>${tablaSeg('ult30', 'prev30')}
<p class="intro" style="font-size:12px;margin-top:6px">* Frecuencia aproximada: un segmento con varios conjuntos suma alcances que se pisan.</p>
${repartoMeta && !LEADS ? `<div class="cc" style="margin-top:16px"><h3>A quién le gasta cada conjunto</h3><p class="sub">Públicos de Meta, últimos 30 días</p>${repartoMeta}<div class="ley">${Object.values(SEGC).map(([l, c]) => `<span><i style="background:${c}"></i>${l}</span>`).join('')}</div></div>` : ''}</section>

<section id="${P}embudo"><div class="sh"><span class="pn">03</span><h2>Lectura del embudo</h2></div>
<p class="intro">${esc(N.embudo)}</p>
<div class="grid2"><div class="cc"><h3>Pasos del embudo · 7 días</h3><p class="sub">Qué porcentaje pasa de una etapa a la siguiente</p>${embudoSvg('c7')}</div>
<div class="cc"><h3>Costo de cada etapa por semana</h3><p class="sub">Índice: primera semana = 100</p>${lineas((LEADS ? [['cpc', 'CPC saliente'], ['cpa', 'Costo por resultado']] : [['cpc', 'CPC saliente'], ['c_atc', 'Carrito'], ['c_ic', 'Pago iniciado'], ['cpa', 'Compra']]).map(([k, l], i) => ({ label: l, color: ['#8c8a84', '#FAD70B', '#5c5a55', '#B3401E'][i], data: M.semanas.map(s => s.total[k] && M.semanas[0].total[k] ? s.total[k] / M.semanas[0].total[k] * 100 : null) })), semLab, v => fmtN(v))}</div></div>
${casos.length ? `<div class="box bg"><h4>Casos detectados</h4><ul>${casos.map(c => `<li><b>Caso ${c.caso}</b> (${esc(c.donde)}): ${esc(c.txt)}</li>`).join('')}</ul></div>` : '<div class="box bo"><h4>Sin quiebres en el embudo</h4><p>Ninguna etapa cayó lo suficiente para encuadrar en los casos A a D.</p></div>'}</section>

<section id="${P}semanas"><div class="sh"><span class="pn">04</span><h2>Semana a semana</h2></div>
<p class="intro">Cuatro semanas móviles cerradas al ${fecha(M.meta.corte)} (nunca semanas calendario).</p>
<div class="grid2">${LEADS ? '' : [['frio', 'ROAS de frío por conjunto'], ['rmk', 'ROAS de remarketing por conjunto']].map(([g, t]) => { const cs = M.conjuntos.filter(c => g === 'frio' ? c.funcion === 'frio' : c.funcion !== 'frio'); if (!cs.length) return ''; const fs = g === 'frio' ? ['frio'] : ['tibio', 'caliente']; return `<div class="cc"><h3>${t}</h3><p class="sub">Venta atribuida por Meta sobre inversión · separados porque el remarketing tiene otra escala</p>${lineas([...cs.map(c => ({ label: c.n, color: COL[M.conjuntos.indexOf(c) % COL.length], data: M.semanas.map(s => s.conjuntos[c.n]?.roas ?? null) })), ...fs.filter(f => M.semanas.some(s => s.por_funcion[f])).map(f => ({ label: 'Total ' + NF[f].toLowerCase(), color: '#5C6F73', dash: true, data: M.semanas.map(s => s.por_funcion[f]?.roas ?? null) }))], semLab, v => fmtN(v, 1))}</div>`; }).join('')}
<div class="cc"><h3>${CPAt} por conjunto</h3><p class="sub">Más bajo es mejor</p>${lineas([...M.conjuntos.map((c, i) => ({ label: c.n, color: COL[i % COL.length], data: M.semanas.map(s => s.conjuntos[c.n]?.cpa ?? null) })), { label: 'Total', color: '#5C6F73', dash: true, data: M.semanas.map(s => s.total.cpa) }], semLab, money)}</div>
<div class="cc"><h3>Inversión por segmento</h3><p class="sub">Por semana</p>${barras(semLab, funcs.map((f, i) => ({ label: NF[f], color: ['#232323', '#FAD70B', '#5c5a55'][i], data: M.semanas.map(s => s.por_funcion[f]?.spend ?? 0) })), money)}</div></div></section>

<section id="${P}conjuntos"><div class="sh"><span class="pn">05</span><h2>Conjuntos</h2></div>
<p class="intro">Presupuesto: nunca más de ${pct(M.limite_presupuesto, 0)} por cambio en ${esc(PLAT)}, ni para subir ni para bajar.</p>
${sinConfHTML}<div class="sets">${conjHTML}</div>
${(M.notas_estructura || []).filter(x => !x.ya_avisado).length ? `<div class="box bg"><h4>Notas de estructura</h4><ul>${M.notas_estructura.filter(x => !x.ya_avisado).map(x => `<li>${esc(x.texto)}</li>`).join('')}</ul></div>` : ''}
${moverTxt ? `<div class="box bk"><h4>Lo que dicen las reglas de presupuesto</h4><ul>${moverTxt}</ul></div>` : ''}
${(M.candidatos_escalar_sin_corte || []).length ? `<div class="box ba"><h4>Parece para escalar, chequear con el dato de corte</h4><p>Parece para escalar, pero falta el costo objetivo del cliente: chequear con el dato de corte antes de tocar el presupuesto.</p><ul>${M.candidatos_escalar_sin_corte.map(c => `<li><b>${esc(c.n)}</b>${c.funcion_sin_confirmar ? ' (función sin confirmar)' : ''}: ${LEADS ? 'costo por resultado' : 'costo por compra'} de 14 días ${money(c.cpa14)} (${pct(c.vs_vara, 0)} del promedio de ${NF[c.funcion] || c.funcion}, ${money(c.vara_segmento)}), última semana ${money(c.cpa7)}, ${c.resultados14} ${LEADS ? 'resultados' : 'compras'} en 14 días y frecuencia ${f2(c.freq30)} de ${c.cap}.</li>`).join('')}</ul></div>` : ''}
${M.apagados.length ? `<div class="box bg"><h4>Conjuntos apagados</h4><ul>${M.apagados.map(a => `<li>${esc(a.n)} (${NF[a.funcion]}): invirtió ${money(a.k.spend)} en los 30 días anteriores${LEADS ? '' : ` con ROAS ${f2(a.k.roas)}`} y hoy no entrega. No se le proponen cambios; si no está claro por qué se pausó, se pregunta.</li>`).join('')}</ul></div>` : ''}</section>

<section id="${P}anuncios"><div class="sh"><span class="pn">06</span><h2>Diagnóstico de anuncios</h2></div>
<p class="intro">${esc(N.anuncios)}</p>
${gruposHTML}
${M.replicar.length ? `<div class="box bk"><h4>Ganadores para duplicar en otro conjunto de la misma función</h4><ul>${M.replicar.map(r => `<li>${esc(limpio(r.anuncio))}: gana en ${esc(r.de)} y no está en ${esc(r.a)}.</li>`).join('')}</ul></div>` : ''}
<h3>Todos los anuncios · 30 días</h3><p class="intro">Tocá un encabezado para ordenar. ${M.anuncios.length} anuncios con gasto ${M.meta.tipo ? `en conjuntos de ${esc(M.meta.tipo.nombre.toLowerCase())}` : `en campañas de ${LEADS ? 'leads' : 'venta'}`}.</p>${tablaAds}</section>

${M.tienda ? `<section id="${P}tienda"><div class="sh"><span class="pn">07</span><h2>Lo que dice la tienda</h2></div><p class="intro">${esc(N.tienda)}</p>${tiendaHTML}</section>` : ''}

<section id="${P}alertas"><div class="sh"><span class="pn">${M.tienda ? '08' : '07'}</span><h2>Alertas</h2></div>
<p class="intro">Las tres que cambian decisiones esta semana.</p>
<div class="al">${N.alertas.map(x => `<div>${esc(x)}</div>`).join('')}</div>
<details><summary>Todas las alertas del motor (${M.alertas.length})</summary><ul>${M.alertas.map(a => `<li><b>${a.nivel}</b> · ${esc(a.txt)}</li>`).join('')}</ul></details></section>

<section id="${P}acciones"><div class="sh"><span class="pn">${M.tienda ? '09' : '08'}</span><h2>Próximos pasos</h2></div>
<p class="intro">Cada acción con su porqué y el número que la sostiene o la corta.</p>${VA.fuera_de_regla.length ? `<div class="box ba"><h4>Fuera de regla</h4><ul>${VA.fuera_de_regla.map(x => `<li>${esc(x.frase)} Cambia más del ${pct(M.limite_presupuesto, 0)} permitido: ${esc(x.porque)}</li>`).join('')}</ul></div>` : ''}${accHTML}
${preguntas.length ? `<div class="box bg"><h4>Preguntas de control</h4><ul>${preguntas.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
<div class="box ba"><h4>Para verificar antes de ejecutar</h4><ul class="chk">${N.verificar.map((x, i) => `<li><input type="checkbox" id="${P}v${i}"><label for="${P}v${i}">${esc(x)}</label></li>`).join('')}</ul></div></section>

<section id="${P}monday"><div class="sh"><span class="pn">${M.tienda ? '10' : '09'}</span><h2>Texto para la bitácora</h2></div>
<p class="intro">El análisis en el formato de la bitácora, para pegar como update una vez validado.</p>
<pre id="${P}mt">${esc(monday)}</pre><button class="btn" id="${P}cp">Copiar texto</button></section>
<footer class="ft"><div class="iso"></div>Análisis de <strong>Muta Digital</strong> con datos de ${esc(PLAT)}${M.tienda ? ' y de GA4' : ''} al ${fecha(M.meta.corte)}. Borrador para validar: las decisiones las toma el equipo.<br><small>Método de análisis: Lisandro Ramos (QMR)</small></footer>
</div>
<script>
document.querySelectorAll('${S}.tg button').forEach(b=>b.onclick=()=>{document.querySelectorAll('${S}.tg button').forEach(x=>x.setAttribute('aria-pressed',x===b));document.querySelectorAll('${S}.vw').forEach(v=>v.classList.toggle('on',v.dataset.v===b.dataset.v))});
document.querySelectorAll('#${P}fl .chip').forEach(b=>b.onclick=()=>{document.querySelectorAll('#${P}fl .chip').forEach(x=>x.setAttribute('aria-pressed',x===b));document.querySelectorAll('#${P}tad tbody tr').forEach(r=>r.style.display=!b.dataset.e||b.dataset.e.split(' ').includes(r.dataset.e)?'':'none')});
document.querySelectorAll('#${P}tad th.so').forEach(th=>{let d=-1;th.onclick=()=>{const i=[...th.parentNode.children].indexOf(th),tb=document.querySelector('#${P}tad tbody');d=-d;[...tb.rows].sort((a,b)=>(parseFloat(a.cells[i].dataset.v)-parseFloat(b.cells[i].dataset.v))*d).forEach(r=>tb.appendChild(r))}});
const K='muta-chk-${esc(M.meta.cliente)}-${M.meta.fecha}${P ? '-' + (M.meta.tipo?.clave || P) : ''}';let st={};try{st=JSON.parse(localStorage.getItem(K)||'{}')}catch(e){}
document.querySelectorAll('${S}.chk input').forEach(i=>{i.checked=!!st[i.id];i.onchange=()=>{st[i.id]=i.checked;try{localStorage.setItem(K,JSON.stringify(st))}catch(e){}}});
document.getElementById('${P}cp').onclick=e=>{const t=document.getElementById('${P}mt').textContent;const ok=()=>e.target.textContent='Copiado';try{navigator.clipboard.writeText(t).then(ok,()=>e.target.textContent='Seleccioná el texto y copiá con Ctrl+C')}catch(x){e.target.textContent='Seleccioná el texto y copiá con Ctrl+C'}};
</script></body></html>`;
return { html, monday, errores, avisos, miniaturas: Object.keys(claseMini).length };
}

// ---------- salida ----------
const escH = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fechaH = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '-';
const archivoDe = (M, N) => path.join(dir, N.archivo || `analisis-${(M.meta.cliente || 'cuenta').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${M.meta.fecha}.html`);
function escribir(out, html, miniaturas, conErrores) {
  fs.writeFileSync(out, html);
  // Versión para publicar como Artifact: sin doctype/html/head/body (el visor pone su propio esqueleto).
  const pub = html.replace(/^<!doctype html><html lang="es"><head>/, '').replace('</head><body>', '').replace('</body></html>', '');
  fs.writeFileSync(out.replace(/.html$/, '.publicar.html'), pub);
  new Function(html.split('<script>')[1].split('</script>')[0]);
  console.log(`OK ${path.basename(out)} · ${Math.round(html.length / 1024)} KB · ${miniaturas} miniaturas · bitacora.txt${conErrores ? ' · BORRADOR' : ''}`);
}
const reportar = (et, r) => {
  if (!r.errores.length && !r.avisos.length) return;
  console.error(`${et}Validación: ${r.errores.length} error(es), ${r.avisos.length} aviso(s)`);
  r.errores.forEach(e => console.error('  ERROR  ' + e)); r.avisos.forEach(e => console.error('  AVISO  ' + e));
};
const NO_GENERO = 'No genero el informe: corregí narrativa.json (o usá --borrador para verlo igual).';
const TIPOS = leerTipos(dir);
if (!TIPOS) {
  const M = leer('metricas.json'), N = leer('narrativa.json');
  const r = renderTipo(M, N, MINI);
  reportar('', r);
  if (r.errores.length && !BORRADOR) { console.error(NO_GENERO); process.exit(2); }
  fs.writeFileSync(path.join(dir, 'bitacora.txt'), r.monday);
  escribir(archivoDe(M, N), r.html, r.miniaturas, r.errores.length);
} else {
  // Un informe con una pestaña por tipo de resultado. Cada tipo trae su narrativa.json en tipos/<clave>/ y su propia vara.
  const faltan = TIPOS.filter(t => !fs.existsSync(path.join(dir, 'tipos', t.clave, 'narrativa.json'))).map(t => `tipos/${t.clave}/narrativa.json`);
  if (faltan.length) { console.error('Falta la narrativa de cada tipo: ' + faltan.join(', ') + ' (una por tipo, escrita desde su sección de resumen.txt).'); process.exit(2); }
  const partes = TIPOS.map((t, i) => {
    const td = path.join(dir, 'tipos', t.clave);
    const M = JSON.parse(fs.readFileSync(path.join(td, 'metricas.json'), 'utf8')), N = JSON.parse(fs.readFileSync(path.join(td, 'narrativa.json'), 'utf8'));
    const r = renderTipo(M, N, MINI, TIPOS.length > 1 ? `t${i}-` : '');
    reportar(`[${t.nombre}] `, r);
    fs.writeFileSync(path.join(td, 'bitacora.txt'), r.monday);
    return { t, M, N, r, td };
  });
  const errores = partes.reduce((s, p) => s + p.r.errores.length, 0);
  if (errores && !BORRADOR) { console.error(NO_GENERO); process.exit(2); }
  fs.writeFileSync(path.join(dir, 'bitacora.txt'), partes.map(p => `${'='.repeat(50)}\n${p.t.nombre.toUpperCase()}\n${'='.repeat(50)}\n${p.r.monday}`).join('\n\n'));
  const M0 = partes[0].M;
  const out = path.join(dir, `analisis-${(M0.meta.cliente || 'cuenta').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${M0.meta.fecha}.html`);
  const minis = partes.reduce((s, p) => s + p.r.miniaturas, 0);
  if (partes.length === 1) escribir(out, partes[0].r.html, minis, errores);
  else {
    const h0 = partes[0].r.html, ent = (h, a, b) => h.slice(h.indexOf(a), h.indexOf(b));
    const css = partes.slice(1).map(p => { const h = p.r.html; return h.slice(h.indexOf('<style>') + 8, h.indexOf('</style>')).split('\n').filter(l => /^\.t\d+-m\d+\{/.test(l)).join('\n'); }).filter(Boolean).join('\n');
    const cssTipos = `.tipos{display:flex;flex-wrap:wrap;gap:8px;padding:0 48px 22px;background:#232323}.tipos button{font:inherit;font-size:13.5px;font-weight:600;border:1px solid #5c5a55;background:none;color:#fff;border-radius:12px;padding:7px 14px;cursor:pointer;text-align:left}.tipos button small{display:block;font-size:11.5px;font-weight:400;color:#c9c7c1}.tipos button[aria-selected=true]{background:var(--d);color:#232323;border-color:var(--d)}.tipos button[aria-selected=true] small{color:#232323}.tipo:not(.on){display:none}.tcab{padding:26px 48px 4px}.tcab .k{color:var(--g)}.tcab h2{font-size:25px}.tcab .st{background:var(--f);color:var(--t)}.tcab .st b{color:var(--t)}@media (max-width:820px){.tipos{padding:0 18px 18px}.tcab{padding:20px 16px 4px}}`;
    const cuerpo = partes.map((p, i) => `<div class="tipo${i ? '' : ' on'}" id="t${i}-raiz"><div class="tcab"><p class="k">Resultado: ${escH(p.t.nombre)} · ${p.t.conjuntos.length} conjunto(s) · ${Math.round(p.t.pct_30d * 100)}% del gasto de 30 días</p><h2>${escH(p.N.titulo)}</h2><div class="st">Estado sugerido: <b>${escH(p.N.estado_sugerido)}</b></div></div>\n${ent(p.r.html, '<nav class="bar">', '<footer class="ft">')}</div>\n`).join('');
    const tabs = `<div class="tipos" role="tablist" aria-label="Tipo de resultado">${partes.map((p, i) => `<button role="tab" data-t="t${i}-" aria-selected="${i === 0}">${escH(p.t.nombre)}<small>${p.t.conjuntos.length} conjunto(s) · ${Math.round(p.t.pct_30d * 100)}% del gasto</small></button>`).join('')}</div>`;
    const cab = `<header class="hd"><div class="logo" role="img" aria-label="Muta Digital"></div>
<p class="k">Revisión semanal de cuenta · Meta Ads · Borrador para validar</p>
<h1>${escH(M0.meta.cliente || 'Cuenta')}: un análisis por tipo de resultado</h1>
<p>Análisis del ${fechaH(M0.meta.fecha)} · semana móvil ${fechaH(M0.meta.ventanas.S4[0])} a ${fechaH(M0.meta.corte)} · cada conjunto se mide con el resultado de su objetivo y se compara solo con los de su mismo tipo</p></header>
${tabs}`;
    const scripts = partes.map(p => '{' + p.r.html.split('<script>')[1].split('</script>')[0] + '}').join('\n');
    const tabJs = `document.querySelectorAll('.tipos button').forEach(b=>b.onclick=()=>{document.querySelectorAll('.tipos button').forEach(x=>x.setAttribute('aria-selected',x===b));document.querySelectorAll('.tipo').forEach(t=>t.classList.toggle('on',t.id===b.dataset.t+'raiz'));window.scrollTo(0,0)});`;
    let html = h0.replace(/<title>[^<]*<\/title>/, `<title>${escH(M0.meta.cliente || 'Cuenta')} · Análisis ${fechaH(M0.meta.fecha)}</title>`)
      .replace('@media (max-width:820px)', (css ? css + '\n' : '') + cssTipos + '\n@media (max-width:820px)')
      .replace(/<div class="borr">[^<]*<\/div>/, '');
    const a = html.indexOf('<header class="hd">'), b = html.indexOf('<footer class="ft">');
    html = html.slice(0, a) + (errores ? `<div class="borr">BORRADOR: la narrativa tiene ${errores} error(es) de validación</div>\n` : '') + cab + '\n' + cuerpo + html.slice(b);
    html = html.slice(0, html.indexOf('<script>') + 8) + '\n' + scripts + '\n' + tabJs + '\n' + html.slice(html.indexOf('</script>'));
    escribir(out, html, minis, errores);
  }
}
