// Telegram: manda cada video para revisar con botones Aprobar / Rehacer y escucha las respuestas.
// El bot es uno solo para todas las marcas. Con varias, cada mensaje dice de qué marca es y cada botón lleva
// la marca, así la respuesta va al flujo de n8n (y a la planilla) de esa marca.
import fs from "node:fs/promises";
import path from "node:path";
import { CONFIG, PRINCIPAL, conMarca, etiquetaMarca, existeMarca, hayVariasMarcas, marcaEnCurso, obtenerMarca } from "./config.mjs";
import { instagramConfigurado } from "./instagram.mjs";
import { horarioVozTexto, soloUrgentes } from "./voz.mjs";
import { ahoraTexto, enRangoHorario, escribirJson, esperar, fechaLocal, leerJson, log, sumarDias, traer } from "./util.mjs";

// En las horas de TELEGRAM_SILENCIO (por defecto de 23 a 7) los mensajes llegan sin sonido.
export const enSilencio = (d = new Date()) => enRangoHorario(CONFIG.telegram.silencio, d);

// El estado del bot y las respuestas que n8n no recibió van en datos/ de la principal (el bot es uno solo).
const datosDelBot = () => obtenerMarca(PRINCIPAL).rutas.datos;
const ESTADO = () => path.join(datosDelBot(), "telegram.json");
const PENDIENTES = () => path.join(datosDelBot(), "respuestas-pendientes.json");

// Con varias marcas, cada mensaje empieza con el nombre de la suya: "[Mi Tienda] ✅ Publicado en Instagram…".
const conEtiqueta = (texto) => (hayVariasMarcas() ? `[${etiquetaMarca()}] ${texto}` : texto);

export function telegramConfigurado() {
  return Boolean(CONFIG.telegram.token && CONFIG.telegram.chat);
}

export async function api(metodo, cuerpo = {}, timeoutMs = 60000) {
  if (!CONFIG.telegram.token) throw new Error("Falta TELEGRAM_BOT_TOKEN en el .env");
  const url = `${CONFIG.telegram.base}/bot${CONFIG.telegram.token}/${metodo}`;
  const opciones = { method: "POST" };
  if (cuerpo instanceof FormData) {
    opciones.body = cuerpo;
  } else {
    opciones.headers = { "content-type": "application/json" };
    opciones.body = JSON.stringify(cuerpo);
  }
  const r = await traer(url, opciones, timeoutMs);
  const datos = await r.json().catch(() => ({}));
  if (!datos.ok) throw new Error(`Telegram ${metodo}: ${datos.description || r.status}`);
  return datos.result;
}

export function fechaBonita(fecha) {
  const d = new Date(`${fecha}T12:00:00Z`);
  return d.toLocaleDateString("es-AR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });
}

export async function enviarTexto(texto) {
  if (!telegramConfigurado()) return null;
  return api("sendMessage", {
    chat_id: CONFIG.telegram.chat,
    text: conEtiqueta(texto).slice(0, 4000),
    disable_web_page_preview: true,
    disable_notification: enSilencio(),
  });
}

export async function enviarRevision({ fecha, producto, ruta, caption, avisos = [], rehecho = false, prueba = false, frasesVoz = null }) {
  if (!telegramConfigurado()) return null;
  const silencio = enSilencio();
  const voz = frasesVoz?.length ? `🎙️ Voz: ${frasesVoz.map((f) => `«${f}»`).join(" ")}` : "";
  const cabecera = [
    prueba ? "🧪 VIDEO DE PRUEBA: los botones no cambian la planilla." : "",
    `🎬 ${hayVariasMarcas() ? `${etiquetaMarca()} · ` : ""}${rehecho ? "Nueva versión · " : ""}${fechaBonita(fecha)} · ${producto}`,
    voz,
    avisos.length ? `⚠️ ${avisos.join(" · ")}` : "",
    "",
    instagramConfigurado()
      ? `Si lo aprobás, sale en Instagram el ${fechaBonita(fecha)} a las ${CONFIG.horaPublicacion}.`
      : `Si lo aprobás, el ${fechaBonita(fecha)} a las ${CONFIG.horaPublicacion} te aviso para subirlo.`,
    "En el mensaje siguiente va el texto para el posteo (y para TikTok).",
  ]
    .filter((l, i) => l || i === 4) // la línea en blanco separa los avisos de lo que pasa al aprobar
    .join("\n")
    .slice(0, 1000);
  const form = new FormData();
  form.append("chat_id", CONFIG.telegram.chat);
  form.append("caption", cabecera);
  form.append("supports_streaming", "true");
  if (silencio) form.append("disable_notification", "true");
  form.append("width", "1080");
  form.append("height", "1920");
  form.append("duration", "15");
  // El botón lleva la marca (salvo la principal, como en las versiones de una sola marca).
  const marca = marcaEnCurso() === PRINCIPAL ? "" : `|${marcaEnCurso()}`;
  form.append(
    "reply_markup",
    JSON.stringify({
      inline_keyboard: [
        [
          { text: "✅ Aprobar", callback_data: `${prueba ? "pk" : "ok"}|${fecha}${marca}` },
          { text: "🔁 Rehacer", callback_data: `${prueba ? "pr" : "re"}|${fecha}${marca}` },
        ],
      ],
    }),
  );
  const buf = await fs.readFile(ruta);
  form.append("video", new Blob([buf], { type: "video/mp4" }), path.basename(ruta));
  const msg = await api("sendVideo", form, 180000);
  await api("sendMessage", {
    chat_id: CONFIG.telegram.chat,
    text: caption.slice(0, 4000),
    disable_web_page_preview: true,
    disable_notification: silencio,
  });
  return msg.message_id;
}

// ---------- Respuestas (botones) ----------

async function avisarN8n(respuesta) {
  const r = await traer(
    CONFIG.n8nWebhook,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...respuesta, clave: CONFIG.clave || "" }),
    },
    30000,
  );
  if (!r.ok) throw new Error(`n8n respondió ${r.status} (¿está activo el flujo?)`);
}

async function encolar(respuesta) {
  const lista = await leerJson(PENDIENTES(), []);
  lista.push({ ...respuesta, marca: marcaEnCurso() });
  await escribirJson(PENDIENTES(), lista);
}

export async function reintentarPendientes() {
  const lista = await leerJson(PENDIENTES(), []);
  if (!lista.length) return;
  const quedan = [];
  for (const { marca = PRINCIPAL, ...r } of lista) {
    if (!existeMarca(marca)) {
      log(`Respuesta de Telegram para la marca "${marca}", que ya no existe: la descarto (${r.fecha} ${r.estado}).`);
      continue;
    }
    try {
      await conMarca(marca, () => avisarN8n(r));
    } catch {
      quedan.push({ ...r, marca });
    }
  }
  await escribirJson(PENDIENTES(), quedan);
  if (quedan.length < lista.length) log(`Respuestas reenviadas a n8n: ${lista.length - quedan.length}`);
}

async function procesar(u, alDecidir) {
  if (u.callback_query) {
    // "ok|2026-12-03" (principal) o "ok|2026-12-03|mitienda": el botón dice de qué marca es el video.
    const [, , marca = PRINCIPAL] = String(u.callback_query.data || "").split("|");
    if (!existeMarca(marca)) {
      await api("answerCallbackQuery", { callback_query_id: u.callback_query.id, text: `La marca "${marca}" ya no existe en el sistema` }).catch(() => {});
      return;
    }
    return conMarca(marca, () => procesarBoton(u.callback_query, alDecidir));
  }
  return procesarMensaje(u.message);
}

async function procesarBoton(cq, alDecidir) {
  const miChat = String(CONFIG.telegram.chat);
  const chat = String(cq.message?.chat?.id ?? "");
  const [codigo, fecha] = String(cq.data || "").split("|");
  if (chat === miChat && ["pk", "pr"].includes(codigo)) {
    await api("answerCallbackQuery", { callback_query_id: cq.id, text: "Es un video de prueba: no cambia la planilla 👍" }).catch(() => {});
    await api("editMessageReplyMarkup", {
      chat_id: cq.message.chat.id,
      message_id: cq.message.message_id,
      reply_markup: { inline_keyboard: [[{ text: "🧪 Prueba (sin efecto)", callback_data: "nada|x" }]] },
    }).catch(() => {});
    return;
  }
  if (chat !== miChat || !["ok", "re"].includes(codigo) || !fecha) {
    await api("answerCallbackQuery", { callback_query_id: cq.id }).catch(() => {});
    return;
  }
  const estado = codigo === "ok" ? "aprobado" : "rehacer";
  // Con voz y VOZ_HORARIO, fuera del horario solo se rehacen al toque los videos urgentes; el resto, en el horario de la voz.
  const deNoche = estado === "rehacer" && soloUrgentes() && fecha > sumarDias(fechaLocal(), CONFIG.voz.urgenteDias);
  await api("answerCallbackQuery", {
    callback_query_id: cq.id,
    text:
      estado === "aprobado"
        ? "Aprobado ✅"
        : deNoche
          ? `Lo rehago con la voz, ${horarioVozTexto()} 🔁 Te llega cuando esté.`
          : "Lo rehago con otros textos 🔁",
  }).catch(() => {});
  await api("editMessageReplyMarkup", {
    chat_id: cq.message.chat.id,
    message_id: cq.message.message_id,
    reply_markup: {
      inline_keyboard: [
        [{ text: estado === "aprobado" ? "✅ Aprobado" : deNoche ? "🔁 Se rehace con la voz" : "🔁 Rehaciendo…", callback_data: "nada|x" }],
      ],
    },
  }).catch(() => {});
  const respuesta = {
    fecha,
    estado,
    actualizado: ahoraTexto(),
    nota:
      estado === "aprobado"
        ? "Aprobado en Telegram"
        : `Pedido de rehacer desde Telegram${deNoche ? ` (se rehace con la voz, ${horarioVozTexto()})` : ""}`,
  };
  log(`Telegram: ${estado} ${fecha}`);
  if (alDecidir) alDecidir({ ...respuesta, marca: marcaEnCurso() });
  try {
    await avisarN8n(respuesta);
  } catch (e) {
    log(`No pude avisar a n8n (${e.message}); lo reintento cada minuto.`);
    await encolar(respuesta);
  }
}

async function procesarMensaje(m) {
  if (m?.text) {
    const texto = m.text.trim().toLowerCase();
    if (texto.startsWith("/start") || texto.startsWith("/id")) {
      // El ID del chat no es secreto (sin el token no sirve): queda en el log para cargarlo en el .env.
      log(`Telegram: ${texto.split(/\s/)[0]} desde el chat ${m.chat.id}${m.from?.username ? ` (@${m.from.username})` : ""}`);
      await api("sendMessage", {
        chat_id: m.chat.id,
        text: `El ID de este chat es: ${m.chat.id}\nPasáselo a Claude, o cargalo vos en la carpeta del sistema con:\nnpm run cargar-clave -- TELEGRAM_CHAT_ID --valor ${m.chat.id}\n${hayVariasMarcas() ? "(si es el chat de otra marca, agregá --marca <nombre>)\n" : ""}y reiniciá el motor.`,
      }).catch(() => {});
    }
  }
}

let escuchando = false;

export async function iniciarEscucha(alDecidir) {
  if (escuchando || !CONFIG.telegram.token) return;
  escuchando = true;
  await fs.mkdir(datosDelBot(), { recursive: true });
  setInterval(() => reintentarPendientes().catch(() => {}), 60000).unref();
  let { offset = 0 } = await leerJson(ESTADO(), {});
  log("Escuchando los botones de Telegram…");
  while (escuchando) {
    try {
      const updates = await api(
        "getUpdates",
        { offset, timeout: 50, allowed_updates: ["callback_query", "message"] },
        70000,
      );
      for (const u of updates) {
        offset = u.update_id + 1;
        await escribirJson(ESTADO(), { offset });
        await procesar(u, alDecidir).catch((e) => log(`Error procesando un mensaje de Telegram: ${e.message}`));
      }
    } catch (e) {
      log(`Telegram (escucha): ${e.message}. Reintento en 20 s.`);
      await esperar(20000);
    }
  }
}

export function detenerEscucha() {
  escuchando = false;
}
