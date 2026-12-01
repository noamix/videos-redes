---
name: ayuda
description: Explica cómo se usa el sistema de videos diarios todos los días y qué hacer si algo falla, con el manual de uso (aprobar o rehacer en Telegram, la planilla y sus estados, los avisos y los comandos), y hace los cambios que pide el dueño (hora, estilo, colores, WhatsApp, pausar o reanudar, frases, dejar una red, la voz en off). Se usa cuando el usuario pregunta "cómo lo uso", "qué hago todos los días", "qué significa este estado", "qué hago con este aviso", "cómo cambio la hora", "pausá los videos", "manual" o "ayuda con los videos".
---

# /ayuda: uso diario, avisos y cambios

El manual está en `<raíz del plugin>/MANUAL.md` (la raíz es la carpeta que contiene `skills/`). Leerlo y responder lo que el usuario necesita, sin pegarlo entero. Si existe `~/videos-redes/COMO-USARLO.md`, tiene los datos de su negocio (hora, bot y planilla): usar esos.

- **"¿Cómo funciona?" o "¿qué hago todos los días?":** los 5 pasos de "Qué hace solo", en una línea cada uno, y lo que le toca a él: aprobar o rehacer en Telegram.
- **Un estado de la planilla o un aviso de Telegram:** qué significa y qué hacer, con las tablas del manual. Si es una falla, seguir la skill `chequeo`.
- **"Quiero que el video salga ya, con voz" o "no se hizo por falta de memoria":** que cierre el navegador y los programas pesados y toque **Hacer ahora** en el aviso de Telegram, o le mande **/hacer** al bot. Si la memoria no alcanza, el bot le dice cuánto falta. Pasa por n8n como Rehacer: n8n tiene que estar andando.
- **Un cambio** (formatos en `references/en-la-pc.md` de la skill `automatizacion-videos-redes`):
  - Productos: los maneja él en la planilla (`activo` y `mostrar_precio`). Explicarle cómo.
  - Hora, estilo, colores, WhatsApp, logo, reglas de los textos o pausa: `config/negocio.json`. El motor lo toma solo, sin reiniciar.
  - Etiqueta, beneficios, hashtags o reglas de una línea: `config/lineas.json`. Frases sin IA: `config/textos-plantillas.json`, y después `npm run chequeo`.
  - Dejar de publicar en una red: `BUFFER_REDES` con `--valor` (por ejemplo `youtube` para dejar solo YouTube) y reiniciar el motor.
  - **Varias marcas:** cada una tiene sus datos en `marcas/<nombre>/negocio.json` (la principal, en `config/negocio.json`) y sus comandos llevan `--marca <nombre>` (`npm run chequeo -- --marca <nombre>`). Para ver cuáles hay: `npm run marca -- --lista`, o el panel (`/videos-redes:panel`). Sumar otra: `/videos-redes:armar`, "Sumar otra marca". Pausar una sola: `"pausado": true` en su `negocio.json`.
  - Voz en off: para sumarla, el paso 9 de `/videos-redes:armar` (empieza por `npm run voz-evaluar`). Cambiar la voz: grabar de nuevo y `npm run voz-preparar -- archivo --es-mi-voz --reemplazar`. Apagarla: `npm run cargar-clave -- VOZ_MODO --valor no` y reiniciar el motor. Una palabra mal dicha: `voz/pronunciacion.txt`.
  - Siempre: `npm run respaldo` antes, el cambio, una prueba sin publicar (`npm run prueba` si cambió algo del video) y una línea en `AVANCE.md`.
  - Hace falta terminal en la PC del sistema. Si no hay, pedirle que abra Claude Code en esa PC y lo pida ahí.
- **Si quiere el manual a mano:** ofrecer mandarlo como archivo o dejarlo en la carpeta del sistema.

Al nombrar comandos, escribirlos con el prefijo del plugin (`/videos-redes:chequeo`) y recordar que también puede pedir todo con sus palabras. Responder breve y en el idioma del usuario. No prometer lo que el sistema no hace: videos largos (se suben a mano en YouTube Studio), música de TikTok en las publicaciones automáticas, publicar sin su aprobación, voz en off sin el aviso de IA ni con la voz de otra persona sin su permiso.
