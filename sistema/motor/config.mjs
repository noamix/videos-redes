// Configuración del motor.
//  · .env (permisos 600): las claves y los ajustes técnicos. Después de cambiarlo, reiniciar el motor.
//  · config/negocio.json: los datos del negocio (marca, web, hora, estilo, colores, WhatsApp, pausa…).
//    Se vuelve a leer solo cuando cambia: no hace falta reiniciar el motor.
//
// Varias marcas: la carpeta del sistema es la marca "principal". Cada marca más va en marcas/<nombre>/, con
// su negocio.json y su .env (permisos 600) con lo que es de esa marca: su Instagram, sus canales de Buffer, su
// planilla y lo que quiera cambiar (por ejemplo, otra clave de Buffer u otro chat de Telegram). Si quiere,
// también su lineas.json, textos-plantillas.json, musica/ y fotos/. El motor, el bot de Telegram, n8n, la voz
// y la cola de videos son uno solo para todas.
//
// CONFIG y RUTAS son siempre los de la marca en curso: la de cada pedido de n8n (encabezado x-motor-marca)
// o, en los comandos, la de --marca <nombre> (sin eso, la principal).
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { fileURLToPath } from "node:url";

// Redes sin IPv6: cuando un servidor tiene IPv4 e IPv6, Node le da solo 250 ms a cada intento de conexión. Si el
// primero tarda un poco más (pasó con Telegram), corta, prueba el otro y falla con ETIMEDOUT. Con 1 s anda. Va acá
// para que lo tengan también los comandos sueltos (chequeo, prueba, ig-probar), no solo el servicio.
try {
  net.setDefaultAutoSelectFamilyAttemptTimeout(1000);
} catch {
  // Node muy viejo: no tiene esta opción
}

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Estilos del video: cada uno es una plantilla de HyperFrames. "amarillo" es el nombre viejo de "cajas".
export const ESTILOS = { cajas: "plantilla-cajas", amarillo: "plantilla-cajas", clasico: "plantilla" };
export const ARCHIVO_NEGOCIO = process.env.VIDEOS_NEGOCIO || path.join(RAIZ, "config", "negocio.json");

// ---------- Marcas ----------
export const PRINCIPAL = "principal";
export const CARPETA_MARCAS = process.env.VIDEOS_MARCAS || path.join(RAIZ, "marcas");
// El nombre de una marca va en carpetas, en el flujo de n8n y en los botones de Telegram: minúsculas, números
// y guiones, hasta 24.
export const NOMBRE_MARCA = /^[a-z0-9][a-z0-9-]{0,23}$/;
export const nombreDeMarcaValido = (s) => NOMBRE_MARCA.test(String(s || "")) && s !== PRINCIPAL;

// Lo que es de cada marca no pasa del .env principal a las otras: si a una marca le falta lo suyo, esa parte
// queda sin configurar. Así nunca publica en el Instagram, el TikTok, el canal o la planilla de otra marca.
export const PROPIAS_DE_CADA_MARCA = new Set([
  "IG_USER_ID", "IG_TOKEN", "IG_TOKEN_USUARIO", "IG_CUENTA",
  "BUFFER_TIKTOK", "BUFFER_YOUTUBE",
  "PLANILLA_ID", "N8N_WEBHOOK_RESPUESTAS", "N8N_MINUTO",
  "WP_URL", "WP_USUARIO", "WP_CLAVE_APLICACION",
  "CARPETA_SALIDA", "CARPETA_DATOS",
  // Nombres viejos de los datos del negocio (ahora van en negocio.json).
  "MARCA", "WEB_URL", "WEB_TEXTO", "WHATSAPP", "LOGO_ARCHIVO", "ESTILO_VIDEO", "HORA_PUBLICACION",
  "DIAS_ADELANTE", "MAX_POR_CORRIDA", "ROTACION",
]);
// Del motor, que es uno solo: valen siempre los del .env principal (en el .env de una marca no cambian nada).
export const DEL_MOTOR = new Set([
  "MOTOR_PUERTO", "MOTOR_HOST", "MOTOR_CLAVE", "MOTOR_URL_PARA_N8N",
  "TELEGRAM_BOT_TOKEN", "TELEGRAM_API_BASE", "N8N_API_KEY",
  "CARPETA_TRABAJOS", "HYPERFRAMES_BROWSER_PATH", "RENDER_CALIDAD", "RENDER_TIMEOUT_MIN",
  "VOZ_COMANDO", "VOZ_HORARIO", "VOZ_MEMORIA_MIN_MB", "VOZ_TOPE_MEMORIA", "VOZ_TOPE_SWAP",
  "VOZ_CERRAR_CHROME", "VOZ_INACTIVO_MIN", "VOZ_TIMEOUT_MIN", "VOZ_URGENTE_DIAS",
]);
// Lo que una marca puede usar de la principal o tener aparte. Lo elige el dueño al crearla (npm run marca -- nueva
// pregunta) y queda en COMPARTE, en el .env de la marca: lo que no comparte, no se hereda.
export const COMPARTIBLES = {
  buffer: { nombre: "Buffer (TikTok y YouTube)", claves: ["BUFFER_API_KEY"] },
  telegram: { nombre: "el chat de Telegram", claves: ["TELEGRAM_CHAT_ID", "TELEGRAM_SILENCIO"] },
  google: { nombre: "la credencial de Google de n8n", claves: ["N8N_GOOGLE_CRED_ID", "N8N_GOOGLE_CRED_NOMBRE"] },
  gemini: { nombre: "la clave de Gemini", claves: ["GEMINI_API_KEY", "GEMINI_MODELO", "GEMINI_RESPALDO", "TEXTOS_MODO", "ANTHROPIC_API_KEY", "CLAUDE_MODELO"] },
  voz: { nombre: "la voz en off", claves: ["VOZ_NOMBRE", "VOZ_MODO", "VOZ_AVISO"] },
};
/** "buffer,telegram" · "todo" · "nada" → Set con los servicios. Vacío = todo (marcas armadas a mano). */
export function leerComparte(valor) {
  const t = String(valor ?? "").trim().toLowerCase();
  if (!t || t === "todo" || t === "todos") return new Set(Object.keys(COMPARTIBLES));
  if (t === "nada" || t === "ninguno") return new Set();
  return new Set(t.split(/[\s,]+/).filter((x) => x in COMPARTIBLES));
}

// Lo que tiene sentido en el .env de una marca (para npm run cargar-clave -- --lista --marca <nombre>).
export const CLAVES_DE_MARCA = [
  "COMPARTE", "PLANILLA_ID", "IG_CUENTA", "IG_USER_ID", "IG_TOKEN", "BUFFER_API_KEY", "BUFFER_TIKTOK", "BUFFER_YOUTUBE",
  "BUFFER_REDES", "BUFFER_YOUTUBE_CATEGORIA", "TELEGRAM_CHAT_ID", "TELEGRAM_SILENCIO", "N8N_GOOGLE_CRED_ID", "N8N_MINUTO",
  "N8N_WEBHOOK_RESPUESTAS", "GEMINI_API_KEY", "TEXTOS_MODO", "VOZ_MODO", "VOZ_NOMBRE", "WP_URL", "WP_USUARIO",
  "WP_CLAVE_APLICACION",
];

function leerEnv(archivo) {
  const salida = {};
  if (!fs.existsSync(archivo)) return salida;
  for (const linea of fs.readFileSync(archivo, "utf8").split(/\r?\n/)) {
    const l = linea.trim();
    if (!l || l.startsWith("#")) continue;
    const i = l.indexOf("=");
    if (i < 1) continue;
    const clave = l.slice(0, i).trim();
    let valor = l.slice(i + 1).trim();
    if ((valor.startsWith('"') && valor.endsWith('"')) || (valor.startsWith("'") && valor.endsWith("'"))) {
      valor = valor.slice(1, -1);
    }
    salida[clave] = valor;
  }
  return salida;
}

function leerJson(archivo, porDefecto) {
  try {
    return JSON.parse(fs.readFileSync(archivo, "utf8"));
  } catch {
    return porDefecto;
  }
}

const ARCHIVO_ENV_PRINCIPAL = process.env.VIDEOS_ENV || path.join(RAIZ, ".env");
const ENV_PRINCIPAL = leerEnv(ARCHIVO_ENV_PRINCIPAL);

/**
 * Las variables de una marca: las del .env principal, menos las propias de cada marca y las de los servicios que
 * no comparte, y encima las suyas (menos las del motor, que son siempre las de la principal).
 */
function entornoDe(id, envMarca) {
  const base = { ...ENV_PRINCIPAL, ...process.env };
  if (id === PRINCIPAL) return { env: base, comparte: [] };
  const comparte = leerComparte(envMarca.COMPARTE);
  const noSeHereda = new Set(PROPIAS_DE_CADA_MARCA);
  for (const [servicio, { claves }] of Object.entries(COMPARTIBLES)) if (!comparte.has(servicio)) for (const k of claves) noSeHereda.add(k);
  const env = Object.fromEntries(Object.entries(base).filter(([k]) => !noSeHereda.has(k)));
  for (const [k, valor] of Object.entries(envMarca)) if (!DEL_MOTOR.has(k)) env[k] = valor;
  return { env, comparte: [...comparte] };
}

const SONIDOS = /\.(mp3|m4a|aac|wav|ogg)$/i;
const tieneSonidos = (carpeta) => {
  try {
    return fs.readdirSync(carpeta).some((n) => SONIDOS.test(n));
  } catch {
    return false;
  }
};

/** Arma la configuración de una marca, con la misma forma para todas. */
function armarMarca(id) {
  const esPrincipal = id === PRINCIPAL;
  const carpeta = esPrincipal ? RAIZ : path.join(CARPETA_MARCAS, id);
  const archivoEnv = esPrincipal ? ARCHIVO_ENV_PRINCIPAL : path.join(carpeta, ".env");
  const envPropio = esPrincipal ? {} : leerEnv(archivoEnv);
  const { env, comparte } = entornoDe(id, envPropio);
  const v = (clave, porDefecto = "") => {
    const x = env[clave];
    return x === undefined || x === null || String(x).trim() === "" ? porDefecto : String(x).trim();
  };
  const si = (clave, porDefecto) => {
    const x = v(clave, porDefecto ? "si" : "no").toLowerCase();
    return ["si", "sí", "s", "true", "1", "yes"].includes(x);
  };
  const principal = esPrincipal ? null : obtenerMarca(PRINCIPAL);

  // Instagram: si no se aclara IG_API_BASE, un token de Facebook (EAA…) va por graph.facebook.com.
  const igBase = v("IG_API_BASE", v("IG_TOKEN").startsWith("EAA") ? "https://graph.facebook.com" : "https://graph.instagram.com").replace(/\/+$/, "");
  const datos = v("CARPETA_DATOS", path.join(carpeta, "datos"));
  // El webhook de las respuestas de Telegram: cada marca tiene el suyo en el mismo n8n.
  const webhookPrincipal = esPrincipal ? "" : principal.config.n8nWebhook;
  const webhookPorDefecto = esPrincipal
    ? "http://127.0.0.1:5678/webhook/videos-redes-respuesta"
    : `${new URL(webhookPrincipal).origin}/webhook/videos-redes-respuesta-${id}`;

  const rutas = {
    raiz: RAIZ,
    // La carpeta de la marca (en la principal, la del sistema): ahí se buscan su logo y sus fotos.
    carpeta,
    plantilla: path.join(RAIZ, ESTILOS.cajas),
    salida: v("CARPETA_SALIDA", path.join(carpeta, "salida")),
    trabajos: esPrincipal ? v("CARPETA_TRABAJOS", path.join(RAIZ, "trabajos")) : principal.rutas.trabajos,
    datos,
    cache: path.join(datos, "cache"),
    musica: path.join(RAIZ, "musica"),
    fotos: path.join(carpeta, "fotos"),
    prompts: path.join(RAIZ, "prompts"),
    lineas: path.join(esPrincipal ? path.join(RAIZ, "config") : carpeta, "lineas.json"),
    plantillasTextos: path.join(RAIZ, "config", "textos-plantillas.json"),
    hyperframes: path.join(RAIZ, "node_modules", "hyperframes", "bin", "hyperframes.mjs"),
    gsap: path.join(RAIZ, "node_modules", "gsap", "dist", "gsap.min.js"),
  };
  if (!esPrincipal) {
    // Música y frases sin IA: las de la marca si tiene las suyas; si no, las comunes. (Las líneas no: son de
    // cada negocio, y una marca sin lineas.json usa la línea genérica.) Se pueden pisar, como en las pruebas.
    const propia = (nombre, deLaPrincipal, sirve) => {
      let pisada = null;
      return {
        enumerable: true,
        configurable: true,
        get: () => pisada ?? (sirve(path.join(carpeta, nombre)) ? path.join(carpeta, nombre) : deLaPrincipal()),
        set: (x) => {
          pisada = x;
        },
      };
    };
    Object.defineProperty(rutas, "musica", propia("musica", () => principal.rutas.musica, tieneSonidos));
    Object.defineProperty(rutas, "plantillasTextos", propia("textos-plantillas.json", () => principal.rutas.plantillasTextos, fs.existsSync));
  }

  const config = {
    marcaId: id,
    // Los servicios que la marca usa de la principal (COMPARTE) y los nombres que tiene en su propio .env.
    comparte,
    propias: Object.keys(envPropio).filter((k) => String(envPropio[k] ?? "").trim() !== ""),
    archivoEnv,
    archivoNegocio: esPrincipal ? ARCHIVO_NEGOCIO : path.join(carpeta, "negocio.json"),
    puerto: Number(v("MOTOR_PUERTO", "8099")),
    host: v("MOTOR_HOST", "127.0.0.1"),
    clave: v("MOTOR_CLAVE"),
    diasGuardar: Number(v("DIAS_GUARDAR", "60")),
    // Los datos del negocio los completa aplicarNegocio() con negocio.json.
    estilo: "cajas",
    marca: "",
    web: "",
    webUrl: "",
    queVende: "",
    publico: "",
    whatsapp: "",
    logo: "",
    colores: { principal: "", oscuro: "" },
    zona: "America/Argentina/Buenos_Aires",
    horaPublicacion: "19:00",
    diasAdelante: 7,
    maxPorCorrida: 2,
    rotacion: [],
    reglasTextos: "",
    palabrasProhibidas: [],
    productoPrueba: null,
    pausado: false,
    errorNegocio: "",
    // Quién escribe los textos: auto (Gemini si hay clave; si no, plantillas) | gemini | claude | plantillas
    textos: {
      modo: v("TEXTOS_MODO", "auto").toLowerCase(),
    },
    gemini: {
      key: v("GEMINI_API_KEY"),
      modelo: v("GEMINI_MODELO", "gemini-3.5-flash"),
      // Modelos de reserva si el configurado está saturado o sin cupo (vacío = los de motor/textos.mjs).
      respaldo: v("GEMINI_RESPALDO", "").split(",").map((s) => s.trim()).filter(Boolean),
      base: v("GEMINI_API_BASE", "https://generativelanguage.googleapis.com").replace(/\/+$/, ""),
    },
    // Opcional y pago: el sistema no lo usa salvo que se cargue ANTHROPIC_API_KEY.
    claude: {
      key: v("ANTHROPIC_API_KEY"),
      modelo: v("CLAUDE_MODELO", "claude-sonnet-5-5"),
      base: v("ANTHROPIC_API_BASE", "https://api.anthropic.com"),
    },
    telegram: {
      token: v("TELEGRAM_BOT_TOKEN"),
      chat: v("TELEGRAM_CHAT_ID"),
      base: v("TELEGRAM_API_BASE", "https://api.telegram.org"),
      // Horas en que los mensajes llegan sin sonido ("23-7" = de 23:00 a 7:59). Vacío = siempre con sonido.
      silencio: v("TELEGRAM_SILENCIO", "23-7"),
    },
    // Voz en off (sistema/voz: VoxCPM2 completa o liviana). Los valores de memoria y horario los deja el instalador
    // de la voz según la máquina (npm run voz-instalar). Ver README, "Voz en off".
    voz: {
      // auto = con voz si VOZ_COMANDO está cargado · no = videos sin voz
      modo: v("VOZ_MODO", "auto").toLowerCase(),
      comando: v("VOZ_COMANDO"),
      nombre: v("VOZ_NOMBRE", "mi-voz"),
      // Memoria disponible que hace falta antes de llamar al comando (liviana: unos 5 GB; completa en procesador: 11).
      memoriaMinMb: Number(v("VOZ_MEMORIA_MIN_MB", "5000")),
      // Tope de memoria del comando (systemd-run): si se pasa, el sistema corta solo la voz, nunca n8n ni el motor.
      tope: v("VOZ_TOPE_MEMORIA", "6G"),
      topeSwap: v("VOZ_TOPE_SWAP", "1G"),
      // Horas en que se arma la voz ("1-6" = de 1:00 a 6:59). Vacío = a cualquier hora. Fuera del horario solo se
      // generan los videos urgentes; el resto espera.
      horario: v("VOZ_HORARIO", ""),
      // Dentro del horario, si falta memoria y la compu está sin usar, el motor cierra el navegador en forma ordenada.
      cerrarChrome: si("VOZ_CERRAR_CHROME", false),
      inactivoMin: Number(v("VOZ_INACTIVO_MIN", "30")),
      // Tope de tiempo del comando de voz. Con 12 min, el video entero entra en los 30 min que n8n le espera al motor.
      timeoutMin: Number(v("VOZ_TIMEOUT_MIN", "12")),
      // Urgente = el video es para hoy (o para dentro de estos días): sale aunque no haya memoria para la voz.
      urgenteDias: Number(v("VOZ_URGENTE_DIAS", "0")),
      aviso: v("VOZ_AVISO", "Voz generada con IA"),
      // Si una frase no entra en su pantalla, se acelera hasta este punto (1.2 = 20 % más rápido).
      tempoMax: Number(v("VOZ_TEMPO_MAX", "1.2")),
    },
    n8nWebhook: v("N8N_WEBHOOK_RESPUESTAS", webhookPorDefecto),
    // Solo para armar el flujo de n8n (npm run n8n)
    n8n: {
      planillaId: v("PLANILLA_ID"),
      motorUrl: v("MOTOR_URL_PARA_N8N"),
      credId: v("N8N_GOOGLE_CRED_ID"),
      credNombre: v("N8N_GOOGLE_CRED_NOMBRE", "Google Sheets account"),
      // Solo para npm run n8n -- --importar: clave de la API de n8n (se crea para la tarea y se revoca al terminar).
      apiKey: v("N8N_API_KEY"),
      // Minuto de cada hora en que corre el flujo de la marca: corrido entre marcas, para que no se crucen.
      minuto: Math.min(59, Math.max(0, Number(v("N8N_MINUTO", esPrincipal ? "0" : "30")) || 0)),
    },
    // Instagram tiene dos caminos y el motor elige solo según el token:
    //  - "facebook" (token EAA…, el de las apps nuevas de Meta): graph.facebook.com con el token de la página
    //    vinculada. El video se sube directo a Meta, sin WordPress.
    //  - "instagram" (token IG…, apps viejas): graph.instagram.com; necesita WordPress para la URL pública.
    instagram: {
      userId: v("IG_USER_ID"),
      token: v("IG_TOKEN"),
      version: v("IG_API_VERSION", "v25.0"),
      base: igBase,
      via: v("IG_VIA", /graph\.facebook\.com/i.test(igBase) ? "facebook" : "instagram").toLowerCase() === "facebook" ? "facebook" : "instagram",
      rupload: v("IG_RUPLOAD_BASE", "https://rupload.facebook.com").replace(/\/+$/, ""),
      cuenta: v("IG_CUENTA").replace(/^@/, ""),
    },
    // TikTok y YouTube Shorts por Buffer (plan gratis): publican el mismo video que salió en Instagram.
    buffer: {
      clave: v("BUFFER_API_KEY"),
      url: v("BUFFER_API_URL", "https://api.buffer.com").replace(/\/+$/, ""),
      // Redes a usar (por defecto, todas las conectadas en Buffer): "tiktok,youtube"
      redes: v("BUFFER_REDES").toLowerCase().split(/[\s,]+/).filter(Boolean),
      // id o nombre de la cuenta en Buffer, si hubiera más de una de la misma red
      canales: { tiktok: v("BUFFER_TIKTOK"), youtube: v("BUFFER_YOUTUBE") },
      categoriaYoutube: v("BUFFER_YOUTUBE_CATEGORIA", "22"), // 22 = Gente y blogs
    },
    wordpress: {
      url: v("WP_URL").replace(/\/+$/, ""),
      usuario: v("WP_USUARIO"),
      clave: v("WP_CLAVE_APLICACION"),
      borrarDespues: si("WP_BORRAR_DESPUES", true),
    },
    render: {
      calidad: v("RENDER_CALIDAD", "looks"),
      navegador: v("HYPERFRAMES_BROWSER_PATH"),
      timeoutMin: Number(v("RENDER_TIMEOUT_MIN", "12")),
    },
  };
  return { id, esPrincipal, carpeta, config, rutas, v, fechaNegocio: null };
}

// ---------- Datos del negocio (negocio.json) ----------

const texto = (x) => (x === undefined || x === null ? "" : String(x).trim());
const lista = (x) =>
  (Array.isArray(x) ? x : String(x ?? "").split(","))
    .map((s) => String(s ?? "").trim())
    .filter(Boolean);
const esSi = (x) => x === true || ["si", "sí", "s", "true", "1", "yes"].includes(texto(x).toLowerCase());
const hora = (h) => {
  const m = texto(h).match(/^(\d{1,2})(?::(\d{2}))?/);
  return m ? `${m[1].padStart(2, "0")}:${m[2] || "00"}` : "19:00";
};
const color = (x) => (/^#[0-9a-f]{3,8}$/i.test(texto(x)) ? texto(x) : "");

// "https://www.mitienda.com.ar/tienda/" → "mitienda.com.ar"
export function webParaMostrar(url) {
  const t = texto(url);
  if (!t) return "";
  try {
    return new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`).hostname.replace(/^www\./i, "");
  } catch {
    return t.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/.*$/, "");
  }
}

function leerNegocio(archivo) {
  if (!fs.existsSync(archivo)) return { datos: {}, error: "" };
  try {
    const datos = JSON.parse(fs.readFileSync(archivo, "utf8"));
    if (!datos || typeof datos !== "object" || Array.isArray(datos)) return { datos: {}, error: "no es un objeto JSON" };
    return { datos, error: "" };
  } catch (e) {
    return { datos: {}, error: e.message };
  }
}

function aplicarNegocio(m) {
  const C = m.config;
  const R = m.rutas;
  const { datos: n, error } = leerNegocio(C.archivoNegocio);
  // Cada dato sale de negocio.json; si no está, del .env (nombres de las versiones anteriores, solo en la
  // principal); si no, el valor por defecto.
  const de = (clave, varEnv, porDefecto = "") => (texto(n[clave]) !== "" ? n[clave] : m.v(varEnv, porDefecto));
  const estilo = texto(de("estilo", "ESTILO_VIDEO", "cajas")).toLowerCase();
  C.estilo = ESTILOS[estilo] ? (estilo === "amarillo" ? "cajas" : estilo) : "cajas";
  R.plantilla = path.join(RAIZ, ESTILOS[C.estilo]);
  C.marca = texto(de("nombre", "MARCA"));
  C.webUrl = texto(de("web", "WEB_URL"));
  C.web = texto(n.web_texto) || m.v("WEB_TEXTO") || webParaMostrar(C.webUrl);
  C.queVende = texto(n.que_vende);
  C.publico = texto(n.publico);
  C.whatsapp = texto(de("whatsapp", "WHATSAPP"));
  C.logo = texto(de("logo", "LOGO_ARCHIVO"));
  C.colores = { principal: color(n.colores?.principal), oscuro: color(n.colores?.oscuro) };
  // Una marca sin zona horaria usa la de la principal (el dueño suele ser el mismo).
  const zonaPorDefecto = m.esPrincipal ? "America/Argentina/Buenos_Aires" : obtenerMarca(PRINCIPAL).config.zona;
  C.zona = texto(de("zona_horaria", "ZONA_HORARIA", zonaPorDefecto));
  C.horaPublicacion = hora(de("hora_publicacion", "HORA_PUBLICACION", "19:00"));
  C.diasAdelante = Math.max(0, Number(de("dias_adelante", "DIAS_ADELANTE", "7")) || 0);
  C.maxPorCorrida = Math.max(0, Number(de("max_por_corrida", "MAX_POR_CORRIDA", "2")) || 0);
  C.rotacion = lista(n.rotacion ?? m.v("ROTACION"));
  C.reglasTextos = texto(n.reglas_textos);
  C.palabrasProhibidas = lista(n.palabras_prohibidas);
  C.productoPrueba = n.producto_prueba && typeof n.producto_prueba === "object" ? n.producto_prueba : null;
  C.pausado = esSi(n.pausado);
  C.instagram.cuenta = (m.v("IG_CUENTA") || texto(n.cuentas?.instagram)).replace(/^@/, "");
  C.errorNegocio = error;
}

/** Vuelve a leer el negocio.json de la marca si cambió. Devuelve true si lo leyó. */
function refrescar(m) {
  let fecha = 0;
  try {
    fecha = fs.statSync(m.config.archivoNegocio).mtimeMs;
  } catch {}
  if (fecha === m.fechaNegocio) return false;
  m.fechaNegocio = fecha;
  aplicarNegocio(m);
  return true;
}

// ---------- Registro de marcas y marca en curso ----------

const marcas = new Map();
const contexto = new AsyncLocalStorage();
let marcaPorDefecto = PRINCIPAL;

/** ¿Existe la marca? La principal siempre; las otras, si tienen marcas/<nombre>/negocio.json. */
export function existeMarca(id) {
  if (id === PRINCIPAL) return true;
  return nombreDeMarcaValido(id) && fs.existsSync(path.join(CARPETA_MARCAS, id, "negocio.json"));
}

/** Los nombres de todas las marcas: la principal primero y después las de marcas/, en orden. */
export function nombresDeMarcas() {
  let otras = [];
  try {
    otras = fs
      .readdirSync(CARPETA_MARCAS, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existeMarca(d.name))
      .map((d) => d.name)
      .sort();
  } catch {}
  return [PRINCIPAL, ...otras];
}

export const hayVariasMarcas = () => nombresDeMarcas().length > 1;

/** La marca con ese nombre (la arma la primera vez; el .env se lee una sola vez: después de cambiarlo, reiniciar). */
export function obtenerMarca(id = PRINCIPAL) {
  let m = marcas.get(id);
  if (!m) {
    if (!existeMarca(id)) throw new Error(`No existe la marca "${id}" (falta marcas/${id}/negocio.json)`);
    m = armarMarca(id);
    marcas.set(id, m);
    refrescar(m);
  }
  return m;
}

/** El nombre de la marca en curso. */
export const marcaEnCurso = () => contexto.getStore() ?? marcaPorDefecto;
const marcaActual = () => obtenerMarca(marcaEnCurso());

/** Corre fn con esa marca como la marca en curso (también en todo lo que espere adentro). */
export function conMarca(id, fn) {
  obtenerMarca(id);
  return contexto.run(id, fn);
}

/** Para los mensajes con comandos: " --marca mitienda" (nada en la principal). */
export const sufijoMarca = (id = marcaEnCurso()) => (id === PRINCIPAL ? "" : ` --marca ${id}`);

/** Cómo se nombra la marca en los mensajes: su nombre del negocio o, si no tiene, el de la carpeta. */
export const etiquetaMarca = (id = marcaEnCurso()) => obtenerMarca(id).config.marca || id;

/** Dónde está el negocio.json de la marca, para los mensajes: "config/negocio.json" o "marcas/mitienda/negocio.json". */
export const negocioTexto = (id = marcaEnCurso()) => (id === PRINCIPAL ? "config/negocio.json" : `marcas/${id}/negocio.json`);

// CONFIG y RUTAS: los de la marca en curso.
function delegar(parte) {
  const objetivo = () => marcaActual()[parte];
  return new Proxy(
    {},
    {
      get: (_, k) => Reflect.get(objetivo(), k),
      set: (_, k, valor) => Reflect.set(objetivo(), k, valor),
      has: (_, k) => Reflect.has(objetivo(), k),
      deleteProperty: (_, k) => Reflect.deleteProperty(objetivo(), k),
      ownKeys: () => Reflect.ownKeys(objetivo()),
      getOwnPropertyDescriptor: (_, k) => {
        const d = Reflect.getOwnPropertyDescriptor(objetivo(), k);
        return d ? { ...d, configurable: true } : undefined;
      },
    },
  );
}
export const CONFIG = delegar("config");
export const RUTAS = delegar("rutas");

/** Vuelve a leer el negocio.json de la marca en curso si cambió. Devuelve true si lo leyó. */
export function refrescarNegocio() {
  return refrescar(marcaActual());
}

obtenerMarca(PRINCIPAL);

// En los comandos, --marca <nombre> (o VIDEOS_MARCA) elige la marca. Se saca de los argumentos para que cada
// comando lea los suyos como siempre.
function marcaDeLosArgumentos() {
  const a = process.argv;
  for (let i = 2; i < a.length; i++) {
    if (a[i] === "--marca") {
      const id = a[i + 1] ?? "";
      if (!id || id.startsWith("--")) {
        console.log("❌ Falta el nombre de la marca después de --marca (por ejemplo: --marca mitienda). Para ver cuáles hay: npm run marca -- --lista");
        process.exit(1);
      }
      a.splice(i, 2);
      return id;
    }
    if (a[i].startsWith("--marca=")) {
      const id = a[i].slice("--marca=".length);
      a.splice(i, 1);
      return id;
    }
  }
  return process.env.VIDEOS_MARCA || "";
}
const pedida = marcaDeLosArgumentos().trim().toLowerCase();
if (pedida && pedida !== PRINCIPAL) {
  if (!existeMarca(pedida)) {
    const hay = nombresDeMarcas().join(", ");
    console.log(`❌ No existe la marca "${pedida}" (falta marcas/${pedida}/negocio.json). Hay: ${hay}. Para crearla: npm run marca -- nueva ${pedida}`);
    process.exit(1);
  }
  marcaPorDefecto = pedida;
}

export function lineas() {
  return leerJson(RUTAS.lineas, {});
}

export function datosDeLinea(clave) {
  const todas = lineas();
  return todas[clave] || todas.default || {};
}

export const VERSION = leerJson(path.join(RAIZ, "package.json"), {}).version || "0.0.0";
