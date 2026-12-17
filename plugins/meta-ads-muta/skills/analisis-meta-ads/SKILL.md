---
name: analisis-meta-ads
description: Analiza una cuenta de Meta Ads en el período que se pida (30 días por defecto): qué pasó, por qué y qué hacer. Usar ante 'analizá la cuenta de X', 'por qué subió el CPL' o 'analizá el histórico'.
---

# Análisis de Meta Ads

Entender qué está pasando en la cuenta, por qué, y cerrar en decisiones concretas, con las 3 Qs: ¿qué pasó?, ¿por qué pasó?, ¿qué haremos?

## Cuándo se usa

- Analizar una cuenta, una campaña o un conjunto en cualquier período: los últimos 30 días si no se dice otro, los últimos 3, un mes puntual, desde que arrancó una campaña o el máximo histórico.
- Explicar por qué cambió algo (subió el costo por resultado, cayeron las ventas, dejó de entregar).
- Antes de una reunión con el cliente, una planificación o un cambio de estructura.

No es para la revisión de todos los lunes con estados que siguen semana a semana (en capilla que pasa a poda, ganador que cae): eso es `revision-semanal-meta-ads`. Tampoco crea ni edita campañas.

## Qué necesito antes de empezar

| Insumo | Obligatorio | Si falta |
|---|---|---|
| La cuenta (nombre o ID) | sí | listar las cuentas que ve el conector y preguntar cuál |
| Período | no | últimos 30 días hasta ayer, comparado con los 30 anteriores |
| Alcance (cuenta entera, una campaña, un conjunto) | no | la cuenta entera |
| Objetivo del cliente: CPA o costo por resultado objetivo, ROAS de equilibrio o margen | no | preguntarlo una vez; sin él, en compras se usa el piso general de ROAS 3 y se avisa; en clientes potenciales se compara dentro del tipo |
| Contexto de la cuenta: qué vende, cambios recientes, stock, ventas fuera de Meta (local, mayorista, CRM) | no | se analiza igual y se dice qué conclusión depende de ese dato |
| Datos | sí | conector oficial de Meta, Meta redes o la exportación del Administrador (`references/conectores.md`) |

## Proceso

### 1. Datos

Leer `references/conectores.md` y pedir, de a una consulta, de lo general a lo particular: campañas, conjuntos (con configuración y aprendizaje), a quién se lo mostró Meta, el período anterior y, donde el diagnóstico apunte, anuncios y tendencia diaria o mensual. Guardar cada respuesta y calcular con `scripts/tabla.js`: los costos y las tasas salen del script, nunca a ojo. La consulta de anuncios trae todos los conjuntos del mismo tipo de resultado (también los pausados), y se corre con `--funcion` para que el script dé la vara de cada segmento; con `--anterior`, la variación de cada tipo.

Si el período es corto (menos de 7 días), casi todo queda "en prueba": se lee tendencia y entrega, no se proponen podas. Con máximo histórico no hay período anterior: la comparación es entre meses.

### 2. Ordenar la cuenta

Leer `references/criterio.md` antes de juzgar.

1. **Tipos de resultado.** Separar los conjuntos por su resultado (la columna Resultados): cada tipo se analiza aparte y nunca se suman tipos distintos.
2. **Función de cada conjunto.** Frío, tibio o caliente: manda la configuración, se cruza con a quién se lo mostró Meta y el nombre decide solo si faltan los dos. Las discrepancias se dicen.
3. **Vara.** La del cliente si existe; si no, el piso general de ROAS 3 en compras, avisado; en clientes potenciales, el tipo contra sí mismo.
4. **Aprendizaje y presupuesto.** Qué conjuntos están en aprendizaje (no se tocan), dónde está el presupuesto (campaña o conjunto) y cuándo se cambió por última vez, si se sabe.

### 3. Las 3 Qs, por nivel

De lo general a lo particular: cuenta, campaña, conjunto y anuncio donde haga falta. Meta optimiza para el todo: un conjunto con costo promedio alto puede estar sosteniendo la eficiencia del resto (`references/mecanica-meta.md`, efecto del desglose).

1. **¿Qué pasó?** Gasto, resultados, costo por resultado o ROAS de cada tipo contra la vara y contra el período anterior. Fluctuación de 20% a 30% es normal; más de 50% sostenido es para investigar. Una métrica con menos de 100 impresiones es dato insuficiente.
2. **¿Por qué pasó?** Primera hipótesis interna. Árbol de descarte (frecuencia, CTR, conversión) en tendencia, embudo por etapa y semáforos de `references/benchmarks.md` para ubicar dónde se corta. Por anuncio, la lectura de `criterio.md` (en prueba, ganador, top funnel, en capilla, poda, decidir a mano...). Video y relevancia, solo para saber qué iterar.
3. **¿Qué haremos?** Accionables con los frenos de `criterio.md`: aprendizaje, un cambio por vez donde se llega a la vara, nunca el único anuncio activo, nunca apagar sin plan, presupuesto hasta 20% con 7 días entre cambios. Siempre al menos un accionable creativo (gancho, ángulo, estilo o dolor) cuando hay fatiga o anuncios por renovar.

Cada cambio es una prueba de al menos 7 días, no una sentencia, y lleva su evidencia: el dato, la mecánica de Meta que lo explica y el impacto esperado en la campaña completa.

### 4. Antes de entregar

- Cada número del informe sale de la tabla, con su período.
- "Clics" siempre dice cuál: clics en el enlace o clics (todos).
- Si un dato no estaba disponible, se dice en el lugar donde cambia la conclusión.
- Si el análisis va a un cliente, los números se cruzan antes contra el Administrador de anuncios o el tablero del cliente, y la conclusión va en lenguaje no técnico.

## Formato de salida

En el chat, salvo que se pida un archivo. Sin introducción.

```markdown
# <Cuenta> · <desde> a <hasta> (contra <desde> a <hasta>)

**En una línea:** <la conclusión principal y la decisión que implica>

<Aviso si aplica, arriba de todo: vara = piso general de ROAS 3 porque falta el objetivo del cliente · conector sin columna Resultados · período corto · la mitad o más de los anuncios bajo el piso>

## 1️⃣ ¿Qué pasó?

| Tipo de resultado | Gasto | Resultados | Costo por resultado | ROAS | vs anterior | Vara |
|---|---|---|---|---|---|---|

<Por tipo, 2 a 4 líneas: frío, tibio y caliente por separado, con su semáforo contra la vara.>

## 2️⃣ ¿Por qué pasó?

<Por tipo y función: dónde se corta el embudo, qué dice la tendencia, qué conjuntos explican el resultado. Configuración contra entrega de Meta cuando no coinciden.>

**Anuncios** (solo los que piden acción o explican el resultado):

| Anuncio | Conjunto | Estado | Gasto | % del conjunto | Costo por resultado | Por qué |
|---|---|---|---|---|---|---|

<Video: qué iterar (gancho, desarrollo u oferta), si hay datos.>

## 3️⃣ ¿Qué haremos?

**URGENTE** (impacta el resultado principal)
- <Acción concreta sobre qué campaña, conjunto o anuncio, con el dato que la justifica, el freno que se respetó y cuándo se evalúa.>

**IMPORTANTE** (eficiencia a mediano plazo)
- ...

**OPORTUNIDAD** (mejora sin urgencia)
- ...

**Creativo:** <ángulos, ganchos o formatos a probar, con el porqué>

**Falta para decidir:** <datos o preguntas que cambiarían una conclusión; si no falta nada, no va>
```

Un accionable se escribe así:
- ❌ "Mejorar los creativos."
- ✅ "Renovar el creativo de 'Reel regalo' en 'Frío amplio' (CTR en el enlace cayó 22% contra el período anterior, frecuencia 4,1, tope de frío 3). Mantener el ángulo y cambiar los primeros 3 segundos: el gancho está en 12% contra 28% de mediana de la cuenta. Evaluar a los 7 días."

Los accionables son para el equipo de la agencia, no para el cliente.

## Referencia

| Archivo | Cuándo |
|---|---|
| `references/conectores.md` | Paso 1: qué conector, qué consultas, cómo guardar y calcular |
| `references/criterio.md` | Paso 2 en adelante: tipos, función, vara, lectura por anuncio, frenos, diagnóstico, video y creativos. Manda sobre los semáforos |
| `references/benchmarks.md` | Al diagnosticar el embudo de cada tipo de campaña y al mapear columnas de una exportación |
| `references/mecanica-meta.md` | Cuando hay que explicar por qué el sistema se comporta así: efecto del desglose, aprendizaje, subasta, ritmo de entrega, límites de gasto en presupuesto de campaña |
| `scripts/tabla.js` | Cálculo de todas las métricas a partir de las respuestas guardadas |

*Metodología de las 3 Qs basada en el trabajo de Felipe Vergara: https://www.youtube.com/@FelipeVergara*
