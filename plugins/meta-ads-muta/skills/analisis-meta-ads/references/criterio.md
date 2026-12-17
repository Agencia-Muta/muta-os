# Criterio de análisis de Muta

Cómo se juzga cada campaña, conjunto y anuncio. Lo que está acá manda sobre `benchmarks.md`: los semáforos dicen dónde se corta el embudo; la vara de este archivo decide qué se apaga, se sostiene o se escala.

La lectura por anuncio viene del método de Lisandro Ramos (Quiero Mis Redes), con los ajustes que decidió Muta. Las reglas de diagnóstico y de accionables creativos son de Muta.

---

## 1. Un tipo por resultado

Ningún conjunto queda afuera del análisis. Cada uno se mide con su propio resultado según su objetivo de optimización (la columna Resultados de Meta: `results` y su `indicator`) y se compara solo con los de su mismo tipo: compras con compras, conversaciones con conversaciones, clientes potenciales con clientes potenciales. Nunca se suman resultados de tipos distintos ni se saca un costo por resultado de la cuenta entera.

- Compras sigue la lectura de e-commerce (ROAS, ticket, carrito, pago iniciado).
- Clientes potenciales, mensajes y el resto siguen la de leads (costo por resultado, clic, CTR).
- En un conjunto a WhatsApp optimizado por cliente potencial, "Lead" suma los del chat y los de la web: antes de contarlos, separarlos (`references/conectores.md` dice cómo): un conjunto puede verse barato por los de la web y traer pocos del chat, o al revés.
- Reconocimiento, alcance y ThruPlay no tienen vara de costo por resultado: se comparan contra el período anterior (CPM, alcance, frecuencia).

## 2. Función de cada conjunto: frío, tibio o caliente

Nunca se mira el número mezclado ("blended"): frío, tibio (público activo: interacciones, visitas a la web) y caliente (clientes actuales) se analizan por separado.

1. **Manda la configuración.** Solo públicos personalizados con Advantage+ de público apagado: Meta no puede salir de ellos, el conjunto es remarketing (tibio, o caliente si son clientes). Públicos amplios o similares: frío.
2. **Después, a quién se lo mostró Meta.** Con Advantage+ prendido, o públicos mezclados con similares, los públicos son una sugerencia: decide la entrega real (desglose `user_segment_key`: público nuevo, activo, clientes actuales). 60% o más del gasto en público nuevo es frío; 50% o más en clientes actuales es caliente; 50% o más entre activo y clientes es tibio.
3. **Configuración y entrega se cruzan siempre que estén las dos.** Si no coinciden, el informe lo dice en ese conjunto (por ejemplo: "apunta a visitantes de la web con Advantage+ apagado, pero Meta reporta 92% del gasto en público nuevo: la cuenta no cuenta a los visitantes de la web como público activo").
4. **El nombre decide solo si faltan los dos datos.** Si el nombre dice frío y la configuración o la entrega dicen otra cosa, se analiza por lo que hace y se avisa que el nombre no coincide.

Si la cuenta no tiene definidos los públicos en Meta (todo `unknown`), decide la configuración y no se etiqueta la entrega.

## 3. La vara

**Vara absoluta (la del cliente).** El CPA objetivo o, si no hay, el ROAS de equilibrio del cliente. Sin ninguno de los dos:
- En compras se usa el **piso general de ROAS 3** (el ROAS que muestra Meta) y el informe avisa que es el piso general de la agencia, no el número del cliente.
- En clientes potenciales y mensajes sin costo objetivo no hay piso: se compara solo dentro del tipo.

Con objetivo, semáforo del conjunto o la campaña contra ese objetivo: en el objetivo o mejor 🟢, entre 80% y 100% 🟡, debajo de 80% 🔴. Si la persona da el margen pero no el objetivo: ROAS mínimo ≈ 1 / margen neto × 1,5; costo por lead máximo ≈ ticket promedio × tasa de cierre × margen × 0,3. Sin margen, no se inventa.

**Llegar a la vara.** Un conjunto llega a la vara cuando tiene resultados con un costo aceptable o un retorno dentro del rango del cliente (la absoluta, no el promedio). Decide si se puede escalar y cuántos cambios se le hacen.

**Vara de cada anuncio (relativa).** Es la que usan Ganador, capilla y poda, en este orden:
1. El CPA objetivo del cliente, si existe.
2. Si su segmento (mismo tipo de resultado y misma función) tuvo resultados: el CPA del segmento. Si el anuncio pesa 30% o más del gasto de su segmento, el CPA del resto del segmento sin él, porque el promedio lo arma él mismo.
3. Si el segmento (o el resto) no tuvo resultados: el CPA de equilibrio, que es el ticket dividido el ROAS de equilibrio del cliente o, sin él, el piso general de 3.
4. Sin ticket ni resultados: "sin vara". Se dice y no se propone nada.

Los números del segmento y del resto salen de `tabla.js --funcion`, nunca a mano.

**La vara absoluta solo protege y frena.** Nunca marca al ganador:
- un anuncio que vendió con ROAS igual o mayor al de equilibrio (o al piso) no va a poda por rendir peor que su segmento: queda en capilla;
- un anuncio con 2 CPA de equilibrio gastados y ROAS debajo del piso no queda "Normal" ni "Ganador" (ver abajo).

## 4. Lectura por anuncio

Se evalúa en este orden y el primero que corresponde manda. "Vara" es la relativa del anuncio (en clientes potenciales, costo por resultado); "gastó N CPA" es su gasto dividido esa vara. Ticket, ROAS, carrito, pago iniciado, clic y CTR "de su segmento" se toman del mismo lugar que la vara (segmento o resto del segmento).

1. **En prueba (por tiempo).** Menos de 7 días circulando al cierre del período (`created_time`). No se apaga: "no hay gasto suficiente para sacar una conclusión".
2. **Sin vara.** Ver arriba. Se dice y no se propone nada.
3. **Sin entrega.** 7 días o más circulando y, en los últimos 14 días del período, menos de medio CPA gastado y menos de 5% del gasto de su conjunto: Meta no le da entrega. Apagarlo o darle push para testearlo.
4. **Ganador.** 3 resultados o más, CPA 20% mejor que su vara o más y, en compras, ROAS de al menos 80% del de su segmento.
5. **En prueba (por gasto).** Menos de 2 CPA gastados. Con 1 CPA, un anuncio que rinde como el promedio queda en cero ventas por azar el 37% de las veces; con 2, el 14%.
6. **Vende ticket alto** (solo compras). 2 compras o más, ticket 30% o más alto que el de su segmento y ROAS de al menos 90% del de su segmento: no se juzga con la vara del producto barato.
7. **Fatigado.** Frecuencia arriba del tope de su público y, en la última semana del período contra la anterior, el CTR cae 15% o más o el ROAS cae 20% o más (pide datos por día). Se renueva el creativo o el ángulo, no se apaga.
8. **El resto, en este orden:**
   - **En capilla por una venta:** exactamente 1 venta con menos de 3 CPA gastados. Se vigila, no se poda.
   - **En capilla sobre el equilibrio:** vendió con ROAS igual o mayor al ROAS de equilibrio (del cliente o el piso general) pero rinde peor que su segmento. Vigilar, no podar.
   - **Candidato a poda:** gastó 2 CPA o más sin resultados; o CPA del doble de su vara o más; o ROAS de la mitad del de su segmento o menos; o se llevó 5% o más del gasto del conjunto con el doble de CPA.
     - **Top funnel**, si está en un conjunto frío y cumple su función en el embudo: carrito y pago iniciado al costo de su segmento o menos, o clic 20% más barato y carrito al costo de su segmento o menos (en clientes potenciales: clic 20% más barato y CTR igual o mejor). Abre mercado: no va a poda. "El defensor no es malo porque no metió goles."
     - **Decidir a mano**, si se lleva 40% o más del gasto de su conjunto: no se poda solo. Se muestra con su % de gasto y de facturación (o de resultados): sacarlo cambia cómo rinde el conjunto, pero también puede estar llevándose la plata sin dejar despegar al resto.
     - Si no, **Poda**.
   - **En capilla:** vendió con CPA entre 50% y 100% peor que su vara. Se vigila, no se apaga ni se reemplaza.
   - **Pocos datos:** 1 o 2 resultados: no alcanza para juzgar.
   - **Normal:** ninguno de los anteriores.

**Contra la vara absoluta** (solo sin CPA objetivo del cliente): un anuncio con al menos 2 CPA gastados de la vara absoluta y ROAS debajo del ROAS de equilibrio (o del piso general) no queda "Normal" ni "Ganador": con ROAS menor a la mitad de ese piso va a poda y entre la mitad y el piso, a capilla. Si el piso es el general, el motivo lo dice ("contra el piso general de la agencia").

**Pausado.** Lo que está pausado (`effective_status` distinto de ACTIVE) o no gastó en los últimos 7 días del período se usa para comparar y nunca se recomienda tocarlo: por algo se pausó. Si no se ve el motivo, se pregunta.

**Necesitan la corrida anterior (no van acá).** Capilla que pasa a poda y ganador que cae en la última semana se resuelven en la revisión semanal, que guarda la corrida anterior.

**Si la mitad o más de los anuncios activos quedan bajo el piso**, el resumen lo avisa arriba de todo antes de podar en masa.

## 5. Frenos antes de proponer un cambio

- **Aprendizaje.** Un conjunto en aprendizaje no se toca: explica el costo alto inicial. "Aprendizaje limitado" es una nota de estructura (no llega a unos 50 resultados por semana), no una alerta.
- **Un cambio por vez** en los conjuntos que llegan a la vara o sin dato para saberlo; apagar un anuncio y reemplazarlo cuenta como uno. En un conjunto que no llega a la vara se puede tocar más de una cosa.
- **Nunca apagar el único anuncio activo** de un conjunto: se reemplaza.
- **Nunca apagar sin un plan.** Si se detiene un anuncio, hay otro listo para reemplazarlo; si se cierra una campaña, se dice a dónde va ese presupuesto.
- **Presupuesto:** hasta 20% por cambio, para subir o bajar, con 7 días entre cambios (5 si es urgente). Subir solo en un conjunto que llega a la vara y no está en aprendizaje.
- **Presupuesto en la campaña (CBO):** igual se revisa cada conjunto. Para mover plata entre conjuntos se usan límites de gasto por conjunto (`mecanica-meta.md`), no se apaga el que el sistema eligió.
- **Sin objetivo del cliente** (clientes potenciales): un conjunto con costo por resultado igual o menor al de su tipo, que no empeoró más de 10% en la última semana del período, se marca "parece para escalar" y se propone subirlo, dentro del 20%.
- **No se propone copiar un anuncio a otro conjunto.**
- **Antes de cortar por lo que atribuye Meta**, cruzar con otra fuente (GA4, ventas del local, CRM): la ventana de Meta no ve las compras largas ni las del local. El primer movimiento es el reversible: bajar el presupuesto y preguntar, no apagar.
- **Antes de apagar por CTR bajo:** mirar la frecuencia y, sobre todo, si sigue vendiendo (o trayendo resultados) a un costo rentable.
- **Desconfiar del número que da bien:** se desempata con el dato del negocio (calidad del lead, costo del producto, ventas reales), no con más métricas de la plataforma.

## 6. Topes de frecuencia por público

Frecuencia de los últimos 30 días (con otro período, la del período, y se dice):

| Público | Tope |
|---|---|
| Frío | 4 |
| Remarketing web de 15 días | 10 a 11 |
| Remarketing de redes de 30 días | 5 |
| Clientes actuales | 15 |
| Caliente en clientes potenciales o mensajes | 5 |

Pasado el tope y con el ROAS o el costo por resultado empeorando: propuesta urgente de renovar creativos, no solo apagar.

## 7. Diagnóstico: por qué rinde así

- **La primera hipótesis es interna.** Antes de culpar al mercado, al algoritmo o al cliente, agotar las causas propias (estructura, creativos, segmentación, cambios recientes) con datos.
- **Árbol de descarte.** ¿Subió la frecuencia y el CTR se sostuvo? Fatiga de público: reemplazar creativos. ¿La frecuencia está igual y bajó el CTR? Empeoraron los anuncios. Se lee en tendencia (película, no foto): pedir `time_increment`.
- **El embudo por etapa** (impresiones, clic, carrito, pago iniciado, compra; o clic y cliente potencial):
  - Mal CTR: creativo, gancho, propuesta visual u oferta poco clara.
  - Buen CTR y clic caro: CPM alto, público caro, fatiga o competencia.
  - Buen clic y buen carrito, mala compra: fricción de tienda (checkout, envío, medios de pago, confianza, stock, talle, precio final). No se castiga al anuncio.
  - Mal carrito desde el clic: anuncio y landing desalineados, producto poco atractivo o tráfico poco calificado.
  - En leads, buen clic y mal costo por cliente potencial: fricción en la landing o el formulario.
- **No mezclar niveles de embudo** en una misma campaña o conjunto, ni competir con piezas propias por el mismo público.
- **El KPI real** es el que el cliente usa para evaluar (ventas en el local, consultas que cierran), no la métrica genérica de la plataforma.

## 8. Video y relevancia: qué iterar

No cambian ningún estado ni la vara: un video que retiene poco y vende se sostiene, y uno que retiene mucho y no vende no se salva. Sirven para decir **qué** cambiar en un anuncio que se renueva o que podría rendir más.

- **Hook rate** (reproducciones de 3 s sobre impresiones), por conjunto o campaña: debajo de 20% es malo, arriba de 30% es bueno. Meta no lo da por anuncio por el conector; la exportación del Administrador sí.
- **Por anuncio, gancho** (de los que reproducen, cuántos llegan al 25%) contra la mediana de los videos de la cuenta: si está claramente debajo, cambiar los primeros segundos y dejar el resto. Antes de descartar un anuncio que vende con gancho lento, recortarle el arranque y darle otra oportunidad.
- **Desarrollo** (de los que llegan al 25%, cuántos terminan): si engancha y se cae, iterar el medio.
- **Oferta:** si retiene como el resto pero hace menos clic que su segmento, el problema es la oferta o el llamado a la acción.
- **Largo:** comparar videos de largo parecido (el tiempo promedio de reproducción va al lado).
- **Relevancia de Meta** (calidad, interacción, conversión): "debajo del promedio" en calidad o interacción con la frecuencia subiendo es señal temprana de fatiga para mirar, no para apagar.
- Con menos de 3 videos con datos suficientes, se muestran los números sin lectura.

## 9. Accionables creativos y estructura

- **El análisis termina en accionables creativos** (ganchos, ángulos, estilos, dolores), no solo en prender y apagar.
- **Ante fatiga:** al menos 2 ángulos nuevos, empezando por el formato más barato (placa o carrusel) antes de producir video.
- **Diversidad:** la cuenta tiene que tener formatos distintos (video, carrusel, imagen) y, dentro de cada uno, recursos distintos (a cámara, voz en off, producto).
- **Anuncios activos por conjunto**, según la inversión diaria del conjunto:

| Inversión diaria del conjunto | Anuncios activos |
|---|---|
| Menos de 30 USD | 3 a 6 |
| De 31 a 150 USD | 4 a 8 |
| Más de 150 USD | Más, pero nunca 15 |

- **Fragmentación:** demasiados conjuntos reparten el presupuesto y cada uno aprende lento y caro. La solución es consolidar.
