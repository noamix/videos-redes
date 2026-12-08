// Pruebas del motor contra servidores falsos de Meta, Buffer, Telegram, Gemini, n8n y una tienda.
// No publica nada, no sale a internet y no toca el .env, config/negocio.json, datos/ ni salida/ de esta carpeta:
// trabaja en una carpeta temporal.
//   npm run pruebas                → pruebas rápidas (unos segundos)
//   npm run pruebas -- --render    → además arma un video de cada estilo con HyperFrames (unos minutos)
//   agregá --conservar para no borrar la carpeta temporal (ahí quedan los videos de prueba)
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const conRender = process.argv.includes("--render");
const conservar = process.argv.includes("--conservar");
const TMP = await fs.mkdtemp(path.join(os.tmpdir(), "videos-redes-pruebas-"));
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Resultados ----------
let bien = 0;
const fallas = [];
function ver(nombre, condicion, detalle = "") {
  if (condicion) {
    bien++;
    console.log(`✅ ${nombre}`);
  } else {
    fallas.push(nombre);
    console.log(`❌ ${nombre}${detalle ? `\n   ${String(detalle).slice(0, 600)}` : ""}`);
  }
}
async function probar(nombre, fn) {
  try {
    await fn();
  } catch (e) {
    ver(nombre, false, e.stack || e.message);
  }
}

// ---------- Datos falsos ----------
const TOKEN_TG = "123456:TOKEN_FALSO_DE_TELEGRAM";
const CHAT = "777";
const CLAVE_BUFFER = "CLAVE_FALSA_DE_BUFFER";
const CLAVE_BUFFER_2 = "CLAVE_FALSA_DE_BUFFER_DOS";
const CLAVE_MOTOR = "clave-del-motor-de-prueba";
const CLAVE_GEMINI = "CLAVE_FALSA_DE_GEMINI";
const TEXTOS_BUENOS = {
  etiqueta: "Tazas",
  p1: "Tu café, en la taza justa",
  p2_titulo: "Taza de cerámica",
  p2_puntos: ["Capacidad de 350 ml", "Apta lavavajillas", "Pack de 6 unidades"],
  p3_titulo: "Pedilas hoy",
  p3_sub: "Todo el catálogo en la web",
  caption: "Tazas de cerámica de 350 ml.\nMirá todo en marca-prueba.com.ar ☕",
  hashtags: ["#tazas", "#ceramica", "#cafe", "#regalos"],
};

async function correrFfmpeg(args) {
  await new Promise((resolve, reject) => {
    const p = spawn("ffmpeg", ["-y", "-v", "error", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let error = "";
    p.stderr.on("data", (d) => (error += d));
    p.on("close", (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg: ${error}`))));
  });
}
const FOTOS = [];
for (const [i, fuente] of ["testsrc=size=900x900", "smptebars=size=800x1000", "rgbtestsrc=size=1000x700"].entries()) {
  const archivo = path.join(TMP, `foto${i + 1}.jpg`);
  await correrFfmpeg(["-f", "lavfi", "-i", fuente, "-frames:v", "1", archivo]);
  FOTOS.push(await fs.readFile(archivo));
}
const ARCHIVO_VIDEO = path.join(TMP, "video.mp4");
await correrFfmpeg(["-f", "lavfi", "-i", "color=c=black:s=540x960:d=1", "-c:v", "libx264", "-pix_fmt", "yuv420p", ARCHIVO_VIDEO]);
const VIDEO = await fs.readFile(ARCHIVO_VIDEO);

// ---------- Servidor falso ----------
const estado = { telegram: [], updates: [], gemini: [], geminiRespuestas: [], geminiFallas: {}, geminiSinInstrucciones: new Set(), graph: [], publicados: 0, publicadosEn: [], rupload: [], buffer: [], borrados: [], n8n: [], n8nApi: [], flujos: [], rechazarIa: false, segundaPagina: false, n8nFalla: false };
let contador = 0;
let BASE = "";

const HTML_WOO = () => `<!doctype html><html><head>
<meta property="og:title" content="Taza de cerámica 350 ml x6 unid - Marca">
<meta property="og:image" content="/img/3.jpg"></head><body>
<h1 class="product_title entry-title">Taza de cerámica 350 ml x6 unid</h1>
<div class="woocommerce-product-details__short-description"><p>Taza de cerámica blanca de 350 ml, apta lavavajillas.</p></div>
<p class="price"><span class="woocommerce-Price-amount amount">$&nbsp;12.500,00</span></p>
<div class="woocommerce-product-gallery__image" data-large_image="/img/1.jpg"><a href="/img/1.jpg"><img src="/img/1-300x300.jpg"></a></div>
<div class="woocommerce-product-gallery__image" data-large_image="/img/2.jpg"><a href="/img/2.jpg"><img src="/img/2-300x300.jpg"></a></div>
</body></html>`;
const HTML_LD = () => `<!doctype html><html><head><meta property="og:title" content="Remera - Tienda">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage","name":"x"},
{"@type":"Product","name":"Remera de algodón","description":"<p>Remera 100% algodón peinado, talles S a XL.</p>",
"image":["/img/2.jpg",{"@type":"ImageObject","url":"/img/3.jpg"}],
"offers":{"@type":"Offer","price":"9395.00","priceCurrency":"ARS"}}]}</script></head><body><h1>Remera</h1></body></html>`;

async function leerCuerpo(req) {
  const partes = [];
  for await (const p of req) partes.push(p);
  return Buffer.concat(partes);
}

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;
  const buf = await leerCuerpo(req);
  const json = (codigo, datos) => {
    res.writeHead(codigo, { "content-type": "application/json" });
    res.end(JSON.stringify(datos));
  };
  try {
    // Telegram
    let m = p.match(/^\/tg\/bot([^/]+)\/(\w+)$/);
    if (m) {
      if (m[1] !== TOKEN_TG) return json(401, { ok: false, description: "Unauthorized" });
      const tipo = req.headers["content-type"] || "";
      const datos = tipo.includes("application/json") ? JSON.parse(buf.toString() || "{}") : { multipart: buf.toString("latin1") };
      estado.telegram.push({ metodo: m[2], datos });
      if (m[2] === "getMe") return json(200, { ok: true, result: { username: "bot_de_prueba" } });
      if (m[2] === "getUpdates") {
        const u = estado.updates.splice(0);
        if (!u.length) await esperar(150);
        return json(200, { ok: true, result: u });
      }
      if (m[2] === "sendVideo") return json(200, { ok: true, result: { message_id: 10 } });
      if (m[2] === "sendMessage") return json(200, { ok: true, result: { message_id: 1000 + estado.telegram.length, chat: { id: Number(datos.chat_id) || datos.chat_id } } });
      return json(200, { ok: true, result: true });
    }
    // Gemini
    m = p.match(/^\/gemini\/v1beta\/models\/([^:]+):generateContent$/);
    if (m) {
      const modelo = decodeURIComponent(m[1]);
      const datos = JSON.parse(buf.toString());
      estado.gemini.push({ modelo, clave: req.headers["x-goog-api-key"], datos });
      // Fallas pedidas por la prueba para ese modelo: 503 (saturado), 429 (sin cupo) o { status, message }.
      const falla = (estado.geminiFallas[modelo] || []).shift();
      if (falla) {
        const f = typeof falla === "number" ? { status: falla } : falla;
        const dice = { 429: "Resource has been exhausted (e.g. check quota).", 503: "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later." };
        return json(f.status, { error: { code: f.status, message: f.message || dice[f.status] || "Error" } });
      }
      // Como algunos Gemma: no aceptan las instrucciones aparte.
      if (estado.geminiSinInstrucciones.has(modelo) && datos.systemInstruction) {
        return json(400, { error: { code: 400, message: `Developer instruction is not enabled for models/${modelo}` } });
      }
      const texto = estado.geminiRespuestas.length ? estado.geminiRespuestas.shift() : JSON.stringify(TEXTOS_BUENOS);
      // Gemma 4 manda primero lo que piensa (marcado como thought) y después la respuesta.
      const partes = /^gemma-/.test(modelo) ? [{ text: "Pienso: el pedido quiere un JSON {", thought: true }, { text: texto }] : [{ text: texto }];
      return json(200, { candidates: [{ content: { parts: partes }, finishReason: "STOP" }] });
    }
    // Meta: subida reanudable
    if (p.startsWith("/rupload/")) {
      estado.rupload.push({ auth: req.headers.authorization, tamano: req.headers.file_size, bytes: buf.length });
      return json(200, { success: true });
    }
    // Meta: API Graph
    m = p.match(/^\/graph\/(v[\d.]+)(\/.*)$/);
    if (m) {
      const form = new URLSearchParams(buf.toString());
      const token = url.searchParams.get("access_token") || form.get("access_token") || "";
      const ruta = m[2];
      estado.graph.push({ metodo: req.method, ruta, token, form: Object.fromEntries(form) });
      if (token === "VENCIDO") return json(400, { error: { code: 190, message: "Error validating access token" } });
      if (ruta === "/debug_token") {
        const pagina = ["EAA_TOKEN_DE_PAGINA", "EAA_TOKEN_DE_PAGINA_2"].includes(url.searchParams.get("input_token"));
        return json(200, {
          data: {
            is_valid: true,
            expires_at: pagina ? 0 : Math.floor(Date.now() / 1000) + 60 * 86400,
            scopes: ["instagram_basic", "instagram_content_publish", "pages_show_list", "pages_read_engagement", "business_management"],
          },
        });
      }
      if (ruta === "/me/accounts") {
        const paginas = [{ id: "pag1", name: "Página de prueba", access_token: "EAA_TOKEN_DE_PAGINA", instagram_business_account: { id: "ig1", username: "cuenta_prueba" } }];
        // Con varias marcas, el mismo usuario de Facebook maneja dos páginas, cada una con su Instagram.
        if (estado.segundaPagina) paginas.push({ id: "pag2", name: "Página dos", access_token: "EAA_TOKEN_DE_PAGINA_2", instagram_business_account: { id: "ig2", username: "cuenta_dos" } });
        return json(200, { data: paginas });
      }
      // Cada cuenta de Instagram solo acepta el token de su página.
      const cuentaIg = (ruta.match(/^\/(ig[12])(?:\/|$)/) || [])[1];
      if (cuentaIg && token !== (cuentaIg === "ig1" ? "EAA_TOKEN_DE_PAGINA" : "EAA_TOKEN_DE_PAGINA_2")) {
        return json(400, { error: { code: 190, message: `Token de otra cuenta para ${cuentaIg}` } });
      }
      if (cuentaIg && ruta === `/${cuentaIg}` && req.method === "GET") return json(200, { id: cuentaIg, username: cuentaIg === "ig1" ? "cuenta_prueba" : "cuenta_dos" });
      if (cuentaIg && ruta === `/${cuentaIg}/content_publishing_limit`) return json(200, { data: [{ quota_usage: 1, config: { quota_total: 100 } }] });
      if (cuentaIg && ruta === `/${cuentaIg}/media` && req.method === "POST") {
        if (estado.rechazarIa && form.get("is_ai_generated")) return json(400, { error: { code: 100, message: "(#100) Param is_ai_generated is not supported" } });
        const id = `cont${++contador}`;
        return json(200, form.get("upload_type") === "resumable" ? { id, uri: `${BASE}/rupload/ig-api-upload/${m[1]}/${id}` } : { id });
      }
      if (cuentaIg && ruta === `/${cuentaIg}/media` && req.method === "GET") {
        return json(200, { data: [{ id: "med1", media_type: "VIDEO", media_url: `${BASE}/video.mp4`, permalink: "https://www.instagram.com/reel/prueba/" }] });
      }
      if (/^\/cont\d+$/.test(ruta)) return json(200, { status_code: "FINISHED", status: "Finished" });
      if (cuentaIg && ruta === `/${cuentaIg}/media_publish`) {
        estado.publicados++;
        estado.publicadosEn.push(cuentaIg);
        return json(200, { id: "med1" });
      }
      if (ruta === "/med1") return json(200, { permalink: "https://www.instagram.com/reel/prueba/", media_url: `${BASE}/video.mp4` });
      return json(404, { error: { message: `ruta falsa no prevista ${ruta}` } });
    }
    // Buffer (GraphQL)
    if (p === "/buffer") {
      const q = JSON.parse(buf.toString());
      estado.buffer.push({ auth: req.headers.authorization, query: q.query, variables: q.variables });
      // Dos cuentas de Buffer: la de la marca principal y otra aparte (la de la segunda marca), cada una con sus canales.
      const segundaCuenta = req.headers.authorization === `Bearer ${CLAVE_BUFFER_2}`;
      if (req.headers.authorization !== `Bearer ${CLAVE_BUFFER}` && !segundaCuenta) return json(200, { errors: [{ message: "Unauthorized", extensions: { code: "UNAUTHORIZED" } }] });
      if (/organizations/.test(q.query)) return json(200, { data: { account: { organizations: [{ id: segundaCuenta ? "org2" : "org1", name: "Org" }] } } });
      if (/channels\(/.test(q.query)) {
        return json(200, {
          data: {
            channels: segundaCuenta
              ? [
                  { id: "ch-tt2", name: "cuenta_tiktok_dos", displayName: "cuenta_tiktok_dos", service: "tiktok", isQueuePaused: false },
                  { id: "ch-yt2", name: "canal2", displayName: "Canal Dos", service: "youtube", isQueuePaused: false },
                ]
              : [
                  { id: "ch-tt", name: "cuenta_tiktok", displayName: "cuenta_tiktok", service: "tiktok", isQueuePaused: false },
                  { id: "ch-yt", name: "canal", displayName: "Canal de Prueba", service: "youtube", isQueuePaused: false },
                ],
          },
        });
      }
      if (/createPost/.test(q.query)) {
        const md = q.variables.input.metadata || {};
        if (estado.rechazarIa && (md.tiktok?.isAiGenerated || md.youtube?.isAiGenerated)) return json(200, { errors: [{ message: "Unknown field isAiGenerated" }] });
        const id = `post${++contador}`;
        return json(200, { data: { createPost: { post: { id, status: q.variables.input.saveToDraft ? "draft" : "sending" } } } });
      }
      if (/deletePost/.test(q.query)) {
        estado.borrados.push(q.variables.input.id);
        return json(200, { data: { deletePost: { __typename: "PostActionSuccess" } } });
      }
      if (/post\(input/.test(q.query)) {
        const id = q.query.match(/id: "([^"]+)"/)[1];
        return json(200, { data: { post: { id, status: "sent", externalLink: `https://ejemplo.com/${id}` } } });
      }
      return json(200, { errors: [{ message: "consulta no prevista" }] });
    }
    // n8n
    if (p === "/healthz") return json(200, { status: "ok" });
    m = p.match(/^\/api\/v1\/workflows(?:\/([^/]+))?(\/activate)?$/);
    if (m) {
      estado.n8nApi.push({ metodo: req.method, ruta: p, clave: req.headers["x-n8n-api-key"], cuerpo: buf.length ? JSON.parse(buf.toString()) : null });
      if (req.headers["x-n8n-api-key"] !== "CLAVE_N8N_DE_PRUEBA") return json(401, { message: "unauthorized" });
      if (req.method === "GET" && !m[1]) return json(200, { data: estado.flujos.map((f) => ({ id: f.id, name: f.name })) });
      if (req.method === "POST" && !m[1]) {
        const cuerpo = JSON.parse(buf.toString());
        const extra = Object.keys(cuerpo).filter((k) => !["name", "nodes", "connections", "settings"].includes(k));
        if (extra.length) return json(400, { message: `request/body must NOT have additional properties: ${extra.join(", ")}` });
        const f = { id: `wf${estado.flujos.length + 1}`, ...cuerpo, activo: false };
        estado.flujos.push(f);
        return json(200, f);
      }
      const f = estado.flujos.find((x) => x.id === m[1]);
      if (!f) return json(404, { message: "not found" });
      if (req.method === "PUT") {
        Object.assign(f, JSON.parse(buf.toString()));
        return json(200, f);
      }
      if (req.method === "POST" && m[2]) {
        f.activo = true;
        return json(200, f);
      }
    }
    if (p.startsWith("/webhook/")) {
      // n8nFalla: n8n caído (las respuestas de Telegram quedan en cola y se reintentan).
      if (estado.n8nFalla) return json(503, { message: "n8n caído" });
      estado.n8n.push({ ruta: p, datos: JSON.parse(buf.toString() || "{}") });
      return json(200, { ok: true });
    }
    // Tienda
    if (p === "/producto/woo" || p === "/producto/ld") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(p.endsWith("woo") ? HTML_WOO() : HTML_LD());
    }
    m = p.match(/^\/img\/(\d)(?:-300x300)?\.jpg$/);
    if (m) {
      res.writeHead(200, { "content-type": "image/jpeg" });
      return res.end(FOTOS[Number(m[1]) - 1]);
    }
    if (p === "/video.mp4") {
      res.writeHead(200, { "content-type": "video/mp4" });
      return res.end(VIDEO);
    }
    json(404, { error: "no existe" });
  } catch (e) {
    json(500, { error: e.message });
  }
});
await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
BASE = `http://127.0.0.1:${servidor.address().port}`;

// ---------- Configuración de prueba (todo en la carpeta temporal) ----------
const ARCHIVO_NEGOCIO = path.join(TMP, "negocio.json");
const NEGOCIO = {
  nombre: "MARCA DE PRUEBA",
  web: "https://www.marca-prueba.com.ar/tienda/",
  que_vende: "una fábrica de tazas y remeras para comercios",
  publico: "comercios y emprendedores de Argentina",
  cuentas: { instagram: "@cuenta_prueba" },
  hora_publicacion: "00:00",
  zona_horaria: "America/Argentina/Buenos_Aires",
  whatsapp: "11 5555-5555",
  estilo: "cajas",
  colores: { principal: "#E11D48", oscuro: "#111827" },
  palabras_prohibidas: ["Córdoba"],
  reglas_textos: "Nunca digas de dónde es la empresa.",
  producto_prueba: { producto: "Taza de cerámica 350 ml x6 unid", link: `${BASE}/producto/woo`, linea: "tazas" },
  pausado: false,
};
const escribirNegocio = async (cambios = {}) => {
  await fs.writeFile(ARCHIVO_NEGOCIO, JSON.stringify({ ...NEGOCIO, ...cambios }, null, 2));
  const t = new Date(Date.now() + Math.floor(Math.random() * 100000));
  await fs.utimes(ARCHIVO_NEGOCIO, t, t);
};
await escribirNegocio();
const LINEAS = {
  tazas: { nombre: "Tazas", etiqueta: "Tazas", hashtags: ["#tazas", "#ceramica"], beneficios: ["Envíos a todo el país"], palabras_prohibidas: ["barata"] },
  remeras: { nombre: "Remeras", etiqueta: "Remeras", color_fondo: "#1E3A8A", color_tinta: "#FFFFFF", color_acento: "#FBBF24", color_acento_tinta: "#1E3A8A" },
  default: { nombre: "Productos", etiqueta: "" },
};
await fs.writeFile(path.join(TMP, "lineas.json"), JSON.stringify(LINEAS, null, 2));
await fs.writeFile(path.join(TMP, ".env.prueba"), "", { mode: 0o600 });

const ENTORNO = {
  VIDEOS_ENV: path.join(TMP, ".env.prueba"),
  VIDEOS_NEGOCIO: ARCHIVO_NEGOCIO,
  // Las otras marcas (marcas/<nombre>/) van en la carpeta temporal; hasta las pruebas de varias marcas no hay ninguna.
  VIDEOS_MARCAS: path.join(TMP, "marcas"),
  CARPETA_SALIDA: path.join(TMP, "salida"),
  CARPETA_DATOS: path.join(TMP, "datos"),
  CARPETA_TRABAJOS: path.join(TMP, "trabajos"),
  MOTOR_CLAVE: CLAVE_MOTOR,
  TELEGRAM_BOT_TOKEN: TOKEN_TG,
  TELEGRAM_CHAT_ID: CHAT,
  TELEGRAM_API_BASE: `${BASE}/tg`,
  GEMINI_API_KEY: CLAVE_GEMINI,
  GEMINI_API_BASE: `${BASE}/gemini`,
  GEMINI_MODELO: "gemini-de-prueba",
  GEMINI_ESPERA_MS: "20",
  N8N_WEBHOOK_RESPUESTAS: `${BASE}/webhook/videos-redes-respuesta`,
  PLANILLA_ID: "PLANILLA_DE_PRUEBA",
  IG_USER_ID: "ig1",
  IG_TOKEN: "EAA_TOKEN_DE_PAGINA",
  IG_API_BASE: `${BASE}/graph`,
  IG_API_BASE_CONECTAR: `${BASE}/graph`,
  IG_VIA: "facebook",
  IG_RUPLOAD_BASE: `${BASE}/rupload`,
  IG_ESPERA_MS: "50",
  BUFFER_API_KEY: CLAVE_BUFFER,
  BUFFER_API_URL: `${BASE}/buffer`,
  BUFFER_YOUTUBE: "Canal de Prueba",
  WP_URL: "",
  HYPERFRAMES_NO_TELEMETRY: "1",
};
Object.assign(process.env, ENTORNO);

function correrNode(script, args = [], { entrada = "", env = {}, timeoutMs = 180000 } = {}) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(RAIZ, script), ...args], { cwd: RAIZ, env: { ...process.env, ...env }, stdio: ["pipe", "pipe", "pipe"] });
    let salida = "";
    p.stdout.on("data", (d) => (salida += d));
    p.stderr.on("data", (d) => (salida += d));
    const reloj = setTimeout(() => p.kill("SIGKILL"), timeoutMs);
    p.on("close", (codigo) => {
      clearTimeout(reloj);
      resolve({ codigo, salida });
    });
    p.stdin.end(entrada);
  });
}

// Los módulos se cargan después de preparar el entorno (la configuración se lee al importarlos).
const { CONFIG, RUTAS, refrescarNegocio, conMarca, nombresDeMarcas } = await import("../motor/config.mjs");
RUTAS.lineas = path.join(TMP, "lineas.json");
const { planificar, publicarPendientes, generar } = await import("../motor/flujo.mjs");
const { controlar, escribirTextos, modoTextos, GEMINI_RESPALDO, modelosGemini, reiniciarGemini, TUTEO } = await import("../motor/textos.mjs");
const { textosDePlantilla } = await import("../motor/plantillas.mjs");
const { analizarPagina } = await import("../motor/pagina.mjs");
const { armarPrecio } = await import("../motor/precio.mjs");
const { publicarReel, probarSubida, instagramConfigurado } = await import("../motor/instagram.mjs");
const { canalesBuffer, mandarARedes, probarEnvio, revisarRedes, bufferConfigurado } = await import("../motor/buffer.mjs");
const { enviarRevision, iniciarEscucha, detenerEscucha, reintentarPendientes, telegramConfigurado, pedirHacerAhora, cerrarAvisoEspera, seguirCadena } = await import("../motor/telegram.mjs");
const espera = await import("../motor/espera.mjs");
const { fechaLocal, sumarDias } = await import("../motor/util.mjs");
const hoy = fechaLocal();

console.log(`Pruebas del motor (carpeta temporal: ${TMP})\n`);

// ---------- 1. Datos del negocio ----------
await probar("negocio.json se lee", async () => {
  ver(
    "negocio.json se lee (marca, web para mostrar, hora, estilo, colores)",
    CONFIG.marca === "MARCA DE PRUEBA" && CONFIG.web === "marca-prueba.com.ar" && CONFIG.horaPublicacion === "00:00" && CONFIG.estilo === "cajas" && CONFIG.colores.principal === "#E11D48",
    JSON.stringify({ marca: CONFIG.marca, web: CONFIG.web, hora: CONFIG.horaPublicacion, estilo: CONFIG.estilo }),
  );
  await escribirNegocio({ pausado: true, estilo: "clasico" });
  const cambio = refrescarNegocio();
  ver("negocio.json se vuelve a leer solo cuando cambia (pausa y estilo)", cambio && CONFIG.pausado && CONFIG.estilo === "clasico" && RUTAS.plantilla.endsWith(`${path.sep}plantilla`));
  ver("Sin cambios, no lo vuelve a leer", refrescarNegocio() === false);
  await fs.writeFile(ARCHIVO_NEGOCIO, "{ esto no es json");
  await fs.utimes(ARCHIVO_NEGOCIO, new Date(), new Date(Date.now() + 5000));
  refrescarNegocio();
  ver("Un negocio.json roto se avisa en vez de romper el motor", Boolean(CONFIG.errorNegocio));
  await escribirNegocio();
  refrescarNegocio();
  ver("Vuelve a la normalidad al corregirlo", !CONFIG.errorNegocio && !CONFIG.pausado && CONFIG.estilo === "cajas");
});

// ---------- 2. Planificar ----------
await probar("planificar", async () => {
  const productos = [
    { producto: "Taza A 350 ml", linea: "tazas", link: `${BASE}/producto/woo` },
    { producto: "Taza B 500 ml", linea: "tazas" },
    { producto: "Remera A", linea: "remeras" },
    { producto: "Gorra", linea: "remeras", activo: "NO" },
  ];
  const r = planificar({ productos, calendario: [] }, hoy);
  const todas = [...r.filas_nuevas, ...r.a_generar];
  const lineasDelPlan = [...todas].sort((a, b) => a.fecha.localeCompare(b.fecha)).map((x) => x.linea);
  const alterna = lineasDelPlan.every((l, i) => i === 0 || l !== lineasDelPlan[i - 1]);
  ver(`Planifica ${CONFIG.diasAdelante + 1} días rotando entre las líneas de la hoja (sin rotación en negocio.json)`, todas.length === CONFIG.diasAdelante + 1 && alterna, lineasDelPlan.join(","));
  ver("Un producto con activo = NO no sale", !todas.some((x) => x.producto === "Gorra"));
  ver(`Genera como máximo ${CONFIG.maxPorCorrida} por vuelta, con el link del producto`, r.a_generar.length === CONFIG.maxPorCorrida && r.a_generar.some((x) => x.link));
  CONFIG.pausado = true;
  const p = planificar({ productos, calendario: [] }, hoy);
  CONFIG.pausado = false;
  ver("En pausa no agenda ni genera nada", p.filas_nuevas.length === 0 && p.a_generar.length === 0);
});

// ---------- 3. Control de textos ----------
await probar("control de textos", async () => {
  const base = { etiqueta: "Tazas", p1: "Tu café en la taza justa", p2_titulo: "Taza de cerámica", p2_punto_1: "350 ml", p2_punto_2: "", p2_punto_3: "", p3_titulo: "Pedilas hoy", p3_sub: "Todo el catálogo", caption: "Mirá la web." };
  const ctx = { mostrarPrecio: false, lineaClave: "tazas" };
  ver("Textos correctos pasan el control", controlar(base, ctx).length === 0, controlar(base, ctx).join("; "));
  ver("Palabra prohibida del negocio (sin importar tildes)", controlar({ ...base, caption: "Fábrica en Cordoba" }, ctx).some((x) => x.includes("Córdoba")));
  ver("Palabra prohibida de la línea", controlar({ ...base, p1: "La taza más barata" }, ctx).some((x) => x.includes("barata")));
  ver("Tuteo", controlar({ ...base, p3_titulo: "Pide la tuya" }, ctx).some((x) => x.includes("voseo")));
  ver("Signos de exclamación en pantalla", controlar({ ...base, p1: "¡Llegaron!" }, ctx).some((x) => x.includes("exclamación")));
  ver("Teléfono", controlar({ ...base, caption: "Llamá al 351 444-5555" }, ctx).some((x) => x.includes("teléfono")));
  ver("Precio con mostrar_precio en NO", controlar({ ...base, p2_punto_1: "$ 12.500" }, ctx).some((x) => x.includes("precio")));
});

// ---------- 4. Plantillas de textos (sin IA) ----------
await probar("plantillas de textos", async () => {
  let problemas = [];
  let distintas = 0;
  for (let d = 0; d < 60; d++) {
    const datos = { fecha: sumarDias(hoy, d), producto: "Taza de cerámica 350 ml x6 unid", lineaClave: "tazas", linea: LINEAS.tazas, detalles: "Color negro", mostrarPrecio: false, precio: "" };
    const t = textosDePlantilla(datos);
    const re = textosDePlantilla({ ...datos, anteriores: t });
    if (t.p1 !== re.p1 || t.p3_titulo !== re.p3_titulo || t.caption !== re.caption) distintas++;
    problemas = problemas.concat(controlar(t, { mostrarPrecio: false, lineaClave: "tazas" }), controlar(re, { mostrarPrecio: false, lineaClave: "tazas" }));
  }
  ver("Las plantillas genéricas arman textos que pasan el control (60 días, con rehacer)", problemas.length === 0, [...new Set(problemas)].join("; "));
  ver("Al rehacer cambian los textos", distintas >= 50, `${distintas} de 60`);
});

// ---------- 5. Página del producto y precio ----------
await probar("página del producto", async () => {
  const w = analizarPagina(HTML_WOO(), `${BASE}/producto/woo`);
  ver("WooCommerce: título, descripción, precio y fotos", w.titulo === "Taza de cerámica 350 ml x6 unid" && /lavavajillas/.test(w.descripcion) && /12\.500/.test(w.precio) && w.imagenes.length === 3, JSON.stringify(w));
  const l = analizarPagina(HTML_LD(), `${BASE}/producto/ld`);
  ver(
    "Datos estándar (JSON-LD, Tiendanube/Shopify): título, descripción, precio y fotos",
    l.titulo === "Remera de algodón" && /algodón peinado/.test(l.descripcion) && l.precio === "$9.395" && l.imagenes.includes(`${BASE}/img/2.jpg`) && l.imagenes.includes(`${BASE}/img/3.jpg`),
    JSON.stringify(l),
  );
  const precio = armarPrecio("$ 12.500,00", "Taza de cerámica 350 ml x6 unid", "2026-11-23");
  ver("Precio: total, por unidad y mes", precio?.texto === "$12.500" && /por unidad/.test(precio?.unidad) && precio?.mes === "Precio de noviembre 2026", JSON.stringify(precio));
});

// ---------- 6. Textos con Gemini ----------
await probar("Gemini", async () => {
  const datos = { fecha: hoy, producto: "Taza de cerámica 350 ml x6 unid", lineaClave: "tazas", linea: LINEAS.tazas, informacion: "Taza de cerámica blanca de 350 ml", detalles: "", precio: "", mostrarPrecio: false };
  const r = await escribirTextos(datos);
  const sistema = estado.gemini.at(-1)?.datos?.systemInstruction?.parts?.[0]?.text || "";
  ver("Gemini escribe los textos", r.origen === "gemini" && r.textos.p1 === TEXTOS_BUENOS.p1, JSON.stringify(r.avisos));
  ver("Las instrucciones llevan los datos y las reglas del negocio", sistema.includes("MARCA DE PRUEBA") && sistema.includes("tazas y remeras") && sistema.includes("Nunca digas de dónde es la empresa") && sistema.includes("Córdoba") && !/\{[A-Z_]+\}/.test(sistema));
  ver("La clave va en el encabezado, no en la dirección", estado.gemini.at(-1)?.clave === CLAVE_GEMINI);
  const antes = estado.gemini.length;
  estado.geminiRespuestas.push(JSON.stringify({ ...TEXTOS_BUENOS, caption: "Somos de Córdoba" }), JSON.stringify(TEXTOS_BUENOS));
  const r2 = await escribirTextos(datos);
  ver("Si Gemini rompe una regla, se lo corrige y vuelve a pedir", r2.origen === "gemini" && estado.gemini.length - antes === 2 && !/C[oó]rdoba/.test(r2.textos.caption));
});

// ---------- 6b. Gemini saturado: modelos de reserva ----------
await probar("Gemini de reserva", async () => {
  const datos = { fecha: hoy, producto: "Taza de cerámica 350 ml x6 unid", lineaClave: "tazas", linea: LINEAS.tazas, informacion: "Taza de cerámica blanca de 350 ml", detalles: "", precio: "", mostrarPrecio: false };
  const [gemma31, lite35, gemma26] = GEMINI_RESPALDO;
  const modelos = (desde) => estado.gemini.slice(desde).map((x) => x.modelo).join();
  ver("La reserva es gratis con la misma clave: primero Gemma 4 31B, después Flash-Lite", /^gemma-4-31b/.test(gemma31) && /flash-lite/.test(lite35) && /^gemma-/.test(gemma26) && /flash-lite/.test(GEMINI_RESPALDO[3]));

  reiniciarGemini();
  let antes = estado.gemini.length;
  estado.geminiFallas["gemini-de-prueba"] = [503, 503];
  const r1 = await escribirTextos(datos);
  ver(
    "Gemini saturado (503): reintenta una vez y escribe el primero de reserva (sin lo que piensa), con aviso",
    r1.origen === "gemini" && r1.textos.p1 === TEXTOS_BUENOS.p1 && modelos(antes) === ["gemini-de-prueba", "gemini-de-prueba", gemma31].join() &&
      r1.avisos.includes(`Textos con ${gemma31}: gemini-de-prueba estaba saturado.`),
    JSON.stringify({ modelos: modelos(antes), avisos: r1.avisos }),
  );

  antes = estado.gemini.length;
  const r2 = await escribirTextos(datos);
  ver(
    "Durante un rato el saturado va al final: el próximo pedido arranca por el de reserva",
    modelos(antes) === gemma31 && r2.avisos.includes(`Textos con ${gemma31}: gemini-de-prueba estaba saturado.`),
    JSON.stringify({ modelos: modelos(antes), avisos: r2.avisos }),
  );

  reiniciarGemini();
  antes = estado.gemini.length;
  estado.geminiFallas["gemini-de-prueba"] = [429];
  estado.geminiFallas[gemma31] = [503, 503];
  estado.geminiFallas[lite35] = [{ status: 429, message: "Quota exceeded for metric: generate_content_free_tier_requests, limit: 0" }];
  estado.geminiSinInstrucciones.add(gemma26);
  const r3 = await escribirTextos(datos);
  const ultimo = estado.gemini.at(-1)?.datos;
  ver(
    "Sin cupo (429), saturado o sin plan gratis: sigue con los de reserva",
    r3.origen === "gemini" && r3.textos.p1 === TEXTOS_BUENOS.p1 && modelos(antes) === ["gemini-de-prueba", gemma31, gemma31, lite35, gemma26, gemma26].join(),
    JSON.stringify(modelos(antes)),
  );
  ver(
    "Si un modelo no acepta instrucciones aparte, van al principio del pedido",
    !ultimo?.systemInstruction && !ultimo?.generationConfig?.responseMimeType && /MARCA DE PRUEBA/.test(ultimo?.contents?.[0]?.parts?.[0]?.text || "") && r3.avisos.includes(`Textos con ${gemma26}: gemini-de-prueba se quedó sin cupo.`),
    JSON.stringify(r3.avisos),
  );
  estado.geminiSinInstrucciones.clear();

  // A Flash-Lite se le pide que piense; si no lo acepta, va sin eso.
  reiniciarGemini();
  CONFIG.gemini.respaldo = [lite35];
  antes = estado.gemini.length;
  estado.geminiFallas["gemini-de-prueba"] = [503, 503];
  estado.geminiFallas[lite35] = [{ status: 400, message: 'Invalid JSON payload received. Unknown name "thinkingLevel"' }];
  const r4 = await escribirTextos(datos);
  const pedidosLite = estado.gemini.slice(antes).filter((x) => x.modelo === lite35).map((x) => x.datos.generationConfig);
  ver(
    "A Flash-Lite le pide que piense (medium) y, si no lo acepta, vuelve a pedir sin eso",
    r4.origen === "gemini" && pedidosLite.length === 2 && pedidosLite[0]?.thinkingConfig?.thinkingLevel === "medium" && !pedidosLite[1]?.thinkingConfig,
    JSON.stringify(pedidosLite),
  );
  CONFIG.gemini.respaldo = [];

  reiniciarGemini();
  for (const mod of modelosGemini()) estado.geminiFallas[mod] = [503, 503];
  const r5 = await escribirTextos(datos);
  ver(
    "Si están todos saturados, salen las plantillas y el aviso dice qué pasó, corto y en castellano",
    r5.origen !== "gemini" && r5.avisos.some((a) => /probé 5 modelo\(s\) y ninguno anduvo: gemini-de-prueba estaba saturado/.test(a)),
    JSON.stringify(r5.avisos),
  );

  reiniciarGemini();
  const base = CONFIG.gemini.base;
  CONFIG.gemini.base = "http://127.0.0.1:9";
  const t0 = Date.now();
  const r6 = await escribirTextos(datos);
  CONFIG.gemini.base = base;
  ver("Sin internet no pierde tiempo probando los demás modelos", r6.origen !== "gemini" && Date.now() - t0 < 5000 && r6.avisos.some((a) => /No pude conectar/.test(a)), JSON.stringify(r6.avisos));

  CONFIG.gemini.respaldo = ["otro-de-prueba"];
  ver("GEMINI_RESPALDO en el .env cambia la lista de reserva", modelosGemini().join() === "gemini-de-prueba,otro-de-prueba", modelosGemini().join());
  CONFIG.gemini.respaldo = [];

  reiniciarGemini();
  estado.geminiFallas["gemini-de-prueba"] = [404];
  const r7 = await escribirTextos(datos);
  antes = estado.gemini.length;
  await escribirTextos(datos);
  ver(
    "Si el modelo configurado no existe, se queda con el que anduvo (no es saturación pasajera)",
    r7.avisos.includes(`Textos con ${gemma31}: gemini-de-prueba no anda con esta clave.`) && modelos(antes) === gemma31,
    JSON.stringify({ avisos: r7.avisos, modelos: modelos(antes) }),
  );

  // Si el modelo no cumple las reglas dos veces, escribe uno de otra familia, desde cero, antes que las plantillas.
  reiniciarGemini();
  antes = estado.gemini.length;
  estado.geminiRespuestas.push(JSON.stringify({ ...TEXTOS_BUENOS, caption: "Somos de Córdoba" }), JSON.stringify({ ...TEXTOS_BUENOS, caption: "Llegamos desde Córdoba" }));
  const r8 = await escribirTextos(datos);
  ver(
    "Si los textos no pasan el control dos veces, los escribe un modelo de otra familia (no las plantillas)",
    r8.origen === "gemini" && !/C[oó]rdoba/.test(r8.textos.caption) && modelos(antes) === ["gemini-de-prueba", "gemini-de-prueba", gemma31].join() && r8.avisos.some((a) => a.startsWith(`Textos con ${gemma31}: los de gemini-de-prueba no pasaron el control (menciona`)),
    JSON.stringify({ modelos: modelos(antes), avisos: r8.avisos }),
  );
  reiniciarGemini();
  ver("No quedan fallas pendientes en el servidor falso", Object.values(estado.geminiFallas).every((x) => !x.length) && !estado.geminiRespuestas.length);
});

// ---------- 7. Instagram ----------
await probar("Instagram", async () => {
  const r = await publicarReel({ ruta: ARCHIVO_VIDEO, caption: "Prueba" });
  ver("Publica por subida directa a Meta (sin WordPress)", r.ok && r.permalink.includes("instagram.com") && estado.publicados === 1 && estado.rupload.at(-1)?.auth === "OAuth EAA_TOKEN_DE_PAGINA" && Number(estado.rupload.at(-1)?.tamano) === VIDEO.length);
  await probarSubida({ ruta: ARCHIVO_VIDEO });
  ver("ig-probar no publica (contenedor sin media_publish)", estado.publicados === 1);
  const original = CONFIG.instagram.token;
  CONFIG.instagram.token = "VENCIDO";
  let mensaje = "";
  try {
    await publicarReel({ ruta: ARCHIVO_VIDEO, caption: "x" });
  } catch (e) {
    mensaje = e.message;
  }
  CONFIG.instagram.token = original;
  ver("Error 190: avisa que hay que reconectar", /se venció o se revocó/.test(mensaje) && /ig-conectar/.test(mensaje), mensaje);
});

// ---------- 8. Buffer: TikTok y YouTube Shorts ----------
await probar("Buffer", async () => {
  const c = await canalesBuffer();
  ver("Encuentra TikTok y el canal de YouTube elegido", c.tiktok?.id === "ch-tt" && c.youtube?.id === "ch-yt");
  const antes = estado.buffer.length;
  const r = await mandarARedes({ producto: "Taza de cerámica", fecha: hoy, caption: "Texto #a #b #c #d #e #f #g", gancho: "Tu café", urlInstagram: `${BASE}/video.mp4`, ruta: ARCHIVO_VIDEO });
  const creados = estado.buffer.slice(antes).filter((x) => /createPost/.test(x.query)).map((x) => x.variables.input);
  const tt = creados.find((x) => x.channelId === "ch-tt");
  const yt = creados.find((x) => x.channelId === "ch-yt");
  ver("Manda el video a las dos redes, para publicar ya", r.ok && tt?.mode === "shareNow" && tt?.schedulingType === "automatic" && yt?.mode === "shareNow");
  ver("TikTok: hasta 5 hashtags · YouTube: título y categoría", (tt?.text.match(/#/g) || []).length === 5 && yt?.metadata?.youtube?.title?.length <= 100 && yt?.metadata?.youtube?.categoryId === "22");
  const antesBorrados = estado.borrados.length;
  const pr = await probarEnvio({ url: `${BASE}/video.mp4` });
  const borradores = estado.buffer.filter((x) => /createPost/.test(x.query) && x.variables.input.saveToDraft).map((x) => x.variables.input);
  ver("redes-probar: borradores con aviso (no automáticos) y los borra", pr.length === 2 && pr.every((x) => x.ok && x.borrado) && borradores.every((x) => x.schedulingType === "notification") && estado.borrados.length - antesBorrados === 2);
  const msgs = estado.telegram.length;
  await revisarRedes();
  const avisos = estado.telegram.slice(msgs).map((x) => x.datos.text || "").join("\n");
  ver("Avisa por Telegram cuando cada red publica", /Salió en TikTok/.test(avisos) && /Salió en YouTube/.test(avisos), avisos);
});

// ---------- 9. Publicar el aprobado del día ----------
await probar("publicar", async () => {
  await fs.mkdir(RUTAS.salida, { recursive: true });
  const archivo = `${hoy}_taza-de-ceramica.mp4`;
  await fs.copyFile(ARCHIVO_VIDEO, path.join(RUTAS.salida, archivo));
  const fila = { fecha: hoy, estado: "aprobado", producto: "Taza de cerámica", archivo, caption: "Texto", p1: "Tu café" };
  const horaOriginal = CONFIG.horaPublicacion;
  CONFIG.horaPublicacion = "24:00";
  const temprano = await publicarPendientes({ calendario: [fila] });
  CONFIG.horaPublicacion = horaOriginal;
  ver("Antes de la hora no publica", temprano.filas.length === 0 && /hora/.test(temprano.nota || ""));
  CONFIG.pausado = true;
  const pausa = await publicarPendientes({ calendario: [fila] });
  CONFIG.pausado = false;
  ver("En pausa no publica", pausa.filas.length === 0 && /pausa/i.test(pausa.nota || ""));
  const antes = estado.publicados;
  const r = await publicarPendientes({ calendario: [fila, { ...fila, fecha: sumarDias(hoy, -1) }] });
  ver("Publica solo el aprobado de hoy, en Instagram y por Buffer", r.filas.length === 1 && r.filas[0].estado === "publicado" && estado.publicados === antes + 1 && /Buffer/.test(r.filas[0].nota), JSON.stringify(r));
});

// ---------- 10. Telegram ----------
await probar("Telegram", async () => {
  await enviarRevision({ fecha: sumarDias(hoy, 3), producto: "Taza", ruta: ARCHIVO_VIDEO, caption: "Texto del posteo" });
  const video = estado.telegram.filter((x) => x.metodo === "sendVideo").at(-1)?.datos?.multipart || "";
  ver("Manda el video con Aprobar / Rehacer y la hora de publicación", video.includes("Aprobar") && video.includes("Rehacer") && video.includes("a las 00:00"));
  const fecha = sumarDias(hoy, 3);
  estado.updates.push(
    { update_id: 1, callback_query: { id: "a", data: `ok|${fecha}`, message: { chat: { id: Number(CHAT) }, message_id: 5 } } },
    { update_id: 2, callback_query: { id: "b", data: `re|${fecha}`, message: { chat: { id: 999 }, message_id: 6 } } },
    { update_id: 3, message: { text: "/id", chat: { id: 4242 } } },
  );
  iniciarEscucha().catch(() => {});
  for (let i = 0; i < 40 && !estado.telegram.some((x) => x.metodo === "sendMessage" && /4242/.test(x.datos.text || "")); i++) await esperar(100);
  detenerEscucha();
  await esperar(300);
  ver("Aprobar avisa a n8n, con la clave del motor", estado.n8n.length === 1 && estado.n8n[0].datos.estado === "aprobado" && estado.n8n[0].datos.fecha === fecha && estado.n8n[0].datos.clave === CLAVE_MOTOR, JSON.stringify(estado.n8n));
  ver("Los botones de otro chat no cambian nada", !estado.n8n.some((x) => x.datos.estado === "rehacer"));
  const id = estado.telegram.find((x) => x.metodo === "sendMessage" && /4242/.test(x.datos.text || ""));
  ver("/id contesta el número y cómo cargarlo", Boolean(id) && /cargar-clave -- TELEGRAM_CHAT_ID --valor 4242/.test(id.datos.text));
});

// ---------- 11. Comandos (procesos aparte) ----------
await probar("cargar-clave", async () => {
  const envArchivo = path.join(TMP, ".env.claves");
  const env = { VIDEOS_ENV: envArchivo };
  await correrNode("motor/cargar-clave.mjs", ["PLANILLA_ID", "--valor", "abc123"], { env });
  const rSecreta = await correrNode("motor/cargar-clave.mjs", ["GEMINI_API_KEY", "--valor", "no-va"], { env });
  const rGenerar = await correrNode("motor/cargar-clave.mjs", ["MOTOR_CLAVE", "--generar"], { env });
  const rOculta = await correrNode("motor/cargar-clave.mjs", ["GEMINI_API_KEY"], { env, entrada: "clave-super-secreta\n" });
  const rLista = await correrNode("motor/cargar-clave.mjs", ["--lista"], { env });
  const rVer = await correrNode("motor/cargar-clave.mjs", ["PLANILLA_ID", "--ver"], { env });
  const rVerSecreta = await correrNode("motor/cargar-clave.mjs", ["GEMINI_API_KEY", "--ver"], { env });
  await correrNode("motor/cargar-clave.mjs", ["N8N_API_KEY"], { env, entrada: "temporal\n" });
  const rBorrar = await correrNode("motor/cargar-clave.mjs", ["N8N_API_KEY", "--borrar"], { env });
  const contenido = await fs.readFile(envArchivo, "utf8");
  const modo = statSync(envArchivo).mode & 0o777;
  const motor = (contenido.match(/^MOTOR_CLAVE=([0-9a-f]+)$/m) || [])[1] || "";
  ver("--valor guarda lo que no es secreto, con permisos 600", /^PLANILLA_ID=abc123$/m.test(contenido) && modo === 0o600, `${modo.toString(8)}`);
  ver("--valor no acepta claves secretas", rSecreta.codigo !== 0 && !contenido.includes("no-va"));
  ver("--generar crea una clave al azar y no la muestra", motor.length === 64 && !rGenerar.salida.includes(motor));
  ver("Pide la clave sin mostrarla y la guarda", /^GEMINI_API_KEY=clave-super-secreta$/m.test(contenido) && !rOculta.salida.includes("clave-super-secreta"));
  ver("--lista muestra los nombres, no los valores", /✅ GEMINI_API_KEY/.test(rLista.salida) && !rLista.salida.includes("clave-super-secreta") && !rLista.salida.includes(motor));
  ver("--ver muestra lo que no es secreto y se niega con lo secreto", /PLANILLA_ID=abc123/.test(rVer.salida) && !rVerSecreta.salida.includes("clave-super-secreta"));
  ver("--borrar saca una clave temporal y deja las demás", rBorrar.codigo === 0 && !/N8N_API_KEY/.test(contenido) && /GEMINI_API_KEY=/.test(contenido));
});

await probar("cargar-clave: el chat y el token de Telegram no se confunden", async () => {
  const envArchivo = path.join(TMP, ".env.telegram");
  const env = { VIDEOS_ENV: envArchivo };
  // Con la forma de un token de bot, pero corto: no es un token real ni lo confunde un buscador de secretos.
  const PARECIDO = "12345:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef";
  const rValor = await correrNode("motor/cargar-clave.mjs", ["TELEGRAM_CHAT_ID", "--valor", PARECIDO], { env });
  const rOculto = await correrNode("motor/cargar-clave.mjs", ["TELEGRAM_CHAT_ID"], { env, entrada: `${PARECIDO}\n` });
  const rLetras = await correrNode("motor/cargar-clave.mjs", ["TELEGRAM_CHAT_ID", "--valor", "mi-chat"], { env });
  const rTokenMalo = await correrNode("motor/cargar-clave.mjs", ["TELEGRAM_BOT_TOKEN"], { env, entrada: "no-es-un-token\n" });
  const contenido = await fs.readFile(envArchivo, "utf8").catch(() => "");
  ver(
    "Un token pegado como número del chat no se guarda ni se muestra, y dice cómo cambiarlo",
    rValor.codigo !== 0 && rOculto.codigo !== 0 && /parece el token del bot/.test(rValor.salida) && /\/revoke/.test(rOculto.salida) &&
      ![rValor.salida, rOculto.salida, contenido].some((x) => x.includes(PARECIDO)),
    rValor.salida + rOculto.salida,
  );
  ver("Un chat que no son dígitos tampoco se guarda", rLetras.codigo !== 0 && /solo dígitos/.test(rLetras.salida) && !contenido.includes("mi-chat"));
  ver("Un token de bot sin la forma de @BotFather no se guarda", rTokenMalo.codigo !== 0 && /no parece el token/.test(rTokenMalo.salida) && !contenido.includes("no-es-un-token"));
  const rChat = await correrNode("motor/cargar-clave.mjs", ["TELEGRAM_CHAT_ID", "--valor", "4242"], { env });
  const rGrupo = await correrNode("motor/cargar-clave.mjs", ["TELEGRAM_CHAT_ID", "--valor", "-1001234567890"], { env });
  const rToken = await correrNode("motor/cargar-clave.mjs", ["TELEGRAM_BOT_TOKEN"], { env, entrada: `${PARECIDO}\n` });
  const final = await fs.readFile(envArchivo, "utf8");
  ver(
    "El número de un chat o de un grupo y un token con la forma correcta sí se guardan",
    rChat.codigo === 0 && rGrupo.codigo === 0 && rToken.codigo === 0 && /^TELEGRAM_CHAT_ID=-1001234567890$/m.test(final) && /^TELEGRAM_BOT_TOKEN=/m.test(final) && !rToken.salida.includes(PARECIDO),
    rChat.salida + rGrupo.salida + rToken.salida,
  );
});

await probar("ig-conectar", async () => {
  const envArchivo = path.join(TMP, ".env.ig");
  await fs.writeFile(envArchivo, "IG_USER_ID=\nIG_TOKEN=\n", { mode: 0o600 });
  const r = await correrNode("motor/ig-conectar.mjs", [], { env: { VIDEOS_ENV: envArchivo, IG_USER_ID: "", IG_TOKEN: "" }, entrada: "EAA_TOKEN_DE_USUARIO_LARGO\n" });
  const contenido = await fs.readFile(envArchivo, "utf8");
  ver("Cambia el token de usuario por el de la página y lo guarda", r.codigo === 0 && /^IG_USER_ID=ig1$/m.test(contenido) && /^IG_TOKEN=EAA_TOKEN_DE_PAGINA$/m.test(contenido), r.salida);
  ver("No muestra los tokens", !r.salida.includes("EAA_TOKEN"));
});

await probar("armar el flujo de n8n", async () => {
  const destino = path.join(TMP, "flujo.json");
  const r = await correrNode("motor/armar-n8n.mjs", [], { env: { VIDEOS_FLUJO: destino, MOTOR_URL_PARA_N8N: "http://172.31.250.1:8099" } });
  const flujo = JSON.parse(await fs.readFile(destino, "utf8"));
  const modo = statSync(destino).mode & 0o777;
  const tipos = flujo.nodes.map((n) => n.type);
  const webhook = flujo.nodes.find((n) => n.type === "n8n-nodes-base.webhook");
  const motor = flujo.nodes.find((n) => n.name === "Motor: generar video");
  ver(
    "Flujo completo para la marca, con permisos 600",
    r.codigo === 0 && modo === 0o600 && flujo.name === "Videos diarios MARCA DE PRUEBA" && tipos.filter((t) => t === "n8n-nodes-base.googleSheets").length === 7 && flujo.settings.timezone === "America/Argentina/Buenos_Aires",
    r.salida,
  );
  ver("Webhook de respuestas y motor con su clave", webhook?.parameters?.path === "videos-redes-respuesta" && motor?.parameters?.url === "http://172.31.250.1:8099/generar" && motor?.parameters?.headerParameters?.parameters?.[0]?.value === CLAVE_MOTOR);
  ver("Cuatro disparadores: cada hora, cada 15 min, lunes y webhook", ["0 8-21 * * *", "*/15 8-23 * * *", "0 10 * * 1"].every((c) => JSON.stringify(flujo).includes(c)) && Boolean(webhook));
  const sinClave = await correrNode("motor/armar-n8n.mjs", ["--importar"], { env: { VIDEOS_FLUJO: destino, N8N_API_KEY: "" } });
  ver("--importar sin la clave de n8n avisa y no hace nada", sinClave.codigo !== 0 && estado.n8nApi.length === 0, sinClave.salida);
  const env = { VIDEOS_FLUJO: destino, N8N_API_KEY: "CLAVE_N8N_DE_PRUEBA" };
  const primera = await correrNode("motor/armar-n8n.mjs", ["--importar"], { env });
  const segunda = await correrNode("motor/armar-n8n.mjs", ["--importar"], { env });
  ver(
    "--importar sube el flujo, lo activa y la segunda vez lo actualiza (no lo duplica)",
    primera.codigo === 0 && segunda.codigo === 0 && estado.flujos.length === 1 && estado.flujos[0].activo && /importado/.test(primera.salida) && /actualizado/.test(segunda.salida) && estado.n8nApi.some((x) => x.metodo === "PUT"),
    primera.salida + segunda.salida,
  );
  ver("--importar no muestra la clave del motor ni la de n8n", ![primera.salida, segunda.salida].some((s) => s.includes(CLAVE_MOTOR) || s.includes("CLAVE_N8N_DE_PRUEBA")));
});

await probar("ig-probar y redes-probar", async () => {
  const antes = estado.publicados;
  const ig = await correrNode("motor/ig-probar.mjs", [ARCHIVO_VIDEO]);
  const redes = await correrNode("motor/redes-probar.mjs");
  ver("ig-probar sube sin publicar", ig.codigo === 0 && /No se publicó nada/.test(ig.salida) && estado.publicados === antes, ig.salida);
  ver("redes-probar arma y borra los borradores", redes.codigo === 0 && (redes.salida.match(/no se publicó nada/g) || []).length === 2, redes.salida);
});

let motor = null;
await probar("motor y chequeo", async () => {
  const puerto = 20000 + Math.floor(Math.random() * 20000);
  motor = spawn(process.execPath, [path.join(RAIZ, "motor/servidor.mjs")], { cwd: RAIZ, env: { ...process.env, MOTOR_PUERTO: String(puerto) }, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  motor.stdout.on("data", (d) => (log += d));
  motor.stderr.on("data", (d) => (log += d));
  for (let i = 0; i < 50 && !log.includes("escuchando"); i++) await esperar(100);
  const conClave = await fetch(`http://127.0.0.1:${puerto}/estado`, { headers: { "x-motor-clave": CLAVE_MOTOR } }).then((r) => r.json());
  const sinClave = await fetch(`http://127.0.0.1:${puerto}/estado`);
  ver("El motor arranca y /estado pide la clave", conClave.ok && conClave.marca === "MARCA DE PRUEBA" && sinClave.status === 403, log);
  await escribirNegocio({ pausado: true });
  const plan = await fetch(`http://127.0.0.1:${puerto}/planificar`, {
    method: "POST",
    headers: { "x-motor-clave": CLAVE_MOTOR, "content-type": "application/json" },
    body: JSON.stringify({ productos: [{ producto: "Taza", linea: "tazas" }], calendario: [] }),
  }).then((r) => r.json());
  await escribirNegocio();
  ver("La pausa de negocio.json vale sin reiniciar el motor", /pausa/i.test(plan.resumen || "") && /EN PAUSA/.test(log), JSON.stringify(plan));
  const chequeo = await correrNode("motor/chequeo.mjs", [], { env: { MOTOR_PUERTO: String(puerto) } });
  const lineasOk = ["Negocio: MARCA DE PRUEBA", "Motor andando", "Plantillas de textos OK", "Telegram: bot @bot_de_prueba", "n8n responde", "Instagram conectado: @cuenta_prueba", "TikTok por Buffer: cuenta_tiktok", "YouTube Shorts por Buffer: Canal de Prueba"];
  const faltan = lineasOk.filter((l) => !chequeo.salida.includes(`✅ ${l}`));
  ver("npm run chequeo da bien todo lo que depende del sistema", faltan.length === 0, `faltan: ${faltan.join(" | ")}\n${chequeo.salida}`);
  const conToken = await correrNode("motor/chequeo.mjs", [], { env: { MOTOR_PUERTO: String(puerto), TELEGRAM_CHAT_ID: "12345:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef" } });
  ver(
    "Si en el número del chat quedó un token, el chequeo avisa sin mostrarlo",
    /❌ TELEGRAM_CHAT_ID no es un número de chat: parece el token del bot \(no se muestra\)/.test(conToken.salida) && /\/revoke/.test(conToken.salida) && !conToken.salida.includes("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef"),
    conToken.salida,
  );
});
if (motor) motor.kill("SIGTERM");

// ---------- 12. Varias marcas ----------
// Una segunda marca con su Instagram (otra página del mismo usuario de Facebook), su propia cuenta de Buffer y su
// planilla, que comparte el chat de Telegram, Gemini, la credencial de Google y la voz. Al final se borra la carpeta
// marcas/, así el resto de las pruebas sigue con una sola marca.
const MARCAS = ENTORNO.VIDEOS_MARCAS;
const CARPETA_DOS = path.join(MARCAS, "segunda");
const tocar = async (archivo) => {
  const t = new Date(Date.now() + Math.floor(Math.random() * 100000) + 1000);
  await fs.utimes(archivo, t, t);
};

await probar("varias marcas: crear una marca", async () => {
  const sinElegir = await correrNode("motor/marca.mjs", ["nueva", "segunda"]);
  ver(
    "Sin decir qué comparte con la principal no la crea: pide preguntarle al dueño",
    sinElegir.codigo === 1 && /--comparte/.test(sinElegir.salida) && /Buffer/.test(sinElegir.salida) && !existsSync(CARPETA_DOS),
    sinElegir.salida,
  );
  const malNombre = await correrNode("motor/marca.mjs", ["nueva", "Mi Marca", "--comparte", "todo"]);
  const reservado = await correrNode("motor/marca.mjs", ["nueva", "principal", "--comparte", "todo"]);
  const malServicio = await correrNode("motor/marca.mjs", ["nueva", "otra", "--comparte", "buffer,whatsapp"]);
  ver("No acepta nombres que no sirven ni servicios que no existen", malNombre.codigo === 1 && reservado.codigo === 1 && malServicio.codigo === 1 && /whatsapp/.test(malServicio.salida));
  const r = await correrNode("motor/marca.mjs", ["nueva", "segunda", "--comparte", "telegram,gemini,google,voz", "--nombre", "SEGUNDA MARCA"]);
  const negocio = JSON.parse(await fs.readFile(path.join(CARPETA_DOS, "negocio.json"), "utf8"));
  const env = await fs.readFile(path.join(CARPETA_DOS, ".env"), "utf8");
  const plantillas = JSON.parse(await fs.readFile(path.join(CARPETA_DOS, "textos-plantillas.json"), "utf8"));
  const lineasDos = JSON.parse(await fs.readFile(path.join(CARPETA_DOS, "lineas.json"), "utf8"));
  const permisos = (statSync(path.join(CARPETA_DOS, ".env")).mode & 0o777).toString(8);
  const permisosDatos = (statSync(path.join(CARPETA_DOS, "datos")).mode & 0o777).toString(8);
  ver(
    "Crea marcas/segunda/ en pausa, con la zona y la hora de la principal",
    r.codigo === 0 && negocio.pausado === true && negocio.nombre === "SEGUNDA MARCA" && negocio.zona_horaria === CONFIG.zona && negocio.hora_publicacion === CONFIG.horaPublicacion,
    r.salida,
  );
  ver("Su .env (600) dice qué comparte, y datos/ queda en 700", /^COMPARTE=telegram,gemini,google,voz$/m.test(env) && permisos === "600" && permisosDatos === "700", `${env} ${permisos} ${permisosDatos}`);
  ver(
    "Arranca con la línea genérica y las frases comunes, sin las líneas ni los productos de la principal",
    Object.keys(lineasDos).filter((k) => !k.startsWith("_")).join() === "default" &&
      Object.keys(plantillas.lineas || {}).every((k) => k === "_ejemplo_linea") &&
      (plantillas.productos || []).length === 0 &&
      Boolean(plantillas.comunes),
  );
  ver(
    "Dice qué sigue: Buffer aparte, Instagram con todas las páginas marcadas y los comandos con --marca",
    /Aparte: Buffer/.test(r.salida) && /dejá marcadas todas las páginas/.test(r.salida) && /npm run prueba -- --marca segunda/.test(r.salida),
    r.salida,
  );
  const otraVez = await correrNode("motor/marca.mjs", ["nueva", "segunda", "--comparte", "todo"]);
  ver("No la crea dos veces", otraVez.codigo === 1 && /ya existe/.test(otraVez.salida));
});

await probar("varias marcas: claves y cuentas de la marca", async () => {
  const negocio = JSON.parse(await fs.readFile(path.join(CARPETA_DOS, "negocio.json"), "utf8"));
  Object.assign(negocio, {
    web: "https://www.segunda-marca.com.ar",
    que_vende: "un taller de llaveros y macetas impresos en 3D",
    publico: "regalerías y emprendedores",
    cuentas: { instagram: "@cuenta_dos" },
    hora_publicacion: "00:00",
    estilo: "clasico",
    colores: { principal: "#22C55E", oscuro: "#052E16" },
  });
  await fs.writeFile(path.join(CARPETA_DOS, "negocio.json"), JSON.stringify(negocio, null, 2));
  await fs.writeFile(
    path.join(CARPETA_DOS, "lineas.json"),
    JSON.stringify({ llaveros: { nombre: "Llaveros", etiqueta: "Llaveros", hashtags: ["#llaveros", "#impresion3d"] }, default: { nombre: "Productos", etiqueta: "" } }, null, 2),
  );
  await correrNode("motor/cargar-clave.mjs", ["PLANILLA_ID", "--valor", "PLANILLA_DOS", "--marca", "segunda"]);
  await correrNode("motor/cargar-clave.mjs", ["BUFFER_YOUTUBE", "--valor", "Canal Dos", "--marca", "segunda"]);
  await correrNode("motor/cargar-clave.mjs", ["BUFFER_API_KEY", "--marca", "segunda"], { entrada: `${CLAVE_BUFFER_2}\n` });
  const delMotor = await correrNode("motor/cargar-clave.mjs", ["RENDER_TIMEOUT_MIN", "--valor", "13", "--marca", "segunda"]);
  estado.segundaPagina = true;
  const ig = await correrNode("motor/ig-conectar.mjs", ["--marca", "segunda"], { entrada: "EAA_TOKEN_DE_USUARIO_LARGO\n" });
  const env = await fs.readFile(path.join(CARPETA_DOS, ".env"), "utf8");
  const principal = await fs.readFile(ENTORNO.VIDEOS_ENV, "utf8");
  ver(
    "cargar-clave e ig-conectar con --marca escriben el .env de la marca",
    /^PLANILLA_ID=PLANILLA_DOS$/m.test(env) && /^BUFFER_API_KEY=/m.test(env) && /^IG_USER_ID=ig2$/m.test(env) && /^IG_TOKEN=EAA_TOKEN_DE_PAGINA_2$/m.test(env) && /^IG_CUENTA=cuenta_dos$/m.test(env),
    ig.salida,
  );
  ver("ig-conectar elige la cuenta de la marca entre las del mismo usuario, sin mostrar el token", ig.codigo === 0 && /@cuenta_dos/.test(ig.salida) && !ig.salida.includes("EAA_TOKEN"), ig.salida);
  ver(
    "Lo del motor va al .env principal aunque se pida con --marca",
    /es del motor/.test(delMotor.salida) && !/RENDER_TIMEOUT_MIN/.test(env) && /^RENDER_TIMEOUT_MIN=13$/m.test(principal),
    delMotor.salida,
  );
  ver("El .env principal no recibe nada de la marca (ni su Instagram, ni su Buffer, ni su planilla)", !/ig2|PLANILLA_DOS|EAA_TOKEN_DE_PAGINA_2|CLAVE_FALSA_DE_BUFFER_DOS/.test(principal));
  await correrNode("motor/cargar-clave.mjs", ["RENDER_TIMEOUT_MIN", "--borrar"]);
  const lista = await correrNode("motor/cargar-clave.mjs", ["--lista", "--marca", "segunda"]);
  ver(
    "--lista de la marca: sus nombres y qué comparte, sin valores",
    /✅ IG_TOKEN \(secreta\)/.test(lista.salida) && /De la principal usa: el chat de Telegram/.test(lista.salida) && /aparte: Buffer/.test(lista.salida) && !lista.salida.includes(CLAVE_BUFFER_2) && !lista.salida.includes("EAA_TOKEN"),
    lista.salida,
  );
});

await probar("varias marcas: lo de cada una", async () => {
  ver("El sistema ve las dos marcas", nombresDeMarcas().join() === "principal,segunda", nombresDeMarcas().join());
  const dos = conMarca("segunda", () => ({
    marca: CONFIG.marca, ig: CONFIG.instagram.userId, chat: CONFIG.telegram.chat, gemini: CONFIG.gemini.key, buffer: CONFIG.buffer.clave,
    planilla: CONFIG.n8n.planillaId, webhook: CONFIG.n8nWebhook, salida: RUTAS.salida, datos: RUTAS.datos, lineas: RUTAS.lineas,
    minuto: CONFIG.n8n.minuto, clave: CONFIG.clave, puerto: CONFIG.puerto, estilo: CONFIG.estilo, trabajos: RUTAS.trabajos,
  }));
  ver(
    "La marca tiene lo suyo: Instagram, Buffer, planilla, webhook, carpetas, líneas y estilo",
    dos.marca === "SEGUNDA MARCA" && dos.ig === "ig2" && dos.buffer === CLAVE_BUFFER_2 && dos.planilla === "PLANILLA_DOS" &&
      dos.webhook === `${BASE}/webhook/videos-redes-respuesta-segunda` && dos.salida === path.join(CARPETA_DOS, "salida") &&
      dos.datos === path.join(CARPETA_DOS, "datos") && dos.lineas === path.join(CARPETA_DOS, "lineas.json") && dos.estilo === "clasico",
    JSON.stringify(dos),
  );
  ver(
    "Usa de la principal lo que comparte (chat y Gemini) y lo del motor (clave, puerto y trabajos)",
    dos.chat === CHAT && dos.gemini === CLAVE_GEMINI && dos.clave === CLAVE_MOTOR && dos.puerto === CONFIG.puerto && dos.trabajos === RUTAS.trabajos && dos.minuto === 30,
  );
  ver("La principal sigue con lo suyo", CONFIG.marca === "MARCA DE PRUEBA" && CONFIG.instagram.userId === "ig1" && CONFIG.buffer.clave === CLAVE_BUFFER && CONFIG.n8n.minuto === 0);
  // Una marca que no comparte nada no tiene chat, ni Gemini, ni Buffer; ninguna hereda el Instagram ni la planilla.
  await correrNode("motor/marca.mjs", ["nueva", "tercera", "--comparte", "nada"]);
  const tres = conMarca("tercera", () => ({ tg: telegramConfigurado(), ig: instagramConfigurado(), buffer: bufferConfigurado(), textos: modoTextos(), planilla: CONFIG.n8n.planillaId }));
  ver("Lo que no comparte queda sin configurar: nunca usa las cuentas de otra marca", !tres.tg && !tres.ig && !tres.buffer && tres.textos === "plantillas" && !tres.planilla, JSON.stringify(tres));
  // Con el mismo Buffer que otra marca, ninguna red se adivina.
  await correrNode("motor/marca.mjs", ["nueva", "cuarta", "--comparte", "buffer"]);
  let error = "";
  try {
    await conMarca("cuarta", () => canalesBuffer());
  } catch (e) {
    error = e.message;
  }
  ver("Con el Buffer de otra marca no adivina el canal: pide su nombre", /otra marca usa la misma cuenta de Buffer/.test(error) && /--marca cuarta/.test(error), error);
  await fs.rm(path.join(MARCAS, "tercera"), { recursive: true });
  await fs.rm(path.join(MARCAS, "cuarta"), { recursive: true });
  ver("Al sacar sus carpetas, quedan las dos de antes", nombresDeMarcas().join() === "principal,segunda");
});

await probar("varias marcas: planificar y publicar", async () => {
  const productos = [{ producto: "Llavero A", linea: "llaveros" }, { producto: "Llavero B", linea: "llaveros" }];
  const enPausa = conMarca("segunda", () => planificar({ productos, calendario: [] }, hoy));
  ver("La marca nueva arranca en pausa", enPausa.a_generar.length === 0 && /En pausa \(marcas\/segunda\/negocio\.json\)/.test(enPausa.resumen), enPausa.resumen);
  const archivoNegocio = path.join(CARPETA_DOS, "negocio.json");
  const n = JSON.parse(await fs.readFile(archivoNegocio, "utf8"));
  await fs.writeFile(archivoNegocio, JSON.stringify({ ...n, pausado: false }, null, 2));
  await tocar(archivoNegocio);
  const plan = conMarca("segunda", () => {
    refrescarNegocio();
    return planificar({ productos, calendario: [] }, hoy);
  });
  ver("Sin la pausa agenda lo suyo, y la principal sigue igual", plan.a_generar.length === 2 && plan.a_generar.every((x) => x.linea === "llaveros") && !CONFIG.pausado, plan.resumen);

  const salida = conMarca("segunda", () => RUTAS.salida);
  await fs.mkdir(salida, { recursive: true });
  const archivo = `${hoy}_llavero-a.mp4`;
  await fs.copyFile(ARCHIVO_VIDEO, path.join(salida, archivo));
  const fila = { fecha: hoy, estado: "aprobado", producto: "Llavero A", archivo, caption: "Llavero de prueba #llaveros", p1: "Tu llave a mano" };
  const mensajes = estado.telegram.length;
  const pedidosBuffer = estado.buffer.length;
  const publicados = estado.publicadosEn.length;
  const r = await conMarca("segunda", () => publicarPendientes({ calendario: [fila] }));
  const creados = estado.buffer.slice(pedidosBuffer).filter((x) => /createPost/.test(x.query));
  const textos = estado.telegram.slice(mensajes).map((x) => x.datos.text || "").join("\n");
  ver("Publica en el Instagram de la marca, con el token de su página", r.filas[0]?.estado === "publicado" && estado.publicadosEn.slice(publicados).join() === "ig2", JSON.stringify(r));
  ver(
    "TikTok y YouTube van por el Buffer de la marca, a sus canales",
    creados.length === 2 && creados.every((x) => x.auth === `Bearer ${CLAVE_BUFFER_2}`) && creados.map((x) => x.variables.input.channelId).sort().join() === "ch-tt2,ch-yt2",
  );
  ver("Los avisos de Telegram dicen de qué marca son", /^\[SEGUNDA MARCA\] ✅ Publicado en Instagram: Llavero A/m.test(textos), textos);
  const pendientes = JSON.parse(await fs.readFile(path.join(CARPETA_DOS, "datos", "buffer-pendientes.json"), "utf8"));
  ver("Lo mandado a Buffer queda en datos/ de la marca", pendientes.length === 2 && pendientes.every((x) => x.producto === "Llavero A"));
  const antes = estado.telegram.length;
  await conMarca("segunda", () => revisarRedes());
  const avisos = estado.telegram.slice(antes).map((x) => x.datos.text || "").join("\n");
  ver("Avisa cuando sale en cada red, con la marca", /\[SEGUNDA MARCA\] ✅ Salió en TikTok: Llavero A/.test(avisos) && /\[SEGUNDA MARCA\] ✅ Salió en YouTube/.test(avisos), avisos);
});

await probar("varias marcas: botones de Telegram", async () => {
  const fecha = sumarDias(hoy, 4);
  const antes = estado.telegram.length;
  await conMarca("segunda", () => enviarRevision({ fecha, producto: "Llavero A", ruta: ARCHIVO_VIDEO, caption: "Texto del posteo" }));
  // El servidor falso guarda el formulario como latin1 (lleva el video): el texto se vuelve a leer como UTF-8.
  const video = Buffer.from(estado.telegram.slice(antes).find((x) => x.metodo === "sendVideo")?.datos?.multipart || "", "latin1").toString("utf8");
  ver("El video dice de qué marca es y sus botones llevan la marca", video.includes("🎬 SEGUNDA MARCA ·") && video.includes(`ok|${fecha}|segunda`) && video.includes(`re|${fecha}|segunda`), video.slice(0, 600));
  const chat = { chat: { id: Number(CHAT) } };
  const n8nAntes = estado.n8n.length;
  estado.updates.push(
    { update_id: 101, callback_query: { id: "m1", data: `ok|${fecha}|segunda`, message: { ...chat, message_id: 7 } } },
    { update_id: 102, callback_query: { id: "m2", data: `ok|${fecha}`, message: { ...chat, message_id: 8 } } },
    { update_id: 103, callback_query: { id: "m3", data: `ok|${fecha}|nadie`, message: { ...chat, message_id: 9 } } },
  );
  iniciarEscucha().catch(() => {});
  const contestado = (id) => estado.telegram.some((x) => x.metodo === "answerCallbackQuery" && x.datos.callback_query_id === id);
  for (let i = 0; i < 50 && !contestado("m3"); i++) await esperar(100);
  detenerEscucha();
  await esperar(300);
  const nuevos = estado.n8n.slice(n8nAntes);
  ver(
    "Cada botón va al flujo de n8n de su marca",
    nuevos.length === 2 &&
      nuevos.some((x) => x.ruta === "/webhook/videos-redes-respuesta-segunda" && x.datos.fecha === fecha && x.datos.estado === "aprobado") &&
      nuevos.some((x) => x.ruta === "/webhook/videos-redes-respuesta" && x.datos.fecha === fecha),
    JSON.stringify(nuevos),
  );
  const respuesta = estado.telegram.find((x) => x.metodo === "answerCallbackQuery" && x.datos.callback_query_id === "m3");
  ver("El botón de una marca que ya no existe no cambia nada", /ya no existe/.test(respuesta?.datos?.text || "") && !nuevos.some((x) => /nadie/.test(x.ruta)));
  // n8n caído: la respuesta queda en la cola con su marca y después va al flujo de esa marca.
  estado.n8nFalla = true;
  const otraFecha = sumarDias(hoy, 5);
  estado.updates.push({ update_id: 104, callback_query: { id: "m4", data: `re|${otraFecha}|segunda`, message: { ...chat, message_id: 10 } } });
  iniciarEscucha().catch(() => {});
  for (let i = 0; i < 50 && !contestado("m4"); i++) await esperar(100);
  await esperar(300);
  detenerEscucha();
  await esperar(300);
  estado.n8nFalla = false;
  await reintentarPendientes();
  const ultimo = estado.n8n.at(-1);
  ver("Si n8n no estaba, la respuesta se reenvía después al flujo de la marca", ultimo?.ruta === "/webhook/videos-redes-respuesta-segunda" && ultimo?.datos.estado === "rehacer" && ultimo?.datos.fecha === otraFecha, JSON.stringify(ultimo));
});

await probar("varias marcas: un flujo de n8n por marca", async () => {
  const destinoPrincipal = path.join(TMP, "flujo-principal.json");
  const destino = path.join(TMP, "flujo-segunda.json");
  await correrNode("motor/armar-n8n.mjs", [], { env: { VIDEOS_FLUJO: destinoPrincipal } });
  const r = await correrNode("motor/armar-n8n.mjs", ["--marca", "segunda"], { env: { VIDEOS_FLUJO: destino } });
  const principal = JSON.parse(await fs.readFile(destinoPrincipal, "utf8"));
  const flujo = JSON.parse(await fs.readFile(destino, "utf8"));
  const motores = flujo.nodes.filter((x) => x.type === "n8n-nodes-base.httpRequest");
  const webhook = flujo.nodes.find((x) => x.type === "n8n-nodes-base.webhook");
  const webhookPrincipal = principal.nodes.find((x) => x.type === "n8n-nodes-base.webhook");
  const relojes = flujo.nodes.filter((x) => x.type === "n8n-nodes-base.scheduleTrigger").map((x) => x.parameters.rule.interval[0].expression);
  const planilla = flujo.nodes.filter((x) => x.type === "n8n-nodes-base.googleSheets").every((x) => x.parameters.documentId.value === "PLANILLA_DOS");
  ver("El flujo de la marca: su nombre, su planilla y su webhook", r.codigo === 0 && flujo.name === "Videos diarios SEGUNDA MARCA" && planilla && webhook.parameters.path === "videos-redes-respuesta-segunda", r.salida);
  ver(
    "Cada pedido al motor lleva x-motor-marca (y los del flujo principal no)",
    motores.length === 4 &&
      motores.every((x) => x.parameters.headerParameters.parameters.some((h) => h.name === "x-motor-marca" && h.value === "segunda")) &&
      principal.nodes.filter((x) => x.type === "n8n-nodes-base.httpRequest").every((x) => !x.parameters.headerParameters.parameters.some((h) => h.name === "x-motor-marca")),
  );
  ver("Corre a los 30 min de cada hora (los lunes, a las 10:30)", relojes.includes("30 8-21 * * *") && relojes.includes("30 10 * * 1"), relojes.join(" | "));
  ver("Sus IDs no se pisan con los del flujo principal", webhook.webhookId !== webhookPrincipal.webhookId && !flujo.nodes.some((x) => principal.nodes.some((y) => y.id === x.id)));
  const env = { VIDEOS_FLUJO: destino, N8N_API_KEY: "CLAVE_N8N_DE_PRUEBA" };
  const antes = estado.flujos.length;
  await correrNode("motor/armar-n8n.mjs", ["--importar", "--marca", "segunda"], { env });
  await correrNode("motor/armar-n8n.mjs", ["--importar", "--marca", "segunda"], { env });
  ver("--importar sube el flujo de la marca aparte, y la segunda vez lo actualiza", estado.flujos.length === antes + 1 && estado.flujos.at(-1).name === "Videos diarios SEGUNDA MARCA");
  await correrNode("motor/cargar-clave.mjs", ["PLANILLA_ID", "--valor", "PLANILLA_DE_PRUEBA", "--marca", "segunda"]);
  const misma = await correrNode("motor/armar-n8n.mjs", ["--marca", "segunda"], { env: { VIDEOS_FLUJO: path.join(TMP, "flujo-no.json") } });
  await correrNode("motor/cargar-clave.mjs", ["PLANILLA_ID", "--valor", "PLANILLA_DOS", "--marca", "segunda"]);
  ver("Con la misma planilla que otra marca no arma el flujo", misma.codigo === 1 && /misma planilla/.test(misma.salida) && !existsSync(path.join(TMP, "flujo-no.json")), misma.salida);
});

await probar("varias marcas: el motor, el chequeo y la lista", async () => {
  const puerto = 20000 + Math.floor(Math.random() * 20000);
  const otroMotor = spawn(process.execPath, [path.join(RAIZ, "motor/servidor.mjs")], { cwd: RAIZ, env: { ...process.env, MOTOR_PUERTO: String(puerto) }, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  otroMotor.stdout.on("data", (d) => (log += d));
  otroMotor.stderr.on("data", (d) => (log += d));
  try {
    for (let i = 0; i < 50 && !log.includes("escuchando"); i++) await esperar(100);
    const encabezados = (marca) => ({ "x-motor-clave": CLAVE_MOTOR, ...(marca ? { "x-motor-marca": marca } : {}) });
    const base = `http://127.0.0.1:${puerto}`;
    const dos = await fetch(`${base}/estado`, { headers: encabezados("segunda") }).then((x) => x.json());
    const uno = await fetch(`${base}/estado`, { headers: encabezados() }).then((x) => x.json());
    const nadie = await fetch(`${base}/estado`, { headers: encabezados("nadie") });
    ver(
      "/estado con x-motor-marca contesta por esa marca (sin el encabezado, por la principal)",
      dos.marca === "SEGUNDA MARCA" && dos.marca_id === "segunda" && dos.marcas?.join() === "principal,segunda" && uno.marca === "MARCA DE PRUEBA" && nadie.status === 404,
      JSON.stringify({ dos, uno }),
    );
    const plan = await fetch(`${base}/planificar`, {
      method: "POST",
      headers: { ...encabezados("segunda"), "content-type": "application/json" },
      body: JSON.stringify({ productos: [{ producto: "Llavero A", linea: "llaveros" }], calendario: [] }),
    }).then((x) => x.json());
    ver("Planifica con los datos de la marca del encabezado", plan.a_generar?.length > 0 && plan.a_generar.every((x) => x.linea === "llaveros"), JSON.stringify(plan));
    ver("El registro dice qué marcas hay y marca las líneas de cada una", /Marcas: principal \(MARCA DE PRUEBA\), segunda \(SEGUNDA MARCA\)/.test(log) && /\] \[segunda\] Telegram: sí · Estilo: clasico/.test(log), log);
    const chequeo = await correrNode("motor/chequeo.mjs", [], { env: { MOTOR_PUERTO: String(puerto) } });
    const lineasOk = [
      "Instagram conectado: @cuenta_prueba", "Instagram conectado: @cuenta_dos", "TikTok por Buffer: cuenta_tiktok", "TikTok por Buffer: cuenta_tiktok_dos",
      "YouTube Shorts por Buffer: Canal Dos", "De la principal usa: el chat de Telegram", "Cada marca tiene su planilla",
    ];
    const faltan = lineasOk.filter((l) => !chequeo.salida.includes(`✅ ${l}`));
    ver("npm run chequeo revisa lo común y después cada marca", chequeo.salida.includes("── Marca segunda: SEGUNDA MARCA ──") && faltan.length === 0, `faltan: ${faltan.join(" | ")}\n${chequeo.salida}`);
    const solo = await correrNode("motor/chequeo.mjs", ["--marca", "segunda"], { env: { MOTOR_PUERTO: String(puerto) } });
    ver("chequeo --marca: lo común y solo esa marca", solo.salida.includes("✅ Instagram conectado: @cuenta_dos") && !solo.salida.includes("@cuenta_prueba"), solo.salida);
    const lista = await correrNode("motor/marca.mjs", ["--lista"]);
    ver("npm run marca -- --lista muestra cada marca, sin claves", /segunda: SEGUNDA MARCA/.test(lista.salida) && /Buffer propio/.test(lista.salida) && /comparte: telegram, gemini, google, voz/.test(lista.salida) && !lista.salida.includes(CLAVE_BUFFER_2), lista.salida);
  } finally {
    otroMotor.kill("SIGTERM");
  }
});

await probar("varias marcas: el panel", async () => {
  // Los flujos de n8n de las dos marcas ya están armados (en la carpeta temporal).
  const carpetaN8n = path.join(TMP, "n8n");
  await fs.mkdir(carpetaN8n, { recursive: true });
  await fs.copyFile(path.join(TMP, "flujo-principal.json"), path.join(carpetaN8n, "flujo.json"));
  await fs.copyFile(path.join(TMP, "flujo-segunda.json"), path.join(carpetaN8n, "flujo-segunda.json"));
  const env = { VIDEOS_N8N: carpetaN8n };
  const destino = path.join(TMP, "panel.html");
  const r = await correrNode("motor/panel.mjs", ["--salida", destino], { env });
  const html = await fs.readFile(destino, "utf8");
  const datos = JSON.parse((await correrNode("motor/panel.mjs", ["--json"], { env })).salida);
  ver(
    "npm run panel arma panel.html con las dos marcas y sus cuentas",
    r.codigo === 0 && html.startsWith("<!DOCTYPE html>") && html.includes("MARCA DE PRUEBA") && html.includes("SEGUNDA MARCA") && html.includes("@cuenta_dos") && html.includes("Buffer: Canal Dos"),
    r.salida,
  );
  ver("Con todo conectado, el título dice que las dos publican solas", html.includes("Las 2 marcas publican solas") && datos.marcas.every((m) => !m.faltan.length), JSON.stringify(datos.marcas.map((m) => m.faltan)));
  const todo = html + JSON.stringify(datos);
  ver("No lleva claves, tokens ni el número del chat", ![CLAVE_BUFFER, CLAVE_BUFFER_2, CLAVE_GEMINI, CLAVE_MOTOR, TOKEN_TG, "EAA_TOKEN", CHAT].some((x) => todo.includes(x)));
  ver("Dice qué comparte la marca y enlaza su planilla", datos.marcas[1].comparte.join() === "telegram,gemini,google,voz" && html.includes("https://docs.google.com/spreadsheets/d/PLANILLA_DOS/edit"));
  ver("Archivo: los botones copian el pedido · claude: se lo mandan a Claude", /const enClaude = false/.test(html) && /data-pedido="Desde el panel de marcas: revisá la marca «SEGUNDA MARCA» \(segunda\)/.test(html));
  ver(
    "Cada cuenta abre su perfil y cada marca tiene «Ir al sitio», en otra pestaña",
    html.includes('<a href="https://www.instagram.com/cuenta_dos/" target="_blank" rel="noopener noreferrer">@cuenta_dos</a>') &&
      html.includes('<a class="ir" href="https://www.segunda-marca.com.ar" target="_blank" rel="noopener noreferrer">Ir al sitio ↗</a>') &&
      html.includes('<a class="ir" href="https://www.marca-prueba.com.ar/tienda/"') &&
      (html.match(/class="ir"/g) || []).length === 2,
  );
  const claude = path.join(TMP, "panel-claude.html");
  await correrNode("motor/panel.mjs", ["--modo", "claude", "--salida", claude], { env });
  ver("La página para el costado usa los comentarios de claude.ai", /const enClaude = true/.test(await fs.readFile(claude, "utf8")));
  // Una marca recién creada: en pausa, con lo que le falta; y un nombre con HTML no se vuelve código.
  await correrNode("motor/marca.mjs", ["nueva", "rara", "--comparte", "nada", "--nombre", "<img src=x onerror=alert(1)>"]);
  await correrNode("motor/panel.mjs", ["--salida", destino], { env });
  const conRara = await fs.readFile(destino, "utf8");
  const rara = JSON.parse((await correrNode("motor/panel.mjs", ["--json"], { env })).salida).marcas.find((m) => m.id === "rara");
  ver("Escapa los nombres: un nombre con HTML no se vuelve código", !conRara.includes("<img src=x") && conRara.includes("&lt;img src=x onerror=alert(1)&gt;"));
  ver(
    "La marca nueva sale en pausa y con lo que le falta, cada cosa con su pedido",
    rara.pausado && rara.faltan.length >= 4 && rara.faltan.every((f) => f.pedido.startsWith("Desde el panel de marcas:")) && /En pausa/.test(conRara) && /le faltan \d+ cosas/.test(conRara),
    JSON.stringify(rara.faltan),
  );
  await fs.rm(path.join(MARCAS, "rara"), { recursive: true });
});

estado.segundaPagina = false;
await fs.rm(MARCAS, { recursive: true, force: true });

// ---------- 12. Voz en off ----------
// Las partes del motor sin modelo, y el comando de voz con el motor "simulada" (un murmullo con forma de voz),
// si hay un Python con numpy y num2words (el de voz/.venv, el de VOZ_PYTHON_PRUEBAS o python3).
const voz = await import("../motor/voz.mjs");
const fr = await import("../motor/frases.mjs");
const { enRangoHorario, horasCron, horaLocal } = await import("../motor/util.mjs");
const pythonVoz = [path.join(RAIZ, "voz/.venv/bin/python"), process.env.VOZ_PYTHON_PRUEBAS, "python3"]
  .filter(Boolean)
  .find((py) => (!py.includes("/") || existsSync(py)) && spawnSync(py, ["-c", "import numpy, num2words"]).status === 0);
const DIR_VOZ = path.join(TMP, "voz");
const COMANDO_VOZ = pythonVoz ? `${pythonVoz} ${path.join(RAIZ, "voz/voz_videos.py")}` : "";
const vozOriginal = { ...CONFIG.voz };
const conVozSimulada = (cambios = {}) => Object.assign(CONFIG.voz, { modo: "auto", comando: COMANDO_VOZ, nombre: "mi-voz", tope: "no", horario: "", memoriaMinMb: 1, timeoutMin: 2, ...cambios });
const sinVoz = () => Object.assign(CONFIG.voz, vozOriginal);

await probar("voz: horarios", async () => {
  const a = (h) => new Date(`2026-11-25T${String(h).padStart(2, "0")}:30:00-03:00`);
  ver("Horario que cruza la medianoche (23-7)", enRangoHorario("23-7", a(23)) && enRangoHorario("23-7", a(3)) && !enRangoHorario("23-7", a(12)));
  ver("Horario de madrugada (1-6) y horario vacío", enRangoHorario("1-6", a(6)) && !enRangoHorario("1-6", a(7)) && !enRangoHorario("", a(3)));
  ver("Horas del cron para n8n (también si cruza la medianoche)", horasCron("1-6") === "1-6" && horasCron("23-5") === "23-23,0-5" && horasCron("25-3") === "" && horasCron("x") === "");
  Object.assign(CONFIG.voz, { modo: "auto", comando: "x", horario: "" });
  const sinHorario = !voz.soloUrgentes() && voz.enHorarioVoz() && voz.horarioVozTexto() === "a cualquier hora";
  const h = Number(horaLocal().slice(0, 2));
  CONFIG.voz.horario = `${(h + 2) % 24}-${(h + 3) % 24}`;
  const fuera = voz.soloUrgentes() && !voz.enHorarioVoz();
  CONFIG.voz.horario = `${h}-${h}`;
  const dentro = !voz.soloUrgentes() && voz.enHorarioVoz();
  sinVoz();
  ver("Sin VOZ_HORARIO la voz se arma a cualquier hora; con horario, fuera de él solo los urgentes", sinHorario && fuera && dentro);
});

await probar("voz: planificar", async () => {
  const productos = [{ producto: "Taza A", linea: "tazas" }, { producto: "Remera A", linea: "remeras" }];
  const h = Number(horaLocal().slice(0, 2));
  Object.assign(CONFIG.voz, { modo: "auto", comando: "x", horario: `${(h + 2) % 24}-${(h + 3) % 24}`, urgenteDias: 0 });
  const fuera = planificar({ productos, calendario: [] }, hoy);
  CONFIG.voz.horario = `${h}-${h}`;
  const dentro = planificar({ productos, calendario: [] }, hoy);
  sinVoz();
  ver("Fuera del horario de la voz solo genera el video de hoy y avisa cuántos esperan", fuera.a_generar.length === 1 && fuera.a_generar[0].fecha === hoy && /esperan el horario de la voz/.test(fuera.resumen), JSON.stringify(fuera.resumen));
  ver("En el horario de la voz genera como siempre", dentro.a_generar.length === CONFIG.maxPorCorrida && !/esperan/.test(dentro.resumen));
});

// ---------- "Hacer ahora": armar ya, con voz, lo que espera ----------
const ARCHIVO_ESPERA = () => path.join(RUTAS.datos, "espera-voz.json");
const fueraDeHorario = () => {
  const h = Number(horaLocal().slice(0, 2));
  return `${(h + 2) % 24}-${(h + 3) % 24}`;
};
const PRODUCTOS_VOZ = [{ producto: "Taza A", linea: "tazas" }, { producto: "Remera A", linea: "remeras" }];
process.env.VOZ_AHORA_PAUSA_S = "0.2"; // entre un video y el siguiente de "Hacer ahora" (en la PC, 60 s)

await probar("hacer ahora: la lista y la vuelta pedida", async () => {
  await fs.rm(ARCHIVO_ESPERA(), { force: true });
  Object.assign(CONFIG.voz, { modo: "auto", comando: "x", horario: fueraDeHorario(), urgenteDias: 0, memoriaMinMb: 1, cerrarChrome: false });
  const sinLista = await pedirHacerAhora();
  const normal = planificar({ productos: PRODUCTOS_VOZ, calendario: [] }, hoy);
  const lista = espera.esperando(hoy);
  ver("Antes de la primera vuelta de n8n no hay lista, y lo dice", !sinLista.ok && /próxima vuelta/.test(sinLista.texto), sinLista.texto);
  ver("Cada vuelta anota los días que todavía no tienen video", lista.length === CONFIG.diasAdelante + 1 && lista[0].fecha === hoy && lista.every((v) => v.producto), JSON.stringify(lista));
  const mensajes = estado.telegram.length;
  espera.forzarVoz();
  const pedida = planificar({ productos: PRODUCTOS_VOZ, calendario: [] }, hoy);
  const despues = planificar({ productos: PRODUCTOS_VOZ, calendario: [] }, hoy);
  for (const x of pedida.a_generar) espera.tomarFechaForzada(x.fecha);
  await esperar(300);
  const aviso = estado.telegram.slice(mensajes).find((x) => x.metodo === "sendMessage" && /Armo ahora, con voz/.test(x.datos.text || ""));
  ver(
    "Fuera del horario de la voz, la vuelta pedida arma un video que espera, aunque no sea de hoy (una sola vez)",
    normal.a_generar.length === 1 && pedida.a_generar.length === 1 && pedida.a_generar[0].fecha === hoy && /Hacer ahora/.test(pedida.resumen) && despues.a_generar.length === 1,
    JSON.stringify([normal.resumen, pedida.resumen, despues.resumen]),
  );
  ver("La vuelta pedida avisa por Telegram qué arma y que después sigue con los demás", Boolean(aviso) && /Después sigo con los otros \d+ que esperan/.test(aviso.datos.text), aviso?.datos?.text);
  espera.anotarPendientes([]);
  const nada = await pedirHacerAhora();
  ver("Sin videos esperando, lo dice", !nada.ok && /No hay videos esperando la voz/.test(nada.texto), nada.texto);
  sinVoz();
  const sinLaVoz = await pedirHacerAhora();
  ver("Sin voz en off, dice que no hace falta", !sinLaVoz.ok && /sin voz/.test(sinLaVoz.texto), sinLaVoz.texto);
});

await probar("hacer ahora: Telegram", async () => {
  Object.assign(CONFIG.voz, { modo: "auto", comando: "x", horario: fueraDeHorario(), urgenteDias: 0, memoriaMinMb: 10 ** 9, cerrarChrome: false });
  planificar({ productos: PRODUCTOS_VOZ, calendario: [] }, hoy);
  const fecha = sumarDias(hoy, 2);
  const otra = sumarDias(hoy, 4);
  const chat = { chat: { id: Number(CHAT) } };
  const desde = estado.telegram.length;
  const n8nAntes = estado.n8n.length;
  const enviados = () => estado.telegram.slice(desde);
  const textos = () => enviados().filter((x) => x.metodo === "sendMessage").map((x) => x.datos.text || "");
  const hasta = async (cond) => {
    for (let i = 0; i < 60 && !cond(); i++) await esperar(100);
  };
  iniciarEscucha().catch(() => {});
  // Sin memoria: no pide nada, dice cuánto falta y deja el botón para probar de nuevo.
  estado.updates.push({ update_id: 301, callback_query: { id: "h1", data: `ha|${fecha}`, message: { ...chat, message_id: 51 } } });
  await hasta(() => textos().some((x) => /Todavía no alcanza la memoria/.test(x)));
  const n8nSinMemoria = estado.n8n.length;
  // Con memoria: pide la vuelta a n8n (como Rehacer) y el botón pasa a "Armando".
  CONFIG.voz.memoriaMinMb = 1;
  estado.updates.push({ update_id: 302, callback_query: { id: "h2", data: `ha|${fecha}`, message: { ...chat, message_id: 52 } } });
  await hasta(() => estado.n8n.length > n8nAntes);
  // /hacer de otro chat no hace nada; el del dueño, con el pedido en curso, avisa que ya lo está armando.
  estado.updates.push({ update_id: 303, message: { text: "/hacer", chat: { id: 999 } } }, { update_id: 304, message: { text: "/hacer", ...chat } });
  await hasta(() => textos().some((x) => /Ya los estoy armando/.test(x)));
  // Rehacer fuera del horario de la voz: queda para la noche, con el botón para rehacerlo ya.
  estado.updates.push({ update_id: 305, callback_query: { id: "h3", data: `re|${otra}`, message: { ...chat, message_id: 53 } } });
  await hasta(() => enviados().some((x) => x.metodo === "editMessageReplyMarkup" && x.datos.message_id === 53));
  detenerEscucha();
  await esperar(300);
  const menu = enviados().find((x) => x.metodo === "setMyCommands");
  ver("El menú del bot tiene /hacer", (menu?.datos?.commands || []).some((c) => c.command === "hacer"), JSON.stringify(menu?.datos));
  const falta = enviados().find((x) => x.metodo === "sendMessage" && /Todavía no alcanza la memoria/.test(x.datos.text || ""));
  const toast = enviados().find((x) => x.metodo === "answerCallbackQuery" && x.datos.callback_query_id === "h1");
  ver(
    "Sin memoria no pide nada: dice cuánto falta, con el botón para probar de nuevo",
    n8nSinMemoria === n8nAntes && /faltan/.test(falta?.datos?.text || "") && falta?.datos?.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data === `ha|${fecha}` && /Falta memoria/.test(toast?.datos?.text || ""),
    JSON.stringify(falta?.datos),
  );
  const pedidos = estado.n8n.slice(n8nAntes);
  const armando = enviados().find((x) => x.metodo === "editMessageReplyMarkup" && x.datos.message_id === 52);
  ver(
    "Con memoria, le pide a n8n la vuelta del video (como Rehacer) y el botón dice «Armando»",
    pedidos[0]?.datos?.fecha === fecha && pedidos[0]?.datos?.estado === "rehacer" && /Hacer ahora/.test(pedidos[0]?.datos?.nota || "") && pedidos[0]?.datos?.clave === CLAVE_MOTOR && /Armando con voz/.test(JSON.stringify(armando?.datos || {})),
    JSON.stringify(pedidos),
  );
  ver("/hacer de otro chat no contesta ni pide nada", textos().filter((x) => /Ya los estoy armando/.test(x)).length === 1 && pedidos.filter((x) => /Hacer ahora/.test(x.datos.nota || "")).length === 1);
  const rehacer = enviados().find((x) => x.metodo === "editMessageReplyMarkup" && x.datos.message_id === 53);
  ver(
    "Rehacer fuera del horario de la voz deja el botón «Rehacerlo ahora» y lo anota",
    JSON.stringify(rehacer?.datos?.reply_markup || {}).includes(`ha|${otra}`) && /rehacerlo/.test(espera.esperando(hoy).find((v) => v.fecha === otra)?.motivo || ""),
    JSON.stringify(rehacer?.datos),
  );
  const vuelta = planificar({ productos: PRODUCTOS_VOZ, calendario: [{ fecha, estado: "rehacer", producto: "Taza A", linea: "tazas" }] }, hoy);
  for (const x of vuelta.a_generar) espera.tomarFechaForzada(x.fecha);
  ver("La vuelta que arranca n8n arma ese video, de día y con voz", vuelta.a_generar.length === 1 && vuelta.a_generar[0]?.fecha === fecha && !espera.hayForzado(), JSON.stringify(vuelta.resumen));
  await esperar(300); // el aviso de la vuelta sale sin esperar
  espera.terminarCadena();
  sinVoz();
});

await probar("hacer ahora: sigue de a uno hasta que no quede ninguno", async () => {
  Object.assign(CONFIG.voz, { modo: "auto", comando: "x", horario: fueraDeHorario(), urgenteDias: 0, memoriaMinMb: 1, cerrarChrome: false });
  // Esperan tres (mañana, pasado y el otro); el resto ya tiene video.
  const calendario = Array.from({ length: CONFIG.diasAdelante + 1 }, (_, d) => ({
    fecha: sumarDias(hoy, d),
    estado: [1, 2, 3].includes(d) ? "pendiente" : "aprobado",
    producto: `Taza ${d}`,
    linea: "tazas",
  }));
  const vuelta = () => planificar({ productos: PRODUCTOS_VOZ, calendario }, hoy);
  // Lo que hace el motor cuando sale el video de esa vuelta (y n8n lo guarda en la planilla).
  const salio = async (fecha) => {
    espera.tomarFechaForzada(fecha);
    espera.sacarDeEspera(fecha);
    calendario.find((r) => r.fecha === fecha).estado = "esperando_ok";
    seguirCadena();
    await esperar(600);
  };
  vuelta();
  const n8nAntes = estado.n8n.length;
  const desde = estado.telegram.length;
  const r = await pedirHacerAhora();
  const fechas = [];
  for (let i = 0; i < 3; i++) {
    const v = vuelta();
    fechas.push(v.a_generar.map((x) => x.fecha).join());
    if (v.a_generar[0]) await salio(v.a_generar[0].fecha);
  }
  const pedidos = estado.n8n.slice(n8nAntes).map((x) => `${x.datos.fecha}:${x.datos.estado}`);
  const textos = estado.telegram.slice(desde).filter((x) => x.metodo === "sendMessage").map((x) => x.datos.text || "");
  ver(
    "Un toque arma los tres, de a uno: cada video sale y recién ahí pide el siguiente",
    r.ok && fechas.join("|") === [1, 2, 3].map((d) => sumarDias(hoy, d)).join("|") && pedidos.join() === [1, 2, 3].map((d) => `${sumarDias(hoy, d)}:rehacer`).join(),
    JSON.stringify({ fechas, pedidos }),
  );
  ver(
    "Avisa al empezar y al terminar, sin un mensaje por vuelta",
    textos.filter((x) => /Armo ahora, con voz/.test(x)).length === 1 && textos.some((x) => /Listo: armé con voz los 3 videos que esperaban/.test(x)) && !espera.cadena(),
    JSON.stringify(textos),
  );
  // Si en el medio falta memoria, para y dice cuánto falta, con el botón para seguir.
  for (const d of [1, 2]) calendario[d].estado = "pendiente";
  vuelta();
  const desde2 = estado.telegram.length;
  await pedirHacerAhora();
  const primera = vuelta().a_generar[0]?.fecha;
  CONFIG.voz.memoriaMinMb = 10 ** 9;
  await salio(primera);
  const corte = estado.telegram.slice(desde2).find((x) => x.metodo === "sendMessage" && /Queda 1 esperando/.test(x.datos.text || ""));
  ver(
    "Si en el medio falta memoria, para y lo dice, con el botón para seguir",
    /armé con voz el video que esperaba/.test(corte?.datos?.text || "") && /no alcanza la memoria/.test(corte?.datos?.text || "") && corte?.datos?.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data === "ha|" && !espera.cadena(),
    JSON.stringify(corte?.datos),
  );
  espera.soltarForzado();
  sinVoz();
});

await probar("hacer ahora: aviso cuando un video espera la voz", async () => {
  Object.assign(CONFIG.voz, { modo: "auto", comando: "x", horario: "", urgenteDias: 0, memoriaMinMb: 10 ** 9, cerrarChrome: false });
  const f = sumarDias(hoy, 5);
  const desde = estado.telegram.length;
  const r1 = await generar({ fecha: f, linea: "tazas", producto: "Taza A" });
  const r2 = await generar({ fecha: f, linea: "tazas", producto: "Taza A" });
  const avisos = estado.telegram.slice(desde).filter((x) => x.metodo === "sendMessage" && /espera la voz/.test(x.datos.text || ""));
  const anotado = espera.esperando(hoy).find((v) => v.fecha === f);
  ver(
    "Un video que espera la voz queda pendiente y avisa una vez por día, con el botón «Hacer ahora»",
    r1.estado === "pendiente" && r2.estado === "pendiente" && /Espera la voz/.test(r1.nota) && avisos.length === 1 && avisos[0].datos.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data === `ha|${f}`,
    JSON.stringify(avisos.map((a) => a.datos)),
  );
  ver("Queda anotado, con el motivo y el mensaje del aviso", Boolean(anotado?.aviso?.mensaje) && /la voz necesita/.test(anotado?.motivo || ""), JSON.stringify(anotado));
  await cerrarAvisoEspera(anotado?.aviso, true);
  const cierre = estado.telegram.at(-1);
  ver("Cuando el video sale, el aviso pierde el botón", cierre?.metodo === "editMessageReplyMarkup" && cierre.datos.message_id === anotado?.aviso?.mensaje && /Ya se armó, con voz/.test(JSON.stringify(cierre.datos.reply_markup)));
  sinVoz();
  await fs.rm(ARCHIVO_ESPERA(), { force: true });
});

await probar("voz: frases", async () => {
  const textos = { etiqueta: "Tazas", p1: "Tu café, en la taza justa", p2_titulo: "Taza de cerámica", p2_punto_1: "Capacidad de 350 ml", p2_punto_2: "Pack de 6 unidades", p2_punto_3: "Apta lavavajillas", p3_titulo: "Pedilas hoy", p3_sub: "Todo el catálogo en la web" };
  const linea = LINEAS.tazas;
  const pant = fr.pantallasDelVideo(textos, { linea });
  const f = fr.frasesDePlantilla(textos, pant);
  ver("Sin IA, las frases salen de los textos de las pantallas y pasan el control", f?.length === 3 && fr.controlarFrases(f, pant, { linea }).length === 0 && /WhatsApp/.test(f[2]), JSON.stringify(f));
  ver("Sin IA, el cierre va con coma, que suena menos cortado: «Pedilas hoy, escribinos por WhatsApp.»", f?.[2] === "Pedilas hoy, escribinos por WhatsApp.", JSON.stringify(f));
  const control = (frases) => fr.controlarFrases(frases, pant, { linea });
  ver("Un número que no está en su pantalla no pasa", control(["Tu café en la taza justa.", "Capacidad de 500 ml.", "Pedilas hoy."]).some((x) => x.includes("500")));
  ver("Palabras prohibidas del negocio y de la línea", control(["Llegan desde Córdoba.", "La taza más barata.", "Pedilas hoy."]).filter((x) => /menciona/.test(x)).length === 2);
  ver("Tuteo, exclamaciones, teléfonos y direcciones web", ["Pide la tuya.", "¡Llegaron!", "Llamá al 351 444-5555.", "Mirá marca.com.ar"].every((x) => control(["Tu café.", "Capacidad de 350 ml.", x]).length > 0));
  ver("Una frase demasiado larga para 4 segundos no pasa", control(["Tu café en la taza justa, la de siempre, la que te gusta para cada mañana del año.", "Capacidad de 350 ml.", "Pedilas hoy."]).length > 0);
  CONFIG.estilo = "clasico";
  const pantClasico = fr.pantallasDelVideo(textos, { linea });
  CONFIG.estilo = "cajas";
  ver("En el estilo clásico (sin botón de WhatsApp) la voz no puede nombrar WhatsApp", fr.controlarFrases(["Tu café.", "Capacidad de 350 ml.", "Escribinos por WhatsApp."], pantClasico, { linea }).some((x) => /WhatsApp/.test(x)));
  const caption = "Tazas de 350 ml.\nMirá la web.\n\n#tazas #cafe";
  const con = fr.captionConAviso(caption, true);
  ver(
    "El aviso de IA va en el posteo antes de los hashtags, una sola vez, y sale si el video quedó sin voz",
    con === "Tazas de 350 ml.\nMirá la web.\n🎙️ Voz generada con IA.\n\n#tazas #cafe" && fr.captionConAviso(con, true) === con && fr.captionConAviso(con, false) === caption,
    con,
  );
  estado.geminiRespuestas.push(JSON.stringify({ voz: ["Tu café, en la taza justa.", "Tazas de cerámica de 350 ml.", "Pedilas hoy mismo, escribinos por WhatsApp."] }));
  const ia = await fr.escribirFrases({ textos, linea, producto: "Taza" });
  const pedidoIa = estado.gemini.at(-1)?.datos?.systemInstruction?.parts?.[0]?.text || "";
  ver("Con IA: las frases las escribe Gemini, con las reglas del negocio", ia.origen === "gemini" && ia.frases?.[1] === "Tazas de cerámica de 350 ml." && pedidoIa.includes("MARCA DE PRUEBA") && pedidoIa.includes("Córdoba") && !/\{[A-Z_]+\}/.test(pedidoIa), JSON.stringify(ia));
  estado.geminiRespuestas.push(JSON.stringify({ voz: ["Uno.", "Capacidad de 900 ml.", "Pedilas."] }), JSON.stringify({ voz: ["Uno.", "Capacidad de 900 ml.", "Pedilas."] }));
  const mal = await fr.escribirFrases({ textos, linea, producto: "Taza" });
  ver("Si la IA falla dos veces el control, las frases salen de las pantallas", mal.origen === "pantallas" && mal.frases?.length === 3 && /no pasaron el control/.test(mal.avisos.join(" ")), JSON.stringify(mal));
  const conPrecio = { ...textos, p2_punto_1: "Precio: $4.800", p2_punto_2: "Pack de 6 unidades", p2_punto_3: "Apta lavavajillas" };
  const precio = { texto: "$4.800", unidad: "", mes: "" };
  const pantPrecio = fr.pantallasDelVideo(conPrecio, { precio, linea });
  const fp = fr.frasesDePlantilla(conPrecio, pantPrecio, precio);
  ver(
    "Sin IA, el precio se dice una sola vez (no «Precio: $4.800, a $4.800»)",
    fp?.[1] === "Pack de 6 unidades, a $4.800." && (fp.join(" ").match(/4\.800/g) || []).length === 1 && fr.controlarFrases(fp, pantPrecio, { linea, mostrarPrecio: true }).length === 0,
    JSON.stringify(fp),
  );
  const controlPrecio = (frases) => fr.controlarFrases(frases, pantPrecio, { linea, mostrarPrecio: true });
  const conPrecio70 = "Vienen 6 tazas por pack y el pack sale $4.800.";
  ver(
    "Una frase con precio de unas 70 letras dichas entra (con el tope de 62, la mitad de las frases con precio no pasaban)",
    fr.largoHablado(conPrecio70) > 62 && fr.largoHablado(conPrecio70) <= 75 && controlPrecio(["Tu café de cada mañana, en la taza justa.", conPrecio70, "Pedilas hoy mismo y escribinos por WhatsApp."]).length === 0,
    String(fr.largoHablado(conPrecio70)),
  );
  const masDe75 = "Cada pack trae seis tazas esmaltadas apilables y cuesta $4.800.";
  ver("La que pasa de 75 letras dichas no pasa, y el aviso dice cuánto mide", controlPrecio(["Tu café de cada mañana, en la taza justa.", masDe75, "Pedilas hoy mismo y escribinos por WhatsApp."]).some((x) => /demasiado larga.*unas \d+ letras.*máximo 75/.test(x)));
  const larga = JSON.stringify({ voz: ["Tu café de cada mañana, en la taza justa.", masDe75, "Pedilas hoy mismo y escribinos por WhatsApp."] });
  estado.geminiRespuestas.push(larga, larga);
  const antesMezcla = estado.gemini.length;
  const mezcla = await fr.escribirFrases({ textos: conPrecio, precio, linea, producto: "Taza", mostrarPrecio: true });
  const pedidosMezcla = estado.gemini.slice(antesMezcla);
  ver(
    "Si la IA no logra acortar una frase, esa sola sale de la pantalla y las otras quedan como las escribió, sin cambiar de modelo",
    mezcla.origen === "gemini" &&
      JSON.stringify(mezcla.frases) === JSON.stringify(["Tu café de cada mañana, en la taza justa.", "Pack de 6 unidades, a $4.800.", "Pedilas hoy mismo y escribinos por WhatsApp."]) &&
      pedidosMezcla.length === 2 &&
      JSON.stringify(pedidosMezcla[1].datos).includes("máximo 75") &&
      mezcla.avisos.includes("Voz con gemini-de-prueba: la frase 2 no entraba en 4 segundos y la armé con el texto de la pantalla."),
    JSON.stringify({ mezcla, modelos: pedidosMezcla.map((p) => p.modelo) }),
  );
  reiniciarGemini();
  estado.geminiFallas["gemini-de-prueba"] = [503, 503];
  estado.geminiRespuestas.push(JSON.stringify({ voz: ["Tu café, en la taza justa.", "Tazas de cerámica de 350 ml.", "Pedilas hoy mismo, escribinos por WhatsApp."] }));
  const reserva = await fr.escribirFrases({ textos, linea, producto: "Taza" });
  ver("Si Gemini está saturado, la voz la escribe uno de reserva y lo dice", reserva.origen === "gemini" && reserva.avisos.includes(`Voz con ${GEMINI_RESPALDO[0]}.`), JSON.stringify(reserva.avisos));
  reiniciarGemini();
  const cortas = fr.frasesCortas(["Armá melamina sin ayuda.", "Precio: $8.700, el kit completo de escuadras.", "Pedilo ya por WhatsApp."]);
  ver("Las frases cortitas o con títulos («Precio:») no pasan: suenan tipo telegrama", cortas.length === 3 && /tipo telegrama/.test(cortas[0]) && /dos puntos/.test(cortas[1]), JSON.stringify(cortas));
  const telegrama = JSON.stringify({ voz: ["Armá tazas sin vueltas", "Llevá 350 ml", "Pedilas ya por WhatsApp"] });
  estado.geminiRespuestas.push(telegrama, telegrama, JSON.stringify({ voz: ["Tu café de cada mañana, en la taza justa", "Es de cerámica y le entran 350 ml", "Pedilas hoy mismo y escribinos por WhatsApp"] }));
  const antesVoz = estado.gemini.length;
  const otra = await fr.escribirFrases({ textos, linea, producto: "Taza" });
  ver(
    "Si la voz sale tipo telegrama dos veces, la escribe un modelo de otra familia, con punto final",
    otra.origen === "gemini" && otra.frases?.every((x) => x.endsWith(".")) && estado.gemini.slice(antesVoz).map((x) => x.modelo).join() === ["gemini-de-prueba", "gemini-de-prueba", GEMINI_RESPALDO[0]].join() &&
      otra.avisos.includes(`Voz con ${GEMINI_RESPALDO[0]}: las frases de gemini-de-prueba no pasaron el control.`),
    JSON.stringify(otra),
  );
  reiniciarGemini();
  // La voz clonada dice las preguntas como afirmaciones: se le pide una vez a la IA que afirme.
  const conPreg = (f1) => JSON.stringify({ voz: [f1, "Es de cerámica y le entran 350 ml.", "Pedilas hoy mismo y escribinos por WhatsApp."] });
  const preg = "¿Querés tu café de cada mañana en la taza justa?";
  const afirma = "Tu café de cada mañana, en la taza justa.";
  estado.geminiRespuestas.push(conPreg(preg), conPreg(afirma));
  let antesPreg = estado.gemini.length;
  const sinPreg = await fr.escribirFrases({ textos, linea, producto: "Taza" });
  const pedidosPreg = estado.gemini.slice(antesPreg);
  ver(
    "Si la IA pregunta en la voz, se le pide una vez que lo diga afirmando (la voz no entona las preguntas)",
    sinPreg.origen === "gemini" && sinPreg.frases?.[0] === afirma && pedidosPreg.length === 2 && JSON.stringify(pedidosPreg[1].datos).includes("afirmando") && !sinPreg.avisos.length,
    JSON.stringify({ sinPreg, n: pedidosPreg.length }),
  );
  estado.geminiRespuestas.push(conPreg(preg), conPreg(preg));
  antesPreg = estado.gemini.length;
  const insiste = await fr.escribirFrases({ textos, linea, producto: "Taza" });
  ver("Si insiste con la pregunta, queda esa: no cambia de modelo ni sale de las pantallas", insiste.origen === "gemini" && insiste.frases?.[0] === preg && estado.gemini.length - antesPreg === 2, JSON.stringify(insiste));
  estado.geminiRespuestas.push(conPreg(preg), JSON.stringify({ voz: ["Uno.", "Capacidad de 900 ml.", "Pedilas."] }));
  antesPreg = estado.gemini.length;
  const rompe = await fr.escribirFrases({ textos, linea, producto: "Taza" });
  ver("Si al afirmar rompe otra regla, quedan las frases que preguntaban", rompe.origen === "gemini" && rompe.frases?.[0] === preg && estado.gemini.length - antesPreg === 2, JSON.stringify(rompe));
  const pedidoVoz = estado.gemini.at(-1)?.datos?.systemInstruction?.parts?.[0]?.text || "";
  const pedidoTextosPath = path.join(RAIZ, "prompts", "textos.md");
  ver(
    "Los pedidos dicen que la voz va sin preguntas y que las tildes se escriben aunque el producto venga sin ellas",
    pedidoVoz.includes("sin preguntas") && pedidoVoz.includes('"óvalo"') && (await fs.readFile(pedidoTextosPath, "utf8")).includes('"ovalo" va "óvalo"'),
  );
  reiniciarGemini();
  ver(
    "El control de voseo atrapa más formas de tú (trabajas, pídelo, llévate) y no las de vos",
    ["Firme mientras trabajas.", "Pídelo hoy.", "Llévate el kit."].every((x) => TUTEO.test(x)) && !["Firme mientras trabajás.", "Pedilo hoy.", "Llevate el kit.", "Usás menos espacio."].some((x) => TUTEO.test(x)),
  );
});

await probar("voz: la música queda debajo de la voz", async () => {
  const { argumentosAudio, gananciasDeMezcla, musicaBajoVoz } = await import("../motor/render.mjs");
  // Un tema grabado fuerte y una voz que sale bajita: con eso, la música tapaba la voz.
  const musica = path.join(TMP, "musica-fuerte.wav");
  const vozBaja = path.join(TMP, "voz-bajita.wav");
  await correrFfmpeg(["-f", "lavfi", "-i", "sine=frequency=330:sample_rate=48000:duration=20", "-af", "volume=12dB", musica]);
  await correrFfmpeg(["-f", "lavfi", "-i", "sine=frequency=220:sample_rate=48000:duration=3", "-af", "volume=-14dB", vozBaja]);
  const voz = { tramos: [{ ruta: vozBaja, inicio: 0.3, tempo: 1 }, { ruta: vozBaja, inicio: 5.3, tempo: 1 }] };
  const g = await gananciasDeMezcla({ tema: musica, voz });
  const separacion = (x) => x.vozLufs + x.voz - (x.musicaLufs + x.musica);
  ver(
    "Antes de mezclar, la voz sube a -16 LUFS y la música queda 12 dB debajo, venga como venga grabada",
    g.voz > 10 && g.musica < -10 && Math.abs(g.vozLufs + g.voz + 16) < 0.2 && Math.abs(separacion(g) - musicaBajoVoz()) < 0.2 && musicaBajoVoz() === 12,
    JSON.stringify(g),
  );
  const grafo = (a) => a[a.indexOf("-filter_complex") + 1];
  const con = grafo(argumentosAudio({ videoMudo: "v.mp4", destino: "x.mp4", tema: musica, voz, ganancias: g }));
  const sin = grafo(argumentosAudio({ videoMudo: "v.mp4", destino: "x.mp4", tema: musica, voz }));
  ver(
    "La mezcla usa esas ganancias (y sin medición, la música a la mitad, como antes)",
    con.includes(`volume=${g.voz.toFixed(2)}dB,asplit=2`) && con.includes(`volume=${g.musica.toFixed(2)}dB[musica]`) && sin.includes("volume=0.5[musica]") && !sin.includes("dB,asplit"),
    con,
  );
  process.env.MUSICA_BAJO_VOZ_DB = "18";
  const g2 = await gananciasDeMezcla({ tema: musica, voz });
  delete process.env.MUSICA_BAJO_VOZ_DB;
  ver("MUSICA_BAJO_VOZ_DB cambia cuánto queda la música debajo de la voz", Math.abs(separacion(g2) - 18) < 0.2, JSON.stringify(g2));
});

await probar("voz: dónde entra cada frase", async () => {
  const p = voz.planearVoz([{ ruta: "a", duracion: 3 }, { ruta: "b", duracion: 5 }, { ruta: "c", duracion: 4 }], 1.2);
  ver("Cada frase arranca con su pantalla y la que no entra se acelera un poco", p.ok && p.tramos.map((t) => t.inicio).join() === "0.3,5.3,10.3" && p.tramos[1].tempo > 1.08 && p.tramos[1].tempo < 1.1 && p.tramos[0].tempo === 1, JSON.stringify(p));
  const no = voz.planearVoz([{ ruta: "a", duracion: 6.5 }], 1.2);
  ver("Si habría que acelerarla de más, el video sale sin voz (con el motivo)", !no.ok && /máximo es 20 %/.test(no.motivo), JSON.stringify(no));
});

await probar("voz: navegador", async () => {
  // Un /proc falso como el de una compu de verdad: los hijos de Chrome reescriben su línea de comandos.
  const proc = path.join(TMP, "proc");
  const proceso = async (pid, ppid, exe, cmdline) => {
    const d = path.join(proc, String(pid));
    await fs.mkdir(d, { recursive: true });
    await fs.writeFile(path.join(d, "cmdline"), cmdline);
    await fs.writeFile(path.join(d, "stat"), `${pid} (chrome) S ${ppid} 1 1 0 -1`);
    await fs.symlink(exe, path.join(d, "exe"));
  };
  const CH = "/opt/google/chrome/chrome";
  await proceso(1001, 900, CH, `${CH}\0--restore-last-session\0`);
  await proceso(1002, 1001, CH, `${CH} --type=renderer --lang=es`);
  await proceso(1003, 1002, CH, `${CH} --type=gpu-process`);
  await proceso(1004, 901, "/snap/chromium/2890/usr/lib/chromium-browser/chrome", "/snap/chromium/2890/usr/lib/chromium-browser/chrome\0");
  await proceso(1005, 950, CH, `${CH}\0--headless=new\0--remote-debugging-port=9222\0`);
  await proceso(1006, 960, "/home/u/.cache/puppeteer/chrome-headless-shell/linux-1/chrome-headless-shell", "chrome-headless-shell\0");
  await proceso(1007, 902, `${CH} (deleted)`, `${CH}\0`);
  await proceso(1008, 903, "/usr/bin/firefox", "/usr/bin/firefox\0");
  const todos = voz.procesosChrome(proc);
  const principales = voz.chromesAbiertos(todos).map((p) => p.pid).sort();
  ver("Del navegador solo cuentan los procesos principales (no los hijos, ni los sin ventana, ni HyperFrames)", principales.join() === "1001,1004,1007" && todos.length === 6, JSON.stringify(todos.map((p) => p.pid)));
  Object.assign(CONFIG.voz, { modo: "auto", comando: "x", memoriaMinMb: 10 ** 9, cerrarChrome: true, horario: "" });
  const sinHorario = await voz.prepararMemoria();
  sinVoz();
  ver("Sin VOZ_HORARIO nunca cierra el navegador, aunque falte memoria", !sinHorario.ok && !sinHorario.chromeCerrado && /la voz necesita/.test(sinHorario.motivo), JSON.stringify(sinHorario));
});

await probar("voz: n8n", async () => {
  const destino = path.join(TMP, "flujo-voz.json");
  const r = await correrNode("motor/armar-n8n.mjs", [], { env: { VIDEOS_FLUJO: destino, VOZ_COMANDO: "python3 voz.py", VOZ_HORARIO: "23-5" } });
  const flujo = JSON.parse(await fs.readFile(destino, "utf8"));
  const texto = JSON.stringify(flujo);
  const generar = flujo.nodes.find((n) => n.name === "Motor: generar video");
  ver("Con voz y horario, el flujo también corre en esas horas y le espera 30 min a cada video", r.codigo === 0 && texto.includes("0 23-23,0-5,8-21 * * *") && generar?.parameters?.options?.timeout === 1800000, r.salida);
});

if (!pythonVoz) {
  console.log("⚪ Voz con el comando: salteada (no hay un Python con numpy y num2words; instalá la voz o pasá VOZ_PYTHON_PRUEBAS)");
} else {
  await probar("voz: comando simulado", async () => {
    await fs.mkdir(DIR_VOZ, { recursive: true });
    await fs.writeFile(path.join(DIR_VOZ, "config.json"), JSON.stringify({ motor: "simulada" }));
    Object.assign(process.env, { VOZ_CONFIG: path.join(DIR_VOZ, "config.json"), VOZ_CARPETA_VOCES: path.join(DIR_VOZ, "voces"), VOZ_TURNO: path.join(DIR_VOZ, "turno.lock") });
    // Una "grabación" de 13 s y la voz armada con preparar_voz.py, como lo haría el dueño.
    const grabacion = path.join(DIR_VOZ, "grabacion.wav");
    const armar = spawnSync(pythonVoz, ["-c", `import sys; sys.path.insert(0, ${JSON.stringify(path.join(RAIZ, "voz"))}); import comun; comun.guardar_wav(${JSON.stringify(grabacion)}, comun.murmullo(open(${JSON.stringify(path.join(RAIZ, "voz/texto-para-grabar.txt"))}).read().split("\\n")[-2], 44100, 1) * 0.6, 44100)`], { encoding: "utf8" });
    const sinPermiso = spawnSync(pythonVoz, [path.join(RAIZ, "voz/preparar_voz.py"), grabacion], { encoding: "utf8", env: process.env });
    const preparar = spawnSync(pythonVoz, [path.join(RAIZ, "voz/preparar_voz.py"), grabacion, "--es-mi-voz"], { encoding: "utf8", env: process.env });
    ver("preparar_voz pide confirmar de quién es la voz y después la guarda", armar.status === 0 && sinPermiso.status === 2 && /--es-mi-voz/.test(sinPermiso.stdout) && preparar.status === 0 && existsSync(path.join(DIR_VOZ, "voces/mi-voz/referencia.wav")), armar.stderr + sinPermiso.stdout + preparar.stdout + preparar.stderr);
    conVozSimulada();
    const e = await voz.estadoVoz();
    ver("El estado del comando dice el motor y que está la voz", e.ok && e.motor === "simulada" && e.tieneVoz, JSON.stringify(e));
    const g = await voz.generarVoz({ frases: ["Tu café, en la taza justa.", "Tazas de 350 ml, pack x6.", "Pedilas hoy."], carpeta: path.join(TMP, "trabajos", "voz-prueba") });
    const leido = g.archivos?.[1]?.leido || "";
    ver("El comando deja un audio por frase y los números se leen con palabras", g.ok && g.archivos.length === 3 && g.archivos.every((a) => a.duracion > 0.3 && existsSync(a.ruta)) && /trescientos cincuenta mililitros/.test(leido) && /por seis/.test(leido), JSON.stringify(g));
    process.env.VOZ_SIMULADA_FALLA = "sin memoria de prueba";
    const falla = await voz.generarVoz({ frases: ["Hola.", "Hola.", "Hola."], carpeta: path.join(TMP, "trabajos", "voz-falla") });
    delete process.env.VOZ_SIMULADA_FALLA;
    ver("Si el comando falla, el motor recibe el motivo", !falla.ok && /falla simulada/.test(falla.motivo), JSON.stringify(falla));
    process.env.VOZ_SIMULADA_DEMORA = "30";
    CONFIG.voz.timeoutMin = 0.03;
    const inicio = Date.now();
    const lenta = await voz.generarVoz({ frases: ["Hola.", "Hola.", "Hola."], carpeta: path.join(TMP, "trabajos", "voz-lenta") });
    delete process.env.VOZ_SIMULADA_DEMORA;
    ver("Si tarda más que VOZ_TIMEOUT_MIN, la corta (sale ordenada, sin esperar los 30 s)", !lenta.ok && /tardó más/.test(lenta.motivo) && Date.now() - inicio < 15000, JSON.stringify(lenta));
    CONFIG.voz.nombre = "otra";
    const sinLaVoz = await voz.generarVoz({ frases: ["Hola.", "Hola.", "Hola."], carpeta: path.join(TMP, "trabajos", "voz-otra") });
    sinVoz();
    ver("Si no existe la voz, dice cómo cargarla", !sinLaVoz.ok && /voz-preparar/.test(sinLaVoz.motivo), JSON.stringify(sinLaVoz));
    const chequeo = await correrNode("motor/chequeo.mjs", [], { env: { VOZ_COMANDO: COMANDO_VOZ, VOZ_TOPE_MEMORIA: "no", VOZ_MEMORIA_MIN_MB: "1" } });
    ver("npm run chequeo revisa la voz", /✅ Voz en off: VoxCPM2 simulada en cpu, con la voz "mi-voz"/.test(chequeo.salida) && /✅ Frases de voz sin IA/.test(chequeo.salida), chequeo.salida);
  });

  await probar("voz: publicar con la marca de IA", async () => {
    const conIa = await publicarReel({ ruta: ARCHIVO_VIDEO, caption: "Con voz", conIa: true });
    const contenedor = estado.graph.filter((x) => x.ruta === "/ig1/media" && x.metodo === "POST").at(-1)?.form || {};
    ver("Instagram: el contenedor lleva is_ai_generated", conIa.ok && contenedor.is_ai_generated === "true" && !conIa.sinMarcaIa);
    estado.rechazarIa = true;
    const rechazo = await publicarReel({ ruta: ARCHIVO_VIDEO, caption: "Con voz", conIa: true });
    const antes = estado.buffer.length;
    const redes = await mandarARedes({ producto: "Taza", fecha: hoy, caption: "Texto #a", gancho: "Tu café", urlInstagram: `${BASE}/video.mp4`, ruta: ARCHIVO_VIDEO, conIa: true });
    estado.rechazarIa = false;
    const creados = estado.buffer.slice(antes).filter((x) => /createPost/.test(x.query)).map((x) => x.variables.input);
    ver("Si una red no acepta la marca, publica igual sin ella y lo anota", rechazo.ok && rechazo.sinMarcaIa && redes.ok && redes.redes.every((x) => x.ok && x.sinMarcaIa), JSON.stringify({ rechazo, redes }));
    ver("Buffer: primero manda la marca a TikTok y a YouTube", creados.some((x) => x.metadata?.tiktok?.isAiGenerated) && creados.some((x) => x.metadata?.youtube?.isAiGenerated));
  });
}

// ---------- 13. Render con HyperFrames (opcional) ----------
if (conRender) {
  for (const estilo of ["cajas", "clasico"]) {
    await probar(`render ${estilo}`, async () => {
      await escribirNegocio({ estilo });
      refrescarNegocio();
      const antes = estado.telegram.filter((x) => x.metodo === "sendVideo").length;
      const fila = await generar({ fecha: sumarDias(hoy, estilo === "cajas" ? 20 : 21), linea: "tazas", producto: "Taza de cerámica 350 ml x6 unid", link: `${BASE}/producto/woo`, mostrar_precio: true, prueba: true });
      const ruta = path.join(RUTAS.salida, fila.archivo || "x");
      const info = existsSync(ruta) ? await new Promise((resolve) => {
        const p = spawn("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=width,height", "-of", "json", ruta]);
        let s = "";
        p.stdout.on("data", (d) => (s += d));
        p.on("close", () => resolve(JSON.parse(s || "{}")));
      }) : {};
      const v = (info.streams || []).find((x) => x.width) || {};
      ver(`Render ${estilo}: video de 15 s en 1080×1920, mandado a Telegram`, fila.estado === "esperando_ok" && Math.abs(Number(info.format?.duration) - 15) < 0.3 && v.width === 1080 && v.height === 1920 && estado.telegram.filter((x) => x.metodo === "sendVideo").length === antes + 1, JSON.stringify(fila));
      if (fila.archivo) console.log(`   video: ${ruta}`);
    });
  }

  await probar("render de dos marcas a la vez", async () => {
    // Otra marca, con su estilo y sus colores, pide un video para el mismo día que la principal: los dos salen, uno
    // detrás del otro, cada uno en su carpeta, y el de la otra marca llega a Telegram con su nombre y sus botones.
    await escribirNegocio({ estilo: "cajas" });
    refrescarNegocio();
    await correrNode("motor/marca.mjs", ["nueva", "otra", "--comparte", "todo", "--nombre", "OTRA MARCA"]);
    const archivo = path.join(MARCAS, "otra", "negocio.json");
    const n = JSON.parse(await fs.readFile(archivo, "utf8"));
    await fs.writeFile(archivo, JSON.stringify({ ...n, web: "https://otra-marca.com.ar", que_vende: "remeras estampadas", estilo: "clasico", colores: { principal: "#22C55E", oscuro: "#052E16" }, pausado: false }, null, 2));
    const fecha = sumarDias(hoy, 25);
    const pedido = { fecha, linea: "tazas", producto: "Taza de cerámica 350 ml x6 unid", link: `${BASE}/producto/woo`, prueba: true };
    const antes = estado.telegram.filter((x) => x.metodo === "sendVideo").length;
    const inicio = Date.now();
    const [uno, otra] = await Promise.all([generar(pedido), conMarca("otra", () => generar({ ...pedido, producto: "Remera de algodón", link: `${BASE}/producto/ld` }))]);
    const segundos = Math.round((Date.now() - inicio) / 1000);
    const rutaUno = path.join(RUTAS.salida, uno.archivo || "x");
    const rutaOtra = path.join(conMarca("otra", () => RUTAS.salida), otra.archivo || "x");
    const videos = estado.telegram.filter((x) => x.metodo === "sendVideo").slice(antes).map((x) => Buffer.from(x.datos.multipart || "", "latin1").toString("utf8"));
    ver(
      `Dos marcas, el mismo día: salen los dos videos, cada uno en la carpeta de su marca (${segundos} s)`,
      uno.estado === "esperando_ok" && otra.estado === "esperando_ok" && existsSync(rutaUno) && existsSync(rutaOtra) && rutaOtra.includes(`${path.sep}marcas${path.sep}otra${path.sep}`),
      JSON.stringify({ uno: uno.nota, otra: otra.nota }),
    );
    ver("El de la otra marca llega con su nombre y sus botones", videos.length === 2 && videos.some((v) => v.includes("🎬 OTRA MARCA ·") && v.includes(`pk|${fecha}|otra`)), videos.map((v) => v.slice(0, 300)).join(" || "));
    await fs.rm(path.join(MARCAS, "otra"), { recursive: true, force: true });
  });
}

if (conRender && pythonVoz) {
  // Los dos estilos, porque cada uno pone el aviso "Voz generada con IA" en otro lugar.
  for (const estilo of ["cajas", "clasico"]) await probar(`render con voz (${estilo})`, async () => {
    await escribirNegocio({ estilo });
    refrescarNegocio();
    conVozSimulada();
    const fila = await generar({ fecha: sumarDias(hoy, estilo === "cajas" ? 22 : 23), linea: "tazas", producto: "Taza de cerámica 350 ml x6 unid", link: `${BASE}/producto/woo`, mostrar_precio: false, prueba: true });
    sinVoz();
    const ruta = path.join(RUTAS.salida, fila.archivo || "x");
    const datos = existsSync(ruta)
      ? spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:format_tags=comment:stream=codec_type", "-of", "json", ruta], { encoding: "utf8" })
      : { stdout: "{}" };
    const info = JSON.parse(datos.stdout || "{}");
    const volumen = existsSync(ruta) ? spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", ruta, "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8" }).stderr : "";
    const lufs = Number((volumen.match(/I:\s+(-?[\d.]+) LUFS/g) || []).at(-1)?.match(/-?[\d.]+/)?.[0]);
    const caption = existsSync(ruta) ? await fs.readFile(ruta.replace(/\.mp4$/, ".txt"), "utf8") : "";
    // El servidor falso guarda el formulario como latin1 (tiene el video adentro): el texto se vuelve a leer como UTF-8.
    const mensaje = Buffer.from(estado.telegram.filter((x) => x.metodo === "sendVideo").at(-1)?.datos?.multipart || "", "latin1").toString("utf8");
    ver(
      "Render con voz: el video lleva la voz, el aviso de IA en el archivo y el posteo, y Telegram muestra lo que dice",
      fila.estado === "esperando_ok" && (info.streams || []).some((x) => x.codec_type === "audio") && /Voz generada con IA/.test(info.format?.tags?.comment || "") &&
        caption.includes("🎙️ Voz generada con IA.") && mensaje.includes("🎙️ Voz:") && /voz/i.test(fila.nota || ""),
      JSON.stringify({ nota: fila.nota, tags: info.format?.tags, telegram: mensaje.includes("🎙️ Voz:") }),
    );
    ver(`Render con voz: volumen parejo en -16 LUFS (${lufs})`, Math.abs(lufs + 16) <= 1.5);
    if (fila.archivo) console.log(`   video: ${ruta}`);
  });

  await probar("render: hacer ahora de punta a punta", async () => {
    // Un video que esperó la voz por falta de memoria sale con voz, de día, cuando el dueño toca "Hacer ahora".
    await escribirNegocio({ estilo: "cajas" });
    refrescarNegocio();
    conVozSimulada({ horario: fueraDeHorario(), memoriaMinMb: 10 ** 9, cerrarChrome: false });
    const fecha = sumarDias(hoy, 6);
    const pedido = { fecha, linea: "tazas", producto: "Taza de cerámica 350 ml x6 unid", link: `${BASE}/producto/woo` };
    const espero = await generar(pedido);
    const anotado = espera.esperando(hoy).find((v) => v.fecha === fecha);
    CONFIG.voz.memoriaMinMb = 1;
    const n8nAntes = estado.n8n.length;
    const r = await pedirHacerAhora({ fecha });
    const vuelta = planificar({ productos: [{ producto: pedido.producto, linea: "tazas", link: pedido.link }], calendario: [{ fecha, estado: "rehacer", producto: pedido.producto, linea: "tazas" }] }, hoy);
    const elegido = vuelta.a_generar.find((x) => x.fecha === fecha);
    for (const x of vuelta.a_generar) if (x.fecha !== fecha) espera.tomarFechaForzada(x.fecha);
    const fila = elegido ? await generar(elegido) : {};
    await esperar(700);
    sinVoz();
    const cierre = estado.telegram.filter((x) => x.metodo === "editMessageReplyMarkup" && x.datos.message_id === anotado?.aviso?.mensaje).at(-1);
    const siguiente = estado.n8n.slice(n8nAntes + 1)[0]?.datos;
    ver(
      "Hacer ahora: el video que esperaba la voz sale con voz, de día, el aviso pierde el botón y se pide el siguiente",
      espero.estado === "pendiente" && r.ok && fila.estado === "esperando_ok" && /voz/i.test(fila.nota || "") && !espera.esperando(hoy).some((v) => v.fecha === fecha) &&
        /Ya se armó, con voz/.test(JSON.stringify(cierre?.datos || {})) && siguiente?.estado === "rehacer" && siguiente?.fecha !== fecha,
      JSON.stringify({ r, nota: fila.nota, vuelta: vuelta.resumen, siguiente }),
    );
    espera.terminarCadena();
    espera.soltarForzado();
    await fs.rm(ARCHIVO_ESPERA(), { force: true });
  });
}

// ---------- Fin ----------
servidor.close();
console.log(`\n${bien}/${bien + fallas.length} pruebas bien${fallas.length ? `\nFallaron: ${fallas.join(" · ")}` : ""}`);
if (!conservar) await fs.rm(TMP, { recursive: true, force: true });
else console.log(`Carpeta de las pruebas: ${TMP}`);
process.exit(fallas.length ? 1 : 0);
