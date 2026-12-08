---
name: automatizacion-videos-redes
description: Usar para armar o mantener un sistema gratis que hace un video corto de producto por día y lo publica solo en Instagram, TikTok y YouTube Shorts (n8n + motor propio + Gemini + Telegram + Buffer), con los caminos que funcionan en 2026. Se usa cuando el usuario pregunta por una pieza del sistema ("cómo saco el token de Instagram", "qué es el error 190", "cómo conecto TikTok o YouTube en Buffer", "por qué no la API de TikTok", "cómo se arma la plantilla del video") o cuando otra skill de videos-redes la necesita.
---

# Videos diarios automáticos para redes (gratis)

Probado en noviembre de 2026 con una pyme argentina. Todo con planes gratis; solo hace falta una PC prendida a la hora de publicar.

En el plugin videos-redes, el motor ya programado está en `sistema/` (raíz del plugin, la carpeta que contiene `skills/`): se instala con `/videos-redes:armar`, no se programa de cero. La carpeta, los comandos, las claves y los archivos de la PC están en `references/en-la-pc.md`, y los programas, servicios y cuentas con sus links, en `RECURSOS.md` (raíz del plugin).

## Qué hace
1. **Elige el producto:** cada día toma uno del catálogo (una planilla) y rota por líneas de producto.
2. **Arma el video:** vertical de 15 s (1080×1920, 30 fps), en 3 pantallas de 5 s, con fotos del producto, textos y el estilo de la marca. Opcional: voz en off con la voz del dueño (sección "Voz en off").
3. **Pide aprobación:** lo manda a Telegram con botones **Aprobar / Rehacer**. Rehacer lo regenera al toque con otros textos.
4. **Publica:** a la hora elegida sube el video aprobado del día a Instagram y, por Buffer, a TikTok y YouTube Shorts.
5. **Avisa:** manda los links por Telegram, o un aviso si algo falló.

## Reglas para trabajar con el dueño
- **Lo más simple y gratis primero.** Antes de proponer algo pago o complejo, buscá la alternativa gratis.
- **Seguí el camino de esta skill**, que ya funcionó: HyperFrames, Gemini gratis, n8n en Docker, Telegram, Instagram por Facebook Login for Business, y TikTok y YouTube Shorts por Buffer. No explores otros salvo que alguno falle.
- **Claude hace todo lo que puede y el dueño, lo mínimo:**
  - En el navegador, con Claude in Chrome: crear el bot en Telegram Web, la planilla, la app y el ajuste de Meta, los pasos del Explorador de la API Graph, la cuenta de Buffer, la clave de n8n e importar el flujo.
  - En la PC, con Claude Code: instalar, programar, probar y revisar.
  - El dueño solo inicia sesión, pone contraseñas, aprueba autorizaciones, da el OK para crear cuentas o aceptar términos, pega claves y aprueba los videos.
- **Si no es programador:** pasos cortos y numerados, y nada de jerga.
- **Secretos (tokens, claves, contraseñas):** nunca en el chat ni en informes. Se pegan solo en la terminal o en Claude Code. Si aparecen en pantalla, no se transcriben.
- **Lo que hace el dueño:** autorizaciones OAuth, consentimientos y contraseñas. Claude puede abrir la pantalla y, después, terminar las confirmaciones.
- **Pruebas:** siempre sin publicar (borradores o contenedores sin publicar). Publicar en público solo con el OK del dueño.

## Arquitectura
- **n8n (en Docker) es el reloj:**
  - cada hora de 8 a 21: planificar y generar (máximo 2 videos por vuelta); con voz en off y `VOZ_HORARIO`, también en esas horas;
  - cada 15 min de 8 a 23: publicar;
  - los lunes: revisar conexiones.
- **Motor:** Node 22 como servicio de usuario (systemd). Endpoints `/planificar`, `/generar`, `/publicar-pendientes`, `/renovar-token-ig` (revisión de los lunes) y `/estado`.
  - Escucha solo en la IP del gateway de la red de Docker y pide una clave.
  - Conviene fijar la subred de esa red en el compose para que la IP no cambie.
- **Planilla de Google:**
  - hoja Productos: nombre, link a la web, línea, `mostrar_precio`, activo, etc.;
  - hoja Calendario: fecha, producto, estado, archivo, caption, ganchos, link de Instagram y nota.
  - Estados: `pendiente` → `esperando_ok` → `aprobado` / `rehacer` → `publicado` | `publicar_a_mano` | `error_ig`.
- **Video:** HyperFrames (HTML + GSAP → MP4) con una plantilla que recibe variables (`data-composition-variables`). Las fotos salen de la página del producto en la web.
- **Textos:** API de Gemini en el plan gratis, sin facturación (modelo flash). Si se satura o se queda sin cupo, escriben Gemma y Flash-Lite, gratis con la misma clave (`GEMINI_RESPALDO`); si uno no cumple las reglas, escribe otro. La voz va en frases completas, de 6 a 10 palabras, nunca tipo telegrama.
  - Si falla o el texto no pasa el control, salen plantillas sin IA que rotan.
  - El control de reglas va en el código: voseo, sin precios salvo los productos marcados, sin teléfonos, sin "!" en pantalla, largos máximos.
- **Revisión:** bot de Telegram. El motor escucha los botones y avisa a un webhook de n8n, que cambia el estado.

## Varias marcas en un mismo sistema
- **Cómo es:** un motor, un bot de Telegram, un n8n y una voz para todas. La marca principal es la carpeta del sistema; cada otra marca va en `marcas/<nombre>/` (su `negocio.json`, su `.env` con lo suyo, sus líneas, sus frases sin IA, su música y sus fotos) y tiene su flujo de n8n (`n8n/flujo-<nombre>.json`), que en cada pedido al motor manda `x-motor-marca`. Los videos se arman de a uno aunque sean de marcas distintas, así la voz no se pisa.
- **Qué es de quién:**
  - de cada marca, nunca se hereda: Instagram (`IG_*`), canales de Buffer (`BUFFER_TIKTOK`, `BUFFER_YOUTUBE`), planilla, webhook de n8n, `N8N_MINUTO` y WordPress. Así una marca sin configurar nunca publica en las cuentas de otra;
  - del motor, siempre los de la principal: puerto, clave del motor, bot de Telegram, la parte de la voz que es de la compu (comando, memoria, horario, cerrar el navegador) y el render;
  - lo demás lo elige el dueño al crear la marca (`COMPARTE`): Buffer, el chat de Telegram, la credencial de Google, Gemini y la voz. Lo que no comparte no se hereda.
- **Trampas:**
  - Buffer gratis: 3 canales por cuenta. Si dos marcas comparten la cuenta, ningún canal se adivina: cada marca carga los suyos por nombre (la principal también).
  - Mismo usuario de Facebook para varias marcas: al generar el token, todas las páginas marcadas. Si se desmarca una, esa marca pierde Instagram.
  - Cada flujo corre en su minuto de la hora (`N8N_MINUTO`: 0 la principal, 30 las otras). n8n le espera 30 min a cada video: con 3 marcas o más con voz, repartir los minutos o bajar `max_por_corrida`.
  - Dos sistemas aparte en la misma PC no pueden escuchar el mismo bot de Telegram (uno le saca los mensajes al otro): bot nuevo, otro puerto y otro minuto.
  - La planilla de cada marca tiene que estar al alcance de la credencial de Google de n8n (en esa cuenta o compartida como editor).
- **Panel:** `npm run panel` arma una página con cada marca, sus cuentas y lo que le falta (skill `panel`).

## Orden para armarlo
1. Planilla y catálogo.
2. Bot de Telegram con @BotFather. Va el token al `.env` y el ID del chat se saca con un comando `/id` del bot.
3. Clave de Gemini en AI Studio, sin cargar tarjeta.
4. Motor y plantilla de video. Probá un render y mirá los cuadros más cargados antes del render completo.
5. Flujo de n8n con los 3 disparadores y la credencial de Google Sheets.
6. Instagram (sección siguiente).
7. Buffer para TikTok y YouTube Shorts.
8. Chequeo completo y pruebas sin publicar.

## Instagram: el camino que funciona en 2026
- **Lo que no anda:** las apps nuevas de Meta ya no ofrecen "API de Instagram con inicio de sesión de Instagram", y el "inicio de sesión unificado" pide portfolio empresarial y usuario del sistema.
- **Lo que anduvo:** **Facebook Login for Business con identificador de acceso de usuario**.
- **Requisitos:** cuenta de Instagram profesional, vinculada a una página de Facebook donde el usuario tenga las tareas MANAGE y CREATE_CONTENT. No hace falta control total del portfolio.
  - Una página tiene un solo Instagram. Para otra marca: otra página, con la misma app y el mismo ajuste.
  - Unirlas desde la app de Instagram (2026): Editar perfil → Página o "Facebook" → Conectar. Si no hay página, la app la crea con el nombre de la cuenta. Se verifica con la consulta del paso 4.
  - Instagram web puede contestar "HTTP ERROR 429" a la conexión de la compu (también para iniciar sesión o crear la cuenta): usá el celular con sus datos.
- **Pasos:**
  1. En developers.facebook.com, creá una app con el caso de uso de Instagram / Facebook Login for Business.
  2. Creá un **ajuste** (configuration) de inicio de sesión: variación General → identificador de acceso de **usuario** → permisos `instagram_basic`, `instagram_content_publish`, `pages_show_list`, `pages_read_engagement` y `business_management`.
     - Marcalos uno por uno y mirá el contador: las dependencias se marcan solas, y si volvés a tocarlas se desmarcan.
  3. Explorador de la API Graph → elegí la app → pestaña **Configurations** → el ajuste → **Generate Access Token**. El dueño autoriza y elige todas las páginas, empresas y cuentas. Si el navegador bloquea la ventana cuando la abre Claude, el botón lo toca el dueño.
  4. Verificá dos consultas:
     - `me/accounts?fields=id,name,tasks,instagram_business_account{id,username}`;
     - `{ig-id}/content_publishing_limit?fields=config,quota_usage` (tiene que responder 100 por día).
  5. Tocá la "i" al lado del token → herramienta de identificadores → **Ampliar** → token largo, de unos 60 días (Facebook puede pedirle al dueño su contraseña).
  6. Con el token largo, `me/accounts` da el `access_token` de la página. Ese es el **token que no vence**.
     - Un script lo guarda en el `.env` junto con el ID de Instagram, sin imprimirlo.
     - Antes, chequeá con `debug_token` que el token de usuario sea largo y tenga los permisos.
- **Publicar sin hosting (subida reanudable):**
  1. `POST /{ig-id}/media` con `media_type=REELS`, `upload_type=resumable` y `caption` → devuelve id y uri.
  2. `POST https://rupload.facebook.com/ig-api-upload/{versión}/{id}` con los headers `Authorization: OAuth <token>`, `offset: 0` y `file_size: <bytes>`, y el archivo en el cuerpo.
  3. Esperá a que `status_code` sea FINISHED.
  4. `POST /{ig-id}/media_publish` y después `GET {media}?fields=permalink,media_url`.
- **Modo desarrollo:** alcanza el acceso estándar, porque publica solo en la cuenta propia. No hace falta revisión de Meta.
- **Trampas:**
  - el token corto del explorador vence en una hora, y es normal;
  - `content_publishing_limit` cuenta solo lo publicado por la API en 24 h;
  - el error 190 quiere decir token vencido o revocado: hay que reconectar.
- **Prueba sin publicar:** creá el contenedor y esperá FINISHED sin llamar a `media_publish`. Meta lo descarta solo en 24 h.

## TikTok y YouTube Shorts por Buffer (plan gratis)
- **Por qué Buffer:**
  - la API de TikTok sin auditoría publica todo en privado, y la auditoría no aprueba herramientas internas;
  - la API de YouTube, desde proyectos sin auditar, sube en privado;
  - Buffer ya está aprobado en las dos.
  - También se descartó que Claude programe desde el navegador: depende de Claude, y la subida de archivos de la extensión tiene tope de 3,8 MB.
- **Plan gratis:**
  - 3 canales y 10 posteos en cola por canal;
  - 1 clave de API (publish.buffer.com/settings/api);
  - GraphQL en `https://api.buffer.com` con `Authorization: Bearer`;
  - límites: 150 pedidos cada 15 min, 600 por día y 1.000 por canal cada 30 días (hasta 3.000 por cuenta). El motor usa unos pocos por video.
- **Video:** Buffer no recibe archivos, solo una URL pública. Pasale el `media_url` del Reel que acaba de salir en Instagram: anda. De respaldo, subilo a WordPress y borralo cuando la red lo publique.
- **Crear el posteo** (`createPost`):
  - `channelId`, `text`, `schedulingType: automatic`, `mode: shareNow` y `assets: [{ video: { url } }]`;
  - YouTube exige `metadata: { youtube: { title, categoryId } }` (título de hasta 100 caracteres, categoría 22 = Gente y blogs) y conviene `madeForKids: false`;
  - TikTok acepta 5 hashtags como máximo y 2.200 caracteres, y no puede usar música de TikTok en automático.
- **Seguimiento:** guardá los ids y, en cada vuelta, consultá `post(input: { id }) { status externalLink error { message } }`. Cuando dice `sent`, mandá el link por Telegram; con `error`, el aviso.
- **Prueba sin publicar:** `saveToDraft: true` con `schedulingType: notification`, por si Buffer ignorara el borrador. Después `deletePost` y revisá en Buffer que Queue y Drafts estén en 0.
- **Cuenta y clave:** con correo y contraseña alcanza (así no queda atada a otra cuenta de Google). Buffer pide confirmar el correo antes de dar la clave de API. Si el botón de copiar de Buffer no anda en un navegador embebido (sin portapapeles), que el dueño la copie desde su navegador de siempre. UNAUTHENTICATED en la prueba = clave mal pegada o incompleta.
- **Conectar canales:**
  - **TikTok:** antes, abrí tiktok.com con la cuenta correcta. Si Buffer muestra un QR, se escanea con la app de TikTok con la cuenta del negocio ya elegida en la app: si está la personal, conecta esa. Después de autorizar, tocá **Finish Connection** en Buffer: si no, queda sin conectar.
  - **YouTube:** entrá con la cuenta de Google **propietaria** del canal; un administrador de cuenta de marca no alcanza. Elegí el canal en la pantalla "Selecciona tu cuenta o una cuenta de marca".
    - Si en YouTube ves "Suscrito/a" en vez de "Personalizar canal", esa cuenta no es la dueña.
    - Antes de Finish Connection, revisá el nombre en "Confirm your Account": es muy fácil conectar el canal personal por error.
  - **En el motor:** YouTube se usa solo si el `.env` dice qué canal (`BUFFER_YOUTUBE`), aunque haya uno solo. Si hay varias cuentas de una misma red, no adivines: avisá y no la uses.
  - **Sacar un canal:** Settings → Channels → ⋮ → Disconnect Channel, y escribir "disconnect".

## Voz en off (opcional): VoxCPM2 en la PC del dueño
- **Qué es:** una frase por pantalla, con los mismos datos que se leen, dicha con la voz del dueño. La arma **VoxCPM2** (OpenBMB, Apache-2.0, 30 idiomas con castellano, salida a 48 kHz) en la PC: gratis y sin mandar nada afuera. VoxCPM 0.5B y 1.5 hablan solo chino e inglés: no sirven.
- **Dos motores con el mismo modelo** (`sistema/voz/`):
  - **liviana (experimental, todavía sin probar con el modelo real; `voz-evaluar` lo avisa):** VoxCPM2 en GGUF (BaseLM Q8_0 de 1,73 GB + Acoustic F16 de 1,83 GB, de Hugging Face) con `voxcpm2-cli` de llama.cpp-omni (tc-mb, MIT), compilado en la PC (`cmake` y `build-essential`, con sudo del dueño). Sin PyTorch. Para compus de 8 GB o más. Su memoria y su velocidad en procesador se miden con `npm run voz-medir`.
  - **completa:** el paquete `voxcpm` con PyTorch. Medido en una PC de 16 GB sin placa de video: unos 11 GB de memoria, 28 s para cargar el modelo y unos 20 s por cada segundo de voz (3 frases, unos 3 min). Con placa NVIDIA de 8 GB o más es rápida.
- **Antes de instalar:** `npm run voz-evaluar` (memoria, procesador y AVX2, placa NVIDIA, disco y herramientas). Recomienda un motor o dice que no alcanza, sin tocar nada. Después, `voz-instalar`, `voz-preparar` y `voz-medir`, que dice si la banca de verdad (hasta 12 min por video) y ajusta memoria, tope, tiempo y horario.
- **La voz del dueño:** una grabación de unos 15 s leyendo un texto fijo (así no hace falta transcribirla). Solo su voz o la de alguien que le dio permiso: clonar a otra persona sin permiso no está permitido (en Argentina, art. 53 del Código Civil y Comercial), y TikTok no acepta la voz de un particular sin su consentimiento. Una licencia de la grabación no alcanza: hace falta el permiso de la persona.
- **Frases:** las escribe la misma IA de los textos y pasan su control: cada número tiene que estar en su pantalla, de 6 a 12 palabras y hasta 75 letras dichas, con los números como se dicen (unos 4,2 s), voseo, sin teléfonos, webs, hashtags, "!" ni preguntas (la voz clonada las dice como afirmaciones), con todas las tildes aunque el producto venga sin ellas, y WhatsApp solo si el video lo muestra. Si una frase sigue larga después de pedirle que la acorte, esa sola sale del texto de su pantalla. Si fallan por otra regla, escribe un modelo de otra familia, y si tampoco, salen de los textos de las pantallas. Leídas tal cual suenan robóticas: conviene que digan lo mismo con otras palabras.
- **Memoria:** el motor mira la memoria libre antes de llamar a la voz. Si no alcanza, el video espera la vuelta siguiente (o sale sin voz si es para hoy). La voz corre con tope (`systemd-run --user --scope -p MemoryMax=…`): si se pasa, se corta solo la voz. El tope cuenta también la caché del archivo del modelo, que el kernel libera sola.
- **Horario:** con poca memoria, de madrugada (`VOZ_HORARIO=1-6`); de día solo salen los urgentes. La PC tiene que quedar prendida. Opcional (`VOZ_CERRAR_CHROME`), en ese horario y con la compu sin usar, el motor cierra el navegador con SIGTERM solo al proceso principal, como al apagar la compu. Ojo: los procesos hijos de Chrome reescriben su línea de comandos (en `/proc/<pid>/cmdline` quedan como un solo texto con espacios), así que se los reconoce por el proceso padre.
- **Aviso de IA:** Instagram (Meta) pide etiquetar un reel narrado con una voz realista hecha con IA, y puede penalizar si no; TikTok pide etiquetar el audio realista hecho con IA, con su etiqueta o con un texto, marca de agua o sticker propio; YouTube no pide declarar la clonación de la propia voz para narrar (sí la de otra persona o lo que parezca real y no lo es). El sistema pone "Voz generada con IA" en el video (cajas: vertical contra el borde izquierdo, x≈71 e y≈1215, leído de abajo hacia arriba; clásico: abajo y centrado, en y=1342, porque sus textos van a la izquierda) y en el posteo, y la marca oficial: `is_ai_generated=true` en el contenedor de Instagram y `metadata.tiktok.isAiGenerated` / `metadata.youtube.isAiGenerated` en Buffer. Si una red rechaza la marca, se publica sin ella (el aviso queda en el video y el texto) y se anota.
- **Hacer ahora (desde Telegram):** cuando un video queda en "Espera la voz", el motor manda un aviso con el botón **Hacer ahora** (uno por video y por día; se le saca el botón cuando el video sale). **/hacer** está en el menú del bot (`setMyCommands`). Al tocarlo:
  1. El motor mira `MemAvailable`: si no llega a `VOZ_MEMORIA_MIN_MB`, contesta cuánto falta (y si el navegador está abierto) y no pide nada.
  2. Si alcanza, marca la marca como "pedida" por 10 min y le manda al webhook de las respuestas de n8n `{ fecha, estado: "rehacer" }` del que espera: la rama de Rehacer ya arranca planificar y generar, así que el flujo no cambia.
  3. Esa vuelta de `/planificar` ignora `VOZ_HORARIO` (una sola vez) y elige **un** video, primero el pedido. Si en 3 min no llega la vuelta, avisa que n8n no arrancó.
  4. Cuando ese video sale, el motor espera 60 s (`VOZ_AHORA_PAUSA_S`, para que n8n lo guarde) y pide la vuelta del siguiente, hasta que no queda ninguno (avisa "Listo"), falta memoria (lo dice, con el botón para seguir) o falla uno. De a uno porque n8n guarda la planilla al final de cada vuelta: con dos videos en la misma vuelta, aprobar el primero antes de que termine el segundo quedaría pisado.
  - Los que esperan salen de cada vuelta de n8n (los días agendados sin video) y quedan en `datos/espera-voz.json` de cada marca. Antes de la primera vuelta después de instalar no hay lista, y /hacer lo dice.
  - Rehacer de día (no urgente) queda para la noche, con el botón **Rehacerlo ahora** al lado.
- **Audio:** cada frase arranca con su pantalla (0,3 / 5,3 / 10,3 s) y puede durar 4,6 / 4,6 / 4,5 s, con hasta un 20 % más de velocidad; si no entra, el video sale sin voz. La música baja unos 10 dB mientras habla la voz y todo queda en -16 LUFS (dos pasadas). El MP4 lleva el comentario del aviso de IA: así sabe el motor, al publicar, qué video tiene voz.

## Seguridad y operación
- **Archivos:** `.env` con permisos 600. Los tokens no van a logs, informes ni chats.
- **Claves temporales** (por ejemplo, la API de n8n para importar el flujo): se crean para la tarea y se revocan al terminar.
- **Antes de cada actualización:** respaldo con `tar` (sin node_modules ni videos). Nunca `docker compose down -v`, porque borra los volúmenes.
- **Actualizaciones:** paquete acumulativo con todo el motor, sin `.env` ni datos. Probalo contra servidores falsos de Meta y Buffer, y buscá secretos antes de comprimir.
- **Chequeo** (`npm run chequeo`): revisa Node, ffmpeg, HyperFrames, Gemini, Telegram, n8n, Instagram (cuenta y cupo), Buffer (canales) y las plantillas de textos.

## Contenido: lo aprendido
- **Ritmo:** 3 pantallas de 5 s se leen bien; 5 de 3 s pasan demasiado rápido.
- **Formato:** en YouTube, los Shorts con un personaje animado hecho con IA (la bolsa con cara) tuvieron unas 5 veces más vistas que los otros.
- **Videos largos de YouTube:** que respondan búsquedas reales (las preguntas que llegan por WhatsApp). Conviene mezclar: la IA hace el guion, el título y los gráficos, y el equipo filma en el lugar.
  - Medí consultas, no vistas: link de WhatsApp con texto precargado por video.
  - Se suben y programan a mano en YouTube Studio, que es gratis.
- **IA en YouTube:** no está prohibida, pero se castiga lo masivo y repetitivo ("inauthentic content"). La voz sintética realista que imita a una persona hay que declararla (el motor lo hace solo: ver "Voz en off").
