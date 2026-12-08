// Frases de la voz en off: una por pantalla, con el mismo mensaje y los mismos datos que se leen en el video.
//   · Con IA (Gemini o Claude): las escribe a partir de lo que dice cada pantalla (prompts/voz.md) y pasan su
//     propio control.
//   · Si la IA falla o no hay clave: se arman con los textos de las mismas pantallas (gratis, sin internet).
// Los números se mandan con cifras ("30x40", "$12.500"): el comando de voz los pasa a palabras.
import fs from "node:fs";
import path from "node:path";
import { CONFIG, RUTAS } from "./config.mjs";
import { TUTEO, extraerJson, llamarIA, menciona, modoTextos, nombreIA, reglasExtra } from "./textos.mjs";
import { sinEmojis } from "./util.mjs";

// Cada frase tiene que entrar en unos 4,5 s de voz. Una voz clonada dice unas 18 letras por segundo: 75 letras
// dichas (con los números como se dicen) son unos 4,2 s, y si una toma sale más lenta se acelera hasta un 20 %.
// Con 62, la mitad de las frases con precio no pasaban ("$12.750" dicho son 36 letras).
// Y no menos de 6 palabras cuando las escribe la IA: con menos suenan tipo telegrama.
export const VOZ_LIMITES = { palabras: 12, hablado: 75, minimo: 6 };

/** Lo que se lee en cada pantalla del video: va en el pedido a la IA y sirve para controlar los números. */
export function pantallasDelVideo(textos, { precio = null, linea = {} } = {}) {
  const cajas = CONFIG.estilo === "cajas";
  const whatsapp = cajas && Boolean(CONFIG.whatsapp);
  return [
    { etiqueta: textos.etiqueta || "", titulo: textos.p1 || "" },
    {
      titulo: textos.p2_titulo || "",
      puntos: [textos.p2_punto_1, textos.p2_punto_2, textos.p2_punto_3].filter(Boolean),
      ...(cajas && precio ? { precio: [precio.texto, precio.unidad, precio.mes].filter(Boolean).join(" · ") } : {}),
    },
    {
      titulo: textos.p3_titulo || "",
      sub: textos.p3_sub || "",
      ...(cajas ? { beneficios: (linea.beneficios || []).filter(Boolean) } : {}),
      boton: whatsapp ? "WhatsApp" : "web",
    },
  ];
}

const textoDe = (pantalla) => Object.values(pantalla || {}).flat().join(" ");

/** Números de un texto, sin separadores de miles: "$12.500" → "12500" · "30x40" → "30" y "40". */
export function numeros(texto) {
  return (String(texto || "").match(/\d[\d.,]*/g) || [])
    .map((n) => n.replace(/[.,]+$/, "").replace(/[.,](?=\d{3}(\D|$))/g, ""))
    .filter(Boolean);
}

/** Largo aproximado de la frase dicha: los números van con letras ("30x40" → "treinta por cuarenta"). */
export function largoHablado(texto) {
  const t = String(texto || "");
  const pesos = (t.match(/\$/g) || []).length;
  return (
    t
      .replace(/\d[\d.,]*/g, (n) => "n".repeat(Math.min(24, 5 + 3 * n.replace(/\D/g, "").length)))
      .replace(/(?<=n)\s*[x×]\s*(?=n)/gi, " por ")
      .replace(/\bcm\b/gi, "centímetros")
      .replace(/\$/g, "").length + pesos * 6
  );
}

const cuentaPalabras = (f) => String(f || "").split(/\s+/).filter(Boolean).length;
const entra = (f) => Boolean(f) && cuentaPalabras(f) <= VOZ_LIMITES.palabras && largoHablado(f) <= VOZ_LIMITES.hablado;

/** Devuelve la lista de problemas (vacía si están bien). */
export function controlarFrases(frases, pantallas, { mostrarPrecio = false, linea = {} } = {}) {
  if (!Array.isArray(frases) || frases.length !== 3 || frases.some((f) => !String(f || "").trim())) {
    return ["tienen que ser exactamente 3 frases, una por pantalla"];
  }
  const problemas = [];
  frases.forEach((f, i) => {
    const n = i + 1;
    const palabras = cuentaPalabras(f);
    if (palabras > VOZ_LIMITES.palabras) problemas.push(`la frase ${n} tiene ${palabras} palabras (máximo ${VOZ_LIMITES.palabras})`);
    else if (largoHablado(f) > VOZ_LIMITES.hablado) {
      problemas.push(`la frase ${n} es demasiado larga para decirla en 4 segundos (dicha tiene unas ${largoHablado(f)} letras, con los números como se dicen; máximo ${VOZ_LIMITES.hablado})`);
    }
    const permitidos = new Set(numeros(textoDe(pantallas[i])));
    for (const x of numeros(f)) if (!permitidos.has(x)) problemas.push(`la frase ${n} dice ${x}, que no está en la pantalla ${n}`);
  });
  const todo = frases.join("\n");
  // Palabras prohibidas: las del negocio (negocio.json) y las de la línea (lineas.json), igual que en los textos.
  const prohibidas = [...CONFIG.palabrasProhibidas, ...(linea.palabras_prohibidas || [])];
  for (const p of new Set(prohibidas)) if (menciona(todo, p)) problemas.push(`menciona "${p}" (no se debe)`);
  if (!mostrarPrecio && /\$\s?\d|\bpesos\b/i.test(todo)) problemas.push("menciona un precio y mostrar_precio es NO");
  if (/(\+?54\s?9?\s?)?\b\d{3,4}[\s-]?\d{3}[\s-]?\d{4}\b/.test(todo)) problemas.push("tiene un teléfono");
  if (/[!¡]/.test(todo)) problemas.push("sin signos de exclamación");
  if (/https?:|www\.|\.com\b|\.ar\b|@/i.test(todo)) problemas.push("no tiene que decir direcciones web ni cuentas");
  if (/#/.test(todo)) problemas.push("sin hashtags");
  if (TUTEO.test(todo) || /(^|[^\p{L}])tú(?!\p{L})/iu.test(todo)) problemas.push("usa tú en lugar de vos (tiene que ser voseo: pedí, mirá, escribinos)");
  if (pantallas[2]?.boton !== "WhatsApp" && /whats\s?app/i.test(todo)) problemas.push("menciona WhatsApp y este video no lo muestra");
  return [...new Set(problemas)];
}

/** Solo para las frases de la IA: las cortitas o con títulos ("Precio:") suenan tipo telegrama. */
export function frasesCortas(frases) {
  const problemas = [];
  (frases || []).forEach((f, i) => {
    const palabras = cuentaPalabras(f);
    if (palabras && palabras < VOZ_LIMITES.minimo) {
      problemas.push(`la frase ${i + 1} es muy corta, tipo telegrama: decila completa, con verbo, como la diría un vendedor (de ${VOZ_LIMITES.minimo} a 10 palabras)`);
    }
    if (/:/.test(f)) problemas.push(`la frase ${i + 1} tiene dos puntos: decila como se habla, sin títulos como "Precio:"`);
  });
  return problemas;
}

const conPunto = (s) => {
  const t = String(s || "").trim();
  if (!t) return "";
  return /[.?!…]$/.test(t) ? t : `${t}.`;
};
const minuscula = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);
const dicePrecio = (t) => /\$\s?\d|\bprecio\b/i.test(String(t || ""));

/** Sin IA: las frases salen de los mismos textos de las pantallas. Devuelve 3 frases o null. */
export function frasesDePlantilla(textos, pantallas, precio = null) {
  const elegir = (opciones) => opciones.map(conPunto).find(entra) || "";
  const f1 = elegir([textos.p1, textos.etiqueta]);
  const puntos = pantallas[1]?.puntos || [];
  // El precio se dice una sola vez, al final ("Pack de 5 unidades, a $4.800"): el punto "Precio: …" no se suma.
  const otros = puntos.filter((p) => !dicePrecio(p));
  const titulo2 = textos.p2_titulo || "";
  const base = otros[0] || titulo2;
  const f2 = elegir([
    pantallas[1]?.precio && precio?.texto && base ? `${base}, a ${precio.texto}` : "",
    otros.length >= 2 ? `${otros[0]} y ${minuscula(otros[1])}` : "",
    otros[0],
    puntos[0],
    titulo2,
  ]);
  const titulo3 = conPunto(textos.p3_titulo);
  const cierre = String(textos.p3_titulo || "").trim();
  const conWhatsapp = /\?$/.test(cierre) ? `${titulo3} Escribinos por WhatsApp` : `${cierre.replace(/[.…]+$/, "")}, escribinos por WhatsApp`;
  const f3 = elegir([pantallas[2]?.boton === "WhatsApp" ? conWhatsapp : `${titulo3} ${conPunto(textos.p3_sub)}`, titulo3]);
  return f1 && f2 && f3 ? [f1, f2, f3] : null;
}

function promptVoz(whatsapp) {
  const canal = whatsapp ? "por WhatsApp (el número ya está en la pantalla: no lo digas)" : "en la web (sin decir la dirección)";
  return fs
    .readFileSync(path.join(RUTAS.prompts, "voz.md"), "utf8")
    .replaceAll("{MARCA}", CONFIG.marca || "la marca")
    .replaceAll("{QUE_VENDE}", CONFIG.queVende || "un negocio argentino que vende por internet")
    .replaceAll("{PUBLICO}", CONFIG.publico || "clientes de Argentina que compran por internet")
    .replaceAll("{REGLAS_EXTRA}", reglasExtra())
    .replaceAll("{CANAL}", canal);
}

/**
 * datos: { textos, precio, linea, producto, mostrarPrecio }
 * Devuelve { frases: [3] | null, origen, avisos, pantallas }.
 */
export async function escribirFrases({ textos, precio = null, linea = {}, producto = "", mostrarPrecio = false }) {
  const pantallas = pantallasDelVideo(textos, { precio, linea });
  const ctx = { mostrarPrecio, linea };
  const avisos = [];
  const desdeLasPantallas = () => {
    const frases = frasesDePlantilla(textos, pantallas, precio);
    const problemas = frases ? controlarFrases(frases, pantallas, ctx) : ["los textos de las pantallas no entran en 4 segundos"];
    if (problemas.length) {
      avisos.push(`No pude armar las frases de la voz (${problemas.join("; ")}).`);
      return { frases: null, origen: "ninguno", avisos, pantallas };
    }
    return { frases, origen: "pantallas", avisos, pantallas };
  };
  if (modoTextos() === "plantillas") return desdeLasPantallas();

  const system = promptVoz(pantallas[2].boton === "WhatsApp");
  const pedido = {
    producto,
    mostrar_precio: mostrarPrecio ? "SI" : "NO",
    pantalla_1: pantallas[0],
    pantalla_2: pantallas[1],
    pantalla_3: pantallas[2],
  };
  const pedidoTexto = JSON.stringify(pedido, null, 2);
  // Si lo único que falla es el largo de alguna frase, esa sale del texto de su pantalla y las demás quedan como
  // las escribió la IA: suena casi igual de natural y no hace falta que escriba otro modelo.
  const plantilla = frasesDePlantilla(textos, pantallas, precio);
  const mezclar = ({ frases, modelo }) => {
    if (!plantilla || frases.length !== 3 || frases.some((f) => !f)) return null;
    const largas = frases.map((f, i) => (entra(f) ? -1 : i)).filter((i) => i >= 0);
    if (!largas.length || largas.length === frases.length) return null;
    const mezcla = frases.map((f, i) => (largas.includes(i) ? plantilla[i] : f));
    if (controlarFrases(mezcla, pantallas, ctx).length || frasesCortas(frases.filter((_, i) => !largas.includes(i))).length) return null;
    const cuales = largas.length === 1 ? `la frase ${largas[0] + 1} no entraba` : `las frases ${largas.map((i) => i + 1).join(" y ")} no entraban`;
    avisos.push(`Voz con ${modelo || nombreIA()}: ${cuales} en 4 segundos y la${largas.length === 1 ? "" : "s"} armé con el texto de la pantalla.`);
    return { frases: mezcla, origen: modoTextos(), avisos, pantallas };
  };
  const conLargos = []; // las frases de cada intento que no pasó, la más nueva primero
  // La voz clonada dice las preguntas como si fueran afirmaciones. Si las frases pasan el control pero alguna
  // pregunta, se le pide una vez al mismo modelo que las diga afirmando; si la nueva versión no sirve, quedan estas.
  let conPregunta = null;
  const aceptar = (frases, llamada) => {
    // Si la escribió un modelo de reserva (el de siempre no anduvo o no cumplió las reglas), queda dicho en el aviso.
    if (evitar.length) avisos.push(`Voz con ${llamada.modelo}: las frases de ${evitar[0]} no pasaron el control.`);
    else if (llamada.reserva) avisos.push(`Voz con ${llamada.modelo}.`);
    return { frases, origen: modoTextos(), avisos, pantallas };
  };
  let mensajes = [{ role: "user", content: pedidoTexto }];
  let ultimos = [];
  const usados = []; // modelos que escribieron en los intentos 1 y 2
  const evitar = []; // desde el intento 3: si no cumplieron las reglas, escribe uno de otra familia, desde cero
  for (let intento = 1; intento <= 4; intento++) {
    if (intento === 3) {
      if (modoTextos() !== "gemini" || !usados.length) break;
      evitar.push(...usados);
      mensajes = [{ role: "user", content: pedidoTexto }];
    }
    let respuesta;
    let llamada;
    try {
      llamada = await llamarIA(system, mensajes, evitar.length ? { evitar } : {});
      respuesta = llamada.texto;
      if (!evitar.length && llamada.modelo && !usados.includes(llamada.modelo)) usados.push(llamada.modelo);
    } catch (e) {
      if (conPregunta) return aceptar(conPregunta.frases, conPregunta.llamada);
      if (evitar.length) break; // no hay otro modelo que ande: salen de las pantallas
      const mezcla = conLargos.length ? mezclar(conLargos[0]) : null;
      if (mezcla) return mezcla;
      avisos.push(`${nombreIA()} no escribió la voz (${e.message}); la armé con los textos de las pantallas.`);
      return desdeLasPantallas();
    }
    let crudo;
    try {
      crudo = extraerJson(respuesta);
    } catch (e) {
      if (conPregunta) return aceptar(conPregunta.frases, conPregunta.llamada);
      ultimos = [e.message];
      mensajes.push({ role: "assistant", content: respuesta }, { role: "user", content: "Respondé solo con el objeto JSON pedido." });
      continue;
    }
    // Con punto final: sin él, la voz termina la frase en el aire y suena cortada.
    const frases = (Array.isArray(crudo.voz) ? crudo.voz : []).map((f) => conPunto(sinEmojis(String(f ?? "")).replace(/\s+/g, " ").trim()));
    const problemas = [...controlarFrases(frases, pantallas, ctx), ...frasesCortas(frases)];
    if (!problemas.length) {
      const preguntan = frases.map((f, i) => (f.includes("?") ? i + 1 : 0)).filter(Boolean);
      // Solo si el intento que sigue es del mismo modelo (el 2 o el 4): en el 3 cambia de familia y empieza de cero.
      if (preguntan.length && !conPregunta && intento % 2 === 1) {
        conPregunta = { frases, llamada };
        const cuales = preguntan.length === 1 ? `La frase ${preguntan[0]} es una pregunta` : `Las frases ${preguntan.join(" y ")} son preguntas`;
        mensajes.push(
          { role: "assistant", content: respuesta },
          { role: "user", content: `${cuales} y la voz no entona las preguntas: decila${preguntan.length === 1 ? "" : "s"} afirmando, sin signos de pregunta (por ejemplo, "Hacé que recuerden tu marca."). Devolvé el JSON completo de nuevo.` },
        );
        continue;
      }
      return aceptar(frases, llamada);
    }
    // Las que preguntaban pasaban todo lo demás: mejor esas que cambiar de modelo o salir de las pantallas.
    if (conPregunta) return aceptar(conPregunta.frases, conPregunta.llamada);
    ultimos = problemas;
    conLargos.unshift({ frases, modelo: llamada.modelo });
    // Ya se le pidió una vez que la acorte: si sigue larga, esa frase sale de la pantalla.
    if (intento >= 2) {
      const mezcla = mezclar(conLargos[0]);
      if (mezcla) return mezcla;
    }
    mensajes.push(
      { role: "assistant", content: respuesta },
      { role: "user", content: `Corregí estos problemas y devolvé el JSON completo de nuevo: ${problemas.join("; ")}.` },
    );
  }
  for (const c of conLargos) {
    const mezcla = mezclar(c);
    if (mezcla) return mezcla;
  }
  avisos.push(`Las frases de ${nombreIA()} para la voz no pasaron el control (${ultimos.slice(0, 3).join("; ")}); las armé con los textos de las pantallas.`);
  return desdeLasPantallas();
}

// ---------- Aviso de IA en el texto del posteo ----------
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Saca el aviso de voz con IA del texto del posteo y, si el video lleva voz, lo vuelve a poner antes de los hashtags. */
export function captionConAviso(caption, conVoz, aviso = CONFIG.voz.aviso) {
  const re = new RegExp(`\\n*[ \\t]*(🎙️|🎙)?\\s*${escapar(aviso)}\\.?[ \\t]*`, "giu");
  let c = String(caption || "").replace(re, "").replace(/\n{3,}/g, "\n\n").trim();
  if (!conVoz) return c;
  const partes = c.split(/\n\n(?=#)/);
  partes[0] = `${partes[0].trimEnd()}\n🎙️ ${aviso}.`;
  c = partes.join("\n\n");
  return c;
}
