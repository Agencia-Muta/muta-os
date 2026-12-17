#!/usr/bin/env node
/*
 * Arma datos.json a partir de las tablas de <carpeta>/crudo/ (las deja convertir.js desde el conector de Meta).
 *
 *   node armar.js <carpeta-del-analisis>
 *
 * Qué conjuntos entran al análisis lo decide el objetivo de optimización (optimization_goal) frente al resultado del
 * modo de la cuenta; sin ese dato (crudo viejo) cae al criterio anterior por el nombre.
 * La primera vez propone en config.json la función de cada conjunto (frío, tibio o caliente) según a
 * quién le gasta (segmentos de Meta) y su nombre, y se frena (código 3) hasta que alguien la confirme
 * con "conjuntos_confirmados": true. Sin esa confirmación no hay análisis: la vara de cada anuncio
 * depende de la función de su conjunto.
 *
 * Modo automático ("modo_automatico": true en config.json, para una corrida sin una persona al lado): no se frena.
 * Cada conjunto sin confirmar toma la función propuesta y queda marcado "confirmado": false; la marca llega al
 * informe. Para confirmar uno: "confirmado": true en ese conjunto; para confirmar todos: "conjuntos_confirmados": true
 * (la próxima corrida borra las marcas).
 */
const fs = require('fs'), path = require('path');
const { ventanas, CAMPOS, leerRespuesta, fechaMM, num, hoyAR, esPautaMeta, leerTipos, correrTipo } = require('./comun');
const dir = path.resolve(process.argv[2] || '.');
const cfgF = path.join(dir, 'config.json');
const cfg = JSON.parse(fs.readFileSync(cfgF, 'utf8'));
// Carpeta del análisis con tipos de resultado (tipos.json): se arma cada tipo en tipos/<clave>/ con su config derivada de esta.
// La función de cada conjunto se propone y se confirma acá, en config.json del cliente (por ID del conjunto), para todos los tipos juntos.
const TIPOS = leerTipos(dir);
// Modo automático: solo sobre un cliente que una persona ya confirmó al menos una vez. La primera corrida es con alguien al lado.
if (TIPOS) {
  let codigo = 0, propuestas = false;
  const antes = Object.fromEntries(Object.entries(cfg.conjuntos || {}).map(([id, c]) => [id, c.funcion]));
  TIPOS.forEach(t => {
    const r = correrTipo(__filename, dir, t);
    const ct = JSON.parse(fs.readFileSync(path.join(r.dir, 'config.json'), 'utf8'));
    cfg.conjuntos ||= {};
    t.conjuntos.forEach(id => { if (ct.conjuntos?.[id] && (!cfg.conjuntos[id] || cfg.conjuntos[id].funcion === 'excluir')) { cfg.conjuntos[id] = { ...ct.conjuntos[id], tipo: t.clave }; propuestas = true; } });
    if (r.code === 3) codigo = codigo || 3; else if (r.code) codigo = r.code;
    console.log(`· ${t.nombre} [tipos/${t.clave}]:\n  ${r.out.trim().split('\n').join('\n  ')}`);
  });
  // Modo automático: lo nuevo queda con la función propuesta y "confirmado": false, lo ya confirmado se marca así, y se sigue.
  if (cfg.modo_automatico === true && propuestas && codigo !== 3) {
    const nuevosIds = new Set(TIPOS.flatMap(t => t.conjuntos.map(String)).filter(id => cfg.conjuntos[id] && (antes[id] === undefined || antes[id] === 'excluir')));
    Object.entries(cfg.conjuntos).forEach(([id, c]) => { if (nuevosIds.has(id)) c.confirmado = false; else if (cfg.conjuntos_confirmados === true && c.confirmado === undefined) c.confirmado = true; });
    cfg.conjuntos_confirmados = false;
    fs.writeFileSync(cfgF, JSON.stringify(cfg, null, 1));
    console.log(`MODO AUTOMÁTICO: ${nuevosIds.size} conjunto(s) nuevos con la función propuesta, sin confirmar. Quedaron en config.json con "confirmado": false.`);
    process.exit(codigo);
  }
  if (propuestas || codigo === 3) {
    cfg.conjuntos_confirmados = false;
    fs.writeFileSync(cfgF, JSON.stringify(cfg, null, 1));
    console.error('Las propuestas quedaron en config.json del cliente (conjuntos, por ID; cada uno dice de qué tipo es). Revisalas (funcion: frio | tibio | caliente; publico: rmk_web | rmk_redes | existing), poné "conjuntos_confirmados": true y volvé a correr armar.js en esta carpeta.');
    process.exit(3);
  }
  process.exit(codigo);
}
const TIPO = cfg._tipo || null;
const Q = JSON.parse(fs.readFileSync(path.join(dir, 'consultas.json'), 'utf8'));
const fecha = Q.fecha_analisis, { corte, W } = ventanas(fecha);
if (cfg.fecha_analisis && cfg.fecha_analisis !== fecha) { console.error('config.fecha_analisis cambió desde que se generaron las consultas: volver a correr consultas.js y las consultas.'); process.exit(1); }
const modo = cfg.modo || 'ecommerce';
// En un tipo no se filtra por objetivo de campaña: entran los conjuntos del tipo, sean de la campaña que sean.
const OBJ = TIPO ? null : cfg.objetivos || (modo === 'leads' ? ['OUTCOME_LEADS', 'OUTCOME_ENGAGEMENT'] : ['OUTCOME_SALES']);
const crudo = f => { const p = path.join(dir, 'crudo', f); if (!fs.existsSync(p)) return null; return leerRespuesta(p); };
const okObj = o => o == null || !OBJ || OBJ.includes(o);
const R_ = require('../reglas.json');
const NECESARIOS = ['conjuntos-diario.json', ...['ult30', 'prev30', 'S4', 'S3'].map(w => `alcance-${w}.json`), 'alcance-cuenta.json', 'anuncios-diario.json', 'anuncios-info.json', 'segmentos-ult30.json', 'segmentos-S4.json'];
const VTf = path.join(dir, 'verificacion-totales.json');
if (fs.existsSync(VTf) && JSON.parse(fs.readFileSync(VTf, 'utf8')).ok === false) { console.error('El copiado no cerró contra los totales del conector (verificacion-totales.json): volvé a pedir los conjuntos que marca y corré convertir.js hasta que cierre. No se arma el análisis con datos que no cierran.'); process.exit(4); }
const falta = NECESARIOS.filter(f => !fs.existsSync(path.join(dir, 'crudo', f)));
if (falta.length) { console.error('Faltan tablas en crudo/: ' + falta.join(', ') + (fs.existsSync(path.join(dir, 'conector')) ? '. Correr node convertir.js <carpeta> para armarlas desde conector/.' : '')); process.exit(1); }
const r2 = x => Math.round(x * 100) / 100;

// Métricas en el orden de comun.M_META; en modo leads el resultado ocupa el lugar de las compras.
const met = v => modo === 'leads'
  ? { spend: num(v[0]), impr: num(v[1]), linkc: num(v[2]), outc: num(v[3]), atc: 0, ic: 0, pur: num(v[4]), val: 0 }
  : Object.fromEntries(CAMPOS.map((k, i) => [k, num(v[i])]));
const sumarA = (o, m) => { CAMPOS.forEach(k => o[k] = (o[k] || 0) + m[k]); return o; };
const enV = (f, [a, b]) => f >= a && f <= b;

// 1) Conjuntos: día × objetivo × campaña × conjunto.
// Clave de un conjunto = su ID (la deja convertir.js al final de cada fila). En un crudo viejo sin ID, campaña + nombre.
const NM = modo === 'leads' ? 5 : 8;
const trail = (r, L) => (r.length > L && r[L] && typeof r[L] === 'object' && !Array.isArray(r[L])) ? r[L] : null;
const REG = {}, POR_NOMBRE = {};
const filasDiario = crudo('conjuntos-diario.json');
const visto = new Set();
filasDiario.forEach(r => {
  const t = trail(r, 4 + NM), k = t?.s != null ? String(t.s) : `${r[2]}||${r[3]}`;
  const dk = k + '|' + r[0];
  if (visto.has(dk)) { console.error(`Dos filas del mismo día para "${r[3]}" (campaña "${r[2]}"): hay dos conjuntos con el mismo nombre y la misma campaña y este crudo no trae el ID. Volver a correr convertir.js desde conector/ para que cada conjunto lleve su ID.`); process.exit(1); }
  visto.add(dk);
  if (!REG[k]) { REG[k] = { key: k, id: t?.s != null ? String(t.s) : null, nombre: r[3], camp: r[2] }; (POR_NOMBRE[r[3]] ||= []).push(k); }
});
// Para una fila de otra tabla: su clave por ID; sin ID, por nombre si es único. Un nombre repetido sin ID es ambiguo y frena.
const claveSet = (r, L, i) => {
  const t = trail(r, L); if (t?.s != null) return REG[String(t.s)] ? String(t.s) : null; // con ID no hay ambigüedad: si no está en la diaria, no entra
  const ks = POR_NOMBRE[r[i]] || [];
  if (ks.length > 1) { console.error(`El conjunto "${r[i]}" aparece en más de una campaña y esta tabla del crudo no trae su ID: no se puede saber de cuál es cada fila. Volver a correr convertir.js desde conector/.`); process.exit(1); }
  return ks[0] ?? null;
};
const diario = filasDiario.map(r => ({ f: fechaMM(r[0]), obj: r[1], camp: r[2], set: claveSet(r, 4 + NM, 3), m: met(r.slice(4)) }));
const gastoTotal = w => diario.filter(x => enV(x.f, W[w])).reduce((s, x) => s + x.m.spend, 0);
const enTipo = TIPO ? new Set(TIPO.conjuntos.map(String)) : null;
const ventasD = diario.filter(x => okObj(x.obj) && (!enTipo || enTipo.has(String(x.set))));
const nombresSet = [...new Set(ventasD.filter(x => x.m.spend > 0).map(x => x.set))];
const campDe = Object.fromEntries(ventasD.map(x => [x.set, x.camp]));
if (!nombresSet.length) { console.error(`Ningún conjunto del conector optimiza por el resultado del modo (${modo}) con gasto: no hay nada para analizar. Revisar el modo, config.objetivos y que el conector haya devuelto la cuenta correcta.`); process.exit(1); }

// 2) Propuesta de función de cada conjunto (se confirma a mano).
// Las etiquetas de público del conector vienen en minúscula (prospecting, engaged, existing, unknown): se comparan sin mayúsculas.
const SEGN = { prospectando: 'nuevo', prospecting: 'nuevo', engaged: 'activo', existentes: 'actuales', existing: 'actuales', desconocidos: 'sin_clasificar', unknown: 'sin_clasificar' };
const SEG = new Proxy({}, { get: (_, k) => typeof k === 'string' ? SEGN[k.toLowerCase()] : undefined });
// Objetivo de optimización y aprendizaje de cada conjunto (lo escribe convertir.js; los crudos viejos no lo traen).
const infoSets = Object.fromEntries((crudo('conjuntos-info.json') || []).map(i => [String(i.id ?? i.nombre), i]));
const infoDe = k => infoSets[k] || infoSets[REG[k]?.nombre] || null;
const nombreDe = k => REG[k]?.nombre ?? k;
const metas = R_.optimizacion_por_modo[modo] || [];
const segU30 = crudo('segmentos-ult30.json');
const repartoSeg = {};
segU30.forEach(r => { if (!okObj(r[0])) return; const o = repartoSeg[claveSet(r, 3 + NM + 2, 1)] ||= {}; const k = SEG[r[2]] || 'sin_clasificar'; o[k] = (o[k] || 0) + num(r[3]); });
const corto = n => n.replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '').replace(/\s+/g, ' ').replace(/^[\s|·\-–:]+|[\s|·\-–:]+$/g, '').trim().slice(0, 48) || n.slice(0, 48);
// Muta: la configuración del conjunto manda sobre el nombre. El nombre solo decide si no hay ningún otro dato, y si
// no coincide con lo que dicen la configuración o Meta, se avisa en el informe.
const RE_COMPRA = /(compra|comprador|cliente|purchase|bbdd|recompra)/i;
const RE_REDES = /\b(ig|instagram|interacc|redes|seguidor|thruplay|video|mensaj|whatsapp|wsp)/i;
// Solo públicos personalizados (sin similares) y Advantage+ apagado: Meta no puede salir de ahí, es remarketing aunque
// el reparto de Meta diga otra cosa (si la cuenta no define "público activo", los visitantes de la web salen como nuevos).
// Con similares o con Advantage+ prendido, los públicos son una sugerencia y decide a quién le llegó.
function porConfiguracion(n) {
  const p = infoDe(n)?.publicos;
  if (!p || !p.incluye.length || p.similares || p.advantage === 1) return null;
  const lista = p.incluye.slice(0, 3).join(', ') + (p.incluye.length > 3 ? ` y ${p.incluye.length - 3} más` : '');
  if (p.incluye.every(x => RE_COMPRA.test(x))) return { funcion: 'caliente', publico: 'existing', por: `su configuración apunta solo a compradores (${lista})` };
  return { funcion: 'tibio', publico: p.incluye.every(x => RE_REDES.test(x)) ? 'rmk_redes' : 'rmk_web', por: `su configuración apunta solo a públicos personalizados, sin similares y con Advantage+ apagado (${lista})` };
}
// Lo que dice el nombre (reglas de Lisandro, más "frío" para poder avisar cuando no coincide).
function porNombre(nom, act) {
  if (/\b(rmk|remarketing|retargeting|retarget|tibio|caliente|engaged|visitantes|carrito|abandon)/.test(nom)) return { funcion: act > 0.5 ? 'caliente' : 'tibio', por: 'el nombre dice remarketing' };
  if (/\b(existing|clientes actuales|bbdd|base de compradores|recompra)/.test(nom) && !/sin compradores|excl/.test(nom)) return { funcion: 'caliente', por: 'el nombre apunta a compradores' };
  if (/\b(fr[ií]o|prospecting|prospecci[oó]n|broad|amplio|similar|lookalike)\b/.test(nom)) return { funcion: 'frio', por: 'el nombre dice frío' };
  return null;
}
function proponer(n) {
  const nm = nombreDe(n), s = repartoSeg[n] || {};
  const conocido = (s.nuevo || 0) + (s.activo || 0) + (s.actuales || 0), total = conocido + (s.sin_clasificar || 0);
  const nuevo = conocido ? (s.nuevo || 0) / conocido : 0, activo = conocido ? (s.activo || 0) / conocido : 0, act = conocido ? (s.actuales || 0) / conocido : 0;
  const nom = nm.toLowerCase();
  const goal = infoDe(n)?.optimization_goal || null;
  // Con el dato, decide qué optimiza el conjunto; sin el dato, el nombre.
  // Con tipos de resultado no se excluye nada: cada conjunto ya está con los de su mismo resultado.
  if (!TIPO && goal && !metas.includes(goal)) return { corto: corto(nm), funcion: 'excluir', publico: null, _por_que: `optimiza por ${goal}: no es el resultado de la cuenta (${modo}), no se mezcla con la venta` };
  if (!TIPO && !goal && /(mensaje|wsp|whatsapp|mayorista|interacci|reconocimiento|alcance|tr[aá]fico)/.test(nom)) return { corto: corto(nm), funcion: 'excluir', publico: null, _por_que: 'el nombre dice mensajes, mayorista, interacción o alcance: no se mezcla con la venta' };
  const reparto = conocido ? ` (Meta: nuevo ${Math.round(nuevo * 100)}% · activo ${Math.round(activo * 100)}% · actuales ${Math.round(act * 100)}%)` : '';
  const nombre = porNombre(nom, act), config = porConfiguracion(n);
  let funcion, por, publico = null;
  if (config) ({ funcion, publico, por } = config);
  else if (conocido) {
    // Reparto de Meta, con los umbrales de Lisandro.
    if (nuevo >= 0.6) { funcion = 'frio'; por = `${Math.round(nuevo * 100)}% del gasto va a público nuevo`; }
    else if (act >= 0.5) { funcion = 'caliente'; por = `${Math.round(act * 100)}% del gasto va a clientes actuales`; }
    else if (activo + act >= 0.5) { funcion = 'tibio'; por = `${Math.round((activo + act) * 100)}% del gasto va a público activo o clientes`; }
    else { funcion = 'frio'; por = `mezcla de públicos (${Math.round(nuevo * 100)}% nuevo): se toma como frío amplio`; }
  }
  else if (nombre) ({ funcion, por } = nombre), por += total ? ': Meta no informa a qué público le llega y la configuración no lo define' : ': sin datos de público en los últimos 30 días';
  else { funcion = 'frio'; por = total ? 'Meta no informa a qué público le llega y la configuración no lo define: se toma como frío' : 'sin datos de público en los últimos 30 días (solo gastó el período anterior): revisar'; }
  if (!publico) publico = funcion === 'frio' ? null : funcion === 'caliente' ? 'existing' : (RE_REDES.test(nom) ? 'rmk_redes' : 'rmk_web');
  const NFN = { frio: 'frío', tibio: 'tibio', caliente: 'caliente' };
  // Solo se avisa cuando uno dice frío y el otro remarketing (tibio contra caliente no cambia la vara de la misma forma).
  const choca = nombre && (nombre.funcion === 'frio') !== (funcion === 'frio');
  const nombre_no_coincide = choca ? `${nombre.por}, pero ${config ? 'su configuración' : 'lo que reporta Meta'} lo hace ${NFN[funcion]}: se analiza como ${NFN[funcion]}; revisar el nombre o la segmentación` : null;
  // Configuración y entrega real de Meta, cruzadas siempre que haya los dos datos.
  const p = infoDe(n)?.publicos, pct = x => Math.round(x * 100);
  const lista = p && p.incluye.slice(0, 3).join(', ') + (p.incluye.length > 3 ? ` y ${p.incluye.length - 3} más` : '');
  let cruce_config_meta = null;
  if (p && conocido) {
    if (config && nuevo >= 0.6) cruce_config_meta = `su configuración es remarketing (${lista}) con Advantage+ apagado, pero Meta reporta ${pct(nuevo)}% del gasto en público nuevo: Meta no puede salir de esos públicos, así que la cuenta no los cuenta como público activo. Se analiza como ${NFN[funcion]}`;
    else if (!config && p.incluye.length && funcion === 'frio') cruce_config_meta = `su configuración sugiere remarketing (${lista}), pero ${p.advantage === 1 ? 'con Advantage+ prendido' : 'mezclado con similares'} Meta lo mostró ${pct(nuevo)}% a público nuevo: tomó los públicos como sugerencia. Se analiza como frío`;
    else if (!p.incluye.length && funcion !== 'frio') cruce_config_meta = `está configurado ${p.similares ? 'con similares' : 'amplio'}, pero Meta lo mostró ${pct(activo + act)}% a público activo o clientes. Se analiza como ${NFN[funcion]}`;
  }
  return { corto: corto(nm), funcion, publico, _por_que: por + reparto + (nombre_no_coincide ? ` · no coincide con el nombre (${nombre.por})` : '') + (cruce_config_meta ? ` · ${cruce_config_meta}` : ''), nombre_no_coincide, cruce_config_meta };
}
cfg.conjuntos ||= {};
// config.conjuntos va por ID del conjunto. Una config vieja que va por nombre sigue valiendo si el nombre es único.
const cfgDe = k => cfg.conjuntos[k] || ((POR_NOMBRE[nombreDe(k)] || []).length === 1 ? cfg.conjuntos[nombreDe(k)] : null);
const AUTO = cfg.modo_automatico === true;
let cfgCambio = false;
// "conjuntos_confirmados": true al arrancar = una persona confirmó todo: se borran las marcas por conjunto.
if (cfg.conjuntos_confirmados === true) Object.values(cfg.conjuntos).forEach(c => { if ('confirmado' in c) { delete c.confirmado; cfgCambio = true; } });
const nuevos = nombresSet.filter(k => !cfgDe(k));
// En modo automático, los que ya estaban confirmados quedan marcados así antes de bajar la confirmación general.
if (AUTO && nuevos.length && cfg.conjuntos_confirmados === true) Object.values(cfg.conjuntos).forEach(c => c.confirmado = true);
nuevos.forEach(k => cfg.conjuntos[k] = { ...proponer(k), nombre: nombreDe(k) });
if (nuevos.length) { cfg.conjuntos_confirmados = false; cfgCambio = true; }
const sinConfirmar = k => { const c = cfgDe(k); return c.confirmado === false || (c.confirmado !== true && cfg.conjuntos_confirmados !== true); };
if (AUTO) nombresSet.filter(sinConfirmar).forEach(k => { if (cfgDe(k).confirmado !== false) { cfgDe(k).confirmado = false; cfgCambio = true; } });
// Nombre para mostrar, único: si dos conjuntos comparten nombre corto se les agrega la campaña (y, si hiciera falta, el final de su ID).
const cortoPlano = Object.fromEntries(nombresSet.map(k => [k, cfgDe(k).corto]));
const etiqueta = {};
nombresSet.forEach(k => {
  const rep1 = nombresSet.filter(o => cortoPlano[o] === cortoPlano[k]);
  let e = cortoPlano[k];
  if (rep1.length > 1) { e += ` · ${corto(REG[k].camp || '')}`; if (nombresSet.filter(o => cortoPlano[o] === cortoPlano[k] && corto(REG[o].camp || '') === corto(REG[k].camp || '')).length > 1) e += ` #${String(REG[k].id ?? k).slice(-4)}`; }
  etiqueta[k] = e;
});
const pendientes = nombresSet.filter(sinConfirmar);
if (!AUTO && pendientes.length) {
  fs.writeFileSync(cfgF, JSON.stringify(cfg, null, 1));
  console.error(`Propuse la función de ${nuevos.length} conjunto(s) en config.json:`);
  nombresSet.forEach(k => { const c = cfgDe(k), ap = infoDe(k)?.apunta; console.error(`  · ${etiqueta[k]} → ${c.funcion}${c.publico ? ' (' + c.publico + ')' : ''} · ${c._por_que || ''}${ap ? `\n      apunta a: ${ap}` : ''}`); });
  if (!TIPO) console.error('Revisalas (funcion: frio | tibio | caliente | excluir; publico: rmk_web | rmk_redes | existing), poné "conjuntos_confirmados": true y volvé a correr.');
  process.exit(3);
}
if (cfgCambio) fs.writeFileSync(cfgF, JSON.stringify(cfg, null, 1));
// Modo automático: lo que no confirmó una persona sigue con la función propuesta y viaja marcado hasta el informe (los excluidos también).
const sinConf = pendientes.map(k => { const c = cfgDe(k); return { n: etiqueta[k], id: REG[k].id || null, nombre: nombreDe(k), funcion: c.funcion, publico: c.publico || null, por_que: c._por_que || null }; });
if (sinConf.length) { console.log(`MODO AUTOMÁTICO: ${sinConf.length} conjunto(s) con la función propuesta, sin confirmar:`); sinConf.forEach(c => console.log(`  · ${c.n} → ${c.funcion}${c.publico ? ' (' + c.publico + ')' : ''} · ${c.por_que || ''}`)); }
const C = Object.fromEntries(nombresSet.map(k => [k, cfgDe(k)]).filter(([, c]) => TIPO || c.funcion !== 'excluir'));
const K = k => C[k] ? etiqueta[k] : undefined;

// 3) Bloques por ventana, con alcance y frecuencia (no se pueden sumar por día: vienen de su propia consulta).
const alc = {};
['ult30', 'prev30', 'S4', 'S3'].forEach(w => { alc[w] = {}; crudo(`alcance-${w}.json`).forEach(r => { const k = claveSet(r, 5, 1); if (okObj(r[0]) && K(k)) alc[w][K(k)] = { reach: num(r[3]), freq: num(r[4]) }; }); });
const bloque = w => {
  const o = {};
  ventasD.forEach(x => { if (!K(x.set) || !enV(x.f, W[w])) return; sumarA(o[K(x.set)] ||= {}, x.m); });
  Object.entries(o).forEach(([k, v]) => { if (!v.spend && !v.impr) delete o[k]; else { v.spend = r2(v.spend); v.val = r2(v.val); Object.assign(v, alc[w]?.[k] || { reach: null, freq: null }); } });
  return { desde: W[w][0], hasta: W[w][1], filas: o };
};
const bloques = Object.fromEntries(['S1', 'S2', 'S3', 'S4', 'ult30', 'prev30'].map(w => [w, bloque(w)]));

// 4) Anuncios: por ad_id (el mismo nombre puede repetirse), con días circulando e imagen.
const info = {};
crudo('anuncios-info.json').forEach(r => { const ks = claveSet(r, 8, 1); if (!okObj(r[0]) || !K(ks)) return; const o = info[r[2]] ||= { set: K(ks), set_key: ks, nombre: r[3], img: null, reach: 0, freq: null, spend: 0 }; if (r[4] && /^https?:/.test(r[4]) && num(r[5]) >= o.spend) { o.img = r[4]; } o.spend += num(r[5]); o.reach = Math.max(o.reach, num(r[6])); o.freq = Math.max(o.freq || 0, num(r[7])); });
const ads = {};
crudo('anuncios-diario.json').forEach(r => {
  const [f0, obj, , id, nombre] = r, f = fechaMM(f0), set = claveSet(r, 5 + NM, 2);
  if (!okObj(obj) || !K(set)) return;
  const m = met(r.slice(5));
  const a = ads[id] ||= { id, nombre: nombre.replace(/\s+/g, ' ').trim(), conjunto: K(set), conjunto_key: set, primer_dia: null, ultimo_dia: null, ult30: {}, S4: {}, S3: {} };
  if (m.spend > 0) { if (!a.primer_dia || f < a.primer_dia) a.primer_dia = f; if (!a.ultimo_dia || f > a.ultimo_dia) a.ultimo_dia = f; }
  sumarA(a.ult30, m); if (enV(f, W.S4)) sumarA(a.S4, m); if (enV(f, W.S3)) sumarA(a.S3, m);
});
// Reparto del gasto de cada anuncio por público de Meta (nuevo / activo / actuales / sin clasificar), si vino el desglose.
const repAd = {};
(crudo('anuncios-segmentos-ult30.json') || []).forEach(r => { const o = repAd[r[2]] ||= {}; const k = SEG[r[3]] || 'sin_clasificar'; o[k] = (o[k] || 0) + num(r[4]); });
// Retención de video y rankings de relevancia por anuncio (opcional: crudos viejos no lo traen).
const vid = {}; (crudo('anuncios-video.json') || []).forEach(v => { if (v && v.id) vid[v.id] = v; });
const anuncios = Object.values(ads).filter(a => a.ult30.spend > 0).map(a => ({ ...a, video: vid[a.id] || null, reparto_publico: repAd[a.id] || null, imagen_url: info[a.id]?.img || null, reach30: info[a.id]?.reach || null, freq30: info[a.id]?.freq || null }));

// 5) Segmentos de público de Meta por conjunto (ult30 y última semana).
const segs = rows => { const o = {}; rows.forEach(r => { const ks = claveSet(r, 3 + NM + 2, 1); if (!okObj(r[0]) || !K(ks)) return; const m = met(r.slice(3)); const n = NM; const g = SEG[r[2]] || 'sin_clasificar'; const x = sumarA((o[K(ks)] ||= {})[g] ||= {}, m); x.reach = num(r[3 + n]); x.freq = num(r[4 + n]); }); return o; };

// 6) Cuenta: frecuencia de 30 días y gasto total (todas las campañas, para el ROAS de la tienda).
const ac = crudo('alcance-cuenta.json')[0] || [];
const cuenta = { reach30: num(ac[2]), freq30: num(ac[3]), gasto_total_ult30: r2(gastoTotal('ult30')), gasto_total_prev30: r2(gastoTotal('prev30')), gasto_total_sem: ['S1', 'S2', 'S3', 'S4'].map(w => r2(gastoTotal(w))) };

// 7) Cruce con GA4 (conector de Google Analytics): ventas o resultado del sitio por fuente y medio.
// Pauta de Meta = fuente MetaAds (convención de Muta, sin mirar el medio) o fuente de Meta + medio de pago (convención clásica).
// Sin propiedad o sin respuestas, el cruce se saltea y el resumen lo dice; nada se rompe.
const AT = R_.atribucion;
let ga4 = null, tienda = null, avisoGA4 = null;
const gd = Q.ga4 ? crudo('ga4-diario.json') : null;
if (gd) {
  const info = JSON.parse(fs.readFileSync(path.join(dir, 'crudo', 'ga4-info.json'), 'utf8'));
  const filas = gd.map(r => ({ f: r[0], fuente: r[1], medio: r[2], o: num(r[3]), v: num(r[4]), meta: esPautaMeta(r[1], r[2], AT) }));
  const sumaDia = fl => { const m = {}; fl.forEach(x => { const y = m[x.f] ||= [0, 0]; y[0] += x.o; y[1] += x.v; }); return Object.entries(m).sort().map(([f, [o, v]]) => [f, o, r2(v)]); };
  const fuentes = {}; filas.filter(x => enV(x.f, W.ult30)).forEach(x => { const k = x.fuente + ' / ' + x.medio; const y = fuentes[k] ||= { fuente: x.fuente, medio: x.medio, o: 0, v: 0, meta: x.meta }; y.o += x.o; y.v += x.v; });
  const detalle = (crudo('ga4-detalle.json') || []).map(r => ({ fuente: r[0], medio: r[1], campana: r[2], contenido: r[3], o: num(r[4]), v: num(r[5]), meta: esPautaMeta(r[0], r[1], AT) })).filter(x => x.meta).sort((a, b) => b.o - a.o || b.v - a.v).slice(0, 40);
  ga4 = { propiedad: info.propiedad, evento: info.evento, moneda: info.moneda || cfg.cuentas?.ga4_moneda || null, diario: sumaDia(filas), diario_meta: sumaDia(filas.filter(x => x.meta)), fuentes_ult30: Object.values(fuentes).sort((a, b) => b.o - a.o || b.v - a.v), detalle_ult30: detalle };
  // En e-commerce la tienda de los informes sale de GA4 (compras e ingresos de todo el sitio). En leads no hay ingresos: va solo ga4.
  if (modo !== 'leads') tienda = { diario: ga4.diario, utm_ult30: ga4.fuentes_ult30, canales_ult30: {}, origen: 'ga4', moneda: ga4.moneda };
} else {
  avisoGA4 = Q.ga4 ? 'Falta crudo/ga4-diario.json: correr node convertir.js <carpeta>. El cruce con GA4 se saltea.' : (cfg.cuentas?.ga4 ? 'Las consultas se generaron sin GA4 (config.cuentas.ga4 se cargó después): volver a correr consultas.js. El cruce con GA4 se saltea.' : cfg._tipo?.ga4_en ? `El cruce con GA4 va a otro tipo de resultado (${cfg._tipo.ga4_en}; se elige con config.ga4_tipo): este no se cruza con el sitio.` : 'Sin propiedad de GA4 en config.cuentas.ga4: no se cruza Meta contra el sitio.');
  // Compatibilidad muda con corridas viejas que traían pedidos de la tienda en crudo/tienda-diario.json.
  const td = crudo('tienda-diario.json');
  if (td) {
    const excl = new RegExp(cfg.tienda?.excluir_canales || 'punto de venta|local|venta f[ií]sica', 'i');
    const fm = new RegExp(AT.fuentes_meta, 'i'), mp = new RegExp(AT.medios_pagos, 'i');
    const pagos = td.filter(r => r[1] === 'paid').map(r => ({ f: fechaMM(r[0]), canal: r[2], fuente: r[3], medio: r[4], o: num(r[5]), v: num(r[6]) }));
    const online = pagos.filter(p => !excl.test(p.canal));
    const porDia = {}; online.forEach(p => { const x = porDia[p.f] ||= [0, 0]; x[0] += p.o; x[1] += p.v; });
    const utm = {}; online.filter(p => enV(p.f, W.ult30)).forEach(p => { const k = p.fuente + ' / ' + p.medio; const x = utm[k] ||= { fuente: p.fuente, medio: p.medio, o: 0, v: 0, meta: fm.test(p.fuente) && mp.test(p.medio) }; x.o += p.o; x.v += p.v; });
    const canales = {}; pagos.filter(p => enV(p.f, W.ult30)).forEach(p => { const x = canales[p.canal] ||= { o: 0, v: 0, excluido: excl.test(p.canal) }; x.o += p.o; x.v += p.v; });
    tienda = { diario: Object.entries(porDia).sort().map(([f, [o, v]]) => [f, o, r2(v)]), utm_ult30: Object.values(utm).sort((a, b) => b.v - a.v), canales_ult30: canales };
    avisoGA4 = null;
  }
}

const CI = fs.existsSync(path.join(dir, 'crudo', 'cuenta-info.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'crudo', 'cuenta-info.json'), 'utf8')) : {};
// La fecha del último cambio de presupuesto por nombre repetido caería en un conjunto al azar: se exige el ID o el nombre con "#id".
Object.keys(cfg.ultimo_cambio_presupuesto || {}).forEach(k0 => { const hits = Object.keys(C).filter(x => x === k0 || cfgDe(x).corto === k0 || nombreDe(x) === k0 || etiqueta[x] === k0); if (hits.length > 1) { console.error(`config.ultimo_cambio_presupuesto: "${k0}" es el nombre de ${hits.length} conjuntos (${hits.map(x => REG[x].id || x).join(', ')}). Usá el ID del conjunto o el nombre con su #id.`); process.exit(1); } });
const datos = {
  cliente: cfg.cliente, plataforma: cfg.plataforma || 'meta', modo, fecha_analisis: fecha, corte, ventanas: W,
  tipo: TIPO ? { clave: TIPO.clave, nombre: TIPO.nombre, indicador: TIPO.indicador } : null,
  generado: hoyAR(), cuentas: cfg.cuentas, objetivos: OBJ,
  objetivos_negocio: { cpa_objetivo: cfg.cpa_objetivo || null, roas_piso: cfg.roas_piso ?? cfg.roas_equilibrio ?? null, ticket_promedio: cfg.ticket_promedio || null, origen: cfg.objetivos_origen || null },
  corrida_anterior: cfg.corrida_anterior ? path.resolve(dir, cfg.corrida_anterior) : null,
  contexto: cfg.contexto || [],
  cuenta_id: String(cfg.cuentas?.meta || '').replace(/^act_/, ''),
  moneda: CI.moneda || cfg.moneda || null, tipo_cambio_usd: cfg.tipo_cambio_usd || null, avisos_datos: CI.avisos || [],
  // Fecha del último cambio de presupuesto por conjunto. En config puede ir por ID, nombre o nombre corto.
  ultimo_cambio_presupuesto: Object.fromEntries(Object.entries(cfg.ultimo_cambio_presupuesto || {}).map(([k0, v]) => { const kk = Object.keys(C).find(x => x === k0 || (cfgDe(x).corto === k0 || nombreDe(x) === k0 || etiqueta[x] === k0) && true); return [kk ? K(kk) : k0, v]; })),
  conjuntos: Object.fromEntries(Object.entries(C).map(([k, c]) => { const i = infoDe(k) || {}; const pc = i.presupuesto_conjunto_dia > 0 ? { presupuesto_en: 'conjunto', presupuesto_dia: i.presupuesto_conjunto_dia } : i.presupuesto_campana_dia > 0 ? { presupuesto_en: 'campaña', presupuesto_dia: i.presupuesto_campana_dia } : { presupuesto_en: null, presupuesto_dia: null };
    return [K(k), { nombre: nombreDe(k), id: REG[k].id || i.id || null, key: k, campana: campDe[k], campana_id: i.campana_id ?? null, funcion: c.funcion, publico: c.publico || null, funcion_sin_confirmar: sinConfirmar(k), optimization_goal: i.optimization_goal || null, destino: i.destino ?? null, apunta: i.apunta ?? null, ...(({ nombre_no_coincide, cruce_config_meta }) => ({ nombre_no_coincide: nombre_no_coincide || null, cruce_config_meta: cruce_config_meta || null }))(proponer(k)), aprendizaje_status: i.aprendizaje_status ?? null, aprendizaje_conversiones: i.aprendizaje_conversiones ?? null, ...pc, presupuesto_vitalicio: !pc.presupuesto_en && !!(i.presupuesto_conjunto_vitalicio || i.presupuesto_campana_vitalicio) }]; })),
  conjuntos_sin_confirmar: sinConf,
  bloques, anuncios, segmentos: { ult30: segs(segU30), S4: segs(crudo('segmentos-S4.json')) }, cuenta, tienda, ga4, aviso_ga4: avisoGA4
};
fs.writeFileSync(path.join(dir, 'datos.json'), JSON.stringify(datos, null, 1));
const tot = b => Object.values(b.filas).reduce((s, a) => s + a.spend, 0);
if (avisoGA4) console.log('AVISO: ' + avisoGA4);
console.log(`OK datos.json · ${Object.keys(datos.conjuntos).length} conjuntos · ${anuncios.length} anuncios (${anuncios.filter(a => a.imagen_url).length} con imagen) · gasto 30 d ${Math.round(tot(bloques.ult30))} · semanas ${['S1', 'S2', 'S3', 'S4'].map(w => Math.round(tot(bloques[w]))).join(' | ')}`);
