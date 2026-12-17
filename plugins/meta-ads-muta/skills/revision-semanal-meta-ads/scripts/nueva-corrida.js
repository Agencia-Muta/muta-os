#!/usr/bin/env node
/*
 * Prepara la carpeta de la corrida de hoy de un cliente a partir de la última corrida terminada.
 *
 *   node nueva-corrida.js <carpeta-del-cliente> [--automatico] [--fecha AAAA-MM-DD] [--meta <id de cuenta> --cliente <nombre>]
 *
 * Con --meta y sin corrida anterior, arma la primera corrida del cliente desde references/config-ejemplo.json.
 *
 * <carpeta-del-cliente> tiene una subcarpeta por corrida con nombre de fecha (AAAA-MM-DD). Toma la última que terminó
 * (tiene metricas.json, o tipos.json con métricas por tipo), crea <carpeta-del-cliente>/<hoy>/ y copia su config.json con:
 *   - corrida_anterior apuntando a esa carpeta (capilla a poda mira la semana nueva contra la anterior);
 *   - fecha_analisis en null (hoy, hora argentina) o la de --fecha;
 *   - contexto vacío (es de cada semana);
 *   - modo_automatico: true solo con --automatico.
 * Los conjuntos y su confirmación quedan como estaban. Sin una corrida anterior terminada, frena: la primera es a mano.
 * Imprime la ruta de la carpeta nueva. Si la carpeta de hoy ya existe con config.json, no la pisa: la usa.
 */
const fs = require('fs'), path = require('path');
const { hoyAR } = require('./comun');

const args = process.argv.slice(2);
const cliente = path.resolve(args.find(a => !a.startsWith('--')) || '.');
const auto = args.includes('--automatico');
const iF = args.indexOf('--fecha'), fecha = iF >= 0 ? args[iF + 1] : null;
const hoy = fecha || hoyAR();
if (!/^\d{4}-\d{2}-\d{2}$/.test(hoy)) { console.error(`Fecha inválida: ${hoy}`); process.exit(1); }
if (!fs.existsSync(cliente)) { console.error(`No existe la carpeta del cliente: ${cliente}`); process.exit(1); }

const terminada = d => fs.existsSync(path.join(d, 'config.json')) && (fs.existsSync(path.join(d, 'metricas.json')) ||
  (fs.existsSync(path.join(d, 'tipos.json')) && JSON.parse(fs.readFileSync(path.join(d, 'tipos.json'), 'utf8')).some(t => fs.existsSync(path.join(d, 'tipos', t.clave, 'metricas.json')))));
const previas = fs.readdirSync(cliente).filter(n => /^\d{4}-\d{2}-\d{2}/.test(n) && n.slice(0, 10) < hoy && terminada(path.join(cliente, n))).sort();
const destino = path.join(cliente, hoy);

if (fs.existsSync(path.join(destino, 'config.json'))) { console.log(destino); process.exit(0); }
const iM = args.indexOf('--meta'), meta = iM >= 0 ? args[iM + 1] : null;
const iC = args.indexOf('--cliente'), nombre = iC >= 0 ? args[iC + 1] : path.basename(cliente);
if (!previas.length && meta) {
  // Cliente que nunca se corrió: config desde el ejemplo, con la cuenta. La función de cada conjunto la propone armar.js.
  const ej = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'references', 'config-ejemplo.json'), 'utf8'));
  delete ej._ayuda;
  Object.assign(ej, { cliente: nombre, cuentas: { meta: String(meta), ga4: null, ga4_moneda: null }, fecha_analisis: fecha || null, corrida_anterior: null, contexto: [], cpa_objetivo: { frio: null, tibio: null, caliente: null } });
  if (auto) ej.modo_automatico = true; else delete ej.modo_automatico;
  fs.mkdirSync(destino, { recursive: true });
  fs.writeFileSync(path.join(destino, 'config.json'), JSON.stringify(ej, null, 1));
  console.error(`Corrida nueva en ${destino} · primera corrida del cliente${auto ? ' · modo automático' : ''}`);
  console.log(destino); process.exit(0);
}
if (!previas.length) {
  console.error(`No hay una corrida anterior terminada en ${cliente} (una subcarpeta AAAA-MM-DD con metricas.json). Para un cliente que nunca se corrió, pasar --meta <id de cuenta>.`);
  process.exit(3);
}
const anterior = previas[previas.length - 1];
const cfg = JSON.parse(fs.readFileSync(path.join(cliente, anterior, 'config.json'), 'utf8'));
if (!Object.keys(cfg.conjuntos || {}).length) {
  console.error(`La corrida ${anterior} no tiene conjuntos confirmados en config.json: la próxima tiene que ser a mano.`);
  process.exit(3);
}
Object.assign(cfg, { fecha_analisis: fecha || null, corrida_anterior: path.join('..', anterior), contexto: [] });
if (auto) cfg.modo_automatico = true; else delete cfg.modo_automatico;
fs.mkdirSync(destino, { recursive: true });
fs.writeFileSync(path.join(destino, 'config.json'), JSON.stringify(cfg, null, 1));
console.error(`Corrida nueva en ${destino} · anterior: ${anterior}${auto ? ' · modo automático' : ''}`);
console.log(destino);
