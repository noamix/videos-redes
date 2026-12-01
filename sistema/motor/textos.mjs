// Escribe los textos de cada video y los controla antes de usarlos.
//   · Con GEMINI_API_KEY en el .env: los escribe Gemini (plan gratis de la API de Google).
//   · Si Gemini está saturado o sin cupo, prueba otros modelos gratis con la misma clave (Flash-Lite y Gemma).
//   · Sin clave (o si la IA falla): salen de las plantillas de config/textos-plantillas.json (gratis, sin internet).
//   · Claude sigue disponible si algún día se carga ANTHROPIC_API_KEY.
//   TEXTOS_MODO=auto (por defecto) | gemini | claude | plantillas
import fs from "node:fs";
import path from "node:path";
import { CONFIG, RUTAS, datosDeLinea } from "./config.mjs";
import { LARGOS, acortar, nombreCorto, textosDePlantilla } from "./plantillas.mjs";
import { esperar, hashTexto, log, sinEmojis, traer } from "./util.mjs";

export { acortar, nombreCorto };

const ANGULOS = [
  "el beneficio principal para el negocio del cliente",
  "el problema que resuelve y cómo lo resuelve",
  "una pregunta directa al cliente",
  "un dato concreto del producto (medida, cantidad o material)",
  "una ocasión o un uso concreto del producto",
];

// El control acepta un poco más que lo que se le pide a la IA (la plantilla achica la letra si hace falta).
const LIMITES = { etiqueta: 26, p1: 48, p2_titulo: 30, punto: 32, p3_titulo: 36, p3_sub: 46 };

export const CAMPOS = ["etiqueta", "p1", "p2_titulo", "p2_punto_1", "p2_punto_2", "p2_punto_3", "p3_titulo", "p3_sub", "caption"];

export function textosCompletos(t) {
  return Boolean(t && t.p1 && t.p2_titulo && t.p3_titulo && t.caption);
}

// Reglas propias del negocio (config/negocio.json): texto libre y palabras que nunca pueden aparecer.
// También van en el pedido de las frases de la voz (frases.mjs).
export function reglasExtra() {
  const partes = [];
  if (CONFIG.reglasTextos) partes.push(CONFIG.reglasTextos);
  if (CONFIG.palabrasProhibidas.length) partes.push(`Nunca uses estas palabras: ${CONFIG.palabrasProhibidas.join(", ")}.`);
  return partes.length ? `\nReglas propias de ${CONFIG.marca || "la marca"}:\n${partes.map((p) => `- ${p}`).join("\n")}\n` : "";
}

function promptSistema() {
  const archivo = path.join(RUTAS.prompts, "textos.md");
  return fs
    .readFileSync(archivo, "utf8")
    .replaceAll("{MARCA}", CONFIG.marca || "la marca")
    .replaceAll("{WEB}", CONFIG.web || "la web")
    .replaceAll("{QUE_VENDE}", CONFIG.queVende || "un negocio argentino que vende por internet")
    .replaceAll("{PUBLICO}", CONFIG.publico || "clientes de Argentina que compran por internet")
    .replaceAll("{REGLAS_EXTRA}", reglasExtra());
}

const sinTildes = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "");
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** ¿El texto menciona esa palabra o frase (sin importar tildes ni mayúsculas)? */
export function menciona(texto, palabra) {
  const p = sinTildes(palabra).trim();
  if (!p) return false;
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escapar(p)}(?![\\p{L}\\p{N}])`, "iu").test(sinTildes(texto));
}

// Pasa la respuesta de la IA al formato de la planilla (p2_punto_1..3, caption con hashtags).
export function aplanar(r, linea) {
  const puntos = Array.isArray(r.p2_puntos) ? r.p2_puntos : [r.p2_punto_1, r.p2_punto_2, r.p2_punto_3];
  const hashtags = (Array.isArray(r.hashtags) ? r.hashtags : String(r.hashtags || "").split(/\s+/))
    .map((h) => String(h || "").trim())
    .filter(Boolean)
    .map((h) => (h.startsWith("#") ? h : `#${h}`).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""))
    .slice(0, 6);
  let caption = String(r.caption || "").trim();
  if (hashtags.length && !caption.includes("#")) caption = `${caption}\n\n${hashtags.join(" ")}`;
  const limpio = (x) => sinEmojis(String(x ?? "")).trim();
  return {
    etiqueta: limpio(r.etiqueta || linea.etiqueta || ""),
    p1: limpio(r.p1),
    p2_titulo: limpio(r.p2_titulo),
    p2_punto_1: limpio(puntos[0] || ""),
    p2_punto_2: limpio(puntos[1] || ""),
    p2_punto_3: limpio(puntos[2] || ""),
    p3_titulo: limpio(r.p3_titulo),
    p3_sub: limpio(r.p3_sub),
    caption: caption.slice(0, 2000),
  };
}

// Formas de "tú" que no se pueden confundir con otra cosa (el sistema escribe con voseo). Con voseo llevan tilde
// (trabajás, usás) o cambian (pedilo, llevate, escribinos), así que estas solo aparecen si se escapó el tuteo.
export const TUTEO =
  /(?<!\p{L})(tienes|puedes|quieres|necesitas|eres|sabes|vendes|buscas|pides|elige|pide|haz|descubre|aprovecha|encuentra|consigue|trabajas|usas|llevas|ahorras|organizas|cuidas|disfrutas|decoras|ordenas|proteges|imprimes|pídel[oa]s?|llév(?:ate|al[oa]s?)|escríbenos|cómpral[oa]s?|consíguel[oa]s?|aprovéchal[oa]s?|encárgal[oa]s?|elígel[oa]s?|míral[oa]s?|úsal[oa]s?|ármal[oa]s?|regálal[oa]s?|pruébal[oa]s?|descúbrel[oa]s?)(?!\p{L})/iu;

// Devuelve la lista de problemas (vacía si está todo bien).
export function controlar(t, { mostrarPrecio, lineaClave }) {
  const problemas = [];
  for (const c of ["p1", "p2_titulo", "p3_titulo", "caption"]) if (!t[c]) problemas.push(`falta ${c}`);
  const largo = (campo, max, valor) => {
    if (valor && valor.length > max) problemas.push(`${campo} es demasiado largo (${valor.length} caracteres, máximo ${max})`);
  };
  largo("etiqueta", LIMITES.etiqueta, t.etiqueta);
  largo("p1", LIMITES.p1, t.p1);
  largo("p2_titulo", LIMITES.p2_titulo, t.p2_titulo);
  [1, 2, 3].forEach((i) => largo(`punto ${i}`, LIMITES.punto, t[`p2_punto_${i}`]));
  largo("p3_titulo", LIMITES.p3_titulo, t.p3_titulo);
  largo("p3_sub", LIMITES.p3_sub, t.p3_sub);
  const todo = CAMPOS.map((c) => t[c] || "").join("\n");
  const pantallas = CAMPOS.filter((c) => c !== "caption").map((c) => t[c] || "").join("\n");
  // Palabras prohibidas: las del negocio (negocio.json) y las de la línea (lineas.json).
  const prohibidas = [...CONFIG.palabrasProhibidas, ...(datosDeLinea(lineaClave).palabras_prohibidas || [])];
  for (const p of new Set(prohibidas)) if (menciona(todo, p)) problemas.push(`menciona "${p}" (no se debe)`);
  if (!mostrarPrecio && /\$\s?\d/.test(todo)) problemas.push("menciona un precio y mostrar_precio es NO");
  if (/(\+?54\s?9?\s?)?\b\d{3,4}[\s-]?\d{3}[\s-]?\d{4}\b/.test(todo)) problemas.push("tiene un teléfono");
  if (/[!¡]/.test(pantallas)) problemas.push("las pantallas no llevan signos de exclamación");
  if (TUTEO.test(todo) || /(^|[^\p{L}])tú(?!\p{L})/iu.test(todo)) problemas.push("usa tú en lugar de vos (tiene que ser voseo: tenés, podés, pedí, elegí)");
  return problemas;
}

function soloLargo(problemas) {
  return problemas.every((p) => p.includes("demasiado largo"));
}

// Último recurso, si las plantillas se rompieran: textos mínimos con el nombre del producto.
export function textosDeRespaldo({ producto, linea }) {
  const nombre = nombreCorto(producto);
  return {
    etiqueta: acortar(linea?.etiqueta || "", LARGOS.etiqueta),
    p1: acortar(linea?.gancho_respaldo || nombre, LARGOS.p1),
    p2_titulo: linea?.gancho_respaldo ? acortar(nombre, LARGOS.p2_titulo) : "Lo que tenés que saber",
    p2_punto_1: "Compra simple en la web",
    p2_punto_2: "",
    p2_punto_3: "",
    p3_titulo: acortar(linea?.cierre_respaldo || "Hacé tu pedido hoy", LARGOS.p3_titulo),
    p3_sub: "Todo el catálogo en la web",
    caption: `${nombre}. Mirá todo en ${CONFIG.web || "la web"}\n\n${(linea?.hashtags || []).slice(0, 5).join(" ")}`.trim(),
  };
}

export function extraerJson(texto) {
  const a = texto.indexOf("{");
  const b = texto.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("la IA no devolvió un JSON");
  return JSON.parse(texto.slice(a, b + 1));
}

// ---------- Claude (opcional, pago) ----------
async function llamarClaude(system, mensajes) {
  let ultimo;
  for (let intento = 1; intento <= 3; intento++) {
    const r = await traer(
      `${CONFIG.claude.base}/v1/messages`,
      {
        method: "POST",
        headers: { "x-api-key": CONFIG.claude.key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: CONFIG.claude.modelo, max_tokens: 1200, system, messages: mensajes }),
      },
      120000,
    );
    const datos = await r.json().catch(() => ({}));
    if (r.ok) return { texto: (datos.content || []).filter((b) => b.type === "text").map((b) => b.text).join(""), modelo: CONFIG.claude.modelo };
    ultimo = new Error(`la API de Claude respondió ${r.status}: ${datos?.error?.message || "sin detalle"}`);
    if (![429, 500, 502, 503, 529].includes(r.status)) break;
    await esperar(5000 * intento);
  }
  throw ultimo;
}

// ---------- Gemini (plan gratis de la API de Google) ----------
// Si el modelo configurado no anda (saturado, sin cupo, dado de baja), prueba los de reserva en orden. Todos son
// gratis con la misma clave y cada uno tiene su propio cupo. Primero Gemma 4 31B, que piensa antes de escribir y corre
// aparte de Gemini (cuando Gemini se satura, suele andar); después Flash-Lite, al que se le pide que piense (por su
// cuenta escribe tipo telegrama). GEMINI_RESPALDO en el .env cambia la lista (separada por comas).
export const GEMINI_RESPALDO = ["gemma-4-31b-it", "gemini-3.5-flash-lite", "gemma-4-26b-a4b-it", "gemini-3.1-flash-lite"];
// Un modelo saturado o sin cupo pasa al final de la lista durante este rato; después se lo vuelve a probar primero.
export const MINUTOS_SATURADO = 10;
// Tope para probar modelos en un mismo pedido: después de esto salen las plantillas.
const MINUTOS_PROBANDO = 4;
let modeloGeminiQueAnda = ""; // reemplazo del configurado cuando ese no existe o no tiene cupo gratis
const saturados = new Map(); // modelo → { hasta (ms), dice }: mientras tanto va al final
const DICE = { modelo: "no anda con esta clave", saturado: "estaba saturado", otro: "respondió mal" };
const queLePaso = (f) => (f.sinCupo ? "se quedó sin cupo" : DICE[f.tipo] || DICE.saturado);
const esperaReintento = () => Math.max(0, Number(process.env.GEMINI_ESPERA_MS ?? 4000));

/** Familia de un modelo: si una no cumple las reglas, se prueba otra (no otro modelo parecido). */
export const familiaDe = (m) => (/^gemma/i.test(m) ? "gemma" : /flash-lite/i.test(m) ? "flash-lite" : /flash/i.test(m) ? "flash" : String(m));

/** Los modelos que se prueban, en orden: el que anda, el configurado y los de reserva. */
export function modelosGemini() {
  const reserva = CONFIG.gemini.respaldo?.length ? CONFIG.gemini.respaldo : GEMINI_RESPALDO;
  return [...new Set([modeloGeminiQueAnda, CONFIG.gemini.modelo, ...reserva].filter(Boolean))];
}

/** Para las pruebas: se olvida de los modelos saturados y del reemplazo. */
export function reiniciarGemini() {
  saturados.clear();
  modeloGeminiQueAnda = "";
}

// El modelo no sirve para esta clave (no existe, no lo deja usar o no tiene cupo gratis): hay que usar otro.
function errorDeModelo(estado, mensaje) {
  if (estado === 404) return true;
  if (estado === 400 && /model/i.test(mensaje) && /not (found|supported)|unsupported|is not available|does not exist/i.test(mensaje)) return true;
  if (estado === 403 && /model/i.test(mensaje)) return true;
  // "… is not enabled for models/…": ese modelo no acepta algo del pedido.
  if (estado === 400 && /not enabled/i.test(mensaje)) return true;
  // Sin cupo gratis para ese modelo ("limit: 0"): conviene probar otro.
  if (estado === 429 && /limit:\s*0\b/i.test(mensaje)) return true;
  return false;
}

// Algunos modelos (Gemma) no aceptan las instrucciones aparte ni el modo JSON: entonces van al principio del pedido.
const pideFormatoSimple = (estado, mensaje) =>
  estado === 400 && /not enabled|not supported|unsupported/i.test(mensaje) && /json|mime|instruction/i.test(mensaje);

function cuerpoGemini(system, mensajes, simple, pensar = false) {
  const contents = mensajes.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
  if (!simple) {
    const generationConfig = { responseMimeType: "application/json", maxOutputTokens: 8192 };
    // Flash-Lite por su cuenta casi no piensa y escribe tipo telegrama: se le pide un poco más.
    if (pensar) generationConfig.thinkingConfig = { thinkingLevel: "medium" };
    return { systemInstruction: { parts: [{ text: system }] }, contents, generationConfig };
  }
  const [primero, ...resto] = contents;
  return {
    contents: [{ role: "user", parts: [{ text: `${system}\n\n---\n\n${primero?.parts?.[0]?.text || ""}` }] }, ...resto],
    generationConfig: { maxOutputTokens: 8192 },
  };
}

const conTipo = (error, tipo) => Object.assign(error, { tipo });

/**
 * Un pedido a un modelo. Si falla, el error dice si conviene probar otro (tipo):
 *   "modelo" (no sirve para esta clave) · "saturado" (503, sin cupo por ahora, sin respuesta) · "otro" (vacía o cortada).
 * Sin tipo (sin internet, clave mala) no tiene sentido probar otro modelo.
 */
async function pedirGemini(modelo, system, mensajes) {
  const url = `${CONFIG.gemini.base}/v1beta/models/${encodeURIComponent(modelo)}:generateContent`;
  let simple = false;
  let pensar = /flash-lite/i.test(modelo);
  let reintentado = false;
  let ultimo;
  for (let intento = 1; intento <= 4; intento++) {
    let r;
    try {
      r = await traer(
        url,
        { method: "POST", headers: { "x-goog-api-key": CONFIG.gemini.key, "content-type": "application/json" }, body: JSON.stringify(cuerpoGemini(system, mensajes, simple, pensar)) },
        90000,
      );
    } catch (e) {
      // Sin respuesta a tiempo: puede ser ese modelo saturado. Sin conexión: los demás tampoco van a andar.
      if (/no respondió en/.test(e.message)) throw conTipo(new Error(`Gemini (${modelo}) no respondió a tiempo`), "saturado");
      throw e;
    }
    const datos = await r.json().catch(() => ({}));
    if (r.ok) {
      if (datos.promptFeedback?.blockReason) throw conTipo(new Error(`Gemini (${modelo}) rechazó el pedido (${datos.promptFeedback.blockReason})`), "otro");
      const c = (datos.candidates || [])[0];
      const texto = (c?.content?.parts || [])
        .filter((p) => !p.thought && typeof p.text === "string")
        .map((p) => p.text)
        .join("");
      if (c?.finishReason === "MAX_TOKENS") throw conTipo(new Error(`Gemini (${modelo}) cortó la respuesta (MAX_TOKENS)`), "otro");
      if (!texto.trim()) throw conTipo(new Error(`Gemini (${modelo}) respondió vacío (${c?.finishReason || "sin motivo"})`), "otro");
      return texto;
    }
    const mensaje = String(datos?.error?.message || "sin detalle");
    ultimo = new Error(`Gemini (${modelo}) respondió ${r.status}: ${mensaje.slice(0, 300)}`);
    // Si el modelo no acepta el pedido de pensar, va sin eso.
    if (pensar && r.status === 400 && /thinking/i.test(mensaje)) {
      pensar = false;
      continue;
    }
    if (!simple && pideFormatoSimple(r.status, mensaje)) {
      simple = true;
      continue;
    }
    if (errorDeModelo(r.status, mensaje)) throw conTipo(ultimo, "modelo");
    // Saturado (503 y parecidos): un reintento corto, porque los picos suelen durar poco; si sigue, otro modelo.
    if ([500, 502, 503, 504].includes(r.status) && !reintentado) {
      reintentado = true;
      await esperar(esperaReintento());
      continue;
    }
    // 429: ese modelo se quedó sin cupo por ahora (cada modelo tiene el suyo).
    if ([429, 500, 502, 503, 504].includes(r.status)) throw Object.assign(conTipo(ultimo, "saturado"), { sinCupo: r.status === 429 });
    break;
  }
  throw ultimo;
}

/**
 * Le pide el texto al primer modelo que ande. Devuelve { texto, modelo, fallas, reserva }:
 * reserva = { preferido, tipo, dice } cuando respondió uno de reserva porque el de siempre no anduvo.
 * Con evitar (modelos cuyo texto no pasó el control), solo prueba modelos de otras familias.
 */
async function llamarGemini(system, mensajes, { evitar = [] } = {}) {
  const inicio = Date.now();
  const preferido = modeloGeminiQueAnda || CONFIG.gemini.modelo;
  const enfriando = (m) => (saturados.get(m)?.hasta || 0) > inicio;
  const fuera = new Set(evitar.map(familiaDe));
  const todos = modelosGemini().filter((m) => !fuera.has(familiaDe(m)));
  if (!todos.length) throw new Error("no queda otro modelo para probar");
  const orden = [...todos.filter((m) => !enfriando(m)), ...todos.filter(enfriando)];
  const fallas = [];
  for (const modelo of orden) {
    if (fallas.length && Date.now() - inicio > MINUTOS_PROBANDO * 60000) break;
    try {
      const texto = await pedirGemini(modelo, system, mensajes);
      saturados.delete(modelo);
      // El configurado no sirve para esta clave: se recuerda el que anduvo (el chequeo dice cuál poner en el .env).
      if (modelo !== preferido && fallas.some((f) => f.modelo === preferido && f.tipo === "modelo")) {
        modeloGeminiQueAnda = modelo;
        log(`Gemini: el modelo ${preferido} no anda con esta clave; uso ${modelo}. Conviene poner GEMINI_MODELO=${modelo} en el .env.`);
      }
      if (fallas.length) log(`Gemini: ${fallas.map((f) => `${f.modelo} ${queLePaso(f)}`).join(", ")}; respondió ${modelo}.`);
      if (modelo === preferido || evitar.length) return { texto, modelo, fallas, reserva: null };
      // Si al preferido no se lo probó, es porque hace un rato estaba saturado o sin cupo.
      const falla = fallas.find((f) => f.modelo === preferido);
      const reserva = falla ? { preferido, tipo: falla.tipo, dice: queLePaso(falla) } : { preferido, tipo: "saturado", dice: saturados.get(preferido)?.dice || DICE.saturado };
      return { texto, modelo, fallas, reserva };
    } catch (e) {
      if (!e.tipo) throw e; // sin internet o clave mala: otro modelo no lo arregla
      const falla = { modelo, tipo: e.tipo, sinCupo: Boolean(e.sinCupo), mensaje: e.message };
      if (e.tipo === "saturado") saturados.set(modelo, { hasta: Date.now() + MINUTOS_SATURADO * 60000, dice: queLePaso(falla) });
      fallas.push(falla);
    }
  }
  const resumen = fallas.map((f) => `${f.modelo} ${queLePaso(f)}`).join(", ");
  throw Object.assign(new Error(`probé ${fallas.length} modelo(s) y ninguno anduvo: ${resumen}`), { fallas });
}

/** "Textos con gemma-4-31b-it: gemini-3.5-flash estaba saturado" ("" si respondió el de siempre). */
export function notaDeReserva(r, que = "Textos") {
  if (!r?.reserva) return "";
  return `${que} con ${r.modelo}: ${r.reserva.preferido} ${r.reserva.dice || DICE.saturado}`;
}

const PROVEEDORES = {
  gemini: { nombre: "Gemini", configurado: () => Boolean(CONFIG.gemini.key), llamar: llamarGemini },
  claude: { nombre: "Claude", configurado: () => Boolean(CONFIG.claude.key), llamar: llamarClaude },
};

/** Quién escribe los textos con la configuración actual: "gemini", "claude" o "plantillas". */
export function modoTextos() {
  const m = CONFIG.textos.modo;
  if (m === "plantillas") return "plantillas";
  if (PROVEEDORES[m]) return PROVEEDORES[m].configurado() ? m : "plantillas";
  if (PROVEEDORES.gemini.configurado()) return "gemini";
  if (PROVEEDORES.claude.configurado()) return "claude";
  return "plantillas";
}

/** Le pide un texto a la IA configurada (Gemini o Claude). Lo usan también las frases de la voz. */
export async function llamarIA(system, mensajes, opciones = {}) {
  const modo = modoTextos();
  if (!PROVEEDORES[modo]) throw new Error("no hay IA configurada");
  return PROVEEDORES[modo].llamar(system, mensajes, opciones);
}

export function nombreIA() {
  return PROVEEDORES[modoTextos()]?.nombre || "Plantillas";
}

/** Para el chequeo: le pide a la IA configurada una respuesta mínima. */
export async function probarIA() {
  const modo = modoTextos();
  if (modo === "plantillas") return { modo };
  const r = await PROVEEDORES[modo].llamar('Respondé solo con este JSON: {"listo": true}', [{ role: "user", content: "Probando." }]);
  return { modo, modelo: r.modelo, respuesta: r.texto.trim().slice(0, 80), reserva: r.reserva || null };
}

function desdePlantillas(datos, avisos) {
  const ctx = { mostrarPrecio: datos.mostrarPrecio, lineaClave: datos.lineaClave };
  try {
    const textos = textosDePlantilla(datos);
    const problemas = controlar(textos, ctx);
    if (!problemas.length) return { textos, avisos, origen: "plantillas" };
    avisos.push(`Las plantillas armaron textos con problemas (${problemas.join("; ")}); revisá config/textos-plantillas.json.`);
  } catch (e) {
    avisos.push(`No pude usar las plantillas (${e.message}); revisá config/textos-plantillas.json.`);
  }
  return { textos: textosDeRespaldo(datos), avisos, origen: "respaldo" };
}

/**
 * datos: { fecha, producto, lineaClave, linea, informacion, detalles, precio, mostrarPrecio, anteriores }
 * Devuelve { textos, avisos, origen }.
 */
export async function escribirTextos(datos) {
  const avisos = [];
  const modo = modoTextos();
  const pedidoForzado = PROVEEDORES[CONFIG.textos.modo];
  if (pedidoForzado && modo === "plantillas") {
    avisos.push(`TEXTOS_MODO=${CONFIG.textos.modo} pero falta su clave en el .env; usé las plantillas.`);
  }
  if (modo === "plantillas") return desdePlantillas(datos, avisos);

  const proveedor = PROVEEDORES[modo];
  const ctx = { mostrarPrecio: datos.mostrarPrecio, lineaClave: datos.lineaClave };
  const semilla = hashTexto(`${datos.fecha}|${datos.producto}|${datos.anteriores ? "rehacer" : ""}`);
  const angulo = ANGULOS[semilla % ANGULOS.length];
  const pedido = {
    producto: datos.producto,
    linea: datos.linea.nombre || datos.lineaClave,
    etiqueta_sugerida: datos.linea.etiqueta || "",
    reglas_de_la_linea: datos.linea.reglas || "",
    informacion_del_producto: datos.informacion || "(solo el nombre)",
    precio: datos.precio || "",
    mostrar_precio: datos.mostrarPrecio ? "SI" : "NO",
    angulo,
  };
  if (datos.anteriores && textosCompletos(datos.anteriores)) {
    pedido.textos_anteriores_no_repetir = datos.anteriores;
    pedido.pedido_especial = "Hacé una versión claramente distinta a los textos anteriores (otro gancho y otro cierre).";
  }
  const system = promptSistema();
  const pedidoTexto = JSON.stringify(pedido, null, 2);
  let mensajes = [{ role: "user", content: pedidoTexto }];
  let ultimoTextos = null;
  let ultimosProblemas = [];
  const usados = []; // modelos que escribieron en los intentos 1 y 2
  const evitar = []; // desde el intento 3: si no cumplieron las reglas, escribe uno de otra familia, desde cero
  let motivo = "";
  for (let intento = 1; intento <= 4; intento++) {
    if (intento === 3) {
      if (modo !== "gemini" || !usados.length || (ultimoTextos && soloLargo(ultimosProblemas))) break;
      evitar.push(...usados);
      motivo = ultimosProblemas.slice(0, 2).join("; ");
      mensajes = [{ role: "user", content: pedidoTexto }];
    }
    let respuesta;
    let llamada;
    try {
      llamada = await proveedor.llamar(system, mensajes, evitar.length ? { evitar } : {});
      respuesta = llamada.texto;
      const nota = evitar.length ? "" : notaDeReserva(llamada, "Textos");
      if (nota && !avisos.includes(`${nota}.`)) avisos.push(`${nota}.`);
      if (!evitar.length && llamada.modelo && !usados.includes(llamada.modelo)) usados.push(llamada.modelo);
    } catch (e) {
      if (evitar.length) break; // no hay otro modelo que ande: sigue con lo de antes
      avisos.push(`${proveedor.nombre} no respondió (${e.message}); usé las plantillas.`);
      return desdePlantillas(datos, avisos);
    }
    let crudo;
    try {
      crudo = extraerJson(respuesta);
    } catch (e) {
      ultimosProblemas = [e.message];
      mensajes.push({ role: "assistant", content: respuesta }, { role: "user", content: "Respondé solo con el objeto JSON pedido." });
      continue;
    }
    const textos = aplanar(crudo, datos.linea);
    const problemas = controlar(textos, ctx);
    if (!problemas.length) {
      if (evitar.length) avisos.push(`Textos con ${llamada.modelo}: los de ${evitar[0]} no pasaron el control (${motivo}).`);
      return { textos, avisos, origen: modo };
    }
    ultimoTextos = textos;
    ultimosProblemas = problemas;
    mensajes.push(
      { role: "assistant", content: respuesta },
      { role: "user", content: `Corregí estos problemas y devolvé el JSON completo de nuevo: ${problemas.join("; ")}.` },
    );
  }
  if (ultimoTextos && soloLargo(ultimosProblemas)) {
    avisos.push(`Textos algo largos (${ultimosProblemas.join("; ")}); la plantilla achica la letra.`);
    return { textos: ultimoTextos, avisos, origen: modo };
  }
  avisos.push(`Los textos de ${proveedor.nombre} no pasaron el control (${ultimosProblemas.join("; ")}); usé las plantillas.`);
  return desdePlantillas(datos, avisos);
}
