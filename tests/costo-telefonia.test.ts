import test from "node:test";
import assert from "node:assert/strict";
import { costoTelefoniaTwilioUsd } from "../src/pipeline/costo-telefonia";

test("Twilio: recibir cuenta la línea y el audio en vivo, por minuto completo", () => {
  assert.equal(costoTelefoniaTwilioUsd(0), 0);
  assert.equal(costoTelefoniaTwilioUsd(8), 0.0144);
  assert.equal(costoTelefoniaTwilioUsd(60), 0.0144);
  assert.equal(costoTelefoniaTwilioUsd(61), 0.0288);
});

test("Twilio: cuando nosotros marcamos a un celular cuesta más que recibir", () => {
  assert.equal(costoTelefoniaTwilioUsd(60, true), 0.0517);
});
