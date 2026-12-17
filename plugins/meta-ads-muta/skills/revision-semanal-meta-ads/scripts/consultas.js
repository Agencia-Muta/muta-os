#!/usr/bin/env node
/*
 * Lista las llamadas al conector oficial de Meta (herramienta ads_get_ad_entities) que necesita el análisis,
 * con las fechas ya calculadas.
 *
 *   node consultas.js <carpeta-del-analisis>
 *
 * Lee <carpeta>/config.json (cuenta, modo, fecha) y escribe <carpeta>/consultas.json.
 * Cada consulta trae `archivo`: la respuesta del conector se guarda TAL CUAL en <carpeta>/conector/<archivo>
 * y `node convertir.js <carpeta>` la pasa al formato de crudo/ que lee armar.js.
 */
const fs = require('fs'), path = require('path');
const { ventanas, M_CONECTOR, hoyAR } = require('./comun');
const dir = path.resolve(process.argv[2] || '.');
const cfgF = path.join(dir, 'config.json');
if (!fs.existsSync(cfgF)) { console.error(`No está ${cfgF}. Copiá references/config-ejemplo.json y completá cliente y cuentas.`); process.exit(1); }
const cfg = JSON.parse(fs.readFileSync(cfgF, 'utf8'));
const fecha = cfg.fecha_analisis || hoyAR();
const { corte, W } = ventanas(fecha);
const modo = cfg.modo || 'ecommerce';
if (modo === 'leads' && !cfg.resultado) { console.error('En modo leads, config.resultado tiene que decir qué campo del conector es el resultado (por ejemplo "lead" o "results"; se valida con ads_get_field_context).'); process.exit(1); }
const cuenta = String(cfg.cuentas?.meta || '').replace(/^act_/, '');
if (!cuenta) { console.error('Falta config.cuentas.meta (ID numérico de la cuenta publicitaria).'); process.exit(1); }
// Se piden siempre las compras y "results" (el resultado de cada conjunto según su objetivo de optimización): con "results"
// cada conjunto se mide por su propio resultado y se compara con los de su mismo tipo. El campo del modo leads se sigue pidiendo
// para el conector Meta redes, que no trae "results".
const M = [...new Set([...M_CONECTOR.ecommerce, ...(modo === 'leads' ? [cfg.resultado] : []), 'results'])];
const ALCANCE = ['amount_spent', 'reach', 'frequency'];
const SET_INFO = ['id', 'name', 'campaign_id', 'campaign_name', 'optimization_goal', 'learning_stage_info', 'effective_status', 'daily_budget', 'lifetime_budget'];
const AD_INFO = ['id', 'name', 'adset_id', 'adset_name', 'campaign_id', 'objective', 'effective_status'];
// Retención de video y rankings de relevancia de Meta, por anuncio: dato para leer el anuncio y decidir qué iterar (no cambia estados).
// El conector no trae vistas de 3 segundos por anuncio (solo por conjunto) y las de 2 segundos continuos vuelven vacías: se usan los cuartiles.
const AD_VIDEO = ['impressions', 'video_play_actions', 'video_p25_watched_actions', 'video_p50_watched_actions', 'video_p75_watched_actions', 'video_p100_watched_actions', 'video_thruplay_watched_actions', 'video_avg_time_watched_actions', 'quality_ranking', 'engagement_rate_ranking', 'conversion_rate_ranking'];
const AD_ALCANCE = ['id', 'name', 'adset_id', 'adset_name', 'campaign_id', 'objective', 'creative_id', ...ALCANCE, ...AD_VIDEO];
const rango = ([since, until]) => ({ since, until });
const q = (archivo, level, fields, [since, until], extra = {}) => ({ archivo, herramienta: 'ads_get_ad_entities', ad_account_id: cuenta, level, fields, time_range: rango([since, until]), ...extra });

const C = [
  q('campanas.json', 'campaign', ['id', 'name', 'objective', 'effective_status', 'daily_budget', 'lifetime_budget'], [W.prev30[0], corte], { nota: 'Objetivo y presupuesto de cada campaña (si el presupuesto está en la campaña, CBO, el conjunto no lo trae).' }),
  q('conjuntos-diario.json', 'adset', [...SET_INFO, ...M], [W.prev30[0], corte], { time_increment: '1' }),
  ...['ult30', 'prev30', 'S4', 'S3'].map(w => q(`alcance-${w}.json`, 'adset', ['id', 'name', 'campaign_id', ...ALCANCE], W[w], { nota: 'Sin time_increment: el alcance no se puede sumar entre días.' })),
  q('alcance-cuenta.json', 'ad_account', ALCANCE, W.ult30),
  q('anuncios-diario.json', 'ad', [...AD_INFO, ...M], W.ult30, { time_increment: '1' }),
  q('anuncios-alcance.json', 'ad', AD_ALCANCE, W.ult30, { nota: 'Sin time_increment. Trae creative_id (de ahí salen las miniaturas), la retención de video y los rankings de relevancia.' }),
  q('segmentos-ult30.json', 'adset', ['id', 'name', 'campaign_id', 'optimization_goal', ...M, 'reach', 'frequency'], W.ult30, { breakdowns: ['user_segment_key'] }),
  q('segmentos-S4.json', 'adset', ['id', 'name', 'campaign_id', 'optimization_goal', ...M, 'reach', 'frequency'], W.S4, { breakdowns: ['user_segment_key'] }),
  q('conjuntos-config.json', 'adset', ['id', 'name', 'campaign_id', 'destination_type', 'targeting'], [W.prev30[0], corte], { filtering: [{ field: 'adset.amount_spent', operator: 'GREATER_THAN', value: ['0'] }], opcional: true, nota: 'Destino y segmentación de cada conjunto con gasto: a quién apunta según su configuración y si el resultado pasa por la web. Opcional: Meta redes no trae estos campos, así que si la cuenta va por Meta redes esta consulta se saltea.' }),
  q('anuncios-segmentos-ult30.json', 'ad', ['id', 'name', 'adset_id', 'adset_name', 'campaign_id', 'objective', 'amount_spent'], W.ult30, { breakdowns: ['user_segment_key'], nota: 'Para saber a qué público le gasta cada anuncio.' }),
  // Control del copiado: totales de 30 días por conjunto. convertir.js los compara con la suma de las filas diarias.
  q('totales-conjuntos-ult30.json', 'adset', ['id', 'name', 'campaign_id', 'amount_spent', 'impressions', ...(modo === 'leads' ? [cfg.resultado] : ['omni_purchase', 'omni_purchase_values'])], W.ult30, { control: true, nota: 'Sin time_increment. Control del copiado: convertir.js compara la suma diaria de cada conjunto contra este total.' })
];
// GA4 (herramienta run_report del conector de Google Analytics): ventas o resultado del sitio por fuente y medio, para cruzar con Meta.
// Sin propiedad en config.cuentas.ga4 el cruce se saltea y el resumen lo dice. Solo lectura.
const prop = String(cfg.cuentas?.ga4 || '').replace(/^properties\//, '');
let GA = null, avisoGA = null;
if (!prop) avisoGA = 'Sin propiedad de GA4 en config.cuentas.ga4: el cruce con GA4 se saltea (el resumen lo va a decir).';
else if (modo === 'leads' && !cfg.ga4_evento) avisoGA = 'En modo leads hace falta config.ga4_evento (el evento clave de lead en GA4, por ejemplo "generate_lead"): sin él el cruce con GA4 se saltea.';
else {
  const mets = modo === 'leads' ? [`keyEvents:${cfg.ga4_evento}`] : ['transactions', 'purchaseRevenue'];
  const filtro = { filter: { field_name: mets[0], numeric_filter: { operation: 4, value: { int64_value: '0' } } } };
  const rep = (archivo, dimensions, [since, until], nota) => ({ archivo, herramienta: 'run_report', property_id: prop, date_ranges: [{ start_date: since, end_date: until }], dimensions, metrics: mets, metric_filter: filtro, limit: 10000, nota });
  GA = { propiedad: prop, modo, evento: modo === 'leads' ? cfg.ga4_evento : 'purchase', reportes: [
    rep('ga4-diario.json', ['date', 'sessionSource', 'sessionMedium'], [W.prev30[0], corte], 'Por día, para los 30 días de análisis y los 30 anteriores (la brecha y su tendencia).'),
    rep('ga4-detalle.json', ['sessionSource', 'sessionMedium', 'sessionCampaignName', 'sessionManualAdContent'], W.ult30, 'Detalle por campaña y anuncio de las UTM, 30 días.')
  ] };
}
fs.mkdirSync(path.join(dir, 'conector'), { recursive: true });
fs.mkdirSync(path.join(dir, 'crudo'), { recursive: true });
fs.writeFileSync(path.join(dir, 'consultas.json'), JSON.stringify({ fecha_analisis: fecha, corte, ventanas: W, fuente: 'conector-meta', consultas: C, ga4: GA }, null, 1));
console.log(`Análisis del ${fecha} (corte ${corte}). Semana 4: ${W.S4.join(' a ')} · 30 días: ${W.ult30.join(' a ')}`);
console.log(`${C.length} llamadas al conector de Meta (consultas.json). Cuenta ${cuenta}. La moneda sale de la unidad de los importes (amount_spent.unit).`);
console.log('REGLAS: (1) las llamadas van SIEMPRE DE A UNA, esperando cada respuesta: nunca en paralelo. (2) Antes de pedir un campo que no hayas usado, validarlo con ads_get_field_context. (3) Solo lectura.');
console.log(`Para cada una: ads_get_ad_entities con ad_account_id, level, fields, time_range (más breakdowns y time_increment si los trae) y guardar la respuesta SIN tocar en ${path.join(dir, 'conector')}/<archivo>.`);
console.log('Si la respuesta trae pagination.next_cursor: repetir la llamada con cursor y los mismos parámetros, y guardar cada página siguiente como <archivo sin .json>-p2.json, -p3.json...');
console.log('Si la respuesta quedó en un archivo del sistema: node guardar.js "<esa ruta>" "<carpeta>/conector/<archivo>".');
C.forEach((c, i) => console.log(`${String(i + 1).padStart(2)}. ${c.archivo.padEnd(32)} ${c.level.padEnd(10)} ${c.time_range.since} a ${c.time_range.until}${c.time_increment ? ' · time_increment ' + c.time_increment : ''}${c.breakdowns ? ' · breakdowns ' + c.breakdowns.join(',') : ''}`));
console.log('Miniaturas: con anuncios-alcance.json ya guardado, node miniaturas.js <carpeta> --ids imprime los creative_id en tandas de 100; por cada tanda, ads_get_creatives (creative_ids, fields ["id","thumbnail_url"]) y guardar la respuesta como conector/creativos-t1.json, -t2.json... Sin eso el informe sale sin imágenes.');
if (GA) {
  console.log(`GA4 (propiedad ${GA.propiedad}, ${modo === 'leads' ? 'evento ' + GA.evento : 'compras e ingresos'}): ${GA.reportes.length} reportes con run_report del conector de Google Analytics; guardar cada respuesta tal cual en ${path.join(dir, 'conector')}/<archivo>. Si row_count supera las filas devueltas, repetir con offset y guardar la página siguiente como <archivo sin .json>-p2.json.`);
  GA.reportes.forEach((r, i) => console.log(`  G${i + 1}. ${r.archivo.padEnd(18)} ${r.dimensions.join(',')} · ${r.date_ranges[0].start_date} a ${r.date_ranges[0].end_date}`));
} else console.log('AVISO GA4: ' + avisoGA);
console.log('Si el conector oficial no lee la cuenta (error de acceso o respuesta vacía): las mismas consultas, con los mismos parámetros, van por anuncios_consultar del conector Meta redes, y las miniaturas por anuncios_miniaturas (creative_ids). Se guarda igual. Una sola fuente por análisis.');
console.log('Después: node convertir.js <carpeta> y node armar.js <carpeta>.');
