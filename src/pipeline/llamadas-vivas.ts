// Las llamadas que están sonando AHORA en este proceso, por callSid (en Telnyx,
// el call_control_id). Sirve para que Odin le avise algo a una llamada viva
// —"el banco confirmó el pago"— sin colgar ni esperar al siguiente turno.
//
// Un solo proceso atiende todas las llamadas, así que basta un Map en memoria.

export interface LlamadaViva {
  /** `evento` (cobroId + tipo) evita decir dos veces el mismo aviso. */
  inyectarEvento(texto: string, evento?: { cobroId?: string; tipo?: string }): boolean;
}

const vivas = new Map<string, LlamadaViva>();

export function registrarLlamadaViva(callSid: string, llamada: LlamadaViva): void {
  if (callSid) vivas.set(callSid, llamada);
}

export function olvidarLlamadaViva(callSid: string, llamada: LlamadaViva): void {
  if (vivas.get(callSid) === llamada) vivas.delete(callSid);
}

export function llamadaViva(callSid: string): LlamadaViva | null {
  return vivas.get(callSid) ?? null;
}
