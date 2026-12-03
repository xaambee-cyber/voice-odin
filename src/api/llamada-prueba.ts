import type { Request, Response } from "express";
import twilio from "twilio";
import { config, urlPublicaHttps } from "../utils/config";
import { twimlLlamadaSaliente } from "../twilio/twiml";
import * as telnyx from "../telnyx/api";
import { firmarSaliente } from "../telnyx/firma";
import { configRelay, esVozTelnyx } from "../telnyx/relay-config";
import { parametrosRelay, urlSalienteTelnyx } from "../telnyx/webhook";
import { relayDisponible } from "../telnyx/relay";

// ═══════════════════════════════════════════════════════════════════════════
// POST /api/llamada-prueba  (solo Odin, con VOICE_SERVER_SECRET)
//
// El dueño aprieta "Llamarme para probar" en el panel y su agente le marca.
// Del otro lado corre EXACTAMENTE la misma llamada que con un cliente: misma
// configuración, mismas herramientas, mismo cobro y la conversación entra a
// Odin. La única diferencia es la dirección: aquí la persona que contesta hace
// de "cliente" (su número es el `callerNumber`).
//
// Quién puede recibirla, cuántas por hora y que el negocio tenga línea lo
// decide Odin (`/api/voice/llamada-prueba`). Aquí solo se valida la forma.
//
// POST /api/llamada-cobro  (solo Odin) — "Llamar y cobrar": la misma salida,
// pero a un cliente con una cuenta pendiente. Odin manda `token` (negocio,
// pedido y destino, firmado por él y con caducidad); aquí no se interpreta:
// viaja con la llamada y Odin lo vuelve a verificar al dar la configuración y
// en cada cobro. Así este servidor no puede inventarse a quién cobrarle.
// ═══════════════════════════════════════════════════════════════════════════

/** Límite duro de una llamada de prueba: nadie deja una línea abierta por error. */
const LIMITE_SEGUNDOS = 5 * 60;
/** La de cobro: saludar, confirmar quién es, cobrar y esperar el banco. */
const LIMITE_COBRO_SEGUNDOS = 6 * 60;

function e164(n: unknown): string | null {
  const s = String(n ?? "").trim();
  return /^\+[1-9]\d{9,14}$/.test(s) ? s : null;
}

type Salida = {
  numero: string;
  destino: string;
  proveedor: "telnyx" | "twilio";
  voz: string;
  velocidadVoz?: unknown;
  ajustes?: unknown;
  connectionId?: string;
  /** Token de cobro de Odin. Sin él, es una llamada de prueba. */
  cobro?: string;
  limiteSegundos: number;
  etiqueta: "PRUEBA" | "COBRO";
};

/** Lee y valida lo común de las dos salidas. `null` + respuesta 400 ya enviada. */
function leerSalida(req: Request, res: Response): Omit<Salida, "limiteSegundos" | "etiqueta"> | null {
  const numero = e164(req.body?.numero);
  const destino = e164(req.body?.destino);
  if (!numero || !destino) {
    res.status(400).json({ ok: false, error: "numero y destino en formato +52…" });
    return null;
  }
  if (numero === destino) {
    res.status(400).json({ ok: false, error: "La línea no puede llamarse a sí misma" });
    return null;
  }
  return {
    numero,
    destino,
    proveedor: req.body?.proveedor === "telnyx" ? "telnyx" : "twilio",
    voz: typeof req.body?.voz === "string" ? req.body.voz : "",
    velocidadVoz: req.body?.velocidadVoz,
    ajustes: req.body?.ajustes,
    connectionId: typeof req.body?.connectionId === "string" ? req.body.connectionId : undefined,
  };
}

async function marcarSaliente(s: Salida, res: Response) {
  const { numero, destino, cobro, etiqueta } = s;
  // Como Twilio entrega el From: sin "+". Es lo que el pipeline usa como "quién llama".
  const caller = destino.replace("+", "");

  if (s.proveedor === "telnyx") {
    const connectionId = String(s.connectionId || process.env.TELNYX_VOZ_CONNECTION_ID || "");
    if (!connectionId) return res.status(400).json({ ok: false, error: "Falta la Call Control App de Telnyx" });
    const firmado = firmarSaliente({ n: numero, c: caller, ...(cobro ? { k: cobro } : {}) });
    // Sin Claude disponible, sale con el motor de OpenAI (no muda).
    const usarRelay = esVozTelnyx(s.voz) && relayDisponible();
    const r = await telnyx.marcar({
      connectionId,
      to: destino,
      from: numero,
      timeLimitSecs: s.limiteSegundos,
      ...(usarRelay
        ? {
            relay: configRelay({
              url: urlSalienteTelnyx("relay-telnyx", firmado),
              voz: s.voz,
              velocidad: s.velocidadVoz,
              ajustes: s.ajustes,
              parametros: parametrosRelay({ n: numero, c: caller, prueba: !cobro, ...(cobro ? { k: cobro } : {}) }),
            }),
          }
        : { streamUrl: urlSalienteTelnyx("ws-telnyx", firmado) }),
    });
    if (!r.ok) {
      console.error(`[${etiqueta}] Telnyx no pudo marcar ${numero} → ${destino}: ${r.error}`);
      return res.status(502).json({ ok: false, error: r.error || "Telnyx no pudo marcar" });
    }
    console.log(`[${etiqueta}] Marcando (Telnyx, motor ${usarRelay ? "Telnyx" : "OpenAI"}) ${numero} → ${destino} · ${r.callControlId}`);
    return res.json({ ok: true, llamadaId: r.callControlId || null, motor: usarRelay ? "relay" : "openai" });
  }

  if (!config.twilioAccountSid || !config.twilioAuthToken) {
    return res.status(503).json({ ok: false, error: "Faltan credenciales de Twilio en el voice server" });
  }
  try {
    const cliente = twilio(config.twilioAccountSid, config.twilioAuthToken);
    const llamada = await cliente.calls.create({
      to: destino,
      from: numero,
      twiml: twimlLlamadaSaliente({ numeroTwilio: numero, callerNumber: caller, base: urlPublicaHttps(), cobro }),
      timeout: 30,
      timeLimit: s.limiteSegundos,
    });
    console.log(`[${etiqueta}] Marcando (Twilio) ${numero} → ${destino} · ${llamada.sid}`);
    return res.json({ ok: true, llamadaId: llamada.sid, motor: "openai" });
  } catch (e: any) {
    console.error(`[${etiqueta}] Twilio no pudo marcar ${numero} → ${destino}:`, e?.message || e);
    return res.status(502).json({ ok: false, error: e?.message || "Twilio no pudo marcar" });
  }
}

export async function iniciarLlamadaPrueba(req: Request, res: Response) {
  const s = leerSalida(req, res);
  if (!s) return;
  return marcarSaliente({ ...s, limiteSegundos: LIMITE_SEGUNDOS, etiqueta: "PRUEBA" }, res);
}

export async function iniciarLlamadaCobro(req: Request, res: Response) {
  const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
  // Forma del token de Odin: base64url "." base64url. Lo demás lo verifica Odin.
  if (!/^[A-Za-z0-9_-]{20,800}\.[A-Za-z0-9_-]{20,120}$/.test(token)) {
    return res.status(400).json({ ok: false, error: "token de cobro inválido" });
  }
  const s = leerSalida(req, res);
  if (!s) return;
  return marcarSaliente({ ...s, cobro: token, limiteSegundos: LIMITE_COBRO_SEGUNDOS, etiqueta: "COBRO" }, res);
}
