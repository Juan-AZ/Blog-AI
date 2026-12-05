# Investigación: fuentes de noticias, canales de YouTube, marco legal y canal sin cara

_Fecha de la investigación: 5 de diciembre de 2026. Configuración máquina-legible en [`config/sources.yaml`](../config/sources.yaml)._

## Resumen

- **19 feeds RSS** (español e inglés) en tres categorías: inteligencia artificial, tecnología avanzada y coches eléctricos. Todos respondían con noticias de los últimos 1-3 días.
- **Google News RSS** como radar de temas del día (gratis, sin clave) y **GDELT** como API gratuita de respaldo. NewsAPI.org **no sirve** en producción con su plan gratuito.
- **21 canales de YouTube** con su `channel_id` real y feed RSS comprobado. El de Jon Hernández se llama **«Inteligencia Artificial»**, handle **@la_inteligencia_artificial**, ID `UCl5-lvQyfILb-l2abPk4Ntg` (unos 835 mil suscriptores).
- **Legal**: reescribir noticias con redacción propia es lícito; copiar el texto, los titulares o las fotos no. Hay que citar y enlazar siempre la fuente, y marcar el contenido generado con IA.
- **Canal de YouTube sin cara**: un informativo diario corto (Shorts) más un resumen semanal largo, con voz IA y vídeo montado por código desde los artículos del blog. Se sube primero como borrador privado y una persona lo revisa antes de publicarlo.

---

## 1. Fuentes de noticias

### Feeds RSS verificados

| Fuente | Idioma | Categoría | Feed | Prioridad |
|---|---|---|---|---|
| Xataka | ES | Tecnología, IA, coches eléctricos | `https://www.xataka.com/feedburner.xml` | 1 |
| Genbeta | ES | Tecnología, IA | `https://www.genbeta.com/feedburner.xml` | 1 |
| Hipertextual | ES | Tecnología, IA | `https://hipertextual.com/feed` | 1 |
| Forococheselectricos | ES | Coches eléctricos | `https://forococheselectricos.com/feed` | 1 |
| Motorpasión | ES | Motor | `https://www.motorpasion.com/feedburner.xml` | 2 |
| Diariomotor | ES | Motor | `https://www.diariomotor.com/feed/` | 2 |
| Movilidad Eléctrica | ES | Coches eléctricos | `https://movilidadelectrica.com/feed/` | 2 |
| TechCrunch AI | EN | IA | `https://techcrunch.com/category/artificial-intelligence/feed/` | 1 |
| MIT Technology Review | EN | IA | `https://www.technologyreview.com/topic/artificial-intelligence/feed` | 1 |
| The Verge AI | EN | IA | `https://www.theverge.com/rss/ai-artificial-intelligence/index.xml` | 2 (*) |
| Ars Technica AI | EN | IA | `https://arstechnica.com/ai/feed/` | 2 (*) |
| Electrek | EN | Coches eléctricos | `https://electrek.co/feed/` | 1 |
| InsideEVs | EN | Coches eléctricos | `https://insideevs.com/rss/news/all/` | 1 |
| CleanTechnica | EN | Coches eléctricos, energía | `https://cleantechnica.com/feed/` | 2 |
| OpenAI News | EN | IA (fuente primaria) | `https://openai.com/news/rss.xml` | 1 |
| Google (IA) | EN | IA (fuente primaria) | `https://blog.google/technology/ai/rss/` | 1 |
| Google DeepMind | EN | IA (fuente primaria) | `https://deepmind.google/blog/rss.xml` | 1 |
| Hugging Face | EN | IA (fuente primaria) | `https://huggingface.co/blog/feed.xml` | 2 |
| NVIDIA Blog | EN | IA, hardware | `https://blogs.nvidia.com/feed/` | 2 |

(*) Estos dos dominios estaban bloqueados desde el entorno de investigación. La URL es la pública conocida, pero hay que comprobarla la primera vez que se ejecute el recolector.

Anthropic no publica un RSS oficial (`/rss.xml` devuelve 404). Sus anuncios se cubren con una búsqueda en Google News.

**Condiciones de uso.** Un feed RSS es una invitación a leer titular, resumen y enlace. No da permiso para republicar el contenido. Algunos feeds (Xataka, Genbeta, Hipertextual, Forococheselectricos) traen el artículo completo en `content:encoded`. El recolector debe **ignorar ese campo** y quedarse solo con el título, el extracto, la fecha y la URL. Además conviene:
- Consultar cada feed como mucho una vez por hora, enviar un User-Agent propio y respetar `ETag`/`Last-Modified`.
- No descargar ni reutilizar las imágenes del feed. La portada la generamos nosotros.

### Agregadores y APIs

| Servicio | Coste | ¿Uso comercial? | Para qué |
|---|---|---|---|
| **Google News RSS** (`news.google.com/rss/search?q=...&hl=es&gl=ES&ceid=ES:es`) | Gratis, sin clave | Pensado para uso personal. Lo usamos solo para detectar temas, nunca para republicar | Saber qué está en tendencia hoy. Verificado: 100 resultados de IA en las últimas 24 h. Los enlaces pasan por una redirección de Google que hay que resolver antes de citar |
| **GDELT DOC 2.0** | Gratis, sin clave | Sí (datos abiertos) | Medir el volumen de un tema y filtrar noticias en español |
| **Currents API** | Gratis, 250 peticiones/día | Sí, con atribución y enlace | Respaldo |
| **NewsData.io** | Gratis, 200 créditos/día. De pago desde unos 200 $/mes | El plan gratis no lo prohíbe expresamente | Respaldo, admite `language=es` |
| **NewsAPI.org** | Gratis solo para desarrollo, con 24 h de retraso. Business: 449 $/mes | **No** con el plan gratis | Descartado |
| **GNews** | Gratis, 100 peticiones/día | **No** con el plan gratis. De pago desde 49,99 €/mes | Descartado de momento |

**Recomendación.** Usar RSS más Google News más GDELT, que no cuesta nada, cubre de sobra seis artículos al día y no depende de claves. Las APIs de pago se pueden añadir más adelante si hace falta más volumen.

### Flujo propuesto (encaja con el horario que pediste)

1. **08:00 y 12:00 (hora de Madrid)**: recoger todos los feeds, normalizar los datos y quitar duplicados por URL y por similitud de título.
2. Agrupar las noticias por tema. Un tema es candidato si aparece en **dos o más fuentes distintas** en 24 h. Las fuentes primarias (OpenAI, Google y similares) cuentan doble.
3. Para cada tema elegido, el generador recibe **solo hechos**: titulares, extractos, datos y fechas de varias fuentes, más el resumen del vídeo de YouTube si lo hay. Con eso escribe un artículo **original**: estructura propia, contexto, explicación y valoración.
4. **De 16:00 a 20:00**: publicar con la portada generada, un enlace a cada fuente y una nota de transparencia («Redactado con ayuda de IA y revisado por...»).

---

## 2. Canales de YouTube

Todos se comprobaron el 5 de diciembre de 2026. Feed: `https://www.youtube.com/feeds/videos.xml?channel_id=<ID>`. Es gratis, no necesita clave y devuelve los últimos 15 vídeos.

### IA en español
| Canal | Handle | Channel ID | Último vídeo |
|---|---|---|---|
| **Inteligencia Artificial (Jon Hernández)** | @la_inteligencia_artificial | `UCl5-lvQyfILb-l2abPk4Ntg` | 2026-12-04 |
| Dot CSV (Carlos Santana) | @DotCSV | `UCy5znSnfMsDwaLlROnZ7Qbg` | 2026-05-21 |
| Xavier Mitjana | @XavierMitjana | `UCp2Zmdh40GJJJ2T5vWsMZDA` | 2026-12-03 |
| Javier Santos, Javadex | @JavadexAI | `UCqa2W1aRZ9m9fqrXwH0wgLg` | 2026-12-04 |
| DW Tecnología y mundo digital | @DWTecnologiaymundodigital | `UCJicZ7CJGEwPtG4-mYYdZZQ` | 2026-12-04 |
| Hipertextual | @hipertextual | `UC5IpV5KrC7lKuknx4r-dIKQ` | 2026-12-04 |

Jon Hernández tiene también un canal doblado al inglés, @JonHernandezAI (`UC9y_ZjPLCPMbkaDJ6gYop2w`). Publica el mismo contenido, así que no hace falta seguirlo.

### IA en inglés
| Canal | Handle | Channel ID | Último vídeo |
|---|---|---|---|
| The AI Daily Brief | @AIDailyBrief | `UCKelCK4ZaO6HeEI1KQjqzWA` | 2026-12-05 |
| AI Explained | @aiexplained-official | `UCNJ1Ymd5yFuUPtn21xtRbbw` | 2026-11-19 |
| Matt Wolfe | @mreflow | `UChpleBmo18P08aKCIgti38g` | 2026-12-04 |
| Two Minute Papers | @TwoMinutePapers | `UCbfYPyITQ-7l4upoX8nvctg` | 2026-12-03 |
| Matthew Berman | @matthew_berman | `UCawZsQWqfGSbCI5yjkdVkTA` | 2026-12-04 |
| Wes Roth | @WesRoth | `UCqcbQf6yw5KzRoDDcZ_wBSw` | 2026-11-30 |
| TheAIGRID | @TheAiGrid | `UCbY9xX3_jW5c2fjlZVBI4cg` | 2026-12-03 |
| Fireship | @Fireship | `UCsBjURrPoezykLs9EqgamOA` | 2026-12-04 |

### Coches eléctricos
| Canal | Idioma | Handle | Channel ID | Último vídeo |
|---|---|---|---|---|
| Todos Eléctricos | ES | @TodosElectricos | `UCw6NrgPij8jXaVtXiQ6j0vw` | 2026-12-04 |
| TestCoches, Carlos González | ES | @TestCoches | `UCGd6AQd1pZQfPKcPXMPTvCA` | 2026-12-05 |
| Kilómetros Eléctricos | ES | @KmElectricos | `UCUigQMFqRZmenFb3dsORXyw` | 2026-12-04 |
| Vehículos Eléctricos y Más Allá | ES | @EMILIO_VEMA | `UCs6RZR58ziUkOw102q4gGhA` | 2026-11-28 |
| Modo eléctrico | ES | @Modoelectrico | `UCVZGriM8CBMVjivmrFQ0x4g` | 2026-11-30 |
| Electrek.co | EN | @Electrek | `UCcOIZzJgLCyMPILY7-1Vsdg` | 2026-12-04 |
| Everything Electric CARS | EN | @fullychargedshow | `UCzz4CoEgSgWNs9ZAvRMhW2A` | 2026-12-01 |

**Descartados**: @xataka (sin vídeos recientes en su feed), @Autopiatv (sin vídeos desde 2018) y @machinelearnear (sin vídeos desde octubre de 2025).

**Cómo usar los vídeos sin problemas.** Hay que tratar el vídeo como una fuente más. Se puede hacer un artículo propio sobre lo que se cuenta («Jon Hernández advierte de...»), insertar el vídeo con el reproductor oficial de YouTube (eso es un enlace, no una copia) y citar al creador. Lo que no se debe hacer es copiar la transcripción ni presentar sus opiniones como nuestras. Ojo con las transcripciones: la YouTube Data API solo permite descargar subtítulos (`captions`) de vídeos propios, y extraerlas con herramientas no oficiales va contra las condiciones de YouTube. Para vídeos ajenos, trabajar con el título y la descripción del feed y, cuando el vídeo sea clave, con una revisión humana.

---

## 3. Consideraciones legales al reescribir noticias (España)

Los artículos de la Ley de Propiedad Intelectual (RDL 1/1996, [BOE-A-1996-8930](https://www.boe.es/buscar/act.php?id=BOE-A-1996-8930)) que se citan aquí se han comprobado contra el texto consolidado del BOE con la redacción vigente a 5 de diciembre de 2026.

1. **Los hechos no tienen derechos de autor. La redacción sí.** Contar la misma noticia con una estructura y unas palabras propias, aportando contexto y análisis, es lícito. Copiar o parafrasear de cerca un artículo (cambiar sinónimos, mantener el orden y los párrafos) no lo es.
2. **Citas (art. 32.1 LPI).** Se pueden incluir fragmentos de obras ajenas «a título de cita o para su análisis, comentario o juicio crítico», «indicando la fuente y el nombre del autor». Las citas deben ser breves, ir entre comillas, con enlace a la fuente y en la medida justificada.
3. **Trabajos sobre temas de actualidad (art. 33.1 LPI).** Permite reproducir artículos de actualidad entre medios «de la misma clase», citando la fuente, salvo reserva de derechos. Casi todos los medios publican esa reserva y además exige remuneración, así que **no nos apoyamos en este artículo**: no reproducimos artículos.
4. **Derecho de los editores de prensa (art. 129 bis LPI, que transpone la Directiva (UE) 2019/790).** Los editores tienen un derecho exclusivo sobre el uso en línea de sus publicaciones. Quedan fuera los hiperenlaces y el «uso de palabras sueltas o extractos muy breves». **Los enlaces siempre están permitidos; los extractos largos o los titulares copiados sistemáticamente, no.**
5. **Agregación (art. 32.2 LPI).** Mostrar textos o fragmentos de prensa como agregador requiere autorización. Por eso el blog **no debe parecer un agregador**: nada de listados automáticos de titulares ajenos con su entradilla.
6. **Imágenes.** Las fotos de los medios y de las agencias (EFE, Reuters, Getty) están protegidas. La portada y las infografías se generan con IA o las hacemos nosotros, o se usan imágenes de prensa oficiales de las marcas («press kit») respetando sus condiciones.
7. **Transparencia sobre la IA.** El Reglamento europeo de IA (Reglamento (UE) 2024/1689, art. 50) obliga desde el 2 de agosto de 2026 a avisar cuando un texto generado por IA se publica para informar sobre asuntos de interés público, salvo que haya revisión humana y alguien asuma la responsabilidad editorial. _Este punto no se pudo verificar contra EUR-Lex porque la fuente no respondía durante la investigación. Se basa en [Morgan Lewis, agosto de 2026](https://www.morganlewis.com/blogs/sourcingatmorganlewis/2026/08/eu-ai-acts-transparency-rules-what-went-into-effect-on-2-august)._ Recomendación: **revisión humana antes de publicar** (el panel ya la permite) y una nota visible en cada artículo.
8. **Buenas prácticas que también ayudan al SEO**: autor real con su página, fecha de publicación y de actualización, enlaces a las fuentes originales, aportación propia (contexto, datos, comparativas) y nada de contenido masivo sin valor. Google penaliza el «scaled content abuse».

> Esto es orientación, no asesoramiento jurídico. Antes de monetizar conviene que un abogado revise el aviso legal y la política de contenidos.

---

## 4. Propuesta: canal de YouTube sin cara

### Concepto
**Nombre provisional**: el del blog. **Promesa**: «Las noticias de IA y coches eléctricos que importan, explicadas en 60 segundos». Se apoya en el contenido que el blog ya produce cada día, así que el coste extra es bajo.

### Formatos
| Formato | Frecuencia | Duración | Origen |
|---|---|---|---|
| **Short diario** «La noticia del día» | 1-2 al día | 45-60 s, vertical | El artículo más leído o más destacado del día |
| **Resumen semanal** «Lo que ha pasado esta semana en IA» | Domingo | 8-12 min, horizontal | Los 5-7 artículos de la semana |
| **Explicador** («Qué es...», «Comparativa...») | Cada 2 semanas | 6-10 min | Artículos evergreen del blog (posicionan también en Google) |

### Herramientas
| Pieza | Opción recomendada | Alternativas |
|---|---|---|
| Guion | Generado a partir del artículo ya publicado, con un modelo de lenguaje (Claude) | — |
| Voz | **ElevenLabs** con voz propia o de su biblioteca, con licencia comercial desde Starter (6 $/mes). Creator (22 $/mes) da unos 121 min/mes, suficiente para los Shorts y el semanal | Azure TTS, Google Cloud TTS, Fish Audio (más baratos) |
| Imagen y b-roll | Las mismas portadas e infografías del blog, gráficos generados, capturas de anuncios oficiales y vídeo de stock con licencia (Pexels, Pixabay) | Clips cortos generados con IA (Veo, Runway, Kling) para planos genéricos |
| Montaje | **Remotion** (vídeo con React, renderizado por código) o FFmpeg con plantillas propias. Sin herramientas de terceros que añadan marca de agua | Shotstack o Creatomate (API de pago) |
| Subtítulos | Generados a partir del propio guion (ya tenemos el texto exacto) | Whisper |
| Subida | **YouTube Data API v3** (`videos.insert`) | — |

### Flujo automatizable
1. Se publica el artículo en el blog y se dispara la generación del guion (Short y/o bloque del semanal).
2. TTS, luego render con Remotion (portada, titulares grandes, subtítulos quemados, logo y llamada a leer el artículo completo).
3. Subida por la API como **privado o programado**, con título, descripción (con enlace al artículo y a las fuentes), etiquetas y la casilla de **contenido alterado o sintético** cuando corresponda.
4. **Revisión humana desde el panel** (ver, aprobar y publicar). Los mismos vídeos sirven para TikTok, Instagram Reels y X.

### Riesgos que hay que tener en cuenta
- **Política de «contenido no auténtico» de YouTube (actualizada en julio de 2026).** No se monetiza el contenido repetitivo o hecho con plantilla con poca aportación, ni los vídeos que son una sucesión de clips de IA sin relación. Los canales sin cara con voz IA **sí** se permiten si hay aportación original. Por eso cada vídeo debe tener un guion propio con análisis, no una lectura de titulares, y variar el formato y los planos. Fuentes: [Tubefilter](https://www.tubefilter.com/2026/07/13/youtube-inauthentic-content-monetization-policy-update/) y [TechCrunch](https://techcrunch.com/2026/07/20/youtube-clarifies-policies-around-ai-slop-and-upsetting-videos/).
- **API de YouTube.** Los proyectos de API sin verificar suben los vídeos bloqueados como privados. Hay que pasar la auditoría de Google («YouTube API Services audit») para publicarlos en público por API. Mientras tanto, se sube en privado y se publica a mano desde YouTube Studio. La cuota de `videos.insert` es de 1 unidad por llamada, con un límite por defecto de 100 subidas al día ([documentación de Google](https://developers.google.com/youtube/v3/determine_quota_cost?hl=es)).
- **Imágenes de terceros**: nada de fotos de medios ni fragmentos de vídeos de otros canales.

---

## Fuentes consultadas
- [awisee: canales de YouTube de IA en España](https://awisee.com/es/blog/canales-youtube-ia-espana/) y [Emprendedores: perfil de Jon Hernández](https://emprendedores.es/inteligencia-artificial/jon-hernandez-ia-divulgacion/)
- [NewsAPI.org: precios](https://newsapi.org/pricing) y [Parallel: comparativa de APIs de noticias gratuitas, nov. 2026](https://parallel.ai/articles/best-free-news-api)
- [ElevenLabs: precios](https://elevenlabs.io/es/pricing)
- [BOE: Ley de Propiedad Intelectual consolidada](https://www.boe.es/buscar/act.php?id=BOE-A-1996-8930)
- Channel IDs, feeds y fechas: comprobados directamente en youtube.com y en cada feed el 5 de diciembre de 2026.
