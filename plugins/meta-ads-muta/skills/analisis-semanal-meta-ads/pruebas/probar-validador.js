#!/usr/bin/env node
/*
 * Prueba autónoma del validador de acciones (scripts/validar-acciones.js) y de render.js.
 * Arma su propio metricas.json en una carpeta temporal del sistema. Termina en "Todo OK" o con código 1.
 *   node pruebas/probar-validador.js
 */
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const { validarAcciones } = require('../scripts/validar-acciones');
let fallas = 0, total = 0;
const ok = (c, m) => { total++; if (!c) { fallas++; console.log('  FALLA: ' + m); } };

// ---------- datos de prueba ----------
const conj = (id, n, o = {}) => ({ id, n, funcion: 'frio', llega_a_vara: true, no_tocar: false, aprendizaje: 'ok', entrega_ultima_semana: true, presupuesto_bloqueado: false, dias_desde_cambio: 20, anuncios_activos: 3, presupuesto_en: 'conjunto', presupuesto_dia: 20, campana_id: 'k1', campana: 'Camp 1', ...o });
const ad = (id, n, c, o = {}) => ({ id, n, conjunto: c, estado: 'normal', etiqueta: 'En línea', motivo: 'ok', activo: true, pct_gasto_conjunto: 0.2, pct_facturacion_conjunto: 0.2, capilla_tipo: null, ...o });
function datos() {
  const M = {
    meta: { moneda: 'USD' },
    reglas: { anuncios: { peso_alto_conjunto_gasto: 0.4, guarderia_gasto_en_cpas: 2, guarderia_dias: 7 }, presupuesto: { dias_entre_cambios: 7, dias_entre_cambios_urgente: 5, mover_solo_si_ventaja_14d: 0.15 } },
    limite_presupuesto: 0.2,
    conjuntos: [
      conj('c1', 'Frío Amplio'), conj('c2', 'Frío Intereses', { llega_a_vara: false }), conj('c3', 'RMK Visitantes', { llega_a_vara: null, funcion: 'tibio', presupuesto_bloqueado: true, dias_desde_cambio: 3 }),
      conj('c4', 'Conjunto Nuevo', { no_tocar: true, aprendizaje: 'en_aprendizaje' }), conj('c5', 'Conjunto Solo Uno', { anuncios_activos: 1 })
    ],
    anuncios: [
      ad('a1', 'Video promo a cámara', 'Frío Amplio'), ad('a2', 'Video nuevo', 'Frío Amplio', { estado: 'guarderia', etiqueta: 'Guardería', motivo: 'gastó poco' }),
      ad('a3', 'Carrusel campeón', 'Frío Amplio', { estado: 'capilla', capilla_tipo: 'ganador_en_caida' }), ad('a4', 'Reel gigante', 'Frío Amplio', { estado: 'decidir_a_mano', etiqueta: 'Decidir a mano', pct_gasto_conjunto: 0.5, pct_facturacion_conjunto: 0.55 }),
      ad('a5', 'Imagen precio', 'Frío Amplio', { estado: 'poda', pct_gasto_conjunto: 0.05 }), ad('a6', 'Video viejo', 'Frío Amplio', { estado: 'pausado', activo: false }),
      ad('b1', 'Video promo b', 'Frío Intereses'), ad('b2', 'Imagen b', 'Frío Intereses', { estado: 'poda' }), ad('b3', 'Carrusel b', 'Frío Intereses'),
      ad('r1', 'DPA visitantes', 'RMK Visitantes'), ad('s1', 'Único anuncio', 'Conjunto Solo Uno', { pct_gasto_conjunto: 0.3 }), ad('n1', 'Anuncio del nuevo', 'Conjunto Nuevo')
    ],
    apagados: [{ n: 'Conjunto Viejo Apagado' }], sin_entrega: []
  };
  return M;
}
const acc = (o) => ({ porque: 'Porque el número lo dice', condicion: 'Si el costo sube 20%, se corta', ...o });
const validar = (acciones, M = datos()) => validarAcciones({ acciones }, M);
const errCon = (r, frag) => r.errores.some(e => e.toLowerCase().includes(frag.toLowerCase()));

// caso que debe frenar: texto esperado en el error. caso que pasa: sin errores.
function frena(nombre, acciones, frag, M) { const r = validar(acciones, M); ok(errCon(r, frag), `${nombre}: tenía que frenar con "${frag}" y dio ${JSON.stringify(r.errores)}`); }
function pasa(nombre, acciones, M) { const r = validar(acciones, M); ok(r.errores.length === 0, `${nombre}: tenía que pasar y dio ${JSON.stringify(r.errores)}`); return r; }

// ---------- campos y IDs ----------
frena('sin tipo', [acc({ accion: 'Apagá algo' })], 'falta "tipo"');
frena('tipo inválido', [acc({ tipo: 'escalar', accion: 'x' })], 'no es válido');
frena('id de anuncio inexistente', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'zzz', reemplazo: 'x' })], 'no existe');
frena('id de conjunto inexistente', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'zzz', de: 10, a: 11 })], 'no existe');
frena('anuncio y conjunto no coinciden', [acc({ tipo: 'renovar_creativo', anuncio_id: 'a1', conjunto_id: 'c2' })], 'es del conjunto');
frena('conjunto pausado por nombre', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'Conjunto Viejo Apagado', de: 10, a: 11 })], 'pausado');
frena('falta porque', [{ tipo: 'mantener', conjunto_id: 'c1' }], 'falta "porque"');
frena('falta condicion', [{ tipo: 'sumar_anuncio', conjunto_id: 'c1', porque: 'x' }], 'falta "condicion"');
frena('cambiar_presupuesto sin montos', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1' })], 'faltan "de" y "a"');

// ---------- tope de 20% ----------
frena('presupuesto +47%', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 29 })], 'más del límite de 20%');
pasa('presupuesto +20% exacto', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 24 })]);
pasa('presupuesto +45% extremo', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 29, extremo: true })]);
frena('mover con pct de más', [acc({ tipo: 'mover_presupuesto', conjunto_id: 'c1', destino_id: 'c2', de_origen: 20, a_origen: 14, de_destino: 20, a_destino: 26 })], 'más del límite');

// ---------- 7 días entre cambios ----------
frena('cambio hace 3 días', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c3', de: 20, a: 22 })], 'cambió de presupuesto hace 3');
frena('cambio hace 3 días urgente', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c3', de: 20, a: 22, urgente: true })], 'ni siendo urgente');
{ const M = datos(); M.conjuntos[2].dias_desde_cambio = 5; pasa('cambio hace 5 días urgente', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c3', de: 20, a: 18, urgente: true })], M); }
pasa('cambio hace 20 días', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 22 })]);

// ---------- guardería, pausado ----------
frena('apagar en guardería', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'a2', reemplazo: 'x' })], 'guardería');
frena('reemplazar en guardería', [acc({ tipo: 'reemplazar_anuncio', anuncio_id: 'a2', reemplazo: 'nuevo' })], 'guardería');
frena('apagar pausado', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'a6', reemplazo: 'x' })], 'pausado');
frena('renovar pausado', [acc({ tipo: 'renovar_creativo', anuncio_id: 'a6' })], 'pausado');
{ const M = datos(); M.conjuntos[1].entrega_ultima_semana = false; frena('conjunto sin entrega', [acc({ tipo: 'sumar_anuncio', conjunto_id: 'c2' })], 'no tuvo entrega', M); }
pasa('apagar anuncio normal con plan', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'a5', reemplazo: 'el presupuesto queda en Video promo a cámara' })]);

// ---------- apagar sin reemplazo y reemplazar_anuncio como UNA acción ----------
frena('apagar sin plan', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'a5' })], 'sin plan');
frena('reemplazar sin decir por cuál', [acc({ tipo: 'reemplazar_anuncio', anuncio_id: 'a5' })], 'reemplazo');
{ const r = pasa('reemplazar_anuncio es una sola acción válida', [acc({ tipo: 'reemplazar_anuncio', anuncio_id: 'a5', reemplazo: 'un video nuevo de testimonios' })]); ok(/^Reemplazá "Imagen precio"/.test(r.acciones[0].frase), 'frase de reemplazo: ' + r.acciones[0].frase); }

// ---------- único anuncio activo ----------
frena('apagar el único activo', [acc({ tipo: 'apagar_anuncio', anuncio_id: 's1', reemplazo: 'x' })], 'único anuncio activo');
pasa('reemplazar el único activo', [acc({ tipo: 'reemplazar_anuncio', anuncio_id: 's1', reemplazo: 'otro formato' })]);
{ const M = datos(); M.conjuntos[1].anuncios_activos = 2; frena('apagar dos y dejar vacío (conjunto que no llega, 2 bajas)', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'b1', reemplazo: 'x' }), acc({ tipo: 'apagar_anuncio', anuncio_id: 'b2', reemplazo: 'x' })], 'único anuncio activo', M); }

// ---------- un cambio por vez (solo si llega a la vara o sin dato) ----------
frena('dos cambios en conjunto que llega', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 22 }), acc({ tipo: 'sumar_anuncio', conjunto_id: 'c1' })], 'un cambio por vez');
frena('dos cambios, uno por anuncio', [acc({ tipo: 'renovar_creativo', anuncio_id: 'a1' }), acc({ tipo: 'reemplazar_anuncio', anuncio_id: 'a5', reemplazo: 'x' })], 'un cambio por vez');
{ const M = datos(); M.conjuntos[2].presupuesto_bloqueado = false; frena('dos cambios en conjunto sin dato (null)', [acc({ tipo: 'sumar_anuncio', conjunto_id: 'c3' }), acc({ tipo: 'renovar_creativo', anuncio_id: 'r1' })], 'un cambio por vez', M); }
pasa('dos cambios en conjunto que NO llega a la vara', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c2', de: 20, a: 18 }), acc({ tipo: 'sumar_anuncio', conjunto_id: 'c2' }), acc({ tipo: 'apagar_anuncio', anuncio_id: 'b2', reemplazo: 'x' })]);
pasa('un cambio en cada conjunto', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 22 }), acc({ tipo: 'sumar_anuncio', conjunto_id: 'c2' })]);
pasa('mantener no cuenta como cambio', [acc({ tipo: 'sumar_anuncio', conjunto_id: 'c1' }), acc({ tipo: 'mantener', conjunto_id: 'c1' })]);

// ---------- aprendizaje ----------
frena('cambio en conjunto en aprendizaje', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c4', de: 20, a: 22 })], 'aprendizaje');
frena('cambio en anuncio de conjunto en aprendizaje', [acc({ tipo: 'renovar_creativo', anuncio_id: 'n1' })], 'aprendizaje');
pasa('mantener un conjunto en aprendizaje', [acc({ tipo: 'mantener', conjunto_id: 'c4' })]);

// ---------- más de 40% del gasto ----------
frena('apagar anuncio de 50% del gasto', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'a4', reemplazo: 'x' })], '50% del gasto');
frena('decision_manual sin porque', [{ tipo: 'apagar_anuncio', anuncio_id: 'a4', reemplazo: 'x', decision_manual: true, porque: '  ', condicion: 'c' }], '50% del gasto');
pasa('apagar anuncio de 50% con decision_manual y porque', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'a4', reemplazo: 'x', decision_manual: true })]);
{ const r = validar([acc({ tipo: 'apagar_anuncio', anuncio_id: 'a4', reemplazo: 'x' })]); ok(r.errores.some(e => e.includes('55% de la facturación')), 'el error muestra el % de facturación'); }

// ---------- ganador en caída ----------
frena('apagar ganador en caída', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'a3', reemplazo: 'x' })], 'se renueva');
pasa('renovar ganador en caída', [acc({ tipo: 'renovar_creativo', anuncio_id: 'a3' })]);

// ---------- los cuatro casos de voseo, en campos y como "otra" ----------
// 1) "Pausá Video nuevo" (guardería)
frena('voseo 1 en campos', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'a2', reemplazo: 'x' })], 'guardería');
frena('voseo 1 como otra', [acc({ tipo: 'otra', texto: 'Pausá Video nuevo', reemplazo: 'x' })], 'guardería');
// 2) "Sacá Video nuevo del conjunto" (sin plan y guardería)
frena('voseo 2 en campos', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'a2' })], 'guardería');
frena('voseo 2 como otra', [acc({ tipo: 'otra', texto: 'Sacá Video nuevo del conjunto' })], 'guardería');
frena('voseo 2 como otra: sin plan', [acc({ tipo: 'otra', texto: 'Sacá Video nuevo del conjunto' })], 'sin plan');
// 3) "Llevá Frío Intereses de US$ 17 a US$ 25 por día" (+47%) y conjunto bloqueado
frena('voseo 3 en campos', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 29 })], 'más del límite');
frena('voseo 3 como otra', [acc({ tipo: 'otra', texto: 'Llevá Frío Amplio de US$ 17 a US$ 25 por día' })], 'más del límite');
frena('voseo 3 como otra, conjunto bloqueado hace 3 días', [acc({ tipo: 'otra', texto: 'llevá RMK Visitantes de US$ 20 a US$ 22 por día' })], 'cambia el presupuesto de "RMK Visitantes"');
frena('otra con nombre en mayúsculas distintas', [acc({ tipo: 'otra', texto: 'APAGÁ VIDEO NUEVO ya' , reemplazo: 'x' })], 'guardería');
// 4) "Apagá el video nuevo" (minúsculas)
frena('voseo 4 en campos', [acc({ tipo: 'reemplazar_anuncio', anuncio_id: 'a2', reemplazo: 'x' })], 'guardería');
frena('voseo 4 como otra', [acc({ tipo: 'otra', texto: 'Apagá el video nuevo', reemplazo: 'x' })], 'guardería');
frena('otra sobre conjunto en aprendizaje', [acc({ tipo: 'otra', texto: 'Subí Conjunto Nuevo a US$ 22', reemplazo: '' })], 'aprendizaje');
frena('otra sobre pausado', [acc({ tipo: 'otra', texto: 'Sacá el video viejo', reemplazo: 'x' })], 'pausado');
pasa('otra inocua', [acc({ tipo: 'otra', texto: 'Revisar con el cliente la oferta del mes' })]);

// ---------- frases armadas desde campos ----------
{
  const r = validar([acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 24 }), acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c2', de: 20, a: 17 }), acc({ tipo: 'apagar_anuncio', anuncio_id: 'b2', reemplazo: 'x' })]);
  ok(r.errores.length === 0, 'frases: sin errores ' + JSON.stringify(r.errores));
  ok(r.acciones[0].frase === 'Subí Frío Amplio de US$ 20 a US$ 24 por día (+20%).', 'frase subir: ' + r.acciones[0].frase);
  ok(r.acciones[1].frase.startsWith('Bajá Frío Intereses de US$ 20 a US$ 17'), 'frase bajar: ' + r.acciones[1].frase);
  ok(r.acciones[2].frase === 'Apagá "Imagen b" del conjunto Frío Intereses.', 'frase apagar: ' + r.acciones[2].frase);
  ok(r.acciones[0].categoria === 'escalar' && r.acciones[1].categoria === 'corregir', 'categorías deducidas');
}


// ---------- ronda 1 del árbitro: un control por hallazgo, con la entrada que reprodujo el árbitro ----------
const CAMBIO = 'esto es un cambio en la cuenta';
// H1: "otra" ya no es una vía para cambiar la cuenta (voseo, clíticos, montos, nombres).
['Frená Video nuevo', 'Dalo de baja a Video nuevo', 'Video nuevo: sacalo del conjunto', 'Matá Video nuevo', 'Frío Intereses: ponelo en US$ 25 por día (estaba en US$ 17)', 'Subile a Frío Intereses hasta 25 desde 17', 'Apagá Anuncio del nuevo', 'Apagá Video promo b', 'Apagá Reel gigante', 'Duplicá el conjunto', 'Poné 30 por día'].forEach(t => frena('H1: otra "' + t + '"', [acc({ tipo: 'otra', texto: t })], CAMBIO));
pasa('H1: otra que no toca la cuenta', [acc({ tipo: 'otra', texto: 'Pedirle al cliente fotos nuevas del producto' })]);
pasa('H1: otra que no toca la cuenta (checkout)', [acc({ tipo: 'otra', texto: 'Revisar el checkout con el desarrollador' })]);
frena('H1: dos otra que vacían un conjunto (Apagá Video promo b, Apagá Imagen b)', [acc({ tipo: 'otra', texto: 'Apagá Video promo b' }), acc({ tipo: 'otra', texto: 'Apagá Imagen b' })], CAMBIO);
// H2: recomendaciones de cambio fuera de acciones.
{
  const base = { titulo: 'T', estado_sugerido: 'E', estado_motivo: 'm', resumen: ['a', 'b', 'c'], segmentos: 's', embudo: 'e', conjuntos: [], anuncios: 'x', alertas: ['una'], verificar: ['chequear'], acciones: [acc({ tipo: 'mantener', conjunto_id: 'c1' })] };
  const v = (extra) => validarAcciones({ ...base, ...extra }, datos());
  const e2 = (nombre, extra) => ok(v(extra).errores.some(e => /las recomendaciones de cambio van solo en acciones/i.test(e)), `H2: ${nombre}: ${JSON.stringify(v(extra).errores)}`);
  e2('anuncios con "Pausá Video nuevo hoy mismo."', { anuncios: 'Pausá Video nuevo hoy mismo.' });
  e2('conjuntos[].presupuesto "Subir de US$ 17 a US$ 25 por día"', { conjuntos: [{ n: 'RMK Visitantes', lectura: 'l', presupuesto: 'Subir de US$ 17 a US$ 25 por día' }] });
  e2('verificar "Apagá Video promo b"', { verificar: ['Apagá Video promo b'] });
  e2('resumen "Conviene subir Frío Amplio"', { resumen: ['Conviene subir el presupuesto de Frío Amplio', 'b', 'c'] });
  e2('lectura "Hay que apagar Imagen b"', { conjuntos: [{ n: 'Frío Amplio', lectura: 'Hay que apagar Imagen b' }] });
  e2('tienda "de US$ 17 a US$ 25 por día"', { tienda: 'Llevarlo de US$ 17 a US$ 25 por día en Frío Amplio' });
  ok(v({ anuncios: 'Video promo a cámara vendió menos que la semana pasada. Se gastó US$ 17 y trajo 2 compras.', conjuntos: [{ n: 'Frío Amplio', lectura: 'Frío Amplio gastó US$ 20 por día y bajó el ROAS.' }], resumen: ['La inversión subió 12% contra la semana anterior.', 'b', 'c'] }).errores.length === 0, 'H2: la lectura descriptiva ("vendió menos", "se gastó US$ 17", "la inversión subió") pasa: ' + JSON.stringify(v({ anuncios: 'Video promo a cámara vendió menos que la semana pasada. Se gastó US$ 17 y trajo 2 compras.' }).errores));
}
// H5: mover_presupuesto.
frena('H5: mover US$ 50 de un conjunto de US$ 20 (más del 20%)', [acc({ tipo: 'mover_presupuesto', conjunto_id: 'c1', destino_id: 'c5', monto: 50 })], 'más del límite');
frena('H5: mover de frío a tibio', [acc({ tipo: 'mover_presupuesto', conjunto_id: 'c1', destino_id: 'c3', monto: 2 })], 'misma función');
frena('H5: pct 0.15 con de 10 y a 20 (+100%)', [acc({ tipo: 'mover_presupuesto', conjunto_id: 'c1', destino_id: 'c5', pct: 0.15, de: 10, a: 20 })], '"pct" no existe');
frena('H5: mover a un destino que no llega a la vara', [acc({ tipo: 'mover_presupuesto', conjunto_id: 'c1', destino_id: 'c2', monto: 2 })], 'no llega');
frena('H5: mover desde un conjunto en aprendizaje', [acc({ tipo: 'mover_presupuesto', conjunto_id: 'c4', destino_id: 'c1', monto: 2 })], 'aprendizaje');
frena('H5: mover con el destino con cambio reciente (7 días en ambos)', [acc({ tipo: 'mover_presupuesto', conjunto_id: 'c1', destino_id: 'c3', monto: 2 })], 'cambió de presupuesto hace 3');
{ const r = pasa('H5: mover 4 de 20 a 20 (20% en origen y destino) con presupuesto real', [acc({ tipo: 'mover_presupuesto', conjunto_id: 'c1', destino_id: 'c5', monto: 4 })]); ok(/^Mové US\$ 4 por día de Frío Amplio \(de US\$ 20 a US\$ 16\) a Conjunto Solo Uno \(de US\$ 20 a US\$ 24\)\./.test(r.acciones[0].frase), 'H5: la frase del movimiento sale con origen y destino: ' + r.acciones[0].frase); }
frena('H5: mover con el destino sumando más del 20% (monto 5 sobre 20)', [acc({ tipo: 'mover_presupuesto', conjunto_id: 'c1', destino_id: 'c5', monto: 5 })], 'más del límite');
{ const M = datos(); M.conjuntos[0].presupuesto_dia = null; frena('H5: mover sin presupuesto real y sin montos', [acc({ tipo: 'mover_presupuesto', conjunto_id: 'c1', destino_id: 'c5', monto: 4 })], 'faltan de_origen', M); }
// H6: el presupuesto real de los datos.
frena('H6: de 100 a 120 sobre un conjunto que tiene US$ 20', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 100, a: 120 })], 'no coincide con el presupuesto actual');
{ const M = datos(); M.conjuntos[0].presupuesto_dia = null; frena('H6: sin dato de presupuesto exige confirmación de la persona', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 22 })], 'presupuesto_confirmado_por_persona', M); pasa('H6: con presupuesto_confirmado_por_persona pasa', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 22, presupuesto_confirmado_por_persona: true })], M); }
{ const M = datos(); Object.assign(M.conjuntos[0], { presupuesto_en: 'campaña', presupuesto_dia: 50 });
  frena('H6: CBO sin campana_id', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 50, a: 55 })], 'campana_id', M);
  frena('H6: CBO con el de del conjunto en vez del de la campaña', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', campana_id: 'k1', de: 20, a: 22 })], 'no coincide', M);
  const r = pasa('H6: CBO con campana_id y el presupuesto de la campaña', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', campana_id: 'k1', de: 50, a: 55 })], M); ok(/presupuesto de la campaña "Camp 1" \(CBO/.test(r.acciones[0].frase), 'H6: la frase dice que es el presupuesto de la campaña: ' + r.acciones[0].frase);
  frena('H6: mover entre conjuntos CBO', [acc({ tipo: 'mover_presupuesto', conjunto_id: 'c1', destino_id: 'c5', monto: 4 })], 'CBO', M); }
// H7: subir presupuesto solo si llega a la vara y no está en aprendizaje.
frena('H7: subir un conjunto que no llega a la vara (llega_a_vara false)', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c2', de: 20, a: 22 })], 'no llega a la vara');
{ const M = datos(); M.conjuntos[0].llega_a_vara = null; frena('H7: subir un conjunto sin dato de vara (null)', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 22 })], 'no tiene dato para saber si llega', M); }
pasa('H7: bajar un conjunto que no llega sí se puede', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c2', de: 20, a: 17 })]);
// H8: sin fecha del último cambio.
{ const M = datos(); M.conjuntos[0].dias_desde_cambio = null;
  frena('H8: cambiar_presupuesto sin fecha del último cambio', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 22 })], 'no hay fecha del último cambio', M);
  pasa('H8: con sin_cambios_en_7_dias_confirmado pasa', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 22, sin_cambios_en_7_dias_confirmado: true })], M);
  frena('H8: mover_presupuesto sin fecha del último cambio', [acc({ tipo: 'mover_presupuesto', conjunto_id: 'c1', destino_id: 'c5', monto: 4 })], 'no hay fecha del último cambio', M); }
// H10 (acciones): montos como número JSON, símbolo de la cuenta.
frena('H10: de "1.700" y a "2.500" como texto', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: '1.700', a: '2.500' })], 'tiene que ser un número');
{ const M = datos(); M.meta.moneda = 'ARS'; Object.assign(M.conjuntos[0], { presupuesto_dia: 1700 }); const r = pasa('H10: cuenta en pesos, frase con $ y no con US$', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 1700, a: 2000 })], M); ok(/^Subí Frío Amplio de \$ 1\.700 a \$ 2\.000 por día/.test(r.acciones[0].frase) && !/US\$/.test(r.acciones[0].frase), 'H10: la frase usa la moneda de la cuenta: ' + r.acciones[0].frase); }
// H11: decision_manual y extremo.
{ const M = datos(); Object.assign(M.anuncios.find(a => a.id === 'a1'), { pct_gasto_conjunto: 0.44, pct_facturacion_conjunto: 0.4 }); frena('H11: decision_manual sobre Reel "En línea" de 44% del gasto', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'a1', reemplazo: 'x', decision_manual: true })], 'solo destraba', M); }
{ const M = datos(); Object.assign(M.anuncios.find(a => a.id === 'a1'), { estado: 'ganador', etiqueta: 'Ganador', pct_gasto_conjunto: 0.6 }); frena('H11: decision_manual sobre un ganador de 60%', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'a1', reemplazo: 'ninguno', decision_manual: true })], 'solo destraba', M); }
frena('H11: decision_manual sobre el ganador en caída', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'a3', reemplazo: 'x', decision_manual: true })], 'se renueva');
frena('H11: decision_manual sobre guardería', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'a2', reemplazo: 'x', decision_manual: true })], 'guardería');
frena('H11: extremo junto con urgente', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 40, extremo: true, urgente: true })], '"extremo" y "urgente" no van juntos');
{ const r = validar([acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 40, extremo: true })]); ok(r.fuera_de_regla.length === 1 && r.errores.length === 0, 'H11: extremo pasa pero queda listado en fuera_de_regla: ' + JSON.stringify(r)); }
{ const M = datos(); M.conjuntos[2].dias_desde_cambio = 3; frena('H11: extremo no salta el freno de los 7 días', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c3', de: 20, a: 40, extremo: true })], 'cambió de presupuesto hace 3', M); }
// Menores: reemplazo "ninguno" no es un plan.
frena('M4: apagar con reemplazo "ninguno"', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'a5', reemplazo: 'ninguno' })], 'no "ninguno"');
// P3: ids y nombres en mapas separados (un conjunto cuyo nombre es el id de otro).
{ const M = datos(); M.conjuntos.push(conj('Frío Amplio', 'Otro Raro', { presupuesto_dia: 20 })); const r = validar([acc({ tipo: 'sumar_anuncio', conjunto_id: 'Frío Amplio' })], M); ok(r.errores.length === 0 && /Otro Raro/.test(r.acciones[0].frase), 'P3: el id manda sobre un nombre igual al de otro conjunto: ' + r.acciones[0].frase); }


// ---------- ronda 2 del árbitro ----------
{
  const baseN = { titulo: 'T', estado_sugerido: 'E', estado_motivo: 'm', resumen: ['a', 'b', 'c'], segmentos: 's', embudo: 'e', conjuntos: [], anuncios: 'x', alertas: ['una'], verificar: ['chequear'], acciones: [acc({ tipo: 'mantener', conjunto_id: 'c1' })] };
  const M2 = datos(); M2.anuncios.push(ad('x1', 'Reel_necesito mas anillos', 'Frío Amplio'), ad('x2', 'Video C', 'Frío Amplio'), ad('x3', 'Placa F', 'Frío Amplio'), ad('x4', 'Video B', 'Frío Amplio'));
  const libre = (extra) => validarAcciones({ ...baseN, ...extra }, M2).errores;
  const frenaL = (t) => ok(libre({ anuncios: t }).some(e => /recomendación de cambio/.test(e)), `R2-2: texto libre frena: "${t}" ${JSON.stringify(libre({ anuncios: t }))}`);
  const pasaL = (t) => ok(libre({ anuncios: t }).length === 0, `R2-2: texto libre descriptivo pasa: "${t}" ${JSON.stringify(libre({ anuncios: t }))}`);
  ['Apagá el de peor CPA.', 'Apagá los dos videos de frío.', 'Subile 20% al conjunto que mejor anda.', 'Apaguen Video C.', 'Bajen Frío Intereses a la mitad.', 'Video C no vende: conviene apagarlo.', 'Video C hay que pausarlo esta semana.', 'Apagá el reel "necesito más anillos".', 'Cerrá el conjunto viejo.'].forEach(frenaL);
  ['Placa F volvió a subir su CPA.', 'El CPA de Video B empezó a bajar en la última semana.', 'Video C no logra sacar ventas.', 'Frío Intereses pasó de US$ 17 a US$ 20 de gasto por día.'].forEach(pasaL);
  ['Apagarlo y probar otro creativo', 'Desactivarlo hoy', 'Recomiendo pausarlo', 'Apaguen el reel', 'Cerrar el conjunto viejo'].forEach(t => frena('R2-2: otra "' + t + '"', [acc({ tipo: 'otra', texto: t, reemplazo: 'otro creativo' })], CAMBIO));
  frena('R2-2: porque con orden sobre otro anuncio y otro conjunto', [acc({ tipo: 'mantener', conjunto_id: 'c1', porque: 'Apagá Imagen precio y subí Conjunto Solo Uno de 10 a 15 por día.' })], 'da una orden sobre');
  frena('R2-2: reemplazo con orden sobre otro anuncio', [acc({ tipo: 'sumar_anuncio', conjunto_id: 'c1', reemplazo: 'un video nuevo, y apagá Imagen precio' })], 'da una orden sobre');
  pasa('R2-2: porque con números propios de la acción', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 22, porque: 'ROAS de 14 días 3,4 contra 2,8; Frío Amplio gastó US$ 17 por día.' })]);
}
// R2-3: CBO por campaña.
{
  const cbo = () => { const M = datos(); M.conjuntos.push(conj('k1a', 'CBO bueno', { presupuesto_en: 'campaña', presupuesto_dia: 100, campana_id: 'K1', campana: 'Camp K1', llega_a_vara: true }), conj('k1b', 'CBO malo', { presupuesto_en: 'campaña', presupuesto_dia: 100, campana_id: 'K1', campana: 'Camp K1', llega_a_vara: false })); M.anuncios.push(ad('ka', 'Anuncio KA', 'CBO bueno'), ad('kb', 'Anuncio KB', 'CBO malo')); return M; };
  frena('R2-3: subir la campaña CBO desde el conjunto que llega cuando el otro no llega', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'k1a', campana_id: 'K1', de: 100, a: 120 })], 'no llega a la vara', cbo());
  frena('R2-3: dos cambiar_presupuesto sobre la misma campaña CBO', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'k1a', campana_id: 'K1', de: 100, a: 90 }), acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'k1b', campana_id: 'K1', de: 100, a: 95 })], 'un cambio por vez', cbo());
  { const M = cbo(); M.conjuntos.find(c => c.id === 'k1b').llega_a_vara = true; M.conjuntos.find(c => c.id === 'k1b').no_tocar = true; frena('R2-3: subir la campaña si un conjunto de la campaña está en aprendizaje', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'k1a', campana_id: 'K1', de: 100, a: 110 })], 'aprendizaje', M); }
  { const M = cbo(); M.conjuntos.find(c => c.id === 'k1b').presupuesto_bloqueado = true; M.conjuntos.find(c => c.id === 'k1b').dias_desde_cambio = 2; frena('R2-3: los 7 días se cuentan por campaña', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'k1a', campana_id: 'K1', de: 100, a: 90 })], 'cambió de presupuesto hace 2', M); }
  { const M = cbo(); M.conjuntos.find(c => c.id === 'k1b').llega_a_vara = true; pasa('R2-3: subir la campaña CBO cuando todos llegan', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'k1a', campana_id: 'K1', de: 100, a: 110 })], M); }
}
// R2-4: capilla.
{ const M = datos(); M.anuncios.push(ad('cp1', 'Ad X capilla', 'Frío Amplio', { estado: 'capilla', capilla_tipo: 'cpa', etiqueta: 'Capilla', motivo: '1 venta con 2,4 CPA gastados', pct_gasto_conjunto: 0.1 }));
  frena('R2-4: apagar un anuncio en capilla', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'cp1', reemplazo: 'otro video' })], 'está en capilla', M);
  frena('R2-4: reemplazar un anuncio en capilla', [acc({ tipo: 'reemplazar_anuncio', anuncio_id: 'cp1', reemplazo: 'otro video' })], 'está en capilla', M); }
// R2-6: menores.
frena('R2-6: reemplazo "sin reemplazo"', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'a5', reemplazo: 'sin reemplazo' })], 'ni "sin reemplazo"');
{ const M = datos(); M.anuncios.push(ad('g1', 'Placa G', 'Frío Amplio', { estado: 'decidir_a_mano', etiqueta: 'Decidir a mano', pct_gasto_conjunto: 0.4, pct_facturacion_conjunto: 0.3 })); frena('R2-6: un anuncio con exactamente 40% del gasto no se apaga solo', [acc({ tipo: 'apagar_anuncio', anuncio_id: 'g1', reemplazo: 'otro' })], '40% del gasto', M); }
// R2-1: mensajes que mandan a preguntarle a la persona.
{ const M = datos(); M.conjuntos[0].presupuesto_dia = null; M.conjuntos[0].dias_desde_cambio = null;
  frena('R2-1: el error de presupuesto sin dato manda a preguntarle a la persona', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 30, a: 36 })], 'Preguntale a la persona', M);
  const r = validar([acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 30, a: 36, presupuesto_confirmado_por_persona: true, sin_cambios_en_7_dias_confirmado: true })], M);
  ok(r.errores.length === 0 && r.acciones[0].banderas.length === 2, 'R2-1: cada bandera queda marcada en la acción: ' + JSON.stringify(r.acciones[0].banderas));
  frena('R2-1: el error de 7 días manda a preguntarle a la persona', [acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 22 })], 'Preguntale a la persona si cambió', (() => { const M2 = datos(); M2.conjuntos[0].dias_desde_cambio = null; return M2; })()); }

// ---------- render.js de punta a punta ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'probar-validador-'));
try {
  const f = (spend, pur) => ({ spend, pur, cpa: pur ? spend / pur : null, roas: null, ticket: null, ctr: 0.02, cpc: 50, cpm: 2000, freq: 2, c_atc: null, c_ic: null, tasa_pur: 0.1, conjuntos: 1 });
  const cmp = () => Object.fromEntries(['spend', 'pur', 'cpa', 'ctr', 'cpc', 'cpm', 'tasa_pur'].map(k => [k, { actual: f(1000, 10)[k], anterior: f(900, 9)[k], var: 0.1 }]));
  const M = datos();
  Object.assign(M, {
    meta: { moneda: 'USD', decimales: 2, modo: 'leads', plataforma: 'meta', cliente: 'Prueba', fecha: '2027-01-10', corte: '2027-01-09', ventanas: { S4: ['2027-01-03', '2027-01-09'] } },
    comp: { c7: cmp(), c14: cmp(), c30: cmp() }, tienda: null, atribucion: null,
    semanas: [1, 2, 3, 4].map(i => ({ desde: '2027-01-0' + i, hasta: '2027-01-0' + (i + 1), total: f(1000, 10), conjuntos: {}, por_funcion: {} })),
    segmentos_operativos: { ult30: { frio: f(5000, 40) }, ult14: {}, ult7: { frio: f(1000, 10) }, prev7: { frio: f(900, 9) }, prev30: { frio: f(4500, 35) } },
    vara: { frio: { spend: 5000, share: 1, pur: 40, cpa: 125, cpa_objetivo: 130, tipo_vara: 'cpa', llega_a_vara: true } },
    segmentos_meta: { ult30: {} }, embudo: { c7: [], por_funcion: {} }, anuncios_por_estado: { normal: 5, guarderia: 1, decidir_a_mano: 1 },
    mover: [], escalar: [], replicar: [], contexto: [], alertas: [], preguntas: [], apagados: [],
    avisos: ['Vara de ROAS: se usó el piso general de la agencia (3), no el número del cliente, en frío.'],
    notas_estructura: [{ tipo: 'aprendizaje_limitado', conjunto: 'Conjunto Nuevo', ya_avisado: false, texto: 'Conjunto Nuevo está en aprendizaje limitado.' }]
  });
  M.conjuntos.forEach(c => Object.assign(c, { k30: f(1000, 10), k14: f(500, 5), k7: f(250, 2), share30: 0.2, freq30: 2, cap_frecuencia: 4, anuncios_rango: [3, 6], usd_dia: 20, anuncios_juicio: 'ok', ultimo_cambio: null }));
  M.anuncios.forEach(a => Object.assign(a, { funcion: 'frio', dias: 30, spend: 500, pur: 4, cpa: 125, roas: null, ctr: 0.02, cpc: 50, c_atc: null, ticket: null, freq30: 2, share: a.pct_gasto_conjunto, s4: null }));
  M.anuncios.find(a => a.id === 'a4').estado = 'decidir_a_mano'; M.anuncios.find(a => a.id === 'a4').etiqueta = 'Decidir a mano';
  M.anuncios.find(a => a.id === 'r1').rol_texto = 'Hace remarketing dentro de un conjunto frío';
  fs.writeFileSync(path.join(tmp, 'metricas.json'), JSON.stringify(M));
  const base = { titulo: 'Prueba', estado_sugerido: 'Estable', estado_motivo: 'x', resumen: ['a', 'b', 'c'], segmentos: 's', embudo: 'e', conjuntos: M.conjuntos.map(c => ({ n: c.n, lectura: 'l' })), anuncios: 'x', alertas: ['una'], verificar: ['chequear'], archivo: 'informe.html' };
  const correr = (acciones, extra = []) => { fs.writeFileSync(path.join(tmp, 'narrativa.json'), JSON.stringify({ ...base, acciones })); return cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'render.js'), tmp, ...extra], { encoding: 'utf8' }); };

  const buena = correr([acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 24 }), acc({ tipo: 'reemplazar_anuncio', anuncio_id: 'b2', reemplazo: 'un video de testimonios' })]);
  ok(buena.status === 0, 'render con narrativa buena: ' + buena.stdout + buena.stderr);
  const html = fs.existsSync(path.join(tmp, 'informe.html')) ? fs.readFileSync(path.join(tmp, 'informe.html'), 'utf8') : '';
  ok(html.includes('Subí Frío Amplio de US$ 20 a US$ 24 por día (+20%).'), 'el informe trae la frase armada desde los campos ' + (html.match(/Sub[^<]{0,60}/) || [''])[0]);
  ok(html.includes('Reemplazá &quot;Imagen b&quot; en Frío Intereses por un video de testimonios.'), 'el informe trae la frase de reemplazo');
  ok(!/Quiero Mis Redes|#007D8B/.test(html) && html.includes('Muta Digital') && html.includes('Método de análisis: Lisandro Ramos (QMR)'), 'marca Muta y crédito en el pie');
  ok(html.includes('Gastaron menos de 2 CPA'), 'texto de guardería toma el número de reglas');
  ok(html.includes('piso general de la agencia'), 'se muestra el aviso del piso general de ROAS');
  ok(html.includes('aprendizaje limitado'), 'se muestran las notas de estructura');
  ok(html.includes('55% de la facturación'), 'advertencia de 40% con % de gasto y facturación');
  ok(html.includes('Hace remarketing dentro de un conjunto frío'), 'etiqueta de rol por anuncio');
  ok(!html.includes('\u2014'), 'sin guión largo en el informe');
  const conBandera = correr([acc({ tipo: 'cambiar_presupuesto', conjunto_id: 'c1', de: 20, a: 24, presupuesto_confirmado_por_persona: true, sin_cambios_en_7_dias_confirmado: true })]);
  const htmlB = fs.readFileSync(path.join(tmp, 'informe.html'), 'utf8');
  ok(conBandera.status === 0 && /Confirmado por quien corrió el análisis:<\/b> presupuesto actual informado por la persona/.test(htmlB) && /· Confirmado por quien corrió el análisis: presupuesto actual informado por la persona/.test(htmlB), 'R2-1: el informe y la bitácora marcan la acción que lleva banderas: ' + conBandera.stderr);
  const mala = correr([acc({ tipo: 'otra', texto: 'Pausá Video nuevo', reemplazo: 'x' })]);
  ok(mala.status === 2 && /guardería/.test(mala.stderr), 'render frena con código 2 ante "Pausá Video nuevo": ' + mala.status);
  const borr = correr([acc({ tipo: 'otra', texto: 'Pausá Video nuevo', reemplazo: 'x' })], ['--borrador']);
  ok(borr.status === 0, 'render --borrador igual genera: ' + borr.stderr);
} catch (e) { ok(false, 'excepción en la prueba de render: ' + e.stack); }
finally { fs.rmSync(tmp, { recursive: true, force: true }); }

console.log(fallas ? `${fallas} falla(s) de ${total} comprobaciones` : `Todo OK (${total} comprobaciones)`);
process.exit(fallas ? 1 : 0);
