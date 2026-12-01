// Videos que esperan la voz, y el pedido "Hacer ahora" de Telegram.
// La lista sale de lo que manda n8n en cada vuelta (/planificar: los días agendados que todavía no tienen video) y
// se corrige cuando un video sale, se aprueba o queda esperando. Vive en datos/espera-voz.json de cada marca.
// "Hacer ahora" fuerza la voz en la vuelta siguiente de esa marca (la que dispara el pedido), aunque sea fuera de
// VOZ_HORARIO: la memoria se mira igual antes de armar cada video.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { RUTAS, marcaEnCurso } from "./config.mjs";
import { ahoraTexto, fechaLocal } from "./util.mjs";

const archivo = () => path.join(RUTAS.datos, "espera-voz.json");

// ¿Ya hay lista? La arma la primera vuelta de n8n después de instalar.
export const listaArmada = () => existsSync(archivo());

export function leerEspera() {
  try {
    const d = JSON.parse(readFileSync(archivo(), "utf8"));
    return Array.isArray(d.videos) ? d.videos.filter((v) => v && v.fecha) : [];
  } catch {
    return [];
  }
}

function guardar(videos) {
  mkdirSync(path.dirname(archivo()), { recursive: true });
  writeFileSync(archivo(), `${JSON.stringify({ actualizado: ahoraTexto(), videos }, null, 2)}\n`);
}

/** Los que esperan, de hoy en adelante y por fecha. */
export function esperando(hoy = fechaLocal()) {
  return leerEspera()
    .filter((v) => v.fecha >= hoy)
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/**
 * Con lo que mandó n8n: filas = los días agendados que todavía no tienen video ({ fecha, producto }).
 * Se conserva lo anotado de cada uno (motivo y aviso de Telegram); los que ya no están, salen.
 */
export function anotarPendientes(filas) {
  const antes = new Map(leerEspera().map((v) => [v.fecha, v]));
  const videos = filas.map((f) => ({ ...(antes.get(f.fecha) || {}), fecha: f.fecha, producto: f.producto || antes.get(f.fecha)?.producto || "" }));
  guardar(videos);
  return videos;
}

/** Un video que quedó esperando la voz (por memoria, o porque se pidió rehacer fuera del horario). */
export function anotarEspera({ fecha, producto = "", motivo = "" }) {
  const videos = leerEspera();
  const v = videos.find((x) => x.fecha === fecha);
  if (v) Object.assign(v, { producto: producto || v.producto, motivo });
  else videos.push({ fecha, producto, motivo });
  guardar(videos);
  return videos.find((x) => x.fecha === fecha);
}

/** Guarda el mensaje de Telegram que avisó la espera (para sacarle el botón cuando el video salga). */
export function anotarAviso(fecha, aviso) {
  const videos = leerEspera();
  const v = videos.find((x) => x.fecha === fecha);
  if (!v) return;
  Object.assign(v, { aviso, avisado: fechaLocal() });
  guardar(videos);
}

/** El video ya salió (o se aprobó): deja de esperar. Devuelve lo que estaba anotado. */
export function sacarDeEspera(fecha) {
  const videos = leerEspera();
  const v = videos.find((x) => x.fecha === fecha);
  if (v) guardar(videos.filter((x) => x.fecha !== fecha));
  return v || null;
}

// ---------- "Hacer ahora" ----------
// Por marca: hasta cuándo vale el pedido (la vuelta que dispara llega en segundos) y qué videos eligió esa vuelta.
const forzadas = new Map();
const fechasForzadas = new Set();
export const MINUTOS_PEDIDO = 10;

export function forzarVoz(minutos = MINUTOS_PEDIDO) {
  forzadas.set(marcaEnCurso(), Date.now() + minutos * 60000);
}

export function soltarForzado() {
  forzadas.delete(marcaEnCurso());
}

/** ¿Hay un pedido sin usar? (sin gastarlo) */
export function hayForzado() {
  const hasta = forzadas.get(marcaEnCurso());
  return Boolean(hasta && hasta > Date.now());
}

/** La vuelta de /planificar usa el pedido: vale una sola vez. */
export function tomarForzado() {
  const ok = hayForzado();
  forzadas.delete(marcaEnCurso());
  return ok;
}

export function marcarFechasForzadas(fechas) {
  for (const f of fechas) fechasForzadas.add(`${marcaEnCurso()}|${f}`);
}

/** ¿Este video lo eligió una vuelta de "Hacer ahora"? (vale una vez) */
export function tomarFechaForzada(fecha) {
  const clave = `${marcaEnCurso()}|${fecha}`;
  const ok = fechasForzadas.has(clave);
  fechasForzadas.delete(clave);
  return ok;
}
