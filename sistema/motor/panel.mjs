// Panel de marcas y cuentas: una página con cada marca, sus cuentas (Instagram, TikTok, YouTube), su Buffer, su
// planilla, qué comparte, si está en pausa y qué le falta, con botones para pedirle cada cosa a Claude.
// Sin claves: no lleva tokens, contraseñas ni números de chat. No sale a internet (lee la configuración de la PC).
//   npm run panel                               → arma panel.html en la carpeta del sistema (se abre con doble clic;
//                                                 los botones copian el pedido para pegarlo en el chat)
//   npm run panel -- --modo claude --salida panel-claude.html
//                                               → la misma página para publicarla al costado del chat en claude.ai
//                                                 (los botones le mandan el pedido a Claude)
//   npm run panel -- --json                     → los datos del panel, para Claude
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { COMPARTIBLES, CONFIG, PRINCIPAL, RAIZ, RUTAS, VERSION, conMarca, negocioTexto, nombresDeMarcas } from "./config.mjs";
import { bufferConfigurado } from "./buffer.mjs";
import { instagramConfigurado } from "./instagram.mjs";
import { telegramConfigurado } from "./telegram.mjs";
import { modoTextos } from "./textos.mjs";
import { horarioVozTexto, vozActiva } from "./voz.mjs";
import { ahoraTexto } from "./util.mjs";

const args = process.argv.slice(2);
const valorDe = (o) => (args.includes(o) ? args[args.indexOf(o) + 1] : null);
const modo = valorDe("--modo") === "claude" ? "claude" : "archivo";
// Dónde están los flujos de n8n de cada marca (n8n/flujo.json y n8n/flujo-<marca>.json).
const CARPETA_N8N = process.env.VIDEOS_N8N || path.join(RAIZ, "n8n");

const leer = (archivo, porDefecto) => {
  try {
    return JSON.parse(fs.readFileSync(archivo, "utf8"));
  } catch {
    return porDefecto;
  }
};
const arroba = (s) => {
  const t = String(s || "").trim();
  return t ? (t.startsWith("@") ? t : `@${t}`) : "";
};
// Link al perfil de una cuenta (solo si parece un usuario: con espacios, por ejemplo, no se arma).
function enlacePerfil(red, cuenta) {
  const u = String(cuenta || "").trim().replace(/^@/, "");
  if (!/^[A-Za-z0-9._-]{2,30}$/.test(u)) return "";
  if (red === "instagram") return `https://www.instagram.com/${u}/`;
  if (red === "tiktok") return `https://www.tiktok.com/@${u}`;
  if (red === "youtube") return `https://www.youtube.com/@${u}`;
  return "";
}
// La web para el botón "Ir al sitio": con https:// adelante si se cargó solo el dominio (tienda.com.ar).
function urlWeb(u) {
  const t = String(u || "").trim();
  if (!t || /[\s"'<>`]/.test(t)) return "";
  if (/^https?:\/\//i.test(t)) return t;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(t) ? `https://${t}` : "";
}

/** Los últimos videos armados: "2026-12-03_llavero-a.mp4" → { fecha, nombre }. */
function ultimosVideos(carpeta, cuantos = 3) {
  try {
    return fs
      .readdirSync(carpeta)
      .filter((n) => /^\d{4}-\d{2}-\d{2}_.+\.mp4$/i.test(n) && !/\.tmp\.mp4$/i.test(n))
      .sort()
      .reverse()
      .slice(0, cuantos)
      .map((n) => ({ fecha: n.slice(0, 10), nombre: n.slice(11, -4).replace(/-/g, " ") }));
  } catch {
    return [];
  }
}

/** Lo que le falta a la marca en curso, cada cosa con el pedido para Claude. */
function faltantes(d) {
  const quien = `la marca «${d.nombre}» (${d.id})`;
  const f = [];
  const sumar = (texto, pedido) => f.push({ texto, pedido: `Desde el panel de marcas: ${pedido}` });
  if (d.error) sumar(`${negocioTexto(d.id)} no se puede leer`, `arreglá el negocio.json de ${quien}, que tiene un error.`);
  if (d.datosIncompletos.length) sumar(`Completar sus datos: ${d.datosIncompletos.join(", ")}`, `completá los datos del negocio de ${quien} (${d.datosIncompletos.join(", ")}).`);
  if (!d.planilla) sumar("Cargar su planilla", `armá y cargá la planilla de ${quien}.`);
  if (!d.flujo) sumar("Armar y subir su flujo de n8n", `armá y subí a n8n el flujo de ${quien}.`);
  if (!d.instagram.conectado) sumar(`Conectar Instagram${d.instagram.cuenta ? ` (${d.instagram.cuenta})` : ""}`, `conectá el Instagram de ${quien}${d.instagram.cuenta ? `: ${d.instagram.cuenta}` : ""}.`);
  if (!d.buffer.configurado) {
    sumar("Conectar TikTok y YouTube por Buffer", `conectá el TikTok y el YouTube de ${quien} por Buffer.`);
  } else {
    if (d.youtube.activo && !d.youtube.canal) sumar("Elegir su canal de YouTube en Buffer", `elegí el canal de YouTube de ${quien} en Buffer.`);
    if (d.tiktok.activo && !d.tiktok.canal && d.buffer.deLaPrincipal) sumar("Elegir su TikTok en Buffer (lo comparte con otra marca)", `elegí el TikTok de ${quien} en el Buffer que comparte.`);
  }
  if (!d.telegram.bot) sumar("Crear el bot de Telegram", "creá el bot de Telegram del sistema de videos.");
  else if (!d.telegram.chat) sumar("Cargar el chat de Telegram", `cargá el chat de Telegram de ${quien}.`);
  return f;
}

function datosDeMarca(id) {
  return conMarca(id, () => {
    const negocio = leer(CONFIG.archivoNegocio, {});
    const cuentas = negocio.cuentas && typeof negocio.cuentas === "object" ? negocio.cuentas : {};
    const redes = CONFIG.buffer.redes;
    const activa = (red) => !redes.length || redes.includes(red);
    const archivoFlujo = path.join(CARPETA_N8N, id === PRINCIPAL ? "flujo.json" : `flujo-${id}.json`);
    const pendientes = leer(path.join(RUTAS.datos, "buffer-pendientes.json"), []);
    const d = {
      id,
      principal: id === PRINCIPAL,
      nombre: CONFIG.marca || id,
      web: CONFIG.web,
      webUrl: urlWeb(CONFIG.webUrl),
      queVende: CONFIG.queVende,
      error: CONFIG.errorNegocio,
      datosIncompletos: [!CONFIG.marca && "nombre", !CONFIG.web && "web", !CONFIG.queVende && "qué vende"].filter(Boolean),
      pausado: CONFIG.pausado,
      hora: CONFIG.horaPublicacion,
      estilo: CONFIG.estilo,
      color: CONFIG.colores.principal || (CONFIG.estilo === "cajas" ? "#F7CE00" : ""),
      coloresPropios: Boolean(CONFIG.colores.principal),
      colorOscuro: CONFIG.colores.oscuro || "#0B0B0B",
      instagram: { cuenta: arroba(CONFIG.instagram.cuenta || cuentas.instagram), conectado: instagramConfigurado() },
      tiktok: { cuenta: arroba(cuentas.tiktok), canal: CONFIG.buffer.canales.tiktok, activo: activa("tiktok") },
      youtube: { cuenta: String(cuentas.youtube || "").trim(), canal: CONFIG.buffer.canales.youtube, activo: activa("youtube") },
      buffer: {
        configurado: bufferConfigurado(),
        deLaPrincipal: id !== PRINCIPAL && bufferConfigurado() && !CONFIG.propias.includes("BUFFER_API_KEY"),
      },
      telegram: { bot: Boolean(CONFIG.telegram.token), chat: telegramConfigurado(), propio: CONFIG.propias.includes("TELEGRAM_CHAT_ID") },
      planilla: CONFIG.n8n.planillaId ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(CONFIG.n8n.planillaId)}/edit` : "",
      flujo: fs.existsSync(archivoFlujo),
      minuto: CONFIG.n8n.minuto,
      textos: modoTextos(),
      voz: vozActiva() ? { nombre: CONFIG.voz.nombre, horario: horarioVozTexto() } : null,
      comparte: id === PRINCIPAL ? null : CONFIG.comparte,
      productoPrueba: Boolean(CONFIG.productoPrueba?.producto),
      videos: ultimosVideos(RUTAS.salida),
      enBuffer: Array.isArray(pendientes) ? pendientes.length : 0,
    };
    d.faltan = faltantes(d);
    return d;
  });
}

export function datosDelPanel() {
  const marcas = [];
  for (const id of nombresDeMarcas()) {
    try {
      marcas.push(datosDeMarca(id));
    } catch (e) {
      marcas.push({ id, nombre: id, error: e.message, faltan: [{ texto: "No se pudo leer", pedido: `Desde el panel de marcas: revisá la marca ${id}, que no se puede leer.` }] });
    }
  }
  const principal = marcas[0] || {};
  return { version: VERSION, generado: ahoraTexto(), voz: principal.voz || null, bot: Boolean(principal.telegram?.bot), marcas };
}

// ---------- La página ----------

const e = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const color = (c, porDefecto) => (/^#[0-9a-f]{3,8}$/i.test(String(c || "")) ? c : porDefecto);
const boton = (texto, pedido, clase = "") => `<button type="button" class="${clase}" data-pedido="${e(pedido)}">${e(texto)}</button>`;

const enlace = (href, texto) => `<a href="${e(href)}" target="_blank" rel="noopener noreferrer">${e(texto)}</a>`;

function celda(estado, linea1, linea2 = "", href = "") {
  // estado: si (conectado) · falta · no (desactivado o no aplica). Con href, la cuenta abre su perfil en otra pestaña.
  return `<td class="${estado}"><span class="l1"><span class="punto" aria-hidden="true"></span><b>${href ? enlace(href, linea1) : e(linea1)}</b></span>${linea2 ? `<small>${e(linea2)}</small>` : ""}</td>`;
}

function filaDeMarca(d) {
  if (!d.instagram) return `<tr><th scope="row">${e(d.nombre)}</th><td colspan="5" class="falta"><b>No se pudo leer</b><small>${e(d.error)}</small></td></tr>`;
  const red = (x, nombre) => {
    const href = x.cuenta ? enlacePerfil(nombre.toLowerCase(), x.cuenta) : "";
    return !x.activo
      ? celda("no", "Desactivado", "BUFFER_REDES")
      : !d.buffer.configurado
        ? celda("falta", x.cuenta || "Sin Buffer", "falta conectar", href)
        : x.canal
          ? celda("si", x.cuenta || x.canal, `Buffer: ${x.canal}`, href)
          : celda(nombre === "YouTube" || d.buffer.deLaPrincipal ? "falta" : "si", x.cuenta || "Por Buffer", nombre === "YouTube" || d.buffer.deLaPrincipal ? "falta elegir el canal" : "el único en su Buffer", href);
  };
  const cosas = `${d.faltan.length} cosa${d.faltan.length > 1 ? "s" : ""}`;
  const estado = d.pausado
    ? d.faltan.length
      ? celda("falta", "En pausa", `le faltan ${cosas}`)
      : celda("no", "En pausa", "lista para salir")
    : d.faltan.length
      ? celda("falta", "Le falta", cosas)
      : celda("si", "Andando", `publica ${d.hora}`);
  const reloj = d.minuto ? `n8n: cada hora y ${d.minuto}` : "n8n: cada hora en punto";
  return `<tr>
  <th scope="row"><span class="chip" style="--c:${e(color(d.color, "#8a8580"))};--o:${e(color(d.colorOscuro, "#111"))}"></span><a href="#marca-${e(d.id)}">${e(d.nombre)}</a><small>${d.principal ? "principal" : `marcas/${e(d.id)}`}</small></th>
  ${d.instagram.conectado ? celda("si", d.instagram.cuenta || "Conectado", "directo a Meta", enlacePerfil("instagram", d.instagram.cuenta)) : celda("falta", d.instagram.cuenta || "Sin cuenta", "falta conectar", enlacePerfil("instagram", d.instagram.cuenta))}
  ${red(d.tiktok, "TikTok")}
  ${red(d.youtube, "YouTube")}
  ${d.planilla ? `<td class="si"><span class="l1"><span class="punto" aria-hidden="true"></span><b><a href="${e(d.planilla)}" target="_blank" rel="noopener noreferrer">Abrir planilla</a></b></span><small>${e(reloj)}</small></td>` : celda("falta", "Sin planilla", "falta cargar")}
  ${estado}
</tr>`;
}

function servicios(d) {
  const de = (s) => (d.principal ? "" : d.comparte.includes(s) ? " · de la principal" : " · propio");
  const filas = [
    ["Buffer", d.buffer.configurado ? `${d.buffer.deLaPrincipal ? "La cuenta de la principal" : "Cuenta propia"}${d.enBuffer ? ` · ${d.enBuffer} envío${d.enBuffer > 1 ? "s" : ""} esperando` : ""}` : "Sin conectar"],
    ["Telegram", !d.telegram.bot ? "Falta el bot" : d.telegram.chat ? `Chat ${d.telegram.propio ? "propio" : d.principal ? "del dueño" : "de la principal"}` : "Falta el chat"],
    ["Textos", `${d.textos === "gemini" ? "Gemini" : d.textos === "claude" ? "Claude" : "Plantillas sin IA"}${de("gemini")}`],
    ["Voz", d.voz ? `«${d.voz.nombre}», ${d.voz.horario}${de("voz")}` : "Sin voz en off"],
    ["Estilo", `${d.estilo === "cajas" ? "Cajas" : "Clásico"}, ${d.coloresPropios ? "con sus colores" : "colores por defecto"} · publica a las ${d.hora}`],
  ];
  return `<dl>${filas.map(([k, v]) => `<dt>${e(k)}</dt><dd>${e(v)}</dd>`).join("")}</dl>`;
}

function ficha(d) {
  if (!d.instagram) return "";
  const quien = `la marca «${d.nombre}» (${d.id})`;
  const comparte =
    d.principal || !d.comparte
      ? ""
      : `<p class="comparte">Usa de la principal: ${
          d.comparte.length ? d.comparte.map((s) => `<span>${e(COMPARTIBLES[s]?.nombre || s)}</span>`).join("") : "<span>nada</span>"
        }</p>`;
  const faltan = d.faltan.length
    ? `<ol class="faltan">${d.faltan.map((f) => `<li><span>${e(f.texto)}</span>${boton("Pedíselo a Claude", f.pedido, "chico")}</li>`).join("")}</ol>`
    : `<p class="listo">No le falta nada${d.pausado ? ", pero está en pausa" : ""}.</p>`;
  const videos = d.videos.length
    ? `<ul class="videos">${d.videos.map((v) => `<li><time>${e(v.fecha)}</time> ${e(v.nombre)}</li>`).join("")}</ul>`
    : `<p class="nada">Todavía no armó videos.</p>`;
  const pausa = d.pausado
    ? boton("Sacarla de pausa", `Desde el panel de marcas: sacá de pausa ${quien}, si ya está todo listo.`)
    : boton("Pausarla", `Desde el panel de marcas: pausá ${quien}.`);
  return `<article id="marca-${e(d.id)}" class="ficha" style="--c:${e(color(d.color, "#8a8580"))};--o:${e(color(d.colorOscuro, "#111"))}">
  <header><span class="chip grande"></span><div><h2>${e(d.nombre)}</h2><p>${d.webUrl ? enlace(d.webUrl, d.web || d.webUrl) : e(d.web || "sin web")}${d.queVende ? ` · ${e(d.queVende)}` : ""}</p></div></header>
  ${comparte}
  <div class="cols">
    <section><h3>${d.faltan.length ? `Para resolver (${d.faltan.length})` : "Para resolver"}</h3>${faltan}</section>
    <section><h3>Cómo está</h3>${servicios(d)}<h3>Últimos videos</h3>${videos}</section>
  </div>
  <p class="acciones">${d.webUrl ? `<a class="ir" href="${e(d.webUrl)}" target="_blank" rel="noopener noreferrer">Ir al sitio ↗</a>` : ""}${boton("Revisar todo", `Desde el panel de marcas: revisá ${quien} con /videos-redes:chequeo y decime qué falta.`)}${boton("Video de prueba", `Desde el panel de marcas: hacé un video de prueba de ${quien} y mandámelo a Telegram.`)}${pausa}</p>
  <p class="aviso" role="status" aria-live="polite"></p>
</article>`;
}

function titulo(datos) {
  const ms = datos.marcas;
  const conFaltas = ms.filter((m) => m.faltan?.length);
  const total = conFaltas.reduce((s, m) => s + m.faltan.length, 0);
  if (!total) {
    const pausadas = ms.filter((m) => m.pausado).length;
    if (pausadas === ms.length) return ms.length > 1 ? "Las marcas están listas, pero en pausa" : "Está todo listo, pero en pausa";
    return ms.length > 1 ? `Las ${ms.length} marcas publican solas` : `${ms[0].nombre} publica sola`;
  }
  if (conFaltas.length === 1) return `A ${conFaltas[0].nombre} le ${total > 1 ? `faltan ${total} cosas` : "falta 1 cosa"} para publicar sola`;
  return `Faltan ${total} cosas en ${conFaltas.length} marcas`;
}

export function paginaDelPanel(datos, modoPagina = modo, nota = valorDe("--nota") || "") {
  const ms = datos.marcas;
  const andando = ms.filter((m) => !m.pausado && !m.faltan?.length).length;
  const pausadas = ms.filter((m) => m.pausado).length;
  const faltan = ms.reduce((s, m) => s + (m.faltan?.length || 0), 0);
  const cifras = [
    [ms.length, ms.length === 1 ? "marca" : "marcas"],
    [andando, "andando"],
    [pausadas, "en pausa"],
    [faltan, faltan === 1 ? "cosa para resolver" : "cosas para resolver"],
  ];
  const general = [
    `Motor v${datos.version}`,
    datos.bot ? "un bot de Telegram para todas" : "falta el bot de Telegram",
    datos.voz ? `voz en off ${datos.voz.horario}` : "sin voz en off",
    "los videos se arman de a uno",
  ];
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Panel de marcas</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;700&display=swap" rel="stylesheet">
<style>
/* VOICE: oficina de planificación, sin vueltas: qué marca falta y qué hacer.
   IDEA: la planilla de control de un canal de TV: una fila por marca, una columna por red, con su luz.
   PICTURE: la tabla grande de marcas × cuentas; cada marca lleva su color en un chip.
   COLOUR and TYPE: piedra #e7e4df, negro, ladrillo #c8371e, paneles blancos; noche #171513. Schibsted Grotesk.
   LAYOUT: título con lo que falta, cifras, la tabla y una ficha por marca con sus pedidos. */
:root{color-scheme:light dark;--bg:light-dark(#e7e4df,#171513);--panel:light-dark(#fff,#211e1b);--ink:light-dark(#141210,#f1ede8);--suave:light-dark(#5d5852,#a9a29a);--linea:light-dark(#cfcac3,#3a3531);--rojo:light-dark(#c8371e,#ff7a5c);--ok:light-dark(#141210,#f1ede8)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 "Schibsted Grotesk",system-ui,sans-serif;overflow-x:clip}
.band{padding:clamp(24px,4vw,56px) max(5vw,16px);max-width:1240px;margin:0 auto}
.rotulo{margin:0 0 8px;color:var(--suave);font-size:14px}
h1{margin:0;font-size:clamp(30px,4.4vw,48px);line-height:1.05;font-weight:700;text-wrap:balance;max-width:22ch}
.cifras{display:flex;flex-wrap:wrap;gap:8px 28px;margin:22px 0 0;padding:0;list-style:none}
.cifras li{display:flex;align-items:baseline;gap:8px;font-size:15px;color:var(--suave)}
.cifras b{font-size:30px;color:var(--ink);font-weight:700;font-variant-numeric:tabular-nums}
.cifras li.alerta b{color:var(--rojo)}
.general{margin:14px 0 0;color:var(--suave);font-size:14px}
.tabla{background:var(--panel);border-radius:6px;margin-top:26px;overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:15px}
thead th{text-align:left;font-weight:500;color:var(--suave);font-size:14px;padding:12px 14px;border-bottom:2px solid var(--ink)}
tbody th,tbody td{text-align:left;vertical-align:top;padding:14px;border-bottom:1px solid var(--linea)}
tbody tr:last-child>*{border-bottom:0}
tbody th{font-weight:700;white-space:nowrap}
tbody th a{color:inherit;text-decoration:none}tbody th a:hover{text-decoration:underline}
td b{display:block;font-weight:500}td b a{color:inherit}td:last-child b{white-space:nowrap}
small{display:block;color:var(--suave);font-size:13px;font-weight:400}
th small{margin-left:26px}
.l1{display:flex;align-items:center;gap:9px}td small{margin-left:20px}
.punto{flex:none;width:11px;height:11px;border-radius:50%;border:2px solid var(--ok)}
td.si .punto{background:var(--ok)}
td.falta .punto{border-color:var(--rojo)}td.falta b{color:var(--rojo)}
td.no .punto{border-style:dashed;border-color:var(--suave)}td.no b{color:var(--suave)}
.chip{display:inline-block;width:16px;height:16px;border-radius:3px;background:linear-gradient(135deg,var(--c) 0 62%,var(--o) 62%);vertical-align:-3px;margin-right:10px;box-shadow:inset 0 0 0 1px rgb(0 0 0/.15)}
.chip.grande{width:44px;height:44px;border-radius:6px;flex:none;margin:0}
.fichas{display:grid;gap:18px;margin-top:18px}
.ficha{background:var(--panel);border-radius:6px;padding:clamp(16px,2.4vw,26px);border-top:6px solid var(--c)}
.ficha header{display:flex;gap:14px;align-items:center}
h2{margin:0;font-size:24px;line-height:1.15}
.ficha header p{margin:2px 0 0;color:var(--suave);font-size:15px}
h3{margin:18px 0 8px;font-size:16px}
.cols{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:8px 32px}
.faltan{margin:0;padding:0;list-style:none;counter-reset:f}
.faltan li{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 0;border-bottom:1px solid var(--linea);counter-increment:f}
.faltan li span::before{content:counter(f) ". ";color:var(--rojo);font-weight:700}
.listo,.nada{margin:0;color:var(--suave)}
dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 14px;margin:0;font-size:15px}
dt{color:var(--suave)}dd{margin:0}
.videos{margin:0;padding:0;list-style:none;font-size:15px}.videos time{color:var(--suave);font-variant-numeric:tabular-nums;margin-right:6px;white-space:nowrap}
.comparte{margin:14px 0 0;font-size:14px;color:var(--suave);display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.comparte span{color:var(--ink);background:var(--bg);border-radius:99px;padding:2px 10px}
.acciones{display:flex;flex-wrap:wrap;gap:10px;margin:20px 0 0}
.acciones a.ir{display:inline-flex;align-items:center;gap:6px;font-size:15px;min-height:44px;padding:8px 16px;border-radius:6px;border:2px solid var(--ink);color:var(--ink);text-decoration:none;font-weight:500}
.acciones a.ir:hover{background:var(--bg)}
.acciones a.ir:focus-visible{outline:3px solid var(--rojo);outline-offset:2px}
.ficha header p a{color:inherit}
button{font:inherit;font-size:15px;min-height:44px;padding:8px 16px;border-radius:6px;border:2px solid var(--ink);background:var(--ink);color:var(--panel);cursor:pointer}
button.chico{min-height:36px;padding:4px 12px;font-size:14px;background:transparent;color:var(--ink);flex:none}
.acciones button+button{background:transparent;color:var(--ink)}
button:focus-visible{outline:3px solid var(--rojo);outline-offset:2px}
button:disabled{opacity:.55;cursor:wait}
.aviso{margin:10px 0 0;font-size:14px;color:var(--suave);min-height:1.2em;overflow-wrap:anywhere}
.pie{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;margin-top:22px}
.pie p{margin:0;color:var(--suave);font-size:14px}
@media(max-width:700px){.cols{grid-template-columns:minmax(0,1fr)}}
@media(max-width:900px){thead{display:none}table,tbody,th,td{display:block}tbody tr{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:2px 12px;padding:8px 0;border-bottom:2px solid var(--linea)}tbody th{grid-column:1/-1}tbody th,tbody td{border:0;padding:6px 14px}tbody td::before{content:attr(data-l);display:block;font-size:12px;color:var(--suave)}td b{overflow-wrap:anywhere}}
@media(prefers-reduced-motion:no-preference){.ficha:target{animation:luz 1.2s ease-out}@keyframes luz{from{box-shadow:0 0 0 4px var(--c)}to{box-shadow:0 0 0 0 transparent}}}
</style>
</head>
<body>
<main class="band">
  <p class="rotulo">Videos diarios para redes · panel de marcas</p>
  <h1>${e(titulo(datos))}</h1>
  <ul class="cifras">${cifras.map(([n, t], i) => `<li class="${i === 3 && n ? "alerta" : ""}"><b>${e(n)}</b>${e(t)}</li>`).join("")}</ul>
  <p class="general">${e(general.join(" · "))}</p>
  ${nota ? `<p class="general"><b>${e(nota)}</b></p>` : ""}
  <div class="tabla"><table>
    <thead><tr><th>Marca</th><th>Instagram</th><th>TikTok</th><th>YouTube</th><th>Planilla</th><th>Estado</th></tr></thead>
    <tbody>${ms.map(filaDeMarca).join("")}</tbody>
  </table></div>
  <div class="fichas">${ms.map(ficha).join("")}</div>
  <div class="pie">
    <p id="modo">Los botones copian el pedido para que lo pegues en el chat con Claude.</p>
    <p class="acciones" style="margin:0">${boton("Sumar una marca", "Desde el panel de marcas: quiero sumar otra marca al sistema de videos.")}${boton("Actualizar el panel", "Desde el panel de marcas: actualizá el panel.")}</p>
  </div>
  <p class="aviso" id="aviso-pie" role="status" aria-live="polite"></p>
  <p class="general">Armado el ${e(datos.generado)}. Sin claves: no muestra tokens, contraseñas ni números de chat.</p>
</main>
<script>
{
  const enClaude = ${JSON.stringify(modoPagina === "claude")};
  // En la tabla angosta, cada celda dice de qué columna es.
  const cols = [...document.querySelectorAll("thead th")].map((th) => th.textContent);
  document.querySelectorAll("tbody tr").forEach((tr) => [...tr.children].forEach((c, i) => { if (i) c.dataset.l = cols[i] || ""; }));
  let com = null;
  const lugar = (el) => el.closest(".ficha") || document.querySelector(".pie");
  const avisar = (el, texto) => { const a = el.closest(".ficha")?.querySelector(".aviso") || document.getElementById("aviso-pie"); a.textContent = texto; };
  const copiar = (el, texto) => {
    const mostrar = () => avisar(el, "Copiá este pedido y pegalo en el chat con Claude: " + texto);
    try { navigator.clipboard.writeText(texto).then(() => avisar(el, "Pedido copiado: pegalo en el chat con Claude."), mostrar); } catch (err) { mostrar(); }
  };
  const motivos = { consent_required: "falta que permitas que el panel le escriba a Claude por vos", claude_unavailable: "no hay un chat de Claude que lo reciba ahora", rate_limited: "fueron muchos seguidos; esperá un momento", forbidden: "solo vos podés pedirle cosas a Claude desde tu panel" };
  const pedir = (el, texto) => {
    if (!com) { copiar(el, texto); return; }
    el.disabled = true;
    avisar(el, "Enviando a Claude…");
    com.canSendToClaude().then((estado) => {
      if (estado !== "available") { copiar(el, texto); return; }
      return com.anchorFor(lugar(el)).then((ancla) => com.sendToClaude({ anchor: ancla, text: texto }))
        .then(() => avisar(el, "Enviado. Claude lo hace y te contesta en el chat."),
              (err) => avisar(el, "No se envió: " + (motivos[err && err.code] || "algo falló") + ". Si querés, pegalo en el chat: " + texto));
    }).catch(() => copiar(el, texto)).then(() => { el.disabled = false; });
  };
  document.querySelectorAll("[data-pedido]").forEach((b) => b.addEventListener("click", () => pedir(b, b.dataset.pedido)));
  const modo = document.getElementById("modo");
  if (enClaude && window.claude && typeof window.claude.use === "function") {
    window.claude.use("comments").then((c) => {
      if (!c) return;
      return c.canSendToClaude().then((estado) => {
        com = c;
        if (estado === "available") modo.textContent = "Los botones le piden las cosas a Claude, que las hace en el chat.";
        else if (estado === "no_session") modo.textContent = "Ahora no hay un chat de Claude escuchando: pedí el panel en el chat de los videos. Mientras, los botones copian el pedido.";
      });
    }).catch(() => {});
  }
}
</script>
</body>
</html>
`;
}

// ---------- Comando ----------
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const datos = datosDelPanel();
  if (args.includes("--json")) {
    console.log(JSON.stringify(datos, null, 2));
  } else {
    const destino = path.resolve(valorDe("--salida") || path.join(RAIZ, modo === "claude" ? "panel-claude.html" : "panel.html"));
    fs.writeFileSync(destino, paginaDelPanel(datos));
    const faltan = datos.marcas.reduce((s, m) => s + (m.faltan?.length || 0), 0);
    console.log(`✅ Panel armado: ${destino}${modo === "claude" ? " (para el costado del chat en claude.ai)" : " (se abre con doble clic)"}`);
    console.log(`   ${datos.marcas.length} marca(s) · ${faltan ? `${faltan} cosa(s) para resolver` : "no falta nada"}`);
  }
}
