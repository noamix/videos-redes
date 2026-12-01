// Carga claves y ajustes en el .env sin mostrarlos. Lo corre el dueño en su terminal: las claves nunca pasan por el chat.
//   npm run cargar-clave -- NOMBRE                    → pide el valor sin mostrarlo (pegalo y Enter)
//   npm run cargar-clave -- NOMBRE --generar          → crea un valor al azar (por ejemplo MOTOR_CLAVE)
//   npm run cargar-clave -- NOMBRE --valor "texto"    → guarda un valor que NO es secreto (por ejemplo PLANILLA_ID)
//   npm run cargar-clave -- NOMBRE --ver              → muestra un valor que NO es secreto
//   npm run cargar-clave -- NOMBRE --borrar           → lo saca del .env (por ejemplo, una clave temporal ya revocada)
//   npm run cargar-clave -- --lista                   → qué nombres tienen valor (sin mostrar los valores)
//   agregá --marca <nombre> para el .env de otra marca (marcas/<nombre>/.env)
// Después de cambiar el .env: reiniciar el motor (systemctl --user restart videos-redes).
import { randomBytes } from "node:crypto";
import path from "node:path";
import { CLAVES_DE_MARCA, COMPARTIBLES, CONFIG, DEL_MOTOR, PRINCIPAL, RAIZ, marcaEnCurso, obtenerMarca } from "./config.mjs";
import { actualizarEnv, esSecreto, leerValores, nombresDeEjemplo, pedirOculto } from "./env.mjs";

const marca = marcaEnCurso();
const args = process.argv.slice(2);
const opcion = (n) => args.includes(n);
const nombre = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--valor");
// Lo del motor (puerto, su clave, el bot, la voz…) es uno solo: va siempre en el .env principal.
const delMotor = marca !== PRINCIPAL && nombre && DEL_MOTOR.has(nombre);
const archivo = delMotor ? obtenerMarca(PRINCIPAL).config.archivoEnv : CONFIG.archivoEnv;

function salir(texto, codigo = 1) {
  console.log(texto);
  process.exit(codigo);
}

// Valores fáciles de confundir: el pedido oculto no deja ver lo que se pegó. El valor nunca se muestra.
const PARECE_TOKEN_DE_BOT = /^\d{5,}:[A-Za-z0-9_-]{25,}$/;
function formaDudosa(clave, texto) {
  if (clave === "TELEGRAM_CHAT_ID") {
    if (PARECE_TOKEN_DE_BOT.test(texto)) {
      return "❌ Eso parece el token del bot, no el número del chat: no lo guardé. El número te lo da el bot cuando le mandás /id (solo dígitos). Si el token quedó a la vista en algún lado (un chat, un documento), cambialo en @BotFather con /revoke.";
    }
    if (!/^-?\d{3,20}$/.test(texto)) {
      return "❌ El número del chat son solo dígitos (en un grupo, con un - adelante): no lo guardé. Mandale /id al bot y copiá el número que te contesta.";
    }
  }
  if (clave === "TELEGRAM_BOT_TOKEN" && !PARECE_TOKEN_DE_BOT.test(texto)) {
    return "❌ Eso no parece el token de un bot (un número, dos puntos y letras, como lo da @BotFather): no lo guardé. Volvé a copiarlo entero.";
  }
  return "";
}

if (opcion("--lista")) {
  const valores = leerValores(archivo);
  const ejemplo = marca === PRINCIPAL ? nombresDeEjemplo(path.join(RAIZ, ".env.example")) : CLAVES_DE_MARCA;
  const todos = [...new Set([...ejemplo, ...Object.keys(valores)])];
  console.log(`Claves y ajustes en ${archivo} (no se muestran los valores):`);
  for (const n of todos) {
    const tiene = String(valores[n] ?? "").trim() !== "";
    console.log(`${tiene ? "✅" : "⚪"} ${n}${esSecreto(n) ? " (secreta)" : ""}`);
  }
  if (marca !== PRINCIPAL) {
    const usa = CONFIG.comparte.map((s) => COMPARTIBLES[s].nombre);
    const aparte = Object.keys(COMPARTIBLES).filter((s) => !CONFIG.comparte.includes(s)).map((s) => COMPARTIBLES[s].nombre);
    console.log(`\nDe la principal usa: ${usa.join(", ") || "nada"} · aparte: ${aparte.join(", ") || "nada"} (COMPARTE)`);
    console.log("Lo que no está acá y es del motor (puerto, su clave, el bot de Telegram, la voz) sale del .env principal.");
  }
  process.exit(0);
}

if (!nombre || !/^[A-Z][A-Z0-9_]*$/.test(nombre)) {
  salir(
    'Uso: npm run cargar-clave -- NOMBRE   (por ejemplo: npm run cargar-clave -- GEMINI_API_KEY)\nOtras opciones: --generar, --valor "…", --ver, --borrar, --lista y --marca <nombre>',
  );
}
if (delMotor) console.log(`ℹ️ ${nombre} es del motor (uno solo para todas las marcas): va en el .env principal, no en el de ${marca}.`);

if (opcion("--borrar")) {
  actualizarEnv(archivo, {}, [nombre]);
  salir(`✅ ${nombre} sacada de ${archivo}`, 0);
}

if (opcion("--ver")) {
  if (esSecreto(nombre)) salir(`${nombre} es secreta: no se muestra. Con --lista ves si tiene valor.`);
  const valor = leerValores(archivo)[nombre];
  salir(valor ? `${nombre}=${valor}` : `${nombre} no tiene valor`, 0);
}

let valor;
if (opcion("--generar")) {
  valor = randomBytes(32).toString("hex");
} else if (opcion("--valor")) {
  if (esSecreto(nombre)) {
    salir(`${nombre} es secreta: no se carga con --valor (quedaría a la vista). Corré: npm run cargar-clave -- ${nombre}${marca === PRINCIPAL ? "" : ` --marca ${marca}`}`);
  }
  valor = String(args[args.indexOf("--valor") + 1] ?? "").trim();
  if (!valor) salir('Falta el valor: npm run cargar-clave -- NOMBRE --valor "texto"');
} else {
  valor = await pedirOculto(`Pegá el valor de ${nombre}${marca === PRINCIPAL || delMotor ? "" : ` (marca ${marca})`} (no se va a ver) y apretá Enter: `);
}
if (!valor) salir("No recibí ningún valor: no cambié nada.");
if (/[\r\n]/.test(valor)) salir("El valor tiene saltos de línea: no lo guardé.");
const dudosa = formaDudosa(nombre, valor);
if (dudosa) salir(dudosa);

actualizarEnv(archivo, { [nombre]: valor }, [], "Cargado con npm run cargar-clave");
const detalle = esSecreto(nombre) || opcion("--generar") ? `(${valor.length} caracteres, no se muestra)` : `= ${valor}`;
console.log(`✅ ${nombre} guardada en ${archivo} ${detalle}`);
console.log("Para que el motor la use: systemctl --user restart videos-redes");
