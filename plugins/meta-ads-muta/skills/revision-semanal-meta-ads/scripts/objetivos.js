#!/usr/bin/env node
/*
 * Carga en config.json los objetivos del cliente que viven en la planilla "Objetivos por cliente".
 *
 *   node objetivos.js <carpeta-del-analisis>
 *
 * Lee <carpeta>/objetivos.json: las filas de la planilla tal como las devuelve el conector de Google Sheets, como lista
 * de objetos (columnas cuenta_meta, cliente, modo, cpa_objetivo, roas_piso, ticket, actualizado, nota) o como lista de
 * filas con los encabezados en la primera. Busca la fila de config.cuentas.meta y:
 *  - una celda con valor gana sobre config.json (cpa_objetivo, roas_piso, ticket → ticket_promedio). Un número de la
 *    planilla reemplaza también un objetivo cargado por función en config.json: vale para todas las funciones;
 *  - una celda vacía deja lo que tenía config.json antes de la primera carga desde la planilla (queda en
 *    objetivos_origen.config_previo, para que un valor viejo de la planilla no quede pegado si después se borra).
 * Guarda de dónde salió cada valor y la fecha de "actualizado" en config.objetivos_origen; resumen.txt y el informe lo muestran.
 */
const fs = require('fs'), path = require('path');
const dir = path.resolve(process.argv[2] || '.');
const cfgF = path.join(dir, 'config.json'), objF = path.join(dir, 'objetivos.json');
const cfg = JSON.parse(fs.readFileSync(cfgF, 'utf8'));
if (!fs.existsSync(objF)) { console.error('Falta objetivos.json: bajá las filas de la planilla con el conector de Google Sheets y guardalas tal cual en la carpeta.'); process.exit(1); }
let filas = JSON.parse(fs.readFileSync(objF, 'utf8'));
if (!Array.isArray(filas)) filas = filas.filas ?? filas.values ?? filas.rows ?? [];
if (Array.isArray(filas[0])) { const h = filas[0].map(x => String(x).trim()); filas = filas.slice(1).map(r => Object.fromEntries(h.map((k, i) => [k, r[i] ?? '']))); }
const digitos = v => String(v ?? '').replace(/^act_/, '').replace(/\D/g, '');
const cuenta = digitos(cfg.cuentas?.meta);
if (!cuenta) { console.error('Falta config.cuentas.meta: sin la cuenta no se puede buscar su fila en la planilla.'); process.exit(1); }
const vacia = v => v == null || String(v).trim() === '';
// Número escrito a la argentina o como lo devuelve la planilla: "3,5", "$ 5", "1.200,50", "1.200" (miles), 4.5.
const numero = v => {
  if (vacia(v)) return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  let t = String(v).replace(/[^0-9.,-]/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const n = parseFloat(t);
  return isFinite(n) ? n : NaN;
};
const fechaISO = v => {
  if (vacia(v)) return null;
  const s = String(v).trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return `${m[1]}-${m[2]}-${m[3]}`;
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/))) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
};

const propias = filas.filter(f => digitos(f.cuenta_meta) === cuenta);
const previo = cfg.objetivos_origen?.config_previo ?? { cpa_objetivo: cfg.cpa_objetivo ?? null, roas_piso: cfg.roas_piso ?? null, ticket_promedio: cfg.ticket_promedio ?? null };
if (!propias.length) {
  Object.assign(cfg, previo);
  cfg.objetivos_origen = { fuente: 'config', planilla: cfg.planilla_objetivos ?? null, aviso: 'La cuenta no está en la planilla de objetivos: se usan los de config.json.', config_previo: previo };
  fs.writeFileSync(cfgF, JSON.stringify(cfg, null, 1));
  console.log(`AVISO la cuenta ${cuenta} no está en la planilla de objetivos (${filas.length} filas): se usan los objetivos de config.json.`);
  process.exit(0);
}
if (propias.length > 1) { console.error(`La cuenta ${cuenta} aparece ${propias.length} veces en la planilla de objetivos: dejá una sola fila y volvé a bajarla.`); process.exit(1); }
const f = propias[0];
const modoP = String(f.modo ?? '').trim().toLowerCase();
if (modoP && modoP !== (cfg.modo || 'ecommerce')) { console.error(`La planilla dice modo "${modoP}" y config.json dice "${cfg.modo || 'ecommerce'}": cambia la vara entera. Corregí el que esté mal antes de seguir.`); process.exit(1); }
const CAMPOS = [['cpa_objetivo', 'cpa_objetivo'], ['roas_piso', 'roas_piso'], ['ticket', 'ticket_promedio']];
const malos = CAMPOS.filter(([c]) => Number.isNaN(numero(f[c])) || numero(f[c]) < 0).map(([c]) => `${c} ("${f[c]}")`);
if (malos.length) { console.error(`En la planilla, la fila de la cuenta ${cuenta} tiene valores que no son números: ${malos.join(', ')}. Corregilos y volvé a bajarla.`); process.exit(1); }
const desdePlanilla = [];
CAMPOS.forEach(([c, k]) => { const n = numero(f[c]); if (n != null && n > 0) { cfg[k] = n; desdePlanilla.push(k); } else cfg[k] = previo[k]; });
const act = fechaISO(f.actualizado);
cfg.objetivos_origen = { fuente: desdePlanilla.length ? 'planilla' : 'config', planilla: cfg.planilla_objetivos ?? null, cliente: f.cliente ?? null, actualizado: act, actualizado_texto: vacia(f.actualizado) ? null : String(f.actualizado), campos: desdePlanilla, nota: vacia(f.nota) ? null : String(f.nota), config_previo: previo };
fs.writeFileSync(cfgF, JSON.stringify(cfg, null, 1));
console.log(desdePlanilla.length
  ? `OK objetivos de la planilla${act ? ` (actualizado ${act.slice(8)}/${act.slice(5, 7)})` : ' (sin fecha de actualizado)'}: ${desdePlanilla.map(k => `${k} ${cfg[k]}`).join(' · ')}${CAMPOS.length > desdePlanilla.length ? ` · vacío en la planilla, queda el de config.json: ${CAMPOS.filter(([, k]) => !desdePlanilla.includes(k)).map(([, k]) => k).join(', ')}` : ''}`
  : 'AVISO la fila de la planilla no trae objetivos cargados: se usan los de config.json.');
