// Diagnóstico: revisa que todo esté listo y dice qué falta. No publica nada.
//   npm run chequeo               → revisa sin gastar nada (con varias marcas, lo común y después cada marca)
//   npm run chequeo -- --completo → además manda un mensaje de prueba por Telegram y prueba la IA de los textos (Gemini)
//   npm run chequeo -- --marca mitienda → lo común y solo esa marca
import { existsSync, readdirSync } from "node:fs";
import {
  COMPARTIBLES, CONFIG, PRINCIPAL, RUTAS, conMarca, datosDeLinea, etiquetaMarca, lineas, marcaEnCurso, negocioTexto,
  nombresDeMarcas, obtenerMarca, sufijoMarca,
} from "./config.mjs";
import { estadoVoz, horarioVozTexto, inactividadMin, memoriaDisponibleMb, probarTope, vozActiva } from "./voz.mjs";
import { controlarFrases, frasesDePlantilla, pantallasDelVideo } from "./frases.mjs";
import { caminoInstagram, cupoInstagram, instagramConfigurado, probarInstagram, wordpressConfigurado } from "./instagram.mjs";
import { textosDePlantilla } from "./plantillas.mjs";
import { bufferConfigurado, canalesBuffer } from "./buffer.mjs";
import { api, enviarTexto } from "./telegram.mjs";
import { controlar, modelosGemini, modoTextos, probarIA } from "./textos.mjs";
import { correr, fechaLocal, rangoTexto, sumarDias, traer } from "./util.mjs";

const completo = process.argv.includes("--completo");
const todas = nombresDeMarcas();
const pedida = marcaEnCurso() !== PRINCIPAL ? marcaEnCurso() : null;
const aRevisar = pedida ? [pedida] : todas;
const varias = todas.length > 1;
let fallas = 0;
const ok = (t) => console.log(`✅ ${t}`);
const mal = (t, arreglo) => {
  fallas++;
  console.log(`❌ ${t}${arreglo ? `\n   → ${arreglo}` : ""}`);
};
const aviso = (t) => console.log(`⚪ ${t}`);
// Los comandos de los arreglos llevan --marca cuando hace falta.
const m = () => sufijoMarca();
const mm = () => (sufijoMarca() ? ` --${sufijoMarca()}` : "");

async function paso(nombre, fn) {
  try {
    await fn();
  } catch (e) {
    mal(`${nombre}: ${e.message}`);
  }
}

console.log("Chequeo del sistema de videos (no publica nada)\n");
if (varias) console.log(`Marcas: ${todas.map((id) => `${id} (${etiquetaMarca(id)})`).join(", ")}${pedida ? ` · reviso lo común y ${pedida}` : ""}\n`);

// ====================== Lo común: la PC, el motor, el bot y n8n (uno solo para todas las marcas) ======================

await paso("Node.js", async () => {
  const mayor = Number(process.versions.node.split(".")[0]);
  mayor >= 22 ? ok(`Node.js ${process.versions.node}`) : mal(`Node.js ${process.versions.node} es viejo`, "Instalá Node 22 o más nuevo");
});

await paso("FFmpeg", async () => {
  const a = await correr("ffmpeg", ["-version"], { timeoutMs: 20000 });
  const b = await correr("ffprobe", ["-version"], { timeoutMs: 20000 });
  a.codigo === 0 && b.codigo === 0 ? ok(a.salida.split("\n")[0]) : mal("FFmpeg no responde", "sudo apt install -y ffmpeg");
});

await paso("GSAP", async () => {
  existsSync(RUTAS.gsap) ? ok("GSAP instalado (animaciones del video)") : mal("Falta GSAP", "Corré: npm install");
});

await paso("HyperFrames", async () => {
  if (!existsSync(RUTAS.hyperframes)) return mal("HyperFrames no está instalado", "Corré: npm install");
  const env = { HYPERFRAMES_NO_TELEMETRY: "1" };
  if (CONFIG.render.navegador) env.HYPERFRAMES_BROWSER_PATH = CONFIG.render.navegador;
  const r = await correr(process.execPath, [RUTAS.hyperframes, "doctor", "--json"], { env, timeoutMs: 120000 });
  const json = r.salida.slice(r.salida.indexOf("{"));
  const d = JSON.parse(json);
  const chrome = (d.checks || []).find((c) => c.name === "Chrome");
  chrome?.ok
    ? ok(`HyperFrames listo · Chrome: ${chrome.detail}`)
    : mal(
        `HyperFrames no encuentra Chrome (${chrome?.detail || "sin dato"})`,
        "Corré: npx hyperframes browser ensure  (o cargá HYPERFRAMES_BROWSER_PATH con npm run cargar-clave -- HYPERFRAMES_BROWSER_PATH --valor /usr/bin/google-chrome)",
      );
});

await paso("Letras", async () => {
  if (process.platform !== "linux") return aviso("Letras: revisá a mano que estén instaladas Inter (y Archivo Black para el estilo clásico)");
  const r = await correr("fc-list", [], { timeoutMs: 20000 }).catch(() => null);
  if (!r || r.codigo !== 0) return aviso("No pude revisar las letras instaladas (fc-list)");
  const hay = (nombre) => r.salida.toLowerCase().includes(nombre);
  const conClasico = aRevisar.some((id) => obtenerMarca(id).config.estilo === "clasico");
  const faltan = [];
  if (!hay("inter")) faltan.push("Inter");
  if (conClasico && !hay("archivo black")) faltan.push("Archivo Black");
  faltan.length
    ? mal(`Falta la letra ${faltan.join(" y ")}`, "Inter: sudo apt install -y fonts-inter · Archivo Black: bajala de fonts.google.com a ~/.local/share/fonts")
    : ok("Letras del video instaladas");
});

const archivoEnvPrincipal = obtenerMarca(PRINCIPAL).config.archivoEnv;
existsSync(archivoEnvPrincipal) ? ok(`Configuración: ${archivoEnvPrincipal}`) : mal("No existe el archivo .env", "Corré: cp -n .env.example .env && chmod 600 .env");

await paso("Motor", async () => {
  const headers = CONFIG.clave ? { "x-motor-clave": CONFIG.clave } : {};
  const host = CONFIG.host === "0.0.0.0" ? "127.0.0.1" : CONFIG.host;
  try {
    const r = await traer(`http://${host}:${CONFIG.puerto}/estado`, { headers }, 5000);
    const d = await r.json();
    d.ok ? ok(`Motor andando (v${d.version}) en ${host}:${CONFIG.puerto}`) : mal("El motor respondió con error");
    // Un motor viejo (sin marcas) no conoce las de marcas/: hay que reiniciarlo para que las tome.
    const faltan = todas.filter((id) => !(d.marcas || [PRINCIPAL]).includes(id));
    if (faltan.length) mal(`El motor andando no conoce ${faltan.length > 1 ? "las marcas" : "la marca"} ${faltan.join(", ")}`, "Reinicialo: systemctl --user restart videos-redes");
  } catch {
    mal("El motor no está corriendo", "systemctl --user start videos-redes   (o: npm start para probar)");
  }
});

let bot = null;
await paso("Telegram", async () => {
  if (!CONFIG.telegram.token) return mal("Falta TELEGRAM_BOT_TOKEN", "Crealo con @BotFather en Telegram (/newbot) y cargalo con npm run cargar-clave -- TELEGRAM_BOT_TOKEN");
  bot = await api("getMe");
  // Con una sola marca, el bot y el chat salen juntos más abajo.
  if (varias) ok(`Telegram: bot @${bot.username} (uno solo para todas las marcas)`);
});

await paso("n8n", async () => {
  const base = new URL(CONFIG.n8nWebhook).origin;
  try {
    const r = await traer(`${base}/healthz`, {}, 5000);
    r.ok ? ok(`n8n responde en ${base}`) : mal(`n8n respondió ${r.status} en ${base}`);
  } catch {
    mal(`No encuentro n8n en ${base}`, "Levantalo con: cd n8n && docker compose up -d   (revisá N8N_WEBHOOK_RESPUESTAS en el .env)");
  }
});

// La parte de la voz que es de la compu (memoria, tope, navegador) se muestra una sola vez.
let vozDeLaCompuRevisada = false;

// ====================== Cada marca ======================

async function revisarMarca() {
  const id = marcaEnCurso();

  await paso("Datos del negocio", async () => {
    if (!existsSync(CONFIG.archivoNegocio)) {
      return mal(
        `No existe ${negocioTexto()}`,
        id === PRINCIPAL ? "Copiá config/negocio.example.json como config/negocio.json y completalo" : `Creá la marca con npm run marca -- nueva ${id}`,
      );
    }
    if (CONFIG.errorNegocio) return mal(`${negocioTexto()} tiene un error: ${CONFIG.errorNegocio}`, "Corregí el archivo (tiene que ser JSON válido)");
    const faltan = [];
    if (!CONFIG.marca) faltan.push("nombre");
    if (!CONFIG.web) faltan.push("web");
    if (!CONFIG.queVende) faltan.push("que_vende");
    if (faltan.length) mal(`${negocioTexto()}: falta ${faltan.join(", ")}`, "Completalo: lo usan los textos y el cierre del video");
    else ok(`Negocio: ${CONFIG.marca} · ${CONFIG.web} · publica a las ${CONFIG.horaPublicacion} (${CONFIG.zona}) · estilo ${CONFIG.estilo}`);
    if (CONFIG.pausado) aviso(`EN PAUSA (pausado en ${negocioTexto()}): no se agenda, no se genera y no se publica nada`);
    if (!CONFIG.productoPrueba?.producto) aviso(`Falta producto_prueba en ${negocioTexto()} (lo usa npm run prueba${mm()})`);
  });

  if (id !== PRINCIPAL) {
    await paso("Lo que comparte", async () => {
      if (!existsSync(CONFIG.archivoEnv)) return aviso(`La marca no tiene .env propio: usa todo de la principal (menos sus cuentas). Lo crea npm run cargar-clave -- NOMBRE${m()}`);
      const usa = CONFIG.comparte.map((s) => COMPARTIBLES[s].nombre);
      const aparte = Object.keys(COMPARTIBLES).filter((s) => !CONFIG.comparte.includes(s)).map((s) => COMPARTIBLES[s].nombre);
      ok(`De la principal usa: ${usa.join(", ") || "nada"}${aparte.length ? ` · aparte: ${aparte.join(", ")}` : ""}`);
    });
  }

  await paso("Estilo del video", async () => {
    if (!existsSync(`${RUTAS.plantilla}/index.html`)) return mal(`Falta la plantilla del estilo ${CONFIG.estilo} (${RUTAS.plantilla})`, "Volvé a copiar la carpeta del sistema desde el plugin");
    const colores = CONFIG.estilo === "cajas" ? ` · colores ${CONFIG.colores.principal || "#F7CE00 (por defecto)"} y ${CONFIG.colores.oscuro || "#0B0B0B (por defecto)"}` : " · colores de lineas.json";
    ok(`Estilo del video: ${CONFIG.estilo}${colores} · WhatsApp en el cierre: ${CONFIG.whatsapp || "no"}`);
    if (CONFIG.logo) {
      const hay = [`${RUTAS.carpeta}/${CONFIG.logo}`, `${RUTAS.raiz}/${CONFIG.logo}`, CONFIG.logo].some((x) => existsSync(x));
      if (!hay) aviso(`No encuentro el logo ${CONFIG.logo}: el video sale con el nombre de la marca`);
    }
  });

  await paso("Plantillas de textos", async () => {
    // Son el respaldo de la IA (y los textos de todos los días si no hay clave): todas las frases tienen que pasar el control.
    const todas = lineas();
    const claves = Object.keys(todas).filter((k) => !k.startsWith("_"));
    const ejemplos = [];
    for (const k of claves.length ? claves : ["default"]) {
      const nombre = todas[k]?.nombre || "Producto";
      ejemplos.push([k, `${nombre} 30x40 x100 unid`, ""], [k, nombre, ""]);
    }
    const p = CONFIG.productoPrueba;
    if (p?.producto) ejemplos.push([p.linea || "default", p.producto, p.detalles || ""]);
    const problemas = [];
    let combinaciones = 0;
    for (const [lineaClave, producto, detalles] of ejemplos) {
      const linea = datosDeLinea(lineaClave);
      for (let dia = 0; dia < 60; dia++) {
        const datos = { fecha: sumarDias(fechaLocal(), dia), producto, lineaClave, linea, detalles, mostrarPrecio: false, precio: "" };
        const t = textosDePlantilla(datos);
        const rehecho = textosDePlantilla({ ...datos, anteriores: t });
        for (const x of [t, rehecho]) {
          combinaciones++;
          const pr = controlar(x, { mostrarPrecio: false, lineaClave });
          if (pr.length) problemas.push(`${producto.slice(0, 28)}…: ${pr.join("; ")}`);
        }
      }
    }
    const archivo = id === PRINCIPAL || RUTAS.plantillasTextos.startsWith(RUTAS.carpeta) ? RUTAS.plantillasTextos : `${RUTAS.plantillasTextos} (las comunes)`;
    problemas.length
      ? mal(`Plantillas de textos: ${[...new Set(problemas)].slice(0, 3).join(" | ")}`, `Revisá ${archivo}`)
      : ok(`Plantillas de textos OK (${combinaciones} combinaciones controladas)`);
  });

  await paso("Textos", async () => {
    const modo = modoTextos();
    const forzado = CONFIG.textos.modo;
    if (modo === "plantillas") {
      if (forzado === "gemini") return mal("TEXTOS_MODO=gemini pero falta GEMINI_API_KEY", `Creala en aistudio.google.com/apikey y cargala con npm run cargar-clave -- GEMINI_API_KEY${m()}`);
      if (forzado === "claude") return mal("TEXTOS_MODO=claude pero falta ANTHROPIC_API_KEY");
      return aviso(`Textos: los arman las plantillas, sin IA. Para que los escriba Gemini, cargá GEMINI_API_KEY con npm run cargar-clave -- GEMINI_API_KEY${m()}`);
    }
    const quien = modo === "gemini" ? `Gemini (modelo ${CONFIG.gemini.modelo})` : `Claude (modelo ${CONFIG.claude.modelo})`;
    if (!completo) return ok(`Textos: los escribe ${quien}; con --completo lo pruebo`);
    try {
      const r = await probarIA();
      ok(`Textos: ${modo === "gemini" ? "Gemini" : "Claude"} responde (modelo ${r.modelo})`);
      if (modo === "gemini" && r.reserva?.tipo === "modelo") {
        aviso(`El modelo ${r.reserva.preferido} no anda con esta clave y respondió ${r.modelo}: corré npm run cargar-clave -- GEMINI_MODELO --valor ${r.modelo}${m()}`);
      } else if (modo === "gemini" && r.reserva) {
        aviso(`${r.reserva.preferido} no anduvo recién (saturado o sin cupo) y respondió ${r.modelo}, uno de reserva: no hace falta tocar nada`);
      }
      if (modo === "gemini") {
        const reserva = modelosGemini().filter((x) => x !== r.modelo && x !== CONFIG.gemini.modelo);
        if (reserva.length) aviso(`Si Gemini se satura o se queda sin cupo, escriben los de reserva (gratis): ${reserva.join(" → ")}`);
      }
    } catch (e) {
      const saturado = e.fallas?.length && e.fallas.every((f) => f.tipo === "saturado");
      mal(
        `Textos: ${e.message}`,
        modo === "gemini" && saturado
          ? "Google está saturado ahora: los videos salen igual, con las plantillas. Probá el chequeo más tarde."
          : modo === "gemini"
          ? "Revisá GEMINI_API_KEY (aistudio.google.com/apikey). Mientras tanto los videos salen igual, con las plantillas."
          : "Revisá ANTHROPIC_API_KEY, CLAUDE_MODELO y el crédito. Mientras tanto los videos salen con las plantillas.",
      );
    }
  });

  await paso("Música", async () => {
    const temas = existsSync(RUTAS.musica) ? readdirSync(RUTAS.musica).filter((n) => /\.(mp3|m4a|aac|wav|ogg)$/i.test(n)) : [];
    const donde = id !== PRINCIPAL && !RUTAS.musica.startsWith(RUTAS.carpeta) ? "musica/ (la común)" : id === PRINCIPAL ? "musica/" : `marcas/${id}/musica/`;
    temas.length
      ? ok(`Música: ${temas.length} tema(s) en ${donde}`)
      : aviso(
          "Música: la carpeta musica/ está vacía, así que los videos salen sin música. Si querés música, bajá temas " +
            "instrumentales con licencia libre (por ejemplo de Pixabay Music, sin el aviso de Content ID) y ponelos en musica/",
        );
  });

  await paso("Voz en off", async () => {
    if (!vozActiva()) {
      return aviso(
        CONFIG.voz.modo === "no"
          ? "Voz en off apagada (VOZ_MODO=no)"
          : "Voz en off sin instalar (es opcional). Para ver si tu compu la banca: npm run voz-evaluar",
      );
    }
    const e = await estadoVoz();
    if (!e.ok) return mal(`Voz en off: el comando no responde (${e.error})`, "Corré npm run voz-estado. Mientras tanto los videos salen sin voz.");
    if (!e.tieneVoz) {
      return mal(
        `Voz en off: no está la voz "${CONFIG.voz.nombre}" (hay: ${e.voces.join(", ") || "ninguna"})`,
        `Grabá tu voz leyendo sistema/voz/texto-para-grabar.txt y cargala con npm run voz-preparar -- archivo-de-audio (o cambiá VOZ_NOMBRE${m() ? ` con npm run cargar-clave -- VOZ_NOMBRE --valor <voz>${m()}` : ""})`,
      );
    }
    const motor = e.motor ? ` ${e.motor}` : "";
    ok(`Voz en off: ${e.modelo || "VoxCPM2"}${motor} en ${e.dispositivo || "?"}, con la voz "${CONFIG.voz.nombre}". Se arma ${horarioVozTexto()}`);
    if (!vozDeLaCompuRevisada) {
      vozDeLaCompuRevisada = true;
      const libre = memoriaDisponibleMb();
      if (libre !== null) {
        const falta = libre < CONFIG.voz.memoriaMinMb;
        (falta ? aviso : ok)(
          `Memoria disponible ahora: ${libre} MB (la voz necesita ${CONFIG.voz.memoriaMinMb} MB)` +
            (falta ? `. Si falta cuando toca armar la voz, el video espera la vuelta siguiente (los urgentes salen sin voz)` : ""),
        );
      }
      const tope = await probarTope();
      tope.ok
        ? ok(`Tope de memoria para la voz: systemd-run anda (MemoryMax=${CONFIG.voz.tope})`)
        : aviso(`Tope de memoria para la voz: ${tope.motivo}. La voz corre igual, pero sin tope`);
      if (CONFIG.voz.cerrarChrome) {
        const min = await inactividadMin();
        if (!String(CONFIG.voz.horario || "").trim()) aviso("VOZ_CERRAR_CHROME=si no hace nada sin VOZ_HORARIO: el navegador solo se cierra en el horario de la voz");
        else if (min === null) aviso("No pude saber cuánto hace que no usás la compu: no voy a cerrar el navegador solo");
        else ok(`Cierre del navegador en el horario de la voz: activo (si falta memoria y la compu lleva ${CONFIG.voz.inactivoMin} min sin uso; ahora: ${Math.round(min)} min)`);
      }
    }
    // Las frases sin IA (respaldo de Gemini) tienen que entrar en 4 segundos con los textos de las plantillas.
    const todas = lineas();
    const claves = Object.keys(todas).filter((k) => !k.startsWith("_"));
    const ejemplos = [];
    for (const k of claves.length ? claves : ["default"]) {
      const nombre = todas[k]?.nombre || "Producto";
      ejemplos.push([k, `${nombre} 30x40 x100 unid`, ""], [k, nombre, ""]);
    }
    const p = CONFIG.productoPrueba;
    if (p?.producto) ejemplos.push([p.linea || "default", p.producto, p.detalles || ""]);
    let sinFrases = 0;
    let total = 0;
    for (const [lineaClave, producto, detalles] of ejemplos) {
      const linea = datosDeLinea(lineaClave);
      for (let dia = 0; dia < 30; dia++) {
        const t = textosDePlantilla({ fecha: sumarDias(fechaLocal(), dia), producto, lineaClave, linea, detalles, mostrarPrecio: false, precio: "" });
        const pant = pantallasDelVideo(t, { linea });
        const f = frasesDePlantilla(t, pant);
        total++;
        if (!f || controlarFrases(f, pant, { mostrarPrecio: false, linea }).length) sinFrases++;
      }
    }
    sinFrases
      ? aviso(`Frases de voz sin IA: ${sinFrases} de ${total} videos de ejemplo saldrían sin voz si la IA fallara (frases de textos-plantillas.json demasiado largas)`)
      : ok(`Frases de voz sin IA (respaldo de la IA): OK (${total} videos de ejemplo)`);
  });

  await paso("Chat de Telegram", async () => {
    if (!bot) return; // sin bot ya se avisó arriba
    if (!CONFIG.telegram.chat) {
      return mal(
        `Bot @${bot.username} OK, pero falta TELEGRAM_CHAT_ID${id === PRINCIPAL ? "" : ` de la marca ${id}`}`,
        `Con el motor andando, mandale /id a @${bot.username} y cargá el número con npm run cargar-clave -- TELEGRAM_CHAT_ID --valor <número>${m()}`,
      );
    }
    // Un chat que no es un número no se muestra: puede ser un token pegado en el lugar equivocado.
    const chat = String(CONFIG.telegram.chat).trim();
    if (!/^-?\d+$/.test(chat)) {
      const pareceToken = /^\d{5,}:[A-Za-z0-9_-]{25,}$/.test(chat);
      return mal(
        `TELEGRAM_CHAT_ID${id === PRINCIPAL ? "" : ` de la marca ${id}`} no es un número de chat${pareceToken ? ": parece el token del bot" : ""} (no se muestra)`,
        `Mandale /id a @${bot.username} y cargá el número con npm run cargar-clave -- TELEGRAM_CHAT_ID --valor <número>${m()}${pareceToken ? ". Si el token quedó a la vista en algún lado, cambialo en @BotFather con /revoke" : ""}`,
      );
    }
    if (completo) await enviarTexto("👋 Prueba del sistema de videos: si ves esto, Telegram anda.");
    const silencio = CONFIG.telegram.silencio ? ` · sin sonido de ${rangoTexto(CONFIG.telegram.silencio)} h` : "";
    ok(`Telegram: bot @${bot.username}, chat ${CONFIG.telegram.chat}${silencio}${completo ? " (te mandé un mensaje de prueba)" : ""}`);
  });

  await paso("Planilla y flujo", async () => {
    if (!CONFIG.n8n.planillaId) {
      return aviso(`Falta PLANILLA_ID (npm run cargar-clave -- PLANILLA_ID --valor <id>${m()}); después, npm run n8n${mm()}`);
    }
    const ruta = new URL(CONFIG.n8nWebhook).pathname.replace(/^\/webhook(-test)?\//, "");
    const cuando = CONFIG.n8n.minuto ? `cada hora y ${CONFIG.n8n.minuto}` : "cada hora en punto";
    ok(`Planilla cargada · el flujo de n8n corre ${cuando} · webhook ${ruta}`);
  });

  await paso("Instagram", async () => {
    if (!instagramConfigurado()) return aviso(`Instagram sin configurar: los videos aprobados te van a llegar para publicar a mano (conectalo con npm run ig-conectar${mm()})`);
    const porFacebook = caminoInstagram() === "facebook";
    const yo = await probarInstagram();
    const camino = porFacebook ? "vía Facebook, el video se sube directo a Meta" : "vía Instagram, con WordPress";
    ok(`Instagram conectado: @${yo.username} (id ${yo.user_id || CONFIG.instagram.userId}, ${camino})`);
    if (porFacebook) {
      const c = await cupoInstagram();
      ok(`Cupo de Instagram: ${c.usado} de ${c.total} publicaciones en las últimas 24 h`);
    }
  });

  await paso("WordPress", async () => {
    const loNecesita = instagramConfigurado() && caminoInstagram() !== "facebook";
    if (!wordpressConfigurado()) {
      if (loNecesita) {
        return mal("Falta la clave de aplicación de WordPress (la necesita Instagram)", "WordPress → Usuarios → Perfil → Contraseñas de aplicación");
      }
      return aviso(
        instagramConfigurado()
          ? "WordPress no hace falta: el video se sube directo a Meta"
          : "WordPress sin configurar (no hace falta si conectás Instagram por Facebook)",
      );
    }
    const auth = "Basic " + Buffer.from(`${CONFIG.wordpress.usuario}:${CONFIG.wordpress.clave}`).toString("base64");
    const r = await traer(`${CONFIG.wordpress.url}/wp-json/wp/v2/users/me?context=edit`, { headers: { Authorization: auth } }, 20000);
    const d = await r.json().catch(() => ({}));
    r.ok ? ok(`WordPress: entra como ${d.name || CONFIG.wordpress.usuario}`) : mal(`WordPress respondió ${r.status}: ${d.message || ""}`, "Revisá WP_USUARIO y WP_CLAVE_APLICACION");
  });

  await paso("TikTok y YouTube (Buffer)", async () => {
    if (!bufferConfigurado()) {
      return aviso(`TikTok y YouTube sin configurar: los videos quedan en la carpeta salida para subirlos a mano (cargá BUFFER_API_KEY con npm run cargar-clave -- BUFFER_API_KEY${m()})`);
    }
    const canales = await canalesBuffer();
    const nombres = { tiktok: ["TikTok", "BUFFER_TIKTOK"], youtube: ["YouTube Shorts", "BUFFER_YOUTUBE"] };
    for (const [red, [nombre, variable]] of Object.entries(nombres)) {
      const c = canales[red];
      const primera = nombre.split(" ")[0];
      if (!c && (canales.avisos || []).some((a) => a.includes(`cuentas de ${primera} `) || a.startsWith(`${primera} está conectado`))) continue; // lo explica el aviso
      if (!c) {
        const apagada = CONFIG.buffer.redes.length && !CONFIG.buffer.redes.includes(red);
        aviso(apagada ? `${nombre}: desactivado con BUFFER_REDES` : `${nombre}: no está conectado en Buffer (Buffer → Connect channel)`);
        continue;
      }
      if (c.pausado) {
        aviso(`${nombre} por Buffer: ${c.nombre}, pero la cola está en pausa en Buffer (reanudala en Buffer)`);
        continue;
      }
      ok(`${nombre} por Buffer: ${c.nombre}${c.cantidad > 1 ? ` (hay ${c.cantidad} cuentas; elegí con ${variable})` : ""}`);
    }
    for (const a of canales.avisos || []) {
      if (a.startsWith("Hay ")) mal(a, "Cargá el nombre con npm run cargar-clave y reiniciá el motor");
      else aviso(a);
    }
    if (!instagramConfigurado()) aviso("TikTok y YouTube usan el video que publica Instagram: sin Instagram, no salen solos");
  });
}

for (const id of aRevisar) {
  if (varias) console.log(`\n── ${id === PRINCIPAL ? "Marca principal" : `Marca ${id}`}: ${etiquetaMarca(id)} ──`);
  try {
    await conMarca(id, revisarMarca);
  } catch (e) {
    mal(`Marca ${id}: ${e.message}`);
  }
}

// ====================== Entre marcas: que ninguna pise a otra ======================

if (varias) {
  console.log("\n── Entre marcas ──");
  const datos = todas.map((id) => ({ id, c: obtenerMarca(id).config }));
  let problemas = 0;
  const pares = [];
  for (let i = 0; i < datos.length; i++) for (let j = i + 1; j < datos.length; j++) pares.push([datos[i], datos[j]]);
  for (const [a, b] of pares) {
    if (pedida && a.id !== pedida && b.id !== pedida) continue;
    const ruta = (c) => new URL(c.n8nWebhook).pathname;
    if (a.c.n8n.planillaId && a.c.n8n.planillaId === b.c.n8n.planillaId) {
      problemas++;
      mal(`${a.id} y ${b.id} usan la misma planilla: una pisaría el calendario de la otra`, `Cada marca necesita la suya: npm run cargar-clave -- PLANILLA_ID --valor <id> --marca ${b.id === PRINCIPAL ? a.id : b.id}`);
    }
    if (ruta(a.c) === ruta(b.c)) {
      problemas++;
      mal(`${a.id} y ${b.id} usan el mismo webhook de n8n: los botones de una irían a la planilla de la otra`, "Borrá N8N_WEBHOOK_RESPUESTAS de una de las dos (cada marca tiene uno por defecto)");
    }
    if (a.c.n8n.minuto === b.c.n8n.minuto) {
      problemas++;
      aviso(`${a.id} y ${b.id} corren en n8n en el mismo minuto (${a.c.n8n.minuto}): los videos se arman de a uno igual, pero conviene correr una (N8N_MINUTO)`);
    }
    if (a.c.instagram.userId && a.c.instagram.userId === b.c.instagram.userId) {
      problemas++;
      aviso(`${a.id} y ${b.id} publican en el mismo Instagram (@${a.c.instagram.cuenta || a.c.instagram.userId}). Si no es a propósito, conectá el suyo con npm run ig-conectar -- --marca ${b.id === PRINCIPAL ? a.id : b.id}`);
    }
    if (a.c.buffer.clave && a.c.buffer.clave === b.c.buffer.clave) {
      for (const red of ["tiktok", "youtube"]) {
        const x = String(a.c.buffer.canales[red] || "").toLowerCase();
        if (x && x === String(b.c.buffer.canales[red] || "").toLowerCase()) {
          problemas++;
          aviso(`${a.id} y ${b.id} publican en el mismo canal de ${red === "tiktok" ? "TikTok" : "YouTube"} (${a.c.buffer.canales[red]}). Si no es a propósito, cargá el de cada una.`);
        }
      }
    }
  }
  if (!problemas) ok("Cada marca tiene su planilla, su webhook y sus cuentas: ninguna pisa a otra");
}

console.log(fallas ? `\nHay ${fallas} cosa(s) para resolver.` : "\nTodo listo. 🎬");
process.exit(fallas ? 1 : 0);
