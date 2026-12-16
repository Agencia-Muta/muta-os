# narrativa.json: el texto del análisis

Lo escribe Claude después de leer `resumen.txt`. Si la carpeta tiene `tipos.json`, va una `narrativa.json` por tipo de resultado en `tipos/<clave>/`, escrita desde la sección de ese tipo, con sus propios IDs y números. **Cada número sale de `resumen.txt` o de `metricas.json`**, nunca de una cuenta a ojo. `render.js` valida el archivo y no genera el informe si encuentra errores.

## Acciones con campos fijos

Cada acción es un objeto con campos fijos. El control mira **solo los campos** (tipo e IDs que existen en `metricas.json`, montos). La frase que sale en el informe la arma `render.js` desde los campos, con los nombres reales por ID. Claude escribe libre únicamente `porque` y `condicion`. Los IDs se copian del resumen (columna id de conjuntos y anuncios); en un conjunto sin id vale el nombre exacto.

| tipo | Campos obligatorios | Frase que arma el informe |
| --- | --- | --- |
| `apagar_anuncio` | `anuncio_id`, `reemplazo` (qué lo reemplaza o a dónde va ese presupuesto) | Apagá "X" del conjunto Y. |
| `reemplazar_anuncio` | `anuncio_id`, `reemplazo` (qué entra en su lugar) | Reemplazá "X" en Y por Z. |
| `sumar_anuncio` | `conjunto_id`; `anuncio_id` opcional (en qué se basa); `reemplazo` opcional (qué se suma) | Sumá un anuncio nuevo en Y. |
| `renovar_creativo` | `anuncio_id` | Renová el creativo de "X" en Y. |
| `cambiar_presupuesto` | `conjunto_id`, `de`, `a` (presupuesto diario, números JSON). `de` tiene que coincidir (1%) con el presupuesto que informa el conector (`presupuesto_dia` en `resumen.txt`). Si el presupuesto está en la campaña (`presupuesto_en: campaña`, CBO), `de` y `a` son los de la campaña y la acción lleva `campana_id`. Sin dato de presupuesto en los datos: `de` más `"presupuesto_confirmado_por_persona": true` | Subí Y de US$ 20 a US$ 24 por día (+20%). (el símbolo es el de la moneda de la cuenta) |
| `mover_presupuesto` | `conjunto_id` (de dónde sale), `destino_id`, y `monto` por día (los demás montos salen del presupuesto real) o `de_origen`, `a_origen`, `de_destino`, `a_destino`. Nunca `pct`: el porcentaje se calcula | Mové US$ 5 por día de Y (de US$ 20 a US$ 15) a W (de US$ 20 a US$ 25). |
| `mantener` | ninguno (`conjunto_id` o `anuncio_id` opcionales) | Mantené Y como está. |
| `otra` | `texto` (solo para lo que NO toca la cuenta de Meta) | El texto tal cual, con el control de abajo. |

Las tres banderas de confirmación (`presupuesto_confirmado_por_persona`, `sin_cambios_en_7_dias_confirmado`, `decision_manual`) las pone quien corre la skill solo cuando la persona lo confirmó en el chat de esa corrida, nunca por defecto; el informe y la bitácora marcan cada acción que las lleva ("Confirmado por quien corrió el análisis: ..."). Ejemplo: `{ "tipo": "cambiar_presupuesto", "conjunto_id": "1200000000000001", "de": 30, "a": 36, "presupuesto_confirmado_por_persona": true, "sin_cambios_en_7_dias_confirmado": true, "porque": "...", "condicion": "..." }`.

Campos opcionales de las acciones de presupuesto: `urgente` (cambio entre 5 y 7 días del anterior), `extremo` (más del tope de 20%, con el motivo en `porque`; no se combina con `urgente` y sale en una franja "Fuera de regla" del informe), `sin_cambios_en_7_dias_confirmado` (la persona confirmó que el conjunto no cambió de presupuesto en 7 días; hace falta cuando no hay fecha del último cambio), `presupuesto_confirmado_por_persona`, `campana_id`. `decision_manual` solo vale en `apagar_anuncio` o `reemplazar_anuncio` sobre un anuncio en estado `decidir_a_mano`.

Campos comunes de cada acción: `porque` (obligatorio), `condicion` (obligatorio salvo en `mantener`), `categoria` (opcional: `escalar`, `sostener`, `testear` o `corregir`; si falta se deduce del tipo y define la sección donde aparece en Próximos pasos), `extremo` (cambio de presupuesto mayor al tope, justificado en `porque`), `urgente` (cambio de presupuesto antes de 7 días, desde 5), `decision_manual` (apagar un anuncio con 40% o más del gasto de su conjunto; exige `porque`).

Ejemplo completo de `narrativa.json`:

```json
{
 "titulo": "Marca · semana del 19 al 25/11",
 "estado_sugerido": "Atención: segunda semana debajo del piso",
 "estado_motivo": "Dos o tres oraciones: qué pasó y dónde está el problema.",
 "resumen": ["Inversión: ...", "Facturación: ...", "Eficiencia: ..."],
 "segmentos": "Lectura por frío, tibio y caliente.",
 "embudo": "Dónde se corta el embudo y qué caso es.",
 "conjuntos": [{ "n": "Frío Amplio", "lectura": "qué hace y cómo viene (descripción: sin recomendaciones de cambio, esas van en acciones)" }],
 "anuncios": "Qué anuncios sostienen la cuenta, cuáles se podan y por qué.",
 "alertas": ["Hasta 3."],
 "acciones": [
  { "tipo": "cambiar_presupuesto", "conjunto_id": "1200000000000001", "de": 20, "a": 24,
    "porque": "ROAS de 14 días 3,4 contra 2,8 del segmento y frecuencia 2,1 de 4.", "condicion": "Se corta si el ROAS de 7 días baja de 3. Se revisa en 7 días." },
  { "tipo": "reemplazar_anuncio", "anuncio_id": "6543210987", "reemplazo": "Un video de testimonios en el mismo conjunto",
    "porque": "Gastó 3,2 CPA sin ventas y el conjunto tiene otros 3 anuncios activos.", "condicion": "Si el nuevo no vende en 2 CPA de gasto, se revisa." },
  { "tipo": "renovar_creativo", "anuncio_id": "6543210111", "categoria": "testear",
    "porque": "Ganador de 30 días que la última semana rindió la mitad.", "condicion": "Renovar sin apagar el actual hasta que el nuevo salga de guardería." },
  { "tipo": "mantener", "conjunto_id": "Remarketing Visitantes", "porque": "Cambió de presupuesto hace 3 días.", "condicion": "Se vuelve a mirar en 4 días." }
 ],
 "verificar": ["Lo que hay que chequear en el administrador antes de ejecutar."],
 "preguntas": ["Opcional: reemplaza las preguntas de control que propone el motor."]
}
```

### `otra` (red de seguridad)

`tipo: "otra"` es solo para acciones que no tocan la cuenta de Meta ("pedirle al cliente fotos nuevas", "revisar el checkout"). Es un error si el texto nombra un anuncio o conjunto del análisis (sin mayúsculas ni tildes), trae un verbo de cambio (apagar, pausar, sacar, bajar, subir, mover, poner, dar de baja, duplicar, reemplazar, cambiar y sus formas con voseo) o un monto de plata: "esto es un cambio en la cuenta: escribilo con su tipo y sus campos". Además se conservan los controles específicos (guardería, pausado, aprendizaje, sin plan, tope, cambio reciente) para que el mensaje diga qué regla se rompía.

## Texto libre fuera de `acciones`

El validador recorre `titulo`, `estado_*`, `resumen`, `segmentos`, `embudo`, `anuncios`, `tienda`, `alertas`, `verificar`, `preguntas` y la `lectura` de cada conjunto. Si una frase trae un imperativo de cambio junto al nombre de un anuncio o conjunto, o "hay que / conviene / recomiendo" más un verbo de cambio, o "de X a Y" con presupuesto, es error: "las recomendaciones de cambio van solo en acciones". Describir está permitido ("vendió menos", "se gastó 17"). `conjuntos[].presupuesto` ya no existe: el informe muestra el presupuesto desde los datos. `acciones[].porque`, `condicion` y `reemplazo` van libres con sus números, pero frenan si dan una orden (imperativo, "conviene apagarlo", "de X a Y" de presupuesto) sobre otro anuncio o conjunto distinto del de la acción. El imperativo de voseo o de ustedes ("Apagá", "Apaguen") frena aunque no nombre nada; el infinitivo (con o sin pronombre) solo junto a un modal ("conviene", "hay que", "recomiendo"). La descripción en pasado o en tercera persona ("volvió a subir su CPA", "pasó de US$ 17 a US$ 20 de gasto por día") pasa. Los nombres se comparan en minúsculas, sin tildes y con guiones y guion bajo como espacio.

## Lo que frena el informe (errores)

- Falta un campo obligatorio, o `tienda` cuando hay datos de la tienda.
- Más de 3 alertas.
- Una acción sin `tipo` válido, sin `porque` o sin `condicion`, o con un `anuncio_id`, `conjunto_id` o `destino_id` que no existe en `metricas.json`, o un anuncio que no es del conjunto indicado.
- Un `cambiar_presupuesto` cuyo `de` no coincide con el presupuesto real del conector (1%), sin dato y sin `presupuesto_confirmado_por_persona`, con presupuesto en la campaña sin `campana_id`, o con montos escritos como texto ("1.700").
- Subir el presupuesto de un conjunto que no llega a la vara (o sin dato) o que está en aprendizaje. Bajar se permite.
- Cambiar presupuesto sin fecha del último cambio, salvo `sin_cambios_en_7_dias_confirmado`.
- `mover_presupuesto` con `pct`, con más del 20% en el origen o en el destino, sin 7 días en alguno de los dos, entre funciones distintas, con alguno en aprendizaje, o hacia un destino que no llega a la vara. En CBO no se mueve entre conjuntos: se cambia la campaña.
- `decision_manual` sobre un anuncio que no está en `decidir_a_mano`.
- `otra` que cambia la cuenta, y recomendaciones de cambio en texto libre fuera de `acciones`.
- Un cambio de presupuesto mayor al tope de la plataforma (20% en Meta y Google, 30% en TikTok) sin `"extremo": true`.
- Cambiar el presupuesto de un conjunto que lo cambió hace menos de 7 días (con `"urgente": true`, desde 5).
- Apagar o reemplazar un anuncio en guardería o en capilla (la capilla se resuelve la semana siguiente).
- Con el presupuesto en la campaña (CBO), subirlo si algún conjunto analizado de la campaña no llega a la vara o está en aprendizaje; los 7 días y el cambio por vez se cuentan por campaña.
- Tocar un anuncio pausado o un conjunto pausado o sin entrega la última semana.
- `apagar_anuncio` sin `reemplazo` (regla de oro: nunca apagar sin un plan). `reemplazar_anuncio` ya es el plan: apagar y sumar en el mismo conjunto cuenta como una sola acción.
- `apagar_anuncio` sobre el único anuncio activo de un conjunto (usar `reemplazar_anuncio`).
- Más de una acción de cambio sobre el mismo conjunto cuando el conjunto llega a la vara o no hay dato (`llega_a_vara` verdadero o null). En un conjunto que no llega se permiten varios.
- Cualquier cambio sobre un conjunto en aprendizaje (`no_tocar`) o sobre sus anuncios.
- Apagar o reemplazar un anuncio con 40% o más del gasto de su conjunto, salvo `"decision_manual": true` con `porque`.
- Apagar o reemplazar un ganador que cayó (`capilla_tipo: ganador_en_caida`): se renueva con `renovar_creativo`.
- Un conjunto en `conjuntos` que no existe en el análisis.
- Las palabras "la plata" o "blended".

## Lo que avisa (no frena)

- El resumen no tiene exactamente 3 ideas.
- Falta alguna de las 4 categorías de acción (si no corresponde, decirlo con una acción `mantener` que lo explique).
- Un conjunto sin comentar.
- Un ROAS citado que no aparece en las métricas.
- Un porcentaje mayor al tope escrito en un `texto` de tipo `otra`.
