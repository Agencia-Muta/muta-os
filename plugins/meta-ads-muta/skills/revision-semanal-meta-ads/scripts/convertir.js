#!/usr/bin/env node
/*
 * Pasa las respuestas del conector de Meta (conector/*.json, guardadas tal cual) al formato de tablas de crudo/
 * que lee armar.js, y escribe además crudo/conjuntos-info.json (objetivo de optimización y estado de aprendizaje
 * de cada conjunto).
 *
 *   node convertir.js <carpeta-del-analisis>
 *
 * Está armado en dos capas: LECTORES (una por fuente, devuelve filas normalizadas) y ESCRITORES (filas normalizadas
 * a crudo/). Para sumar otra fuente (por ejemplo la exportación del Administrador) se escribe otro lector que
 * devuelva las mismas filas; los escritores no cambian.
 */
const fs = require('fs'), path = require('path');
const { leerConector, desenvolver, leerGA4, fechaGA, numC, compras, tieneCompra, dinero, resultadoDe, tipoDeIndicador, correrTipo } = require('./comun');
const dir = path.resolve(process.argv[2] || '.');
const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
const Q = JSON.parse(fs.readFileSync(path.join(dir, 'consultas.json'), 'utf8'));
const modo = cfg.modo || 'ecommerce';
// En la carpeta de un tipo (tipos/<clave>/, la arma convertir.js en la carpeta del análisis) las respuestas se leen de la carpeta del análisis.
const TIPO = cfg._tipo || null;
const RES = modo === 'leads' && cfg.resultado === 'results';
const carpetaFuente = TIPO ? path.resolve(dir, TIPO.conector) : path.join(dir, 'conector'), carpetaCrudo = path.join(dir, 'crudo');
fs.mkdirSync(carpetaCrudo, { recursive: true });

// ---------- lector: conector oficial de Meta ----------
// Fila normalizada: { fecha, id, nombre, set_id, set, camp_id, camp, objetivo, goal, aprendizaje, segmento, m: [métricas en el orden de armar.js], reach, freq }
const LECTORES = {
  conector(archivo) {
    return leerConector(path.join(carpetaFuente, archivo)).map(e => {
      const spend = numC(e.amount_spent);
      const c = compras(e);
      const res = resultadoDe(e);
      const m = modo === 'leads'
        ? [spend, numC(e.impressions), numC(e.link_click), numC(e.outbound_clicks), RES ? res.n : numC(e[cfg.resultado])]
        : [spend, numC(e.impressions), numC(e.link_click), numC(e.outbound_clicks), numC(e.omni_add_to_cart), numC(e.omni_initiated_checkout), c.pur, c.val];
      const esAd = e.adset_id != null;
      const L = e.learning_stage_info;
      return {
        fecha: e.date_start || null, id: e.id, nombre: e.name,
        set_id: esAd ? e.adset_id : e.id, set: esAd ? e.adset_name : e.name,
        camp_id: e.campaign_id ?? null, camp: e.campaign_name ?? null, objetivo: e.objective ?? null, goal: e.optimization_goal ?? null,
        aprendizaje: L ? { status: L.status ?? null, conversiones: L.conversions ?? null } : null,
        efectivo: e.effective_status ?? null, creativo: e.creative_id ?? null,
        segmento: e.user_segment_key ?? null, m, reach: numC(e.reach), freq: numC(e.frequency),
        moneda: e.amount_spent && typeof e.amount_spent === 'object' ? (e.amount_spent.unit || null) : null,
        presu_dia: dinero(e.daily_budget, 'daily_budget'), presu_vit: dinero(e.lifetime_budget, 'lifetime_budget'),
        video: ('video_play_actions' in e || 'quality_ranking' in e) ? { plays: numC(e.video_play_actions), p25: e.video_p25_watched_actions == null ? null : numC(e.video_p25_watched_actions), p50: e.video_p50_watched_actions == null ? null : numC(e.video_p50_watched_actions), p75: e.video_p75_watched_actions == null ? null : numC(e.video_p75_watched_actions), p100: e.video_p100_watched_actions == null ? null : numC(e.video_p100_watched_actions), thru: e.video_thruplay_watched_actions == null ? null : numC(e.video_thruplay_watched_actions), seg: e.video_avg_time_watched_actions == null ? null : numC(e.video_avg_time_watched_actions), rk: { calidad: e.quality_ranking ?? null, interaccion: e.engagement_rate_ranking ?? null, conversion: e.conversion_rate_ranking ?? null } } : null,
        indicador: res.indicador,
        tiene_resultado: modo === 'leads' ? (RES ? res.indicador != null : e[cfg.resultado] !== undefined) : tieneCompra(e), campos: Object.keys(e)
      };
    });
  }
};
const leer = archivo => LECTORES.conector(archivo);
// Reemplazo de un conjunto que no cerró contra los totales: conector/reemplazo-<consulta>-<ID del conjunto>.json trae sus filas
// pedidas de nuevo (filtrando por su ID); las filas de ese conjunto en la respuesta original se descartan.
const conReemplazo = archivo => {
  const pre = 'reemplazo-' + archivo.replace(/\.json$/, '') + '-';
  const extra = fs.readdirSync(carpetaFuente).filter(f => f.startsWith(pre) && /-\d+\.json$/.test(f));
  if (!extra.length) return leer(archivo);
  const ids = new Set(extra.map(f => f.slice(pre.length, -5)));
  console.log(`Reemplazo en ${archivo}: filas de ${[...ids].join(', ')} tomadas de ${extra.join(', ')}.`);
  return [...leer(archivo).filter(r => !ids.has(String(r.set_id))), ...extra.flatMap(f => leer(f))];
};

// ---------- escritores ----------
const g = (archivo, x) => fs.writeFileSync(path.join(carpetaCrudo, archivo), JSON.stringify(x));
const faltan = Q.consultas.filter(c => !c.opcional && !c.control).map(c => c.archivo).filter(f => !fs.existsSync(path.join(carpetaFuente, f)));
if (faltan.length) { console.error('Faltan respuestas del conector en conector/: ' + faltan.join(', ')); process.exit(1); }

const campanas = leer('campanas.json');
const objDe = {}, presuCamp = {}; campanas.forEach(c => { objDe[c.id] = c.objetivo; presuCamp[c.id] = { dia: c.presu_dia?.monto ?? null, vit: c.presu_vit?.monto ?? null }; });
const obj = r => r.objetivo ?? objDe[r.camp_id] ?? null;
const n = {};
// La clave de un conjunto es su ID: cada fila lleva al final { s: id del conjunto }. Los crudos viejos no la traen.
const conId = (r, fila) => [...fila, { s: r.set_id }];

const diario = conReemplazo('conjuntos-diario.json');
const adsD = conReemplazo('anuncios-diario.json');
// El conector no devolvió nada, o devolvió todo en cero: puede ser una cuenta sin acceso. Se frena antes de armar un informe vacío.
const gastoDe = rs => rs.reduce((t, r) => t + r.m[0], 0);
const sinDatos = !diario.length || !(gastoDe(diario) > 0) || !adsD.length || !(gastoDe(adsD) > 0);
if (sinDatos) { console.error(`El conector no devolvió datos de esta cuenta (conjuntos-diario: ${diario.length} filas, gasto ${gastoDe(diario)}; anuncios-diario: ${adsD.length} filas, gasto ${gastoDe(adsD)}): puede no tener acceso. Probá con anuncios_consultar del conector Meta redes (mismas consultas); si tampoco la lee, pedí la exportación del Administrador de anuncios.`); process.exit(1); }

// ---------- tipos de resultado ----------
// Si el conector trajo "results", cada conjunto va al tipo de su resultado (el de la columna Resultados de Meta) y cada tipo se
// analiza en su carpeta tipos/<clave>/ con su propia vara. Nada se excluye. Sin "results" (Meta redes) sigue el análisis de un solo resultado.
if (!TIPO) {
  const fTipos = path.join(dir, 'tipos.json');
  if (diario.some(r => r.indicador)) {
    const porSet = {};
    diario.slice().sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '')).forEach(r => {
      const s = porSet[r.set_id] ||= { id: String(r.set_id), goal: null, ind: null, g60: 0, g30: 0 };
      s.goal = r.goal || s.goal; if (r.indicador) s.ind = r.indicador; s.g60 += r.m[0];
      if (r.fecha && r.fecha >= Q.ventanas.ult30[0]) s.g30 += r.m[0];
    });
    const tipos = {};
    Object.values(porSet).filter(s => s.g60 > 0).forEach(s => {
      const t0 = s.ind ? tipoDeIndicador(s.ind) : { clave: 'objetivo-' + String(s.goal || 'desconocido').toLowerCase().replace(/[^a-z0-9]+/g, '-'), nombre: `Objetivo ${s.goal || 'desconocido'} (Meta no informó el resultado)`, modo: 'leads' };
      const t = tipos[t0.clave] ||= { ...t0, indicador: s.ind, conjuntos: [], gasto_60d: 0, gasto_30d: 0 };
      t.conjuntos.push(s.id); t.gasto_60d += s.g60; t.gasto_30d += s.g30;
    });
    const total30 = Object.values(tipos).reduce((x, t) => x + t.gasto_30d, 0) || 1;
    const lista = Object.values(tipos).map(t => ({ ...t, gasto_60d: Math.round(t.gasto_60d * 100) / 100, gasto_30d: Math.round(t.gasto_30d * 100) / 100, pct_30d: Math.round(t.gasto_30d / total30 * 1000) / 1000 })).sort((a, b) => b.gasto_30d - a.gasto_30d || b.gasto_60d - a.gasto_60d);
    fs.writeFileSync(fTipos, JSON.stringify(lista, null, 1));
    console.log(`Tipos de resultado (cada uno con su vara, en tipos/<clave>/): ${lista.map(t => `${t.nombre} [${t.clave}] ${t.conjuntos.length} conjunto(s), ${Math.round(t.pct_30d * 100)}% del gasto de 30 días`).join(' · ')}`);
    let mal = 0;
    lista.forEach(t => { const r = correrTipo(__filename, dir, t); if (r.code) mal = r.code; console.log(`· ${t.nombre}: ${r.out.trim().split('\n').join('\n  ')}`); });
    process.exit(mal);
  } else if (fs.existsSync(fTipos)) fs.rmSync(fTipos);
}

const avisosDatos = [];
const todas = [...diario, ...adsD];
if (TIPO) {
  // Dentro de un tipo no se frena por falta de resultados: un tipo sin resultados en 60 días es un dato del análisis.
  if (RES && !(todas.filter(r => TIPO.conjuntos.includes(String(r.set_id))).reduce((t, r) => t + r.m[4], 0) > 0)) avisosDatos.push(`Los conjuntos de ${TIPO.nombre} no registran resultados en el período.`);
} else if (modo === 'leads') {
  const campos = [...new Set(todas.flatMap(r => r.campos))].sort();
  if (!todas.some(r => r.tiene_resultado)) { console.error(`config.resultado ("${cfg.resultado}") no aparece en ninguna fila de las respuestas del conector. Campos que sí vinieron: ${campos.join(', ')}. Corregir config.resultado (validarlo con ads_get_field_context) y volver a pedir las consultas.`); process.exit(1); }
  if (!(todas.reduce((t, r) => t + r.m[4], 0) > 0)) { console.error(`Todos los resultados ("${cfg.resultado}") dan 0 con gasto ${gastoDe(diario)}: probablemente el campo está mal nombrado. Campos que sí vinieron: ${campos.join(', ')}.`); process.exit(1); }
} else {
  const campos = [...new Set(todas.flatMap(r => r.campos))].sort();
  if (!todas.some(r => r.tiene_resultado)) avisosDatos.push(`El conector no trajo ninguna acción de compra (omni_purchase, purchase ni fb_pixel_purchase) en una cuenta con gasto ${gastoDe(diario)}. Si la cuenta vende, el campo está mal o el pixel no registra: no tomar las podas como reales. Campos que vinieron: ${campos.join(', ')}.`);
  else if (!(todas.reduce((t, r) => t + r.m[6], 0) > 0)) avisosDatos.push(`Cero compras en 30 días con gasto ${gastoDe(diario)}: puede ser real o un problema del pixel o del campo. Revisar antes de podar.`);
}
const monedas = {}; todas.forEach(r => { if (r.moneda) monedas[r.moneda] = (monedas[r.moneda] || 0) + 1; });
const moneda = Object.entries(monedas).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
if (Object.keys(monedas).length > 1) avisosDatos.push(`El conector devolvió importes en más de una moneda (${Object.keys(monedas).join(', ')}): se usa ${moneda}.`);
if (cfg.moneda && moneda && cfg.moneda.toUpperCase() !== moneda.toUpperCase()) avisosDatos.push(`config.moneda dice ${cfg.moneda} pero el conector informa ${moneda}: se usa la del conector.`);
g('cuenta-info.json', { cuenta: String(cfg.cuentas?.meta || '').replace(/^act_/, ''), moneda, avisos: avisosDatos });

g('conjuntos-diario.json', diario.map(r => conId(r, [r.fecha, obj(r), r.camp, r.set, ...r.m])));
n.conjuntos_dia = diario.length;

// Información por conjunto: se toma la última fila del período (el estado de aprendizaje y el presupuesto de hoy).
const info = {};
diario.slice().sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '')).forEach(r => {
  const pc = presuCamp[r.camp_id] || {};
  info[r.set_id] = { id: r.set_id, nombre: r.set, campana_id: r.camp_id, campana: r.camp, objetivo: obj(r), optimization_goal: r.goal, aprendizaje_status: r.aprendizaje?.status ?? null, aprendizaje_conversiones: r.aprendizaje?.conversiones ?? null, estado: r.efectivo, ultimo_dia: r.fecha,
    presupuesto_conjunto_dia: r.presu_dia?.monto ?? null, presupuesto_conjunto_vitalicio: r.presu_vit?.monto ?? null, presupuesto_campana_dia: pc.dia ?? null, presupuesto_campana_vitalicio: pc.vit ?? null };
});
// Destino y segmentación (consulta opcional, solo el conector oficial): dato para leer el conjunto, no cambia ningún estado.
// "Apunta a" describe la configuración, no a quién le llegó: con el público Advantage+ activado, los públicos son una sugerencia.
if (fs.existsSync(path.join(carpetaFuente, 'conjuntos-config.json'))) {
  const similar = s => /^(público similar|publico similar|lookalike)\b/i.test(s || '');
  const lista = (xs, max = 3) => xs.slice(0, max).join(', ') + (xs.length > max ? ` y ${xs.length - max} más` : '');
  leerConector(path.join(carpetaFuente, 'conjuntos-config.json')).forEach(e => {
    const i = info[e.id]; if (!i) return;
    let t = e.targeting; if (typeof t === 'string') { try { t = JSON.parse(t); } catch (_) { t = null; } }
    i.destino = e.destination_type ?? null;
    if (!t || typeof t !== 'object') return;
    const inc = (t.custom_audiences || []).map(x => x.name).filter(Boolean), exc = (t.excluded_custom_audiences || []).map(x => x.name).filter(Boolean);
    const sim = inc.filter(similar), otros = inc.filter(x => !similar(x));
    const partes = [];
    if (!inc.length) partes.push('sin públicos personalizados');
    if (sim.length) partes.push(`${sim.length} público(s) similar(es)`);
    if (otros.length) partes.push(lista(otros));
    let txt = partes.join(' + ');
    if (exc.length) txt += ` · excluye ${lista(exc)}`;
    const adv = t.targeting_automation?.advantage_audience;
    if (adv === 1) txt += ' · público Advantage+ activado (los públicos son una sugerencia: Meta puede salir de ahí)';
    else if (adv === 0) txt += ' · público Advantage+ apagado';
    i.apunta = txt;
    // Lo mismo como dato, para que armar.js decida la función del conjunto con la configuración y no solo con el nombre.
    i.publicos = { incluye: otros, similares: sim.length, excluye: exc, advantage: adv ?? null };
  });
}
g('conjuntos-info.json', Object.values(info));
n.sin_goal = Object.values(info).filter(i => !i.optimization_goal).length;

['ult30', 'prev30', 'S4', 'S3'].forEach(w => g(`alcance-${w}.json`, leer(`alcance-${w}.json`).map(r => conId(r, [info[r.id]?.objetivo ?? obj(r), r.nombre, r.m[0], r.reach, r.freq]))));
const ac = leer('alcance-cuenta.json')[0];
g('alcance-cuenta.json', ac ? [['cuenta', ac.m[0], ac.reach, ac.freq]] : []);
n.anuncios_dia = adsD.length;
g('anuncios-diario.json', adsD.map(r => [r.fecha, obj(r), r.set, r.id, r.nombre, ...r.m, { s: r.set_id }]));
// La imagen sale de ads_get_creatives (thumbnail_url, guardado en conector/creativos-t*.json): creative_id del anuncio -> thumbnail_url.
// Sin esas respuestas el informe sale sin miniaturas (no rompe).
const thumbs = {};
fs.readdirSync(carpetaFuente).filter(f => /^creativos-t\d+\.json$/.test(f)).forEach(f => {
  let j; try { j = desenvolver(JSON.parse(fs.readFileSync(path.join(carpetaFuente, f), 'utf8'))); } catch (e) { console.error(`AVISO ${f} no es JSON (¿la consulta devolvió un error?): esas miniaturas se saltean.`); return; }
  if (!Array.isArray(j)) j = j.creatives ?? j.ad_creatives ?? j.data ?? [];
  if (typeof j === 'string') j = JSON.parse(j);
  (Array.isArray(j) ? j : []).forEach(c => { if (c?.id && c.thumbnail_url) thumbs[String(c.id)] = c.thumbnail_url; });
});
const adsAlc = leer('anuncios-alcance.json');
g('anuncios-info.json', adsAlc.map(r => [obj(r), r.set, r.id, r.nombre, (r.creativo && thumbs[String(r.creativo)]) || null, r.m[0], r.reach, r.freq, { s: r.set_id }]));
n.con_miniatura = adsAlc.filter(r => r.creativo && thumbs[String(r.creativo)]).length;
// Retención de video y rankings: opcionales. Una respuesta vieja sin esos campos deja la lista vacía y el informe sale sin ese dato.
const vids = adsAlc.filter(r => r.video).map(r => ({ id: r.id, impr: r.m[1], ...r.video }));
g('anuncios-video.json', vids);
n.con_video = vids.filter(v => v.plays > 0).length;
['ult30', 'S4'].forEach(w => g(`segmentos-${w}.json`, leer(`segmentos-${w}.json`).map(r => [info[r.id]?.objetivo ?? obj(r), r.nombre, r.segmento || 'unknown', ...r.m, r.reach, r.freq, { s: r.id }])));
g('anuncios-segmentos-ult30.json', leer('anuncios-segmentos-ult30.json').map(r => [obj(r), r.set, r.id, r.segmento || 'unknown', r.m[0], { s: r.set_id }]));

// GA4: respuestas de run_report guardadas tal cual en conector/ga4-*.json. Salen filas planas a crudo/.
if (Q.ga4) {
  const faltaGA = Q.ga4.reportes.map(r => r.archivo).filter(f => !fs.existsSync(path.join(carpetaFuente, f)));
  if (faltaGA.length) { console.error('Faltan respuestas de GA4 en conector/: ' + faltaGA.join(', ') + ' (o sacar config.cuentas.ga4 y volver a correr consultas.js para saltear el cruce)'); process.exit(1); }
  const [mO, mV] = modo === 'leads' ? [`keyEvents:${Q.ga4.evento}`, null] : ['transactions', 'purchaseRevenue'];
  const gaLeer = f => leerGA4(path.join(carpetaFuente, f));
  const diarioGA = gaLeer('ga4-diario.json');
  g('ga4-diario.json', diarioGA.map(r => [fechaGA(r.d.date), r.d.sessionSource, r.d.sessionMedium, r.m[mO] || 0, mV ? r.m[mV] || 0 : 0]));
  const detGA = gaLeer('ga4-detalle.json');
  g('ga4-detalle.json', detGA.map(r => [r.d.sessionSource, r.d.sessionMedium, r.d.sessionCampaignName, r.d.sessionManualAdContent, r.m[mO] || 0, mV ? r.m[mV] || 0 : 0]));
  g('ga4-info.json', { propiedad: Q.ga4.propiedad, evento: Q.ga4.evento, modo, moneda: diarioGA.moneda || null });
  n.ga4 = diarioGA.length;
}
const sinSeg = leer('segmentos-ult30.json').every(r => !r.segmento);
// Control del copiado contra los totales de 30 días por conjunto (verificar-totales.js). Si no cierra, no se sigue.
const VT = require('./verificar-totales'), vt = VT.verificar(dir);
if (vt.ok === null) g('cuenta-info.json', { cuenta: String(cfg.cuentas?.meta || '').replace(/^act_/, ''), moneda, avisos: [...avisosDatos, vt.aviso] });
console.log(`OK crudo/ desde conector/ · ${n.conjuntos_dia} filas conjunto-día · ${n.anuncios_dia} filas anuncio-día · ${Object.keys(info).length} conjuntos`);
console.log(`Miniaturas: ${n.con_miniatura}/${adsAlc.length} anuncios con imagen · ${n.con_video} con datos de video` + (n.con_miniatura ? '' : ' (sin conector/creativos-t*.json el informe sale sin imágenes)') + (Q.ga4 ? ` · GA4: ${n.ga4} filas diarias` : ' · sin GA4: el cruce se saltea'));
if (n.sin_goal) console.log(`AVISO: ${n.sin_goal} conjunto(s) sin optimization_goal: la función se propone por el nombre, como antes.`);
if (sinSeg) console.log('AVISO: el conector no devolvió user_segment_key: la función de los conjuntos y el rol de cada anuncio quedan sin el dato de público.');
console.log(VT.mensaje(vt));
if (vt.ok === false) process.exit(4);
