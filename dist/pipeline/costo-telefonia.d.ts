/**
 * Tarifa de Twilio para México, en USD por minuto (twilio.com/voice/pricing/mx,
 * comprobada el 29-dic-2026). Se factura por minuto completo.
 *
 * `streaming` es Media Streams: Twilio cobra aparte por pasarnos el audio en vivo, y
 * TODA llamada con IA lo usa. `salidaMovil` es cuando nosotros marcamos (llamada de
 * prueba y "Llamar y cobrar"): cuesta casi cinco veces más que recibir.
 */
export declare const TARIFA_TWILIO_MX_USD: {
    readonly entrada: 0.01;
    readonly salidaMovil: 0.0473;
    readonly streaming: 0.0044;
};
export declare function costoTelefoniaTwilioUsd(segundos: number, saliente?: boolean): number;
//# sourceMappingURL=costo-telefonia.d.ts.map