#!/usr/bin/env node
/*
 * Copia una respuesta del conector de Meta que quedó en disco (tool-results/…) a conector/<archivo>,
 * controlando que traiga una lista de entidades. Con una página siguiente: conector/<archivo sin .json>-p2.json.
 *
 *   node guardar.js <ruta-de-la-respuesta> <carpeta-del-analisis>/conector/<archivo>
 */
const fs = require('fs'), path = require('path');
const [, , de, a] = process.argv;
if (!de || !a) { console.error('Uso: node guardar.js <respuesta.txt> <conector/archivo.json>'); process.exit(1); }
const t = fs.readFileSync(de, 'utf8').trim();
if (/^Error/i.test(t)) { console.error('La consulta devolvió un error.'); process.exit(1); }
const { desenvolver } = require('./comun');
let j; try { j = desenvolver(JSON.parse(t)); } catch (e) { console.error(e instanceof SyntaxError ? 'La respuesta no es JSON.' : e.message); process.exit(1); }
let filas = Array.isArray(j) ? j : (j.ad_entities ?? j.ad_creatives ?? j.creatives ?? j.data);
if (typeof filas === 'string') { try { filas = JSON.parse(filas); } catch (e) { filas = null; } }
if (!Array.isArray(filas)) { console.error('La respuesta no trae una lista de entidades (ad_entities) ni de creativos (ad_creatives).'); process.exit(1); }
fs.mkdirSync(path.dirname(path.resolve(a)), { recursive: true });
fs.writeFileSync(a, t);
const cursor = j?.pagination?.next_cursor ?? j?.next_cursor;
console.log(`OK ${path.basename(a)} · ${filas.length} filas${cursor ? ` · TRAE next_cursor: falta la página siguiente${filas.length ? '' : ' (esta vino vacía, pero la siguiente puede traer filas: seguir pidiendo)'}` : ''}`);
