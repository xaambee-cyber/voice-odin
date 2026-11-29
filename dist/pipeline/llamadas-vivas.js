"use strict";
// Las llamadas que están sonando AHORA en este proceso, por callSid (en Telnyx,
// el call_control_id). Sirve para que Odin le avise algo a una llamada viva
// —"el banco confirmó el pago"— sin colgar ni esperar al siguiente turno.
//
// Un solo proceso atiende todas las llamadas, así que basta un Map en memoria.
Object.defineProperty(exports, "__esModule", { value: true });
exports.registrarLlamadaViva = registrarLlamadaViva;
exports.olvidarLlamadaViva = olvidarLlamadaViva;
exports.llamadaViva = llamadaViva;
const vivas = new Map();
function registrarLlamadaViva(callSid, llamada) {
    if (callSid)
        vivas.set(callSid, llamada);
}
function olvidarLlamadaViva(callSid, llamada) {
    if (vivas.get(callSid) === llamada)
        vivas.delete(callSid);
}
function llamadaViva(callSid) {
    return vivas.get(callSid) ?? null;
}
//# sourceMappingURL=llamadas-vivas.js.map