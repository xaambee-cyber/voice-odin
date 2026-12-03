// Xambee Néctar en la llamada: la herramienta `cobrar_codi` solo existe si
// Odin la enciende, y los avisos del banco llegan a la llamada viva correcta.
import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSystemPrompt,
  construirHerramientas,
  pesosEnVozCentavos,
  textoCobroSinConfirmar,
  textoPagadoVigilante,
  TERMINALES_COBRO,
  VIGILANCIA_COBRO_MS,
  type ConfigNegocio,
} from "../src/pipeline/llamada";
import { firmarSaliente, leerSaliente } from "../src/telnyx/firma";
import { parametrosRelay } from "../src/telnyx/webhook";
import { twimlLlamadaSaliente } from "../src/twilio/twiml";
import { llamadaViva, olvidarLlamadaViva, registrarLlamadaViva } from "../src/pipeline/llamadas-vivas";
import { FUNCIONES_CON_ESPERA, fraseEspera } from "../src/openai/realtime";

function fonda(extra: Partial<ConfigNegocio> = {}): ConfigNegocio {
  return {
    nombreAgente: "Mary",
    personalidad: "amigable",
    nombreNegocio: "Fonda Doña Mary",
    tipoNegocio: "fonda",
    conocimiento: "",
    habilidades: "pedidos",
    habilidadesActivas: { pedidos: true },
    zonaHoraria: "America/Mexico_City",
    horario: "Lunes 08:00–17:00",
    servicios: [],
    ...extra,
  } as ConfigNegocio;
}

test("cobrar_codi existe solo cuando Odin enciende los cobros CoDi", () => {
  const sin = construirHerramientas(fonda(), { silencioso: true }).map((h) => h.name);
  assert.equal(sin.includes("cobrar_codi"), false);
  const con = construirHerramientas(fonda({ cobrosCodi: true }), { silencioso: true });
  const tool = con.find((h) => h.name === "cobrar_codi");
  assert.ok(tool, "la tool se registra");
  const props = (tool!.parameters as { properties: Record<string, unknown> }).properties;
  assert.deepEqual(Object.keys(props).sort(), ["cantidad", "forma", "servicioId", "tipo"]);
  assert.equal("monto" in props, false, "el modelo no puede mandar un monto");
  assert.match(String(tool!.description), /El monto lo pone el sistema/);
  // Las reglas viven en el prompt (un solo lugar), no repetidas en la tool.
  const prompt = buildSystemPrompt(fonda({ cobrosCodi: true }));
  assert.match(prompt, /NUNCA digas que ya pagó/);
  assert.match(prompt, /\[AVISO DEL SISTEMA\]/);
  assert.match(prompt, /nunca le vas a pedir NIP/);
  assert.doesNotMatch(buildSystemPrompt(fonda()), /COBRAR CON CODI/);
});

test("mientras se manda el cobro suena una frase corta, no silencio", () => {
  assert.equal(FUNCIONES_CON_ESPERA.has("cobrar_codi"), true);
  assert.match(fraseEspera("cobrar_codi", {}), /solicitud de cobro/);
  assert.match(fraseEspera("cobrar_codi", { forma: "link" }), /link/);
});

test("los avisos llegan solo a la llamada viva que corresponde", () => {
  const recibidos: string[] = [];
  const llamada = { inyectarEvento: (t: string) => (recibidos.push(t), true) };
  registrarLlamadaViva("CA-1", llamada);
  assert.equal(llamadaViva("CA-2"), null);
  assert.equal(llamadaViva("CA-1")?.inyectarEvento("el banco confirmó"), true);
  assert.deepEqual(recibidos, ["el banco confirmó"]);
  // Otra llamada con el mismo id no borra a la viva por accidente.
  olvidarLlamadaViva("CA-1", { inyectarEvento: () => false });
  assert.ok(llamadaViva("CA-1"));
  olvidarLlamadaViva("CA-1", llamada);
  assert.equal(llamadaViva("CA-1"), null);
});

test("el vigilante pregunta y luego deja ir; nunca da un pago por hecho", () => {
  assert.deepEqual(VIGILANCIA_COBRO_MS, [40_000, 120_000]);
  const primera = textoCobroSinConfirmar(0, "push");
  assert.match(primera, /app de su banco/);
  assert.match(primera, /forma "link"/);
  assert.match(primera, /NO digas que ya pagó/);
  const segunda = textoCobroSinConfirmar(1, "link");
  assert.match(segunda, /link que le llegó por WhatsApp/);
  assert.match(segunda, /No lo retengas/);
  assert.match(textoPagadoVigilante(18500), /185 pesos/);
  assert.equal(pesosEnVozCentavos(100), "1 peso");
  assert.equal(pesosEnVozCentavos(1250), "12 pesos con 50 centavos");
  assert.ok(TERMINALES_COBRO.has("cobro.pagado") && !TERMINALES_COBRO.has("cobro.enviado"));
});

test("la llamada que cobra viaja firmada y no se marca como prueba", () => {
  const ahora = Date.UTC(2026, 11, 3, 18);
  const k = "eyJuIjoiYWJjIn0abcdefghijklmnop.firmaDeOdinXXXXXXXXXXXXXXXX";
  const f = firmarSaliente({ n: "+524612029819", c: "524611234567", k }, ahora, "s");
  assert.deepEqual(leerSaliente(f.pr, f.t, ahora + 1000, "s"), { n: "+524612029819", c: "524611234567", k });
  // Sin `k` sigue siendo la de prueba de siempre.
  const p = firmarSaliente({ n: "+524612029819", c: "524611234567" }, ahora, "s");
  assert.deepEqual(leerSaliente(p.pr, p.t, ahora, "s"), { n: "+524612029819", c: "524611234567" });

  assert.deepEqual(parametrosRelay({ n: "+52", c: "52", k }), { n: "+52", c: "52", f: "", cobro: k });
  const twCobro = twimlLlamadaSaliente({ numeroTwilio: "+52", callerNumber: "52", base: "https://v", cobro: k });
  assert.match(twCobro, /name="cobro"/);
  assert.doesNotMatch(twCobro, /name="prueba"/);
  const twPrueba = twimlLlamadaSaliente({ numeroTwilio: "+52", callerNumber: "52", base: "https://v" });
  assert.match(twPrueba, /name="prueba" value="1"/);
  assert.doesNotMatch(twPrueba, /name="cobro"/);
});

test("al cobrar lo pendiente, el agente confirma con quién habla antes de decir el monto", () => {
  const prompt = buildSystemPrompt(
    fonda({
      cobrosCodi: true,
      llamadaSaliente: {
        proposito: "cobro",
        token: "t",
        pagado: false,
        clienteNombre: "Rosa María",
        concepto: "2 tortas y 1 refresco",
        montoTexto: "ciento quince pesos",
        fecha: "lunes 1 de diciembre",
        entregado: true,
      },
    }),
  );
  assert.match(prompt, /¿hablo con Rosa\?/);
  assert.match(prompt, /NO menciones la cuenta ni el monto/);
  assert.match(prompt, /buzón de voz/);
  assert.match(prompt, /COBRAR CON CODI/);
  // El saludo de siempre no compite con el de la llamada de cobro.
  assert.equal((prompt.match(/SALUDO INICIAL/g) || []).length, 1);
});
