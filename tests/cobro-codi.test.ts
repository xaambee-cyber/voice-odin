// Xambee Néctar en la llamada: la herramienta `cobrar_codi` solo existe si
// Odin la enciende, y los avisos del banco llegan a la llamada viva correcta.
import test from "node:test";
import assert from "node:assert/strict";
import { construirHerramientas, type ConfigNegocio } from "../src/pipeline/llamada";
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
  assert.deepEqual(Object.keys(props).sort(), ["forma", "tipo"]);
  assert.equal("monto" in props, false, "el modelo no puede mandar un monto");
  assert.match(String(tool!.description), /NUNCA digas que ya pagó/);
  assert.match(String(tool!.description), /\[AVISO DEL SISTEMA\]/);
  assert.match(String(tool!.description), /Nunca pidas NIP/);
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
