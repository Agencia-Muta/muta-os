#!/usr/bin/env node
/*
 * Motor de cálculo del análisis semanal de Meta Ads. Todo número del informe sale de acá; el texto solo los interpreta.
 *
 *   node calcular.js <carpeta-del-analisis>
 *
 * Lee datos.json y escribe metricas.json y resumen.txt (la hoja de números para escribir narrativa.json).
 */
const fs = require('fs'), path = require('path');
const { dia, sumar, montoTxt, decimalesMoneda, simboloMoneda, leerTipos, correrTipo } = require('./comun');
const dir = path.resolve(process.argv[2] || '.');
// Carpeta del análisis con tipos de resultado: se calcula cada tipo en tipos/<clave>/ y la hoja de números de esta carpeta
// junta las de todos, una sección por tipo. Cada tipo tiene su propia vara: nunca se comparan entre sí.
const TIPOS = leerTipos(dir);
if (TIPOS) {
  let codigo = 0; const hojas = [];
  TIPOS.forEach(t => {
    const r = correrTipo(__filename, dir, t);
    if (r.code) codigo = r.code;
    console.log(`· ${t.nombre} [tipos/${t.clave}]: ${r.out.trim()}`);
    const f = path.join(r.dir, 'resumen.txt');
    if (!r.code && fs.existsSync(f)) hojas.push(`${'='.repeat(70)}\nTIPO: ${t.nombre} [${t.clave}] · ${t.conjuntos.length} conjunto(s) · ${Math.round(t.pct_30d * 100)}% del gasto de 30 días de la cuenta\nnarrativa de este tipo: tipos/${t.clave}/narrativa.json\n${'='.repeat(70)}\n` + fs.readFileSync(f, 'utf8'));
  });
  const cab = ['TIPOS DE RESULTADO DE LA CUENTA (cada conjunto se mide con el resultado de su objetivo de optimización y se compara solo con los de su mismo tipo):',
    ...TIPOS.map(t => `  · ${t.nombre} [${t.clave}]: ${t.conjuntos.length} conjunto(s), ${Math.round(t.pct_30d * 100)}% del gasto de 30 días`), ''];
  fs.writeFileSync(path.join(dir, 'resumen.txt'), [...cab, ...hojas].join('\n\n'));
  if (!codigo) console.log(`OK resumen.txt con ${TIPOS.length} tipo(s): una narrativa.json por tipo, en tipos/<clave>/.`);
  process.exit(codigo);
}
const d = JSON.parse(fs.readFileSync(path.join(dir, 'datos.json'), 'utf8'));
const R = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'reglas.json'), 'utf8'));
const RA = R.anuncios, LEADS = d.modo === 'leads';
const SUMA = ['spend', 'impr', 'linkc', 'outc', 'atc', 'ic', 'pur', 'val'];

// ---------- básicos ----------
const sum = rows => { const o = {}; SUMA.forEach(k => o[k] = rows.reduce((s, r) => s + (r?.[k] || 0), 0)); o.reach = rows.reduce((s, r) => s + (r?.reach || 0), 0) || null; o.freq = rows.length === 1 ? rows[0]?.freq ?? null : (o.reach ? o.impr / o.reach : null); return o; };
const dv = (a, b) => (a && b) ? a / b : null;
const kpi = t => !t ? null : (t = { ...t, outc: t.outc || t.linkc || 0 }, {
  spend: t.spend, impr: t.impr, outc: t.outc, atc: t.atc, ic: t.ic, pur: t.pur, val: t.val, reach: t.reach ?? null, freq: t.freq ?? null,
  cpm: t.impr ? t.spend / t.impr * 1000 : null, ctr: dv(t.outc, t.impr), cpc: dv(t.spend, t.outc),
  c_atc: dv(t.spend, t.atc), c_ic: dv(t.spend, t.ic), cpa: dv(t.spend, t.pur),
  roas: LEADS ? null : (t.spend ? t.val / t.spend : null), ticket: LEADS ? null : dv(t.val, t.pur),
  tasa_atc: dv(t.atc, t.outc), tasa_ic: dv(t.ic, t.atc), tasa_pur: LEADS ? dv(t.pur, t.outc) : dv(t.pur, t.ic)
});
const varp = (a, b) => (a == null || b == null || b === 0) ? null : a / b - 1;
const MENOR = ['cpm', 'cpc', 'c_atc', 'c_ic', 'cpa'], VOLUMEN = ['spend', 'impr', 'outc', 'atc', 'ic', 'pur', 'val', 'reach', 'freq'];
const comparar = (a, b) => Object.fromEntries(Object.keys(a).map(k => {
  const v = varp(a[k], b?.[k]); let juicio = null;
  if (v != null && Math.abs(v) >= R.cambio_relevante && !VOLUMEN.includes(k)) juicio = ((MENOR.includes(k) ? v < 0 : v > 0) ? 'mejor' : 'peor') + (Math.abs(v) >= R.cambio_fuerte ? '_fuerte' : '');
  return [k, { actual: a[k], anterior: b?.[k] ?? null, var: v, juicio }];
}));

const B = d.bloques, CJ = d.conjuntos;
const filas = w => B[w].filas;
const funcion = n => CJ[n]?.funcion || 'frio';
const capFrec = n => { const c = CJ[n] || {}; return R.frecuencia_30d[c.publico || (c.funcion === 'caliente' ? 'existing' : c.funcion === 'tibio' ? 'rmk_web' : 'frio')]; };
const NOMBRE_FUNC = { frio: 'Frío (prospecting)', tibio: 'Tibio (engaged)', caliente: 'Caliente (existing)' };

// ---------- ventanas: mismos conjuntos activos ----------
const activos = ws => new Set(ws.flatMap(w => Object.entries(filas(w)).filter(([, r]) => r.spend > 0).map(([n]) => n)));
const juntar = (ws, solo) => { const o = {}; ws.forEach(w => Object.entries(filas(w)).forEach(([n, r]) => { if (solo && !solo.has(n)) return; const x = o[n] ||= {}; SUMA.forEach(k => x[k] = (x[k] || 0) + r[k]); if (ws.length === 1) { x.reach = r.reach; x.freq = r.freq; } })); return o; };
const mismos = R.periodo_anterior.criterio === 'mismos_conjuntos_activos';
const A30 = activos(['ult30']), A14 = activos(['S3', 'S4']), A7 = activos(['S4']);
const VW = {
  ult30: juntar(['ult30']), prev30: juntar(['prev30'], mismos ? A30 : null), prev30_todos: juntar(['prev30']),
  ult14: juntar(['S3', 'S4']), prev14: juntar(['S1', 'S2'], mismos ? A14 : null),
  ult7: juntar(['S4']), prev7: juntar(['S3'], mismos ? A7 : null)
};
const W = Object.fromEntries(Object.entries(VW).map(([k, o]) => [k, kpi(sum(Object.values(o)))]));
const MON = d.moneda || null, DEC = decimalesMoneda(MON, W.ult30.cpa ?? W.ult30.cpm), SIM = simboloMoneda(MON);
const comp = { c30: comparar(W.ult30, W.prev30), c14: comparar(W.ult14, W.prev14), c7: comparar(W.ult7, W.prev7) };

// ---------- segmento operativo (función de cada conjunto): nunca blended ----------
const porFuncion = o => { const g = {}; Object.entries(o).forEach(([n, r]) => (g[funcion(n)] ||= []).push(r)); return Object.fromEntries(Object.entries(g).map(([f, rs]) => [f, { ...kpi(sum(rs)), conjuntos: rs.length, freq_aprox: rs.length > 1 }])); };
const segOp = Object.fromEntries(['ult30', 'prev30', 'ult14', 'prev14', 'ult7', 'prev7'].map(w => [w, porFuncion(VW[w])]));
const totalVentas30 = W.ult30.spend;
Object.values(segOp.ult30).forEach(s => s.share = s.spend / totalVentas30);
const segComp = Object.fromEntries(Object.keys(segOp.ult30).map(f => [f, { c30: comparar(segOp.ult30[f], segOp.prev30[f]), c7: comparar(segOp.ult7[f] || kpi(sum([])), segOp.prev7[f]) }]));

// ---------- vara ----------
// Vara absoluta (la que fija el cliente o, en e-commerce, el piso general de la agencia) y vara relativa (el CPA del
// segmento en 30 días, o el del resto del segmento si el anuncio pesa mucho). La absoluta decide si un conjunto "llega a la
// vara"; la relativa decide cómo rinde un anuncio frente a sus pares.
const NEG = d.objetivos_negocio || {};
const porF = (x, f) => x == null ? null : typeof x === 'object' ? (x[f] ?? null) : x;
const pisoGen = LEADS ? null : (R.roas_piso_general ?? null);
const groupRaw = {}; Object.entries(VW.ult30).forEach(([n, r]) => (groupRaw[funcion(n)] ||= []).push(r));
const rawSeg = Object.fromEntries(Object.entries(groupRaw).map(([f, rs]) => [f, sum(rs)]));
function varaAbs(f, ticketSeg) {
  const cpaObj = porF(NEG.cpa_objetivo, f), pisoCli = LEADS ? null : porF(NEG.roas_piso, f);
  const piso = pisoCli ?? pisoGen, origen = pisoCli != null ? 'cliente' : (piso != null ? 'agencia' : null);
  const ticket = ticketSeg ?? NEG.ticket_promedio ?? segOp.prev30[f]?.ticket ?? W.prev30?.ticket ?? null;
  const cpaEq = piso != null && ticket ? ticket / piso : null;
  return { tipo: cpaObj != null ? 'cpa' : (piso != null ? 'roas' : null), cpa_objetivo: cpaObj, piso, piso_origen: origen, cpa_equilibrio: cpaEq };
}
// ¿El kpi llega a la vara absoluta? true / false / null (sin dato para juzgar: modo leads sin costo por resultado objetivo).
function llegaVara(ab, k) {
  if (!k || !(k.spend > 0)) return null;
  if (ab.cpa_objetivo != null) return k.pur > 0 && k.cpa <= ab.cpa_objetivo;
  if (!LEADS && ab.piso != null) return k.pur > 0 && k.roas >= ab.piso;
  return null;
}
const ABS = {};
const vara = Object.fromEntries(Object.entries(segOp.ult30).map(([f, s]) => {
  const conVentas = s.pur >= 1, ab = ABS[f] = varaAbs(f, conVentas ? s.ticket : null);
  // Referencia relativa (ganador y orden): CPA objetivo, o el del segmento, o el de equilibrio si el segmento no vendió. La que decide podar es la absoluta (ABS), ver sobreEq y bajo_vara_absoluta.
  const cpa = ab.cpa_objetivo ?? (conVentas ? s.cpa : ab.cpa_equilibrio);
  const fuente = ab.cpa_objetivo != null ? 'objetivo' : conVentas ? 'segmento' : ab.cpa_equilibrio != null ? 'equilibrio' : null;
  const base = conVentas ? s : {};
  return [f, { cpa: cpa ?? null, cpa_fuente: fuente, sin_vara: cpa == null, cpa_promedio: s.cpa, cpa_objetivo: ab.cpa_objetivo, cpa_equilibrio: ab.cpa_equilibrio, roas_piso: ab.piso, roas_piso_origen: ab.piso_origen, tipo_vara: ab.tipo, llega_a_vara: llegaVara(ab, s), roas: base.roas ?? null, ticket: base.ticket ?? null, cpc: base.cpc ?? null, c_atc: base.c_atc ?? null, c_ic: base.c_ic ?? null, ctr: base.ctr ?? null, spend: s.spend, share: s.share, pur: s.pur }];
}));

// Reparto por público de Meta (nuevo / activo / clientes actuales) dentro de cada conjunto.
const segMeta = {};
Object.entries(d.segmentos || {}).forEach(([w, porSet]) => { segMeta[w] = Object.fromEntries(Object.entries(porSet).map(([set, g]) => { const tot = Object.values(g).reduce((s, a) => s + a.spend, 0); return [set, Object.fromEntries(Object.entries(g).map(([k, a]) => [k, { ...kpi(a), share: tot ? a.spend / tot : 0 }]))]; })); });
const segMetaCuenta = {}; Object.values(d.segmentos?.ult30 || {}).forEach(g => Object.entries(g).forEach(([k, a]) => { const x = segMetaCuenta[k] ||= {}; SUMA.forEach(m => x[m] = (x[m] || 0) + a[m]); }));
const segMetaTot = Object.values(segMetaCuenta).reduce((s, a) => s + a.spend, 0);
const segMetaK = Object.fromEntries(Object.entries(segMetaCuenta).map(([k, a]) => [k, { ...kpi(a), share: segMetaTot ? a.spend / segMetaTot : 0 }]));

// ---------- conjuntos ----------
const k14 = n => kpi(sum([filas('S3')[n], filas('S4')[n]].filter(Boolean)));
const conj = Object.entries(filas('ult30')).map(([n, r]) => {
  const k30 = kpi(r), kp30 = kpi(filas('prev30')[n]), k7 = kpi(filas('S4')[n]), kp7 = kpi(filas('S3')[n]);
  const cap = capFrec(n), f = funcion(n);
  const fatiga = r.freq != null && r.freq > cap && ((k7?.roas != null && kp7?.roas && k7.roas < kp7.roas * (1 - R.cambio_relevante)) || (k30.roas != null && kp30?.roas && k30.roas < kp30.roas * (1 - R.cambio_relevante)) || (LEADS && k7?.cpa && kp7?.cpa && k7.cpa > kp7.cpa * (1 + R.cambio_relevante)));
  // Manual §8: entre cambios de presupuesto, al menos 7 días (5 si es urgente).
  const uc = d.ultimo_cambio_presupuesto?.[n] || null;
  const dias_desde_cambio = uc ? Math.round((dia(d.fecha_analisis) - dia(uc)) / 864e5) : null;
  const ab = ABS[f] || {}, apr = ({ LEARNING: 'en_aprendizaje', FAIL: 'limitado', SUCCESS: 'ok' })[CJ[n]?.aprendizaje_status] ?? null;
  const llega = llegaVara(ab, k30);
  const fechaConocida = dias_desde_cambio != null;
  return { n, id: CJ[n]?.id ?? null, key: CJ[n]?.key ?? CJ[n]?.id ?? n, campana: CJ[n]?.campana ?? null, campana_id: CJ[n]?.campana_id ?? null, presupuesto_en: CJ[n]?.presupuesto_en ?? null, presupuesto_dia: CJ[n]?.presupuesto_dia ?? null, presupuesto_vitalicio: !!CJ[n]?.presupuesto_vitalicio, fecha_cambio_conocida: fechaConocida, nombre: CJ[n]?.nombre || n, optimization_goal: CJ[n]?.optimization_goal ?? null, destino: CJ[n]?.destino ?? null, apunta: CJ[n]?.apunta ?? null, nombre_no_coincide: CJ[n]?.nombre_no_coincide ?? null, cruce_config_meta: CJ[n]?.cruce_config_meta ?? null, aprendizaje: apr, aprendizaje_conversiones: CJ[n]?.aprendizaje_conversiones ?? null, no_tocar: apr === 'en_aprendizaje',
    llega_a_vara: llega, vara_tipo: ab.tipo ?? null, vara_valor: ab.tipo === 'cpa' ? ab.cpa_objetivo : ab.tipo === 'roas' ? ab.piso : null, vara_origen: ab.tipo === 'cpa' ? 'cliente' : ab.tipo === 'roas' ? ab.piso_origen : null,
    funcion: f, publico: CJ[n]?.publico || null, funcion_sin_confirmar: !!CJ[n]?.funcion_sin_confirmar, k30, kp30, k14: k14(n), k7, kp7, share30: r.spend / totalVentas30, freq30: r.freq, freq7: filas('S4')[n]?.freq ?? null, cap_frecuencia: cap, sobre_tope: r.freq != null && r.freq > cap, fatiga, entrega_ultima_semana: !!(filas('S4')[n]?.spend > 0), ultimo_cambio: uc, dias_desde_cambio, presupuesto_bloqueado: dias_desde_cambio != null && dias_desde_cambio < R.presupuesto.dias_entre_cambios };
});
const bloqTxt = c => `el último cambio de presupuesto fue hace ${c.dias_desde_cambio} día(s) (${c.ultimo_cambio}): esperar a cumplir ${R.presupuesto.dias_entre_cambios}`;
const apagados = Object.entries(filas('prev30')).filter(([n, r]) => r.spend > 0 && !filas('ult30')[n]).map(([n, r]) => ({ n, funcion: funcion(n), k: kpi(r) }));
const sinEntrega = conj.filter(c => !c.entrega_ultima_semana).map(c => c.n);

// Mover presupuesto: solo entre conjuntos de la misma función que siguen entregando, con ventaja sostenida en 14 días.
const lim = R.presupuesto.limite[d.plataforma] ?? 0.2;
const mover = [];
['frio', 'tibio', 'caliente'].forEach(f => {
  const cs = conj.filter(c => c.funcion === f && c.entrega_ultima_semana && c.k14.pur >= 1);
  if (cs.length < 2) return;
  const val = c => LEADS ? 1 / c.k14.cpa : c.k14.roas;
  cs.sort((a, b) => val(b) - val(a));
  const mejor = cs[0], peor = cs[cs.length - 1], ventaja = val(mejor) / val(peor) - 1;
  const v7 = c => LEADS ? (c.k7?.cpa ? 1 / c.k7.cpa : null) : c.k7?.roas;
  let freno = null;
  if (mejor.no_tocar || peor.no_tocar) freno = `${(mejor.no_tocar ? mejor : peor).n} está en fase de aprendizaje: no se toca hasta que salga`;
  else if (mejor.fatiga) freno = `${mejor.n} muestra fatiga (frecuencia ${mejor.freq30?.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} y rendimiento en caída)`;
  else if (v7(mejor) != null && v7(peor) != null && v7(mejor) < v7(peor)) freno = `la última semana ${mejor.n} rindió menos que ${peor.n}: la ventaja no se sostiene`;
  else if (!mejor.fecha_cambio_conocida || !peor.fecha_cambio_conocida) freno = `falta la fecha del último cambio de presupuesto de ${!mejor.fecha_cambio_conocida ? mejor.n : peor.n}: sin ese dato no se asume que pasaron ${R.presupuesto.dias_entre_cambios} días`;
  else if (mejor.presupuesto_bloqueado || peor.presupuesto_bloqueado) { const b = mejor.presupuesto_bloqueado ? mejor : peor; freno = `en ${b.n} ${bloqTxt(b)}`; }
  mover.push({ funcion: f, mejor: mejor.n, peor: peor.n, ventaja, metrica: LEADS ? 'costo por resultado' : 'ROAS', recomendar: ventaja >= R.presupuesto.mover_solo_si_ventaja_14d && !freno, freno, pct_max: lim });
});
// Escalar (push): conjunto que llega a la vara absoluta, mejor que su segmento en 14 días, que se sostiene la última semana y sin saturar.
// Con llega_a_vara null (modo leads sin costo por resultado objetivo) no se propone escalar. Un conjunto en aprendizaje no se toca.
const escalarSinFecha = [];
const escalar = conj.filter(c => {
  const s14 = segOp.ult14[c.funcion]; if (!c.entrega_ultima_semana || !s14 || c.k14.pur < RA.min_compras_para_juzgar || c.sobre_tope || c.presupuesto_bloqueado || c.no_tocar) return false;
  if (c.llega_a_vara !== true) return false;
  const sirve = LEADS ? (c.k14.cpa <= s14.cpa && (!c.k7?.cpa || c.k7.cpa <= c.k14.cpa * 1.1)) : (() => { const pisoF = ABS[c.funcion]?.piso; return c.k14.roas >= s14.roas && (pisoF == null || c.k14.roas >= pisoF) && c.k7?.roas >= c.k14.roas * 0.9; })();
  if (sirve && !c.fecha_cambio_conocida) { escalarSinFecha.push(c.n); return false; }
  return sirve;
}).map(c => ({ n: c.n, funcion: c.funcion, pct: Math.min(R.presupuesto.push_tipico, lim), dias: R.presupuesto.push_dias, roas14: c.k14.roas, cpa14: c.k14.cpa, freq30: c.freq30, cap: c.cap_frecuencia }));
// Sin vara absoluta (llega_a_vara null) no se propone escalar. Lista aparte, que no es acción: parece para escalar, chequear con el dato de corte.
const RC = R.candidatos_escalar_sin_corte;
const candidatosSinCorte = conj.filter(c => {
  const vs = vara[c.funcion]?.cpa_promedio;
  return c.llega_a_vara == null && vs > 0 && c.entrega_ultima_semana && !c.no_tocar && c.k14.pur >= RC.min_resultados_14d && c.k14.cpa != null && c.k14.cpa <= vs * RC.cpa14_max_vs_segmento && c.k7?.cpa != null && c.k7.cpa < vs * RC.cpa7_max_vs_segmento && c.freq30 != null && c.freq30 < c.cap_frecuencia;
}).map(c => ({ n: c.n, id: c.id, funcion: c.funcion, cpa14: c.k14.cpa, cpa7: c.k7.cpa, resultados14: c.k14.pur, vara_segmento: vara[c.funcion].cpa_promedio, vs_vara: c.k14.cpa / vara[c.funcion].cpa_promedio, freq30: c.freq30, cap: c.cap_frecuencia, funcion_sin_confirmar: c.funcion_sin_confirmar }));

// ---------- anuncios ----------
const corte = d.corte, ini30 = d.ventanas.ult30[0], iniS4 = d.ventanas.S4[0];
const dias = a => a.primer_dia ? Math.round((dia(corte) - dia(a.primer_dia)) / 864e5) + 1 : 0;
const gastoSet30 = n => filas('ult30')[n]?.spend || 0;
// Nombres que ve el equipo en el informe. Las claves son las del método (manual de Lisandro): no se cambian, las usan reglas, config y la corrida anterior.
const ETQ = { techo_alto: 'Ganador', ganador: 'Ganador', ballena: 'Vende ticket alto', guarderia: 'En prueba', fatigado: 'Fatigado', poda: 'Poda', decidir_a_mano: 'Decidir a mano', sin_traccion: 'Sin entrega', embudo: 'Top funnel', capilla: 'En capilla', sin_vara: 'Sin vara', pocos_datos: 'Pocos datos', normal: 'Normal', pausado: 'Pausado' };
const gastoSet14 = n => (filas('S3')[n]?.spend || 0) + (filas('S4')[n]?.spend || 0);
const ST = RA.sin_traccion, iniPausa = dia(corte) - (RA.pausado_sin_gasto_dias - 1) * 864e5;
// Corrida anterior (para capilla → poda y para no repetir notas de estructura): config.corrida_anterior, carpeta o metricas.json.
const avisos = [];
const prev = (() => {
  if (!d.corrida_anterior) { avisos.push('Sin corrida anterior: no se evalúa capilla a poda ni se evita repetir notas de estructura. Cargar config.corrida_anterior con la carpeta de la corrida anterior de este cliente.'); return null; }
  let p = d.corrida_anterior; try { if (fs.statSync(p).isDirectory()) p = path.join(p, 'metricas.json'); } catch (e) { }
  try {
    const m = JSON.parse(fs.readFileSync(p, 'utf8')); const f = m.meta?.fecha;
    const ads = Object.fromEntries((m.anuncios || []).map(x => [x.id, x]));
    if (m.meta?.cuenta && d.cuenta_id && String(m.meta.cuenta) !== String(d.cuenta_id)) { avisos.push(`La corrida anterior (${p}) es de otra cuenta (${m.meta.cuenta}): no se usa. Sin corrida anterior no se evalúa capilla a poda.`); return null; }
    if (!d.anuncios.some(x => ads[x.id])) { avisos.push(`La corrida anterior (${p}) no comparte ningún anuncio con esta: parece de otra cuenta o de otro período, no se usa. Sin corrida anterior no se evalúa capilla a poda.`); return null; }
    return { ruta: p, fecha: f, dias: f ? Math.round((dia(d.fecha_analisis) - dia(f)) / 864e5) : null, ads, notas: m.notas_estructura || [] };
  }
  catch (e) { avisos.push(`No se pudo leer la corrida anterior (${p}): sin ella no se puede pasar capilla a poda ni evitar repetir avisos.`); return null; }
})();
const prevSirve = !!(prev && prev.dias != null && prev.dias >= RA.capilla_a_poda_dias_min);
if (prev && prev.dias != null && prev.dias < 0) avisos.push(`La corrida anterior tiene fecha futura (${prev.fecha}): no se usa.`);
else if (prev && !prevSirve && prev.dias != null) avisos.push(`La corrida anterior es de hace ${prev.dias} día(s) (${prev.fecha}): capilla a poda necesita al menos ${RA.capilla_a_poda_dias_min}. No se aplica esta semana.`);
const REF = { objetivo: 'objetivo', equilibrio: 'equilibrio' };
const fx = (x, n = 1) => x.toLocaleString('es-AR', { minimumFractionDigits: n, maximumFractionDigits: n });
const RES_S = LEADS ? 'resultados' : 'compras';
// Rol de cada anuncio: a quién le gasta, relativo al reparto de su conjunto (no es un umbral fijo).
const repConj = n => { const g = d.segmentos?.ult30?.[n]; if (!g) return null; const t = Object.values(g).reduce((s, x) => s + x.spend, 0); return t > 0 ? { t, conocido: ((g.activo?.spend || 0) + (g.actuales?.spend || 0)) / t, definido: ((g.nuevo?.spend || 0) + (g.activo?.spend || 0) + (g.actuales?.spend || 0)) > 0 } : null; };
function rolDe(a, f) {
  const rp = a.reparto_publico; if (!rp) return { rol: null, publicos: null, nota: null };
  const t = Object.values(rp).reduce((s, x) => s + x, 0), def = (rp.nuevo || 0) + (rp.activo || 0) + (rp.actuales || 0);
  if (!(t > 0)) return { rol: null, publicos: null, nota: null };
  const pct = Object.fromEntries(Object.entries(rp).map(([k, x]) => [k, x / t]));
  if (def === 0) return { rol: null, publicos: pct, nota: 'sin_publicos_definidos' };
  const conocido = ((rp.activo || 0) + (rp.actuales || 0)) / t, rc = repConj(a.conjunto);
  const hace = f === 'frio' && rc && rc.definido && conocido > rc.conocido + RA.rol_margen_publico_conocido;
  return { rol: hace ? 'remarketing_en_conjunto_frio' : null, publicos: pct, pct_conocido: conocido, pct_conocido_conjunto: rc?.conocido ?? null, nota: null };
}
// ---------- video y relevancia: dato para leer el anuncio y decidir qué iterar. No toca estados, vara ni acciones ----------
const RV = R.video || { min_reproducciones: 1000, min_reproducciones_por_impresion: 0.5, min_videos_cuenta: 3, diferencia_relevante: 0.25 };
const tasasVideo = x => {
  if (!x || !x.plays || !x.impr || x.plays < RV.min_reproducciones || x.plays / x.impr < RV.min_reproducciones_por_impresion) return null;
  const t = y => y != null ? y / x.plays : null;
  return { reproducciones: x.plays, llegan_25: t(x.p25), llegan_50: t(x.p50), terminan: t(x.p100), sostiene: x.p25 ? (x.p100 || 0) / x.p25 : null, segundos: x.seg || null };
};
const mediana = xs => { const s = xs.filter(y => y != null).sort((a, b) => a - b); if (!s.length) return null; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const tvCuenta = d.anuncios.map(a => tasasVideo(a.video)).filter(Boolean);
const refVideo = tvCuenta.length >= RV.min_videos_cuenta ? { videos: tvCuenta.length, llegan_25: mediana(tvCuenta.map(x => x.llegan_25)), sostiene: mediana(tvCuenta.map(x => x.sostiene)), terminan: mediana(tvCuenta.map(x => x.terminan)), segundos: mediana(tvCuenta.map(x => x.segundos)) } : null;
const LECTURA_VIDEO = {
  gancho: 'Se cae al principio: llega al 25% menos gente que en el resto de los videos de la cuenta. Iterar el gancho y dejar el resto.',
  desarrollo: 'Engancha, pero de los que llegan al 25% terminan menos que en el resto de la cuenta. Iterar el desarrollo.',
  oferta: 'Lo miran como al resto de los videos de la cuenta, pero hace menos clic que su segmento: revisar la oferta o el llamado a la acción.'
};
const videoYRelevancia = (a, ctr, ctrRef) => {
  const t = tasasVideo(a.video);
  const rk = Object.fromEntries(Object.entries(a.video?.rk || {}).filter(([, x]) => x && x !== 'UNKNOWN'));
  let lectura = null;
  if (t && refVideo) {
    const bajo = (x, ref) => x != null && ref ? x < ref * (1 - RV.diferencia_relevante) : false;
    if (bajo(t.llegan_25, refVideo.llegan_25)) lectura = 'gancho';
    else if (bajo(t.sostiene, refVideo.sostiene)) lectura = 'desarrollo';
    else if (bajo(ctr, ctrRef)) lectura = 'oferta';
  }
  return {
    video: t ? { ...t, lectura, lectura_texto: lectura ? LECTURA_VIDEO[lectura] : null } : null,
    relevancia: Object.keys(rk).length ? rk : null,
    relevancia_baja: Object.entries(rk).filter(([, x]) => /^BELOW_AVERAGE/.test(x)).map(([k]) => k)
  };
};
const anuncios = d.anuncios.map(a => {
  const f = funcion(a.conjunto);
  // Vara del anuncio: la de su segmento; si pesa mucho en él, la del resto del segmento (sin él), salvo que haya CPA objetivo.
  let v = vara[f] || vara.frio || Object.values(vara)[0];
  const raw = rawSeg[f];
  if (raw && raw.spend > 0 && v.cpa_objetivo == null && a.ult30.spend / raw.spend >= RA.resto_segmento_desde_share) {
    const kr = kpi(Object.fromEntries(SUMA.map(k => [k, Math.max(0, (raw[k] || 0) - (a.ult30[k] || 0))])));
    if (kr.pur >= 1 && kr.cpa) v = { ...v, cpa: kr.cpa, cpa_fuente: 'resto', sin_vara: false, roas: kr.roas, ticket: kr.ticket, cpc: kr.cpc, c_atc: kr.c_atc, c_ic: kr.c_ic, ctr: kr.ctr };
    else { const c = v.cpa_equilibrio ?? null; v = { ...v, cpa: c, cpa_fuente: c != null ? 'equilibrio' : null, sin_vara: c == null, roas: null, ticket: null, cpc: null, c_atc: null, c_ic: null, ctr: null }; }
  }
  const segN = NOMBRE_FUNC[f].split(' ')[0].toLowerCase();
  const refN = ({ resto: `el del resto de ${segN}`, objetivo: `el objetivo de ${segN}`, equilibrio: `el de equilibrio de ${segN}` })[v.cpa_fuente] || segN;
  const refD = v.cpa_fuente === 'segmento' || !v.cpa_fuente ? `el de ${segN}` : refN;
  const k = kpi(a.ult30), k4 = kpi(a.S4), k3 = kpi(a.S3);
  const cs = filas('ult30')[a.conjunto];
  const share = gastoSet30(a.conjunto) ? a.ult30.spend / gastoSet30(a.conjunto) : 0;
  const pctF = !LEADS && cs?.val ? a.ult30.val / cs.val : null, pctR = cs?.pur ? a.ult30.pur / cs.pur : null;
  const nd = dias(a), dTxt = a.primer_dia === ini30 ? '30+' : String(nd);
  const enCpas = v.cpa ? a.ult30.spend / v.cpa : null;
  const cap = capFrec(a.conjunto);
  const caeCtr = k4?.ctr && k3?.ctr && a.S3.spend > 0 && k4.ctr < k3.ctr * (1 - RA.fatiga_caida_ctr);
  const caeRoas = !LEADS && k4?.roas != null && k3?.roas && k4.roas < k3.roas * (1 - RA.fatiga_caida_roas);
  const fatiga = a.freq30 != null && a.freq30 > cap && a.S4.spend > 0 && (caeCtr || caeRoas);
  const r = x => Math.round(x * 100);
  let estado = 'normal', motivo = '', capilla_tipo = null, abre_mercado = false;
  // Vara absoluta: si el anuncio vendió y su ROAS llega al ROAS de equilibrio (del cliente o el piso general), rendir menos que su segmento no alcanza para podarlo: queda en capilla.
  const abS = ABS[f] || {}, sobreEq = !LEADS && abS.cpa_objetivo == null && abS.piso != null && a.ult30.pur > 0 && k.roas != null && k.roas >= abS.piso;
  const nuevo = a.primer_dia !== ini30 && nd < RA.guarderia_dias;
  const ganaCpa = a.ult30.pur >= RA.min_compras_para_juzgar && v.cpa && k.cpa <= v.cpa * RA.ganador_cpa_vs_segmento && (LEADS || !v.roas || k.roas >= v.roas * RA.ganador_roas_vs_segmento);
  const ah = RA.apagar_historico;
  const g14 = (a.S3?.spend || 0) + (a.S4?.spend || 0), share14 = gastoSet14(a.conjunto) ? g14 / gastoSet14(a.conjunto) : 0, en14 = v.cpa ? g14 / v.cpa : null;
  const activoAd = !!(a.ultimo_dia && dia(a.ultimo_dia) >= iniPausa);
  const sinTraccion = activoAd && (a.primer_dia === ini30 || nd >= ST.dias_min) && en14 != null && en14 < ST.gasto14_en_cpas_max && share14 < ST.share14_max;
  // Poda, salvo que el anuncio se lleve más del límite del gasto de su conjunto: ahí se decide a mano, con lo que trae.
  const aPoda = m => {
    if (share >= RA.peso_alto_conjunto_gasto - 1e-9) { estado = 'decidir_a_mano'; motivo = `Candidato a poda (${m}), pero se lleva ${r(share)}% del gasto y ${pctF != null ? r(pctF) + '% de la facturación' : pctR != null ? r(pctR) + '% de los resultados' : 'sin resultados'} de su conjunto: sacarlo cambia cómo rinde el conjunto. Decidir a mano`; }
    else { estado = 'poda'; motivo = m; }
  };
  if (nuevo) { estado = 'guarderia'; motivo = `Lleva ${nd} día(s) circulando: menos de ${RA.guarderia_dias}${ganaCpa ? ', aunque arranca con CPA ' + r(1 - k.cpa / v.cpa) + '% mejor que ' + refN : ''}`; }
  else if (v.cpa == null) { estado = 'sin_vara'; motivo = `No hay con qué juzgarlo: su segmento no tuvo ${RES_S} en 30 días y no hay CPA objetivo ni ROAS de equilibrio con un ticket para armar una vara`; }
  // Manual (poda): muy poca inversión en 14 días → apagar o darle push para testearlo. Le gana a la guardería por gasto (no es un testeo nuevo: Meta no le da entrega) y también a un ganador viejo que dejó de recibir inversión.
  else if (sinTraccion) { estado = 'sin_traccion'; motivo = `Lleva ${dTxt} días y en los últimos 14 gastó ${fx(en14)} CPA según ${refN} (${r(share14)}% de su conjunto): Meta no le da entrega${ganaCpa ? '. En 30 días venía con CPA ' + r(1 - k.cpa / v.cpa) + '% mejor que ' + refN + ': candidato a push si la oferta sigue vigente' : '. Apagarlo o darle push para testearlo'}`; }
  else if (ganaCpa) { estado = f === 'frio' && (!k.ticket || !v.ticket || k.ticket >= v.ticket * 0.9) ? 'techo_alto' : 'ganador'; motivo = `CPA ${r(1 - k.cpa / v.cpa)}% mejor que ${refN} con ${a.ult30.pur} ${LEADS ? 'resultados' : 'compras'}`; }
  else if (enCpas != null && enCpas < RA.guarderia_gasto_en_cpas) { estado = 'guarderia'; motivo = `Gastó ${fx(enCpas)} CPA según ${refN}: no alcanza para juzgar (hasta ${RA.guarderia_gasto_en_cpas})`; }
  else if (!LEADS && a.ult30.pur >= 2 && v.ticket && v.roas && k.ticket >= v.ticket * RA.ballena_ticket_vs_segmento && k.roas >= v.roas * RA.ballena_roas_vs_segmento) { estado = 'ballena'; motivo = `Ticket ${r(k.ticket / v.ticket - 1)}% más alto que ${refN} con ROAS ${fx(k.roas, 2)}`; }
  else if (fatiga) { estado = 'fatigado'; motivo = `Frecuencia ${fx(a.freq30)} (tope ${cap}) y ${caeCtr ? 'cae el CTR ' + r(1 - k4.ctr / k3.ctr) + '%' : 'cae el ROAS ' + r(1 - k4.roas / k3.roas) + '%'} contra la semana anterior`; }
  else {
    const sinVenta = a.ult30.pur === 0, cpaMalo = k.cpa && k.cpa >= v.cpa * RA.poda_cpa_vs_segmento, roasMalo = !LEADS && a.ult30.pur > 0 && k.roas != null && v.roas && k.roas < v.roas * RA.poda_roas_vs_segmento;
    const historico = share >= ah.share30_min && k.cpa && k.cpa >= v.cpa * ah.cpa_vs_segmento;
    if (a.ult30.pur === 1 && enCpas < RA.capilla_una_venta_max_cpas) { estado = 'capilla'; capilla_tipo = 'cpa'; motivo = `1 ${LEADS ? 'resultado' : 'venta'} con ${fx(enCpas)} CPA gastados (de ${RA.guarderia_gasto_en_cpas} a ${RA.capilla_una_venta_max_cpas}): todavía no alcanza para podar, una semana más bajo la lupa`; }
    else if (sobreEq && (cpaMalo || roasMalo || historico)) { estado = 'capilla'; capilla_tipo = 'cpa'; motivo = `rinde bajo su segmento pero sobre el equilibrio (ROAS ${fx(k.roas, 2)} contra ${abS.piso_origen === 'cliente' ? 'el ROAS de equilibrio del cliente' : 'el piso general de la agencia'} de ${fx(abS.piso, 2)}): vigilar, no podar`; motivo = motivo.charAt(0).toUpperCase() + motivo.slice(1); }
    else if (sinVenta || cpaMalo || roasMalo || historico) {
      // Regla de oro de Lisandro: antes de podar, mirar si cumple su función en el embudo (clic, carrito y pago iniciado baratos).
      // En un conjunto frío, abre mercado y no va a poda (decisión de Mati del 17/12: vuelve el criterio original).
      const embudo = LEADS ? (k.cpc && v.cpc && k.cpc <= v.cpc * RA.embudo_cpc_vs_segmento && v.ctr && k.ctr >= v.ctr)
        : ((k.c_atc && v.c_atc && k.c_atc <= v.c_atc * RA.embudo_costos_vs_segmento && k.c_ic && v.c_ic && k.c_ic <= v.c_ic * RA.embudo_costos_vs_segmento)
          || (k.cpc && v.cpc && k.cpc <= v.cpc * RA.embudo_cpc_vs_segmento && k.c_atc && v.c_atc && k.c_atc <= v.c_atc * RA.embudo_costos_vs_segmento));
      abre_mercado = !!embudo && f === 'frio';
      if (abre_mercado) { estado = 'embudo'; motivo = `${sinVenta ? 'Sin ' + RES_S : LEADS ? 'Costo por resultado ' + r(k.cpa / v.cpa - 1) + '% peor' : 'CPA ' + r(k.cpa / v.cpa - 1) + '% peor'}, pero ${LEADS ? 'clic más barato y CTR igual o mejor' : 'carrito ' + (k.c_atc ? Math.round(k.c_atc) : '-') + ' y pago iniciado ' + (k.c_ic ? Math.round(k.c_ic) : '-')} que ${refN}: abre mercado, no va a poda`; }
      else aPoda(sinVenta ? `gastó ${fx(enCpas)} CPA según ${refN} sin ${RES_S}` : historico && !cpaMalo ? `se llevó ${r(share)}% del gasto del conjunto con CPA ${fx(k.cpa / v.cpa)}× ${refD}` : cpaMalo ? `CPA ${fx(k.cpa / v.cpa)}× ${refD}` : `ROAS ${fx(k.roas, 2)} contra ${fx(v.roas, 2)} de ${refN}`);
      if (estado === 'poda') motivo = motivo.charAt(0).toUpperCase() + motivo.slice(1);
    }
    else if (a.ult30.pur > 0 && k.cpa >= v.cpa * RA.capilla_cpa_vs_segmento) { estado = 'capilla'; capilla_tipo = 'cpa'; motivo = `CPA ${r(k.cpa / v.cpa - 1)}% peor que ${refN}: vigilar una semana más`; }
    else if (a.ult30.pur > 0 && a.ult30.pur < RA.min_compras_para_juzgar) { estado = 'pocos_datos'; motivo = `${a.ult30.pur} ${LEADS ? 'resultado(s)' : 'compra(s)'}: no alcanza para juzgar`; }
  }
  // Vara absoluta (ROAS de equilibrio del cliente o piso general de la agencia): la relativa (CPA del segmento) solo distingue al mejor entre los que
  // ya cumplen. Un anuncio con gasto suficiente (2 CPA de la vara absoluta) y ROAS por debajo no sale "en línea" ni "ganador".
  const abA = ABS[f] || {}, abCpa = abA.cpa_equilibrio ?? null;
  let bajo_vara_absoluta = false;
  if (!LEADS && abA.cpa_objetivo == null && abA.piso != null && abCpa && k.roas != null && a.ult30.pur > 0 && a.ult30.spend >= RA.vara_abs_gasto_en_cpas * abCpa && k.roas < abA.piso && ['normal', 'techo_alto', 'ganador', 'ballena', 'pocos_datos'].includes(estado)) {
    bajo_vara_absoluta = true;
    const refAbs = abA.piso_origen === 'cliente' ? 'el ROAS de equilibrio del cliente' : 'el piso general de la agencia';
    const mAbs = `ROAS ${fx(k.roas, 2)} contra ${refAbs} de ${fx(abA.piso, 2)}`;
    if (k.roas < abA.piso * RA.poda_roas_vs_segmento) { aPoda(mAbs); if (estado === 'poda') capilla_tipo = null; }
    else { estado = 'capilla'; capilla_tipo = 'cpa'; motivo = `${mAbs}: vigilar una semana más`; }
  }
  // Capilla a poda: estaba en capilla por CPA en la corrida anterior y la semana nueva no mejoró respecto de su vara.
  const antes = prevSirve ? prev.ads[a.id] : null;
  if (estado === 'capilla' && capilla_tipo === 'cpa' && antes?.estado === 'capilla' && antes?.capilla_tipo === 'cpa' && v.cpa && !sobreEq) {
    const enS4 = a.S4.spend / v.cpa;
    if (enS4 >= RA.capilla_a_poda_semana_gasto_en_cpas) {
      const cpaS4 = a.S4.pur > 0 ? a.S4.spend / a.S4.pur : null, mejoro = cpaS4 != null && cpaS4 < v.cpa * RA.capilla_cpa_vs_segmento;
      if (!mejoro) aPoda(`capilla sin mejora: ya estaba en capilla el ${prev.fecha} y la última semana ${cpaS4 == null ? 'gastó ' + fx(enS4) + ' CPA sin ' + RES_S : 'su CPA fue ' + fx(cpaS4 / v.cpa) + '× ' + refD}`);
      if (estado === 'poda') motivo = motivo.charAt(0).toUpperCase() + motivo.slice(1);
      if (estado === 'poda' || estado === 'decidir_a_mano') capilla_tipo = null;
    }
  }
  // Lo de 30 días no alcanza: un ganador que se cae en la última semana pasa a capilla (picos como un evento inflan el mes). Esa capilla pide renovar el creativo, nunca podar.
  const s7 = segOp.ult7[f];
  if (['techo_alto', 'ganador', 'ballena'].includes(estado) && a.S4.spend >= v.cpa * RA.ganador_caida_gasto_en_cpas) {
    const r4 = LEADS ? null : (a.S4.spend ? a.S4.val / a.S4.spend : null);
    if (a.S4.pur === 0 || (!LEADS && s7?.roas && r4 < s7.roas * RA.poda_roas_vs_segmento) || (LEADS && s7?.cpa && a.S4.spend / a.S4.pur > s7.cpa * RA.poda_cpa_vs_segmento)) { motivo = `Ganó en 30 días (${motivo}), pero la última semana ${a.S4.pur === 0 ? 'gastó ' + Math.round(a.S4.spend).toLocaleString('es-AR') + ' sin ' + RES_S : LEADS ? 'el costo por resultado se duplicó' : 'hizo ROAS ' + fx(r4, 2) + ' contra ' + fx(s7.roas, 2) + ' del segmento'}`; estado = 'capilla'; capilla_tipo = 'ganador_en_caida'; }
  } else if (['techo_alto', 'ganador', 'ballena'].includes(estado) && a.S4.spend < v.cpa * 0.25) motivo += ' · casi sin entrega la última semana';
  // Manual §8: lo pausado sirve para comparar, pero no se le proponen cambios (por algo se pausó).
  let estado_previo = null;
  if (!activoAd) { estado_previo = estado; motivo = `Sin gasto en los últimos ${RA.pausado_sin_gasto_dias} días: se toma como pausado y solo sirve para comparar${['techo_alto', 'ganador', 'ballena'].includes(estado) ? `. Venía como ${ETQ[estado].toLowerCase()}: si no está claro por qué se pausó, preguntarlo` : ''}`; estado = 'pausado'; capilla_tipo = null; abre_mercado = false; }
  const rol = rolDe(a, f);
  return {
    id: a.id, n: a.nombre, conjunto: a.conjunto, funcion: f, imagen: !!a.imagen_url, primer_dia: a.primer_dia, dias: dTxt,
    activo: activoAd, estado_previo, gasto14: g14, share14, freq30: a.freq30, cap_frecuencia: cap, fatiga, share,
    pct_gasto_conjunto: share, pct_facturacion_conjunto: pctF, pct_resultados_conjunto: pctR,
    spend: a.ult30.spend, pur: a.ult30.pur, val: a.ult30.val, cpa: k.cpa, roas: k.roas, ticket: k.ticket, ctr: k.ctr, cpc: k.cpc, c_atc: k.c_atc, c_ic: k.c_ic,
    vara_cpa: v.cpa ?? null, vara_fuente: v.cpa_fuente ?? null, cpa_vs_vara: k.cpa && v.cpa ? k.cpa / v.cpa : null,
    gasto_en_cpas: enCpas, s4: k4 && a.S4.spend ? { spend: a.S4.spend, pur: a.S4.pur, cpa: k4.cpa, roas: k4.roas, ctr: k4.ctr } : null,
    s3: k3 && a.S3.spend ? { spend: a.S3.spend, pur: a.S3.pur, cpa: k3.cpa, roas: k3.roas, ctr: k3.ctr } : null,
    bajo_vara_absoluta, estado, etiqueta: ETQ[estado], motivo, capilla_tipo, abre_mercado, etiquetas: [],
    reparto_publico: rol.publicos, pct_publico_conocido: rol.pct_conocido ?? null, pct_publico_conocido_conjunto: rol.pct_conocido_conjunto ?? null,
    rol: rol.rol, rol_texto: rol.rol ? 'Hace remarketing dentro de un conjunto frío' : null, rol_nota: rol.nota,
    ...videoYRelevancia(a, k.ctr, v.ctr)
  };
});
const porEstado = Object.fromEntries(Object.keys(ETQ).map(e => [e, anuncios.filter(a => a.estado === e).length]));
// Formato que gana en un conjunto y no está en otro de la misma función: proponer duplicarlo.
const replicar = [];
anuncios.filter(a => ['techo_alto', 'ganador'].includes(a.estado)).forEach(a => {
  conj.filter(c => c.funcion === a.funcion && c.n !== a.conjunto && c.entrega_ultima_semana).forEach(c => {
    if (!anuncios.some(x => x.conjunto === c.n && x.n === a.n)) replicar.push({ anuncio: a.n, id: a.id, de: a.conjunto, a: c.n });
  });
});

// ---------- cantidad de anuncios activos por conjunto (manual §7) ----------
const tc = (d.moneda || '').toUpperCase() === 'USD' ? 1 : d.tipo_cambio_usd || null;
const estructura = conj.filter(c => c.entrega_ultima_semana).map(c => {
  const activosC = anuncios.filter(a => a.conjunto === c.n && a.activo).length;
  const diario = (c.k7?.spend || 0) / 7, usd = tc ? diario / tc : null;
  const t = usd == null ? null : R.anuncios_por_conjunto.tramos_usd_dia.find(x => x.hasta == null || usd <= x.hasta);
  const juicio = !t ? null : activosC < t.min ? 'pocos' : activosC > t.max ? 'muchos' : 'ok';
  return { n: c.n, activos: activosC, diario, usd_dia: usd, min: t?.min ?? null, max: t?.max ?? null, juicio };
});
conj.forEach(c => { const e = estructura.find(x => x.n === c.n); c.anuncios_activos = e?.activos ?? 0; c.anuncios_rango = e?.min != null ? [e.min, e.max] : null; c.anuncios_juicio = e?.juicio ?? null; c.usd_dia = e?.usd_dia ?? null; });

// ---------- embudo: casos A a D del manual ----------
function casosEmbudo(c, etiqueta) {
  const out = [], x = k => c[k] || {};
  const v = k => x(k).var;
  if (v('ctr') != null && v('ctr') <= -R.cambio_relevante) out.push({ caso: 'A', donde: etiqueta, txt: `CTR saliente ${pc(v('ctr'))}: creativo, hook u oferta poco clara` });
  else if (v('cpc') != null && v('cpc') >= R.cambio_relevante && v('cpm') >= R.cambio_relevante) out.push({ caso: 'B', donde: etiqueta, txt: `CTR estable pero CPC ${pc(v('cpc'))} con CPM ${pc(v('cpm'))}: audiencia cara, fatiga o competencia` });
  if (!LEADS && v('tasa_atc') != null && v('tasa_atc') > -R.cambio_relevante && v('tasa_pur') != null && v('tasa_pur') <= -R.alertas.caida_tasa_compra) out.push({ caso: 'C', donde: etiqueta, txt: `Clic y carrito sanos, pero pago iniciado → compra ${pc(v('tasa_pur'))}: fricción en checkout, envío, medios de pago o stock` });
  if (LEADS && v('ctr') > -R.cambio_relevante && v('tasa_pur') != null && v('tasa_pur') <= -R.alertas.caida_tasa_compra) out.push({ caso: 'C', donde: etiqueta, txt: `Buen clic pero clic → resultado ${pc(v('tasa_pur'))}: fricción en la landing o tráfico poco calificado` });
  if (!LEADS && v('tasa_atc') != null && v('tasa_atc') <= -R.alertas.caida_tasa_compra) out.push({ caso: 'D', donde: etiqueta, txt: `Clic → carrito ${pc(v('tasa_atc'))}: anuncio y landing desalineados o tráfico poco calificado` });
  return out;
}
const pc = x => (x > 0 ? '+' : '') + Math.round(x * 100) + '%';
const embudo = { c7: casosEmbudo(comp.c7, 'cuenta, 7 días'), c30: casosEmbudo(comp.c30, 'cuenta, 30 días'), por_funcion: Object.fromEntries(Object.entries(segComp).map(([f, c]) => [f, casosEmbudo(c.c7, NOMBRE_FUNC[f] + ', 7 días')])) };

// ---------- tienda del sitio (sale de GA4; con corridas viejas, de crudo/tienda-diario.json) ----------
let tienda = null, atribucion = null;
// GA4 y Meta pueden estar en monedas distintas. Sin la certeza de que sean la misma no se calcula ningún ROAS cruzado (comparar magnitudes es adivinar): el cruce va por cantidad de compras.
const MON_GA = d.tienda?.moneda ?? d.ga4?.moneda ?? null;
const gaMismaMoneda = d.tienda && d.tienda.origen !== 'ga4' ? true : !!(MON_GA && MON && String(MON_GA).toUpperCase() === String(MON).toUpperCase());
if (d.tienda) {
  const tn = d.tienda.diario.map(([f, o, v]) => ({ f, o, v }));
  const tnSum = ([a, b]) => tn.filter(x => x.f >= a && x.f <= b).reduce((s, x) => ({ o: s.o + x.o, v: s.v + x.v }), { o: 0, v: 0 });
  const conT = o => ({ ...o, ticket: o.o ? o.v / o.o : null });
  tienda = { moneda: MON_GA, misma_moneda: gaMismaMoneda, ult30: conT(tnSum(d.ventanas.ult30)), prev30: conT(tnSum(d.ventanas.prev30)), sem: ['S1', 'S2', 'S3', 'S4'].map((w, i) => ({ id: w, ...conT(tnSum(d.ventanas[w])), gasto_total: d.cuenta.gasto_total_sem[i] })), utm: d.tienda.utm_ult30, canales: d.tienda.canales_ult30, origen: d.tienda.origen || null };
  tienda.ult7 = tienda.sem[3]; tienda.prev7 = tienda.sem[2];
  const um = d.tienda.utm_ult30.filter(u => u.meta), utmO = um.reduce((s, u) => s + u.o, 0), utmV = um.reduce((s, u) => s + u.v, 0);
  const g30 = d.cuenta.gasto_total_ult30, gp30 = d.cuenta.gasto_total_prev30;
  atribucion = {
    meta_compras: W.ult30.pur, meta_valor: W.ult30.val, utm_pedidos: utmO, utm_valor: utmV,
    ratio_compras: utmO ? W.ult30.pur / utmO : null, roas_meta: W.ult30.roas, roas_utm: gaMismaMoneda && g30 ? utmV / g30 : null,
    roas_tienda: gaMismaMoneda && g30 ? tienda.ult30.v / g30 : null, roas_tienda_prev: gaMismaMoneda && gp30 ? tienda.prev30.v / gp30 : null,
    roas_tienda_7: gaMismaMoneda && d.cuenta.gasto_total_sem[3] ? tienda.ult7.v / d.cuenta.gasto_total_sem[3] : null, roas_tienda_prev7: gaMismaMoneda && d.cuenta.gasto_total_sem[2] ? tienda.prev7.v / d.cuenta.gasto_total_sem[2] : null,
    gasto_total_30: g30, share_meta_en_tienda: gaMismaMoneda && tienda.ult30.v ? utmV / tienda.ult30.v : null,
    alerta: false
  };
}

// ---------- cruce con GA4: la brecha entre Meta y GA4 y su tendencia ----------
// GA4 atribuye por último clic y siempre da menos que Meta: la diferencia en sí no es alerta. Alerta la brecha
// (compras de Meta / compras de GA4 con pauta de Meta) cuando sube contra los 30 días anteriores, o GA4 sin ninguna compra de Meta.
let cruceGA4 = null;
// En modo leads, si ningún conjunto analizado lleva a la web (todos van a WhatsApp, Messenger, formulario de Meta u otro destino dentro de Meta),
// sus resultados no pasan por el sitio y GA4 no los puede ver: el cruce no aplica. Destino desconocido (sin el dato, o UNDEFINED) cuenta como web.
const pasaPorWeb = t => !t || t === 'UNDEFINED' || /WEBSITE/.test(t);
const conjAnalizados = Object.values(d.conjuntos || {});
const ga4NoAplica = LEADS && d.ga4 && conjAnalizados.length > 0 && conjAnalizados.every(c => !pasaPorWeb(c.destino));
if (ga4NoAplica) {
  const destinos = [...new Set(conjAnalizados.map(c => c.destino))].map(t => ({ WHATSAPP: 'WhatsApp', MESSENGER: 'Messenger', INSTAGRAM_DIRECT: 'Instagram Direct', ON_AD: 'formulario de Meta' })[t] || t).join(', ');
  cruceGA4 = { no_aplica: true, propiedad: d.ga4.propiedad, evento: d.ga4.evento, motivo: `los ${conjAnalizados.length} conjuntos analizados llevan a ${destinos}: sus resultados no pasan por la web y GA4 no los puede ver` };
  avisos.push(`Cruce con GA4: no aplica, porque ${cruceGA4.motivo}.`);
}
if (d.ga4 && !ga4NoAplica) {
  const AT = R.atribucion, sg = ([a, b]) => d.ga4.diario_meta.filter(([f]) => f >= a && f <= b).reduce((s, [, o, v]) => ({ o: s.o + o, v: s.v + v }), { o: 0, v: 0 });
  const g30 = sg(d.ventanas.ult30), gp30 = sg(d.ventanas.prev30), mp = kpi(sum(Object.values(VW.prev30_todos)));
  const brecha = g30.o ? W.ult30.pur / g30.o : null, brechaPrev = gp30.o && mp?.pur ? mp.pur / gp30.o : null;
  const cambio = brecha != null && brechaPrev ? brecha / brechaPrev - 1 : null;
  const tipo = (g30.o === 0 && W.ult30.pur >= AT.ga4_cero_min_compras) ? 'sin_registro' : (cambio != null && cambio >= AT.brecha_sube && W.ult30.pur >= AT.brecha_min_compras) ? 'brecha_sube' : null;
  cruceGA4 = { propiedad: d.ga4.propiedad, evento: d.ga4.evento, meta_compras: W.ult30.pur, meta_compras_prev: mp?.pur ?? null, ga4_compras: g30.o, ga4_compras_prev: gp30.o, ga4_valor: g30.v, brecha, brecha_prev: brechaPrev, brecha_cambio: cambio, alerta: tipo, detalle: (d.ga4.detalle_ult30 || []).slice(0, 10) };
  if (atribucion) { atribucion.brecha = brecha; atribucion.brecha_prev = brechaPrev; atribucion.alerta = !!tipo; }
}


// ---------- alertas (manual §6: solo las que cambian decisiones) ----------
const alertas = [];
const A = (nivel, txt, peso = 1) => alertas.push({ nivel, txt, peso });
const f2 = x => x == null ? 'n/d' : x.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const c7 = comp.c7, c30 = comp.c30;
if (!LEADS) {
  if (c7.spend.var > R.cambio_relevante && (c7.val.var ?? 0) < c7.spend.var - R.alertas.inversion_sin_ventas_pp) A('alta', `La inversión subió ${pc(c7.spend.var)} en 7 días y la venta atribuida ${pc(c7.val.var ?? 0)}: el ROAS se comprime (${f2(W.ult7.roas)} vs ${f2(W.prev7.roas)})`, 3);
  if (c7.roas.juicio?.startsWith('peor')) A('alta', `ROAS de la última semana ${f2(W.ult7.roas)} contra ${f2(W.prev7.roas)} (${pc(c7.roas.var)})`, 3);
  if (c30.roas.juicio?.startsWith('peor')) A('alta', `ROAS de 30 días ${f2(W.ult30.roas)} contra ${f2(W.prev30.roas)} (${pc(c30.roas.var)})`, 2);
  if (c7.roas.juicio?.startsWith('mejor')) A('ok', `La última semana mejoró el ROAS: ${f2(W.ult7.roas)} contra ${f2(W.prev7.roas)} (${pc(c7.roas.var)})`, 1);
  if (c7.ticket.var != null && c7.ticket.var <= -R.alertas.ticket_baja) A('media', `Bajó el ticket atribuido ${pc(c7.ticket.var)} en 7 días: revisar el mix de productos`, 2);
  if (c7.atc.var > R.cambio_relevante && (c7.pur.var ?? 0) <= 0) A('media', `Subieron los carritos (${pc(c7.atc.var)}) y no las compras (${pc(c7.pur.var ?? 0)}): mirar checkout, envío y medios de pago`, 2);
} else {
  if (c7.spend.var > R.cambio_relevante && (c7.pur.var ?? 0) < c7.spend.var - R.alertas.inversion_sin_ventas_pp) A('alta', `La inversión subió ${pc(c7.spend.var)} y los resultados ${pc(c7.pur.var ?? 0)}`, 3);
  if (c7.cpa.juicio?.startsWith('peor')) A('alta', `Costo por resultado de la última semana ${pc(c7.cpa.var)} contra la anterior`, 3);
}
conj.forEach(c => {
  if (c.fatiga) A('alta', `${c.n}: frecuencia ${f2(c.freq30)} en 30 días (tope ${c.cap_frecuencia}) y ${LEADS ? 'sube el costo por resultado' : 'cae el ROAS'}: renovar creativos, no solo apagar`, 3);
  else if (c.sobre_tope) A('media', `${c.n}: frecuencia ${f2(c.freq30)} en 30 días, arriba del tope de ${c.cap_frecuencia} para ${c.funcion === 'frio' ? 'frío' : c.publico === 'rmk_redes' ? 'remarketing de redes' : c.publico === 'existing' ? 'clientes actuales' : 'remarketing web'}`, 2);
});
Object.entries(segMeta.ult30 || {}).forEach(([set, g]) => { if (funcion(set) === 'frio' && g.actuales && g.actuales.share > R.segmentos.clientes_actuales_max_share_en_frio) A('media', `${set}: ${Math.round(g.actuales.share * 100)}% del gasto de un conjunto de frío va a clientes actuales`, 1); });
const rmkShare = (segOp.ult30.tibio?.share || 0) + (segOp.ult30.caliente?.share || 0);
if (rmkShare < R.segmentos.remarketing_min_share) A('media', `Remarketing sin volumen: tibio y caliente suman ${Math.round(rmkShare * 100)}% de la inversión${LEADS ? '' : ' de venta'}`, 1);
// Conjuntos pausados: manual §8, se comparan pero no se les proponen cambios. Van a preguntas, no a alertas.
estructura.filter(e => e.juicio && e.juicio !== 'ok').forEach(e => A('media', `${e.n}: ${e.activos} anuncio(s) activo(s) con unos US$ ${Math.round(e.usd_dia)} por día; el manual recomienda de ${e.min} a ${e.max}: ${e.juicio === 'pocos' ? 'sumar variedad de formatos y recursos' : 'consolidar, porque fragmenta el presupuesto y frena el aprendizaje'}`, 2));
if (cruceGA4?.alerta === 'sin_registro') A('alta', `GA4 no registra ninguna compra con pauta de Meta en 30 días y Meta se atribuye ${cruceGA4.meta_compras}: revisar las UTM de los anuncios y el evento de compra en GA4`, 2);
else if (cruceGA4?.alerta === 'brecha_sube') A('media', `La brecha entre Meta y GA4 subió: Meta se atribuye ${cruceGA4.meta_compras} y GA4 ${cruceGA4.ga4_compras} (${f2(cruceGA4.brecha)}×), contra ${f2(cruceGA4.brecha_prev)}× en los 30 días anteriores (${pc(cruceGA4.brecha_cambio)}): revisar UTM, seguimiento del sitio o cambios en la atribución`, 1);
const vistos = new Set(); [...embudo.c7, ...Object.values(embudo.por_funcion).flat()].forEach(e => { if (vistos.has(e.caso + e.txt)) return; vistos.add(e.caso + e.txt); A('media', `Caso ${e.caso} (${e.donde}): ${e.txt}`, 2); });
const piso = LEADS ? null : (typeof NEG.roas_piso === 'number' ? NEG.roas_piso : (NEG.roas_piso == null ? pisoGen : null)), pisoTxt = typeof NEG.roas_piso === 'number' ? 'piso del cliente' : 'piso general de la agencia';
if (piso && !LEADS) { if (W.ult7.roas < piso) A('alta', `ROAS de la última semana ${f2(W.ult7.roas)}, debajo del ${pisoTxt} de ${f2(piso)}`, 3); else if (W.ult14.roas < piso) A('media', `ROAS de 14 días ${f2(W.ult14.roas)}, debajo del ${pisoTxt} de ${f2(piso)}`, 2); }
// Cada segmento contra su vara absoluta (no la cuenta entera): frío en 2,76 y remarketing en 0,73 con piso 3 son dos alertas.
Object.entries(vara).forEach(([f, v]) => {
  if (v.llega_a_vara !== false) return;
  const s = segOp.ult30[f], t = v.tipo_vara === 'cpa'
    ? `costo por resultado ${f2(s.cpa)} contra el objetivo del cliente de ${f2(v.cpa_objetivo)}`
    : `ROAS ${f2(s.roas)} en 30 días, debajo del ${v.roas_piso_origen === 'cliente' ? 'ROAS de equilibrio del cliente' : 'piso general de la agencia'} de ${f2(v.roas_piso)}`;
  A(s.share >= 0.2 ? 'alta' : 'media', `${NOMBRE_FUNC[f]}: ${t}`, 2);
});
const ORD = { alta: 0, media: 1, ok: 2 };
alertas.sort((a, b) => ORD[a.nivel] - ORD[b.nivel] || b.peso - a.peso);

// ---------- preguntas de control (manual §5) ----------
const preguntas = [];
const sinVentaFrio = anuncios.filter(a => a.funcion === 'frio' && a.estado === 'poda' && a.pur === 0);
if (sinVentaFrio.length) preguntas.push(`Hay ${sinVentaFrio.length} anuncio(s) de frío sin ${LEADS ? 'resultados' : 'compras'} para la poda. Antes de apagarlos: ¿cuál es su rol en el embudo? ¿Están abriendo mercado?`);
if (!(typeof d.objetivos_negocio?.cpa_objetivo === 'number' ? d.objetivos_negocio.cpa_objetivo : d.objetivos_negocio?.cpa_objetivo?.frio)) preguntas.push('¿Cuál es el CPA objetivo para los públicos fríos? Sin ese dato, la vara que decide si un anuncio se puede podar es el ROAS de equilibrio del cliente o el piso general (pasado a CPA con el ticket); el CPA del segmento solo sirve para marcar al ganador.');
apagados.forEach(a => preguntas.push(`${a.n} invirtió en los 30 días anteriores y hoy no entrega: se toma como pausado (no se proponen cambios). Si no está claro por qué se pausó, ¿cuál fue el motivo?`));
sinEntrega.forEach(n => preguntas.push(`${n} gastó en el mes pero no entregó la última semana: ¿se pausó a propósito?`));
const ganPausados = anuncios.filter(a => a.estado === 'pausado' && ['techo_alto', 'ganador', 'ballena'].includes(a.estado_previo));
if (ganPausados.length) preguntas.push(`Hay ${ganPausados.length} anuncio(s) pausado(s) que venían ganando (${ganPausados.slice(0, 3).map(a => a.n).join(', ')}${ganPausados.length > 3 ? '…' : ''}): ¿por qué se pausaron?`);
if (!Object.keys(d.ultimo_cambio_presupuesto || {}).length) preguntas.push(`¿Cuándo fue el último cambio de presupuesto de cada conjunto? Entre cambios tienen que pasar al menos ${R.presupuesto.dias_entre_cambios} días (${R.presupuesto.dias_entre_cambios_urgente} si es urgente). Cargarlo en config.ultimo_cambio_presupuesto.`);
if (!tc) preguntas.push('Falta la moneda de la cuenta o el tipo de cambio a dólares (config.moneda y config.tipo_cambio_usd): sin eso no se puede controlar la cantidad de anuncios activos por conjunto según su presupuesto diario.');
if (!LEADS && NEG.roas_piso == null) preguntas.push(`La cuenta no tiene ROAS de equilibrio del cliente cargado (config.roas_piso): se usa el piso general de la agencia (${pisoGen}). Pasar el número del cliente si se tiene.`);

// ---------- notas de estructura y avisos ----------
// El aprendizaje limitado no es una alerta semanal: va como nota de estructura, una sola vez (si ya se avisó en la corrida anterior, no se repite).
const notas_estructura = conj.filter(c => c.aprendizaje === 'limitado').map(c => {
  const ya = !!prev?.notas.some(x => x.tipo === 'aprendizaje_limitado' && (c.id ? x.id === c.id : x.conjunto === c.n));
  return { tipo: 'aprendizaje_limitado', conjunto: c.n, id: c.id, ya_avisado: ya, texto: `${c.n} está en aprendizaje limitado (Meta marca así a los conjuntos que no llegan a unos 50 resultados en la semana)${c.aprendizaje_conversiones != null ? `: ${c.aprendizaje_conversiones} conversiones` : ''}. Revisar la estructura: menos conjuntos, más presupuesto concentrado o un evento de optimización más arriba en el embudo.` };
});
if (!LEADS) { const o = Object.entries(vara).filter(([, v]) => v.roas_piso_origen === 'agencia').map(([f]) => NOMBRE_FUNC[f].split(' ')[0].toLowerCase()); if (o.length) avisos.push(`Vara de ROAS: se usó el piso general de la agencia (${pisoGen}), no el número del cliente, en ${o.join(', ')}. Cargar config.roas_piso para usar el del cliente.`); }
if (LEADS && Object.values(vara).some(v => v.tipo_vara == null)) avisos.push('Falta el costo por resultado objetivo del cliente (config.cpa_objetivo): no hay vara absoluta. Cada conjunto se trata como uno que funciona (un cambio por vez) y no se propone escalar.');
const sinVaraAds = anuncios.filter(a => a.estado === 'sin_vara'); if (sinVaraAds.length) avisos.push(`${sinVaraAds.length} anuncio(s) sin vara para juzgarlos: su segmento no tuvo ${RES_S} en 30 días y no hay CPA objetivo ni ROAS de equilibrio con un ticket.`);
const conRep = anuncios.filter(a => a.reparto_publico); if (conRep.length && conRep.every(a => a.rol_nota === 'sin_publicos_definidos')) avisos.push(LEADS ? 'Meta no separa público nuevo, activo y clientes en campañas de clientes potenciales (ese desglose solo existe en campañas de ventas): no se puede etiquetar el rol de cada anuncio.' : 'Meta no clasificó el público de ningún anuncio (todo viene como "unknown"): revisar en Configuración de publicidad que estén definidos Público activo y Clientes actuales. Sin eso no se puede etiquetar el rol de cada anuncio.');
if (d.aviso_ga4) avisos.push(d.aviso_ga4);
(d.avisos_datos || []).forEach(x => avisos.unshift(x));
if (!MON) avisos.push('No se conoce la moneda de la cuenta (el conector no informó la unidad de los importes y config.moneda está vacío): los montos salen sin símbolo.');
if (d.tienda && !gaMismaMoneda) avisos.push(MON_GA ? `GA4 informa ${MON_GA} y la cuenta de Meta ${MON || 'sin moneda conocida'}: no se calcula ningún ROAS ni ingreso cruzado, el cruce con GA4 va solo por cantidad de compras.` : 'No se sabe en qué moneda está GA4 (la respuesta no trae metadata.currency_code): no se calcula ningún ROAS ni ingreso cruzado, solo cantidad de compras. Cargar config.cuentas.ga4_moneda para habilitarlo.');
{ const nBajo = anuncios.filter(a => a.bajo_vara_absoluta).length, nAct = anuncios.filter(a => a.activo).length; if (nBajo && nAct && nBajo / nAct >= 0.5) avisos.unshift(`${nBajo} de ${nAct} anuncios activos quedan en capilla o poda por estar debajo de la vara absoluta (ROAS ${fx(Object.values(ABS)[0]?.piso ?? 0, 2)}): probablemente no es un problema de anuncios sino de la cuenta entera. Revisar antes de podar.`); }
const vara_resumen = Object.fromEntries(Object.entries(vara).map(([f, v]) => [f, { tipo: v.tipo_vara, valor: v.tipo_vara === 'cpa' ? v.cpa_objetivo : v.roas_piso, origen: v.tipo_vara === 'cpa' ? 'cliente' : v.roas_piso_origen === 'cliente' ? 'cliente' : v.roas_piso_origen === 'agencia' ? 'piso_general_agencia' : null, llega_a_vara: v.llega_a_vara, cpa_referencia: v.cpa, cpa_fuente: v.cpa_fuente }]));

const metricas = {
  meta: { cuenta: d.cuenta_id ?? null, moneda: MON, simbolo: SIM, decimales: DEC, cliente: d.cliente, plataforma: d.plataforma, modo: d.modo, tipo: d.tipo || null, fecha: d.fecha_analisis, corte, ventanas: d.ventanas, generado: d.generado, objetivos: d.objetivos },
  W, comp, segmentos_operativos: segOp, segmentos_comp: segComp, vara, vara_resumen, avisos, notas_estructura, corrida_anterior: prev ? { ruta: prev.ruta, fecha: prev.fecha, dias: prev.dias, aplicada: prevSirve } : null, segmentos_meta: segMeta, segmentos_meta_cuenta: segMetaK, video_cuenta: refVideo,
  semanas: ['S1', 'S2', 'S3', 'S4'].map(w => ({ id: w, desde: d.ventanas[w][0], hasta: d.ventanas[w][1], total: kpi(sum(Object.values(filas(w)))), conjuntos: Object.fromEntries(Object.entries(filas(w)).map(([n, r]) => [n, kpi(r)])), por_funcion: porFuncion(filas(w)) })),
  conjuntos: conj, conjuntos_sin_confirmar: d.conjuntos_sin_confirmar || [], apagados, sin_entrega: sinEntrega, mover, escalar, candidatos_escalar_sin_corte: candidatosSinCorte, limite_presupuesto: lim, estructura, tipo_cambio_usd: tc,
  anuncios, anuncios_por_estado: porEstado, replicar, embudo, tienda, atribucion, cruce_ga4: cruceGA4, alertas, preguntas,
  cuenta: d.cuenta, contexto: d.contexto, objetivos_negocio: d.objetivos_negocio, reglas: R
};
fs.writeFileSync(path.join(dir, 'metricas.json'), JSON.stringify(metricas, null, 1));

// ---------- hoja de números (para escribir narrativa.json sin calcular a ojo) ----------
const $ = x => montoTxt(x, MON, DEC);
const $g = x => montoTxt(x, MON_GA, decimalesMoneda(MON_GA, tienda?.ult30?.ticket));
const n0 = x => x == null ? 'n/d' : Math.round(x).toLocaleString('es-AR');
const p1 = x => x == null ? 'n/d' : (x * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + '%';
const L = [];
const linea = (t, k) => `${t}: inversión ${$(k.spend)} · ${LEADS ? 'resultados' : 'compras'} ${n0(k.pur)} · CPA ${$(k.cpa)}${LEADS ? '' : ' · ROAS ' + f2(k.roas) + ' · ticket ' + $(k.ticket)} · CTR ${p1(k.ctr)} · CPC ${$(k.cpc)} · CPM ${$(k.cpm)}${LEADS ? '' : ' · c/carrito ' + $(k.c_atc) + ' · c/pago iniciado ' + $(k.c_ic)}${k.freq ? ' · frecuencia ' + f2(k.freq) : ''}`;
L.push(`ANÁLISIS ${d.cliente} · ${d.fecha_analisis} · corte ${corte} · modo ${d.modo}${d.tipo ? ` · resultado: ${d.tipo.nombre} ("resultados" en esta hoja son ${d.tipo.nombre.toLowerCase()})` : ''} · moneda ${MON || 'sin dato'}`, '');
if (avisos.length) L.push('AVISOS DE DATOS (leer antes de seguir):', ...avisos.map(x => '  · ' + x), '');
const SCF = d.conjuntos_sin_confirmar || [];
if (SCF.length) L.push(`FUNCIÓN SIN CONFIRMAR (modo automático: la propuso armar.js y nadie la revisó; la vara de sus anuncios depende de esto): ${SCF.map(c => `${c.n} {id ${c.id ?? 'sin id'}} → ${c.funcion}${c.por_que ? ' (' + c.por_que + ')' : ''}`).join(' · ')}`, '');
[['30 días', 'ult30', 'prev30', 'c30'], ['14 días', 'ult14', 'prev14', 'c14'], ['7 días', 'ult7', 'prev7', 'c7']].forEach(([t, a, b, c]) => {
  L.push(linea(t + ' actual', W[a]), linea(t + ' anterior', W[b]));
  L.push('  variación: ' + ['spend', 'pur', 'cpa', 'roas', 'ctr', 'cpc', 'c_atc', 'c_ic', 'ticket'].filter(k => comp[c][k].var != null).map(k => `${k} ${pc(comp[c][k].var)}`).join(' · '), '');
});
L.push('POR SEGMENTO OPERATIVO (30 días, mismos conjuntos):');
Object.entries(segOp.ult30).forEach(([f, s]) => { L.push(linea(`  ${NOMBRE_FUNC[f]} (${p1(s.share)} de la inversión)`, s)); const p = segOp.prev30[f]; if (p) L.push(linea('    anterior', p)); const s7 = segOp.ult7[f]; if (s7) L.push(linea('    última semana', s7)); });
L.push('', 'VARA (CPA de referencia por segmento): ' + Object.entries(vara).map(([f, v]) => `${f} ${v.cpa == null ? 'SIN VARA' : $(v.cpa) + ' (' + ({ objetivo: 'objetivo del cliente', segmento: 'promedio del segmento', equilibrio: 'CPA de equilibrio', resto: 'resto' })[v.cpa_fuente] + ')'}`).join(' · '));
{ const O = NEG.origen; if (O?.fuente === 'planilla') L.push(`OBJETIVOS DEL CLIENTE: de la planilla${O.actualizado ? `, actualizado ${O.actualizado.slice(8)}/${O.actualizado.slice(5, 7)}` : ', sin fecha de actualizado'} (${O.campos.join(', ')})${O.nota ? ` · nota: ${O.nota}` : ''}`); else if (O?.aviso) L.push('OBJETIVOS DEL CLIENTE: ' + O.aviso); }
L.push('VARA ABSOLUTA (llega o no, por segmento): ' + Object.entries(vara_resumen).map(([f, v]) => `${f} ${v.tipo == null ? 'sin vara cargada' : (v.tipo === 'cpa' ? 'costo por resultado objetivo ' + f2(v.valor) : 'ROAS ' + f2(v.valor)) + ' (' + (v.origen === 'piso_general_agencia' ? 'PISO GENERAL DE LA AGENCIA, no el del cliente' : 'del cliente') + ')'} → ${v.llega_a_vara === true ? 'llega' : v.llega_a_vara === false ? 'NO llega' : 'sin dato para juzgar'}`).join(' · '));
if (Object.keys(segMetaK).length) L.push('PÚBLICOS DE META (30 días' + (LEADS ? '' : ', toda la venta') + '): ' + Object.entries(segMetaK).filter(([, s]) => s.share >= 0.005).map(([k, s]) => `${k} ${p1(s.share)} del gasto, ${LEADS ? 'CPA ' + $(s.cpa) : 'ROAS ' + f2(s.roas)}`).join(' · '));
L.push(`Frecuencia de la cuenta en 30 días: ${f2(d.cuenta.freq30)}`, '', 'CONJUNTOS:');
conj.forEach(c => L.push(linea(`  ${c.n} {id ${c.id ?? 'sin id: usar el nombre exacto'}} [${c.funcion}${c.publico ? '/' + c.publico : ''}${c.funcion_sin_confirmar ? ' SIN CONFIRMAR' : ''}] ${p1(c.share30)} · 30 d`, c.k30), ...(c.apunta ? [`    apunta a (configuración, no entrega real): ${c.apunta}`] : []), ...(c.nombre_no_coincide ? [`    NOMBRE NO COINCIDE: ${c.nombre_no_coincide}`] : []), ...(c.cruce_config_meta ? [`    CONFIGURACIÓN Y ENTREGA DE META: ${c.cruce_config_meta}`] : []), linea('    14 d', c.k14), c.k7 ? linea('    7 d', c.k7) : '    7 d: sin entrega (pausado: no proponer cambios)', `    frecuencia 30 d ${f2(c.freq30)} (tope ${c.cap_frecuencia})${c.fatiga ? ' · FATIGA' : c.sobre_tope ? ' · SOBRE EL TOPE' : ''}`, `    anuncios activos ${c.anuncios_activos}${c.anuncios_rango ? ` (recomendado ${c.anuncios_rango[0]}-${c.anuncios_rango[1]} con US$ ${Math.round(c.usd_dia)}/día)${c.anuncios_juicio !== 'ok' ? ' · ' + c.anuncios_juicio.toUpperCase() : ''}` : ' (sin tipo de cambio: no se controla el rango)'} · presupuesto ${c.presupuesto_dia != null ? $(c.presupuesto_dia) + ' por día' + (c.presupuesto_en === 'campaña' ? ' (de la CAMPAÑA, CBO: se cambia en la campaña ' + (c.campana_id ?? '') + ')' : '') : (c.presupuesto_vitalicio ? 'vitalicio, sin dato diario' : 'sin dato')} · último cambio de presupuesto ${c.ultimo_cambio ? `hace ${c.dias_desde_cambio} días${c.presupuesto_bloqueado ? ' · NO TOCAR PRESUPUESTO TODAVÍA' : ''}` : 'sin dato'}`));
if (apagados.length) L.push('Apagados (gastaron el período anterior): ' + apagados.map(a => a.n).join(', '));
mover.forEach(m => L.push(`MOVER (${m.funcion}): ${m.mejor} rinde ${p1(m.ventaja)} más que ${m.peor} en 14 días (${m.metrica}) → ${m.recomendar ? 'alcanza para mover, hasta ' + p1(m.pct_max) : m.freno ? 'NO mover: ' + m.freno : 'no alcanza (mínimo ' + p1(R.presupuesto.mover_solo_si_ventaja_14d) + ')'}`));
escalarSinFecha.forEach(n => L.push(`ESCALAR no propuesto en ${n}: llega a la vara pero falta la fecha del último cambio de presupuesto (config.ultimo_cambio_presupuesto); sin ese dato no se asume que pasaron ${R.presupuesto.dias_entre_cambios} días`));
if (candidatosSinCorte.length) L.push(`PARECE PARA ESCALAR (falta el dato de corte del cliente): ${candidatosSinCorte.map(c => `${c.n} {id ${c.id ?? 'sin id'}} costo 14 d ${f2(c.cpa14)} (${p1(c.vs_vara)} de la vara de ${c.funcion} ${f2(c.vara_segmento)}), 7 d ${f2(c.cpa7)}, ${c.resultados14} ${LEADS ? 'resultados' : 'compras'} en 14 d, frecuencia ${f2(c.freq30)} de ${c.cap}`).join(' · ')}. No es acción: chequear con el costo objetivo del cliente antes de tocar el presupuesto.`);
escalar.forEach(e => L.push(`ESCALAR: ${e.n} push ${p1(e.pct)} por ${e.dias} días (ROAS 14 d ${f2(e.roas14)}, frecuencia ${f2(e.freq30)} de ${e.cap})`));
L.push(`Límite de cambio de presupuesto en ${d.plataforma}: ±${p1(lim)}`, '', 'ANUNCIOS POR ESTADO: ' + Object.entries(porEstado).filter(([, v]) => v).map(([k, v]) => `${ETQ[k]} ${v}`).join(' · '));
['techo_alto', 'ganador', 'ballena', 'fatigado', 'poda', 'decidir_a_mano', 'sin_traccion', 'embudo', 'capilla', 'sin_vara', 'guarderia', 'pausado'].forEach(e => { const l = anuncios.filter(a => a.estado === e).sort((a, b) => b.spend - a.spend); if (!l.length) return; L.push(`  ${ETQ[e].toUpperCase()}:`); l.slice(0, e === 'guarderia' ? 8 : 20).forEach(a => L.push(`    · ${a.n} {id ${a.id ?? 'sin id'}} [${a.conjunto}] gasto ${$(a.spend)} · ${a.pur} ${LEADS ? 'res.' : 'compras'} · CPA ${$(a.cpa)}${LEADS ? '' : ' · ROAS ' + f2(a.roas)} · ${a.dias} días · ${Math.round(a.pct_gasto_conjunto * 100)}% del gasto${a.pct_facturacion_conjunto != null ? ' y ' + Math.round(a.pct_facturacion_conjunto * 100) + '% de la facturación' : a.pct_resultados_conjunto != null ? ' y ' + Math.round(a.pct_resultados_conjunto * 100) + '% de los resultados' : ''} del conjunto${a.etiquetas.length ? ' · ' + a.etiquetas.join(', ') : ''}${a.rol_texto ? ' · ' + a.rol_texto : ''} · ${a.motivo}`)); if (l.length > (e === 'guarderia' ? 8 : 20)) L.push(`    … y ${l.length - (e === 'guarderia' ? 8 : 20)} más`); });
const RK_TXT = { ABOVE_AVERAGE: 'arriba del promedio', AVERAGE: 'en el promedio', BELOW_AVERAGE_35: 'DEBAJO (35% más bajo)', BELOW_AVERAGE_20: 'DEBAJO (20% más bajo)', BELOW_AVERAGE_10: 'DEBAJO (10% más bajo)' };
const RK_N = { calidad: 'calidad', interaccion: 'interacción', conversion: 'conversión' };
const conVideo = anuncios.filter(a => a.video || a.relevancia_baja.length).sort((a, b) => b.spend - a.spend);
if (conVideo.length) {
  const pv = x => x == null ? '-' : Math.round(x * 100) + '%';
  L.push('', 'VIDEO Y RELEVANCIA (dato para decidir qué iterar: no cambia estados ni acciones; se compara contra los videos de esta cuenta):');
  L.push(refVideo ? `  Referencia de la cuenta (mediana de ${refVideo.videos} videos): llegan al 25% ${pv(refVideo.llegan_25)} · de esos terminan ${pv(refVideo.sostiene)} · ${refVideo.segundos ?? '-'} s promedio` : `  Menos de ${RV.min_videos_cuenta} videos con datos suficientes: se muestran los números sin lectura.`);
  conVideo.slice(0, 20).forEach(a => L.push(`  · ${a.n} {id ${a.id ?? 'sin id'}} [${a.etiqueta}]` + (a.video ? ` llegan al 25% ${pv(a.video.llegan_25)} · terminan ${pv(a.video.sostiene)} de esos · ${a.video.segundos ?? '-'} s promedio` + (a.video.lectura ? ` → ${a.video.lectura_texto}` : '') : '') + (a.relevancia ? ` · relevancia de Meta: ${Object.entries(a.relevancia).map(([k, x]) => RK_N[k] + ' ' + (RK_TXT[x] || x)).join(', ')}` : '')));
}
if (replicar.length) L.push('REPLICAR: ' + replicar.map(r => `${r.anuncio} (${r.de} → ${r.a})`).join(' · '));
if (cruceGA4?.no_aplica) L.push('', `CRUCE CON GA4 (propiedad ${cruceGA4.propiedad}, evento ${cruceGA4.evento}): no aplica, ${cruceGA4.motivo}.`);
else if (cruceGA4) L.push('', `CRUCE CON GA4 (propiedad ${cruceGA4.propiedad}, ${LEADS ? 'evento ' + cruceGA4.evento : 'compras'} con pauta de Meta, 30 días): Meta ${n0(cruceGA4.meta_compras)} · GA4 ${n0(cruceGA4.ga4_compras)}${LEADS ? '' : ' (' + $g(cruceGA4.ga4_valor) + ')'} · brecha ${f2(cruceGA4.brecha)}× (30 días anteriores: ${f2(cruceGA4.brecha_prev)}×${cruceGA4.brecha_cambio != null ? ', ' + pc(cruceGA4.brecha_cambio) : ''}). GA4 atribuye por último clic y da menos que Meta: lo que importa es si la brecha crece.`, ...cruceGA4.detalle.slice(0, 5).map(x => `  GA4 ${x.campana} / ${x.contenido}: ${n0(x.o)}`));
if (tienda) L.push('', `${tienda.origen === 'ga4' ? 'SITIO SEGÚN GA4 (compras de todas las fuentes)' : 'TIENDA (pedidos pagos online)'}: 30 d ${n0(tienda.ult30.o)} pedidos · ${$g(tienda.ult30.v)} · ticket ${$g(tienda.ult30.ticket)} | anterior ${n0(tienda.prev30.o)} · ${$g(tienda.prev30.v)} · ticket ${$g(tienda.prev30.ticket)}`, `  7 d ${n0(tienda.ult7.o)} pedidos · ${$g(tienda.ult7.v)} | anterior ${n0(tienda.prev7.o)} · ${$g(tienda.prev7.v)}`, `  ROAS de la tienda (venta online / gasto total en Meta): 30 d ${f2(atribucion.roas_tienda)} (antes ${f2(atribucion.roas_tienda_prev)}) · 7 d ${f2(atribucion.roas_tienda_7)} (antes ${f2(atribucion.roas_tienda_prev7)})`, `  Meta se atribuye ${n0(atribucion.meta_compras)} compras; UTM pagas de Meta ${n0(atribucion.utm_pedidos)} pedidos (${$g(atribucion.utm_valor)})`);
if (notas_estructura.length) L.push('', 'NOTAS DE ESTRUCTURA (no son alertas semanales):', ...notas_estructura.map(x => `  · ${x.ya_avisado ? '[ya avisado] ' : ''}${x.texto}`));
L.push('', 'ALERTAS (ordenadas):', ...alertas.map(a => `  [${a.nivel}] ${a.txt}`), '', 'PREGUNTAS DE CONTROL:', ...preguntas.map(p => '  · ' + p));
fs.writeFileSync(path.join(dir, 'resumen.txt'), L.join('\n'));
console.log(`OK metricas.json y resumen.txt · ${anuncios.length} anuncios: ${Object.entries(porEstado).filter(([, v]) => v).map(([k, v]) => ETQ[k] + ' ' + v).join(', ')} · ${alertas.length} alertas`);
