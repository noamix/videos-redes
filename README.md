# videos-redes

Plugin para Claude que arma y mantiene un sistema **gratis** de videos diarios para las redes de un negocio: cada día hace un video corto de un producto con las fotos de tu web, te lo manda a Telegram para que lo apruebes y, a la hora que elegiste, lo publica solo en Instagram, TikTok y YouTube Shorts.

Trae el **motor ya programado y probado** (`sistema/`): Claude lo instala y lo configura con los datos de tu negocio; no lo programa de cero.

**Las pruebas son siempre sin publicar, las claves no pasan por el chat y Claude no publica por su cuenta:** lo que sale, sale porque lo aprobaste vos.

## Qué hace

1. **Elige el producto:** cada día toma uno del catálogo (una planilla de Google) y rota por líneas de producto.
2. **Arma el video:** vertical de 15 s, en 3 pantallas de 5 s, con fotos del producto, textos y los colores de tu marca. Hay dos estilos: "cajas" (con precio, WhatsApp y beneficios) y "clásico". Opcional: **voz en off con tu propia voz**, armada en tu compu (ver abajo).
3. **Pide aprobación** por Telegram, con los botones **Aprobar / Rehacer**.
4. **Publica** a la hora elegida en Instagram y, por Buffer, en TikTok y YouTube Shorts.
5. **Avisa:** te manda los links por Telegram, o un aviso si algo falló.

**Una o varias marcas:** el mismo sistema maneja varias marcas, cada una con su catálogo, su estilo, su planilla y sus cuentas de Instagram, TikTok y YouTube. Al sumar una, Claude te pregunta qué usa de la que ya tenés (Buffer, el chat de Telegram, la credencial de Google, Gemini, tu voz) y qué va aparte. Un **panel** muestra cada marca, sus cuentas y lo que le falta, en tu PC o al costado del chat en claude.ai.

Usa HyperFrames (HTML + GSAP a MP4) en tu PC, VoxCPM2 para la voz en off (opcional, en tu PC), Gemini gratis para los textos (si se satura, otros modelos gratis con la misma clave, y plantillas sin IA de último respaldo), n8n en Docker como reloj, Instagram por Facebook Login for Business y Buffer gratis para TikTok y YouTube Shorts. **Costo mensual: $0.** Lo único pago es Claude, para armarlo.

## Comandos

En la app, los comandos llevan el nombre del plugin adelante: escribí `/videos-redes:armar`, no `/armar`. También podés pedir todo con tus palabras.

| Comando | Para qué |
|---|---|
| `/videos-redes:armar` | Armar el sistema paso a paso: instala el motor, pregunta los datos del negocio, te muestra un video de prueba y conecta la planilla, Telegram, n8n y las redes. Si lo cortás, sigue donde quedó. |
| `/videos-redes:chequeo` | Revisar que todo ande sin publicar y arreglar lo que falle: token de Instagram vencido, canal de Buffer desconectado, el motor o n8n parados. |
| `/videos-redes:ayuda` | Uso diario, qué significa cada estado y cada aviso, y cambios: hora, estilo, colores, WhatsApp, pausar, la voz en off. |
| `/videos-redes:panel` | El panel de marcas y cuentas: qué está conectado, qué está en pausa y qué le falta a cada marca, con botones para pedírselo a Claude. |

Para sumar otra marca, `/videos-redes:armar` o pedíselo con tus palabras ("quiero sumar otra marca").

Además, la skill `automatizacion-videos-redes` responde cualquier duda sobre una pieza del sistema y sabe las trampas de Meta, Buffer, TikTok y YouTube.

## Instalación

1. **Sumá el plugin a Claude desde GitHub.** Usá solo esta dirección: una copia (fork) puede traer cambios que nadie revisó.
   - **En Claude Desktop** (https://claude.ai/download): en el menú de la app, no en el chat, andá a **Plugins › Agregar › Agregar marketplace › Agregar desde un repositorio** (en inglés: *Customize → Plugins → Add marketplace*), pegá `noamix/videos-redes` (o `https://github.com/noamix/videos-redes`), tocá **Sincronizar** e instalá **videos-redes**. Para recibir una versión nueva: **Plugins › Agregar › Administrar marketplaces**, menú **⋯** de **videos-redes** → **Buscar actualizaciones** (en inglés, *Check for updates*). Hacelo a mano: en un marketplace agregado desde la app, la sincronización automática no se dispara sola.
   - **En Claude Code:**
     ```
     /plugin marketplace add noamix/videos-redes
     /plugin install videos-redes@videos-redes
     ```
     Claude Code no actualiza solo los marketplaces que no son de Anthropic: activá **Enable auto-update** en `/plugin` → **Marketplaces**, o actualizalo a mano con `claude plugin marketplace update videos-redes` y `claude plugin update videos-redes@videos-redes`, y reiniciá Claude Code.
   - Si alguien te pasó el archivo `videos-redes.plugin`, también lo podés subir con **Plugins › Agregar › Subir plugin**, pero así no se actualiza: conviene sumarlo desde GitHub.
   - Si ya tenías la skill suelta `automatizacion-videos-redes`, sacala: el plugin ya la trae.
2. **Instalá en Chrome la extensión Claude in Chrome.** Con eso Claude hace solo los trámites en las páginas: Meta, Buffer, Telegram Web, n8n y Google.
3. **Abrí Claude Code en la PC que va a quedar prendida**, que es donde corre todo, y escribí `/videos-redes:armar`.
4. Vos solo vas a tener que iniciar sesión, aprobar autorizaciones, cargar las claves en una terminal y decir "sí" cuando te lo pida.

Lo que hace falta (programas, servicios y cuentas, con sus links) está en [RECURSOS.md](RECURSOS.md). El uso diario, en el [manual](MANUAL.md).

## El motor

`sistema/` es el programa que queda corriendo en tu PC (en `~/videos-redes`): el servicio que arma y publica los videos, las dos plantillas del video, el flujo de n8n, la planilla modelo, el instalador para Linux y sus pruebas. Todo lo de tu negocio va en `config/negocio.json` (marca, web, hora, estilo, colores, WhatsApp, reglas de los textos, pausa) y se puede cambiar sin reiniciar nada. Cada otra marca va en `marcas/<nombre>/`, con sus datos y lo suyo del `.env`; un motor, un bot y un n8n para todas. Detalle en [sistema/README.md](sistema/README.md).

## Voz en off (opcional)

El video puede decir con **tu voz** lo mismo que cada pantalla. La arma **VoxCPM2** (OpenBMB, Apache-2.0) en tu compu: gratis y sin mandar tu voz a ningún lado.

- **Antes de instalar nada, `npm run voz-evaluar` dice si tu compu la banca** (memoria, procesador, placa de video y disco) y cuál conviene:
  - **liviana (experimental):** el mismo modelo comprimido (GGUF, unos 3,6 GB) con llama.cpp-omni, sin PyTorch. Para compus comunes, desde 8 GB de memoria. Se compila en la compu. Todavía no se probó con el modelo real: si falla, los videos siguen saliendo sin voz.
  - **completa:** el modelo original con PyTorch. Para compus con placa NVIDIA de 8 GB o más (en procesador usa unos 11 GB y es lenta).
- **Cuando vos quieras:** si quedaron videos esperando la voz porque faltaba memoria, cerrás los programas y tocás **Hacer ahora** en Telegram (o le mandás **/hacer** al bot): se arman en ese momento, con voz, de a uno.
- Después, `npm run voz-medir` hace la prueba de verdad: arma la voz de un video, mide cuánto tarda y cuánta memoria usa, y deja todo ajustado para tu compu. Si no la banca, los videos siguen saliendo sin voz.
- **Solo tu voz** (una grabación de 15 segundos con el celular) o la de alguien que te dio permiso.
- El video y el posteo dicen **"Voz generada con IA"** (en el video, un cartel chico que no tapa el producto ni los botones de las apps) y se publica con la marca de IA de cada red. Instagram y TikTok piden declarar las voces realistas hechas con IA; YouTube no lo pide si es tu propia voz clonada, pero la marca no te baja el alcance.

Se suma con el paso 9 de `/videos-redes:armar` o pidiéndole a Claude "quiero sumar la voz en off". Detalle en [sistema/README.md](sistema/README.md#voz-en-off-opcional).

## Seguridad

- **Varias marcas, sin mezclar cuentas:** el Instagram, los canales, la planilla y el webhook de una marca nunca pasan a otra; si a una marca le falta algo, esa parte queda sin configurar y nunca publica en las cuentas de otra. El chequeo avisa si dos marcas comparten planilla, webhook o cuenta.
- **Claves:** viven solo en un archivo `.env` de la PC, con permisos 600. Las cargás vos en una terminal con `npm run cargar-clave -- NOMBRE`, que no las muestra. Claude no las pide, no las ve y no las escribe en informes.
- **Pruebas sin publicar:** videos de prueba que te llegan marcados a Telegram, contenedores de Meta que no se publican y borradores de Buffer que se borran.
- **Bloqueos automáticos** (`hooks/guardia.py`, en Claude Code y en la app de Claude): antes de cada comando o archivo frenan mostrar, traer o pisar el `.env` (también el de cada marca), los flujos de n8n (llevan la clave del motor) y los respaldos; escribir una clave en un comando; borrar los volúmenes de Docker donde n8n guarda el flujo y las credenciales, que Claude corra los comandos que publican y que traiga a su espacio la grabación de tu voz. Solo actúan sobre la carpeta del sistema. Necesitan Python 3 (viene con Linux y Mac). Miran solo el comando o el archivo de ese momento y no mandan nada a ningún lado.
- **Respaldo** antes de cada cambio grande, en la misma PC.

## Componentes

- `skills/automatizacion-videos-redes/`: el conocimiento (qué hace, reglas, arquitectura, Instagram por Facebook Login for Business, Buffer para TikTok y YouTube Shorts, seguridad y lo aprendido sobre contenido) y `references/en-la-pc.md` (carpeta, comandos, claves y archivos).
- `skills/armar`, `chequeo`, `ayuda` y `panel`: los flujos de trabajo.
- `sistema/`: el motor, con sus pruebas (`npm run pruebas`).
- `MANUAL.md`: el manual de uso diario.
- `RECURSOS.md`: programas, servicios, cuentas, costo y tiempo.
- `hooks/`: los bloqueos automáticos y sus pruebas (`python3 hooks/pruebas_guardia.py`).
- `AVISOS-DE-TERCEROS.md`: los programas de terceros que se instalan y sus licencias.

## Probado con

El sistema original corre desde noviembre de 2026 en una pyme argentina (Ubuntu, n8n 2.31.6, HyperFrames 0.9.41, Gemini gratis, Meta y Buffer Free). El motor genérico de este plugin pasa 185 pruebas contra servidores falsos de Meta, Buffer, Telegram, Gemini y n8n (con la voz simulada y dos marcas a la vez, cada una con su Instagram, su Buffer y su planilla), y arma videos reales de los dos estilos; los bloqueos tienen 180 pruebas; el instalador se probó en una carpeta nueva. La voz en off con VoxCPM2 completa (PyTorch) anda desde noviembre de 2026 en esa pyme, con otro instalador. Los instaladores de este plugin y la voz liviana tienen 26 pruebas sin modelo (`npm run pruebas-voz`), pero **todavía no se probaron con el modelo real en una PC**. El motor de este plugin (2.2) quedó conectado en diciembre de 2026 a las cuentas reales de una segunda marca de esa pyme, en una instalación aparte (chequeo y pruebas sin publicar bien). Falta probar un armado completo en una PC nueva, y varias marcas en un mismo sistema con cuentas reales. Windows y Mac: sin probar.

## Versión

0.5.4. Cambios en [CHANGELOG.md](CHANGELOG.md).

## Licencia

GNU Affero General Public License, versión 3 ([LICENSE](LICENSE)): podés usarlo, cambiarlo y compartirlo; si distribuís una versión cambiada, tiene que ir con la misma licencia y con su código. Los programas de terceros que se instalan aparte tienen sus licencias: [AVISOS-DE-TERCEROS.md](AVISOS-DE-TERCEROS.md).
