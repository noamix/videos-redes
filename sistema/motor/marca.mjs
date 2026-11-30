// Varias marcas en un mismo sistema: cada una con su catálogo, su estilo, sus cuentas y su planilla.
//   npm run marca -- nueva <nombre>                         → crea marcas/<nombre>/; en una terminal pregunta qué
//                                                             usa de la principal y qué va aparte
//   npm run marca -- nueva <nombre> --comparte telegram,gemini,google,voz
//                                                           → lo mismo sin preguntar (todo, nada o una lista de:
//                                                             buffer, telegram, google, gemini, voz)
//   npm run marca -- nueva <nombre> --nombre "Mi Marca"     → además completa el nombre del negocio
//   npm run marca -- --lista                                → las marcas y cómo está cada una (sin claves)
// Las cuentas de las redes (Instagram, TikTok, YouTube) y la planilla son siempre de cada marca. La crea en pausa:
// no agenda, no genera ni publica nada hasta poner "pausado": false en su negocio.json.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import {
  CARPETA_MARCAS, COMPARTIBLES, PRINCIPAL, RAIZ, conMarca, etiquetaMarca, existeMarca, leerComparte, nombreDeMarcaValido,
  nombresDeMarcas, obtenerMarca,
} from "./config.mjs";
import { actualizarEnv } from "./env.mjs";

const args = process.argv.slice(2);
const valorDe = (opcion) => (args.includes(opcion) ? String(args[args.indexOf(opcion) + 1] ?? "") : null);

function salir(texto, codigo = 1) {
  console.log(texto);
  process.exit(codigo);
}

const leer = (archivo, porDefecto) => {
  try {
    return JSON.parse(fs.readFileSync(archivo, "utf8"));
  } catch {
    return porDefecto;
  }
};
const escribir = (archivo, datos) => fs.writeFileSync(archivo, `${JSON.stringify(datos, null, 2)}\n`);

// Qué implica compartir (o no) cada servicio, para preguntar y para los pasos que siguen.
const PREGUNTAS = {
  buffer:
    "Buffer (TikTok y YouTube): ¿la misma cuenta de Buffer que la principal? El plan gratis tiene 3 canales por cuenta; " +
    "si no entran todos, conviene una cuenta aparte (también gratis).",
  telegram: "Telegram: ¿los videos de esta marca te llegan al mismo chat? (El bot es uno solo; otro chat sirve si los aprueba otra persona.)",
  google: "Google: ¿la misma credencial de Google de n8n? (Su planilla tiene que estar en esa cuenta o compartida con ella.)",
  gemini: "Gemini: ¿la misma clave para los textos? (El cupo gratis se reparte entre las marcas; alcanza para varias.)",
  voz: "Voz en off: ¿la misma voz? (Si no, otra voz grabada o sin voz.)",
};

async function preguntarComparte(principal) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const elegidos = [];
  console.log(`Qué usa esta marca de ${principal} y qué va aparte (Enter = la misma):`);
  for (const [servicio, pregunta] of Object.entries(PREGUNTAS)) {
    const r = (await rl.question(`  ${pregunta} [S/n] `)).trim().toLowerCase();
    if (!["n", "no"].includes(r)) elegidos.push(servicio);
  }
  rl.close();
  return elegidos.length === Object.keys(COMPARTIBLES).length ? "todo" : elegidos.length ? elegidos.join(",") : "nada";
}

// Las líneas son de cada negocio: la marca nueva arranca con la línea genérica.
function lineasNuevas() {
  const comun = leer(path.join(RAIZ, "config", "lineas.json"), {});
  return {
    _ayuda: comun._ayuda || ["Una entrada por cada línea de productos de esta marca (columna 'linea' de su hoja Productos)."],
    default: { nombre: "Productos", etiqueta: "", hashtags: [], reglas: "", beneficios: [], palabras_prohibidas: [] },
  };
}

// Las frases sin IA: las comunes, sin las de líneas ni productos de la principal.
function plantillasNuevas() {
  const comun = leer(obtenerMarca(PRINCIPAL).rutas.plantillasTextos, null);
  if (!comun) return null;
  const ejemplo = comun.lineas?._ejemplo_linea;
  return { ...comun, lineas: ejemplo ? { _ejemplo_linea: ejemplo } : {}, productos: [] };
}

function pasosQueSiguen(id, comparte) {
  const m = ` --marca ${id}`;
  const p = [];
  p.push(`Completá marcas/${id}/negocio.json: nombre, web, qué vende y a quién, cuentas, hora, estilo, colores, WhatsApp y producto_prueba.`);
  p.push(`Planilla propia (copia de planilla/videos-redes.xlsx en Google Sheets) y su ID: npm run cargar-clave -- PLANILLA_ID --valor <id>${m}`);
  p.push(
    `Instagram: npm run ig-conectar --${m}. Con el mismo usuario de Facebook que otra marca, al generar el token dejá marcadas todas las páginas: si desmarcás la de una marca, esa marca deja de publicar.`,
  );
  if (comparte.has("buffer")) {
    p.push(
      `Buffer compartido: conectá ahí su TikTok y su canal, y cargá los nombres de los canales de ESTA marca y de las otras que usan esa cuenta (con dos marcas no se adivina): npm run cargar-clave -- BUFFER_TIKTOK --valor "<canal>"${m} y lo mismo con BUFFER_YOUTUBE. Ojo: el plan gratis tiene 3 canales.`,
    );
  } else {
    p.push(`Buffer aparte: cuenta nueva (gratis) con su TikTok y su canal, y su clave: npm run cargar-clave -- BUFFER_API_KEY${m}. El canal de YouTube: npm run cargar-clave -- BUFFER_YOUTUBE --valor "<canal>"${m}`);
  }
  if (!comparte.has("telegram")) p.push(`Telegram: que la persona que aprueba le mande /id al bot, y cargá ese número: npm run cargar-clave -- TELEGRAM_CHAT_ID --valor <número>${m}`);
  if (comparte.has("google")) p.push("Google: la planilla tiene que estar en la cuenta de Google de la credencial de n8n, o compartida con ella como editor.");
  else p.push(`Google: creá otra credencial de Google Sheets en n8n y cargá su ID: npm run cargar-clave -- N8N_GOOGLE_CRED_ID --valor <id>${m}`);
  if (!comparte.has("gemini")) p.push(`Gemini: su clave con npm run cargar-clave -- GEMINI_API_KEY${m} (sin clave, los textos salen de las plantillas, gratis).`);
  if (!comparte.has("voz")) p.push(`Voz: otra voz grabada (npm run voz-preparar y npm run cargar-clave -- VOZ_NOMBRE --valor <voz>${m}) o sin voz (npm run cargar-clave -- VOZ_MODO --valor no${m}).`);
  p.push(`Reiniciá el motor (systemctl --user restart videos-redes) y revisá: npm run chequeo --${m}`);
  p.push(`Video de prueba: npm run prueba --${m}`);
  p.push(`Flujo de n8n de la marca: npm run n8n -- --importar${m} (corre a los 30 min de cada hora, para no cruzarse con la principal)`);
  p.push(`Con todo bien: "pausado": false en marcas/${id}/negocio.json.`);
  return p;
}

async function nueva() {
  const id = String(args[args.indexOf("nueva") + 1] ?? "").trim().toLowerCase();
  if (!id || id.startsWith("--")) salir("Uso: npm run marca -- nueva <nombre>   (minúsculas, números y guiones; por ejemplo: mitienda)");
  if (id === PRINCIPAL || !nombreDeMarcaValido(id)) {
    salir(`"${id}" no sirve como nombre de marca: minúsculas, números y guiones, hasta 24 (y no "${PRINCIPAL}").`);
  }
  if (existeMarca(id)) salir(`La marca ${id} ya existe (marcas/${id}/). Para ver cómo está: npm run chequeo -- --marca ${id}`);

  const principal = etiquetaMarca(PRINCIPAL);
  let comparte = valorDe("--comparte");
  if (comparte !== null && (!comparte.trim() || comparte.startsWith("--"))) {
    salir("Falta qué comparte después de --comparte: todo, nada o una lista de buffer,telegram,google,gemini,voz.");
  }
  if (comparte === null) {
    if (!process.stdin.isTTY) {
      salir(
        `Falta decir qué usa esta marca de la principal y qué va aparte. Preguntale al dueño y pasalo con --comparte:\n` +
          Object.entries(PREGUNTAS)
            .map(([s, q]) => `  · ${s}: ${q}`)
            .join("\n") +
          `\nEjemplos: --comparte todo · --comparte nada · --comparte telegram,google,gemini,voz`,
      );
    }
    comparte = await preguntarComparte(principal);
  }
  const lista = leerComparte(comparte);
  if (comparte.trim() && !["todo", "todos", "nada", "ninguno"].includes(comparte.trim().toLowerCase())) {
    const malos = comparte.split(/[\s,]+/).filter((x) => x && !(x.toLowerCase() in COMPARTIBLES));
    if (malos.length) salir(`No conozco ${malos.join(", ")}. Se puede compartir: ${Object.keys(COMPARTIBLES).join(", ")} (o todo / nada).`);
  }
  const textoComparte = lista.size === Object.keys(COMPARTIBLES).length ? "todo" : lista.size ? [...lista].join(",") : "nada";

  const carpeta = path.join(CARPETA_MARCAS, id);
  fs.mkdirSync(path.join(carpeta, "fotos"), { recursive: true });
  fs.mkdirSync(path.join(carpeta, "musica"), { recursive: true });
  fs.mkdirSync(path.join(carpeta, "datos"), { recursive: true, mode: 0o700 });
  fs.chmodSync(path.join(carpeta, "datos"), 0o700);

  // negocio.json: el modelo, en pausa, con la zona y la hora de la principal.
  const base = leer(path.join(RAIZ, "config", "negocio.example.json"), {});
  const deLaPrincipal = obtenerMarca(PRINCIPAL).config;
  const negocio = {
    ...base,
    _ayuda: `Datos de la marca ${id}. Sin claves (van en marcas/${id}/.env). Está en pausa hasta que pongas "pausado": false. El motor lo vuelve a leer solo cuando cambia.`,
    nombre: valorDe("--nombre") || "",
    web: "",
    que_vende: "",
    publico: "",
    cuentas: { instagram: "", tiktok: "", youtube: "" },
    zona_horaria: deLaPrincipal.zona,
    hora_publicacion: deLaPrincipal.horaPublicacion,
    pausado: true,
  };
  escribir(path.join(carpeta, "negocio.json"), negocio);
  escribir(path.join(carpeta, "lineas.json"), lineasNuevas());
  const plantillas = plantillasNuevas();
  if (plantillas) escribir(path.join(carpeta, "textos-plantillas.json"), plantillas);

  // .env de la marca (600): por ahora, solo lo que comparte. Las claves las carga el dueño con cargar-clave --marca.
  actualizarEnv(path.join(carpeta, ".env"), { COMPARTE: textoComparte }, [], `Marca ${id}: qué usa de la principal (lo demás va acá, con npm run cargar-clave -- NOMBRE --marca ${id})`);

  const usa = [...lista].map((s) => COMPARTIBLES[s].nombre);
  const aparte = Object.keys(COMPARTIBLES).filter((s) => !lista.has(s)).map((s) => COMPARTIBLES[s].nombre);
  console.log(`✅ Marca ${id} creada en marcas/${id}/ (en pausa)`);
  console.log(`   De ${principal} usa: ${usa.join(", ") || "nada"}`);
  console.log(`   Aparte: ${aparte.join(", ") || "nada"} · y siempre propias: su Instagram, su TikTok, su canal de YouTube y su planilla`);
  console.log("\nLo que sigue:");
  pasosQueSiguen(id, lista).forEach((t, i) => console.log(`${i + 1}. ${t}`));
}

function listar() {
  const marcas = nombresDeMarcas();
  console.log(marcas.length > 1 ? `${marcas.length} marcas en este sistema:\n` : "Hay una sola marca (la principal). Para sumar otra: npm run marca -- nueva <nombre>\n");
  for (const id of marcas) {
    try {
      conMarca(id, () => {
        const c = obtenerMarca(id).config;
        const ig = c.instagram.userId ? `Instagram ${c.instagram.cuenta ? `@${c.instagram.cuenta}` : "conectado"}` : "Instagram sin conectar";
        const buffer = !c.buffer.clave ? "sin Buffer" : id === PRINCIPAL || c.propias.includes("BUFFER_API_KEY") ? "Buffer propio" : "Buffer de la principal";
        const comparte = id === PRINCIPAL ? "" : ` · comparte: ${c.comparte.length === Object.keys(COMPARTIBLES).length ? "todo" : c.comparte.join(", ") || "nada"}`;
        console.log(`• ${id}${id === PRINCIPAL ? " (principal)" : ""}: ${c.marca || "sin nombre"}${c.pausado ? " · EN PAUSA" : ""} · publica a las ${c.horaPublicacion}`);
        console.log(`  ${ig} · ${buffer} · planilla ${c.n8n.planillaId ? "cargada" : "sin cargar"} · n8n a los ${c.n8n.minuto} min${comparte}`);
      });
    } catch (e) {
      console.log(`• ${id}: no se pudo leer (${e.message})`);
    }
  }
}

if (args.includes("nueva")) await nueva();
else if (args.includes("--lista") || !args.length) listar();
else salir("Uso: npm run marca -- nueva <nombre> [--comparte …] [--nombre \"…\"]   ·   npm run marca -- --lista");
