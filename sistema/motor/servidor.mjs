// Servidor del motor: n8n lo llama por HTTP (solo desde esta PC, salvo que se configure MOTOR_CLAVE).
// Antes de cada pedido vuelve a leer el negocio.json de la marca si cambió (hora, estilo, pausa…), sin reiniciar.
// Con varias marcas, cada flujo de n8n manda la suya en el encabezado x-motor-marca (sin él, es la principal).
import http from "node:http";
import fs from "node:fs/promises";
import {
  CONFIG, PRINCIPAL, RUTAS, VERSION, conMarca, etiquetaMarca, existeMarca, negocioTexto, nombresDeMarcas, obtenerMarca,
  refrescarNegocio,
} from "./config.mjs";
import { generar, ocupado, planificar, publicarPendientes } from "./flujo.mjs";
import { caminoInstagram, instagramConfigurado, renovarToken, wordpressConfigurado } from "./instagram.mjs";
import { enviarTexto, iniciarEscucha, telegramConfigurado } from "./telegram.mjs";
import { modoTextos } from "./textos.mjs";
import { bufferConfigurado, canalesBuffer } from "./buffer.mjs";
import { horarioVozTexto, vozActiva } from "./voz.mjs";
import { borrarViejos, log } from "./util.mjs";

const LOCALES = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
// La clave del motor es una sola (la del .env principal), sea cual sea la marca del pedido.
const MOTOR = obtenerMarca(PRINCIPAL).config;

function responder(res, codigo, datos) {
  const cuerpo = JSON.stringify(datos);
  res.writeHead(codigo, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(cuerpo) });
  res.end(cuerpo);
}

function leerCuerpo(req) {
  return new Promise((resolve, reject) => {
    let datos = "";
    req.on("data", (c) => {
      datos += c;
      if (datos.length > 10 * 1024 * 1024) reject(new Error("Pedido demasiado grande"));
    });
    req.on("end", () => {
      if (!datos.trim()) return resolve({});
      try {
        resolve(JSON.parse(datos));
      } catch {
        reject(new Error("El cuerpo no es un JSON válido"));
      }
    });
    req.on("error", reject);
  });
}

function autorizado(req) {
  if (MOTOR.clave) return req.headers["x-motor-clave"] === MOTOR.clave;
  return LOCALES.has(req.socket.remoteAddress);
}

const rutas = {
  "GET /estado": async () => ({
    ok: true,
    version: VERSION,
    marca_id: CONFIG.marcaId,
    marcas: nombresDeMarcas(),
    ocupado: ocupado(),
    telegram: telegramConfigurado(),
    textos: modoTextos(),
    estilo: CONFIG.estilo,
    marca: CONFIG.marca,
    pausado: CONFIG.pausado,
    hora_publicacion: CONFIG.horaPublicacion,
    instagram: instagramConfigurado(),
    instagram_camino: instagramConfigurado() ? caminoInstagram() : null,
    tiktok: bufferConfigurado(),
    buffer: bufferConfigurado(),
    wordpress: wordpressConfigurado(),
    voz: vozActiva() ? { nombre: CONFIG.voz.nombre, horario: CONFIG.voz.horario, cerrar_chrome: CONFIG.voz.cerrarChrome } : false,
  }),
  "POST /planificar": async (cuerpo) => planificar(cuerpo),
  "POST /generar": async (cuerpo) => generar(cuerpo),
  "POST /publicar-pendientes": async (cuerpo) => publicarPendientes(cuerpo),
  "POST /renovar-token-ig": async () => {
    // Los lunes: revisa Instagram y TikTok (Buffer) y avisa por Telegram si alguno se cortó.
    let tiktok = null;
    if (bufferConfigurado()) {
      try {
        const canales = await canalesBuffer();
        tiktok = { ok: true };
        for (const [red, nombre] of [["tiktok", "TikTok"], ["youtube", "YouTube"]]) {
          const c = canales[red];
          tiktok[red] = c ? { cuenta: c.nombre, pausado: c.pausado } : null;
          if (c?.pausado) await enviarTexto(`⚠️ ${nombre}: la cola de ${c.nombre} está en pausa en Buffer. Reanudala para que publique.`).catch(() => {});
        }
      } catch (e) {
        tiktok = { ok: false, error: e.message };
        await enviarTexto(`⚠️ Buffer: ${e.message}.\nMientras no se arregle, TikTok y YouTube no publican solos.`).catch(() => {});
      }
    }
    try {
      const r = await renovarToken();
      if (r.ok) log(r.omitido ? r.motivo : `Token de Instagram renovado (vence ${r.vence})`);
      return { ...r, tiktok };
    } catch (e) {
      await enviarTexto(`⚠️ Instagram: ${e.message}.\nMientras no se arregle, los videos aprobados no se publican solos.`).catch(() => {});
      return { ok: false, error: e.message, tiktok };
    }
  },
  "POST /aviso": async (cuerpo) => {
    await enviarTexto(String(cuerpo.texto || "").slice(0, 3500));
    return { ok: true };
  },
};

/** La marca del pedido: el encabezado x-motor-marca (o ?marca=). Sin nada, la principal. */
function marcaDelPedido(req, url) {
  return String(req.headers["x-motor-marca"] || url.searchParams.get("marca") || "").trim().toLowerCase() || PRINCIPAL;
}

function avisarCambios() {
  if (!refrescarNegocio()) return;
  log(`Datos del negocio actualizados · Estilo: ${CONFIG.estilo} · Hora: ${CONFIG.horaPublicacion}${CONFIG.pausado ? " · EN PAUSA" : ""}`);
  if (CONFIG.errorNegocio) log(`⚠️ ${negocioTexto()} tiene un error: ${CONFIG.errorNegocio}`);
}

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const ruta = `${req.method} ${url.pathname.replace(/\/+$/, "") || "/"}`;
  if (!autorizado(req)) return responder(res, 403, { ok: false, error: "No autorizado" });
  const marca = marcaDelPedido(req, url);
  if (!existeMarca(marca)) {
    return responder(res, 404, { ok: false, error: `No existe la marca "${marca}" (falta marcas/${marca}/negocio.json)` });
  }
  const manejador = rutas[ruta];
  if (!manejador) return responder(res, 404, { ok: false, error: `No existe ${ruta}` });
  try {
    await conMarca(marca, async () => {
      avisarCambios();
      try {
        const cuerpo = req.method === "POST" ? await leerCuerpo(req) : {};
        responder(res, 200, await manejador(cuerpo));
      } catch (e) {
        log(`Error en ${ruta}: ${e.stack || e.message}`);
        responder(res, 500, { ok: false, error: e.message });
      }
    });
  } catch (e) {
    // La marca no se pudo leer (por ejemplo, un .env mal escrito).
    log(`Error con la marca ${marca}: ${e.message}`);
    if (!res.headersSent) responder(res, 500, { ok: false, error: `La marca "${marca}" no se pudo leer: ${e.message}` });
  }
});
servidor.requestTimeout = 0;
servidor.headersTimeout = 60000;

// Los videos y la caché de cada marca, y los trabajos (comunes a todas).
async function limpiar() {
  let viejos = 0;
  for (const id of nombresDeMarcas()) {
    await conMarca(id, async () => {
      viejos += await borrarViejos(RUTAS.salida, CONFIG.diasGuardar, (n) => /\.(mp4|txt)$/i.test(n));
      await borrarViejos(RUTAS.cache, 30);
    }).catch(() => {});
  }
  const trabajos = await borrarViejos(RUTAS.trabajos, 3);
  if (viejos || trabajos) log(`Limpieza: ${viejos} archivo(s) de salida y ${trabajos} trabajo(s) viejos borrados`);
}

await fs.mkdir(RUTAS.salida, { recursive: true });
await fs.mkdir(RUTAS.datos, { recursive: true });
await limpiar().catch(() => {});
setInterval(() => limpiar().catch(() => {}), 12 * 3600 * 1000).unref();

function contarComoEsta() {
  if (CONFIG.errorNegocio) log(`⚠️ ${negocioTexto()} tiene un error: ${CONFIG.errorNegocio}`);
  if (CONFIG.pausado) log(`⏸️ En pausa (${negocioTexto()}): no se agenda, no se genera y no se publica nada.`);
  log(
    `Telegram: ${telegramConfigurado() ? "sí" : "NO"} · Estilo: ${CONFIG.estilo} · Textos: ${modoTextos()} · Instagram: ${instagramConfigurado() ? `sí (vía ${caminoInstagram()})` : "NO"} · TikTok/YouTube: ${bufferConfigurado() ? "sí (Buffer)" : "NO"} · WordPress: ${wordpressConfigurado() ? "sí" : "NO"} · Voz: ${vozActiva() ? `sí ("${CONFIG.voz.nombre}", ${horarioVozTexto()})` : "NO"}`,
  );
}

servidor.listen(MOTOR.puerto, MOTOR.host, () => {
  const marcas = nombresDeMarcas();
  log(`Motor de videos v${VERSION} (${CONFIG.marca || "sin marca en config/negocio.json"}) escuchando en http://${MOTOR.host}:${MOTOR.puerto}`);
  contarComoEsta();
  if (marcas.length > 1) {
    log(`Marcas: ${marcas.map((id) => `${id} (${etiquetaMarca(id)})`).join(", ")}`);
    for (const id of marcas.slice(1)) {
      try {
        conMarca(id, contarComoEsta);
      } catch (e) {
        log(`⚠️ La marca ${id} no se pudo leer: ${e.message}`);
      }
    }
  }
  if (MOTOR.host !== "127.0.0.1" && !MOTOR.clave) log("⚠️ Escucha fuera de esta PC sin MOTOR_CLAVE: solo se aceptan pedidos locales.");
});
iniciarEscucha().catch((e) => log(`Telegram: ${e.message}`));

for (const senal of ["SIGINT", "SIGTERM"]) {
  process.on(senal, () => {
    log("Cerrando el motor…");
    servidor.close();
    process.exit(0);
  });
}
