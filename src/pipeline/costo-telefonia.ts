/**
 * Tarifa de Twilio para México, en USD por minuto (twilio.com/voice/pricing/mx,
 * comprobada el 29-dic-2026). Se factura por minuto completo.
 *
 * `streaming` es Media Streams: Twilio cobra aparte por pasarnos el audio en vivo, y
 * TODA llamada con IA lo usa. `salidaMovil` es cuando nosotros marcamos (llamada de
 * prueba y "Llamar y cobrar"): cuesta casi cinco veces más que recibir.
 */
export const TARIFA_TWILIO_MX_USD = {
  entrada: 0.01,
  salidaMovil: 0.0473,
  streaming: 0.0044,
} as const;

export function costoTelefoniaTwilioUsd(segundos: number, saliente = false): number {
  const minutos = Math.ceil(Math.max(0, segundos) / 60);
  const linea = saliente ? TARIFA_TWILIO_MX_USD.salidaMovil : TARIFA_TWILIO_MX_USD.entrada;
  return Number((minutos * (linea + TARIFA_TWILIO_MX_USD.streaming)).toFixed(6));
}
