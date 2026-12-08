# Cambios

## 0.5.6 (2026-12-08)

**La voz respeta las tildes y no hace preguntas que no puede entonar:**

- La voz clonada dice las preguntas como si fueran afirmaciones: "¿Querés que recuerden tu marca?" sonaba plano. El pedido a la IA dice que la voz va sin preguntas, afirmando ("Hacé que recuerden tu marca."). Si igual pregunta, se le pide una vez que afirme; si la versión nueva no pasa el control, quedan las frases que preguntaban.
- La voz lee lo que está escrito: si el producto viene sin tilde ("manija ovalo"), lo dice mal. Los pedidos de los textos y de la voz piden escribir todas las tildes aunque el producto venga sin ellas.
- 192 pruebas del motor (4 nuevas).

## 0.5.5 (2026-12-07)

**Las frases de la IA para la voz pasan el control mucho más seguido:**

- El control pedía que cada frase dicha midiera hasta 62 letras, contando los números como se dicen ("$12.750" son 36 letras). Con precio, la mitad de las frases normales no pasaban, y la voz salía con los textos de las pantallas.
- Ahora el tope es de 75 letras dichas (unos 4,2 s; si una toma sale más lenta, se acelera hasta un 20 %) y 12 palabras. El pedido a la IA explica cómo se cuentan los números, y cuando una frase no pasa le dice cuánto mide.
- Si después de pedirle que la acorte una frase sigue larga, esa sola sale del texto de su pantalla y las otras quedan como las escribió la IA. El aviso de Telegram dice cuál.
- 188 pruebas del motor (3 nuevas).

## 0.5.4 (2026-12-01)

**La voz se escucha y la música queda de fondo:**

- La música entraba a la mitad de su volumen, sin importar qué tan fuerte viniera grabado el tema, y la voz salía como la dejaba el programa de voz. Con temas grabados fuertes y una voz bajita, la música tapaba la voz.
- Ahora, antes de mezclar, se miden las dos: la voz se lleva a -16 LUFS y la música a 12 dB debajo de la voz (`MUSICA_BAJO_VOZ_DB`, de 0 a 30: más alto, música más baja). Mientras habla la voz, la música baja todavía más, como antes. Cada tema se mide una sola vez.
- Si no se puede medir, mezcla como antes. El registro del motor dice cuánto subió la voz y cuánto bajó la música.
- 185 pruebas del motor (3 nuevas).

## 0.5.3 (2026-12-01)

**La voz ya no sale tipo telegrama:**

- Con Gemini 3.5 Flash sin cupo, Flash-Lite escribía la voz en frases cortitas y sin punto final («Armá melamina sin ayuda», «Llevate el kit por $8.700»), y se escapaba el tuteo en los textos («Arma tus muebles», «trabajas»).
- **Voz:** frases completas, con verbo, como las diría un vendedor, de 6 a 10 palabras y con punto final (sin él, la voz termina en el aire). El pedido trae un ejemplo de qué sí y qué no. Las de menos de 6 palabras o con títulos («Precio:») no pasan el control.
- **Si un modelo no cumple las reglas dos veces** (textos o voz), los escribe uno de otra familia, desde cero, antes de ir a las plantillas. El aviso dice cuál y por qué.
- **Reserva:** primero Gemma 4 31B, que piensa antes de escribir; después Gemini 3.5 Flash-Lite (al que ahora se le pide que piense, `thinkingLevel: medium`), Gemma 4 26B y 3.1 Flash-Lite. Si un modelo no acepta el pedido de pensar, va sin eso.
- **Voseo:** el control atrapa más formas de tú (trabajas, usas, llevas, pídelo, llévate, escríbenos…) y los pedidos piden el voseo con sus tildes (armá, llevate, trabajás).
- **Voz sin IA:** el cierre va con coma («Pedilo hoy, escribinos por WhatsApp»), que suena menos cortado.
- 182 pruebas del motor (6 nuevas).

## 0.5.2 (2026-12-01)

**Si Gemini se satura, escribe otro modelo gratis:**

- Antes, los modelos de reserva solo se usaban si el configurado no existía. Con Gemini saturado (503, "high demand") o sin cupo (429), los textos y la voz salían de las plantillas.
- Ahora, después de un reintento corto, se prueban en orden **Gemini 3.5 Flash-Lite, 3.1 Flash-Lite, Gemma 4 31B y Gemma 4 26B**. Todos son gratis con la misma clave y cada uno tiene su propio cupo; Gemma corre aparte de Gemini, así que suele andar cuando Gemini está saturado.
- El modelo saturado pasa al final de la lista por 10 minutos, así los videos siguientes no pierden tiempo con él. Las plantillas quedan para cuando no anda ninguno, sin conexión, o después de 4 minutos probando.
- El aviso de Telegram dice qué modelo escribió y por qué ("Textos con gemini-3.5-flash-lite: gemini-3.5-flash estaba saturado"). Si fallan todos, el aviso es corto y en castellano.
- Si un modelo (como algunos Gemma) no acepta las instrucciones aparte o el modo JSON, se las manda al principio del pedido. Lo que el modelo piensa antes de responder no se usa.
- `GEMINI_RESPALDO` en el `.env` (separado por comas) cambia la lista. El chequeo completo muestra la reserva y ya no pide cambiar `GEMINI_MODELO` cuando el modelo solo estaba saturado.
- **Voz sin IA:** con el precio en pantalla, decía «Precio: $4.800, a $4.800». Ahora lo dice una sola vez, al final ("Pack de 6 unidades, a $4.800").
- 176 pruebas del motor (12 nuevas).

## 0.5.1 (2026-12-01)

**Hacer ahora, de a uno y hasta el final:**

- Un toque arma todos los videos que esperan la voz, de a uno: cada vuelta de n8n arma uno y lo guarda, y un minuto después (`VOZ_AHORA_PAUSA_S`) se pide el siguiente, sin tocar nada más. Avisa al empezar y al terminar ("Listo"). Si en el medio deja de alcanzar la memoria o falla uno, para y lo dice (con el botón para seguir).
- De a uno a propósito: n8n guarda la planilla al terminar cada vuelta, y con dos videos en la misma vuelta, aprobar el primero en Telegram antes de que saliera el segundo quedaba pisado por ese guardado.
- 164 pruebas del motor (3 nuevas de la cadena) y la de render de punta a punta ahora también comprueba que se pide el siguiente.

## 0.5.0 (2026-12-01)

**Hacer ahora:** el dueño decide cuándo se arma la voz.

- Cuando un video queda esperando la voz por falta de memoria, llega un aviso a Telegram con el botón **Hacer ahora** (uno por video y por día; cuando el video sale, el botón se va). Además, **/hacer** queda en el menú del bot.
- Al tocarlo, el motor mira la memoria. Si alcanza, arma en ese momento, con voz y fuera del horario de la voz, los videos que esperan (hasta `MAX_POR_CORRIDA` por vez) y avisa cuáles. Si no alcanza, dice cuánto falta y si el navegador está abierto, y no hace nada.
- Rehacer de día un video que no es de hoy sigue quedando para la noche, pero con el botón **Rehacerlo ahora** al lado.
- No cambia el flujo de n8n: el pedido entra por el webhook de las respuestas, como Rehacer, y esa vuelta de `/planificar` ignora `VOZ_HORARIO` una sola vez. Si n8n no arranca la vuelta en 3 minutos, el bot lo avisa.
- Los videos que esperan salen de cada vuelta de n8n y quedan en `datos/espera-voz.json` de cada marca.
- 161 pruebas del motor (15 nuevas: la lista, la vuelta pedida, los botones, /hacer desde otro chat, sin memoria, sin voz y el aviso) y una de render de punta a punta (el video que esperaba sale con voz y el aviso pierde el botón).

## 0.4.1 (2026-12-01)

Lo aprendido al sumar una segunda marca con cuentas reales (Instagram, TikTok y YouTube nuevos, con su Buffer):

- **Telegram:** `cargar-clave` no guarda un token de bot pegado como `TELEGRAM_CHAT_ID` (ni un chat que no sean dígitos, ni un token sin la forma de @BotFather) y no lo muestra. El chequeo avisa si en el número del chat quedó un token, también sin mostrarlo, y recuerda cambiarlo con `/revoke` si quedó a la vista.
- **Aviso "Voz generada con IA" en el video:** en el estilo cajas, vertical contra el borde izquierdo, leído de abajo hacia arriba; en el clásico, abajo y centrado (sus textos van a la izquierda). Los dos, más grandes y fuera de lo que tapan las apps (pestañas y buscador arriba; nombre, texto y audio abajo).
- **Panel de marcas:** cada cuenta abre su perfil de Instagram, TikTok o YouTube, la web de la ficha es un enlace y cada marca tiene un botón "Ir al sitio". Todo se abre en otra pestaña.
- **Voz liviana marcada como experimental** (todavía no se probó con el modelo real): lo dicen la documentación y `npm run voz-evaluar`.
- **`/videos-redes:armar`:** Instagram unido a su página desde la app del celular (Editar perfil → Página o "Facebook" → Conectar; una página por Instagram) y qué hacer con el "HTTP ERROR 429" de Instagram web; Buffer con correo y contraseña, el correo confirmado antes de la clave, el botón de copiar que no anda en un navegador embebido y UNAUTHENTICATED; TikTok por QR con la cuenta del negocio elegida en la app; `BUFFER_YOUTUBE` obligatorio aunque haya un solo canal.
- **Pruebas:** 146 del motor (6 nuevas: el chat y el token de Telegram en `cargar-clave` y en el chequeo, y los enlaces del panel); el render con voz ahora prueba los dos estilos; la voz simulada de las pruebas ya no sale demasiado corta con algunas semillas.

## 0.4.0 (2026-11-30)

Varias marcas en un mismo sistema, cada una con sus cuentas, y un panel para verlas:

- **Marcas:** la carpeta del sistema es la marca principal; cada otra marca va en `marcas/<nombre>/`, con su `negocio.json`, su `.env` (600), sus líneas, sus frases sin IA, su música, sus fotos y sus videos. Un motor, un bot de Telegram, un n8n y una voz para todas. Los videos se arman de a uno aunque sean de marcas distintas, así la voz no se pisa.
- **Qué comparte cada marca, a elección:** al crearla (`npm run marca -- nueva <nombre>`) se pregunta qué usa de la principal y qué va aparte: Buffer, el chat de Telegram, la credencial de Google de n8n, Gemini y la voz (`COMPARTE`). Sin la respuesta, el comando no la crea. Lo de cada marca (Instagram, canales de Buffer, planilla, webhook, WordPress) nunca se hereda, y lo del motor (puerto, clave, bot, la voz de la compu) es siempre de la principal: `cargar-clave` lo manda ahí aunque se pida con `--marca`.
- **Comandos con `--marca <nombre>`:** `chequeo`, `prueba`, `cargar-clave`, `ig-conectar`, `ig-probar`, `redes-probar` y `n8n`. `npm run marca -- --lista` muestra cada marca, sin claves.
- **n8n:** un flujo por marca (`n8n/flujo-<nombre>.json`), con su planilla, su webhook (`videos-redes-respuesta-<nombre>`) y el encabezado `x-motor-marca`, corrido a los 30 minutos de cada hora (`N8N_MINUTO`). `npm run n8n` no lo arma si dos marcas usan la misma planilla o el mismo webhook.
- **Telegram:** con varias marcas, cada mensaje empieza con el nombre de la suya y cada botón lleva la marca, así la respuesta va a la planilla correcta (también si n8n estaba caído y se reintenta después).
- **Buffer:** cada marca con su cuenta o la misma; si dos marcas comparten la cuenta, ningún canal se adivina (cada una carga el suyo por nombre). El plan gratis tiene 3 canales por cuenta.
- **Instagram:** la misma app de Meta y el mismo usuario de Facebook sirven para varias marcas; `ig-conectar -- --marca <nombre>` elige la cuenta de esa marca y avisa si otra marca ya publica ahí.
- **Chequeo:** revisa lo común (la PC, el motor, el bot, n8n), después cada marca y al final que ninguna pise a otra (misma planilla, webhook, Instagram o canal). Avisa si el motor andando no conoce una marca nueva.
- **Panel de marcas** (`npm run panel`, skill `/videos-redes:panel`): una página con cada marca, sus cuentas, qué comparte, si está en pausa y qué le falta, con botones que le piden cada cosa a Claude. Queda como `panel.html` en la PC y, en claude.ai, al costado del chat (`--modo claude`). Sin claves.
- **Bloqueos:** también el `.env` de cada marca, los flujos `n8n/flujo-<nombre>.json` y las búsquedas en `marcas/`.
- **Otros:** el registro marca las líneas de cada marca (`[mitienda] …`); el respaldo guarda las marcas sin sus videos; `/videos-redes:armar` suma "Sumar otra marca" y, si ya hay otro sistema de videos en la PC, avisa que no pueden compartir el bot (bot nuevo, otro puerto y otro minuto).
- 140 pruebas del motor (50 nuevas: dos marcas a la vez con su Instagram, su Buffer, su planilla y su flujo, los botones de Telegram, lo que no se hereda, el chequeo y el panel) y 2 de render de dos marcas el mismo día; 180 de los bloqueos (36 nuevas).

## 0.3.0 (2026-11-25)

Voz en off con la voz del dueño, armada en su compu con VoxCPM2 (opcional), y lo que se aprendió al sumarla al sistema original (v1.6.1):

- **¿La banca?** `npm run voz-evaluar` revisa memoria, procesador (y AVX2), placa NVIDIA, disco y herramientas **antes de instalar nada**, y recomienda un motor o dice que no alcanza. Después de instalar, `npm run voz-medir` hace la prueba de verdad (3 frases como las de un video, con tope de memoria) y deja en el `.env` la memoria, el tope, el tiempo y el horario para esa compu.
- **Dos motores con el mismo modelo** (`sistema/voz/`): **liviana**, VoxCPM2 en GGUF con `voxcpm2-cli` de llama.cpp-omni (versión fija, se compila en la compu, sin PyTorch), para compus desde 8 GB; y **completa**, VoxCPM2 con PyTorch, para placa NVIDIA o mucha memoria. `voz-instalar` no usa sudo: si falta algo, muestra el `apt install`. La descarga se reanuda si se corta, se revisa con el sha256 de Hugging Face y se controla el formato del GGUF.
- **Tu voz:** `npm run voz-preparar` arma la voz con una grabación de 15 s leyendo un texto fijo (sin transcribir nada). Pide confirmar que es tu voz o que tenés permiso. La grabación no sale de la compu (bloqueo nuevo).
- **En el video:** una frase por pantalla con los mismos datos (control de números, largo, voseo, palabras prohibidas y WhatsApp), escrita por la IA de los textos o, si falla, con los textos de las pantallas; números, precios y medidas en palabras y `voz/pronunciacion.txt`. Cada frase entra con su pantalla, la música baja mientras habla la voz y todo queda en -16 LUFS.
- **Memoria y horario:** la voz corre con tope (`systemd-run`); si falta memoria, el video espera la vuelta siguiente (o sale sin voz si es para hoy). Con `VOZ_HORARIO`, la voz se arma en esas horas (también puede cruzar la medianoche) y n8n corre en ese horario; de día solo salen los urgentes y Rehacer queda para el horario de la voz. Opcional, `VOZ_CERRAR_CHROME`: en el horario de la voz y con la compu sin usar, cierra el navegador (Chrome, Chromium, Brave o Edge) en forma ordenada, solo el proceso principal; `npm run chrome-probar` muestra qué cerraría.
- **Aviso de IA:** "Voz generada con IA" en el video y en el posteo, y la marca oficial de Instagram (`is_ai_generated`) y de TikTok y YouTube por Buffer (`isAiGenerated`); si una red la rechaza, publica sin ella y lo anota. `ig-probar -- --ia` y `redes-probar -- --ia` la prueban sin publicar.
- **Telegram:** de 23 a 7 los mensajes llegan sin sonido (`TELEGRAM_SILENCIO`), el mensaje del video muestra lo que dice la voz y, en redes sin IPv6, ya no falla la conexión (espera de 1 s por intento).
- **Otros:** el chequeo revisa la voz y avisa si la carpeta `musica/` está vacía; `prueba -- --sin-voz`; n8n le espera 30 min a cada video; el respaldo guarda las voces pero no el modelo.
- 90 pruebas del motor (30 nuevas, con la voz simulada, un `/proc` falso de navegador y el rechazo de la marca de IA) y 26 de la voz (`npm run pruebas-voz`: evaluador, descarga con cortes, formato GGUF, texto, contrato del comando y la liviana con un `voxcpm2-cli` falso). La liviana todavía no se probó con el modelo real.

## 0.2.0 (2026-11-23)

El plugin trae el motor ya programado (`sistema/`), sacado del sistema que anda desde noviembre de 2026 en una pyme argentina y generalizado para cualquier negocio:

- **Datos del negocio en `config/negocio.json`:** marca, web, qué vende y a quién, hora, zona horaria, estilo, colores, WhatsApp, logo, rotación, reglas y palabras prohibidas para los textos, producto de prueba y pausa. El motor lo relee solo, sin reiniciar.
- **Dos estilos:** "cajas" (con los colores de la marca, precio, WhatsApp y beneficios) y "clásico" (colores por línea o los de la marca).
- **Rotación** entre las líneas de la planilla sin configurar nada, y **pausa** que frena agendar, generar y publicar.
- **Páginas de producto de cualquier tienda:** además de WooCommerce, lee los datos estándar del producto (schema.org), como los de Tiendanube y Shopify.
- **Claves:** `npm run cargar-clave` (sin mostrarlas; `--valor`, `--generar`, `--ver`, `--borrar` y `--lista`), y `ig-conectar` pide el token sin mostrarlo.
- **n8n:** `docker-compose.yml` con red propia y subred fija; `npm run n8n -- --importar` sube y activa el flujo por la API (el archivo lleva la clave del motor y queda con permisos 600).
- **Instalador para Linux** (`instalar.sh`, con `--prueba`) y desinstalador; si no puede bajar el Chrome de HyperFrames, usa el de la PC.
- **Planilla modelo** (`planilla/videos-redes.xlsx`), `npm run respaldo` y 60 pruebas contra servidores falsos (`npm run pruebas`, `-- --render` arma videos reales).
- `/videos-redes:armar` instala el motor en vez de programarlo; `chequeo`, `ayuda`, el manual y `references/en-la-pc.md` siguen los nombres reales del motor.
- Bloqueos: también el flujo de n8n y las claves escritas en un comando. Se quitó `publicar-ahora`: publicar lo decide el dueño al aprobar.
- `AVISOS-DE-TERCEROS.md` e ícono.

## 0.1.0 (2026-11-23)

Primera versión como plugin, a partir de la skill `automatizacion-videos-redes` y del prompt de armado:

- `/videos-redes:armar`: el prompt de armado hecho comando. Pregunta los datos del negocio, sigue el plan de 8 pasos y retoma donde quedó (`AVANCE.md`).
- `/videos-redes:chequeo`: revisión completa y pruebas sin publicar, con los arreglos frecuentes.
- `/videos-redes:ayuda` y `MANUAL.md`: uso diario, estados, avisos y cambios.
- `RECURSOS.md`: programas, servicios, cuentas, costo, tiempo y lo descartado.
- Convenciones de la PC: carpeta `~/videos-redes`, comandos (`chequeo`, `prueba`, `ig-probar`, `redes-probar`, `respaldo`, `cargar-clave`, `ig-conectar`, `publicar-ahora`) y claves solo en el `.env`.
- Bloqueos automáticos: el `.env` y los respaldos, los volúmenes de n8n y publicar.
- Licencia AGPL-3.0-only, como el taller 3D.
