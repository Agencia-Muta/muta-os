/*
 * Validador de las acciones de narrativa.json. Mira SOLO los campos fijos de cada acción (tipo, IDs, montos)
 * contra metricas.json; el texto libre de `porque` y `condicion` no se interpreta. La frase que se muestra en el
 * informe la arma este módulo desde los campos, con los nombres reales tomados de metricas.json por ID.
 *
 * Cualquier cambio en la cuenta de Meta se escribe con su tipo y sus campos. El tipo "otra" es solo para acciones que NO tocan la
 * cuenta (pedirle algo al cliente, revisar el checkout): si nombra un anuncio o conjunto, trae un verbo de cambio o un monto, es error.
 * El resto del texto libre de la narrativa (resumen, lectura por conjunto, anuncios, verificar...) se recorre con textoLibre():
 * una recomendación de cambio escrita ahí, sin pasar por los campos, es error.
 *
 * Uso: const { validarAcciones } = require('./validar-acciones'); validarAcciones(N, M) → { errores, avisos, acciones, fuera_de_regla }
 */
const TIPOS = ['apagar_anuncio', 'sumar_anuncio', 'reemplazar_anuncio', 'cambiar_presupuesto', 'mover_presupuesto', 'renovar_creativo', 'mantener', 'otra'];
const CATEGORIAS = ['escalar', 'sostener', 'testear', 'corregir'];
const CAMBIOS = ['apagar_anuncio', 'sumar_anuncio', 'reemplazar_anuncio', 'cambiar_presupuesto', 'mover_presupuesto', 'renovar_creativo'];
const limpio = n => String(n ?? '').replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '').replace(/^[\s\-–|·:]+/, '').replace(/\s+/g, ' ').trim();
const vacio = s => s == null || String(s).trim() === '';
const fmt = x => (Math.round(x * 100) / 100).toLocaleString('es-AR', { maximumFractionDigits: 2 });
const sinTildes = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const SIMB = { USD: 'US$', ARS: '$', EUR: '€' };

// ---------- detección de cambios escritos en texto ----------
const L = '[a-záéíóúñ]';
const W = s => new RegExp(`(?<!${L})(?:${s})(?!${L})`, 'i');
const RAICES = 'apag|paus|fren|sac|mat|cort|baj|sub|escal|aument|reduc|mov|llev|pon|dej|dupl|prend|activ|desactiv|reemplaz|renov|cambi|cerr|elimin|quit|archiv';
const CLI = '(?:lo|la|los|las|le|les|selo|sela|selos|selas)';
// Infinitivo (apagar, subir), infinitivo con pronombre (apagarlo, pausarlo).
const RE_INF = W(`(?:${RAICES})(?:ar|er|ir)`);
const RE_INFCLI = W(`(?:${RAICES})(?:ar|er|ir)${CLI}`);
// Imperativo: voseo con tilde (apagá, subí, poné), con pronombre (sacalo, ponelo, subile), de ustedes (apaguen, bajen) y frases ("dar de baja", "dejar en").
const RE_VOS_TILDE = W('apag[á]|paus[á]|fren[á]|sac[á]|mat[á]|cort[á]|baj[á]|sub[í]|escal[á]|aument[á]|reduc[í]|mov[é]|llev[á]|pon[é]|dej[á]|dupl[í]c[á]|prend[é]|activ[á]|desactiv[á]|reemplaz[á]|renov[á]|cambi[á]|cerr[á]|elimin[á]|quit[á]|archiv[á]');
const RE_VOS_SUELTO = W('apag[aá]|paus[aá]|fren[aá]|sac[aá]|mat[aá]|cort[aá]|baj[aá]|sub[ií]|escal[aá]|aument[aá]|reduc[ií]|mov[eé]|llev[aá]|pon[eé]|dej[aá]|dupl[ií]c[aá]|prend[eé]|activ[aá]|desactiv[aá]|reemplaz[aá]|renov[aá]|cambi[aá]|cerr[aá]|elimin[aá]|quit[aá]|archiv[aá]');
const RE_CLI_IMP = [W(`(?:apag|paus|fren|sac|mat|cort|baj|aument|escal|llev|dej|dupl|activ|desactiv|reemplaz|renov|cambi|cerr|elimin|quit|archiv)[aá]?${CLI}`), W(`(?:sub|reduc)[ií]${CLI}`), W(`(?:pon|mov|prend)[eé]${CLI}`)];
const RE_USTEDES = W('apaguen|pausen|frenen|saquen|maten|corten|bajen|suban|escalen|aumenten|reduzcan|muevan|lleven|pongan|dejen|dupliquen|prendan|activen|desactiven|reemplacen|renueven|cambien|cierren|eliminen|quiten|archiven');
const RE_FRASES = [W('mueve|mueva'), W('(?:da|dar|dale|dalo|dala|dalos|dalas|de) de baja'), W('dej(?:ar|a|alo|ala|alos|alas) en'), W('pon(?:er|e|elo|ela) en')];
const RE_FUERTE = [RE_INF, RE_INFCLI, RE_VOS_SUELTO, ...RE_CLI_IMP, RE_USTEDES, ...RE_FRASES];
const esImperativo = t => RE_VOS_TILDE.test(t) || RE_CLI_IMP.some(r => r.test(t)) || RE_USTEDES.test(t) || RE_FRASES.some(r => r.test(t));
const esInfinitivo = t => RE_INF.test(t) || RE_INFCLI.test(t);
// Además, en "otra" (mejor un falso positivo): el presente sin tilde (apaga, sube, baja, pausa...).
const RE_PRESENTE = W(`(?:apag|paus|fren|sac|mat|cort|baj|aument|escal|llev|dej|dupl|activ|desactiv|reemplaz|renov|cambi|cerr|elimin|quit|archiv)a|(?:sub|reduc|pon|mov|prend)e|sub|reduc|pon|mov|prend`);
const RE_MODAL = W('hay que|habria que|habría que|conviene|convendria|convendría|recomiendo|recomendamos|sugiero|sugerimos|propongo|deberia|debería|deberiamos|deberíamos|lo mejor es');
const RE_MONTO = /(?:us\$|u\$s|usd|ars|\$)\s*\d|\d[\d.,]*\s*(?:us\$|usd|d[oó]lares|pesos)/i;
const RE_DE_A = /de\s*(?:us\$|u\$s|usd|ars|\$)?\s*(\d+(?:[.,]\d+)?)\s*a\s*(?:us\$|u\$s|usd|ars|\$)?\s*(\d+(?:[.,]\d+)?)/i;
const RE_PRESU_PALABRA = /presupuesto|por d[ií]a|diari[oa]|\/d[ií]a/i;
const hayVerbo = (t, ampliado) => RE_FUERTE.some(r => r.test(t)) || (ampliado && RE_PRESENTE.test(t));
const frases = txt => String(txt ?? '').split(/(?<!\d)[.](?!\d)|[!?;\n]+|\s[•]\s/).map(x => x.trim()).filter(Boolean);

// Nombres de anuncios y conjuntos del análisis para comparar: minúsculas, sin tildes, guiones y guion bajo como espacio, de 4 letras o más.
const normNombre = x => sinTildes(limpio(x)).replace(/[_\-|·]+/g, ' ').replace(/\s+/g, ' ').trim();
function nombresDel(M) {
  const set = new Map();
  (M.anuncios || []).forEach(a => { const n = normNombre(a.n).slice(0, 40); if (n.length >= 4) set.set(n, 'anuncio'); });
  (M.conjuntos || []).forEach(c => { const n = normNombre(c.n).slice(0, 40); if (n.length >= 4) set.set(n, 'conjunto'); });
  [...(M.apagados || []).map(x => x.n), ...(M.sin_entrega || [])].forEach(x => { const n = normNombre(x); if (n.length >= 4) set.set(n, 'conjunto'); });
  return [...set.keys()];
}
const nombraAlgo = (t, nombres) => nombres.find(n => normNombre(t).includes(n));
// Una frase de texto libre es una recomendación de cambio si trae un imperativo (voseo o ustedes), un infinitivo con modal ("conviene apagarlo", "hay que pausar"),
// o un "de X a Y" de presupuesto junto a algún verbo de cambio. La descripción ("volvió a subir su CPA", "no logra sacar ventas") pasa.
function esRecomendacion(f) {
  const t = f.toLowerCase(), imp = esImperativo(t), inf = esInfinitivo(t), modal = RE_MODAL.test(t) && (inf || RE_VOS_SUELTO.test(t));
  const deA = RE_DE_A.test(f) && RE_PRESU_PALABRA.test(f) && (imp || inf || RE_MODAL.test(t));
  return imp || modal || deA;
}

// Texto libre de la narrativa fuera de `acciones` (el `porque` y la `condicion` de cada acción citan sus propios montos y no se recorren).
function textoLibre(N, M) {
  const errores = [], nombres = nombresDel(M);
  const campos = [['titulo', N.titulo], ['estado_sugerido', N.estado_sugerido], ['estado_motivo', N.estado_motivo], ['segmentos', N.segmentos], ['embudo', N.embudo], ['anuncios', N.anuncios], ['tienda', N.tienda]];
  (Array.isArray(N.resumen) ? N.resumen : [N.resumen]).forEach((x, i) => campos.push([`resumen[${i + 1}]`, x]));
  (Array.isArray(N.alertas) ? N.alertas : []).forEach((x, i) => campos.push([`alertas[${i + 1}]`, x]));
  (Array.isArray(N.verificar) ? N.verificar : []).forEach((x, i) => campos.push([`verificar[${i + 1}]`, x]));
  (Array.isArray(N.preguntas) ? N.preguntas : []).forEach((x, i) => campos.push([`preguntas[${i + 1}]`, x]));
  (Array.isArray(N.conjuntos) ? N.conjuntos : []).forEach(c => { campos.push([`conjuntos "${c?.n}" lectura`, c?.lectura]);
    if (!vacio(c?.presupuesto)) errores.push(`narrativa.conjuntos "${c?.n}": el campo "presupuesto" ya no existe, el informe muestra el presupuesto desde los datos. Sacalo: las recomendaciones de cambio van solo en acciones.`); });
  campos.forEach(([donde, v]) => {
    if (vacio(v)) return;
    frases(typeof v === 'string' ? v : JSON.stringify(v)).forEach(f => {
      if (esRecomendacion(f)) errores.push(`${donde}: "${f.slice(0, 90)}${f.length > 90 ? '...' : ''}" es una recomendación de cambio escrita en texto libre. Las recomendaciones de cambio van solo en acciones, con su tipo y sus campos.`);
    });
  });
  return errores;
}

function validarAcciones(N, M) {
  const errores = [], avisos = [], fuera = [];
  const R = M.reglas || {}, RA = R.anuncios || {}, RP = R.presupuesto || {};
  const lim = M.limite_presupuesto ?? 0.2;
  const diasMin = RP.dias_entre_cambios ?? 7, diasUrg = RP.dias_entre_cambios_urgente ?? 5;
  const pesoAlto = RA.peso_alto_conjunto_gasto ?? 0.4;
  const conjuntos = M.conjuntos || [], anuncios = M.anuncios || [];
  // Los conjuntos y los anuncios se buscan por ID; el nombre vale solo para el conjunto que no tiene ID y en un mapa aparte.
  const porId = new Map(), porNom = new Map(), porIdA = new Map();
  conjuntos.forEach(c => { if (c.id != null) porId.set(String(c.id), c); porNom.set(String(c.n), c); });
  anuncios.forEach(a => porIdA.set(String(a.id), a));
  const resolverC = x => { const k = String(x); return porId.get(k) || (porNom.has(k) && porNom.get(k).id == null ? porNom.get(k) : null) || porNom.get(k) || null; };
  const apagadosN = new Set([...(M.apagados || []).map(x => x.n), ...(M.sin_entrega || [])].map(String));
  const conjDe = a => conjuntos.find(c => c.n === a.conjunto);
  const nomC = c => c.n, nomA = a => limpio(a.n);
  const mon = M.meta?.moneda ?? M.moneda ?? null, sim = mon ? (SIMB[String(mon).toUpperCase()] || String(mon).toUpperCase()) : '';
  const money = x => [sim, fmt(x)].filter(Boolean).join(' ');
  const nombres = nombresDel(M);
  const cerca = (x, y) => Math.abs(x - y) <= Math.max(0.011, Math.abs(y) * 0.01);

  const lista = Array.isArray(N.acciones) ? N.acciones : [];
  const norm = [];
  const cambiosPorConjunto = new Map();
  const apagadosPorConjunto = new Map();

  lista.forEach((a, i) => {
    const E = (m) => errores.push(`Acción ${i + 1} (${a?.tipo || 'sin tipo'}): ${m}`);
    const out = { i, tipo: a?.tipo, porque: a?.porque ?? a?.por_que ?? '', condicion: a?.condicion ?? '', frase: '', categoria: null, reemplazo: a?.reemplazo ?? '' };
    norm.push(out);
    if (!a || !TIPOS.includes(a.tipo)) { errores.push(`Acción ${i + 1}: falta "tipo" o no es válido ("${a?.tipo ?? ''}"). Usá uno de: ${TIPOS.join(', ')}. Los campos son fijos: tipo, conjunto_id, anuncio_id, de, a, porque, condicion.`); out.frase = a?.texto || a?.accion || ''; return; }
    if (a.categoria != null && !CATEGORIAS.includes(a.categoria)) E(`"categoria" tiene que ser ${CATEGORIAS.join(', ')} (o no ponerla: se deduce del tipo).`);
    if (vacio(out.porque)) E('falta "porque" (qué problema resuelve o qué gana el negocio, con el número).');
    if (vacio(out.condicion) && a.tipo !== 'mantener') E('falta "condicion" (qué número la sostiene o la corta, y cuándo se revisa).');
    // Los montos son números JSON: "1.700" como texto se leería como 1,7.
    const monto = (campo, v) => { if (v == null) return null; if (typeof v !== 'number' || !isFinite(v)) { E(`"${campo}" tiene que ser un número (sin comillas ni punto de miles), no el texto ${JSON.stringify(v)}.`); return null; } return v; };

    // ---- resolver IDs ----
    let ad = null, cj = null, dest = null;
    if (a.anuncio_id != null) { ad = porIdA.get(String(a.anuncio_id)) || null; if (!ad) E(`el anuncio_id "${a.anuncio_id}" no existe en metricas.json. Copialo de la columna id de los anuncios del resumen.`); }
    if (a.conjunto_id != null) {
      cj = resolverC(a.conjunto_id);
      if (!cj) E(apagadosN.has(String(a.conjunto_id)) ? `el conjunto "${a.conjunto_id}" está pausado o sin entrega: no se le proponen cambios.` : `el conjunto_id "${a.conjunto_id}" no existe en metricas.json. Usá el id (o el nombre exacto) de un conjunto del análisis.`);
    }
    if (ad && !cj) cj = conjDe(ad) || null;
    if (ad && cj && ad.conjunto !== cj.n) E(`el anuncio "${nomA(ad)}" es del conjunto "${ad.conjunto}", no de "${cj.n}". Corregí conjunto_id o anuncio_id.`);
    if (a.destino_id != null) { dest = resolverC(a.destino_id); if (!dest) E(`el destino_id "${a.destino_id}" no existe en metricas.json.`); }

    // ---- campos obligatorios por tipo ----
    const falta = (campo, ok) => { if (!ok) E(`falta "${campo}".`); return ok; };
    const de = monto('de', a.de), aa = monto('a', a.a);
    let pct = null, mov = null;
    // Presupuesto actual de un conjunto según los datos: { monto, en } o null. En CBO el presupuesto es el de la campaña.
    const real = c => c && c.presupuesto_dia != null && c.presupuesto_dia > 0 ? { monto: c.presupuesto_dia, en: c.presupuesto_en || 'conjunto' } : null;
    const confirmado = a.presupuesto_confirmado_por_persona === true;
    switch (a.tipo) {
      case 'apagar_anuncio': falta('anuncio_id', a.anuncio_id != null); if (/^\s*(ninguno|ninguna|nada|no|n\/a|-|\.|sin reemplazo|sin plan|nada que reemplazar|no hay|no aplica)\s*\.?\s*$/i.test(String(a.reemplazo ?? ''))) E('"reemplazo" tiene que decir qué lo reemplaza o a dónde va ese presupuesto, no "ninguno" ni "sin reemplazo".'); break;
      case 'reemplazar_anuncio': falta('anuncio_id', a.anuncio_id != null); falta('reemplazo (qué anuncio entra en su lugar)', !vacio(a.reemplazo)); break;
      case 'renovar_creativo': falta('anuncio_id', a.anuncio_id != null); break;
      case 'sumar_anuncio': falta('conjunto_id', a.conjunto_id != null); break;
      case 'cambiar_presupuesto': {
        falta('conjunto_id', a.conjunto_id != null);
        if (de == null || aa == null || de <= 0 || aa <= 0) { E('faltan "de" y "a" (presupuesto diario actual y nuevo, en números mayores a 0).'); break; }
        const r = real(cj);
        if (cj && r && r.en === 'campaña' && String(a.campana_id ?? '') !== String(cj.campana_id ?? '__')) E(`el presupuesto de "${cj.n}" está en la campaña (CBO): la acción lleva "campana_id": "${cj.campana_id}" y "de" es el presupuesto de la campaña (${money(r.monto)}).`);
        if (cj && r) { if (!cerca(de, r.monto)) E(`"de" (${fmt(de)}) no coincide con el presupuesto actual que informa el conector para "${cj.n}" (${money(r.monto)} por día${r.en === 'campaña' ? ', de la campaña' : ''}). Corregilo desde resumen.txt.`); }
        else if (cj && !confirmado) E(`no hay dato del presupuesto actual de "${cj.n}" en los datos (el conector no lo trajo o es un presupuesto vitalicio): "de" sería un número sin fuente. Preguntale a la persona el presupuesto actual (Administrador de anuncios); solo si te lo da en el chat de esta corrida, la acción lleva "presupuesto_confirmado_por_persona": true.`);
        pct = (aa - (r ? r.monto : de)) / (r ? r.monto : de);
        break;
      }
      case 'mover_presupuesto': {
        falta('conjunto_id (el conjunto de donde sale la plata)', a.conjunto_id != null); falta('destino_id (el conjunto al que va)', a.destino_id != null);
        if (a.pct != null) E('"pct" no existe en este tipo: el porcentaje se calcula siempre desde los montos. Sacalo y completá de_origen, a_origen, de_destino, a_destino (o dejá que salgan de los datos con "monto").');
        const dO = monto('de_origen', a.de_origen), aO = monto('a_origen', a.a_origen), dD = monto('de_destino', a.de_destino), aD = monto('a_destino', a.a_destino), mt = monto('monto', a.monto);
        if (a.de != null || a.a != null) E('"de" y "a" son de cambiar_presupuesto: acá van de_origen, a_origen, de_destino y a_destino.');
        if (!cj || !dest) break;
        const rO = real(cj), rD = real(dest);
        [cj, dest].forEach(c => { if (c.presupuesto_en === 'campaña') E(`"${c.n}" tiene el presupuesto en la campaña (CBO): no se mueve plata entre conjuntos, se cambia el de la campaña con cambiar_presupuesto.`); });
        if (cj.presupuesto_en === 'campaña' || dest.presupuesto_en === 'campaña') break;
        const explicitos = [dO, aO, dD, aD].every(x => x != null);
        let o0, o1, d0, d1;
        if (explicitos) {
          [o0, o1, d0, d1] = [dO, aO, dD, aD];
          const sale = o0 - o1, entra = d1 - d0;
          if (!(sale > 0)) E('lo que sale del origen tiene que ser mayor a 0 (a_origen menor que de_origen).');
          else if (!cerca(entra, sale)) E(`lo que sale de "${cj.n}" (${fmt(sale)}) no es lo que entra a "${dest.n}" (${fmt(entra)}): es un movimiento, no dos cambios.`);
          if (mt != null && !cerca(mt, sale)) E(`"monto" (${fmt(mt)}) no coincide con la diferencia de los presupuestos (${fmt(sale)}).`);
          if (rO && !cerca(o0, rO.monto)) E(`"de_origen" (${fmt(o0)}) no coincide con el presupuesto actual de "${cj.n}" (${money(rO.monto)}).`);
          if (rD && !cerca(d0, rD.monto)) E(`"de_destino" (${fmt(d0)}) no coincide con el presupuesto actual de "${dest.n}" (${money(rD.monto)}).`);
          if ((!rO || !rD) && !confirmado) E('no hay dato del presupuesto actual de uno de los dos conjuntos en los datos: con montos escritos a mano la acción lleva "presupuesto_confirmado_por_persona": true (la persona lo da en el chat de esta corrida, preguntale; nunca de rutina).');
        } else if (rO && rD && mt != null && mt > 0) { [o0, o1, d0, d1] = [rO.monto, rO.monto - mt, rD.monto, rD.monto + mt]; }
        else { E('faltan de_origen, a_origen, de_destino y a_destino (montos diarios de los dos conjuntos), o que los datos traigan el presupuesto real de los dos y la acción lleve "monto".'); break; }
        if (o1 < 0 || o1 > o0) E(`el movimiento saca ${fmt(o0 - o1)} de un conjunto que tiene ${fmt(o0)} por día: es más del límite de ${Math.round(lim * 100)}% por cambio (y deja el origen en negativo).`);
        else if (o0 > 0 && d0 > 0 && o1 >= 0) { mov = { o0, o1, d0, d1, monto: o0 - o1 }; pct = Math.max(Math.abs((o1 - o0) / o0), Math.abs((d1 - d0) / d0)); [[cj, o0, o1, 'origen'], [dest, d0, d1, 'destino']].forEach(([c, x0, x1, lado]) => { const p = (x1 - x0) / x0; if (Math.abs(p) > lim + 1e-9 && !a.extremo) E(`cambia el presupuesto de ${lado} "${c.n}" ${fmt(p * 100)}%, más del límite de ${Math.round(lim * 100)}% por cambio. Movés menos, o poné "extremo": true con el motivo en "porque".`); }); }
        if (cj.funcion && dest.funcion && cj.funcion !== dest.funcion) E(`"${cj.n}" es ${cj.funcion} y "${dest.n}" es ${dest.funcion}: solo se mueve presupuesto entre conjuntos de la misma función (frío con frío, tibio con tibio).`);
        if (dest.llega_a_vara !== true) E(`el destino "${dest.n}" ${dest.llega_a_vara === false ? 'no llega' : 'no tiene dato para saber si llega'} a la vara: no se le suma presupuesto.`);
        break;
      }
      case 'otra': falta('texto', !vacio(a.texto)); break;
    }

    // ---- categoría y frase ----
    out.categoria = CATEGORIAS.includes(a.categoria) ? a.categoria : ({ apagar_anuncio: 'corregir', reemplazar_anuncio: 'corregir', sumar_anuncio: 'testear', renovar_creativo: 'testear', mover_presupuesto: 'escalar', mantener: 'sostener', otra: 'sostener', cambiar_presupuesto: pct != null && pct < 0 ? 'corregir' : 'escalar' })[a.tipo];
    const cN = cj ? nomC(cj) : null, aN = ad ? nomA(ad) : null;
    const enCamp = cj && cj.presupuesto_en === 'campaña';
    out.frase = ({
      apagar_anuncio: () => `Apagá "${aN}"${cN ? ` del conjunto ${cN}` : ''}.`,
      sumar_anuncio: () => `Sumá un anuncio nuevo en ${cN}${aN ? ` (a partir de "${aN}")` : ''}${a.reemplazo ? `: ${a.reemplazo}` : ''}.`,
      reemplazar_anuncio: () => `Reemplazá "${aN}"${cN ? ` en ${cN}` : ''} por ${a.reemplazo}.`,
      cambiar_presupuesto: () => de != null && aa != null ? `${aa >= de ? 'Subí' : 'Bajá'} ${enCamp ? `el presupuesto de la campaña${cj.campana ? ` "${cj.campana}"` : ''} (CBO, conjunto ${cN})` : cN} de ${money(de)} a ${money(aa)} por día (${pct >= 0 ? '+' : ''}${fmt(pct * 100)}%).` : `Cambiá el presupuesto de ${cN}.`,
      mover_presupuesto: () => mov ? `Mové ${money(mov.monto)} por día de ${cN} (de ${money(mov.o0)} a ${money(mov.o1)}) a ${nomC(dest)} (de ${money(mov.d0)} a ${money(mov.d1)}).` : `Mové presupuesto de ${cN || '?'} a ${dest ? nomC(dest) : '?'}.`,
      renovar_creativo: () => `Renová el creativo de "${aN}"${cN ? ` en ${cN}` : ''}.`,
      mantener: () => `Mantené ${aN ? `"${aN}"` : cN || 'la cuenta'} como está.`,
      otra: () => String(a.texto || '')
    })[a.tipo]();

    // ---- banderas de confirmación: las pone quien corre la skill solo con la respuesta de la persona; el informe las muestra ----
    out.banderas = [];
    if (a.presupuesto_confirmado_por_persona === true) out.banderas.push('presupuesto actual informado por la persona (no sale del conector)');
    if (a.sin_cambios_en_7_dias_confirmado === true) out.banderas.push('sin cambios de presupuesto en los últimos 7 días, según la persona');
    if (a.decision_manual === true) out.banderas.push('decidido a mano por la persona (anuncio con 40% o más del gasto de su conjunto)');
    if (a.extremo === true) out.banderas.push('cambio fuera del límite de presupuesto, con el motivo escrito');
    // ---- porque, condicion y reemplazo: los números que sostienen la acción van libres, pero una orden sobre OTRA entidad no ----
    {
      const propios = [cj && cj.n, ad && ad.n, dest && dest.n].filter(Boolean).map(normNombre);
      const ajenos = nombres.filter(n => !propios.some(p => p.includes(n) || n.includes(p)));
      [['porque', out.porque], ['condicion', out.condicion], ['reemplazo', a.reemplazo]].forEach(([campo, v]) => {
        if (vacio(v)) return;
        frases(String(v)).forEach(f => { const otro = nombraAlgo(f, ajenos); if (otro && esRecomendacion(f)) E(`"${campo}" da una orden sobre "${otro}", que no es de esta acción: "${f.slice(0, 80)}". Escribí esa recomendación como su propia acción, con tipo y campos.`); });
      });
    }
    // ---- modo automático: la función del conjunto la propuso armar.js y nadie la confirmó. No frena, avisa y el informe lo marca ----
    out.sin_confirmar = [...new Set([cj, dest].filter(c => c && c.funcion_sin_confirmar).map(c => c.n))];
    if (out.sin_confirmar.length) avisos.push(`Acción ${i + 1} (${a.tipo}): la función de ${out.sin_confirmar.map(n => `"${n}"`).join(' y ')} está sin confirmar (la propuso el modo automático). El informe la marca; confirmala antes de ejecutar.`);
    // ---- "otra": solo acciones que NO tocan la cuenta de Meta ----
    if (a.tipo === 'otra') {
      const t = String(a.texto || '').toLowerCase(), tc = String(a.texto || '') + ' ' + out.condicion;
      // Control de texto con nombres y verbos: se conserva para que el error diga qué frenó (guardería, aprendizaje, pausado...).
      const apaga = /apag|paus|fren|poda|desactiv|cerr[aáe]|cerrar|cort[aáe]|cortar|sac[aá](?![a-záéíóúñ])|sacar|elimin|quit[aá](?![a-záéíóúñ])|quitar|mat[aá](?![a-záéíóúñ])|dar de baja|dalo de baja|baja de/i.test(t);
      const presu = /presupuesto|push|sub[ií](?![a-záéíóúñ])|subir|baj[aá](?![a-záéíóúñ])|bajar|escal|aument|reduc|mov[eé](?![a-záéíóúñ])|mover|llev[aá](?![a-záéíóúñ])|llevar|pas[aá](?![a-záéíóúñ])|pasar|dupl|pon[eé]|poner/i.test(t);
      const nombresA = est => [...new Set(anuncios.filter(x => x.estado === est).map(x => limpio(x.n)))].filter(n => n.length >= 4 && t.includes(n.toLowerCase().slice(0, 30)));
      if (apaga || presu || /reactiv|prend[eé]|dupl|renov/.test(t)) {
        nombresA('pausado').forEach(n => E(`el texto propone cambios sobre "${n}", que está pausado. Lo pausado solo se compara.`));
        [...apagadosN].filter(n => n.length >= 4 && t.includes(n.toLowerCase())).forEach(n => E(`el texto propone cambios sobre el conjunto "${n}", que está pausado.`));
      }
      if (apaga) nombresA('guarderia').forEach(n => E(`el texto propone apagar "${n}", que está en guardería. Todavía no gastó lo suficiente para juzgarlo.`));
      if (apaga && vacio(a.reemplazo)) E('el texto apaga algo sin plan. Completá "reemplazo" o usá tipo reemplazar_anuncio.');
      const m = t.match(RE_DE_A);
      const pcts = [...tc.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map(x => +x[1].replace(',', '.'));
      const pDeA = m && +m[1].replace(',', '.') > 0 ? Math.abs((+m[2].replace(',', '.') - +m[1].replace(',', '.')) / +m[1].replace(',', '.')) : null;
      if (presu && !a.extremo) {
        if (pDeA != null && pDeA > lim + 1e-9) E(`el texto cambia un presupuesto ${Math.round(pDeA * 100)}% (de ${m[1]} a ${m[2]}), más del límite de ${Math.round(lim * 100)}%. Usá tipo cambiar_presupuesto con de y a, o "extremo": true justificado.`);
        else if (pcts.some(p => p > lim * 100)) avisos.push(`Acción ${i + 1}: el texto menciona un ${Math.max(...pcts)}% en un cambio de presupuesto; el límite es ${Math.round(lim * 100)}%.`);
      }
      if (presu || apaga) conjuntos.filter(c => c.n.length >= 4 && t.includes(c.n.toLowerCase())).forEach(c => {
        if (c.no_tocar) E(`el texto toca "${c.n}", que está en aprendizaje.`);
        if (c.presupuesto_bloqueado && !a.urgente) E(`el texto cambia el presupuesto de "${c.n}", que lo cambió hace ${c.dias_desde_cambio} día(s); hay que esperar ${diasMin}.`);
      });
      // Control general: "otra" no es una vía para proponer cambios.
      const tx = String(a.texto || ''), nombrado = nombraAlgo(tx, nombres);
      if (nombrado || hayVerbo(tx.toLowerCase(), true) || RE_MONTO.test(tx) || /por d[ií]a/i.test(tx) || RE_DE_A.test(tx)) E(`esto es un cambio en la cuenta: escribilo con su tipo y sus campos (${CAMBIOS.join(', ')}). "otra" es solo para lo que no toca la cuenta de Meta, sin nombrar anuncios ni conjuntos, sin montos y sin verbos de cambio.`);
      return;
    }

    // ---- frenos sobre campos ----
    const esCambio = CAMBIOS.includes(a.tipo);
    // En CBO el presupuesto es de la campaña: vara, aprendizaje, 7 días y un cambio por vez se evalúan sobre todos los conjuntos analizados de esa campaña.
    const miembros = c => c && c.presupuesto_en === 'campaña' && c.campana_id != null ? conjuntos.filter(x => x.presupuesto_en === 'campaña' && x.campana_id === c.campana_id) : [c];
    const conjuntosTocados = [...new Set([...(a.tipo === 'cambiar_presupuesto' ? miembros(cj) : [cj]), a.tipo === 'mover_presupuesto' ? dest : null].filter(Boolean))];
    const esPresu = a.tipo === 'cambiar_presupuesto' || a.tipo === 'mover_presupuesto';
    const apagaAd = a.tipo === 'apagar_anuncio' || a.tipo === 'reemplazar_anuncio';

    if (a.tipo === 'cambiar_presupuesto' && pct != null && Math.abs(pct) > lim + 1e-9 && !a.extremo) E(`cambia el presupuesto ${fmt(pct * 100)}%, más del límite de ${Math.round(lim * 100)}% por cambio. Bajalo a ${Math.round(lim * 100)}% o menos, o poné "extremo": true con el motivo en "porque".`);
    if (a.extremo === true) { if (!esPresu) E('"extremo" solo vale en cambios de presupuesto.'); else if (a.urgente) E('"extremo" y "urgente" no van juntos: son dos excepciones a la vez.'); else fuera.push({ i, frase: out.frase, porque: out.porque }); }
    if (a.tipo === 'cambiar_presupuesto' && aa != null && de != null && aa > de && cj) conjuntosTocados.filter(c => c.llega_a_vara !== true).forEach(c => E(`sube el presupuesto${c.n !== cj.n || cj.presupuesto_en === 'campaña' ? ' de la campaña, y su conjunto' : ' de'} "${c.n}" ${c.llega_a_vara === false ? 'no llega' : 'no tiene dato para saber si llega'} a la vara: solo se le suma presupuesto si llegan todos los conjuntos que lo comparten. Bajar sí se puede.`));
    if (esPresu) conjuntosTocados.forEach(c => {
      if (c.dias_desde_cambio == null && !c.presupuesto_bloqueado) { if (a.sin_cambios_en_7_dias_confirmado !== true) E(`no hay fecha del último cambio de presupuesto de "${c.n}": sin ese dato no se asume que pasaron ${diasMin} días. Preguntale a la persona si cambió el presupuesto en los últimos ${diasMin} días; solo si te lo confirma en el chat de esta corrida, la acción lleva "sin_cambios_en_7_dias_confirmado": true (nunca de rutina).`); return; }
      if (!c.presupuesto_bloqueado) return;
      if (!a.urgente) E(`"${c.n}" cambió de presupuesto hace ${c.dias_desde_cambio} día(s) y el método pide ${diasMin} entre cambios. Sacá la acción, o poné "urgente": true si no puede esperar (mínimo ${diasUrg} días).`);
      else if (c.dias_desde_cambio < diasUrg) E(`"${c.n}" cambió de presupuesto hace ${c.dias_desde_cambio} día(s); ni siendo urgente se cambia antes de ${diasUrg}.`);
    });
    if (esCambio) {
      conjuntosTocados.forEach(c => {
        if (c.no_tocar) E(`"${c.n}" está en aprendizaje: no se toca ni el conjunto ni sus anuncios hasta que salga.`);
        if (c.entrega_ultima_semana === false) E(`"${c.n}" no tuvo entrega la última semana: se toma como pausado y no se le proponen cambios.`);
      });
      if (ad && ad.estado === 'pausado') E(`"${nomA(ad)}" está pausado: lo pausado solo se compara. Si no está claro por qué se pausó, va a "preguntas".`);
    }
    if (a.decision_manual === true) {
      if (!apagaAd) E('"decision_manual" solo vale al apagar o reemplazar un anuncio en estado "Decidir a mano".');
      else if (ad && ad.estado !== 'decidir_a_mano') E(`"decision_manual" solo destraba la regla del ${Math.round(pesoAlto * 100)}% en anuncios en estado "Decidir a mano", y "${nomA(ad)}" está en "${ad.etiqueta || ad.estado}". Un ganador, un techo alto, uno en guardería o el único activo no se apaga con esto.`);
    }
    if (apagaAd && ad) {
      if (ad.estado === 'embudo') E(`"${nomA(ad)}" está en Top funnel (${ad.motivo}): abre mercado en un conjunto frío y no va a poda. No se apaga.`);
      if (ad.estado === 'guarderia') E(`"${nomA(ad)}" está en guardería (${ad.motivo}): todavía no gastó lo suficiente para juzgarlo. No se apaga.`);
      if (ad.estado === 'capilla' && ad.capilla_tipo !== 'ganador_en_caida') E(`"${nomA(ad)}" está en capilla (${ad.motivo}): se resuelve la semana siguiente, pasa a poda o sale de capilla. No se apaga ni se reemplaza ahora.`);
      if (ad.capilla_tipo === 'ganador_en_caida') E(`"${nomA(ad)}" fue un ganador que cayó: no se apaga, se renueva. Usá tipo renovar_creativo.`);
      const share = ad.pct_gasto_conjunto ?? ad.share;
      if (share != null && share >= pesoAlto - 1e-9 && !(a.decision_manual === true && ad.estado === 'decidir_a_mano' && !vacio(a.porque)))
        E(`"${nomA(ad)}" se lleva ${Math.round(share * 100)}% del gasto de su conjunto (el límite es ${Math.round(pesoAlto * 100)}% o más)${ad.pct_facturacion_conjunto != null ? ` y ${Math.round(ad.pct_facturacion_conjunto * 100)}% de la facturación` : ''}: sacarlo cambia cómo rinde el conjunto. No se apaga solo. Si la persona lo decide a mano (preguntale en el chat de esta corrida), poné "decision_manual": true y explicá en "porque" (solo vale si está en "Decidir a mano").`);
    }
    if (a.tipo === 'apagar_anuncio' && vacio(a.reemplazo)) E(`apaga "${aN || a.anuncio_id}" sin plan. Completá "reemplazo" (qué anuncio lo reemplaza o a dónde va ese presupuesto) o usá tipo reemplazar_anuncio.`);
    if (a.tipo === 'apagar_anuncio' && cj && ad) {
      const activos = cj.anuncios_activos ?? anuncios.filter(x => x.conjunto === cj.n && x.activo).length;
      const ya = apagadosPorConjunto.get(cj.n) || 0;
      if (activos - ya <= 1) E(`"${aN}" es el único anuncio activo de "${cj.n}"${ya ? ' después de las otras bajas' : ''}: apagarlo deja el conjunto sin nada. Usá reemplazar_anuncio (apaga y suma en el mismo conjunto).`);
      apagadosPorConjunto.set(cj.n, ya + 1);
    }
    // un cambio por vez, solo en conjuntos que llegan a la vara (o sin dato)
    if (esCambio) conjuntosTocados.forEach(c => {
      if (c.llega_a_vara === false) return;
      const prev = cambiosPorConjunto.get(c.n) || [];
      if (prev.length) E(`"${c.n}" ya tiene un cambio en la acción ${prev[0].i + 1} (${prev[0].tipo}). Mientras el conjunto funciona (llega a la vara o no hay dato) va un cambio por vez. Dejá solo uno y pasá el otro a "verificar" para la semana que viene.`);
      prev.push({ i, tipo: a.tipo }); cambiosPorConjunto.set(c.n, prev);
    });
  });

  textoLibre(N, M).forEach(e => errores.push(e));
  const cats = new Set(norm.map(x => x.categoria));
  CATEGORIAS.forEach(t => { if (!cats.has(t)) avisos.push(`No hay acciones de categoría "${t}": si no corresponde, decirlo con una acción tipo mantener que explique por qué`); });
  return { errores, avisos, acciones: norm, fuera_de_regla: fuera };
}

module.exports = { validarAcciones, textoLibre, TIPOS, CATEGORIAS };
