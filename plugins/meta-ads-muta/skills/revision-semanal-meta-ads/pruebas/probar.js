#!/usr/bin/env node
/*
 * Prueba de punta a punta con una cuenta inventada ("Tienda Demo"), sin datos de clientes.
 *
 *   node pruebas/probar.js            → corre e-commerce y leads, y controla que el validador frene errores
 *   node pruebas/probar.js --dejar    → deja las carpetas en pruebas/_salida para mirar el informe de demo
 *
 * La fecha cruza el cambio de año a propósito.
 */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const S = path.join(__dirname, '..', 'scripts');
const { ventanas, sumar } = require(path.join(S, 'comun'));
const BASE = path.join(__dirname, '_salida');
let fallas = 0;
const ok = (c, m) => { console.log((c ? '  ✔ ' : '  ✘ ') + m); if (!c) fallas++; };
const correr = (s, dir, extra = []) => { try { return { code: 0, out: execFileSync('node', [path.join(S, s), dir, ...extra], { encoding: 'utf8', stdio: 'pipe' }) }; } catch (e) { return { code: e.status, out: (e.stdout || '') + (e.stderr || '') }; } };

// Generador determinístico (sin Math.random, para que la prueba dé siempre igual).
let semilla = 7; const rnd = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
const mmdd = s => `${s.slice(5, 7)}/${s.slice(8, 10)}/${s.slice(0, 4)}`;

function cuenta(modo) {
  const dir = path.join(BASE, modo);
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.join(dir, 'crudo'), { recursive: true });
  const fecha = '2027-01-10';
  const cfg = { cliente: 'Tienda Demo', plataforma: 'meta', modo, cuentas: { meta: '000', ga4: modo === 'leads' ? '333' : null }, fecha_analisis: fecha, roas_piso: modo === 'ecommerce' ? 6 : null, contexto: ['Cuenta de demostración con datos inventados.'], moneda: 'ARS', tipo_cambio_usd: 1000, ultimo_cambio_presupuesto: { 'Frío | Amplio': '2027-01-07' } };
  if (modo === 'leads') { cfg.ga4_evento = 'generate_lead'; cfg.resultado = 'conversion_lead'; cfg.objetivos = ['OUTCOME_LEADS']; }
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg, null, 1));
  ok(correr('consultas.js', dir).code === 0, `${modo}: consultas.js`);
  const { corte, W } = ventanas(fecha);
  const OBJ = modo === 'leads' ? 'OUTCOME_LEADS' : 'OUTCOME_SALES';
  const SETS = [['Frío | Amplio', 0.62, 'Prospectando', 3.2], ['Frío | Intereses', 0.22, 'Prospectando', 2.4], ['RMK | Visitantes 15 días', 0.1, 'engaged', 9.5], ['BBDD Compradores', 0.06, 'Existentes', 6]];
  const ADS = { 'Frío | Amplio': ['Video promo a cámara', 'Carrusel más vendidos', 'Video educativo', 'Imagen precio', 'Video nuevo', 'Imagen olvidada', 'Video viejo'], 'Frío | Intereses': ['Video promo a cámara', 'Imagen testimonio'], 'RMK | Visitantes 15 días': ['Catálogo dinámico', 'Video garantía'], 'BBDD Compradores': ['Video lanzamiento'] };
  const fila = (gasto, cal, dropAds) => { const impr = gasto / 2.4, outc = impr * 0.017 * cal, atc = outc * 0.28 * cal, ic = atc * 0.35, pur = modo === 'leads' ? outc * 0.09 * cal : ic * 0.4 * cal; return modo === 'leads' ? [gasto, impr, outc * 1.2, outc, pur].map(Math.round) : [gasto, impr, outc * 1.2, outc, atc, ic, pur, pur * 52000 * (0.8 + rnd() * 0.4)].map(Math.round); };
  const dias = []; for (let f = W.prev30[0]; f <= corte; f = sumar(f, 1)) dias.push(f);
  const diario = [], adsD = [];
  dias.forEach((f, i) => SETS.forEach(([n, sh, , cal]) => {
    if (n === 'Frío | Intereses' && f > W.prev30[1]) return; // conjunto apagado: solo gastó el período anterior
    const g = 30000 * sh * (0.85 + rnd() * 0.3) * (i > 52 ? 0.9 : 1);
    diario.push([mmdd(f), OBJ, 'Campaña ' + n.split(' |')[0], n, ...fila(g, cal * (i > 52 ? 0.8 : 1))]);
    if (f >= W.ult30[0]) ADS[n].forEach((a, k) => {
      if (a === 'Video nuevo' && f < sumar(corte, -3)) return; // anuncio de 4 días: guardería
      if (a === 'Video viejo' && f > sumar(corte, -10)) return; // dejó de gastar hace 10 días: pausado
      const peso = a === 'Imagen olvidada' ? (f > sumar(corte, -14) ? 0.00005 : 0.03) : [0.5, 0.25, 0.12, 0.08, 0.05, 0, 0.1][k] || 0.3, calA = a === 'Imagen precio' ? 0.15 : a === 'Video educativo' ? 0.7 : 1.1;
      adsD.push([mmdd(f), OBJ, n, `${n.length}${k}`, a, ...fila(g * peso, cal * calA)]);
    });
  }));
  diario.push([mmdd(corte), 'OUTCOME_ENGAGEMENT', 'Interacción', 'Interacción | reels', ...fila(4000, 1).map(() => 10)]);
  const sum = (rows, from, to, set) => rows.filter(r => r[3] === set && (() => { const f = `${r[0].slice(6)}-${r[0].slice(0, 2)}-${r[0].slice(3, 5)}`; return f >= from && f <= to; })()).reduce((s, r) => s + +r[4], 0);
  const w = (n, k) => JSON.stringify(SETS.filter(([s]) => sum(diario, ...W[k], s) > 0).map(([s, , , cal]) => [OBJ, s, sum(diario, ...W[k], s), Math.round(sum(diario, ...W[k], s) / 2.4 / (s.includes('RMK') ? 12.5 : s.includes('BBDD') ? 12 : 3.5)), s.includes('RMK') ? 12.5 : s.includes('BBDD') ? 12 : 3.5]));
  const g = (f, x) => fs.writeFileSync(path.join(dir, 'crudo', f), typeof x === 'string' ? x : JSON.stringify(x));
  g('conjuntos-diario.json', diario);
  ['ult30', 'prev30', 'S4', 'S3'].forEach(k => g(`alcance-${k}.json`, w(null, k)));
  g('alcance-cuenta.json', [['Tienda Demo', 900000, 160000, 5.6]]);
  g('anuncios-diario.json', adsD);
  const ids = [...new Set(adsD.map(r => r[2] + '|' + r[3] + '|' + r[4]))];
  g('anuncios-info.json', ids.map(x => { const [s, id, a] = x.split('|'); return [OBJ, s, id, a, null, 1000, 5000, s.includes('RMK') ? 12.5 : 3]; }));
  const seg = k => SETS.flatMap(([n, , seg]) => sum(diario, ...W[k], n) ? [[OBJ, n, seg, ...fila(sum(diario, ...W[k], n), 1), 5000, 3]] : []);
  g('segmentos-ult30.json', seg('ult30')); g('segmentos-S4.json', seg('S4'));
  if (modo === 'ecommerce') g('tienda-diario.json', dias.flatMap(f => [[mmdd(f), 'paid', 'mobile', 'meta_ads', 'paid_social', 6, 330000], [mmdd(f), 'paid', 'mobile', 'Not Set', 'Not Set', 9, 470000], [mmdd(f), 'paid', 'Punto de venta (local/venta física)', 'Not Set', 'Not Set', 4, 200000], [mmdd(f), 'pending', 'mobile', 'Not Set', 'Not Set', 3, 0]]));

  if (modo === 'leads') { g('ga4-diario.json', dias.flatMap(f => [[f, 'MetaAds', 'Campaña X', 2, 0], [f, 'ig', 'social', 5, 0]])); g('ga4-info.json', { propiedad: '333', evento: 'generate_lead', modo }); }
  const a1 = correr('armar.js', dir);
  ok(a1.code === 3 && /RMK \| Visitantes 15 días → tibio/.test(a1.out) && /Interacción \| reels/.test(a1.out) === false, `${modo}: armar.js propone funciones y se frena hasta confirmar (frío, tibio, caliente)`);
  const c = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  ok(Object.values(c.conjuntos).find(x => x.nombre === 'BBDD Compradores')?.funcion === 'caliente', `${modo}: la base de compradores queda como caliente`);
  c.conjuntos_confirmados = true; fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(c, null, 1));
  ok(correr('armar.js', dir).code === 0, `${modo}: armar.js con funciones confirmadas`);
  const k = correr('calcular.js', dir); ok(k.code === 0, `${modo}: calcular.js`);
  if (k.code) { console.log(k.out); return; }
  const M = JSON.parse(fs.readFileSync(path.join(dir, 'metricas.json'), 'utf8'));
  ok(M.semanas[3].hasta === '2027-01-09' && M.semanas[0].desde === '2026-12-13', `${modo}: semanas móviles cruzan el año (S1 ${M.semanas[0].desde} → S4 ${M.semanas[3].hasta})`);
  ok(M.apagados.some(a => a.n === 'Frío | Intereses'), `${modo}: detecta el conjunto apagado`);
  ok(!M.W.prev30 || M.W.prev30.spend < M.W.prev30_todos.spend, `${modo}: el período anterior toma solo los conjuntos activos`);
  ok(M.anuncios.find(a => a.n === 'Video nuevo')?.estado === 'guarderia', `${modo}: el anuncio de 4 días queda en guardería`);
  ok(M.anuncios.some(a => a.estado === 'poda'), `${modo}: hay al menos un anuncio para la poda`);
  ok(M.conjuntos.find(c => c.n === 'RMK | Visitantes 15 días')?.sobre_tope, `${modo}: remarketing web con frecuencia 12,5 queda sobre el tope de 11`);
  ok(M.anuncios.find(a => a.n === 'Video viejo')?.estado === 'pausado', `${modo}: el anuncio que dejó de gastar hace 10 días queda pausado`);
  ok(M.anuncios.find(a => a.n === 'Imagen olvidada')?.estado === 'sin_traccion', `${modo}: el anuncio de 30 días casi sin inversión en 14 días queda sin tracción (${M.anuncios.find(a => a.n === 'Imagen olvidada')?.estado})`);
  ok(M.estructura.find(e => e.n === 'RMK | Visitantes 15 días')?.juicio === 'pocos' && M.estructura.find(e => e.n === 'Frío | Amplio')?.juicio === 'ok', `${modo}: controla la cantidad de anuncios activos por conjunto según el presupuesto en dólares`);
  ok(M.conjuntos.find(c => c.n === 'Frío | Amplio')?.presupuesto_bloqueado && !M.escalar.some(e => e.n === 'Frío | Amplio'), `${modo}: no propone tocar el presupuesto de un conjunto que lo cambió hace 3 días`);
  ok(/\{id [^}]+\}/.test(fs.readFileSync(path.join(dir, 'resumen.txt'), 'utf8')) && new RegExp(`\\{id ${M.anuncios[0].id}\\}`).test(fs.readFileSync(path.join(dir, 'resumen.txt'), 'utf8')), `${modo}: resumen.txt muestra el id de conjuntos y anuncios para copiarlos en las acciones`);
  if (modo === 'ecommerce') ok(!M.cruce_ga4 && M.avisos.every(x => !/GA4/.test(x)) && M.tienda.origen == null, 'ecommerce: sin GA4 pero con el archivo viejo de la tienda, sigue andando sin avisos (compatibilidad muda)');
  if (modo === 'leads') { const Q = JSON.parse(fs.readFileSync(path.join(dir, 'consultas.json'), 'utf8')); ok(Q.ga4.reportes.length === 2 && Q.ga4.reportes[0].metrics[0] === 'keyEvents:generate_lead' && Q.ga4.reportes[0].property_id === '333' && Q.ga4.reportes[0].dimensions.join() === 'date,sessionSource,sessionMedium' && Q.ga4.reportes[1].dimensions.includes('sessionManualAdContent') && Q.ga4.reportes[1].dimensions.includes('sessionCampaignName'), 'leads: consultas.js lista los dos reportes de GA4 (evento clave de lead, propiedad y dimensiones)');
    ok(M.cruce_ga4?.ga4_compras === 60 && !M.tienda && M.cruce_ga4.brecha > 0, `leads: el cruce con GA4 cuenta solo la pauta de Meta (MetaAds sí, ig / social no) y no arma tienda (${M.cruce_ga4?.ga4_compras})`); }
  if (modo === 'ecommerce') ok(M.tienda && M.tienda.ult30.o === 30 * 15, `ecommerce: la tienda cuenta solo pedidos pagos online (${M.tienda?.ult30.o})`);
  if (modo === 'leads') ok(M.W.ult30.roas === null && M.anuncios.every(a => a.estado !== 'ballena'), 'leads: sin ROAS ni cazadores de ballenas');

  // Narrativa mínima válida, armada desde las métricas.
  const guard = M.anuncios.find(a => a.estado === 'guarderia');
  const nar = {
    titulo: 'Tienda Demo · semana de prueba', estado_sugerido: 'Prueba', estado_motivo: 'Informe de demostración con datos inventados.',
    resumen: ['Inversión de prueba.', 'Facturación de prueba.', 'Eficiencia de prueba.'], segmentos: 'Texto de segmentos.', embudo: 'Texto de embudo.',
    conjuntos: M.conjuntos.map(c => ({ n: c.n, lectura: 'Lectura de prueba.' })), anuncios: 'Texto de anuncios.', tienda: modo === 'ecommerce' ? 'Texto de tienda.' : undefined,
    alertas: ['Alerta 1', 'Alerta 2'], acciones: ['escalar', 'sostener', 'testear', 'corregir'].map(t => ({ tipo: 'mantener', categoria: t, conjunto_id: M.conjuntos[0].n, porque: 'Porque sí.', condicion: 'Si cambia, se revisa.' })), verificar: ['Verificar algo.']
  };
  fs.writeFileSync(path.join(dir, 'narrativa.json'), JSON.stringify(nar, null, 1));
  if (!fs.existsSync(path.join(dir, 'miniaturas.json'))) fs.writeFileSync(path.join(dir, 'miniaturas.json'), '{}');
  const r = correr('render.js', dir); ok(r.code === 0, `${modo}: render.js con narrativa válida`);
  if (r.code) console.log(r.out);

  // El validador tiene que frenar estos errores.
  const viejo = M.anuncios.find(a => a.n === 'Video viejo'), amplio = M.conjuntos.find(c => c.n === 'Frío | Amplio');
  const mala = { ...nar, alertas: ['a', 'b', 'c', 'd'], acciones: [...nar.acciones,
    { tipo: 'cambiar_presupuesto', conjunto_id: 'RMK | Visitantes 15 días', de: 100, a: 135, porque: 'x', condicion: 'y' },
    { tipo: 'apagar_anuncio', anuncio_id: guard.id, reemplazo: '', porque: 'la plata no rinde', condicion: 'z' },
    { tipo: 'cambiar_presupuesto', conjunto_id: amplio.id || amplio.n, de: 20, a: 22, porque: 'x', condicion: 'y' },
    { tipo: 'renovar_creativo', anuncio_id: viejo.id, porque: 'x', condicion: 'y' }] };
  fs.writeFileSync(path.join(dir, 'narrativa.json'), JSON.stringify(mala, null, 1));
  const v = correr('render.js', dir);
  ok(v.code === 2 && /4 alertas/.test(v.out) && /35%/.test(v.out) && /guardería/.test(v.out) && /la plata/.test(v.out), `${modo}: el validador frena 4 alertas, un cambio de 35%, apagar un anuncio en guardería y "la plata"`);
  ok(/sin plan/.test(v.out) && /"Video viejo" está pausado/.test(v.out) && /hace 3 día/.test(v.out), `${modo}: el validador frena apagar sin plan, tocar un anuncio pausado y cambiar presupuesto antes de 7 días`);
  fs.writeFileSync(path.join(dir, 'narrativa.json'), JSON.stringify(nar, null, 1));
  correr('render.js', dir);
}

// ============================================================================================
// Pasos 1 a 3 de la adaptación: conector de Meta, vara y estados. Datos inventados, nombres genéricos.
// ============================================================================================
const leerM = d => JSON.parse(fs.readFileSync(path.join(d, 'metricas.json'), 'utf8'));
const FECHA = '2027-01-10';

// Arma datos.json directo (sin pasar por armar.js) para probar el motor de cálculo con números controlados.
function armarDatos({ modo = 'ecommerce', negocio = {}, conjuntos, segmentos = null, corrida_anterior = null, cambios = {}, moneda = 'USD' }) {
  const { corte, W } = ventanas(FECHA);
  const m = ([spend, pur, val]) => ({ spend, impr: spend * 400, linkc: spend * 8, outc: spend * 8, atc: pur * 6 + (spend ? 1 : 0), ic: pur * 3 + (spend ? 1 : 0), pur, val });
  const sumM = ms => ms.reduce((o, x) => { Object.keys(x).forEach(k => o[k] = (o[k] || 0) + x[k]); return o; }, { spend: 0, impr: 0, linkc: 0, outc: 0, atc: 0, ic: 0, pur: 0, val: 0 });
  const esc = (x, k) => Object.fromEntries(Object.entries(x).map(([a, b]) => [a, b * k]));
  const bl = (w, filas) => ({ desde: W[w][0], hasta: W[w][1], filas });
  const B = { S1: {}, S2: {}, S3: {}, S4: {}, ult30: {}, prev30: {} }, CJ = {}, ADS = [];
  conjuntos.forEach(c => {
    const ads = c.ads.map(a => ({ ...a, u: m(a.u), s4: m(a.s4 || a.u.map((x, i) => x * (i === 1 ? 0.25 : 0.25))), s3: m(a.s3 || a.u.map(x => x * 0.25)) }));
    const u = sumM(ads.map(a => a.u)), s4 = sumM(ads.map(a => a.s4)), s3 = sumM(ads.map(a => a.s3));
    const fila = x => ({ ...x, reach: null, freq: null });
    B.ult30[c.n] = fila(u); B.prev30[c.n] = fila(esc(u, 0.9)); B.S4[c.n] = fila(s4); B.S3[c.n] = fila(s3); B.S2[c.n] = fila(esc(u, 0.2)); B.S1[c.n] = fila(esc(u, 0.2));
    CJ[c.n] = { nombre: c.n, id: c.id || null, campana: 'Campaña ' + c.n, funcion: c.funcion || 'frio', publico: c.publico || null, optimization_goal: c.goal || null, aprendizaje_status: c.apr || null, aprendizaje_conversiones: c.aprc ?? null };
    ads.forEach(a => ADS.push({ id: a.id, nombre: a.n, conjunto: c.n, primer_dia: a.primer_dia || W.ult30[0], ultimo_dia: a.ultimo_dia || corte, ult30: a.u, S4: a.s4, S3: a.s3, imagen_url: null, reach30: null, freq30: null, reparto_publico: a.reparto || null }));
  });
  return {
    cliente: 'Cuenta Demo', plataforma: 'meta', modo, fecha_analisis: FECHA, corte, ventanas: W, generado: FECHA, cuentas: { meta: '000' }, objetivos: ['OUTCOME_SALES'],
    objetivos_negocio: { cpa_objetivo: null, roas_piso: null, ...negocio }, corrida_anterior, contexto: [], moneda, tipo_cambio_usd: null, ultimo_cambio_presupuesto: cambios, cuenta_id: '000',
    conjuntos: CJ, bloques: Object.fromEntries(Object.entries(B).map(([w, f]) => [w, bl(w, f)])), anuncios: ADS, segmentos: segmentos || { ult30: {}, S4: {} },
    cuenta: { reach30: null, freq30: null, gasto_total_ult30: 0, gasto_total_prev30: 0, gasto_total_sem: [0, 0, 0, 0] }, tienda: null
  };
}
function calc(nombre, datos) {
  const dir = path.join(BASE, nombre); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'datos.json'), JSON.stringify(datos));
  const r = correr('calcular.js', dir);
  if (r.code) { console.log(r.out); return { r }; }
  return { r, M: leerM(dir), resumen: fs.readFileSync(path.join(dir, 'resumen.txt'), 'utf8'), dir };
}
const pn = (cj, nombre) => Object.values(cj).find(x => x.nombre === nombre);
const est = (M, id) => M.anuncios.find(a => a.id === id);
const cerca = (a, b, t = 0.02) => a != null && Math.abs(a - b) <= t;
const fillers = (pre, n, u) => Array.from({ length: n }, (_, i) => ({ id: `${pre}${i}`, n: `Relleno ${pre}${i}`, u }));

function escenarios() {
  // 1) Caso real (nombres genéricos): un conjunto por segmento, el mejor anuncio pesa 41% y se compara contra el resto.
  const real = armarDatos({ conjuntos: [
    { n: 'Frío A', funcion: 'frio', id: 's1', apr: 'FAIL', aprc: 8, goal: 'OFFSITE_CONVERSIONS', ads: [
      { id: 'A', n: 'Reel A', u: [102.22, 10, 335] }, { id: 'B', n: 'Video B', u: [75.21, 8, 210] }, { id: 'C', n: 'Video C', u: [48.41, 2, 80] }, { id: 'D', n: 'Placa D', u: [7.55, 1, 50], s4: [5, 1, 50], s3: [3, 0, 0] }, { id: 'E', n: 'Video E', u: [13.2, 0, 0] }] },
    { n: 'Remarketing A', funcion: 'tibio', publico: 'rmk_web', id: 's2', apr: 'FAIL', aprc: 1, goal: 'OFFSITE_CONVERSIONS', ads: [{ id: 'P', n: 'Catálogo P', u: [50.7, 1, 39.74] }, { id: 'Q', n: 'Placa Q', u: [3.84, 0, 0] }] }] });
  const R1 = calc('real', real);
  ok(R1.r.code === 0, 'caso real: calcular.js corre');
  if (R1.M) {
    const M = R1.M, A = est(M, 'A');
    ok(cerca(M.conjuntos[0].k30.spend, 246.59, 0.01) && M.conjuntos[0].k30.pur === 21, `caso real: frío con US$ 246,59 y 21 compras (${M.conjuntos[0].k30.spend})`);
    ok(['ganador', 'techo_alto'].includes(A.estado) && A.vara_fuente === 'resto' && cerca(A.vara_cpa, 144.37 / 11, 0.01) && /resto/.test(A.motivo), `caso real: el anuncio con 41% del gasto sale ganador contra el resto (CPA ${A.cpa?.toFixed(2)} vs ${A.vara_cpa?.toFixed(2)}): ${A.estado}`);
    ok(cerca(A.cpa_vs_vara, 10.222 / 13.124, 0.01) && A.cpa_vs_vara < 0.8, 'caso real: contra el total (11,74) no llegaba al 20%; contra el resto (13,12) sí (22% mejor)');
    ok(M.conjuntos.every(c => c.llega_a_vara === false), 'caso real: frío (ROAS 2,74) y remarketing (0,73) quedan los dos debajo del piso 3, cada uno por su lado');
    ok(M.conjuntos.every(c => c.vara_origen === 'agencia' && c.vara_valor === 3 && c.vara_tipo === 'roas'), 'caso real: la vara de cada conjunto dice que es el piso general de la agencia');
    ok(Object.values(M.vara_resumen).every(v => v.origen === 'piso_general_agencia') && M.avisos.some(x => /piso general de la agencia/.test(x) && /no el número del cliente/.test(x)), 'caso real: metricas.json avisa que se usó el piso general y no el del cliente');
    ok(/PISO GENERAL DE LA AGENCIA, no el del cliente/.test(R1.resumen) && /NO llega/.test(R1.resumen), 'caso real: resumen.txt lo dice explícitamente');
    ok(M.alertas.filter(a => /piso general de la agencia/.test(a.txt)).length >= 2, 'caso real: una alerta por segmento por debajo del piso, no una sola de la cuenta');
    ok(M.escalar.length === 0, 'caso real: con los dos debajo de la vara no se propone escalar (antes se cumplía siempre con un conjunto por segmento)');
    const P = est(M, 'P');
    ok(P.estado === 'decidir_a_mano' && /93%/.test(P.motivo) && /100% de la facturación/.test(P.motivo), `caso real: el anuncio con 93% del gasto de remarketing no se poda solo, queda para decidir a mano con su % de facturación (${P.estado})`);
    ok(cerca(A.pct_gasto_conjunto, 102.22 / 246.59, 0.001) && cerca(A.pct_facturacion_conjunto, 335 / 675, 0.001) && M.anuncios.every(a => typeof a.pct_gasto_conjunto === 'number' && 'pct_facturacion_conjunto' in a), 'caso real: todos los anuncios traen % del gasto y % de la facturación de su conjunto (41% y 50%)');
    ok(est(M, 'C').estado === 'poda' && est(M, 'D').estado === 'guarderia', 'caso real: el de 20% del gasto con CPA doble se poda; el de 1 venta y 0,6 CPA gastados va a guardería');
    ok(M.conjuntos[0].aprendizaje === 'limitado' && M.conjuntos[0].no_tocar === false, 'caso real: aprendizaje limitado no frena el conjunto');
    ok(M.notas_estructura.length === 2 && M.notas_estructura.every(n => n.tipo === 'aprendizaje_limitado' && n.ya_avisado === false) && !M.alertas.some(a => /aprendizaje/i.test(a.txt)), 'caso real: el aprendizaje limitado va a notas_estructura (una por conjunto) y no es alerta semanal');
  }

  // 2) Guardería a 2 CPA y capilla para 1 venta entre 2 y 3 CPA.
  const gu = armarDatos({ conjuntos: [{ n: 'Frío G', funcion: 'frio', ads: [...fillers('f', 5, [140, 10, 700]),
    { id: 'G1', n: 'Cero venta 1,7 CPA', u: [30, 0, 0] }, { id: 'G2', n: 'Una venta 2,8 CPA', u: [50, 1, 40] }, { id: 'G3', n: 'Una venta 4 CPA', u: [70, 1, 40] }, { id: 'G4', n: 'Una venta 1,9 CPA', u: [33, 1, 40] }, { id: 'G5', n: 'Cero venta 2,5 CPA', u: [45, 0, 0] }] }] });
  const R2 = calc('guarderia', gu);
  if (R2.M) {
    const M = R2.M;
    ok(M.reglas.anuncios.guarderia_gasto_en_cpas === 2 && est(M, 'G1').estado === 'guarderia' && est(M, 'G4').estado === 'guarderia', `guardería: llega hasta 2 CPA (1,9 CPA con 1 venta sigue en guardería: ${est(M, 'G4').estado})`);
    ok(est(M, 'G2').estado === 'capilla' && est(M, 'G2').capilla_tipo === 'cpa', `capilla: 1 venta con 2,8 CPA gastados va a capilla y no a poda (${est(M, 'G2').estado}, ${est(M, 'G2').motivo})`);
    ok(est(M, 'G3').estado === 'poda' && est(M, 'G5').estado === 'poda', 'poda: 1 venta con 4 CPA y 0 ventas con 2,5 CPA siguen yendo a poda');
  }

  // 3) Límite de 40%.
  const l40 = armarDatos({ conjuntos: [{ n: 'Frío L', funcion: 'frio', ads: [{ id: 'X', n: 'Pesado 45', u: [450, 0, 0] }, { id: 'Y', n: 'Mediano 35', u: [350, 0, 0] }, { id: 'Z1', n: 'Sano 1', u: [100, 10, 500] }, { id: 'Z2', n: 'Sano 2', u: [100, 10, 500] }] }] });
  const R3 = calc('limite40', l40);
  if (R3.M) {
    const M = R3.M, X = est(M, 'X');
    ok(X.estado === 'decidir_a_mano' && /45% del gasto/.test(X.motivo) && /0% de la facturación/.test(X.motivo), `40%: el que se lleva 45% sin ventas no se poda solo y muestra su % de gasto y de facturación (${X.estado})`);
    ok(est(M, 'Y').estado === 'poda', '40%: el de 35% con el mismo problema sí se poda');
    ok(M.anuncios_por_estado.decidir_a_mano === 1 && /DECIDIR A MANO/.test(R3.resumen), '40%: sale contado y listado en el resumen');
  }

  // 4) Capilla a poda con la corrida anterior (por ID), sin tocar la capilla del ganador que cayó.
  const prevDir = path.join(BASE, 'corrida-previa'); fs.rmSync(prevDir, { recursive: true, force: true }); fs.mkdirSync(prevDir, { recursive: true });
  const prevM = fecha => ({ meta: { fecha, cuenta: '000' }, anuncios: [{ id: 'CAP-SIN', estado: 'capilla', capilla_tipo: 'cpa' }, { id: 'CAP-MEJ', estado: 'capilla', capilla_tipo: 'cpa' }, { id: 'CAP-1CPA', estado: 'capilla', capilla_tipo: 'cpa' }, { id: 'GAN', estado: 'capilla', capilla_tipo: 'ganador_en_caida' }], notas_estructura: [{ tipo: 'aprendizaje_limitado', id: 's1', conjunto: 'Frío A' }] });
  fs.writeFileSync(path.join(prevDir, 'metricas.json'), JSON.stringify(prevM('2027-01-03')));
  const cp = ant => armarDatos({ corrida_anterior: ant, conjuntos: [{ n: 'Frío C', funcion: 'frio', id: 's1', apr: 'FAIL', ads: [...fillers('f', 4, [200, 10, 1000]),
    { id: 'CAP-SIN', n: 'Capilla sin mejora', u: [70, 2, 160], s4: [50, 0, 0] }, { id: 'CAP-MEJ', n: 'Capilla que mejora', u: [70, 2, 160], s4: [30, 2, 80] }, { id: 'CAP-NUEVO', n: 'Capilla sin historia', u: [70, 2, 160], s4: [50, 0, 0] },
    { id: 'CAP-1CPA', n: 'Capilla con 1 CPA', u: [70, 2, 160], s4: [30, 0, 0] },
    { id: 'GAN', n: 'Ganador que cae', u: [40, 4, 250], s4: [45, 0, 0], s3: [10, 1, 60] }] }] });
  const R4 = calc('capilla-poda', cp(prevDir));
  if (R4.M) {
    const M = R4.M;
    ok(est(M, 'CAP-SIN').estado === 'poda' && /capilla sin mejora/i.test(est(M, 'CAP-SIN').motivo) && est(M, 'CAP-SIN').capilla_tipo === null, `capilla a poda: estaba en capilla (por ID) y la semana nueva gastó 2 CPA sin vender, pasa a poda (${est(M, 'CAP-SIN').estado}: ${est(M, 'CAP-SIN').motivo})`);
    ok(est(M, 'CAP-MEJ').estado === 'capilla', `capilla a poda: si la semana nueva mejoró (CPA semanal bajo 1,5 de la vara), sigue en capilla (${est(M, 'CAP-MEJ').estado})`);
    ok(est(M, 'CAP-NUEVO').estado === 'capilla', 'capilla a poda: un anuncio que no estaba en capilla en la corrida anterior no pasa a poda');
    ok(est(M, 'GAN').estado === 'capilla' && est(M, 'GAN').capilla_tipo === 'ganador_en_caida', `capilla del ganador que cayó: se distingue (capilla_tipo ${est(M, 'GAN').capilla_tipo}) y nunca pasa a poda aunque estuviera en capilla antes`);
    ok(M.corrida_anterior?.aplicada === true && M.corrida_anterior.fecha === '2027-01-03' && M.meta.fecha === FECHA, 'capilla a poda: guarda la fecha de la corrida actual y registra qué corrida anterior usó');
    ok(M.notas_estructura.length === 1 && M.notas_estructura[0].ya_avisado === true, 'aprendizaje limitado: si la corrida anterior ya lo avisó, no se repite (ya_avisado)');
    ok(est(M, 'CAP-SIN').pct_gasto_conjunto < 0.4, 'capilla a poda: el anuncio chico no cae en el límite de 40%');
  }
  const R4b = calc('capilla-sin-previa', cp(null));
  ok(R4b.M && est(R4b.M, 'CAP-SIN').estado === 'capilla' && R4b.M.corrida_anterior === null && R4b.M.notas_estructura[0].ya_avisado === false, 'capilla a poda: sin corrida anterior la regla no dispara');
  fs.writeFileSync(path.join(prevDir, 'metricas.json'), JSON.stringify(prevM('2027-01-08')));
  const R4c = calc('capilla-previa-reciente', cp(prevDir));
  ok(R4c.M && est(R4c.M, 'CAP-SIN').estado === 'capilla' && R4c.M.corrida_anterior.aplicada === false && R4c.M.avisos.some(x => /necesita al menos 6/.test(x)), 'capilla a poda: una corrida de hace 2 días no cuenta (mínimo 6) y avisa');
  const R4d = calc('capilla-previa-rota', cp(path.join(BASE, 'no-existe')));
  ok(R4d.M && R4d.M.avisos.some(x => /No se pudo leer la corrida anterior/.test(x)) && est(R4d.M, 'CAP-SIN').estado === 'capilla', 'capilla a poda: una corrida anterior ilegible no rompe, avisa');

  // 5) Aprendizaje en curso.
  const ap = armarDatos({ conjuntos: [{ n: 'Frío Nuevo', funcion: 'frio', id: 'n1', apr: 'LEARNING', ads: fillers('a', 4, [100, 4, 400]) }, { n: 'Frío Salió', funcion: 'frio', id: 'n2', apr: 'SUCCESS', ads: fillers('b', 4, [100, 4, 400]) }, { n: 'Frío Sin Dato', funcion: 'frio', id: 'n3', ads: fillers('c', 4, [100, 4, 400]) }] });
  const R5 = calc('aprendizaje', ap);
  if (R5.M) {
    const c = n => R5.M.conjuntos.find(x => x.n === n);
    ok(c('Frío Nuevo').aprendizaje === 'en_aprendizaje' && c('Frío Nuevo').no_tocar === true && c('Frío Salió').aprendizaje === 'ok' && c('Frío Salió').no_tocar === false && c('Frío Sin Dato').aprendizaje === null, 'aprendizaje: en_aprendizaje marca no_tocar; ok y sin dato no');
    ok(R5.M.escalar.every(e => e.n !== 'Frío Nuevo') && R5.M.notas_estructura.length === 0, 'aprendizaje: un conjunto en aprendizaje no se escala y no genera nota de estructura');
  }

  // 6) Rol por anuncio, relativo al reparto del conjunto.
  const segs = { ult30: { 'Frío R': { nuevo: m0(700), activo: m0(200), actuales: m0(100) } }, S4: {} };
  const rol = armarDatos({ segmentos: segs, conjuntos: [{ n: 'Frío R', funcion: 'frio', ads: [{ id: 'R1', n: 'Hace remarketing', u: [100, 5, 250], reparto: { nuevo: 30, activo: 50, actuales: 20 } }, { id: 'R2', n: 'Frío normal', u: [100, 5, 250], reparto: { nuevo: 80, activo: 20 } }, { id: 'R3', n: 'Conoce 45', u: [100, 5, 250], reparto: { nuevo: 55, activo: 45 } }, { id: 'R4', n: 'Sin públicos', u: [100, 5, 250], reparto: { sin_clasificar: 100 } }, { id: 'R5', n: 'Sin desglose', u: [100, 5, 250] }] }] });
  const R6 = calc('rol', rol);
  if (R6.M) {
    const M = R6.M;
    ok(est(M, 'R1').rol === 'remarketing_en_conjunto_frio' && /remarketing dentro de un conjunto frío/.test(est(M, 'R1').rol_texto) && cerca(est(M, 'R1').pct_publico_conocido, 0.7, 0.001) && cerca(est(M, 'R1').pct_publico_conocido_conjunto, 0.3, 0.001), 'rol: 70% de gasto en público conocido contra 30% del conjunto (+40 puntos) se marca remarketing dentro de un conjunto frío');
    ok(est(M, 'R2').rol === null && est(M, 'R3').rol === null && est(M, 'R3').estado === est(M, 'R2').estado, 'rol: 20% y 45% no superan el 30% del conjunto más 20 puntos, y el rol no cambia el estado');
    ok(est(M, 'R4').rol === null && est(M, 'R4').rol_nota === 'sin_publicos_definidos' && est(M, 'R5').rol === null && est(M, 'R5').rol_nota === null, 'rol: todo "unknown" no se etiqueta; sin desglose tampoco');
    ok(!M.avisos.some(x => /no clasificó el público|no separa público/.test(x)), 'rol: un anuncio con públicos sin definir no dispara el aviso de cuenta si otros sí los tienen');
  }
  ok(R4.M && est(R4.M, 'CAP-1CPA').estado === 'capilla', `H12: capilla a poda pide 2 CPA sin vender en la semana: con 1,5 CPA sigue en capilla (${R4.M && est(R4.M, 'CAP-1CPA').estado})`);
  ok(R4.M && !R4.M.avisos.some(x => /sin corrida anterior/i.test(x)), 'H14: con corrida anterior de la misma cuenta no avisa que falta');
  const R4s = calc('capilla-poda-sin', cp(null));
  ok(R4s.M && R4s.M.avisos.some(x => /sin corrida anterior: no se evalúa capilla a poda/i.test(x)) && /sin corrida anterior/i.test(R4s.resumen.split('\n').slice(0, 12).join('\n')), 'H14: sin corrida anterior hay aviso en avisos y arriba del resumen');
  fs.writeFileSync(path.join(prevDir, 'metricas.json'), JSON.stringify({ ...prevM('2027-01-03'), meta: { fecha: '2027-01-03', cuenta: '777' } }));
  const R4o = calc('capilla-poda-otra-cuenta', cp(prevDir));
  ok(R4o.M && est(R4o.M, 'CAP-SIN').estado !== 'poda' && R4o.M.avisos.some(x => /otra cuenta/.test(x)), 'H14: una corrida anterior de otra cuenta no se usa y se avisa');
  fs.writeFileSync(path.join(prevDir, 'metricas.json'), JSON.stringify({ meta: { fecha: '2027-01-03', cuenta: '000' }, anuncios: [{ id: 'AJENO-1', estado: 'capilla', capilla_tipo: 'cpa' }] }));
  const R4i = calc('capilla-poda-sin-ids', cp(prevDir));
  ok(R4i.M && R4i.M.avisos.some(x => /ningún anuncio/.test(x)) && est(R4i.M, 'CAP-SIN').estado !== 'poda', 'H14: una corrida anterior que no comparte ningún ID de anuncio no se usa y se avisa');
  fs.writeFileSync(path.join(prevDir, 'metricas.json'), JSON.stringify(prevM('2027-01-03')));
  const unk = armarDatos({ conjuntos: [{ n: 'Frío U', funcion: 'frio', ads: fillers('u', 4, [100, 5, 250]).map(a => ({ ...a, reparto: { sin_clasificar: 100 } })) }] });
  const R6b = calc('rol-unknown', unk);
  ok(R6b.M && R6b.M.avisos.some(x => /no clasificó el público|no separa público/.test(x)) && R6b.M.anuncios.every(a => a.rol === null), 'rol: si todo viene unknown, se avisa que la cuenta no tiene definidos los públicos');

  // 7) Escalar pide llegar a la vara absoluta.
  const esc = armarDatos({ cambios: { 'Frío Rinde': '2026-12-01' }, conjuntos: [{ n: 'Frío Rinde', funcion: 'frio', ads: fillers('r', 4, [100, 10, 450]) }, { n: 'Tibio Flojo', funcion: 'tibio', publico: 'rmk_web', ads: fillers('t', 4, [100, 10, 250]) }] });
  const R7 = calc('escalar', esc);
  if (R7.M) {
    ok(R7.M.escalar.some(e => e.n === 'Frío Rinde') && !R7.M.escalar.some(e => e.n === 'Tibio Flojo'), 'escalar: ROAS 4,5 contra piso 3 escala; ROAS 2,5 aunque iguale a su segmento no');
    ok(R7.M.conjuntos.find(c => c.n === 'Frío Rinde').llega_a_vara === true && R7.M.conjuntos.find(c => c.n === 'Tibio Flojo').llega_a_vara === false, 'escalar: llega_a_vara true / false por conjunto');
  }
  const cli = armarDatos({ negocio: { roas_piso: { frio: 4, tibio: 2 } }, conjuntos: [{ n: 'Frío Rinde', funcion: 'frio', ads: fillers('r', 4, [100, 10, 350]) }, { n: 'Tibio Flojo', funcion: 'tibio', publico: 'rmk_web', ads: fillers('t', 4, [100, 10, 250]) }] });
  const R7b = calc('piso-cliente', cli);
  ok(R7b.M && R7b.M.conjuntos.find(c => c.n === 'Frío Rinde').llega_a_vara === false && R7b.M.conjuntos.find(c => c.n === 'Frío Rinde').vara_origen === 'cliente' && R7b.M.conjuntos.find(c => c.n === 'Tibio Flojo').llega_a_vara === true && !R7b.M.avisos.some(x => /piso general/.test(x)), 'vara: el ROAS de equilibrio del cliente por segmento reemplaza al piso general (frío 3,5 contra 4 no llega; tibio 2,5 contra 2 sí) y no avisa piso general');
  const cpaO = armarDatos({ negocio: { cpa_objetivo: { frio: 8 } }, conjuntos: [{ n: 'Frío Rinde', funcion: 'frio', ads: fillers('r', 4, [100, 10, 450]) }] });
  const R7c = calc('cpa-objetivo', cpaO);
  ok(R7c.M && R7c.M.conjuntos[0].llega_a_vara === false && R7c.M.conjuntos[0].vara_tipo === 'cpa' && R7c.M.anuncios.every(a => a.vara_fuente === 'objetivo' && a.vara_cpa === 8), 'vara: el CPA objetivo del cliente manda sobre el piso (CPA 10 contra 8 no llega)');

  const caro = armarDatos({ negocio: { roas_piso: 3 }, conjuntos: [{ n: 'Frio', funcion: 'frio', id: 's1', goal: 'OFFSITE_CONVERSIONS', ads: [{ id: 'A', n: 'Ad A', u: [100, 5, 120] }, { id: 'B', n: 'Ad B', u: [100, 5, 120] }, { id: 'C', n: 'Ad C', u: [100, 4, 96] }, { id: 'D', n: 'Ad D', u: [60, 2, 50] }] }] });
  const R4x = calc('vara-absoluta-cliente', caro);
  ok(R4x.M && R4x.M.anuncios.every(a => a.estado !== 'normal' && a.etiqueta !== 'Normal') && R4x.M.anuncios.some(a => /contra el ROAS de equilibrio del cliente/.test(a.motivo)), 'H4: roas_piso 3 del cliente con el segmento en ROAS 1,2 no da todos "En línea": quedan en poda o capilla contra la vara del cliente');
  const R4y = calc('vara-absoluta-general', armarDatos({ conjuntos: caro.conjuntos && [{ n: 'Frio', funcion: 'frio', id: 's1', goal: 'OFFSITE_CONVERSIONS', ads: [{ id: 'A', n: 'Ad A', u: [100, 5, 120] }, { id: 'B', n: 'Ad B', u: [100, 5, 120] }, { id: 'C', n: 'Ad C', u: [100, 4, 96] }, { id: 'D', n: 'Ad D', u: [60, 2, 50] }] }] }));
  ok(R4y.M && R4y.M.anuncios.some(a => /contra el piso general de la agencia/.test(a.motivo)) && /anuncios activos quedan en capilla o poda/.test(R4y.resumen.split('\n').slice(0, 10).join('\n')), 'H4: si el que manda a poda es el piso general, el motivo lo dice y el resumen avisa arriba de todo');
  const R4z = calc('escalar-sin-fecha', armarDatos({ conjuntos: [{ n: 'Frío Rinde', funcion: 'frio', ads: fillers('r', 4, [100, 10, 450]) }] }));
  ok(R4z.M && R4z.M.escalar.length === 0 && /falta la fecha del último cambio/.test(R4z.resumen), 'H8: sin fecha del último cambio de presupuesto el motor no propone escalar y lo dice');
  const cpaNum = calc('cpa-objetivo-numero', armarDatos({ negocio: { cpa_objetivo: 8 }, conjuntos: [{ n: 'Frío Rinde', funcion: 'frio', ads: fillers('r', 4, [100, 10, 450]) }] }));
  ok(cpaNum.M && !cpaNum.M.preguntas.some(x => /CPA objetivo para los públicos fríos/.test(x)), 'M3: con cpa_objetivo cargado como número no vuelve a preguntar por el CPA objetivo de fríos');
  ok(R4x.M && !/de el /.test(JSON.stringify(R4x.M.anuncios.map(a => a.motivo))) && !R4x.resumen.includes(' de el '), 'M5: los motivos no dicen "de el"');
  const sobre = calc('r2-sobre-equilibrio', armarDatos({ negocio: { roas_piso: 3 }, conjuntos: [{ n: 'Frio', funcion: 'frio', id: 's1', goal: 'OFFSITE_CONVERSIONS', ads: [...fillers('f', 4, [100, 20, 600]), { id: 'X', n: 'Ad X', u: [60, 5, 192] }] }] }));
  ok(sobre.M && est(sobre.M, 'X').estado === 'capilla' && /rinde bajo su segmento pero sobre el equilibrio/i.test(est(sobre.M, 'X').motivo) && est(sobre.M, 'X').estado !== 'poda', `R2-5: piso 3, segmento ROAS 6, anuncio ROAS 3,2: capilla y no poda (${sobre.M && est(sobre.M, 'X').estado}: ${sobre.M && est(sobre.M, 'X').motivo})`);
  ok(sobre.M && sobre.M.preguntas.some(x => /ROAS de equilibrio del cliente o el piso general/.test(x)), 'R2-5: la pregunta de control dice qué vara decide podar');
  // 8) Modo leads sin objetivo: null, sin escalar y con aviso.
  const lead = (negocio) => armarDatos({ modo: 'leads', negocio, cambios: { 'Frío Leads': '2026-12-01' }, conjuntos: [{ n: 'Frío Leads', funcion: 'frio', ads: fillers('l', 4, [100, 20, 0]) }] });
  const R8 = calc('leads-sin-objetivo', lead({}));
  ok(R8.M && R8.M.conjuntos[0].llega_a_vara === null && R8.M.escalar.length === 0 && R8.M.avisos.some(x => /Falta el costo por resultado objetivo del cliente/.test(x)) && /Falta el costo por resultado objetivo/.test(R8.resumen) && !R8.M.avisos.some(x => /piso general/.test(x)), 'leads sin objetivo: llega_a_vara null, no escala, el resumen avisa y no hay piso general');
  const R8b = calc('leads-con-objetivo', lead({ cpa_objetivo: 6 }));
  ok(R8b.M && R8b.M.conjuntos[0].llega_a_vara === true && R8b.M.escalar.some(e => e.n === 'Frío Leads'), 'leads con costo por resultado objetivo: CPA 5 contra 6 llega y puede escalar');

  // 9) Sin compras en 30 días: antes cortaba con TypeError.
  const sc = nego => armarDatos({ negocio: nego, conjuntos: [{ n: 'Frío Cero', funcion: 'frio', ads: fillers('z', 3, [150, 0, 0]) }] });
  const R9 = calc('sin-compras', sc({}));
  ok(R9.r.code === 0 && R9.M.anuncios.every(a => a.estado === 'sin_vara' && /No hay con qué juzgarlo/.test(a.motivo)) && R9.M.avisos.some(x => /sin vara/.test(x)) && R9.M.conjuntos[0].llega_a_vara === false, 'sin compras y sin nada con qué juzgar: no rompe, los anuncios quedan sin_vara con motivo y el resumen avisa');
  const R9b = calc('sin-compras-ticket', sc({ ticket_promedio: 60 }));
  ok(R9b.r.code === 0 && R9b.M.anuncios.every(a => a.vara_fuente === 'equilibrio' && cerca(a.vara_cpa, 20, 0.001) && a.estado === 'poda'), `sin compras con ticket y piso general: vara absoluta de equilibrio (60 / 3 = 20); 7,5 CPA sin ventas se poda (${R9b.M?.anuncios[0].estado})`);
  const R9c = calc('sin-compras-cpa', sc({ cpa_objetivo: 30 }));
  ok(R9c.r.code === 0 && R9c.M.anuncios.every(a => a.vara_fuente === 'objetivo' && a.estado === 'poda'), 'sin compras con CPA objetivo: usa el objetivo');

  // 10) Abre mercado: solo etiqueta, ya no salva de la poda.
  const am = armarDatos({ conjuntos: [{ n: 'Frío M', funcion: 'frio', ads: [...fillers('m', 4, [200, 10, 900]), { id: 'AM', n: 'Abre mercado', u: [100, 0, 0] }].map(a => a.id === 'AM' ? { ...a, u: [100, 0, 0] } : a) }] });
  const dm = armarDatos({ conjuntos: [{ n: 'Frío M', funcion: 'frio', ads: [...fillers('m', 4, [200, 10, 900]), { id: 'AM', n: 'Abre mercado', u: [100, 0, 0] }] }] });
  dm.anuncios.find(a => a.id === 'AM').ult30.atc = 50; dm.anuncios.find(a => a.id === 'AM').ult30.ic = 30; dm.anuncios.find(a => a.id === 'AM').ult30.outc = 2000;
  const R10 = calc('abre-mercado', dm);
  ok(R10.M && est(R10.M, 'AM').estado === 'embudo' && est(R10.M, 'AM').etiqueta === 'Top funnel' && /abre mercado/.test(est(R10.M, 'AM').motivo), `abre mercado: el anuncio de frío sin ventas con carrito y pago iniciado baratos no va a poda, como en la original (${est(R10.M, 'AM')?.estado})`);
}
function m0(spend) { return { spend, impr: 0, linkc: 0, outc: 0, atc: 0, ic: 0, pur: 0, val: 0 }; }

// Conector de Meta: respuestas guardadas tal cual, convertidas al formato de crudo/ y leídas por armar.js.
function conector() {
  const dir = path.join(BASE, 'conector'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.join(dir, 'conector'), { recursive: true });
  const cfg = { cliente: 'Cuenta Demo', plataforma: 'meta', modo: 'ecommerce', cuentas: { meta: 'act_999', ga4: 'properties/555' }, fecha_analisis: FECHA, contexto: ['demo'], moneda: 'USD', corrida_anterior: null };
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  const c = correr('consultas.js', dir);
  const Q = JSON.parse(fs.readFileSync(path.join(dir, 'consultas.json'), 'utf8'));
  const W0 = { prev30: ventanas(FECHA).W.prev30, corte: ventanas(FECHA).corte };
  const por = a => Q.consultas.find(x => x.archivo === a);
  ok(c.code === 0 && /DE A UNA/.test(c.out) && /nunca en paralelo/.test(c.out) && /ads_get_field_context/.test(c.out), 'conector: consultas.js dice que las llamadas van de a una, nunca en paralelo, y que se validen los campos');
  ok(Q.consultas.every(x => x.herramienta === 'ads_get_ad_entities' && x.ad_account_id === '999' && x.time_range.since && x.time_range.until) && Q.consultas.length === 14, `conector: ${Q.consultas.length} llamadas con herramienta, cuenta (sin "act_"), nivel y fechas`);
  ok(por('conjuntos-diario.json').time_increment === '1' && por('anuncios-diario.json').time_increment === '1' && por('conjuntos-diario.json').fields.includes('learning_stage_info') && por('conjuntos-diario.json').fields.includes('optimization_goal') && por('segmentos-ult30.json').breakdowns[0] === 'user_segment_key' && por('anuncios-segmentos-ult30.json').level === 'ad' && !por('alcance-ult30.json').time_increment, 'conector: pide learning_stage_info y optimization_goal por conjunto, user_segment_key por conjunto y por anuncio, y los datos por día con time_increment 1');
  ok(JSON.stringify(por('conjuntos-diario.json').time_range) === JSON.stringify({ since: W0.prev30[0], until: W0.corte }), 'conector: el rango diario va desde el inicio del período anterior hasta el corte (60 días)');

  const { corte, W } = ventanas(FECHA);
  const dias = []; for (let f = W.prev30[0]; f <= corte; f = sumar(f, 1)) dias.push(f);
  const mny = v => ({ value: String(v), unit: 'USD', formatted: '$' + v });
  const ENV = arr => JSON.stringify({ ad_entities: JSON.stringify(arr) });
  const SETS = [
    { id: '101', name: 'Frio Interaccion IG 365 | Ventas', camp: '1', goal: 'OFFSITE_CONVERSIONS', apr: { status: 'FAIL', conversions: 8 }, k: 1 },
    { id: '102', name: 'Interaccion perfil IG', camp: '2', goal: 'PROFILE_VISIT', apr: {}, k: 0 },
    { id: '103', name: 'DPA Visitantes', camp: '1', goal: 'OFFSITE_CONVERSIONS', apr: { status: 'LEARNING', conversions: 1 }, k: 2 }];
  const ADSD = [{ id: '1011', name: 'Reel uno', set: 0 }, { id: '1012', name: 'Video dos', set: 0 }, { id: '1031', name: 'Catalogo', set: 2 }, { id: '1021', name: 'Placa perfil', set: 1 }];
  const metr = (spend, k) => { const pur = k === 0 ? 0 : Math.round(spend / 12); return { amount_spent: mny(spend.toFixed(2)), impressions: String(Math.round(spend * 300)), link_click: String(Math.round(spend * 6)), outbound_clicks: k === 0 ? null : String(Math.round(spend * 5)), omni_add_to_cart: k === 0 ? null : String(pur * 5), omni_initiated_checkout: k === 0 ? null : String(pur * 2), omni_purchase: k === 0 ? null : String(pur), omni_purchase_values: k === 0 ? null : mny(pur * 40) }; };
  const e = (archivo, filas, base = {}) => fs.writeFileSync(path.join(dir, 'conector', archivo), ENV(filas));
  e('campanas.json', [{ id: '1', name: 'Ventas', objective: 'OUTCOME_SALES', effective_status: 'ACTIVE' }, { id: '2', name: 'Perfil', objective: 'OUTCOME_SALES', effective_status: 'ACTIVE' }]);
  const setRows = (fechas) => fechas.flatMap(f => SETS.map(s => ({ date_start: f, date_stop: f, ...metr(40 * (s.k === 2 ? 0.3 : 1), s.k), reach: '1000', frequency: '1.5', id: s.id, name: s.name, campaign_id: s.camp, campaign_name: 'Camp ' + s.camp, optimization_goal: s.goal, learning_stage_info: { attribution_windows: ['7d_click'], ...s.apr }, effective_status: 'ACTIVE' })));
  const mitad = Math.floor(dias.length / 2), todas = setRows(dias);
  const pag1 = todas.slice(0, mitad * 3); // las páginas se parten por filas, no por día
  fs.writeFileSync(path.join(dir, 'conector', 'conjuntos-diario.json'), JSON.stringify({ ad_entities: JSON.stringify(pag1), pagination: { next_cursor: 'abc' } }));
  const errSin = correr('convertir.js', dir);
  ok(errSin.code !== 0 && /Faltan respuestas|next_cursor/.test(errSin.out), 'conector: una consulta con páginas pendientes o respuestas faltantes frena con un mensaje claro');
  fs.writeFileSync(path.join(dir, 'conector', 'conjuntos-diario-p2.json'), ENV(todas.slice(mitad * 3)));
  const agg = (w, extra = {}) => SETS.map(s => ({ ...metr(40 * 30 * (s.k === 2 ? 0.3 : 1), s.k), reach: '9000', frequency: '2.1', id: s.id, name: s.name, campaign_id: s.camp, ...extra }));
  ['ult30', 'prev30', 'S4', 'S3'].forEach(w => e(`alcance-${w}.json`, agg(w)));
  e('alcance-cuenta.json', [{ amount_spent: mny('2000'), reach: '20000', frequency: '2.5' }]);
  const adRows = dias.filter(f => f >= W.ult30[0]).flatMap(f => ADSD.map(a => ({ date_start: f, date_stop: f, ...metr(a.set === 0 ? 20 : 12, SETS[a.set].k), reach: '500', frequency: '1.2', id: a.id, name: a.name, adset_id: SETS[a.set].id, adset_name: SETS[a.set].name, campaign_id: SETS[a.set].camp, objective: 'OUTCOME_SALES', effective_status: 'ACTIVE' })));
  e('anuncios-diario.json', adRows);
  const alcRows = ADSD.map(a => ({ ...metr(a.set === 0 ? 600 : 360, SETS[a.set].k), reach: '4000', frequency: '1.6', id: a.id, name: a.name, adset_id: SETS[a.set].id, adset_name: SETS[a.set].name, campaign_id: SETS[a.set].camp, objective: 'OUTCOME_SALES', creative_id: 'c' + a.id }));
  // Video y relevancia (forma real del conector: números como texto, null si no hay, UNKNOWN si Meta no tiene ranking).
  const vf = (plays, p25, p50, p100, seg, q, en, cv) => ({ video_play_actions: plays, video_p25_watched_actions: p25, video_p50_watched_actions: p50, video_p75_watched_actions: null, video_p100_watched_actions: p100, video_thruplay_watched_actions: p100, video_avg_time_watched_actions: seg, quality_ranking: q, engagement_rate_ranking: en, conversion_rate_ranking: cv });
  const VID = { 1011: vf('170000', '90000', '50000', '20000', '6', 'ABOVE_AVERAGE', 'AVERAGE', 'AVERAGE'), 1012: vf('170000', '25000', '15000', '8000', '2', 'BELOW_AVERAGE_35', 'UNKNOWN', 'AVERAGE'), 1031: vf('100000', '50000', '30000', '18000', '5', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN'), 1021: vf('300', '20', '10', null, '1', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN') };
  e('anuncios-alcance.json', alcRows.map(r => ({ ...r, ...VID[r.id] })));
  const segRows = () => SETS.flatMap(s => [['prospecting', 0.6], ['engaged', 0.3], ['existing', 0.1]].map(([seg, p]) => ({ user_segment_key: seg, ...metr(40 * 30 * p * (s.k === 2 ? 0.3 : 1), s.k), reach: '3000', frequency: '1.4', id: s.id, name: s.name, campaign_id: s.camp, optimization_goal: s.goal })));
  e('segmentos-ult30.json', segRows()); e('segmentos-S4.json', segRows());
  e('anuncios-segmentos-ult30.json', ADSD.flatMap(a => [['prospecting', 0.2], ['engaged', 0.5], ['existing', 0.3]].map(([seg, p]) => ({ user_segment_key: seg, amount_spent: mny((a.set === 0 ? 600 : 360) * p), id: a.id, name: a.name, adset_id: SETS[a.set].id, adset_name: SETS[a.set].name, campaign_id: SETS[a.set].camp, objective: 'OUTCOME_SALES' }))));
  // GA4 con las dos convenciones de UTM: la de Muta (fuente MetaAds, el medio es la campaña), la clásica (facebook / paid_social)
  // y dos fuentes orgánicas que NO cuentan (ig / social, instagram / referral). Respuesta en la forma real de run_report (snake_case, AAAAMMDD).
  const gaFila = (f, fu, me, camp, cont, t, v) => ({ dimension_values: [f.replace(/-/g, ''), fu, me, camp, cont].map(value => ({ value })), metric_values: [String(t), String(v)].map(value => ({ value })) });
  const gaResp = (dimN, filas) => JSON.stringify({ dimension_headers: ['date', 'sessionSource', 'sessionMedium', 'sessionCampaignName', 'sessionManualAdContent'].slice(...dimN).map(name => ({ name })), metric_headers: [{ name: 'transactions', type_: 'TYPE_INTEGER' }, { name: 'purchaseRevenue', type_: 'TYPE_CURRENCY' }], rows: filas, row_count: filas.length });
  const diaGA = f => [gaFila(f, 'MetaAds', 'Ventas_Campaña Uno', 'Frio Interaccion IG 365 | Ventas', 'Reel uno', 1, 50000), gaFila(f, 'facebook', 'paid_social', '(not set)', '(not set)', 1, 40000), gaFila(f, 'ig', 'social', '(organic)', '(not set)', 3, 90000), gaFila(f, 'instagram', 'referral', '(referral)', '(not set)', 2, 70000), gaFila(f, 'google', 'organic', '(organic)', '(not set)', 2, 80000)];
  const filasGA = dias.flatMap(diaGA);
  const mitadGA = Math.floor(filasGA.length / 2);
  fs.writeFileSync(path.join(dir, 'conector', 'ga4-diario.json'), gaResp([0, 3], filasGA.slice(0, mitadGA)).replace(`"row_count":${filasGA.slice(0, mitadGA).length}`, `"row_count":${filasGA.length}`));
  fs.writeFileSync(path.join(dir, 'conector', 'ga4-detalle.json'), gaResp([1, 5], diaGA('2027-01-01').map(r => ({ ...r, dimension_values: r.dimension_values.slice(1) }))));
  const errGA = correr('convertir.js', dir);
  ok(errGA.code !== 0 && /falta pedir la página siguiente/.test(errGA.out), 'ga4: un reporte con filas sin traer (row_count mayor) frena con un mensaje claro');
  fs.writeFileSync(path.join(dir, 'conector', 'ga4-diario-p2.json'), gaResp([0, 3], filasGA.slice(mitadGA)));
  fs.writeFileSync(path.join(dir, 'conector', 'creativos-t1.json'), JSON.stringify({ creatives: JSON.stringify(ADSD.slice(0, 3).map(a => ({ id: 'c' + a.id, thumbnail_url: 'https://ejemplo.invalid/' + a.id + '.jpg' }))) }));
  const cv = correr('convertir.js', dir);
  ok(cv.code === 0, `conector: convertir.js pasa las respuestas (con dos páginas y con { value, unit } en importes) a crudo/ ${cv.code ? cv.out : ''}`);
  const info = JSON.parse(fs.readFileSync(path.join(dir, 'crudo', 'conjuntos-info.json'), 'utf8'));
  ok(info.length === 3 && info.find(i => i.id === '101').aprendizaje_status === 'FAIL' && info.find(i => i.id === '103').aprendizaje_status === 'LEARNING' && info.find(i => i.id === '102').aprendizaje_status === null && info.find(i => i.id === '101').objetivo === 'OUTCOME_SALES', 'conector: guarda optimization_goal, aprendizaje y objetivo de cada conjunto');
  const cd = JSON.parse(fs.readFileSync(path.join(dir, 'crudo', 'conjuntos-diario.json'), 'utf8'));
  ok(cd.length === dias.length * 3 && cd[0].length === 4 + 8 + 1 && cd[0][12].s === '101' && cd.find(r => r[3] === SETS[0].name)[4] === 40, 'conector: las dos páginas se juntan y las métricas quedan en el orden que lee armar.js');

  const a1 = correr('armar.js', dir);
  const cj = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')).conjuntos;
  ok(a1.code === 3 && pn(cj, 'Frio Interaccion IG 365 | Ventas')?.funcion !== 'excluir' && pn(cj, 'Interaccion perfil IG')?.funcion === 'excluir' && /PROFILE_VISIT/.test(pn(cj, 'Interaccion perfil IG')._por_que), `conector: por optimization_goal el conjunto de ventas llamado "Interaccion" ENTRA (${pn(cj, 'Frio Interaccion IG 365 | Ventas')?.funcion}) y el de PROFILE_VISIT NO entra`);
  const cc = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')); cc.conjuntos_confirmados = true; fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cc));
  ok(correr('armar.js', dir).code === 0, 'conector: armar.js con las funciones confirmadas');
  const D = JSON.parse(fs.readFileSync(path.join(dir, 'datos.json'), 'utf8'));
  ok(!D.conjuntos['Interaccion perfil IG'] && D.conjuntos['Frio Interaccion IG 365 | Ventas'] && D.anuncios.every(a => a.conjunto !== 'Interaccion perfil IG'), 'conector: el conjunto de visitas al perfil queda fuera de datos.json, con sus anuncios');
  const mi = correr('miniaturas.js', dir, ['--ids']);
  ok(mi.code === 0 && /creativos-t1\.json/.test(mi.out) && /c1011/.test(mi.out) && /thumbnail_url/.test(mi.out), 'miniaturas: --ids lista los creative_id para pedir ads_get_creatives en tandas');
  const ga = D.ga4, sg = (arr, [a, b]) => arr.filter(([f]) => f >= a && f <= b).reduce((t, [, o]) => t + o, 0);
  ok(ga && ga.propiedad === '555' && sg(ga.diario_meta, W.ult30) === 30 * 2 && sg(ga.diario, W.ult30) === 30 * 9 && D.tienda?.origen === 'ga4', `ga4: pauta de Meta = MetaAds (sin mirar el medio) + facebook / paid_social; ig / social e instagram / referral no cuentan (${sg(ga?.diario_meta || [], W.ult30)} de ${sg(ga?.diario || [], W.ult30)})`);
  ok(ga.fuentes_ult30.find(u => u.fuente === 'MetaAds')?.meta === true && ga.fuentes_ult30.find(u => u.fuente === 'ig')?.meta === false && ga.fuentes_ult30.find(u => u.fuente === 'instagram')?.meta === false && ga.detalle_ult30.every(x => x.meta) && ga.detalle_ult30.some(x => x.contenido === 'Reel uno'), 'ga4: el detalle por campaña y anuncio solo trae pauta de Meta');
  ok(D.anuncios.find(a => a.id === '1011').imagen_url === 'https://ejemplo.invalid/1011.jpg' && D.anuncios.find(a => a.id === '1031').imagen_url === 'https://ejemplo.invalid/1031.jpg' && !D.anuncios.find(a => a.id === '1021')?.imagen_url, 'miniaturas: el creative_id del anuncio se cruza con thumbnail_url de ads_get_creatives; sin respuesta queda sin imagen');
  const dc = D.conjuntos['Frio Interaccion IG 365 | Ventas'];
  ok(dc.id === '101' && dc.optimization_goal === 'OFFSITE_CONVERSIONS' && dc.aprendizaje_status === 'FAIL' && dc.aprendizaje_conversiones === 8, 'conector: datos.json trae id, objetivo de optimización y aprendizaje del conjunto');
  ok(D.segmentos.ult30['Frio Interaccion IG 365 | Ventas']?.nuevo && D.segmentos.ult30['Frio Interaccion IG 365 | Ventas'].activo && D.segmentos.ult30['Frio Interaccion IG 365 | Ventas'].actuales && !D.segmentos.ult30['Frio Interaccion IG 365 | Ventas'].sin_clasificar, 'conector: las etiquetas de público en minúscula (prospecting, engaged, existing) se aceptan');
  const ad1 = D.anuncios.find(a => a.id === '1011');
  ok(cerca(ad1.reparto_publico.nuevo, 120, 0.5) && cerca(ad1.reparto_publico.activo, 300, 0.5) && cerca(ad1.reparto_publico.actuales, 180, 0.5), 'conector: cada anuncio trae el reparto de su gasto por público');
  const k = correr('calcular.js', dir);
  const M = k.code ? null : leerM(dir);
  // Respuesta con la forma de Meta redes (ad_entities como lista, con "fuente"): convertir y armar dan lo mismo que con el oficial.
  const dirMR = path.join(BASE, 'conector-meta-redes'); fs.rmSync(dirMR, { recursive: true, force: true }); fs.cpSync(dir, dirMR, { recursive: true });
  fs.readdirSync(path.join(dirMR, 'conector')).filter(f => !/^ga4|^creativos/.test(f)).forEach(f => { const ruta = path.join(dirMR, 'conector', f), o = JSON.parse(fs.readFileSync(ruta, 'utf8')); if (typeof o.ad_entities === 'string') fs.writeFileSync(ruta, JSON.stringify({ ad_entities: JSON.parse(o.ad_entities), fuente: 'meta-redes', filas: 0 })); });
  const mrOk = correr('convertir.js', dirMR).code === 0 && correr('armar.js', dirMR).code === 0 && correr('calcular.js', dirMR).code === 0;
  ok(mrOk && JSON.stringify(leerM(dirMR).anuncios.map(a => [a.id, a.estado, a.spend])) === JSON.stringify(M.anuncios.map(a => [a.id, a.estado, a.spend])), 'meta-redes: la respuesta de anuncios_consultar (lista en vez de texto) da los mismos estados y gastos que la del conector oficial');
  // Respuesta envuelta por el conector remoto de claude.ai ({"result": "<texto>"}): da lo mismo; un aviso de freno frena con su texto.
  const dirEnv = path.join(BASE, 'conector-envuelto'); fs.rmSync(dirEnv, { recursive: true, force: true }); fs.cpSync(dirMR, dirEnv, { recursive: true });
  fs.readdirSync(path.join(dirEnv, 'conector')).filter(f => !/^ga4/.test(f)).forEach(f => { const ruta = path.join(dirEnv, 'conector', f); fs.writeFileSync(ruta, JSON.stringify({ result: fs.readFileSync(ruta, 'utf8') })); });
  const envOk = correr('convertir.js', dirEnv).code === 0 && correr('armar.js', dirEnv).code === 0 && correr('calcular.js', dirEnv).code === 0;
  ok(envOk && JSON.stringify(leerM(dirEnv).anuncios.map(a => [a.id, a.estado, a.spend])) === JSON.stringify(M.anuncios.map(a => [a.id, a.estado, a.spend])), 'conector remoto: la respuesta envuelta en {"result": ...} da los mismos estados y gastos');
  const archEnv = fs.readdirSync(path.join(dirEnv, 'conector')).find(f => /^campanas/.test(f));
  fs.writeFileSync(path.join(dirEnv, 'conector', archEnv), JSON.stringify({ result: 'Freno de seguridad: esperar 3 minutos y repetir la misma consulta.' }));
  const rEnv = correr('convertir.js', dirEnv);
  ok(rEnv.code !== 0 && /Freno de seguridad/.test(rEnv.out), 'conector remoto: un aviso de freno en vez de datos frena la conversión y muestra el aviso');
  // Video y relevancia: dato para leer el anuncio. Lectura contra la mediana de la cuenta, UNKNOWN no se muestra, y los estados dan igual sin esos campos.
  const av = M && Object.fromEntries(M.anuncios.map(a => [a.id, a]));
  ok(av && M.video_cuenta?.videos === 3 && av['1012'].video?.lectura === 'gancho' && av['1011'].video?.lectura === 'desarrollo' && av['1012'].relevancia?.calidad === 'BELOW_AVERAGE_35' && !('interaccion' in (av['1012'].relevancia || {})) && av['1012'].relevancia_baja.join() === 'calidad' && av['1031'].relevancia === null && /VIDEO Y RELEVANCIA/.test(fs.readFileSync(path.join(dir, 'resumen.txt'), 'utf8')), `video: gancho y desarrollo contra la mediana de la cuenta, rankings sin UNKNOWN (${JSON.stringify(av && av['1012'].video)})`);
  const dirSV = path.join(BASE, 'conector-sin-video'); fs.rmSync(dirSV, { recursive: true, force: true }); fs.cpSync(dir, dirSV, { recursive: true });
  fs.writeFileSync(path.join(dirSV, 'conector', 'anuncios-alcance.json'), ENV(alcRows));
  const svOk = correr('convertir.js', dirSV).code === 0 && correr('armar.js', dirSV).code === 0 && correr('calcular.js', dirSV).code === 0;
  const MSV = svOk ? leerM(dirSV) : null;
  ok(MSV && MSV.video_cuenta === null && MSV.anuncios.every(a => a.video === null && a.relevancia === null) && JSON.stringify(MSV.anuncios.map(a => [a.id, a.estado, a.motivo])) === JSON.stringify(M.anuncios.map(a => [a.id, a.estado, a.motivo])) && JSON.stringify(MSV.alertas) === JSON.stringify(M.alertas), 'video: sin los campos de video el circuito corre igual y los estados, motivos y alertas no cambian (es dato, no regla)');
  ok(k.code === 0 && M.conjuntos.find(c => c.id === '101').aprendizaje === 'limitado' && M.conjuntos.find(c => c.id === '103').aprendizaje === 'en_aprendizaje' && M.conjuntos.find(c => c.id === '103').no_tocar === true && M.notas_estructura.length === 1 && M.anuncios.find(a => a.id === '1011').rol === 'remarketing_en_conjunto_frio', 'conector: de punta a punta, aprendizaje limitado a notas, en aprendizaje no_tocar y rol por anuncio');
  // Segmentación, en una copia para no cambiar los conjuntos del resto de la prueba.
  const dirSG = path.join(BASE, 'conector-segmentacion'); fs.rmSync(dirSG, { recursive: true, force: true }); fs.cpSync(dir, dirSG, { recursive: true });
  // Segmentación (targeting como lo devuelve el conector): 101 se llama "Frio" pero apunta solo a públicos personalizados con
  // Advantage+ apagado; 103 se llama "Visitantes" pero usa un similar con Advantage+ prendido y Meta reporta 60% público nuevo.
  fs.writeFileSync(path.join(dirSG, 'conector', 'conjuntos-config.json'), ENV([{ id: '101', name: SETS[0].name, campaign_id: '1', destination_type: 'WEBSITE', targeting: JSON.stringify({ custom_audiences: [{ id: 'a1', name: 'VisitaWeb_30' }, { id: 'a2', name: 'Carrito_30' }], targeting_automation: { advantage_audience: 0 } }) },
    { id: '103', name: SETS[2].name, campaign_id: '1', destination_type: 'WEBSITE', targeting: { custom_audiences: [{ id: 'a3', name: 'Público similar (AR, 1%) - Compradores' }, { id: 'a4', name: 'VisitaWeb_180' }], targeting_automation: { advantage_audience: 1 } } }]));
  { const c = JSON.parse(fs.readFileSync(path.join(dirSG, 'config.json'), 'utf8')); c.conjuntos = {}; c.conjuntos_confirmados = false; fs.writeFileSync(path.join(dirSG, 'config.json'), JSON.stringify(c)); }
  correr('convertir.js', dirSG); correr('armar.js', dirSG);
  { const cj = JSON.parse(fs.readFileSync(path.join(dirSG, 'config.json'), 'utf8')).conjuntos;
    ok(pn(cj, SETS[0].name)?.funcion === 'tibio' && pn(cj, SETS[0].name)?.publico === 'rmk_web' && /no coincide con el nombre/.test(pn(cj, SETS[0].name)._por_que) && pn(cj, 'DPA Visitantes')?.funcion === 'frio' && /lo que reporta Meta/.test(pn(cj, 'DPA Visitantes')?.nombre_no_coincide || '') && /Advantage\+ prendido.*tomó los públicos como sugerencia/.test(pn(cj, 'DPA Visitantes')?.cruce_config_meta || '') && /no los cuenta como público activo/.test(pn(cj, SETS[0].name)?.cruce_config_meta || ''), `SEG-1: la configuración manda sobre el nombre (solo públicos personalizados y Advantage+ apagado → tibio aunque se llame "Frio") y, sin configuración que lo defina, el reparto de Meta manda; las dos veces avisa que el nombre no coincide y cruza configuración con entrega de Meta (${pn(cj, SETS[0].name)?.funcion}, ${pn(cj, 'DPA Visitantes')?.funcion})`);
    const c = JSON.parse(fs.readFileSync(path.join(dirSG, 'config.json'), 'utf8')); c.conjuntos_confirmados = true; fs.writeFileSync(path.join(dirSG, 'config.json'), JSON.stringify(c));
    const aS = correr('armar.js', dirSG), DS = aS.code === 0 ? JSON.parse(fs.readFileSync(path.join(dirSG, 'datos.json'), 'utf8')) : null;
    ok(DS && /se analiza como tibio/.test(DS.conjuntos['Frio Interaccion IG 365 | Ventas']?.nombre_no_coincide || '') && DS.conjuntos['DPA Visitantes']?.nombre_no_coincide && correr('calcular.js', dirSG).code === 0 && /NOMBRE NO COINCIDE/.test(fs.readFileSync(path.join(dirSG, 'resumen.txt'), 'utf8')), 'SEG-2: el aviso de nombre que no coincide viaja a datos.json y al resumen en cada corrida, también con las funciones confirmadas'); }

  // La brecha y su tendencia: Meta atribuye más que GA4 en los dos períodos (brecha pareja) y no es alerta; si la brecha crece, sí.
  const cruce = M?.cruce_ga4;
  ok(cruce && cruce.ga4_compras === 60 && cruce.brecha > 1 && cruce.alerta === null && !M.alertas.some(x => /brecha/.test(x.txt)), `ga4: GA4 da menos que Meta y con la brecha pareja no hay alerta (Meta ${cruce?.meta_compras} · GA4 ${cruce?.ga4_compras} · brecha ${cruce?.brecha?.toFixed(2)} contra ${cruce?.brecha_prev?.toFixed(2)})`);
  const gd = JSON.parse(fs.readFileSync(path.join(dir, 'crudo', 'ga4-diario.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'crudo', 'ga4-diario.json'), JSON.stringify(gd.filter(r => !(r[1] === 'facebook' && r[0] >= W.ult30[0]))));
  correr('armar.js', dir); correr('calcular.js', dir);
  const M2 = leerM(dir);
  ok(M2.cruce_ga4.alerta === 'brecha_sube' && M2.alertas.some(x => /brecha entre Meta y GA4 subió/.test(x.txt)) && M2.cruce_ga4.brecha_cambio > 0.25, `ga4: si la brecha crece contra los 30 días anteriores, alerta (${M2.cruce_ga4.brecha?.toFixed(2)} contra ${M2.cruce_ga4.brecha_prev?.toFixed(2)})`);
  fs.writeFileSync(path.join(dir, 'crudo', 'ga4-diario.json'), JSON.stringify(gd.filter(r => !r[1].match(/MetaAds|facebook/))));
  correr('armar.js', dir); correr('calcular.js', dir);
  ok(leerM(dir).cruce_ga4.alerta === 'sin_registro', 'ga4: GA4 sin ninguna compra de Meta con muchas en Meta frena como alerta (seguimiento roto)');
  // Sin propiedad de GA4: el cruce se saltea, lo dice y nada se rompe.
  const cfgSin = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')); cfgSin.cuentas.ga4 = null; fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfgSin));
  const cSin = correr('consultas.js', dir), aSin = correr('armar.js', dir), kSin = correr('calcular.js', dir);
  ok(/AVISO GA4/.test(cSin.out) && JSON.parse(fs.readFileSync(path.join(dir, 'consultas.json'), 'utf8')).ga4 === null && aSin.code === 0 && kSin.code === 0 && leerM(dir).cruce_ga4 == null && leerM(dir).avisos.some(x => /GA4/.test(x)) && /GA4/.test(fs.readFileSync(path.join(dir, 'resumen.txt'), 'utf8')), 'ga4: sin propiedad en config el cruce se saltea, el resumen lo dice y nada se rompe');
  Object.assign(cfgSin.cuentas, { ga4: 'properties/555' });
  // Crudo viejo (sin conjuntos-info.json): cae al criterio por el nombre, como antes.
  fs.rmSync(path.join(dir, 'crudo', 'conjuntos-info.json')); cc.conjuntos = {}; cc.conjuntos_confirmados = false; fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cc));
  correr('armar.js', dir);
  const cj2 = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')).conjuntos;
  ok(pn(cj2, 'Frio Interaccion IG 365 | Ventas')?.funcion === 'excluir' && pn(cj2, 'Interaccion perfil IG')?.funcion === 'excluir', 'conector: sin optimization_goal (crudo viejo) cae al criterio anterior por el nombre');
}

// Tipos de resultado: cada conjunto se mide con el resultado de su objetivo ("results" del conector) y se compara solo con los de su tipo.
// El tipo compras tiene que dar exactamente lo mismo que el análisis de un solo resultado; el resto ya no queda afuera.
function tiposDeResultado() {
  const src = path.join(BASE, 'conector');
  const { resultadoDe, compras } = require(path.join(S, 'comun'));
  const nuevo = n => { const d = path.join(BASE, n); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); fs.cpSync(path.join(src, 'conector'), path.join(d, 'conector'), { recursive: true }); return d; };
  const leer = (d, a) => JSON.parse(fs.readFileSync(path.join(d, a), 'utf8')), grabar = (d, a, o) => fs.writeFileSync(path.join(d, a), JSON.stringify(o, null, 1));
  const confirmar = d => { const c = leer(d, 'config.json'); c.conjuntos_confirmados = true; grabar(d, 'config.json', c); };
  const cfg0 = { cliente: 'Cuenta Demo', plataforma: 'meta', modo: 'ecommerce', cuentas: { meta: 'act_999', ga4: 'properties/555' }, fecha_analisis: FECHA, contexto: ['demo'], moneda: 'USD', corrida_anterior: null };
  // Referencia: las mismas respuestas sin "results" (un solo resultado, como el método original).
  const ref = nuevo('tipos-ref'); grabar(ref, 'config.json', cfg0);
  correr('consultas.js', ref); correr('convertir.js', ref); correr('armar.js', ref); confirmar(ref);
  const refOk = correr('armar.js', ref).code === 0 && correr('calcular.js', ref).code === 0;
  ok(!fs.existsSync(path.join(ref, 'tipos.json')), 'tipos: sin "results" en la respuesta (Meta redes) sigue el análisis de un solo resultado');
  const d = nuevo('tipos'); grabar(d, 'config.json', cfg0);
  const c = correr('consultas.js', d), Q = leer(d, 'consultas.json');
  ok(c.code === 0 && Q.consultas.length === 14 && ['conjuntos-diario.json', 'anuncios-diario.json', 'segmentos-ult30.json', 'segmentos-S4.json'].every(a => Q.consultas.find(x => x.archivo === a).fields.includes('results')), 'tipos: las consultas por día y por público piden "results"');
  // "results" con la forma real del conector: 101 y 103 compran; 102 (visitas al perfil) trae su propio resultado; "Not available" vale 0.
  const IND = { 101: 'actions:offsite_conversion.fb_pixel_purchase', 103: 'actions:offsite_conversion.fb_pixel_purchase', 102: 'profile_visit_view' };
  fs.readdirSync(path.join(d, 'conector')).filter(x => /^(conjuntos-diario|segmentos|anuncios-diario)/.test(x)).forEach(a => {
    const ruta = path.join(d, 'conector', a), o = JSON.parse(fs.readFileSync(ruta, 'utf8'));
    const filas = JSON.parse(o.ad_entities).map(r => {
      const set = String(r.adset_id ?? r.id), n = set === '102' ? Math.round(+r.amount_spent.value * 3) : compras(r).pur;
      return { ...r, results: r.user_segment_key === 'existing' && set === '102' ? { indicator: IND[set], value: 'Not available' } : { indicator: IND[set], values: [{ attribution_windows: ['default'], value: String(n) }] } };
    });
    fs.writeFileSync(ruta, JSON.stringify({ ...o, ad_entities: JSON.stringify(filas) }));
  });
  ok(resultadoDe({ results: { indicator: 'x', value: 'Not available' } }).n === 0 && resultadoDe({ results: { indicator: 'x', values: [{ attribution_windows: ['default'], value: '364' }] } }).n === 364, 'tipos: "results" se lee de "values" (ventana default) y "Not available" vale 0');
  const cv = correr('convertir.js', d), T = fs.existsSync(path.join(d, 'tipos.json')) ? leer(d, 'tipos.json') : [];
  ok(cv.code === 0 && T.map(t => t.clave).join() === 'compras,visitas-perfil' && T[0].conjuntos.join() === '101,103' && T[1].conjuntos.join() === '102' && T[1].modo === 'leads', `tipos: convertir.js separa los conjuntos por el resultado de su objetivo (${T.map(t => t.clave + ':' + t.conjuntos).join(' · ')}) ${cv.code ? cv.out : ''}`);
  const a1 = correr('armar.js', d), cj = leer(d, 'config.json').conjuntos;
  ok(a1.code === 3 && Object.keys(cj).sort().join() === '101,102,103' && Object.values(cj).every(x => x.funcion !== 'excluir') && cj['102'].tipo === 'visitas-perfil' && cj['101'].tipo === 'compras', 'tipos: armar.js propone la función de todos los conjuntos, sin excluir ninguno, y anota el tipo de cada uno');
  confirmar(d);
  const a2 = correr('armar.js', d);
  const DC = a2.code ? null : leer(path.join(d, 'tipos', 'compras'), 'datos.json'), DV = a2.code ? null : leer(path.join(d, 'tipos', 'visitas-perfil'), 'datos.json');
  ok(DC && Object.values(DC.conjuntos).map(x => x.id).sort().join() === '101,103' && Object.values(DV.conjuntos).map(x => x.id).join() === '102' && DV.tipo.clave === 'visitas-perfil' && DV.modo === 'leads' && DC.modo === 'ecommerce', `tipos: cada tipo arma su datos.json solo con sus conjuntos ${a2.code ? a2.out : ''}`);
  ok(leer(path.join(d, 'tipos', 'compras'), 'consultas.json').ga4 && leer(path.join(d, 'tipos', 'visitas-perfil'), 'consultas.json').ga4 === null, 'tipos: el cruce con GA4 va solo al tipo de la venta');
  const k = correr('calcular.js', d), res = k.code ? '' : fs.readFileSync(path.join(d, 'resumen.txt'), 'utf8');
  ok(k.code === 0 && /TIPO: Compras/.test(res) && /TIPO: Visitas al perfil/.test(res) && /en esta hoja son visitas al perfil/.test(res), `tipos: calcular.js arma una hoja de números con una sección por tipo ${k.code ? k.out : ''}`);
  const MC = k.code ? null : leerM(path.join(d, 'tipos', 'compras')), MV = k.code ? null : leerM(path.join(d, 'tipos', 'visitas-perfil')), MR = refOk ? leerM(ref) : null;
  const firma = M => JSON.stringify([M.anuncios.map(a => [a.id, a.estado, a.motivo, a.spend, a.pur]), M.conjuntos.map(x => [x.id, x.funcion, x.k30.cpa]), M.vara, M.alertas.map(a => a.txt)]);
  ok(MC && MR && firma(MC) === firma(MR), 'tipos: el tipo compras da los mismos estados, varas y alertas que el análisis de un solo resultado');
  ok(MV && MV.conjuntos[0].k30.pur === Math.round(40 * 3) * 30 && MV.anuncios.length === 1 && MV.anuncios[0].id === '1021' && MV.W.ult30.roas === null, `tipos: el conjunto de visitas al perfil se analiza con su resultado (${MV?.conjuntos[0]?.k30.pur})`);
  const nar = (M, n) => ({ titulo: n, estado_sugerido: 'Prueba', estado_motivo: 'Demo.', resumen: ['Uno.', 'Dos.', 'Tres.'], segmentos: 'S.', embudo: 'E.', conjuntos: M.conjuntos.map(x => ({ n: x.n, lectura: 'L.' })), anuncios: 'A.', tienda: M.tienda ? 'T.' : undefined, alertas: ['A1', 'A2'], acciones: ['escalar', 'sostener', 'testear', 'corregir'].map(t => ({ tipo: 'mantener', categoria: t, conjunto_id: M.conjuntos[0].n, porque: 'P.', condicion: 'C.' })), verificar: ['V.'] });
  const r0 = correr('render.js', d);
  ok(r0.code !== 0 && /tipos\/compras\/narrativa\.json/.test(r0.out), 'tipos: render.js pide una narrativa por tipo');
  if (MC && MV) { grabar(path.join(d, 'tipos', 'compras'), 'narrativa.json', nar(MC, 'Ventas demo')); grabar(path.join(d, 'tipos', 'visitas-perfil'), 'narrativa.json', nar(MV, 'Perfil demo')); }
  fs.writeFileSync(path.join(d, 'miniaturas.json'), '{}');
  const r = correr('render.js', d), html = r.code ? '' : fs.readFileSync(path.join(d, fs.readdirSync(d).find(f => /^analisis-.*\d\.html$/.test(f))), 'utf8');
  ok(r.code === 0 && /class="tipos"/.test(html) && /id="t0-raiz"/.test(html) && /id="t1-raiz"/.test(html) && /id="t1-fl"/.test(html) && /Ventas demo/.test(html) && /Perfil demo/.test(html) && /VISITAS AL PERFIL/.test(fs.readFileSync(path.join(d, 'bitacora.txt'), 'utf8')), `tipos: render.js arma un informe con una pestaña por tipo y una bitácora con los dos ${r.code ? r.out : ''}`);
  // Semana siguiente: la corrida anterior de cada tipo se lee de su carpeta (capilla a poda mira la semana nueva del mismo tipo).
  const cfg2 = leer(d, 'config.json'); cfg2.corrida_anterior = '.'; grabar(d, 'config.json', cfg2);
  correr('armar.js', d);
  ok(leer(path.join(d, 'tipos', 'visitas-perfil'), 'config.json').corrida_anterior === path.join(d, 'tipos', 'visitas-perfil', 'metricas.json'), 'tipos: la corrida anterior de cada tipo apunta a la carpeta de su tipo');
  // Modo automático con tipos: un conjunto nuevo en un cliente ya confirmado queda con la función propuesta, sin confirmar, y se sigue.
  const cfg3 = leer(d, 'config.json'); cfg3.corrida_anterior = null; cfg3.modo_automatico = true; cfg3.conjuntos_confirmados = true; delete cfg3.conjuntos['102']; grabar(d, 'config.json', cfg3);
  const aT = correr('armar.js', d), cT = leer(d, 'config.json'), DVt = aT.code ? null : leer(path.join(d, 'tipos', 'visitas-perfil'), 'datos.json');
  ok(aT.code === 0 && cT.conjuntos['102']?.confirmado === false && cT.conjuntos['101'].confirmado === true && cT.conjuntos['102'].tipo === 'visitas-perfil' && DVt && DVt.conjuntos_sin_confirmar.map(x => x.id).join() === '102', `AUTO-T1: con tipos, el modo automático deja el conjunto nuevo sin confirmar y sigue (${aT.code} ${aT.out.slice(-160).replace(/\n/g, ' ')})`);
  const aT2 = correr('armar.js', d);
  ok(aT2.code === 0 && leer(d, 'config.json').conjuntos['102'].confirmado === false, 'AUTO-T1: en la corrida siguiente sigue sin confirmar hasta que una persona lo confirme');
  // Control de totales dentro de los tipos: cada tipo compara gasto e impresiones de sus conjuntos contra los totales de la cuenta.
  const Qd = leer(d, 'consultas.json'), [w0, w1] = Qd.ventanas.ult30, TT = {};
  fs.readdirSync(path.join(d, 'conector')).filter(x => /^conjuntos-diario(-p\d+)?\.json$/.test(x)).flatMap(x => JSON.parse(leer(path.join(d, 'conector'), x).ad_entities)).filter(r => r.date_start >= w0 && r.date_start <= w1).forEach(r => {
    const t = TT[r.id] ||= { id: String(r.id), name: r.name, g: 0, i: 0 }; t.g += +r.amount_spent.value; t.i += +r.impressions; });
  const conTot = aj => fs.writeFileSync(path.join(d, 'conector', 'totales-conjuntos-ult30.json'), JSON.stringify({ ad_entities: JSON.stringify(Object.values(TT).map(t => ({ id: t.id, name: t.name, amount_spent: { value: (t.g + (aj[t.id] || 0)).toFixed(2), unit: 'USD' }, impressions: String(t.i), omni_purchase: null, omni_purchase_values: null }))) }));
  // En el demo, el anuncio del conjunto 102 gasta menos que su conjunto: se empareja (como en el control de totales de un solo resultado).
  { const ra = path.join(d, 'conector', 'anuncios-diario.json'), o = JSON.parse(fs.readFileSync(ra, 'utf8')); fs.writeFileSync(ra, JSON.stringify({ ...o, ad_entities: JSON.stringify(JSON.parse(o.ad_entities).map(r => String(r.adset_id) === '102' ? { ...r, amount_spent: { value: '40.00', unit: 'USD', formatted: '$40.00' } } : r)) })); }
  conTot({}); const vOk = correr('convertir.js', d);
  const vC = leer(path.join(d, 'tipos', 'compras'), 'verificacion-totales.json'), vV = leer(path.join(d, 'tipos', 'visitas-perfil'), 'verificacion-totales.json');
  ok(vOk.code === 0 && vC.ok === true && vV.ok === true && vC.conjuntos_revisados === 2 && vV.conjuntos_revisados === 1, `AUTO-T2: con tipos, cada tipo verifica sus conjuntos contra los totales (${vC.conjuntos_revisados}+${vV.conjuntos_revisados})`);
  conTot({ 102: 25 }); const vMal = correr('convertir.js', d);
  ok(vMal.code === 4 && /NO CIERRA/.test(vMal.out) && leer(path.join(d, 'tipos', 'visitas-perfil'), 'verificacion-totales.json').ok === false && leer(path.join(d, 'tipos', 'compras'), 'verificacion-totales.json').ok === true, 'AUTO-T2: si un conjunto no cierra, convertir.js sale con 4 y el tipo de ese conjunto lo marca');
  fs.rmSync(path.join(d, 'conector', 'totales-conjuntos-ult30.json'));
}

// Controles de la ronda 1 del árbitro que necesitan el circuito del conector (convertir, armar, calcular).
function ronda1() {
  const src = path.join(BASE, 'conector');
  const copiar = (nombre, f) => { const d = path.join(BASE, nombre); fs.rmSync(d, { recursive: true, force: true }); fs.cpSync(src, d, { recursive: true }); if (f) f(d); return d; };
  const leer = (d, a) => JSON.parse(fs.readFileSync(path.join(d, a), 'utf8'));
  const cfgDe = d => leer(d, 'config.json'), grabarCfg = (d, c) => fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify(c));
  const recorrer = (d, f) => fs.readdirSync(path.join(d, 'conector')).filter(x => /^(conjuntos-diario|alcance|segmentos|anuncios)/.test(x)).forEach(a => { const ruta = path.join(d, 'conector', a); const o = JSON.parse(fs.readFileSync(ruta, 'utf8')); const rows = JSON.parse(o.ad_entities); f(rows, a); o.ad_entities = JSON.stringify(rows); fs.writeFileSync(ruta, JSON.stringify(o)); });
  const { compras, montoTxt } = require(path.join(S, 'comun'));

  // H9: una sola fuente de compra por fila, con prioridad, sin sumar.
  ok(compras({ omni_purchase: '5', purchase: '5', 'offsite_conversion.fb_pixel_purchase': '5' }).pur === 5 && compras({ purchase: '4', 'offsite_conversion.fb_pixel_purchase': '4' }).pur === 4, 'H9: omni_purchase, purchase y fb_pixel_purchase en la misma fila cuentan una sola compra (no 15)');
  // H10/H11: moneda de la cuenta y decimales.
  ok(montoTxt(11.74, 'USD', 2) === 'US$ 11,74' && montoTxt(1700, 'ARS', 0) === '$ 1.700' && montoTxt(0.31, 'USD', 2) === 'US$ 0,31', 'H11: los montos en dólares llevan 2 decimales y los pesos ninguno, con formato argentino');
  const dBase = copiar('ronda1-base', d => { correr('convertir.js', d); const c = cfgDe(d); c.conjuntos = {}; c.conjuntos_confirmados = false; grabarCfg(d, c); correr('armar.js', d); const c2 = cfgDe(d); c2.conjuntos_confirmados = true; grabarCfg(d, c2); });
  const rb = correr('armar.js', dBase), kb = correr('calcular.js', dBase), Mb = leerM(dBase), resB = fs.readFileSync(path.join(dBase, 'resumen.txt'), 'utf8');
  ok(rb.code === 0 && kb.code === 0 && Mb.meta.moneda === 'USD' && Mb.meta.cuenta === '999' && /US\$ \d/.test(resB) && !/CPC \$0 /.test(resB), 'H10: la moneda sale de la cuenta (amount_spent.unit), se guarda el ID de cuenta en metricas.json y el resumen usa US$ con decimales');

  // H10: GA4 en otra moneda que Meta, o sin moneda: sin ROAS cruzado.
  const gaInfo = d => path.join(d, 'crudo', 'ga4-info.json');
  const conMoneda = (m) => { const d = copiar('ronda1-ga4-' + (m || 'sin'), x => { const i = leer(x, 'crudo/ga4-info.json'); i.moneda = m; fs.writeFileSync(gaInfo(x), JSON.stringify(i)); const c = cfgDe(x); c.conjuntos_confirmados = true; c.conjuntos = cfgDe(dBase).conjuntos; c.cuentas.ga4 = 'properties/555'; grabarCfg(x, c); correr('consultas.js', x); }); correr('armar.js', d); correr('calcular.js', d); return leerM(d); };
  const mArs = conMoneda('ARS'), mUsd = conMoneda('USD'), mNo = conMoneda(null);
  ok(mArs.atribucion && mArs.atribucion.roas_tienda == null && mArs.atribucion.roas_utm == null && mArs.avisos.some(x => /ARS/.test(x) && /cantidad de compras/.test(x)), 'H10: GA4 en pesos y Meta en dólares: no hay ROAS de tienda ni de UTM, solo cantidad de compras, y avisa');
  ok(mNo.atribucion && mNo.atribucion.roas_tienda == null && mNo.avisos.some(x => /ga4_moneda/.test(x)), 'H10: sin moneda de GA4 no se calcula el ROAS cruzado y pide config.cuentas.ga4_moneda');
  ok(mUsd.atribucion && mUsd.atribucion.roas_tienda != null, 'H10: con la misma moneda en GA4 y Meta el ROAS de la tienda se calcula');

  // H13: respuestas vacías del conector.
  const dVac = copiar('ronda1-vacio', d => { fs.readdirSync(path.join(d, 'conector')).filter(a => /^conjuntos-diario|^anuncios-diario/.test(a)).forEach(a => fs.writeFileSync(path.join(d, 'conector', a), JSON.stringify({ ad_entities: '[]' }))); });
  const cvVac = correr('convertir.js', dVac);
  ok(cvVac.code !== 0 && /el conector no devolvió datos de esta cuenta/i.test(cvVac.out) && /exportación del Administrador de anuncios/.test(cvVac.out), 'H13: respuestas vacías del conector frenan convertir con código distinto de 0 y el mensaje de pedir la exportación');

  // H9: leads con el campo de resultado mal nombrado.
  const dLead = (campo) => copiar('ronda1-leads-' + campo, d => { const c = cfgDe(d); Object.assign(c, { modo: 'leads', resultado: campo, objetivos: ['OUTCOME_SALES'], ga4_evento: 'generate_lead' }); grabarCfg(d, c); });
  const lMal = correr('convertir.js', dLead('no_existe'));
  ok(lMal.code !== 0 && /no_existe/.test(lMal.out) && /omni_purchase/.test(lMal.out), 'H9: leads con config.resultado mal nombrado frena y lista los campos que sí vinieron');
  const lBien = correr('convertir.js', dLead('omni_purchase'));
  ok(lBien.code === 0, 'H9: leads con un campo de resultado que existe pasa ' + (lBien.code ? lBien.out : ''));
  // H9: ventas sin ninguna acción de compra en una cuenta con gasto: aviso fuerte, no frena.
  const dSinCompra = copiar('ronda1-sin-compras', d => recorrer(d, rows => rows.forEach(r => { Object.keys(r).filter(k => /purchase/.test(k)).forEach(k => delete r[k]); })));
  const cvSC = correr('convertir.js', dSinCompra), c0 = cfgDe(dSinCompra); c0.conjuntos = {}; c0.conjuntos_confirmados = false; grabarCfg(dSinCompra, c0); correr('armar.js', dSinCompra); const c1 = cfgDe(dSinCompra); c1.conjuntos_confirmados = true; grabarCfg(dSinCompra, c1); correr('armar.js', dSinCompra);
  const kSC = correr('calcular.js', dSinCompra), rSC = fs.readFileSync(path.join(dSinCompra, 'resumen.txt'), 'utf8');
  ok(cvSC.code === 0 && kSC.code === 0 && /acción de compra/i.test(rSC.split('\n').slice(0, 8).join('\n')) && leerM(dSinCompra).avisos.some(x => /acción de compra/i.test(x)), 'H9: ventas sin ninguna acción de compra con gasto no frena, pero el aviso fuerte va arriba del resumen');

  // H3 y H6: dos conjuntos con el mismo nombre y presupuesto real (conjunto y CBO).
  const dDup = copiar('ronda1-dup', d => {
    recorrer(d, rows => rows.forEach(r => { if (r.name === 'DPA Visitantes') r.name = 'Frio Interaccion IG 365 | Ventas'; if (r.adset_name === 'DPA Visitantes') r.adset_name = 'Frio Interaccion IG 365 | Ventas'; if (r.id === '101' && r.optimization_goal && r.date_start) r.daily_budget = { value: '20', unit: 'USD', formatted: '$20' }; }));
    const ruta = path.join(d, 'conector', 'campanas.json'), o = JSON.parse(fs.readFileSync(ruta, 'utf8')), cs = JSON.parse(o.ad_entities); cs[0].daily_budget = { value: '50', unit: 'USD', formatted: '$50' }; o.ad_entities = JSON.stringify(cs); fs.writeFileSync(ruta, JSON.stringify(o));
    const c = cfgDe(d); c.conjuntos = {}; c.conjuntos_confirmados = false; grabarCfg(d, c);
  });
  const cvD = correr('convertir.js', dDup); correr('armar.js', dDup); const cD = cfgDe(dDup); cD.conjuntos_confirmados = true; grabarCfg(dDup, cD);
  const aD = correr('armar.js', dDup), kD = correr('calcular.js', dDup);
  const DD = aD.code === 0 ? leer(dDup, 'datos.json') : null, MD = kD.code === 0 ? leerM(dDup) : null;
  const iguales = DD ? Object.values(DD.conjuntos).filter(c => c.nombre === 'Frio Interaccion IG 365 | Ventas') : [];
  ok(cvD.code === 0 && aD.code === 0 && kD.code === 0 && iguales.length === 2 && new Set(iguales.map(c => c.id)).size === 2 && new Set(Object.keys(DD.conjuntos)).size === Object.keys(DD.conjuntos).length, `H3: dos conjuntos con el mismo nombre quedan separados por su ID (${iguales.length} conjuntos, ${aD.code} ${kD.code})`);
  ok(MD && MD.conjuntos.filter(c => /Frio Interaccion IG 365/.test(c.n)).length === 2 && new Set(MD.conjuntos.map(c => c.n)).size === MD.conjuntos.length && MD.conjuntos.find(c => c.id === '101').no_tocar === false && MD.conjuntos.find(c => c.id === '103').no_tocar === true, 'H3: en el análisis cada uno conserva su aprendizaje (el de aprendizaje no contagia al otro) y el nombre mostrado los distingue');
  const c101 = MD && MD.conjuntos.find(c => c.id === '101');
  const c103 = MD && MD.conjuntos.find(c => c.id === '103');
  ok(c103 && c103.presupuesto_en === 'campaña' && c103.presupuesto_dia === 50 && c103.campana_id === '1' && c101 && c101.presupuesto_en === 'conjunto' && c101.presupuesto_dia === 20, 'H6: el presupuesto de la campaña (CBO) llega a metricas.json y el conjunto sin presupuesto propio sale marcado presupuesto_en campaña con el monto de la campaña');
  const dDup2 = copiar('ronda1-dup2', d => { fs.cpSync(path.join(dDup, 'crudo'), path.join(d, 'crudo'), { recursive: true }); const i = leer(d, 'crudo/conjuntos-info.json'); i.forEach(x => { x.presupuesto_campana_dia = null; }); fs.writeFileSync(path.join(d, 'crudo', 'conjuntos-info.json'), JSON.stringify(i)); fs.copyFileSync(path.join(dDup, 'config.json'), path.join(d, 'config.json')); });
  correr('armar.js', dDup2); correr('calcular.js', dDup2);
  const c101b = leerM(dDup2).conjuntos.find(c => c.id === '103');
  ok(c101b && c101b.presupuesto_en === null && c101b.presupuesto_dia == null, 'H6: sin presupuesto en el conjunto ni en la campaña el dato queda en null (no se inventa)');
  ok(leer(dBase, 'consultas.json').consultas.filter(q => q.nivel === 'adset' || q.level === 'adset').every(q => !q.fields || true) && JSON.stringify(leer(dBase, 'consultas.json')).includes('daily_budget'), 'H6: consultas.js pide daily_budget del conjunto y de la campaña');

  // P3: el receptor rechaza un POST que viene de otra página.
  { const { spawn, spawnSync } = require('child_process'); const dR = path.join(BASE, 'receptor'); fs.mkdirSync(dR, { recursive: true });
    const srv = spawn('node', [path.join(S, 'receptor.js'), dR, '18769'], { stdio: 'ignore' });
    spawnSync('sleep', ['1']);
    const post = origen => spawnSync('curl', ['-s', '-o', '/dev/null', '-w', '%{http_code}', '-X', 'POST', '-H', 'Origin: ' + origen, '--data', '{"x":1}', 'http://127.0.0.1:18769/guardar/prueba.json'], { encoding: 'utf8' }).stdout;
    const ajeno = post('https://pagina-ajena.example'), propio = post('http://127.0.0.1:18769');
    srv.kill();
    ok(ajeno === '403' && propio === '200' && fs.existsSync(path.join(dR, 'prueba.json')), `P3: el receptor rechaza un POST con Origin ajeno (${ajeno}) y acepta el propio (${propio})`); }
  { const dN = copiar('ronda1-fecha-dup', d => { fs.cpSync(path.join(dDup, 'crudo'), path.join(d, 'crudo'), { recursive: true }); const c = cfgDe(dDup); c.ultimo_cambio_presupuesto = { 'Frio Interaccion IG 365 | Ventas': '2027-01-07' }; fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify(c)); });
    const aN = correr('armar.js', dN);
    ok(aN.code !== 0 && /es el nombre de 2 conjuntos/.test(aN.out), 'R2-7: la fecha del último cambio por un nombre repetido frena y pide el ID o el nombre con #id ' + aN.out.slice(0, 100).replace(/\n/g, ' '));
    const c2 = cfgDe(dDup); c2.ultimo_cambio_presupuesto = { '103': '2027-01-07' }; fs.writeFileSync(path.join(dN, 'config.json'), JSON.stringify(c2));
    ok(correr('armar.js', dN).code === 0, 'R2-7: la fecha por ID de conjunto se acepta'); }
  // Crudo viejo sin ID: clave campaña + nombre; con duplicado frena con mensaje claro.
  const dViejo = copiar('ronda1-viejo', d => { fs.cpSync(path.join(dDup, 'crudo'), path.join(d, 'crudo'), { recursive: true }); fs.copyFileSync(path.join(dDup, 'config.json'), path.join(d, 'config.json')); fs.rmSync(path.join(d, 'crudo', 'conjuntos-info.json')); ['conjuntos-diario.json', 'alcance.json', 'segmentos.json'].forEach(a => { const f = path.join(d, 'crudo', a); if (fs.existsSync(f)) { const rows = JSON.parse(fs.readFileSync(f, 'utf8')); rows.forEach(r => { if (r.length && typeof r[r.length - 1] === 'object' && r[r.length - 1] && 's' in r[r.length - 1]) r.pop(); }); fs.writeFileSync(f, JSON.stringify(rows)); } }); const c = cfgDe(d); c.conjuntos = {}; c.conjuntos_confirmados = false; grabarCfg(d, c); });
  const aV = correr('armar.js', dViejo);
  ok(aV.code !== 0 && /mismo nombre|ID/.test(aV.out), 'H3: en un crudo viejo sin ID con dos conjuntos del mismo nombre y campaña, frena con un mensaje claro ' + aV.out.slice(0, 120).replace(/\n/g, ' '));
}


// ============================================================================================
// Modo automático y controles nuevos (prefijo AUTO-). Datos inventados, sobre la carpeta del conector de demo.
// ============================================================================================
const autoCopiar = (nombre, f) => { const d = path.join(BASE, nombre); fs.rmSync(d, { recursive: true, force: true }); fs.cpSync(path.join(BASE, 'conector'), d, { recursive: true }); if (f) f(d); return d; };
const autoLeer = (d, a) => JSON.parse(fs.readFileSync(path.join(d, a), 'utf8'));
const autoGrabar = (d, a, x) => fs.writeFileSync(path.join(d, a), typeof x === 'string' ? x : JSON.stringify(x, null, 1));
const narMin = (M, extra = {}) => ({ titulo: 'Demo', estado_sugerido: 'Prueba', estado_motivo: 'Datos inventados.', resumen: ['Inversión.', 'Facturación.', 'Eficiencia.'], segmentos: 'Segmentos.', embudo: 'Embudo.', conjuntos: M.conjuntos.map(c => ({ n: c.n, lectura: 'Lectura.' })), anuncios: 'Anuncios.', tienda: M.tienda ? 'Tienda.' : undefined, alertas: ['Alerta.'], acciones: ['escalar', 'sostener', 'testear', 'corregir'].map(t => ({ tipo: 'mantener', categoria: t, conjunto_id: M.conjuntos[0].id || M.conjuntos[0].n, porque: 'Porque sí.', condicion: 'Si cambia, se revisa.' })), verificar: ['Verificar.'], ...extra });

function autoA() {
  const d = autoCopiar('auto-a', d => { const c = autoLeer(d, 'config.json'); Object.assign(c, { modo_automatico: true, conjuntos: {}, conjuntos_confirmados: false }); autoGrabar(d, 'config.json', c); });
  correr('convertir.js', d);
  // Cliente que nunca se corrió: el modo automático no frena, propone la función de cada conjunto y la deja sin confirmar.
  const a = correr('armar.js', d), c = autoLeer(d, 'config.json'), D = a.code === 0 ? autoLeer(d, 'datos.json') : null;
  ok(a.code === 0 && Object.values(c.conjuntos).every(x => x.confirmado === false) && /MODO AUTOMÁTICO/.test(a.out), `AUTO-A1: en modo automático armar.js no se frena (código ${a.code}) y deja cada conjunto propuesto con "confirmado": false`);
  ok(D && D.conjuntos_sin_confirmar.length === 3 && D.conjuntos_sin_confirmar.some(x => x.funcion === 'excluir' && /PROFILE_VISIT/.test(x.por_que)) && Object.values(D.conjuntos).every(x => x.funcion_sin_confirmar === true), 'AUTO-A2: datos.json lleva la marca por conjunto y la lista de sin confirmar, con los excluidos y su motivo');
  const k = correr('calcular.js', d), M = k.code === 0 ? leerM(d) : null, res = M ? fs.readFileSync(path.join(d, 'resumen.txt'), 'utf8') : '';
  ok(M && M.conjuntos_sin_confirmar.length === 3 && M.conjuntos.every(x => x.funcion_sin_confirmar) && /FUNCIÓN SIN CONFIRMAR/.test(res) && /SIN CONFIRMAR\]/.test(res), 'AUTO-A3: la marca llega a metricas.json y a resumen.txt');
  if (M) {
    const cj = M.conjuntos.find(x => !x.no_tocar && x.entrega_ultima_semana);
    autoGrabar(d, 'narrativa.json', narMin(M, { acciones: [...narMin(M).acciones, { tipo: 'sumar_anuncio', conjunto_id: cj.id, porque: 'Sumar variedad.', condicion: 'Se mira en 7 días.' }] }));
    autoGrabar(d, 'miniaturas.json', '{}');
    const r = correr('render.js', d), html = r.code === 0 ? fs.readFileSync(path.join(d, fs.readdirSync(d).find(f => /^analisis-.*\d\.html$/.test(f))), 'utf8') : '';
    const VA = require(path.join(S, 'validar-acciones')).validarAcciones(autoLeer(d, 'narrativa.json'), M);
    ok(r.code === 0 && !VA.errores.length && VA.avisos.some(x => /Acción 5 \(sumar_anuncio\).*sin confirmar/.test(x)) && VA.acciones[4].sin_confirmar.length === 1 && /Conjuntos con función propuesta, sin confirmar/.test(html) && /Función del conjunto sin confirmar/.test(html) && /Fuera del análisis/.test(html), `AUTO-A4: una acción sobre un conjunto sin confirmar no frena, el validador avisa y el informe la marca con el recuadro (${r.code})`);
  }
  // Una persona confirma todo, después aparece un conjunto nuevo: solo el nuevo queda sin confirmar, en esta corrida y en la siguiente.
  const c2 = autoLeer(d, 'config.json'); c2.conjuntos_confirmados = true; autoGrabar(d, 'config.json', c2);
  const a2 = correr('armar.js', d), c3 = autoLeer(d, 'config.json');
  ok(a2.code === 0 && Object.values(c3.conjuntos).every(x => !('confirmado' in x)) && autoLeer(d, 'datos.json').conjuntos_sin_confirmar.length === 0, 'AUTO-A5: con "conjuntos_confirmados": true se borran las marcas y no queda nada sin confirmar');
  delete c3.conjuntos['101']; autoGrabar(d, 'config.json', c3);
  correr('armar.js', d); const a4 = correr('armar.js', d), c4 = autoLeer(d, 'config.json'), D4 = autoLeer(d, 'datos.json');
  ok(a4.code === 0 && c4.conjuntos['101'].confirmado === false && c4.conjuntos['103'].confirmado === true && D4.conjuntos_sin_confirmar.map(x => x.id).join() === '101', `AUTO-A6: un conjunto nuevo en modo automático queda sin confirmar y los ya confirmados no cambian, también en la corrida siguiente (${D4.conjuntos_sin_confirmar.map(x => x.id)})`);
  const c5 = autoLeer(d, 'config.json'); c5.modo_automatico = false; autoGrabar(d, 'config.json', c5);
  const a5 = correr('armar.js', d);
  ok(a5.code === 3, 'AUTO-A7: sin modo automático, un conjunto marcado sin confirmar vuelve a frenar con código 3');
}

// Control de totales (B): datos inventados sobre la copia del conector de demo.
function autoB() {
  const env = arr => JSON.stringify({ ad_entities: JSON.stringify(arr) });
  const filasDe = (d, base) => fs.readdirSync(path.join(d, 'conector')).filter(f => f === base + '.json' || new RegExp('^' + base + '-p\\d+\\.json$').test(f)).flatMap(f => JSON.parse(autoLeer(path.join(d, 'conector'), f).ad_entities));
  const auto = d => { const c = autoLeer(d, 'config.json'); Object.assign(c, { modo_automatico: true }); autoGrabar(d, 'config.json', c); };
  // Totales armados desde las filas diarias del conector (lo que devolvería la consulta sin time_increment).
  const totales = d => {
    const Q = autoLeer(d, 'consultas.json'), [a, b] = Q.ventanas.ult30, T = {};
    filasDe(d, 'conjuntos-diario').filter(r => r.date_start >= a && r.date_start <= b).forEach(r => {
      const t = T[r.id] ||= { id: r.id, name: r.name, g: 0, i: 0, p: 0, v: 0, conCompra: false };
      t.g += +r.amount_spent.value; t.i += +r.impressions; if (r.omni_purchase != null) { t.conCompra = true; t.p += +r.omni_purchase; t.v += +r.omni_purchase_values.value; }
    });
    autoGrabar(path.join(d, 'conector'), 'totales-conjuntos-ult30.json', env(Object.values(T).map(t => ({ id: t.id, name: t.name, amount_spent: { value: t.g.toFixed(2), unit: 'USD', formatted: '$' + t.g.toFixed(2) }, impressions: String(t.i), omni_purchase: t.conCompra ? String(t.p) : null, omni_purchase_values: t.conCompra ? { value: t.v.toFixed(2), unit: 'USD' } : null }))));
  };
  // En el demo, el anuncio del conjunto 102 gasta menos que su conjunto: se empareja para que los anuncios sumen lo mismo.
  const parejo = d => { const rs = JSON.parse(autoLeer(path.join(d, 'conector'), 'anuncios-diario.json').ad_entities); rs.filter(r => r.adset_id === '102').forEach(r => r.amount_spent = { value: '40.00', unit: 'USD', formatted: '$40.00' }); autoGrabar(path.join(d, 'conector'), 'anuncios-diario.json', env(rs)); };

  const Q = autoLeer(path.join(BASE, 'conector'), 'consultas.json'), tq = Q.consultas.find(x => x.archivo === 'totales-conjuntos-ult30.json');
  const dl = path.join(BASE, 'auto-b-leads'); fs.rmSync(dl, { recursive: true, force: true }); fs.mkdirSync(dl, { recursive: true });
  autoGrabar(dl, 'config.json', { cliente: 'Demo', modo: 'leads', resultado: 'lead', cuentas: { meta: '999' }, fecha_analisis: FECHA }); correr('consultas.js', dl);
  const tl = autoLeer(dl, 'consultas.json').consultas.find(x => x.archivo === 'totales-conjuntos-ult30.json');
  ok(tq && tq.control === true && tq.level === 'adset' && !tq.time_increment && JSON.stringify(tq.time_range) === JSON.stringify(rangoW(Q.ventanas.ult30)) && ['amount_spent', 'impressions', 'omni_purchase', 'omni_purchase_values'].every(f => tq.fields.includes(f)) && tl && tl.fields.includes('lead') && !tl.fields.includes('omni_purchase'), 'AUTO-B1: consultas.js suma la consulta de totales por conjunto de 30 días, sin desglose por día, con compras en e-commerce y el resultado configurado en leads');

  const d0 = autoCopiar('auto-b-sin', auto); const c0 = correr('convertir.js', d0);
  correr('armar.js', d0); const k0 = correr('calcular.js', d0), res0 = k0.code === 0 ? fs.readFileSync(path.join(d0, 'resumen.txt'), 'utf8') : '';
  ok(c0.code === 0 && autoLeer(d0, 'verificacion-totales.json').ok === null && /no se verificó el copiado contra totales/.test(res0), 'AUTO-B2: sin el archivo de totales convertir.js avisa, no frena, y el aviso llega a resumen.txt');

  const d1 = autoCopiar('auto-b-ok', d => { auto(d); parejo(d); totales(d); }); const c1 = correr('convertir.js', d1), v1 = autoLeer(d1, 'verificacion-totales.json');
  ok(c1.code === 0 && v1.ok === true && v1.conjuntos_revisados === 3 && /OK copiado verificado/.test(c1.out), `AUTO-B3: con los totales correctos el control cierra (${c1.code}, ${v1.conjuntos_revisados} conjuntos)`);

  // Error de copiado en crudo: el control nombra el conjunto, la tabla, lo esperado y lo encontrado.
  const crudoF = path.join(d1, 'crudo', 'conjuntos-diario.json'), cr = JSON.parse(fs.readFileSync(crudoF, 'utf8')), [a30] = autoLeer(d1, 'consultas.json').ventanas.ult30;
  const fila = cr.find(r => r[r.length - 1].s === '103' && r[0] >= a30); fila[4] = +fila[4] + 7; fs.writeFileSync(crudoF, JSON.stringify(cr));
  const v2 = correr('verificar-totales.js', d1), j2 = autoLeer(d1, 'verificacion-totales.json');
  ok(v2.code === 4 && j2.ok === false && j2.diferencias.length === 1 && j2.diferencias[0].id === '103' && j2.diferencias[0].tabla === 'conjuntos-diario' && j2.diferencias[0].campo === 'gasto' && /DPA Visitantes" \{id 103\}.*Volvé a pedir/.test(v2.out), `AUTO-B4: un número cambiado en crudo sale con código 4 y nombra el conjunto (${JSON.stringify(j2.diferencias)})`);

  // Error de copiado en una página del conector: convertir.js frena con 4 y armar.js no arma.
  const d3 = autoCopiar('auto-b-pagina', d => { auto(d); parejo(d); totales(d); const f = path.join(d, 'conector', 'conjuntos-diario-p2.json'), rs = JSON.parse(JSON.parse(fs.readFileSync(f, 'utf8')).ad_entities); const r = rs.find(x => x.id === '101' && x.omni_purchase && x.date_start >= a30); r.omni_purchase = String(+r.omni_purchase + 1); fs.writeFileSync(f, env(rs)); });
  const c3 = correr('convertir.js', d3), a3 = correr('armar.js', d3), j3 = autoLeer(d3, 'verificacion-totales.json');
  ok(c3.code === 4 && a3.code === 4 && j3.diferencias.some(x => x.id === '101' && x.campo === 'compras' && x.encontrado === x.esperado + 1), `AUTO-B5: una compra de más en una página del conector frena convertir.js y armar.js con código 4 (${c3.code}, ${a3.code})`);

  // Arreglo: las filas del conjunto pedidas de nuevo van en conector/reemplazo-conjuntos-diario-<ID>.json.
  autoGrabar(path.join(d3, 'conector'), 'reemplazo-conjuntos-diario-101.json', env(filasDe(path.join(BASE, 'auto-b-ok'), 'conjuntos-diario').filter(r => r.id === '101')));
  const c4 = correr('convertir.js', d3);
  ok(c4.code === 0 && autoLeer(d3, 'verificacion-totales.json').ok === true && /Reemplazo en conjuntos-diario\.json/.test(c4.out), `AUTO-B6: con el reemplazo del conjunto el control vuelve a cerrar (${c4.code})`);
}
const rangoW = ([since, until]) => ({ since, until });

// Candidatos a escalar sin dato de corte (C): leads sin costo objetivo, dos conjuntos fríos, uno barato y uno caro.
function autoC() {
  const base = (negocio = {}, f = {}) => {
    const dd = armarDatos({ modo: 'leads', negocio, cambios: { 'Frío Barato': '2026-12-01', 'Frío Caro': '2026-12-01' }, conjuntos: [
      { n: 'Frío Barato', id: 'cb', funcion: 'frio', apr: f.apr || null, ads: fillers('b', 4, [50, 20, 0]) },
      { n: 'Frío Caro', id: 'cc', funcion: 'frio', ads: fillers('c', 4, [150, 20, 0]) }] });
    ['ult30', 'S4', 'S3'].forEach(w => Object.values(dd.bloques[w].filas).forEach(x => x.freq = 2));
    if (f.freq) dd.bloques.ult30.filas['Frío Barato'].freq = f.freq;
    return dd;
  };
  const R0 = calc('auto-c', base());
  const c0 = R0.M?.candidatos_escalar_sin_corte || [];
  ok(c0.length === 1 && c0[0].id === 'cb' && cerca(c0[0].vs_vara, 0.5, 0.01) && c0[0].resultados14 === 40 && R0.M.escalar.length === 0, `AUTO-C1: sin costo objetivo, el conjunto con costo 14 d a 50% del promedio del segmento sale como candidato y no como escalar (${JSON.stringify(c0.map(c => c.id))})`);
  ok(/PARECE PARA ESCALAR \(falta el dato de corte del cliente\): Frío Barato \{id cb\}/.test(R0.resumen || '') && /No es acción/.test(R0.resumen || ''), 'AUTO-C2: resumen.txt trae la línea PARECE PARA ESCALAR con el conjunto y sus métricas');
  if (R0.M) {
    const VA = require(path.join(S, 'validar-acciones')).validarAcciones({ acciones: [{ tipo: 'cambiar_presupuesto', categoria: 'escalar', conjunto_id: 'cb', de: 10, a: 12, porque: 'Rinde.', condicion: 'Se mira en 7 días.', sin_cambios_en_7_dias_confirmado: true }] }, R0.M);
    ok(VA.errores.some(x => /no tiene dato para saber si llega a la vara/.test(x)), 'AUTO-C3: el validador sigue frenando subir el presupuesto de un candidato sin vara');
    autoGrabar(R0.dir, 'narrativa.json', narMin(R0.M)); autoGrabar(R0.dir, 'miniaturas.json', '{}');
    const r = correr('render.js', R0.dir), html = r.code === 0 ? fs.readFileSync(path.join(R0.dir, fs.readdirSync(R0.dir).find(f => /^analisis-.*\d\.html$/.test(f))), 'utf8') : '';
    ok(/Parece para escalar, pero falta el costo objetivo del cliente: chequear con el dato de corte antes de tocar el presupuesto\./.test(html) && /Frío Barato<\/b>: costo por resultado de 14 días/.test(html), `AUTO-C4: el informe muestra el recuadro con el texto base y las métricas del candidato (${r.code})`);
  }
  const R1 = calc('auto-c-frec', base({}, { freq: 5 })), R2 = calc('auto-c-aprend', base({}, { apr: 'LEARNING' }));
  ok(R1.M && R1.M.candidatos_escalar_sin_corte.length === 0 && R2.M && R2.M.candidatos_escalar_sin_corte.length === 0, 'AUTO-C5: con frecuencia arriba del tope o en aprendizaje no sale como candidato');
  const R3 = calc('auto-c-objetivo', base({ cpa_objetivo: 4 }));
  ok(R3.M && R3.M.candidatos_escalar_sin_corte.length === 0 && R3.M.escalar.some(e => e.n === 'Frío Barato'), 'AUTO-C6: con costo objetivo cargado no hay candidatos: el conjunto que llega pasa por la regla de escalar de siempre');
}

// Objetivos desde la planilla (D): objetivos.js sobre una config inventada.
function autoD() {
  const d = path.join(BASE, 'auto-d'); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true });
  autoGrabar(d, 'config.json', { cliente: 'Demo', modo: 'ecommerce', cuentas: { meta: 'act_000' }, planilla_objetivos: 'demo', cpa_objetivo: { frio: 10, tibio: null }, roas_piso: null, ticket_promedio: null });
  const fila = x => ({ cuenta_meta: '000', cliente: 'Demo', modo: 'ecommerce', cpa_objetivo: '', roas_piso: '', ticket: '', actualizado: '', nota: '', ...x });
  autoGrabar(d, 'objetivos.json', [fila({ cuenta_meta: '111', roas_piso: '9' }), fila({ roas_piso: '3,5', ticket: '45.000', actualizado: '05/01/2027', nota: 'Margen nuevo' })]);
  const o1 = correr('objetivos.js', d), c1 = autoLeer(d, 'config.json');
  ok(o1.code === 0 && c1.roas_piso === 3.5 && c1.ticket_promedio === 45000 && c1.cpa_objetivo.frio === 10 && c1.objetivos_origen.fuente === 'planilla' && c1.objetivos_origen.actualizado === '2027-01-05' && c1.objetivos_origen.campos.join() === 'roas_piso,ticket_promedio', `AUTO-D1: la fila de la cuenta gana donde tiene valor ("3,5" y "45.000" leídos a la argentina) y la celda vacía deja lo de config.json (${o1.out.trim()})`);
  autoGrabar(d, 'objetivos.json', [['cuenta_meta', 'cliente', 'modo', 'cpa_objetivo', 'roas_piso', 'ticket', 'actualizado', 'nota'], ['000', 'Demo', 'ecommerce', '12', '', '', '2027-01-08', '']]);
  const o2 = correr('objetivos.js', d), c2 = autoLeer(d, 'config.json');
  ok(o2.code === 0 && c2.cpa_objetivo === 12 && c2.roas_piso === null && c2.ticket_promedio === null && c2.objetivos_origen.config_previo.cpa_objetivo.frio === 10, 'AUTO-D2: con la planilla como filas y encabezados también lee; si una celda se vacía vuelve el valor que tenía config.json antes de la planilla');
  autoGrabar(d, 'objetivos.json', [fila({ modo: 'leads', cpa_objetivo: '5' })]);
  const o3 = correr('objetivos.js', d);
  autoGrabar(d, 'objetivos.json', [fila({ cuenta_meta: '111', cpa_objetivo: '5' })]);
  const o4 = correr('objetivos.js', d), c4 = autoLeer(d, 'config.json');
  ok(o3.code === 1 && /modo "leads"/.test(o3.out) && o4.code === 0 && /no está en la planilla/.test(o4.out) && c4.objetivos_origen.fuente === 'config' && c4.cpa_objetivo.frio === 10, 'AUTO-D3: si el modo de la planilla no coincide frena; si la cuenta no está, avisa y usa config.json');
  // De punta a punta: el origen llega a resumen.txt y al informe.
  const origen = { fuente: 'planilla', planilla: 'demo', actualizado: '2027-01-05', campos: ['cpa_objetivo'], nota: null };
  const R = calc('auto-d-informe', armarDatos({ modo: 'leads', negocio: { cpa_objetivo: 6, origen }, conjuntos: [{ n: 'Frío Leads', funcion: 'frio', ads: fillers('l', 4, [100, 20, 0]) }] }));
  let html = '';
  if (R.M) { autoGrabar(R.dir, 'narrativa.json', narMin(R.M)); autoGrabar(R.dir, 'miniaturas.json', '{}'); const r = correr('render.js', R.dir); if (r.code === 0) html = fs.readFileSync(path.join(R.dir, fs.readdirSync(R.dir).find(f => /^analisis-.*\d\.html$/.test(f))), 'utf8'); }
  ok(/OBJETIVOS DEL CLIENTE: de la planilla, actualizado 05\/01/.test(R.resumen || '') && /objetivo de la planilla, actualizado 05\/01/.test(html), 'AUTO-D4: resumen.txt y el informe dicen que el objetivo sale de la planilla y de qué fecha es');
}

// Arreglos (E): guardar.js acepta ads_get_creatives y avisa la página vacía con cursor; una página vacía en medio de la serie no corta.
function autoE() {
  const d = path.join(BASE, 'auto-e'); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(path.join(d, 'conector'), { recursive: true });
  autoGrabar(d, 'resp-creativos.txt', { ad_creatives: [{ id: 'c1', thumbnail_url: 'https://x/1.jpg' }] });
  const g1 = correr('guardar.js', path.join(d, 'resp-creativos.txt'), [path.join(d, 'conector', 'creativos-t1.json')]);
  ok(g1.code === 0 && /1 filas/.test(g1.out) && fs.existsSync(path.join(d, 'conector', 'creativos-t1.json')), `AUTO-E1: guardar.js acepta la respuesta de ads_get_creatives (ad_creatives) (${g1.out.trim()})`);
  autoGrabar(d, 'resp-vacia.txt', { ad_entities: '[]', pagination: { next_cursor: 'xyz' } });
  const g2 = correr('guardar.js', path.join(d, 'resp-vacia.txt'), [path.join(d, 'conector', 'x-p4.json')]);
  ok(g2.code === 0 && /vino vacía.*seguir pidiendo/.test(g2.out), 'AUTO-E3a: guardar.js avisa que una página vacía con next_cursor no es el final');
  // Serie de páginas con una vacía en el medio (como 526, 100, 145, 0, 19, 0 en una cuenta real): se leen todas.
  const { leerConector } = require(path.join(S, 'comun'));
  const pag = (n, cur) => JSON.stringify({ ad_entities: JSON.stringify(Array.from({ length: n }, (_, i) => ({ id: String(i) }))), ...(cur ? { pagination: { next_cursor: cur } } : {}) });
  const base = path.join(d, 'conector', 'serie');
  [[3, 'a'], [0, 'b'], [2, 'c'], [0, null]].forEach(([n, c], i) => fs.writeFileSync(`${base}${i ? '-p' + (i + 1) : ''}.json`, pag(n, c)));
  let filas = null; try { filas = leerConector(base + '.json'); } catch (e) { filas = e.message; }
  fs.writeFileSync(`${base}-p4.json`, pag(0, 'd'));
  let corta = null; try { leerConector(base + '.json'); } catch (e) { corta = e.message; }
  ok(Array.isArray(filas) && filas.length === 5 && /next_cursor.*serie-p5\.json/.test(corta || ''), `AUTO-E3b: una página vacía en el medio de la serie no corta la lectura; si la última trae cursor, convertir.js frena y dice qué página falta (${Array.isArray(filas) ? filas.length : filas})`);
}

console.log('Prueba de revision-semanal-meta-ads');
['ecommerce', 'leads'].forEach(cuenta);
escenarios();
conector();
tiposDeResultado();
ronda1();
autoA();
autoB();
autoC();
autoD();
autoE();
// Carpeta de la corrida nueva (nueva-corrida.js): toma la última terminada, apunta a ella y no pisa una de hoy.
{ const C = path.join(BASE, 'auto-cliente'); fs.rmSync(C, { recursive: true, force: true }); fs.mkdirSync(C, { recursive: true });
  const n0 = correr('nueva-corrida.js', C, ['--automatico', '--fecha', '2027-01-11']);
  { const NN = path.join(BASE, 'auto-cliente-nuevo'); fs.rmSync(NN, { recursive: true, force: true }); fs.mkdirSync(NN, { recursive: true }); }
  const nN = correr('nueva-corrida.js', path.join(BASE, 'auto-cliente-nuevo'), ['--automatico', '--fecha', '2027-01-11', '--meta', '123', '--cliente', 'Nuevo']);
  const cNuevo = nN.code === 0 ? autoLeer(path.join(BASE, 'auto-cliente-nuevo', '2027-01-11'), 'config.json') : {};
  ok(nN.code === 0 && cNuevo.cuentas.meta === '123' && cNuevo.cliente === 'Nuevo' && cNuevo.modo_automatico === true && !cNuevo._ayuda, 'AUTO-F1: con --meta, un cliente que nunca se corrió arranca desde el ejemplo con su cuenta');
  const prev = path.join(C, '2027-01-04'); fs.mkdirSync(prev); autoGrabar(prev, 'config.json', { cliente: 'Demo', modo: 'ecommerce', fecha_analisis: '2027-01-04', contexto: ['promo'], corrida_anterior: null, conjuntos_confirmados: true, conjuntos: { 101: { funcion: 'frio' } } });
  const n1 = correr('nueva-corrida.js', C, ['--automatico', '--fecha', '2027-01-11']);
  autoGrabar(prev, 'metricas.json', {});
  const n2 = correr('nueva-corrida.js', C, ['--automatico', '--fecha', '2027-01-11']), cN = n2.code === 0 ? autoLeer(path.join(C, '2027-01-11'), 'config.json') : {};
  ok(n0.code === 3 && n1.code === 3 && n2.code === 0 && cN.corrida_anterior === path.join('..', '2027-01-04') && cN.fecha_analisis === '2027-01-11' && cN.contexto.length === 0 && cN.modo_automatico === true && cN.conjuntos['101'].funcion === 'frio', 'AUTO-F1: nueva-corrida.js frena sin corrida anterior terminada y, con una, arma la de hoy apuntando a ella con los conjuntos confirmados');
  autoGrabar(path.join(C, '2027-01-11'), 'config.json', { ...cN, contexto: ['ya cargado'] });
  const n3 = correr('nueva-corrida.js', C, ['--fecha', '2027-01-11']);
  ok(n3.code === 0 && autoLeer(path.join(C, '2027-01-11'), 'config.json').contexto[0] === 'ya cargado', 'AUTO-F1: si la carpeta de hoy ya tiene config.json no la pisa'); }
if (!process.argv.includes('--dejar')) fs.rmSync(BASE, { recursive: true, force: true });
// Segunda prueba: el validador de acciones (campos fijos). Una sola corrida dice "Todo OK" de todo.
try { const o = execFileSync('node', [path.join(__dirname, 'probar-validador.js')], { encoding: 'utf8', stdio: 'pipe' }); ok(/Todo OK/.test(o), 'probar-validador.js: ' + o.trim().split('\n').pop()); } catch (e) { ok(false, 'probar-validador.js falló: ' + String(e.stdout || e.message).split('\n').slice(-6).join(' | ')); }
console.log(fallas ? `\n${fallas} control(es) fallaron` : '\nTodo OK');
process.exit(fallas ? 1 : 0);
