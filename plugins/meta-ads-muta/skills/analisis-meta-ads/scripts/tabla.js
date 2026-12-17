#!/usr/bin/env node
/*
 * Arma la tabla del análisis a partir de una respuesta del conector de Meta guardada tal cual
 * (ads_get_ad_entities del conector oficial o anuncios_consultar de Meta redes; mismas columnas).
 * Calcula los costos y tasas con los totales, nunca promediando promedios.
 *
 *   node tabla.js <respuesta.json> [--anterior <respuesta.json>] [--resultado <campo>] [--hasta AAAA-MM-DD] [--tendencia]
 * - --hasta: último día del período, para contar los días que lleva circulando cada anuncio (created_time).
 * - --funcion <id>=frio,<id>=tibio,...: por cada tipo de resultado, totales por función (el segmento) y, para cada fila que pesa
 *   30% o más de su segmento, los del resto sin ella. Son la vara relativa del anuncio: la consulta tiene que traer todo el segmento.
 *
 * - Las páginas siguientes se leen solas si están al lado: <archivo>-p2.json, -p3.json...
 * - Con la columna Resultados (results) separa una tabla por tipo de resultado: nunca mezcla compras con mensajes.
 *   Sin ella (Meta redes), usa --resultado (por ejemplo lead) o, si no, las compras. Con varios objetivos en la cuenta:
 *   --resultado OFFSITE_CONVERSIONS=lead,PROFILE_VISIT=link_click (un campo por optimization_goal; pedir ese campo en la consulta).
 * - --anterior: la misma consulta del período anterior; suma la variación del costo por resultado y del gasto.
 * - --tendencia: la respuesta viene con time_increment; muestra el total por fila y una línea por fecha de la cuenta.
 */
const fs = require('fs');
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const archivo = args.find((a, i) => !a.startsWith('--') && !['--anterior', '--resultado', '--hasta', '--funcion'].includes(args[i - 1]));
if (!archivo) { console.error('Uso: node tabla.js <respuesta.json> [--anterior <respuesta.json>] [--resultado <campo>] [--tendencia]'); process.exit(1); }
const CAMPO_RES = opt('--resultado'), TENDENCIA = args.includes('--tendencia'), HASTA = opt('--hasta');
// --funcion <id de conjunto>=frio,<id>=tibio...: arma el segmento (mismo tipo de resultado y misma función) para la vara de cada anuncio.
const FUNC = Object.fromEntries((opt('--funcion') || '').split(',').filter(x => x.includes('=')).map(x => x.split('=').map(s => s.trim())));
// --resultado OBJETIVO=campo,OBJETIVO=campo: un campo de resultado por objetivo de optimización (Meta redes, cuentas con varios objetivos).
const POR_OBJETIVO = Object.fromEntries((CAMPO_RES || '').split(',').filter(x => x.includes('=')).map(x => x.split('=').map(s => s.trim())));

function desenvolver(j) {
  if (j && !Array.isArray(j) && typeof j.result === 'string' && Object.keys(j).length === 1) {
    const t = j.result.trim();
    if (!/^[\[{]/.test(t)) throw new Error(`la consulta devolvió un aviso en vez de datos: ${t.slice(0, 200)}`);
    return JSON.parse(t);
  }
  return j;
}
function leer(ruta) {
  const paginas = [ruta], base = ruta.replace(/\.json$/, '');
  for (let n = 2; fs.existsSync(`${base}-p${n}.json`); n++) paginas.push(`${base}-p${n}.json`);
  const filas = []; let cursor = null;
  for (const p of paginas) {
    const t = fs.readFileSync(p, 'utf8').trim();
    if (/^Error/i.test(t)) throw new Error(`${p}: la consulta devolvió un error`);
    let j = desenvolver(JSON.parse(t));
    cursor = j?.pagination?.next_cursor || null;
    let l = Array.isArray(j) ? j : (j.ad_entities ?? j.data ?? []);
    if (typeof l === 'string') l = JSON.parse(l);
    filas.push(...l);
  }
  if (cursor) console.log(`AVISO: la última página trae next_cursor: faltan filas. Pedir la página siguiente y guardarla como ${base.split('/').pop()}-p${paginas.length + 1}.json`);
  return filas;
}
const n = v => v == null || v === '' ? 0 : typeof v === 'object' ? (Array.isArray(v) ? n(v[0]?.value ?? v[0]) : n(v.value)) : +v || 0;
function resultado(e) {
  if (CAMPO_RES && !CAMPO_RES.includes('=')) return { tipo: CAMPO_RES, n: n(e[CAMPO_RES]) };
  if (CAMPO_RES) {
    const g = e.optimization_goal || 'sin objetivo', campo = POR_OBJETIVO[g];
    return campo ? { tipo: `${g} · ${campo}`, n: n(e[campo]) } : { tipo: `${g} · sin resultado elegido`, n: 0 };
  }
  let r = e.results;
  if (typeof r === 'string') { try { r = JSON.parse(r); } catch (_) { r = null; } }
  if (Array.isArray(r)) r = r[0];
  if (r && typeof r === 'object') {
    const vs = Array.isArray(r.values) ? r.values : null;
    const v = vs ? (vs.find(x => (x.attribution_windows || []).includes('default')) || vs[0])?.value : r.value;
    return { tipo: r.indicator || 'sin_indicador', n: +v || 0 };
  }
  if ('results' in e) return { tipo: 'sin_resultado', n: 0 };
  return { tipo: 'omni_purchase', n: n(e.omni_purchase) };
}
const SUMA = ['amount_spent', 'impressions', 'link_click', 'outbound_clicks', 'omni_add_to_cart', 'omni_initiated_checkout', 'omni_purchase', 'omni_purchase_values',
  'video_play_actions', 'video_p25_watched_actions', 'video_p50_watched_actions', 'video_p100_watched_actions', '3_second_video_plays', 'lead', 'onsite_conversion_lead_grouped'];

function agrupar(filas) {
  const g = new Map();
  for (const e of filas) {
    const id = e.id ?? e.name ?? 'cuenta';
    const r = resultado(e);
    const k = `${r.tipo}|${id}`;
    if (!g.has(k)) g.set(k, { id, tipo: r.tipo, nombre: e.name || id, padre: e.adset_name || e.campaign_name || '', padre_id: e.adset_id || e.campaign_id || '', res: 0, dias: new Set(), filas: 0, s: {}, reach: null, freq: null, otros: e });
    const a = g.get(k);
    a.res += r.n; a.filas++;
    if (e.date_start) a.dias.add(e.date_start);
    SUMA.forEach(c => { a.s[c] = (a.s[c] || 0) + n(e[c]); });
    a.reach = n(e.reach) || null; a.freq = n(e.frequency) || null; a.otros = e;
  }
  // Alcance y frecuencia no se suman entre días: con varias filas por id quedan vacíos.
  for (const a of g.values()) if (a.filas > 1) { a.reach = null; a.freq = null; }
  return [...g.values()];
}
const f0 = x => x == null || !isFinite(x) ? '-' : Math.round(x).toLocaleString('es-AR');
const f2 = x => x == null || !isFinite(x) ? '-' : x.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pc = x => x == null || !isFinite(x) ? '-' : (x * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + '%';
const div = (a, b) => b ? a / b : null;
const RK = { ABOVE_AVERAGE: '+', AVERAGE: '=', UNKNOWN: '?' };
const rk = v => !v ? '' : RK[v] || (String(v).startsWith('BELOW') ? '-' : '?');
const corto = s => String(s).length > 48 ? String(s).slice(0, 47) + '…' : String(s);

function metricas(a) {
  const s = a.s, spend = s.amount_spent;
  return {
    spend, res: a.res, cpr: div(spend, a.res), compras: s.omni_purchase, roas: div(s.omni_purchase_values, spend),
    ticket: div(s.omni_purchase_values, s.omni_purchase), ctr: div(s.link_click, s.impressions), cpc: div(spend, s.link_click),
    cpm: div(spend * 1000, s.impressions), c_atc: div(spend, s.omni_add_to_cart), c_ic: div(spend, s.omni_initiated_checkout),
    freq: a.freq, hook3: div(s['3_second_video_plays'], s.impressions), gancho: div(s.video_p25_watched_actions, s.video_play_actions),
    desarrollo: div(s.video_p100_watched_actions, s.video_p25_watched_actions), t: n(a.otros.video_avg_time_watched_actions) || null,
    plays: s.video_play_actions, impr: s.impressions
  };
}
const mediana = l => { const v = l.filter(x => x != null && isFinite(x)).sort((a, b) => a - b); if (!v.length) return null; const k = Math.floor(v.length / 2); return v.length % 2 ? v[k] : (v[k - 1] + v[k]) / 2; };

const filas = leer(archivo);
if (!filas.length) { console.log('La respuesta no trae filas.'); process.exit(0); }
const grupos = agrupar(filas);
const gPrev = opt('--anterior') ? agrupar(leer(opt('--anterior'))) : null;
const prev = gPrev ? new Map(gPrev.map(a => [`${a.tipo}|${a.id}`, metricas(a)])) : null;
const sumar = l => metricas(l.reduce((acc, a) => { SUMA.forEach(c => acc.s[c] = (acc.s[c] || 0) + (a.s[c] || 0)); acc.res += a.res; return acc; }, { s: {}, res: 0, otros: {}, freq: null }));
const moneda = (filas.find(e => e.amount_spent && typeof e.amount_spent === 'object')?.amount_spent?.unit) || '';
const hayVideo = grupos.some(a => a.s.video_play_actions > 0);
const hay3s = grupos.some(a => a.s['3_second_video_plays'] > 0), hayRk = filas.some(e => e.quality_ranking);
const tiene = Object.fromEntries(['link_click', 'results', 'onsite_conversion_lead_grouped'].map(c => [c, filas.some(e => e[c] != null)]));
if (!tiene.results && !CAMPO_RES) console.log('AVISO: la respuesta no trae la columna Resultados (results). Se toman las compras como resultado: si la cuenta tiene conjuntos con otro objetivo, pedir results (conector oficial) o correr una tabla por objetivo con --resultado <campo> (Meta redes).');
const rangos = [...new Set(filas.map(e => e.date_start && `${e.date_start}..${e.date_stop}`).filter(Boolean))];
console.log(`Moneda ${moneda || 'sin dato'} · ${filas.length} filas${rangos.length === 1 ? ' · ' + rangos[0] : ''}`);

const tipos = [...new Set(grupos.map(a => a.tipo))];
const totalCuenta = grupos.reduce((t, a) => t + a.s.amount_spent, 0);
for (const tipo of tipos) {
  const l = grupos.filter(a => a.tipo === tipo).map(a => ({ a, m: metricas(a) })).sort((x, y) => y.m.spend - x.m.spend);
  const T = metricas(l.reduce((acc, { a }) => { SUMA.forEach(c => acc.s[c] = (acc.s[c] || 0) + a.s[c]); acc.res += a.res; return acc; }, { s: {}, res: 0, otros: {}, freq: null }));
  const hayCompras = l.some(({ a }) => a.s.omni_purchase > 0) || /purchase/i.test(tipo);
  const porPadre = {}, porPadreV = {}; l.forEach(({ a, m }) => { porPadre[a.padre_id] = (porPadre[a.padre_id] || 0) + m.spend; porPadreV[a.padre_id] = (porPadreV[a.padre_id] || 0) + (hayCompras ? a.s.omni_purchase_values : a.res); });
  const medG = mediana(l.filter(x => x.m.plays >= 100).map(x => x.m.gancho)), medD = mediana(l.filter(x => x.m.plays >= 100).map(x => x.m.desarrollo));
  console.log(`\n== Resultado: ${tipo} · ${l.length} filas · gasto ${f2(T.spend)} (${pc(T.spend / totalCuenta)} de la consulta) · ${f0(T.res)} resultados · costo por resultado ${f2(T.cpr)}${/purchase/i.test(tipo) || T.compras ? ` · ROAS ${f2(T.roas)}` : ''}`);
  if (gPrev) { const P = gPrev.filter(a => a.tipo === tipo); if (P.length) { const Tp = sumar(P); console.log(`   Contra el período anterior: gasto ${pc(Tp.spend ? T.spend / Tp.spend - 1 : null)} · resultados ${pc(Tp.res ? T.res / Tp.res - 1 : null)} · costo por resultado ${pc(Tp.cpr && T.cpr ? T.cpr / Tp.cpr - 1 : null)}${hayCompras ? ` · ROAS ${pc(Tp.roas && T.roas ? T.roas / Tp.roas - 1 : null)}` : ''} (antes: gasto ${f2(Tp.spend)}, ${f0(Tp.res)} resultados, costo ${f2(Tp.cpr)}${hayCompras ? `, ROAS ${f2(Tp.roas)}` : ''})`); } else console.log('   Contra el período anterior: este tipo no existía'); }
  if (Object.keys(FUNC).length) {
    const fn = a => FUNC[a.padre_id] || FUNC[a.id] || 'sin función';
    const seg = {}; l.forEach(({ a }) => (seg[fn(a)] ||= []).push(a));
    const lin = (m) => `gasto ${f2(m.spend)} · ${f0(m.res)} resultados · CPA ${f2(m.cpr)}${hayCompras ? ` · ROAS ${f2(m.roas)} · ticket ${f2(m.ticket)} · c/ATC ${f2(m.c_atc)} · c/IC ${f2(m.c_ic)}` : ''} · CPC ${f2(m.cpc)} · CTR ${pc(m.ctr)}`;
    for (const [fnn, as] of Object.entries(seg)) {
      const S = sumar(as); console.log(`   Segmento ${fnn}: ${lin(S)}`);
      as.filter(a => S.spend && a.s.amount_spent / S.spend >= 0.3 && as.length > 1).forEach(a => console.log(`     Resto de ${fnn} sin "${corto(a.nombre)}" (${pc(a.s.amount_spent / S.spend)} del segmento): ${lin(sumar(as.filter(x => x !== a)))}`));
    }
  }
  if (hayVideo && medG != null) console.log(`   Mediana de los videos de este tipo: gancho (25%/reprod.) ${pc(medG)} · desarrollo (final/25%) ${pc(medD)}`);
  const cab = ['nombre', 'id', 'gasto', '%padre', hayCompras ? '%fact' : '%res', 'res', 'c/res', ...(hayCompras ? ['compras', 'ROAS', 'ticket', 'c/ATC', 'c/IC'] : []), 'CTR', 'CPC', 'CPM', 'frec',
    ...(hay3s ? ['hook3s'] : []), ...(hayVideo ? ['gancho', 'desarr', 't̄'] : []), ...(hayRk ? ['Q/E/C'] : []), ...(prev ? ['Δc/res', 'Δgasto'] : [])];
  console.log(cab.join(' | '));
  for (const { a, m } of l) {
    const p = prev?.get(`${a.tipo}|${a.id}`);
    const o = a.otros;
    console.log([corto(a.nombre), a.id, f2(m.spend), a.padre_id ? pc(m.spend / porPadre[a.padre_id]) : '-', a.padre_id && porPadreV[a.padre_id] ? pc((hayCompras ? a.s.omni_purchase_values : a.res) / porPadreV[a.padre_id]) : '-', f0(m.res), f2(m.cpr),
      ...(hayCompras ? [f0(m.compras), f2(m.roas), f2(m.ticket), f2(m.c_atc), f2(m.c_ic)] : []), tiene.link_click ? pc(m.ctr) : '-', tiene.link_click ? f2(m.cpc) : '-', f2(m.cpm), f2(m.freq),
      ...(hay3s ? [pc(m.hook3)] : []), ...(hayVideo ? (m.plays ? [pc(m.gancho), pc(m.desarrollo), m.t ? m.t + 's' : '-'] : ['-', '-', '-']) : []),
      ...(hayRk ? [`${rk(o.quality_ranking)}${rk(o.engagement_rate_ranking)}${rk(o.conversion_rate_ranking)}`] : []),
      ...(prev ? [p && p.cpr && m.cpr ? pc(m.cpr / p.cpr - 1) : '-', p && p.spend ? pc(m.spend / p.spend - 1) : 'nuevo'] : [])].join(' | '));
    const chat = a.s.onsite_conversion_lead_grouped, split = tiene.onsite_conversion_lead_grouped && a.s.lead ? `clientes potenciales: chat ${f0(chat)} · web ${f0(a.s.lead - chat)}` : '';
    const fin = HASTA || o.date_stop || a.otros.date_stop, dias = o.created_time ? Math.floor((new Date((fin || new Date().toISOString().slice(0, 10)) + 'T23:59:59') - new Date(o.created_time)) / 864e5) : null;
    const circ = dias != null ? `${dias} días circulando${fin ? '' : ' (hasta hoy: pasar --hasta)'}` : '';
    if (o.effective_status || o.optimization_goal || o.learning_stage_info || split || circ) {
      const ls = { LEARNING: 'en aprendizaje', FAIL: 'aprendizaje limitado', SUCCESS: 'salió del aprendizaje' }[o.learning_stage_info?.status] || '';
      const pres = n(o.daily_budget) ? `diario ${f2(n(o.daily_budget))}` : n(o.lifetime_budget) ? `total ${f2(n(o.lifetime_budget))}` : '';
      console.log(`     ${[o.effective_status, o.optimization_goal, ls, pres, circ, split].filter(Boolean).join(' · ')}`);
    }
  }
}
if (TENDENCIA) {
  const porDia = {};
  filas.forEach(e => { const d = e.date_start; if (!d) return; const x = porDia[d] ||= { spend: 0, res: 0, impr: 0, link: 0 }; x.spend += n(e.amount_spent); x.res += resultado(e).n; x.impr += n(e.impressions); x.link += n(e.link_click); });
  console.log('\n== Tendencia (todas las filas sumadas; con varios tipos de resultado, mirar cada tipo por separado)\nfecha | gasto | res | c/res | CTR | CPM');
  Object.keys(porDia).sort().forEach(d => { const x = porDia[d]; console.log([d, f2(x.spend), f0(x.res), f2(div(x.spend, x.res)), pc(div(x.link, x.impr)), f2(div(x.spend * 1000, x.impr))].join(' | ')); });
}
