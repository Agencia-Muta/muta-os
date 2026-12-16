# Manual de análisis de campañas: Método Lisandro (Quiero Mis Redes)

El método es de Lisandro Ramos (Quiero Mis Redes, QMR), adaptado por Muta. Lo que Muta cambió está marcado como "Muta" y todo lo demás es del original.

> Manual de Lisandro, líder de Paid Media de QMR. Es la fuente del criterio: cuando una regla del motor (`reglas.json`) y este manual no coinciden, manda el manual. Si el manual cambia, se reemplaza este archivo y se ajusta `reglas.json`.
> Versión del 26/11/2026, armada con tres documentos: el manual operativo, el análisis semanal de e-commerce y el análisis semanal de leads o mensajes. Adaptación de Muta del 14/12/2026.

**Contenido**
- Parte 1 · Manual operativo: criterio, estados de cada anuncio, métricas, preguntas de control, cuántos anuncios y análisis por conjunto. Se lee siempre.
- Parte 2 · Análisis semanal de e-commerce: se lee si la cuenta es de ventas.
- Parte 3 · Análisis semanal de leads o mensajes: se lee si la cuenta es de clientes potenciales.
- Para los dos modelos: frases para mantener el tono.

---

# Parte 1 · Manual operativo

Cómo analiza, estructura y optimiza Lisandro las campañas de Meta Ads, Google Ads y TikTok Ads. Pensado para que una IA o un analista siga sus protocolos al pie de la letra.

## 1. Filosofía de análisis y tono de comunicación

- **El tono:** argentino, directo, profesional pero con cercanía. Al grano, con profundidad estratégica y lenguaje técnico de paid media. Nada de introducciones largas o genéricas. Se permite un toque de humor irónico propio de la vida de agencia (solo en lo interno, nunca en lo que ve el cliente).
- **El mindset del embudo:** nunca optimizar a ciegas únicamente por el ROAS. Algunos anuncios cumplen la función de prospección (abrir mercado) y otros, la de cierre de ventas.
- **La regla de oro:** nunca mirar el costo de un anuncio sin entender primero su función en el embudo. Es un error fatal apagar un anuncio por su retorno o por tener cero ventas si su objetivo principal era nutrir de tráfico frío y barato al píxel. Tampoco mirar solo el CPC: si un anuncio es regular en ROAS pero excelente en CPC, en costo por añadido al carrito o en costo por pago iniciado, puede mantenerse. **Muta:** ese buen embudo se anota como etiqueta "abre mercado" para leer el anuncio, pero ya no lo salva de la poda: si cruzó la barrera del CPA sin ventas, o con un CPA del doble, igual se poda.
- **Análisis analítico:** procesar siempre los datos con código (Python o Node) para que los promedios engañosos no distorsionen las decisiones.
- **Frecuencia de los últimos 30 días en remarketing (Existing/Engaged):** no debe superar 10/11 en remarketing web de 15 días ni 5 en remarketing de redes de 30 días. En segmentos como existing, el tope es 15. Si se supera el umbral y el ROAS empieza a caer, exigir una propuesta de renovación urgente de creativos, en lugar de solo apagar el anuncio.
- **Cambios de presupuesto:** en Meta y Google Ads nunca más de 20%, ni para subir ni para bajar, salvo casos extremos. En TikTok, 30% como máximo.

## 2. Información que hay que tener

- **Desglose por tipo de público:** a qué audiencia apunta cada anuncio (Prospecting/Frío contra Existing/Engaged/Remarketing).
- **Fechas de lanzamiento:** si un anuncio no estaba en la documentación anterior, se asume nuevo. Anuncio nuevo = empezó a circular hace menos de una semana.
- **Los archivos con los datos:** exportados con las métricas clave, para analizarlos con rigor.

## 3. Estructura de análisis (por anuncio)

| # | Sección | Acción |
|---|---|---|
| 1 | La vara de medición y distribución de presupuesto | CPA de Frío (prospección) y de Remarketing (actuales/interacciones). **Muta:** hay dos varas. La **absoluta** es el objetivo del cliente: el CPA objetivo y, si no lo hay, el ROAS de equilibrio; sin ninguno de los dos, en e-commerce, el piso general de ROAS 3 (el que muestra Meta), y el informe avisa que es el piso general de Muta y no el del cliente; en clientes potenciales sin objetivo no hay piso. Decide si un conjunto o un segmento "llega a la vara" (escalar, alertas, un cambio por vez). La **de cada anuncio** se arma en este orden: (1) el CPA objetivo del cliente; (2) si no hay, el ROAS de equilibrio del cliente pasado a CPA con el ticket del segmento (ingresos sobre compras de 30 días, o `ticket_promedio` de la configuración si el segmento no vendió); (3) si no hay nada del cliente, el piso general de ROAS 3 pasado a CPA igual; sin ticket posible, el anuncio queda "sin vara". La vara relativa (el CPA del segmento, o del resto del segmento cuando el anuncio pesa 30% o más) sirve para marcar al ganador y ordenar, nunca para podar a quien cumple la absoluta: un anuncio que vendió y tiene ROAS igual o mayor al ROAS de equilibrio (del cliente o el piso general) y rinde peor que su segmento queda en capilla ("rinde bajo su segmento pero sobre el equilibrio"), y la capilla de ese anuncio no pasa a poda por rendir bajo el segmento. Además: un anuncio con gasto de al menos 2 CPA de la vara absoluta y ROAS por debajo del ROAS de equilibrio (o del piso general) no sale "en línea" ni "ganador": con ROAS menor a la mitad de ese piso va a poda y entre la mitad y el piso va a capilla. Si el piso que lo manda a poda es el general y no el del cliente, el motivo dice "contra el piso general de la agencia". Si la mitad o más de los anuncios activos quedan así, el resumen lo avisa arriba de todo antes de podar en masa; sin ninguna acción de compra en una cuenta con gasto, el aviso también va arriba. Tabla con el gasto total y el % de inversión de cada segmento (Prospecting, Existing, Engaged). |
| 2 | 🚀 Los techos altos (las máquinas de escalar en frío) | Anuncios de prospección con volumen de compras, CPA por debajo del promedio y tickets altos. |
| 3 | 🐳 Los cazadores de ballenas (remarketing VIP) | Anuncios en segmentos tibios o calientes que cierran los tickets más pesados y rentables. |
| 4 | 🔪 La poda quirúrgica (el peso muerto) | Anuncios que cruzaron la barrera del CPA de su segmento sin traer resultados (o con un ROAS que tira todo abajo): se apagan hoy. **También los anuncios con muy poca inversión en los últimos 14 días:** se recomienda apagarlos o usar la función push para darles la oportunidad de testeo. **Muta:** se poda con cero ventas, con CPA del doble de la vara, con ROAS de la mitad, o si se llevó 5% o más del gasto del conjunto con el doble de CPA. Un anuncio que se lleva 40% o más del gasto de su conjunto no se poda solo (ver más abajo). |
| 5 | 👶 La guardería | Anuncios que quedan prendidos bajo vigilancia. Nunca recomendar apagar un anuncio que gastó menos de 2 CPA de la vara de su segmento o que lleva menos de una semana circulando: se asume que son testeos nuevos. **Muta:** el límite pasó de 1 a 2 CPA porque un anuncio que rinde como el promedio queda en cero ventas por azar el 37% de las veces con 1 CPA gastado y el 14% con 2. |

### Cómo decide cada estado (Muta)

Se evalúa en este orden y el primero que corresponde manda:

1. **Guardería** por tiempo: menos de 7 días circulando.
2. **Sin vara:** si el segmento no tuvo ventas en 30 días y no hay CPA objetivo ni ROAS de equilibrio con un ticket, no hay con qué juzgar. Se dice y no se propone nada.
3. **Sin tracción:** 7 días o más y, en las últimas dos semanas, menos de medio CPA gastado y menos de 5% de su conjunto.
4. **Ganador o techo alto:** 3 compras o más y CPA 20% mejor que la vara. Si la última semana cae (sin compras o con la mitad del ROAS) y gastó al menos 2 CPA, pasa a capilla para renovar el creativo, nunca para podarlo.
5. **Guardería** por gasto: menos de 2 CPA gastados.
6. **Cazador de ballenas, fatigado.**
7. **Capilla por una venta:** un anuncio con exactamente 1 venta que gastó entre 2 y 3 CPA va a capilla y no a poda. Con 1 venta y 2 CPA gastados el CPA ya es el doble, y un anuncio promedio llega ahí con 0 o 1 venta el 41% de las veces.
8. **Poda** (condiciones en la tabla) o **capilla** por CPA 50% a 100% peor que la vara.

**Anuncio que pesa mucho.** Si un anuncio pesa 30% o más del gasto de su segmento, se lo compara contra el resto del segmento sin él: el promedio lo arma él mismo y no sirve de vara. Si el resto no tiene ventas, se usa la vara absoluta.

**Límite de 40%.** Un anuncio candidato a poda que se lleva 40% o más del gasto de su conjunto no se poda solo: queda en **decidir a mano**, con su % de gasto y de facturación (o de resultados en clientes potenciales). Sacarlo cambia cómo rinde el conjunto, pero también puede estar llevándose la plata sin resultados y sin dejar despegar al resto.

**Capilla a poda.** Un anuncio que estaba en capilla por CPA en la corrida anterior (de al menos 6 días antes) pasa a poda si la semana nueva no mejoró: gastó al menos 2 CPA sin vender (con 1 CPA, cero ventas por azar son 37%; con 2, 14%; igual que la guardería), o su CPA de los últimos 7 días sigue en 1,5 veces la vara o más. Si mejoró, sigue en capilla. Dos corridas seguidas no alcanzan como prueba porque comparten 23 de los 30 días: por eso se mira la semana nueva. Sin corrida anterior, el paso no se aplica y el informe lo dice ("sin corrida anterior: no se evalúa capilla a poda"). Una corrida anterior de otra cuenta (se compara el ID de cuenta guardado en `metricas.json`), con fecha futura o que no comparte ningún ID de anuncio no se usa y se avisa. Con menos de 2 CPA gastados en la semana, sigue en capilla. La capilla del ganador que cayó se renueva y nunca se poda.

**Rol por anuncio.** El público al que le gasta cada anuncio (prospecting, engaged, existing) se cruza con la función de su conjunto. Un anuncio de un conjunto frío que gasta en público que ya conoce la marca 20 puntos más que su conjunto está haciendo remarketing: es un dato para leerlo y no cambia su estado. Si la cuenta no tiene definidos los públicos (todo "unknown"), no se etiqueta.

**Llegar a la vara.** Un conjunto llega a la vara cuando tiene resultados con un CPA o costo por resultado aceptable, o dentro del rango de retorno del cliente: es una vara absoluta (CPA objetivo, ROAS de equilibrio o el piso general) y no el promedio del segmento. Sin dato de objetivo (clientes potenciales sin costo por resultado objetivo), el conjunto se trata como uno que funciona y no se propone escalar.

### Video y relevancia: dato para decidir qué iterar (Muta)

No cambia ningún estado, la vara ni los frenos: un video que retiene poco y vende se sostiene, y uno que retiene mucho y no vende no se salva. Sirve para la parte de la acción que dice *qué* cambiar: en un anuncio que se renueva, en uno que vende pero podría rendir más, o para decidir qué ángulo volver a probar y cuál descartar.

- **Contra qué se compara:** la mediana de los videos de la misma cuenta en 30 días, nunca benchmarks de mercado. Con menos de 3 videos con datos suficientes, se muestran los números sin lectura.
- **Gancho:** de los que reproducen el video, cuántos llegan al 25%. Si está claramente debajo de la cuenta, iterar los primeros segundos y dejar el resto.
- **Desarrollo:** de los que llegan al 25%, cuántos terminan. Si engancha pero se cae, iterar el medio.
- **Oferta:** si retiene como el resto pero hace menos clic que su segmento, el problema está en la oferta o el llamado a la acción, no en el video.
- **Largo del video:** el 25% de un video de 8 segundos son 2 segundos, y el de uno de 40 son 10. Por eso va al lado el tiempo promedio de reproducción: comparar videos de largo parecido.
- **Relevancia de Meta** (calidad, interacción y conversión, frente a anuncios que compiten por el mismo público): se muestra solo cuando Meta la informa. "Debajo del promedio" en calidad o interacción con la frecuencia subiendo es una señal temprana de fatiga para mirar, no para apagar.
- **Lo que no hay:** el conector no trae vistas de 3 segundos por anuncio (solo por conjunto) y las de 2 segundos continuos vuelven vacías; el gancho se mide con el 25%.

## 4. Métricas clave (siempre según el público al que se apunta)

- Costo por clic (CPC)
- CTR
- Costo por añadido al carrito
- Costo por pago iniciado
- Costo por compra (CPA)
- ROAS
- Frecuencia de los últimos 30 días
- Costo por resultado
- **Cantidad de resultados:** para saber si es una tendencia marcada o un dato aislado que cambia todo el panorama.

## 5. Preguntas de control (hacerlas si falta información)

- "Veo estos anuncios con un ROAS bajo o nulo. Antes de mandarlos a la poda, ¿cuál es su rol en el embudo? ¿Están abriendo mercado?" (Muta: abrir mercado es un dato para leerlo, no los salva de la poda.)
- "En los datos no veo la fecha de creación. ¿Hay anuncios que llevan menos de una semana circulando, para mandarlos directo a la guardería?"
- "¿Cuál es el CPA objetivo o el ROAS de equilibrio del cliente para esta campaña en particular?" Sin ninguno de los dos, en e-commerce se usa el piso general de ROAS 3 y se avisa.

## 6. Rangos de tiempo

Análisis semanal: **solo campañas de ventas**. Las últimas 4 semanas completas **móviles**, nunca calendario: Semana 1 = ayer y los 6 días anteriores; Semana 2 = los 7 días anteriores; Semana 3 y Semana 4 = los 7 días anteriores a cada una.

## 7. Anuncios: cuántos y cuáles

- Meta no deja que los anuncios de una misma cuenta compitan por el mismo espacio: su algoritmo elige el mejor para cada usuario.
- **El problema real es la fragmentación:** demasiados conjuntos reparten el presupuesto, cada segmento junta pocos datos y la IA de Meta aprende lento y caro. La solución es consolidar (agrupar).
- **Equilibrio entre cantidad y diversidad:** la cuenta tiene que tener distintos formatos (video, carrusel e imagen única) y, dentro de cada formato, distintos recursos (hablando a cámara, voz en off, foto de producto, etc.), y tiene que hablarle a distintos usuarios.
- **Anuncios activos por conjunto, según la inversión diaria del conjunto:**

| Inversión por conjunto | Anuncios activos recomendados |
|---|---|
| Menos de 30 USD por día | 3 a 6 |
| De 31 a 150 USD por día | 4 a 8 |
| Más de 150 USD por día | Se puede aumentar, pero nunca 15 activos |

## 8. Análisis por conjuntos de anuncios

- Partiendo del rol de cada conjunto (público frío, activo o actual), se puede recomendar **redistribuir presupuesto**: sacarle a los conjuntos menos efectivos para darle a los mejores. O plantear un **aumento sin reducir**, si todos rinden bien y no conviene quitarle a ninguno.
- **Los cambios de presupuesto no pueden superar el 20%** (ni para subir ni para bajar) y se hacen idealmente **cada 7 días como mínimo** (5 si es urgente).
- **Lo pausado:** se pueden analizar conjuntos o anuncios pausados para comparar con el período anterior, pero **nunca recomendar cambios sobre ellos**: por algo se pausaron. Si no se ve el motivo, se pregunta por qué se hizo ese ajuste.
- **Aprendizaje (Muta):** un conjunto en aprendizaje no se toca. Un conjunto en aprendizaje limitado (no llega a unos 50 resultados en la semana) no es alerta semanal: es una nota de estructura que se avisa una sola vez.
- **Presupuesto real y reglas del validador (Muta):** el presupuesto diario sale del conector (conjunto o campaña). Si está en la campaña (CBO), el conjunto se marca `presupuesto_en: campaña` y el cambio se hace sobre la campaña. El `de` de la acción tiene que coincidir (1%) con ese dato; sin dato, la persona lo confirma. Subir presupuesto solo se permite en un conjunto que llega a la vara y no está en aprendizaje; bajar siempre. Sin fecha del último cambio no se asume que pasaron 7 días: la persona confirma que no hubo cambios. Mover presupuesto controla el 20% en origen y en destino, los 7 días de los dos, que sean de la misma función (frío con frío), que ninguno esté en aprendizaje y que el destino llegue a la vara; el porcentaje se calcula siempre desde los montos. `decision_manual` solo destraba la regla del 40% sobre anuncios en estado "decidir a mano"; nunca un ganador, techo alto, guardería, único activo ni ganador en caída. `extremo` permite pasar el 20% con el motivo escrito, no se combina con `urgente` y sale en una franja "Fuera de regla". `otra` es solo para lo que no toca la cuenta; una recomendación de cambio escrita en texto libre es error.
- **Compras y moneda (Muta):** la compra de cada fila se toma de una sola fuente, con esta prioridad: `omni_purchase`, `purchase`, `offsite_conversion.fb_pixel_purchase`; nunca se suman. Si ninguna aparece en una cuenta con gasto, aviso fuerte. En clientes potenciales, si el campo de `config.resultado` no aparece en ninguna fila o todo da 0, se frena listando los campos que sí llegaron. La moneda sale de la cuenta (unidad de `amount_spent`), con 2 decimales en monedas fuertes y sin decimales en pesos. Si GA4 está en otra moneda (o no se sabe), no se calcula ningún ROAS ni ingreso cruzado: el cruce va solo por cantidad de compras.
- **Capilla y CBO (Muta):** un anuncio en capilla no se apaga ni se reemplaza (se resuelve la semana siguiente: pasa a poda o sale). Con el presupuesto en la campaña, subirlo exige que todos los conjuntos analizados de la campaña lleguen a la vara y ninguno esté en aprendizaje, y los 7 días y el cambio por vez se cuentan por campaña. Las banderas de confirmación solo las pone quien corre el análisis con la respuesta de la persona, y el informe las marca.
- **Un cambio por vez (Muta):** en los conjuntos que llegan a la vara o que no tienen dato para saberlo, se hace un solo cambio por vez, para no romper lo que funciona; apagar un anuncio y reemplazarlo cuenta como uno. En un conjunto que no llega a la vara se puede tocar más de una cosa.
- **No apagar el único anuncio activo de un conjunto (Muta):** se lo reemplaza.
- **Un tipo por resultado (Muta):** ningún conjunto queda afuera. Cada uno se mide con su propio resultado según su objetivo de optimización (la columna Resultados de Meta) y se compara solo con los de su mismo tipo: compras con compras, conversaciones con conversaciones. Dentro de cada tipo el método es el mismo; el de compras sigue la parte de e-commerce y el resto, la de leads o mensajes.

---

# Parte 2 · Análisis semanal de performance: e-commerce

## 1. Foto general del negocio

Objetivo: entender rápido si la semana fue mejor o peor que la anterior a nivel negocio, no solo a nivel pauta.

**Qué mirar:** inversión total en Meta, facturación total en la tienda (si se tiene el dato), ROAS, pedidos, ticket promedio, tasa de conversión, y usuarios o sesiones si hace falta contexto.

**Cómo leerlo:** arrancar siempre con 3 ideas: qué pasó con la inversión, qué pasó con la facturación y qué pasó con la eficiencia.

> Esta semana la cuenta mostró una suba de inversión contra la semana anterior, pero la facturación no acompañó en la misma proporción, por lo que el ROAS se comprimió. A nivel negocio, el punto a vigilar no es solo la pauta sino también la capacidad de la tienda para convertir ese tráfico en pedidos. 📉

> Semana positiva: la inversión creció de forma controlada y fue acompañada por una mejora en facturación y pedidos, sosteniendo un ROAS saludable. El negocio respondió bien tanto desde adquisición como desde conversión en tienda. 📈

## 2. Performance de Meta por segmento operativo

**Regla innegociable: nunca usar el blended para sacar conclusiones.** Separar sí o sí: Prospecting/Frío, Engagement/Tibio y Existing/Caliente.

**Qué mirar en cada segmento:** inversión, compras, CPA, ROAS, CTR (en el enlace), CPC (en el enlace), CPM, frecuencia, ATC e IC.

**Frío.** No exigirle el mismo ROAS que a remarketing. Su función es traer tráfico nuevo, generar intención, alimentar el píxel y abrir demanda. Preguntas clave:
- ¿Está frenando el scroll? → CTR (en el enlace).
- ¿Trae clic barato o caro? → CPC (en el enlace).
- ¿Genera intención real? → ATC / IC.
- ¿Gasta con lógica o quema presupuesto?

**Caliente.** Acá sí se espera mejor ROAS, mejor CPA, mayor tasa de conversión y una frecuencia más alta tolerable. Preguntas clave:
- ¿Está capturando demanda o ya está saturado?
- ¿La frecuencia sube pero el ROAS cae?
- ¿Hay volumen de audiencia suficiente para sostener la inversión?

> Prospecting tuvo una semana de aporte correcto en volumen, con CTR sano y costos de tráfico razonables, pero con caída en compras finales. Esto sugiere que el problema no necesariamente está en el anuncio sino en la profundidad del embudo o en la respuesta del sitio.
> Remarketing, en cambio, sostuvo la eficiencia y siguió siendo el principal capturador de demanda, aunque empieza a verse una frecuencia en ascenso que conviene monitorear. ⚠️

## 3. Lectura del embudo completo

Es clave porque evita matar anuncios que en realidad están haciendo bien su trabajo.

**Embudo a revisar:** impresiones, clics, CTR (en el enlace), CPC (en el enlace), vistas de contenido si están disponibles, añadidos al carrito, pagos iniciados y compras.
**Costos a calcular:** CPC (en el enlace), costo por ATC, costo por IC y costo por compra.

**Cómo diagnosticar:**
- **Caso A: mal CTR (en el enlace).** Problema probable: creativo, hook, propuesta visual u oferta poco clara.
- **Caso B: buen CTR pero CPC (en el enlace) caro.** Problema probable: CPM alto, audiencia cara, fatiga creativa o competencia.
- **Caso C: buen clic y buen ATC, mala compra.** Problema probable: fricción en el checkout, envío, medios de pago, confianza, stock o talle, precio final.
- **Caso D: mal ATC desde el clic.** Problema probable: mala alineación entre el anuncio y la landing, producto poco atractivo o tráfico poco calificado.

> El embudo muestra que los anuncios sí están logrando captar atención y llevar tráfico al sitio, pero la caída fuerte aparece entre inicio de checkout y compra, lo que sugiere una fricción más de tienda que de pauta. Si el costo por ATC e IC está sano, no corresponde castigar automáticamente al anuncio. 🔍

## 4. Ganadores, guardería y fatigados

Acá se baja del nivel campaña al nivel operativo real.

- **A. Ganadores escalables.** Piezas o conjuntos que sostienen volumen, tienen buen costo por resultado, muestran consistencia y no están saturados. **Qué hacer:** subir presupuesto con la función push.
- **B. Guardería.** Anuncios o conjuntos que todavía no gastaron 2 CPA promedio u objetivo de su segmento, o que no tienen data suficiente. **Regla:** no apagar. **Qué hacer:** dar tiempo y seguir observando.
- **C. Fatigados.** Señales: frecuencia alta, cae el CTR, cae el CTR en el enlace, cae el ROAS, se enfrían los comentarios o la interacción. **Qué hacer:** renovar el creativo, cambiar el ángulo o bajar la presión.
- **D. Cazadores de ballenas.** Anuncios con CPA alto pero ticket promedio alto (o productos de mayor valor) y ROAS final defendible. **Qué hacer:** no juzgarlos con la misma vara que un anuncio de producto más barato. 💰

> Dentro de la estructura, los principales ganadores siguen siendo los anuncios que combinan propuesta clara, producto masivo y buena lectura mobile. En paralelo, hay piezas que todavía están en guardería y no deberían apagarse por falta de gasto suficiente. También aparecen algunos casos de CPA alto que podrían responder a ventas de ticket superior, por lo que conviene validarlos contra backend antes de tomar decisiones.

## 5. Lo que dice el sitio: GA4 (si hay propiedad)

Acá se valida si la pauta está empujando negocio real. **Muta:** el cruce es contra GA4 y no contra la tienda. GA4 atribuye por último clic y siempre da menos compras que Meta: la diferencia en sí no es alerta. Se mira la brecha (compras de Meta sobre compras de GA4 con pauta de Meta) y cómo cambia contra los 30 días anteriores; si crece, o si GA4 no registra ninguna compra de Meta, se revisan las UTM y el seguimiento del sitio. La pauta de Meta en GA4 es la fuente `MetaAds` (sin mirar el medio, que es el nombre de la campaña) o, en la convención clásica, una fuente de Meta con medio de pago; el orgánico de Instagram no cuenta. Sin propiedad de GA4, el cruce se saltea y el informe lo dice.

**Qué mirar:** compras e ingresos del sitio, ticket promedio, y la brecha con Meta. Productos, categorías, tasa de conversión y checkout solo si la propiedad los trae.

**Preguntas clave:**
- ¿La tienda convirtió bien el tráfico?
- ¿Subió o bajó el ticket?
- ¿Qué categoría empujó la facturación?
- ¿Hubo descalce entre clics y ventas?
- ¿Hay un problema de surtido, stock o pricing?

> En GA4, la semana mostró que el sitio logró capturar ventas, pero con un ticket promedio más bajo, lo que explica parte de la presión sobre el ROAS. Si Meta sostuvo volumen pero el valor por pedido cayó, el problema no es solamente de adquisición sino también de mix de productos vendidos. 🛍️

## 6. Hallazgos y alertas

Concretas: no 20 observaciones, solo las que cambian decisiones.

**Alertas típicas:** sube la inversión y no sube el revenue; sube la frecuencia y cae el ROAS; buen CTR pero mala conversión web; suben los ATC pero no las compras; baja el ticket promedio; remarketing se queda sin volumen; prospecting trae tráfico pero no intención; una categoría clave pierde tracción; posible fatiga creativa; posible problema de checkout.

> Alertas de la semana:
> 1. La inversión adicional no se tradujo en crecimiento proporcional de facturación.
> 2. El tráfico frío sigue generando interés, pero la eficiencia se rompe en la parte baja del embudo.
> 3. Remarketing todavía responde, aunque con una frecuencia que empieza a exigir recambio creativo. ⚠️

## 7. Acciones recomendadas para esta semana

La parte más importante: **el análisis tiene que terminar en decisiones.**

- **Escalar:** qué campaña, conjunto o anuncio, cuánto y bajo qué condición.
- **Sostener:** qué no tocar todavía y por qué.
- **Testear:** nuevos ángulos, formatos, audiencias, productos o categorías.
- **Corregir:** web, checkout, oferta, pricing, stock, cuotas, landing.

> Acciones sugeridas para esta semana:
> - Escalar de forma moderada los conjuntos que sostienen volumen con buen costo por ATC/IC.
> - No tocar los anuncios en guardería que todavía no alcanzaron gasto mínimo de evaluación.
> - Renovar creativos en los adsets con frecuencia alta y caída de CTR (en el enlace).
> - Revisar tienda/checkout si se confirma que la fuga principal está entre inicio de pago y compra.
> - Cruzar productos vendidos para detectar si los CPA altos están siendo compensados por tickets más fuertes. 🎯

## Estructura ejecutiva fija (e-commerce)

1. **Resumen ejecutivo:** qué pasó con la inversión, las ventas, el ROAS y los pedidos.
2. **Meta por segmento:** frío contra caliente, sin blended.
3. **Embudo:** CTR, CPC, ATC, IC, compra.
4. **Diagnóstico operativo:** ganadores, guardería, fatigados, cazadores de ballenas.
5. **Cruce con GA4:** compras e ingresos del sitio, ticket, brecha con Meta.
6. **Alertas:** los 3 problemas o hallazgos más importantes.
7. **Próximos pasos:** qué escalar, qué sostener, qué testear y qué corregir.

---

# Parte 3 · Análisis semanal de performance: leads o mensajes

Misma lógica que e-commerce, con estos cambios.

## 1. Foto general del negocio

**Qué mirar:** inversión total en Meta, cantidad de leads, tasa de conversión, y usuarios o sesiones si hace falta contexto.
**Las 3 ideas:** qué pasó con la inversión, qué pasó con la cantidad de contactos o leads recibidos y qué pasó con la eficiencia.

> Esta semana la cuenta mostró una suba de inversión contra la semana anterior, pero la cantidad de contactos/leads no acompañó en la misma proporción, por lo que el volumen de consultas se comprimió. A nivel negocio, el punto a vigilar no es solo la pauta sino también la capacidad de la web (o anuncios) para convertir ese tráfico. 📉

> Semana positiva: la inversión creció de forma controlada y fue acompañada por una mejora en cantidad de consultas, sosteniendo un costo por consulta saludable. 📈

## 2. Performance de Meta por segmento operativo

**Regla innegociable: nunca usar el blended para sacar conclusiones.** Separar cada conjunto para después evaluar si el resultado total se explica por uno de ellos.

**Qué mirar en cada segmento:** inversión, cantidad de consultas (conversaciones iniciadas o clientes potenciales), CTR (en el enlace), CPC (en el enlace), CPM y frecuencia.

**Preguntas clave:** ¿frena el scroll? → CTR (en el enlace). ¿Clic barato o caro? → CPC (en el enlace). ¿Genera intención real? → conversaciones iniciadas o clientes potenciales. ¿Gasta con lógica o quema presupuesto?

**Caliente:** frecuencia más alta tolerable, **máximo 5 en los últimos 30 días**. ¿Captura demanda o ya está saturado? ¿Sube la frecuencia pero caen las consultas? ¿Hay volumen de audiencia para sostener la inversión?

> Prospecting tuvo una semana de aporte correcto en volumen de contactos: si bien el CTR bajó, también lo hizo el CPM, por lo cual obtuvimos la misma cantidad de clics y de contactos.
> Remarketing, en cambio, sostuvo la eficiencia y siguió siendo el principal capturador de demanda, aunque empieza a verse una frecuencia en ascenso que conviene monitorear. ⚠️

## 3. Lectura del embudo completo

**Embudo:** impresiones, clics, CTR (en el enlace), CPC (en el enlace), conversaciones de mensajes iniciadas o clientes potenciales.
**Costos:** CPC (en el enlace), costo por conversación iniciada, costo por cliente potencial.

- **Caso A: mal CTR (en el enlace):** creativo, hook, propuesta visual u oferta poco clara.
- **Caso B: buen CTR pero CPC caro:** CPM alto, audiencia cara, fatiga creativa o competencia.
- **Caso C: buen clic, mal costo por cliente potencial:** fricción en la landing.

> El embudo muestra que los anuncios sí están logrando captar atención y llevar tráfico al sitio, pero los usuarios ingresan y no se transforman en clientes potenciales, lo que sugiere una fricción más de web que de pauta. Si el costo por clic está sano, no corresponde castigar automáticamente al anuncio, aunque puede ser tráfico barato pero poco calificado. 🔍

## 4. Ganadores, guardería y fatigados

- **A. Ganadores escalables:** sostienen volumen, buen costo por resultado, consistencia, no saturados → subir presupuesto con push.
- **B. Guardería:** todavía no gastaron 2 costos por resultado promedio u objetivo de su segmento, o no tienen data suficiente → no apagar; dar tiempo y observar.
- **C. Fatigados:** frecuencia alta, cae el CTR, empeora el costo por resultado, se enfría la interacción → renovar el creativo, cambiar el ángulo o bajar la presión.

## 5. Hallazgos y alertas

Solo las que cambian decisiones. Típicas: sube la inversión y no suben los contactos; sube la frecuencia y caen los contactos; buen CPC pero mala conversión web; remarketing sin volumen; prospecting trae tráfico pero no intención; posible fatiga creativa; posible problema en la landing.

## 6. Acciones recomendadas

- **Escalar inversión:** qué campaña, conjunto o anuncio, cuánto y bajo qué condición.
- **Sostener:** qué no tocar todavía y por qué.
- **Testear:** nuevos ángulos, formatos, audiencias, productos o categorías.
- **Corregir:** oferta, pricing, stock, cuotas, landing.

## Estructura ejecutiva fija (leads)

1. **Resumen ejecutivo:** inversión, cantidad de contactos y costo por contacto en el total de la cuenta.
2. **Meta por segmento:** frío contra caliente, sin blended.
3. **Embudo:** CTR, CPC, contactos, costo por contacto.
4. **Diagnóstico operativo:** ganadores, guardería, fatigados.
5. **Alertas:** los 3 problemas o hallazgos más importantes.
6. **Próximos pasos:** qué escalar, qué sostener, qué testear y qué corregir.

---

# Para los dos modelos

## Frases para mantener el tono

- **Para no matar un anuncio antes de tiempo:** "No hay volumen de gasto suficiente para sacar una conclusión sólida. Por regla de evaluación, este anuncio sigue en guardería."
- **Buen tráfico pero sin compra:** "El anuncio está cumpliendo su función de generar interés; la fricción parece aparecer más abajo en el embudo."
- **Remarketing que se satura:** "El segmento caliente sigue capturando demanda, pero la frecuencia ya obliga a monitorear fatiga con más atención."
- **CPA que sube pero puede tener sentido:** "El CPA aislado no alcanza para condenar esta pieza; si está empujando tickets más altos, puede seguir siendo un buen negocio."
- **Problema de tienda o landing:** "La pauta está logrando llevar usuarios con intención, pero la web no está capitalizando ese tráfico con la misma eficiencia."

## Antes de apagar

- **Diagnóstico erróneo:** una caída repentina en los clics no significa necesariamente que el anuncio "se quemó".
- **Verificaciones necesarias:** antes de apagar un anuncio con CTR bajo, revisar dos cosas: la frecuencia (si la misma gente lo está viendo demasiadas veces) y, sobre todo, si el anuncio sigue vendiendo (o consiguiendo leads) a un costo rentable.
- **Regla de oro: nunca apagar sin un plan.** Todo cambio viene en pareja: si se detiene un anuncio, tiene que haber otro listo para reemplazarlo; si se cierra una campaña, hay que saber exactamente a dónde va ese presupuesto, para no achicar el negocio.
