---
name: revision-semanal-meta-ads
description: Revisión semanal de campañas de Meta Ads con el método de guardería, capilla y poda: qué apagar, renovar o escalar. Para "revisión semanal de X", "qué apago y qué escalo". Solo lectura.
---

# Revisión semanal de Meta Ads

Método de Lisandro Ramos (Quiero Mis Redes), adaptado por Muta. El criterio está en `references/metodo-analisis.md` (el manual) y traducido a números en `reglas.json`. Si no coinciden, manda el manual: se corrige `reglas.json`. Antes de escribir la narrativa (paso 7), leer del manual la Parte 1 y la parte del modo de la cuenta: Parte 2 para ventas, Parte 3 para clientes potenciales.

## Cuándo se usa

Para la revisión semanal de una cuenta de Meta Ads: qué anuncios apagar, renovar, sostener o escalar, con informe y texto para la bitácora. Ningún conjunto queda afuera: cada uno se mide con su propio resultado (la columna Resultados de Meta: compras, clientes potenciales, conversaciones, visitas al perfil) y se compara solo con los de su mismo tipo.

No es para armar ni cambiar campañas: esta skill nunca modifica nada en la cuenta de Meta. Tampoco es para analizar Google Ads o TikTok.

## Qué necesito antes de empezar

| Insumo | Obligatorio | Si falta |
|---|---|---|
| Cliente y cuenta de Meta (ID numérico, sin `act_`) | sí | Pedirlo y frenar |
| Modo: ventas (`ecommerce`) o clientes potenciales (`leads`) | solo con Meta redes, o para cruzar GA4 | Con el conector oficial la skill separa los tipos de resultado sola. Con Meta redes, preguntar: cambia la vara y las métricas |
| Objetivo del cliente: CPA objetivo o ROAS de equilibrio, por tipo de resultado (`tipos.<clave>`) | no | En ventas, usar el piso general de ROAS 3 y avisar en el informe que no es el del cliente. En clientes potenciales no hay piso: los conjuntos se tratan con cuidado (un cambio por vez) y no se propone escalar. No inventar uno |
| Propiedad de GA4 | no | El cruce con GA4 se saltea y el resumen lo dice |
| Evento clave de lead en GA4 y a qué tipo de resultado corresponde (`ga4_tipo`) | solo en `leads` con GA4 | Preguntarlo o saltear GA4 |
| Carpeta de la corrida anterior del cliente | no | Sin ella no se pasa capilla a poda: se avisa |
| Contexto de la semana (promos, stock, cambios) y fecha del último cambio de presupuesto por conjunto | no | Preguntar una vez; sin el dato, no se asume que pasaron 7 días |

Se piden juntos, en un solo turno de preguntas.

## Proceso

Los scripts están en `scripts/` de esta skill (`S=<ruta de la skill>/scripts`) y corren con Node 18 o más. Cada número sale del código; el texto solo lo interpreta.

1. **Carpeta de trabajo.** Usar la carpeta que defina quien corre la skill, con una subcarpeta por cliente y fecha de corrida (por ejemplo `<cliente>/<AAAA-MM-DD>/`), para que la próxima corrida encuentre `corrida_anterior`. La primera vez, copiar `references/config-ejemplo.json` a `<carpeta>/config.json` y completarlo (la ayuda de cada campo está en `_ayuda`). Desde la segunda, `node $S/nueva-corrida.js <carpeta-del-cliente>` arma la carpeta de hoy desde la última corrida, con los conjuntos ya confirmados y `corrida_anterior` cargada.

2. **Llamadas a Meta.**
   ```bash
   node $S/consultas.js <carpeta>
   ```
   Calcula las ventanas, escribe `consultas.json` e imprime las llamadas a `ads_get_ad_entities` del conector de Meta Ads. Antes de la primera, mirar la cuenta en `ads_get_ad_accounts`: si `is_ads_mcp_enabled` o `is_queryable` vienen en false, no usar el conector oficial e ir directo al conector Meta redes (ver "Si el conector no lee la cuenta"); si tampoco la ve, frenar y pedir la exportación del Administrador de anuncios. Hacerlas **de a una, esperando cada respuesta, nunca en paralelo** (el conector se pisa). Antes de pedir un campo que no se usó, validarlo con `ads_get_field_context`. Solo lectura. Guardar cada respuesta tal cual en `<carpeta>/conector/<archivo>`; con `next_cursor`, repetir con el cursor y guardar `<archivo>-p2.json`, `-p3.json`. Seguir mientras haya `next_cursor`, aunque una página venga vacía: la siguiente puede traer filas. Si la respuesta quedó en un archivo del sistema: `node $S/guardar.js "<ruta>" "<carpeta>/conector/<archivo>"`.

3. **Creativos (para las miniaturas).** Con `anuncios-alcance.json` ya guardado:
   ```bash
   node $S/miniaturas.js <carpeta> --ids
   ```
   Imprime los `creative_id` en tandas de 100. Por cada tanda, `ads_get_creatives` con `creative_ids` y `fields` `["id","thumbnail_url"]`, y guardar como `conector/creativos-t1.json`, `-t2.json`. Sin esto el informe sale sin imágenes.

4. **GA4.** Si `consultas.js` listó reportes de GA4, correr `run_report` del conector de Google Analytics con los parámetros impresos (`ga4-diario.json` y `ga4-detalle.json`) y guardar las respuestas en `conector/`. Con `row_count` mayor a las filas devueltas, repetir con `offset` y guardar `-p2.json`. Sin propiedad, saltear.

5. **Convertir y armar.**
   ```bash
   node $S/convertir.js <carpeta>
   node $S/armar.js <carpeta>
   ```
   `convertir.js` frena si falta una respuesta o una página. Al final compara la suma diaria de cada conjunto contra `totales-conjuntos-ult30.json` (la consulta de control) y escribe `verificacion-totales.json`. Si sale con **código 4**, el copiado no cierra: volver a pedir al conector solo las filas diarias del conjunto que nombra (la misma consulta, con `filtering` `id` `IN` [ID] en `conjuntos-diario` o `adset_id` `IN` [ID] en `anuncios-diario`; páginas siguientes como `-p2.json`), guardarlas como `conector/reemplazo-<consulta>-<ID>.json` (por ejemplo `reemplazo-conjuntos-diario-<ID>.json`; `anuncios_consultar` de Meta redes no filtra: repetir la consulta entera y guardar en el reemplazo solo las filas de ese conjunto) y volver a correr `convertir.js`. Si sigue sin cerrar, frenar y reportar el conjunto, el número esperado y el encontrado. Nunca seguir con datos que no cierran: `armar.js` tampoco arma. Sin el archivo de totales, avisa y sigue, y el resumen lo dice. Con el conector oficial separa los conjuntos por tipo de resultado (`tipos.json`) y arma una subcarpeta `tipos/<clave>/` por tipo; los pasos siguientes corren en cada una solos. `armar.js` la primera vez propone si cada conjunto es **frío, tibio o caliente** (por su objetivo de optimización, su público y su nombre) y sale con **código 3**. No preguntarle a la persona la función de los conjuntos: usar la que propone `armar.js`, poner `"modo_automatico": true` en `config.json` y volver a correr. En la entrega, decir en una línea qué función se tomó y por qué. Preguntar solo por un conjunto que traiga `nombre_no_coincide` o `cruce_config_meta`, contando qué dato contradice a cuál.

   **Cómo se propone la función de cada conjunto** (frío, tibio o caliente). Primero la configuración: si incluye solo públicos personalizados, sin similares y con Advantage+ apagado, es remarketing (caliente si todos son de compradores). Si no, el reparto de público que informa Meta, con los umbrales de Lisandro. El nombre decide solo si no hay ninguna de las dos cosas. La configuración y la entrega real de Meta se cruzan siempre que estén los dos datos: si no coinciden (por ejemplo, públicos personalizados como sugerencia y Meta mostrándolo a público nuevo), el informe lo dice en cada corrida. Cuando el nombre dice frío y el resultado es remarketing, o al revés, el conjunto sale en el informe con "El nombre no coincide", en todas las corridas.

   **Modo automático** (`"modo_automatico": true` en `config.json`, para correr sin una persona al lado): `armar.js` no se frena; los conjuntos sin confirmar siguen con la función propuesta, quedan con `"confirmado": false` y el informe los muestra en un recuadro (los que quedaron afuera del análisis también). Una acción sobre uno de ellos no se bloquea, pero el informe la marca. No confirmar nada en nombre de la persona: se confirma uno con `"confirmado": true` o todos con `"conjuntos_confirmados": true`.

6. **Calcular.**
   ```bash
   node $S/calcular.js <carpeta>
   ```
   Escribe `metricas.json` y `resumen.txt` (con varios tipos, una sección por tipo, cada una con su vara). **Leer `resumen.txt` completo antes de escribir**: trae las ventanas, la vara de cada segmento, cada conjunto y anuncio con su `{id}`, el cruce con GA4, los avisos de datos, las alertas y las preguntas de control.

7. **Escribir `narrativa.json`.** Con varios tipos, una por tipo en `tipos/<clave>/narrativa.json` (la ruta está en el encabezado de cada sección del resumen), cada una con los IDs de su sección. Formato, acciones con campos fijos y validaciones en `references/esquema-narrativa.md`. Los IDs de conjuntos y anuncios se copian de `resumen.txt` o `metricas.json`. Las banderas `presupuesto_confirmado_por_persona`, `sin_cambios_en_7_dias_confirmado` y `decision_manual` se ponen solo si la persona lo confirmó en el chat de esta corrida, nunca de rutina; el informe marca cada acción que las lleva. En e-commerce con GA4, el campo `tienda` es la lectura del cruce con GA4 (brecha y su tendencia). Seguir la estructura ejecutiva del manual; cada acción con su porqué y su condición. El motor propone y quien escribe decide con el contexto: si algo del cliente contradice la regla, no se aplica y se explica. Los avisos de `resumen.txt` (piso general en lugar del objetivo del cliente, GA4 salteado, sin corrida anterior) van al informe. La línea `PARECE PARA ESCALAR` no es una acción: el informe la muestra sola como chequeo con el costo objetivo del cliente, y no se propone subir presupuesto en esos conjuntos. Sin emojis en el informe. Decir costo, presupuesto, precio: nunca "la plata".

8. **Miniaturas y servidor local.** Si hay imágenes que bajar:
   ```bash
   node $S/miniaturas.js <carpeta>
   node $S/receptor.js <carpeta> 8768
   ```
   El receptor escucha solo en `127.0.0.1`: dejarlo en segundo plano. Con Claude in Chrome, abrir `http://127.0.0.1:8768/pagina/_miniaturas.html`, esperar "GUARDADO _miniaturas-nuevas.json" y correr `node $S/miniaturas.js <carpeta> --unir`. Las URLs de Meta vencen en pocos días: hacerlo el mismo día. Sin Claude in Chrome: `node $S/miniaturas.js <carpeta> --directo`.

9. **Generar el informe.**
   ```bash
   node $S/render.js <carpeta>
   ```
   Si la validación encuentra errores, no genera nada y los lista: corregir `narrativa.json` y repetir (`--borrador` lo genera igual con una franja roja, solo para mirar). Sale `analisis-<cliente>-<fecha>.html`, la versión `.publicar.html` y `bitacora.txt`; con varios tipos, un solo informe con una pestaña por tipo y la bitácora con un bloque por tipo. Revisarlo en `http://127.0.0.1:8768/pagina/<archivo>`. **Cortar el receptor recién al terminar de revisar el informe**, porque también sirve esa página (matar solo el proceso que se lanzó).

10. **Entregar.** Dar el informe y el texto de la bitácora, que la persona pega en la tarea de Asana del cliente. No escribir en la herramienta del equipo sin el OK de quien corre la skill. Los números del conector no van a un cliente sin cruzarlos antes contra el Administrador de anuncios. Nunca cambiar nada en la cuenta de Meta: las acciones son propuestas para que las ejecute una persona.

## Si el conector no lee la cuenta

El conector oficial de Meta Ads no lee todas las cuentas. Si `ads_get_ad_entities` devuelve un error de acceso o la cuenta vacía, o `convertir.js` frena con "El conector no devolvió datos", se usa el conector **Meta redes** de Muta:

- `anuncios_cuentas` lista las cuentas que ve, con su ID y moneda.
- `anuncios_consultar` recibe los mismos parámetros de cada consulta de `consultas.json` (`ad_account_id`, `level`, `fields`, `time_range`, `time_increment`, `breakdowns`) y devuelve la misma forma de respuesta. Se guarda tal cual en `conector/<archivo>`, igual que la del oficial, y pagina igual: con `pagination.next_cursor`, repetir con `cursor` y guardar `-p2.json`, `-p3.json`. Si responde que Meta frenó por límite de pedidos, esperar y repetir la misma consulta, sin saltearla.
- `anuncios_miniaturas` reemplaza a `ads_get_creatives`: `creative_ids` de cada tanda, y se guarda como `conector/creativos-t1.json`.
- Meta redes no trae la columna Resultados: la corrida es de un solo tipo, con `modo` y `resultado` de `config.json`, y los conjuntos que buscan otro resultado quedan afuera. Avisarlo en el informe.
- En clientes potenciales, `config.resultado` es el tipo de acción de Meta (por ejemplo `lead` o `onsite_conversion.messaging_conversation_started_7d`).
- Para todo el análisis se usa una sola fuente: no se mezclan respuestas de los dos conectores en la misma carpeta.

Si ninguno de los dos lee la cuenta, la skill no inventa datos: le dice a la persona que hace falta la exportación del Administrador de anuncios y frena ahí.

## Corrida programada (sin una persona al lado)

Para un agente que corre solo, por ejemplo los lunes a la mañana, en una o varias cuentas. Nadie confirma nada: la corrida sigue con lo que propone y lo marca.

1. **Un cliente por vez, cada uno en un subagente.** Los datos de Meta de una cuenta ocupan buena parte del contexto: el agente principal lanza un subagente por cliente, de a uno (nunca en paralelo: las consultas a Meta van de a una), y se queda solo con lo que cada uno devuelve.
2. **Carpeta.** `node $S/nueva-corrida.js <carpeta-del-cliente> --automatico --meta <id de cuenta> --cliente "<nombre>"`. Si el cliente ya tiene una corrida anterior en esa carpeta, parte de ella; si no, arranca desde el ejemplo y `armar.js` propone la función de cada conjunto, marcada "sin confirmar".
3. **Proceso** desde el paso 2, sin preguntar nada. Se saltean el paso 3 (creativos) y el 8 (miniaturas): el informe sale con el nombre de cada anuncio. Lo que se le pediría a la persona (contexto de la semana, fecha del último cambio de presupuesto) queda sin cargar y el informe lo avisa. GA4 se usa solo si la propiedad del cliente aparece clara en `get_account_summaries`; si no, se sigue sin GA4 y se avisa.
4. **Nunca** se ponen `presupuesto_confirmado_por_persona`, `sin_cambios_en_7_dias_confirmado` ni `decision_manual`.
5. **Si algo frena** (el conector no lee la cuenta, el control de totales no cierra después de volver a pedir el conjunto, falta una respuesta), ese cliente termina con el paso y el motivo, y el agente sigue con el siguiente. No se arma un informe con datos que no cierran.
6. **Lo que devuelve cada cliente**, para el mensaje final del agente: estado de la cuenta en una línea, las acciones propuestas (qué, sobre qué anuncio o conjunto, por qué), los conjuntos sin confirmar y el texto entero de `bitacora.txt`. El informe HTML queda en la carpeta de la corrida.
7. **No escribe** en Asana, Meta ni ningún otro sistema.

## Formato de salida

Entregables: `analisis-<cliente>-<fecha>.html` (informe con tarjetas por anuncio, gráficos y próximos pasos) y `bitacora.txt`. En el chat:

```
## Análisis <cliente> · <fecha>

**Veredicto:** una línea con cómo viene la cuenta y dónde está el problema.

**Informe:** <ruta o link> · **Bitácora:** <ruta>

**Para decidir:** hasta 5 acciones, cada una con tipo, a qué conjunto o anuncio, porqué y condición.

**Datos a revisar:** avisos que cambian cómo leer el informe (vara con piso general, GA4 salteado, sin corrida anterior, públicos sin definir).
```

## Referencia

**Estados de cada anuncio** (en este orden, detalle y números en el manual y `reglas.json`): guardería (menos de 7 días o menos de 2 CPA gastados), sin vara, sin tracción, techo alto o ganador, cazador de ballenas, fatigado, capilla (1 venta entre 2 y 3 CPA, o CPA 50% a 100% peor), poda, decidir a mano (candidato a poda con más de 40% del gasto de su conjunto), pocos datos y pausado (solo se compara, sin cambios). Un anuncio de frío sin ventas con clic, carrito y pago iniciado baratos abre mercado ("Top funnel") y no va a poda, como en la original.

**Nombres en el informe.** El manual y el código usan los nombres del método; el informe y la narrativa usan los del equipo: techo alto y ganador → "Ganador"; cazador de ballenas → "Vende ticket alto"; guardería → "En prueba"; sin tracción → "Sin entrega"; en línea → "Normal"; abre mercado → "Top funnel". Al escribir `narrativa.json`, usar los nombres del informe. El informe trae un glosario con las etiquetas que aparecen.

**Destino y "apunta a" (dato, no regla):** con el conector oficial, cada conjunto trae su destino (`destination_type`) y a quién apunta según su configuración (públicos, exclusiones, Advantage+). No cambia la función que propone `armar.js` ni ningún estado: sirve para que quien confirma las funciones vea la configuración, y en modo leads, si ningún conjunto analizado lleva a la web, el cruce con GA4 no aplica y se avisa.

**Video y relevancia (dato, no regla):** cada anuncio en video trae cuántos llegan al 25%, cuántos de esos terminan, el tiempo promedio y la relevancia de Meta, con una lectura contra los videos de la misma cuenta (gancho, desarrollo u oferta). No cambia estados ni acciones: se usa en el porqué y la condición de las acciones de renovar, y para decir qué ángulo iterar o descartar. Detalle en el manual, "Video y relevancia".

**Frenos del validador:** no apagar ni reemplazar un anuncio en guardería o capilla ni el único activo de un conjunto, no tocar lo pausado ni un conjunto en aprendizaje, no cambiar presupuesto más de 20% (30% en TikTok) ni antes de 7 días, no apagar sin reemplazo y un solo cambio por vez en conjuntos que llegan a la vara o sin dato (en CBO, vara, 7 días, aprendizaje y un cambio por vez se miran por campaña). Además: el `de` del presupuesto tiene que coincidir con el del conector (en CBO se cambia la campaña) o la persona lo confirma; no subir presupuesto en un conjunto que no llega a la vara; sin fecha del último cambio, la persona confirma los 7 días; `mover_presupuesto` calcula el % en origen y destino (nunca `pct`); `decision_manual` solo sobre anuncios en "decidir a mano"; `otra` no puede traer cambios ni montos; las recomendaciones de cambio van solo en acciones, no en el texto libre. Si el conector no devuelve datos o el campo de resultado de leads no existe, frena. Antes de apagar por CTR bajo, mirar la frecuencia y si el anuncio sigue vendiendo.

**Códigos de salida:** `armar.js` 3 = falta confirmar las funciones de los conjuntos; `convertir.js`, `verificar-totales.js` y `armar.js` 4 = el copiado no cierra contra los totales del conector; `render.js` 2 = la narrativa no pasó la validación.

**Pruebas.** Correrlas antes de tocar los scripts o `reglas.json`; tiene que decir "Todo OK" (incluye la prueba del validador):

```bash
node pruebas/probar.js
```
