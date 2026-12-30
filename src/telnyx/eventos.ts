// ═══════════════════════════════════════════════════════════════════════════
// Piezas PURAS del canal Telnyx (sin red, sin estado): se prueban solas en
// tests/telnyx.test.ts.
//
// Telnyx no habla TwiML aquí: usamos su Call Control (la API nativa). Cada
// llamada manda avisos JSON firmados a /telnyx/webhook y nosotros respondemos
// con comandos (answer, hangup, transfer...). Lo que Twilio nos daba como
// parámetros del <Stream> (número, quién llama, desde qué sucursal se desvió)
// viaja aquí dentro de `client_state`: un base64 que Telnyx nos devuelve en
// cada aviso siguiente y en el mensaje "start" del WebSocket.
// ═══════════════════════════════════════════════════════════════════════════

/** Lo que guardamos en `client_state`. Claves cortas: Telnyx limita el tamaño. */
export type EstadoTelnyx =
  /** Llamada entrante contestada por la IA. */
  | { k: "in"; n: string; c: string; f: string }
  /** Pierna saliente de una transferencia a humano. `a` = call_control_id del cliente. */
  | { k: "tr"; a: string; nid: string }
  /** Despedida: al terminar de hablar, colgar. */
  | { k: "colgar" };

export function codificarEstado(estado: EstadoTelnyx): string {
  return Buffer.from(JSON.stringify(estado), "utf8").toString("base64");
}

export function decodificarEstado(b64: unknown): EstadoTelnyx | null {
  if (typeof b64 !== "string" || !b64) return null;
  try {
    const obj = JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
    if (obj && typeof obj === "object" && typeof obj.k === "string") return obj as EstadoTelnyx;
  } catch {
    // client_state ajeno (otro sistema) o corrupto: se ignora.
  }
  return null;
}

/**
 * El número en E.164 con "+", que es como Odin lo guarda en
 * `config_voz.numero_twilio` (y con lo que `config-llamada` busca el negocio).
 * Telnyx ya manda "+52…", pero si llegara sin "+" la búsqueda fallaría en
 * silencio y la llamada se despediría como "no disponible".
 */
export function normalizarE164(numero: unknown): string {
  const s = String(numero ?? "").trim();
  if (!s) return "";
  if (s.startsWith("+")) return s;
  const digitos = s.replace(/\D/g, "");
  return digitos.length >= 10 && digitos === s ? `+${digitos}` : s;
}

/** Quién llama, sin "+", igual que el `From.replace("+","")` del lado Twilio. */
export function numeroLlamante(from: unknown): string {
  return String(from ?? "").trim().replace("+", "");
}

type CabeceraSip = { name?: unknown; value?: unknown };

/**
 * El equivalente del `ForwardedFrom` de Twilio. Cuando el dueño activa el
 * desvío (`**61*…`), Telcel/AT&T/Movistar mandan la llamada con una cabecera
 * SIP `Diversion` que trae el número que el cliente marcó originalmente, p.ej.
 *   <sip:+524611234567@10.0.0.1;user=phone>;reason=no-answer;counter=1
 *   <tel:+524611234567>;reason=unconditional
 * Telnyx la entrega en `payload.sip_headers` de `call.initiated`. Devolvemos los
 * dígitos SIN "+" (como Twilio entregaba ForwardedFrom ya limpio), o "" si no
 * vino desviada.
 */
export function numeroDeDiversion(sipHeaders: unknown): string {
  if (!Array.isArray(sipHeaders)) return "";
  const cab = (sipHeaders as CabeceraSip[]).find(
    (h) => typeof h?.name === "string" && h.name.toLowerCase() === "diversion",
  );
  if (!cab || typeof cab.value !== "string") return "";
  // Si hubo desvíos encadenados vienen varias, y la PRIMERA es quien desvió más
  // recientemente (RFC 5806). Es la misma semántica que el ForwardedFrom de
  // Twilio ("el número de quien desvió"), y la que necesita el anti-rebote: el
  // humano que no contestó es quien nos regresa la llamada.
  const primera = cab.value.split(/,(?=\s*<)/)[0] ?? "";
  const m = primera.match(/(?:sip|sips|tel):\+?([0-9]{7,15})/i);
  return m ? m[1] : "";
}

/**
 * Tarifa de Telnyx para México, en USD por minuto: línea + Call Control (Voice
 * API) + audio en vivo al agente. Confirmado con sus recibos del 29-dic-2026: la
 * entrada local y Call Control se cobran por bloques de 6 s, no por minuto. La
 * salida a celular y el audio en vivo siguen sin recibo: esos se redondean al
 * minuto para no quedarnos cortos.
 */
export const TARIFA_TELNYX_MX_USD = {
  entradaLocal: 0.005,
  entradaMovil: 0.009,
  /** Telnyx no publica la salida a celular en México: se usa la de Twilio hasta ver su factura. */
  salidaMovil: 0.0473,
  voiceApi: 0.002,
  streaming: 0.0035,
} as const;

export function costoTelefoniaTelnyxUsd(
  segundos: number,
  /** Por dónde ENTRÓ la llamada, o "salida" si nosotros marcamos a un celular. */
  tipo: "local" | "movil" | "salida" = "local",
  /** false con el motor de Telnyx (Conversation Relay): no hay stream de audio nuestro. */
  conStreaming = true,
): number {
  const s = Math.max(0, segundos);
  const minutos = Math.ceil(s / 60);
  const minutosPorBloque = (Math.ceil(s / 6) * 6) / 60;
  const linea =
    tipo === "salida" ? TARIFA_TELNYX_MX_USD.salidaMovil
    : tipo === "movil" ? TARIFA_TELNYX_MX_USD.entradaMovil
    : TARIFA_TELNYX_MX_USD.entradaLocal;
  const total =
    linea * (tipo === "salida" ? minutos : minutosPorBloque) +
    TARIFA_TELNYX_MX_USD.voiceApi * minutosPorBloque +
    (conStreaming ? TARIFA_TELNYX_MX_USD.streaming * minutos : 0);
  return Number(total.toFixed(6));
}

/**
 * Lo que responde `config-llamada?soloGate=1` y qué hacemos ANTES de contestar.
 * Twilio lograba "cero consumo" cambiando el webhook del número a un <Reject/>
 * cuando el agente estaba apagado. Con Telnyx el número no se reconfigura:
 * preguntamos a Odin en `call.initiated` y, si el agente o la línea están
 * apagados, rechazamos SIN contestar (ocupado, sin costo). Sin saldo sí se
 * contesta, para decirle al cliente que no podemos atenderlo — igual que Twilio.
 */
export type GateLlamada = {
  bloqueado?: boolean;
  motivo?: string;
  /** Voz elegida en el panel. Si es de Telnyx ("Telnyx.Ultra.…"), se contesta con su motor. */
  voz?: string;
  velocidadVoz?: number | null;
  /** Ajustes de la voz del panel (Empleado). Se acotan en `configRelay`. */
  ajustes?: unknown;
} | null;

export function debeRechazarSinContestar(gate: GateLlamada): boolean {
  if (!gate?.bloqueado) return false;
  return gate.motivo === "agente_apagado" || gate.motivo === "linea_apagada";
}

/** Milisegundos de una fecha ISO de Telnyx, o null. */
export function msDe(iso: unknown): number | null {
  if (typeof iso !== "string") return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/** Segundos que habló el humano: desde que contestó hasta que colgó. */
export function segundosConHumano(contestoMs: number | null, colgoMs: number | null): number {
  if (contestoMs == null || colgoMs == null || colgoMs <= contestoMs) return 0;
  return Math.round((colgoMs - contestoMs) / 1000);
}
