# Sistema de videos diarios (motor)

Arma solo un video vertical de 15 s por día (3 pantallas de 5 s) con un producto del catálogo, te lo manda a Telegram para aprobar y, a la hora elegida, lo publica en Instagram y, por Buffer, en TikTok y YouTube Shorts. Si la compu la banca, el video puede llevar **voz en off con tu propia voz** (VoxCPM2, en tu compu y gratis).

Esta carpeta es la que el plugin **videos-redes** copia a la PC (`~/videos-redes`). Se arma con `/videos-redes:armar`, se revisa con `/videos-redes:chequeo` y el uso diario está en `COMO-USARLO.md` (o `/videos-redes:ayuda`).

## El circuito

```
            PLANILLA (Google Sheets): Productos · Calendario (un día por fila) · Ayuda
                     ▲                         │
                     │ n8n lee y escribe        │
 n8n ── cada hora 8–21 ──► MOTOR: elige el producto del día (rota por líneas), lee su página en la web,
                           escribe los textos (Gemini o plantillas), arma la voz en off (opcional),
                           arma el video (HyperFrames) y lo manda a TELEGRAM con  ✅ Aprobar  🔁 Rehacer
 n8n ── cada 15 min ─────► MOTOR: a partir de la hora de publicación, publica el aprobado del día en
                           INSTAGRAM y se lo pasa a BUFFER para TIKTOK y YOUTUBE SHORTS; avisa con los links
 n8n ── lunes 10 h ──────► MOTOR: revisa que Instagram y Buffer sigan conectados
```

## Qué es cada cosa

| Qué | Dónde |
|---|---|
| Datos del negocio (marca, web, hora, estilo, colores, WhatsApp, reglas, pausa) | `config/negocio.json` (se relee solo, sin reiniciar) |
| Líneas de productos: etiqueta, colores, beneficios, reglas, hashtags | `config/lineas.json` |
| Frases de los textos sin IA (respaldo de Gemini) | `config/textos-plantillas.json` |
| Instrucciones para Gemini | `prompts/textos.md` y, para las frases de la voz, `prompts/voz.md` |
| Voz en off (opcional): programa, modelo, voces y su configuración | `voz/` (ver "Voz en off") |
| Claves y ajustes técnicos (permisos 600, no se muestran) | `.env` (modelo: `.env.example`) |
| Diseño del video | `plantilla-cajas/` (estilo "cajas") y `plantilla/` (estilo clásico) |
| n8n (Docker Compose) y el flujo | `n8n/docker-compose.yml` y `n8n/flujo.json` (lleva la clave del motor) |
| Planilla modelo | `planilla/videos-redes.xlsx` |
| Videos, estado interno y respaldos | `salida/`, `datos/`, `respaldos/` |

## Comandos

| Comando | Qué hace |
|---|---|
| `bash instalar.sh` | Instala dependencias, prepara Chrome, crea `.env` y `config/negocio.json` y deja el motor como servicio (`--prueba` muestra qué haría) |
| `npm run chequeo` | Revisa todo y dice qué falta (`-- --completo` también prueba Telegram y Gemini) |
| `npm run prueba` | Arma un video de prueba con `producto_prueba` de `negocio.json` (`-- --sin-telegram` para no mandarlo) |
| `npm run cargar-clave -- NOMBRE` | Carga una clave sin mostrarla. `--valor "…"` para lo que no es secreto, `--generar`, `--ver`, `--borrar`, `--lista` |
| `npm run n8n` | Arma `n8n/flujo.json` (`-- --importar` lo sube a n8n y lo activa) |
| `npm run ig-conectar` | Conecta Instagram por la página de Facebook (pide el token largo sin mostrarlo) |
| `npm run ig-probar` / `npm run redes-probar` | Prueban Instagram y Buffer **sin publicar** |
| `npm run respaldo` | Respaldo de la carpeta en `respaldos/` (permisos 600) |
| `npm run pruebas` | Pruebas del motor contra servidores falsos (`-- --render` también arma videos) · `npm run pruebas-voz`: las de la voz |
| `npm run vista-previa` | Abre la plantilla del video en el navegador |
| `npm run voz-evaluar` | Dice si la compu banca la voz en off y cuál conviene, **antes de instalar nada** |
| `npm run voz-instalar` | Instala la voz (`-- --motor liviana` o `completa`); sin sudo: si falta algo, lo dice |
| `npm run voz-preparar -- archivo --es-mi-voz` | Arma tu voz con una grabación tuya leyendo `voz/texto-para-grabar.txt` |
| `npm run voz-medir` | Prueba de verdad: mide tiempo y memoria y deja los valores en el `.env` |
| `npm run voz-probar -- "frase"` / `npm run voz-estado` | Genera una frase para escucharla / estado de la voz |
| `npm run voz-desinstalar` | Saca la voz (`-- --si` para hacerlo) |
| `npm run chrome-probar` | Muestra qué navegador cerraría el motor para hacerle lugar a la voz, sin tocar nada |
| `npm run marca -- nueva <nombre> --comparte …` | Suma otra marca en `marcas/<nombre>/`, en pausa (ver "Varias marcas"). `-- --lista`: las marcas y cómo está cada una |
| `npm run panel` | Arma `panel.html`: cada marca, sus cuentas y lo que le falta (`-- --json`: los datos; `-- --modo claude`: para el costado del chat en claude.ai) |

Servicio: `systemctl --user restart videos-redes` · registro: `journalctl --user -u videos-redes -f`.

## Varias marcas

El mismo motor maneja varias marcas, cada una con su catálogo, su estilo, su planilla, su flujo de n8n y sus cuentas de Instagram, TikTok y YouTube. La carpeta del sistema es la marca **principal**; cada otra marca va en `marcas/<nombre>/`.

```
marcas/mitienda/
  negocio.json            sus datos (mismo formato que config/negocio.json)
  .env                    (600) lo suyo: COMPARTE, PLANILLA_ID, IG_*, BUFFER_TIKTOK, BUFFER_YOUTUBE…
  lineas.json             sus líneas
  textos-plantillas.json  sus frases sin IA (si no está, usa las comunes)
  musica/  fotos/         su música (vacía = la común) y sus fotos o su logo
  datos/  salida/         su estado y sus videos
```

1. `npm run marca -- nueva mitienda --comparte telegram,google,gemini,voz --nombre "Mi Tienda"`. `--comparte` dice qué usa de la principal (`todo`, `nada` o una lista de `buffer,telegram,google,gemini,voz`); lo que no comparte, no se hereda. Sin `--comparte`, en una terminal lo pregunta.
2. Sus claves y valores van con `--marca`: `npm run cargar-clave -- PLANILLA_ID --valor <id> --marca mitienda`, `npm run ig-conectar -- --marca mitienda`, `npm run cargar-clave -- BUFFER_API_KEY --marca mitienda` (si tiene su propio Buffer).
3. `systemctl --user restart videos-redes`, `npm run chequeo -- --marca mitienda`, `npm run prueba -- --marca mitienda` y `npm run n8n -- --importar --marca mitienda`.
4. Con todo bien: `"pausado": false` en su `negocio.json`.

Cómo se reparte:
- **De cada marca, nunca se hereda:** Instagram, los canales de Buffer, la planilla, el webhook de n8n (`videos-redes-respuesta-<nombre>`), el minuto de n8n (`N8N_MINUTO`: 0 la principal, 30 las otras) y WordPress. Una marca sin configurar nunca publica en las cuentas de otra.
- **Del motor, siempre la principal:** el puerto y la clave del motor, el bot de Telegram, la voz de la compu (comando, memoria, horario) y el render.
- **A elección (`COMPARTE`):** la cuenta de Buffer, el chat de Telegram, la credencial de Google de n8n, la clave de Gemini y la voz. Si dos marcas comparten Buffer, cada una elige sus canales por nombre (con dos marcas no se adivina).

En Telegram, con varias marcas cada mensaje dice de cuál es ("[Mi Tienda] ✅ Publicado en Instagram…") y los botones de cada video van al flujo de su marca. Los videos se arman de a uno aunque sean de marcas distintas. `npm run chequeo` revisa lo común, cada marca y que ninguna pise a otra.

## Voz en off (opcional)

El video puede llevar una voz que dice lo mismo que cada pantalla, con tu voz, armada en tu compu con **VoxCPM2** (OpenBMB, Apache-2.0): sin pagar y sin mandar nada afuera. Los dos motores usan el mismo modelo:

| Motor | Qué es | Para qué compu |
|---|---|---|
| **liviana** (experimental: todavía no se probó con el modelo real) | VoxCPM2 comprimido (GGUF, unos 3,6 GB) con [llama.cpp-omni](https://github.com/tc-mb/llama.cpp-omni), sin PyTorch. Se compila en la compu (hace falta `cmake` y `build-essential`) | Compus comunes, desde 8 GB de memoria |
| **completa** | VoxCPM2 original con PyTorch | Placa NVIDIA de 8 GB o más (rápida). En procesador usa unos 11 GB y tarda unos 20 s por cada segundo de voz |

1. **¿La banca?** `npm run voz-evaluar` mira memoria, procesador, placa de video y disco, y recomienda una (o dice que no alcanza). No instala nada.
2. **Instalar:** `npm run voz-instalar`. Si falta algo del sistema, muestra el `sudo apt install …` para que lo corras vos. Deja todo en `voz/` y carga `VOZ_COMANDO` en el `.env`.
3. **Tu voz:** grabá con el celular el texto de `voz/texto-para-grabar.txt` (unos 15 s) y cargalo con `npm run voz-preparar -- grabacion.m4a --es-mi-voz`. Solo tu voz o la de alguien que te dio permiso.
4. **Medir:** `npm run voz-medir` arma 3 frases como las de un video y dice si la banca de verdad (hasta 12 min por video), cuánto tarda y cuánta memoria usa, y ajusta `VOZ_MEMORIA_MIN_MB`, `VOZ_TOPE_MEMORIA`, `VOZ_TIMEOUT_MIN` y `VOZ_HORARIO`.
5. **Escuchar y activar:** `npm run voz-probar`, `systemctl --user restart videos-redes`, `npm run chequeo` y `npm run n8n` (para que n8n también corra en el horario de la voz).

Cómo la usa el motor:
- **Frases:** una por pantalla, con los mismos datos (los números tienen que estar en su pantalla). Las escribe la IA de los textos (`prompts/voz.md`) y pasan su control; si no, salen de los textos de las pantallas. Los números, precios y medidas se leen con palabras, y `voz/pronunciacion.txt` (modelo: `pronunciacion.ejemplo.txt`) corrige palabras puntuales.
- **Memoria:** antes de llamar a la voz mira la memoria libre. Si no alcanza y el video no es urgente, queda pendiente para la vuelta siguiente; si es para hoy, sale sin voz. La voz corre dentro de un tope (`systemd-run`): si se pasa, se corta solo la voz.
- **Hacer ahora:** si un video queda esperando la voz, llega un aviso a Telegram con el botón **Hacer ahora**; también está **/hacer** en el menú del bot. Al tocarlo, el motor mira la memoria: si alcanza, arma ya, con voz, los que esperan, de a uno (cada vuelta de n8n arma uno y lo guarda; un minuto después, `VOZ_AHORA_PAUSA_S`, pide el siguiente), hasta que no queda ninguno o falta memoria; si no alcanza, dice cuánto falta. La vuelta la arranca el webhook de las respuestas de n8n, igual que Rehacer: no hace falta cambiar el flujo. La lista de los que esperan queda en `datos/espera-voz.json` (la arma cada vuelta de n8n).
- **Horario** (`VOZ_HORARIO`, por ejemplo `1-6`): la voz se arma en esas horas y de día solo salen los urgentes. Con `VOZ_CERRAR_CHROME=si`, en ese horario y con la compu sin usar, el motor cierra el navegador en forma ordenada si hace falta memoria (`npm run chrome-probar` muestra qué cerraría).
- **Aviso de IA:** el video y el posteo dicen "Voz generada con IA" y se publica con la marca de IA de cada red. En el video: en el estilo cajas, vertical contra el borde izquierdo; en el clásico, abajo y centrado. Los dos quedan fuera de lo que tapan las apps. Instagram y TikTok piden declarar las voces realistas hechas con IA; YouTube no lo pide si es la propia voz clonada (la marca no baja el alcance). No lo saques sin pensarlo: si una red rechaza su marca, el texto es lo que queda.
- **Otro programa de voz:** sirve cualquier comando que cumpla el contrato de `voz/voz_videos.py` (`--estado` y `--pedido`, una línea JSON por la salida).

## Reglas

- Las claves no se muestran, no se copian y no se suben. El `.env`, `marcas/*/.env`, los flujos de `n8n/` y `respaldos/` las tienen.
- Las pruebas son siempre sin publicar. Publicar lo decide el dueño (aprobando en Telegram).
- Nunca `docker compose down -v`: borra el flujo, las credenciales y el historial de n8n.
- La voz en off solo con la voz del dueño o de alguien que dio permiso, y siempre con el aviso de IA. La grabación (`voz/voces/`) no sale de la compu.
- HyperFrames con la telemetría apagada (`HYPERFRAMES_NO_TELEMETRY=1`). No uses `publish`, `cloud`, `share` ni `feedback`, porque mandan datos afuera.
