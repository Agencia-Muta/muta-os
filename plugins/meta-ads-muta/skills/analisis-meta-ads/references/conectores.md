# Cómo pedir los datos

Solo lectura en todos los caminos. Las consultas van **de a una, esperando cada respuesta, nunca en paralelo**.

## Qué conector usar

1. **Conector oficial de Meta (MetaAds), `ads_get_ad_entities`.** Primero `ads_get_ad_accounts`: si la cuenta viene con `is_ads_mcp_enabled` o `is_queryable` en false, este conector no la lee (Meta lo habilita de a poco por cuenta).
2. **Meta redes, `anuncios_consultar`.** Para las cuentas que el oficial no lee (`anuncios_cuentas` lista las que ve). Mismos nombres de campos y misma forma de respuesta.
3. **Exportación del Administrador de anuncios** (CSV o Excel). Si ningún conector ve la cuenta, pedirla: nivel campaña, conjunto y anuncio, con el período pedido y el anterior, columnas de gasto, impresiones, alcance, frecuencia, clics en el enlace, CTR, CPM, resultados y costo por resultado, compras y valor (si vende), carrito y pago iniciado, reproducciones de 3 s y de 25%, 50%, 75% y 100%. Mapear las columnas con la tabla de `benchmarks.md`.

Si un conector existe pero está caído, avisar antes de pasar al siguiente.

## Período

| Pedido | Oficial | Meta redes |
|---|---|---|
| Sin período (por defecto) | `date_preset: "last_30d"` | `time_range` con los 30 días hasta ayer |
| Últimos N días | `last_3d`, `last_7d`, `last_14d`, `last_28d`, `last_90d` o `time_range` | `time_range` |
| Fechas puntuales | `time_range` | `time_range` |
| Máximo histórico | `date_preset: "maximum"` | `time_range` desde el primer día del mes de hace 36 meses hasta ayer, con `time_increment: "monthly"`: Meta no acepta un inicio de más de 37 meses atrás (error 3018) y devuelve solo los meses con gasto |

`time_range` es `{"since": "AAAA-MM-DD", "until": "AAAA-MM-DD"}`, las dos puntas incluidas (en el oficial va como texto JSON). Nunca mandar `date_preset` y `time_range` juntos. Sin ninguno, el oficial usa 28 días.

**Período anterior:** la misma cantidad de días justo antes (30 días hasta ayer → los 30 anteriores). Con máximo histórico no hay anterior: la tendencia sale de `time_increment: "monthly"` (el último mes llega hasta hoy, incompleto: compararlo por costo, no por volumen).

## Consultas, de lo general a lo particular

Pedir solo lo que hace falta y bajar de nivel donde el diagnóstico apunta. Filtrar lo que no gastó: `filtering` `[{"field": "<nivel>.amount_spent", "operator": "GREATER_THAN", "value": ["0"]}]` (no va con `level: "ad_account"`; Meta redes no filtra: descartar las filas sin gasto al leer). En el oficial, `include_additional_context: false` y `reporting_purpose: ["metric_lookup"]` achican la respuesta.

| # | Nivel | Campos | Para qué |
|---|---|---|---|
| 1 | `campaign` | `id, name, objective, effective_status, daily_budget, lifetime_budget, results, cost_per_result, amount_spent, impressions, reach, frequency, link_click, omni_add_to_cart, omni_initiated_checkout, omni_purchase, omni_purchase_values` | Foto general y tipos de resultado |
| 2 | `adset` | lo de la 1 sin `objective`, más `campaign_id, campaign_name, optimization_goal, learning_stage_info, destination_type, targeting, 3_second_video_plays` (y `lead, onsite_conversion_lead_grouped` si hay conjuntos a WhatsApp con clientes potenciales) | Función, vara y aprendizaje de cada conjunto |
| 3 | `adset` con `breakdowns: ["user_segment_key"]` | `id, name, amount_spent, results` | A quién se lo mostró Meta (nuevo, activo, clientes) |
| 4 | `ad` | `id, name, adset_id, adset_name, campaign_id, effective_status, created_time, creative_id, results, amount_spent, impressions, reach, frequency, link_click, omni_add_to_cart, omni_initiated_checkout, omni_purchase, omni_purchase_values, video_play_actions, video_p25_watched_actions, video_p100_watched_actions, video_avg_time_watched_actions, quality_ranking, engagement_rate_ranking, conversion_rate_ranking` | Lectura por anuncio, filtrando con `campaign.id` o `adset.id` `IN` [...] donde haga falta |
| 5 | La 1 o la 2 con el período anterior | iguales | Comparación |
| 6 | `campaign` o `adset` con `time_increment` (`"1"` diario, `"7"` semanal, `"monthly"`) | `id, name, results, amount_spent, impressions, link_click, frequency` | Tendencia y árbol de descarte |

Sin compras en la cuenta, sacar `omni_*`. `targeting` y el desglose `user_segment_key` alcanzan para la función de cada conjunto: no hace falta `ads_get_creatives` salvo que se quiera ver el creativo. Antes de pedir un campo que no está en esta tabla, validarlo con `ads_get_field_context`.

**Paginación:** si la respuesta trae `pagination.next_cursor`, repetir con `cursor` y los demás parámetros iguales, hasta que no traiga. Una página vacía con cursor no es el final.

## Lo que hay que saber de cada uno

- **Montos:** en el oficial vienen como `{value, unit, formatted}` en la moneda de la cuenta, sin dividir. En Meta redes los presupuestos (`daily_budget`, `lifetime_budget`) vienen en centavos: dividir por 100 salvo en monedas sin decimales.
- **Meta redes no trae la columna Resultados** (`results`): pedir el campo del resultado de cada objetivo (`omni_purchase`, `lead`, `onsite_conversion.messaging_conversation_started_7d`...) y decirle a `tabla.js` cuál cuenta en cada objetivo de optimización: `--resultado OFFSITE_CONVERSIONS=lead,PROFILE_VISIT=link_click` (pedir `optimization_goal` y esos campos en la consulta). Si un objetivo no tiene campo exacto, el que se use como aproximación se dice en el informe.
- **Meta redes puede responder envuelto** en `{"result": "..."}`: `tabla.js` lo desenvuelve. Si avisa que Meta frenó por límite de pedidos, esperar y repetir la misma consulta.
- **Clientes potenciales de un conjunto a WhatsApp:** `lead` suma los del chat y los de la web. Pedir también `onsite_conversion_lead_grouped` (los del chat): `tabla.js` muestra la división debajo de cada conjunto (web = `lead` menos chat). Conector oficial; en Meta redes, pedir el mismo campo y verificar que vuelva.
- **El alcance y la frecuencia no se suman** entre días ni entre ventanas: se piden con el total del período, no se reconstruyen sumando.
- **Video:** no hay reproducciones de 3 s por anuncio (solo por conjunto, campaña y cuenta); las de 2 s continuos vuelven vacías. El gancho por anuncio se mide con el 25%.
- **Desglose por `region`:** trae gasto e impresiones pero `results` "Not available". Por `publisher_platform` + `platform_position` sí trae resultados.
- **Los números del conector no van a un cliente** (informe, simulador, presupuesto) sin cruzarlos antes contra el Administrador de anuncios o el tablero del cliente.

## Guardar y calcular

Los costos y tasas se calculan con código, nunca a ojo ni promediando promedios. Cada respuesta se guarda tal cual en la carpeta del análisis (`<carpeta>/<consulta>.json`, páginas siguientes como `-p2.json`, `-p3.json`). Si la respuesta quedó en un archivo del sistema por su tamaño, copiar ese archivo; si vino en el chat, escribirla tal cual. Después:

```
node <skill>/scripts/tabla.js <carpeta>/adset.json --anterior <carpeta>/adset-anterior.json
node <skill>/scripts/tabla.js <carpeta>/ad.json --hasta <último día> --funcion <id conjunto>=frio,<id conjunto>=tibio,...
node <skill>/scripts/tabla.js <carpeta>/tendencia.json --tendencia
node <skill>/scripts/tabla.js <carpeta>/adset-leads.json --resultado lead      # Meta redes
```

La tabla separa por tipo de resultado, calcula costo por resultado, ROAS, ticket, costo por carrito y pago iniciado, CTR y CPC en el enlace, CPM, frecuencia, % del gasto dentro de su conjunto o campaña, hook rate, gancho y desarrollo del video (con la mediana del tipo), rankings de relevancia (calidad / interacción / conversión: + arriba, = promedio, - debajo, ? sin dato) y, con `--anterior`, la variación del costo por resultado y del gasto.
