import WebSocket from "ws";
import { HerramientaVoz } from "../openai/realtime";
import type { TipoMotor } from "../voz/motor";
/** Quién lleva la llamada. Twilio es el de siempre; Telnyx corre en paralelo. */
export type ProveedorTelefonia = "twilio" | "telnyx";
interface CampoAgenda {
    id: string;
    label: string;
    requerido: boolean;
}
interface Servicio {
    id: string;
    nombre: string;
    duracionMinutos: number;
    precio: number;
    descripcion?: string;
    camposAgenda?: CampoAgenda[];
}
interface HorarioDetallado {
    diaSemana: number;
    horaInicio: string;
    horaFin: string;
}
interface CitaCliente {
    id: string;
    servicio: string;
    fechaInicio: string;
    estado: string;
}
interface HabilidadesActivas {
    escalamiento: boolean;
    agenda_citas: boolean;
    aprendizaje: boolean;
    solicitud_reserva?: boolean;
    pedidos?: boolean;
}
interface MetodoPagoNegocio {
    tipo: "transferencia" | "deposito" | "paypal" | "mercadopago" | "otro";
    datos: string;
    modalidad: "completo" | "anticipo";
    porcentajeAnticipo?: number;
    instrucciones?: string;
}
interface ReceptorEscalamiento {
    etiqueta: string;
    numero: string;
    operadora?: string;
    canal: "llamada" | "whatsapp";
    esPersonal?: boolean;
}
interface ItemCatalogo {
    id: string;
    nombre: string;
    precio: number;
    descripcion?: string;
    tipo: string;
    duracionMinutos?: number | null;
    capacidad?: number | null;
    unidad?: string | null;
    direccion?: string | null;
    preciosPorDia?: Record<string, number> | null;
}
export interface ConfigNegocio {
    nombreAgente: string;
    personalidad: string;
    tonoAdicional?: string;
    nombreNegocio: string;
    tipoNegocio: string;
    vertical?: string;
    horario?: string;
    direccion?: string;
    telefono?: string;
    conocimiento: string;
    habilidades: string;
    negocioId?: string;
    zonaHoraria?: string;
    voz?: string;
    catalogo?: ItemCatalogo[];
    ofertaTexto?: string | null;
    servicios?: Servicio[];
    profesionales?: Array<{
        id: string;
        nombre: string;
        atiendeTodosServicios: boolean;
        servicioIds: string[];
        /** Días y horas en que trabaja, ya en palabras ("viernes de 10:00 a.m. a 11:30 a.m."). */
        horario?: string;
    }>;
    profesionalesTexto?: string | null;
    horarioDetallado?: HorarioDetallado[];
    citasCliente?: CitaCliente[];
    habilidadesActivas?: HabilidadesActivas;
    verificarDisponibilidadReserva?: boolean;
    metodoPago?: MetodoPagoNegocio | null;
    metodosPago?: MetodoPagoNegocio[];
    requiereAnticipoCitas?: boolean;
    anticipoCitas?: {
        modalidad: "completo" | "anticipo";
        porcentaje?: number;
    } | null;
    receptoresEscalamiento?: ReceptorEscalamiento[];
    saludoInicial?: string;
    temasTransferencia?: string[];
    ubicacionUrl?: string;
    bloqueado?: boolean;
    velocidadVoz?: number;
    /** Ajustes de la voz del panel (Empleado). Los acota `normalizarAjustesRelay`. */
    ajustesVoz?: unknown;
    nichoActivo?: boolean;
    /** Bloque de prompt del giro (vocabulario, reglas, catálogo con IDs). */
    nichoPromptBloque?: string;
    /** true = Odin ya redactó el bloque del giro para llamada (funciones, no
     *  marcadores). Sin él se le pega la traducción de marcadores a funciones. */
    nichoBloqueParaVoz?: boolean;
    /** Una entrada por operación que este negocio puede cerrar. Se registra una
     *  tool por cada una — no hay lista escrita a mano de motores aquí, para que
     *  un motor nuevo en Odin llegue al teléfono sin desplegar este repo. */
    accionesMotor?: AccionMotorVoz[];
    /** Los datos que el DUEÑO configuró de más para cita, reserva y pedido — las
     *  tres operaciones con tool escrita a mano aquí. Odin las mandaba desde hace
     *  tiempo y este server las ignoraba, así que en un negocio con datos propios
     *  configurados el backend rechazaba con FALTAN_CAMPOS y la cita, la reserva
     *  o el pedido NO SE PODÍAN CERRAR POR TELÉFONO: el agente preguntaba, el
     *  cliente contestaba y al final no quedaba registro de nada.
     *
     *  Las llaves son ids de campo (`c1`), nunca etiquetas. Viajan de vuelta en
     *  `camposAgenda` (citas) o `camposMotor` (reserva y pedido) — no es un
     *  capricho: es la llave que cada endpoint de Odin ya espera. */
    datosDuenoPorTipo?: Partial<Record<"cita" | "reserva" | "pedido", CampoMotorVoz[]>>;
    /** Quién confirma según la configuración efectiva que calculó Odin. */
    confirmaAgentePorTipo?: Partial<Record<"cita" | "reserva" | "mesa" | "pedido", boolean>>;
    /** Lo que este negocio deja CONSULTAR, CAMBIAR y CANCELAR de lo ya creado, y
     *  con qué campos exactamente. La lista blanca la calcula Odin de sus motores
     *  encendidos: aquí no se decide nada, solo se declara la tool. Vacío = el
     *  negocio no tiene esos motores y no se registra ninguna. */
    operacionesCliente?: OperacionClienteVoz[];
    /** Lo que QUIEN LLAMA ya tiene abierto (máx. 6). Cambia por llamante, así que
     *  vive en el bloque de contexto del final del prompt — nunca arriba, o se
     *  tira el caché del prefijo de todas las llamadas del negocio. */
    operacionesClienteResumen?: FilaOperacionClienteVoz[];
    /** Xambee Néctar: el negocio cobra con CoDi. Registra la tool `cobrar_codi`. */
    cobrosCodi?: boolean;
    /** Cómo cobra (lo decidió el dueño en "Tu número cobra"). Solo viene si cobra. */
    cobroCodi?: {
        momento?: "al_cerrar" | "si_lo_pide";
        alEntregar?: boolean;
    };
    /** La llamada la hizo el agente para cobrar una cuenta pendiente. */
    llamadaSaliente?: LlamadaSalienteVoz | null;
    /** Lo que este número hizo en WhatsApp, Instagram, Messenger u otras llamadas. */
    memoriaCliente?: string;
}
/** "Llamar y cobrar": lo que Odin firmó al pedir la llamada. */
export interface LlamadaSalienteVoz {
    proposito: "cobro";
    /** Opaco: se devuelve tal cual en `cobrar_codi`. */
    token: string;
    pagado: boolean;
    clienteNombre: string | null;
    concepto: string;
    montoTexto: string;
    fecha: string;
    entregado: boolean;
}
/** Un campo que el cliente PUEDE cambiar de una operación ya creada. Espejo de
 *  `CampoEditableCliente` en `Odin/app/lib/motores/operaciones-cliente.ts`. */
interface CampoEditableVoz {
    clave: string;
    tipo: "texto" | "numero" | "si_no" | "fecha" | "fecha_hora";
    descripcion: string;
}
interface OperacionClienteVoz {
    /** `pedido`, `orden`, `viaje`… Es lo que se manda como `tipo`. */
    tipo: string;
    /** Cómo se llama en español, para que el agente lo diga natural. */
    etiqueta: string;
    /** Vacío = solo se puede consultar y cancelar. */
    camposEditables: CampoEditableVoz[];
}
interface FilaOperacionClienteVoz {
    tipo: string;
    etiqueta: string;
    /** Los 8 caracteres con los que el cliente la identifica. */
    referencia: string;
    resumen: string;
    estado: string;
}
/** Un dato que el agente tiene que recolectar. Espejo de `CampoVoz` en
 *  `Odin/app/lib/motores/voz.ts`. */
interface CampoMotorVoz {
    id: string;
    label: string;
    requerido: boolean;
    tipo: string;
    opciones?: string[];
    ayuda?: string;
}
interface AccionMotorVoz {
    /** Nombre de la función a registrar (`reservar_mesa`, `registrar_orden`…). */
    tool: string;
    /** Marcador equivalente. Es lo que se le manda a /api/voice/accion-motor. */
    marcador: string;
    descripcion: string;
    campos: {
        clave: string;
        tipo: string;
        requerido: boolean;
        descripcion: string;
    }[];
    camposGiro: CampoMotorVoz[];
    camposDueno: CampoMotorVoz[];
}
export declare function aliasServicio(i: number): string;
export declare function aliasCita(i: number): string;
export declare function resolverServicioId(cfg: ConfigNegocio, id: unknown): string;
export declare function resolverCitaId(cfg: ConfigNegocio, id: unknown): string;
/**
 * "lunes a viernes de 7:00 a.m. a 7:00 p.m.; sábado de 7:00 a.m. a 2:00 p.m.;
 * domingo cerrado". Antes iban los siete días en 24 h ("Domingo: 07:00–23:00,
 * Lunes: …") DOS veces, y los días cerrados simplemente no aparecían: el
 * modelo tenía que deducir que "no está" quería decir "cerrado".
 */
export declare function horarioCompacto(horario: HorarioDetallado[]): string;
/**
 * Dos semanas de "día = fecha", en la zona del negocio. El modelo no sabe qué
 * día de la semana cae el 12; lo estima y se equivoca ("mañana martes" un
 * lunes). WhatsApp ya le daba esta tabla y la voz no. Vive en el bloque del
 * final porque cambia cada día.
 */
export declare function calendarioVoz(ahora: Date, tz: string, dias?: number): string;
export declare function construirHerramientas(cfg: ConfigNegocio, opts?: {
    silencioso?: boolean;
}): HerramientaVoz[];
export declare function buildSystemPrompt(cfg: ConfigNegocio, contextoExtra?: {
    receptorOrigen?: ReceptorEscalamiento | null;
    esRebote?: boolean;
}): string;
export declare function esSinCreditoOpenAI(texto: unknown): boolean;
/** Anthropic sin crédito (motor de Telnyx: piensa Claude). */
export declare function esSinCreditoClaude(texto: unknown): boolean;
/** Cuándo se pregunta a Odin por un cobro que el banco no ha confirmado. */
export declare const VIGILANCIA_COBRO_MS: number[];
/** Avisos tras los cuales ya no hay nada que vigilar. */
export declare const TERMINALES_COBRO: Set<string>;
export declare function pesosEnVozCentavos(centavos: number | undefined): string;
export declare function textoPagadoVigilante(montoCentavos: number | undefined): string;
export declare function textoCobroSinConfirmar(vuelta: number, riel: string | null): string;
/** Opciones de la llamada que no vienen del proveedor. */
export interface OpcionesLlamada {
    /** "relay" = motor de Telnyx (sus voces + Claude). Default: OpenAI Realtime. */
    motor?: TipoMotor;
    /** Llamada de prueba que el dueño lanzó desde el panel. */
    prueba?: boolean;
    /**
     * Llamada que cobra lo pendiente ("Llamar y cobrar" del panel): el token que
     * firmó Odin con negocio, pedido y destino. Odin lo vuelve a verificar en
     * config-llamada y en cada cobro: aquí solo viaja.
     */
    cobro?: string;
}
export declare class PipelineLlamada {
    private ws;
    /** Quien escucha, piensa y habla (OpenAI Realtime o el motor de Telnyx). */
    private realtime;
    private motor;
    private esPrueba;
    private streamSid;
    private callSid;
    /** El motor de Telnyx encendió la limpieza de voz (se cobra aparte). */
    private supresionActiva;
    private configNegocio;
    private historialOrdenado;
    private inicioLlamada;
    private negocioId;
    private numeroTwilio;
    private callerNumber;
    private forwardedFrom;
    private receptorOrigen;
    private esRebote;
    private turnos;
    private nombreCliente;
    private llamadaAutorizada;
    /** Token de la llamada que cobra lo pendiente (vacío en una normal). */
    private cobroToken;
    /** El pedido que se registró en ESTA llamada: "cóbramelo" cobra ese y no otro. */
    private ultimoPedidoId;
    /** Avisos de Odin ya dichos (`cobroId:tipo`): Néctar puede repetir un aviso. */
    private eventosDichos;
    /** Revisiones programadas de cada cobro vivo (ver vigilarCobro). */
    private vigilantesCobro;
    private tecleoTimer;
    private tecleoDesde;
    private tecleoIdx;
    /** Frames de tecleo REALMENTE enviados en esta espera (para decidir si hay
     *  que limpiar el buffer de Twilio al parar — ver detenerTecleo). */
    private tecleoFramesEnviados;
    private static readonly TECLEO_MAX_MS;
    private ambienteTimer;
    private ambienteIdx;
    private proveedor;
    constructor(ws: WebSocket, negocioId: string, configNegocio: ConfigNegocio, callerNumber?: string, numeroTwilio?: string, callSid?: string, forwardedFrom?: string, proveedor?: ProveedorTelefonia, opciones?: OpcionesLlamada);
    /** Frames del WebSocket de Conversation Relay (prompt, interrupt, dtmf…). */
    recibirFrameRelay(mensaje: any): void;
    private calcularContextoSucursal;
    private esTranscripcionValida;
    private colgarTwilioCall;
    private agenteCaido;
    private atenderSinAgente;
    private manejarFuncion;
    private iniciarTecleo;
    private detenerTecleo;
    private iniciarAmbiente;
    private detenerAmbiente;
    private enviarFrameCrudo;
    private registrarCallbacks;
    iniciar(): Promise<void>;
    recibirMensajeTwilio(mensaje: any): void;
    /**
     * Mensajes del WebSocket de Telnyx. Mismos eventos que Twilio (start, media,
     * stop) con otra forma: el id del stream va arriba (`stream_id`) y cada
     * `media` dice su `track`. Pedimos solo `inbound_track`, pero si algún día
     * llegara el `outbound` (nuestra propia voz) no se le manda a OpenAI: el
     * agente se oiría a sí mismo y se interrumpiría.
     */
    recibirMensajeTelnyx(mensaje: any): void;
    private static readonly BYTES_FRAME_TELNYX;
    private colaTelnyx;
    private vaciadoTelnyx;
    private enviarAudioTelnyx;
    private vaciarColaTelnyx;
    private descartarColaTelnyx;
    private enviarAudioTwilio;
    private limpiarAudioTwilio;
    interrumpir(): void;
    private finalizada;
    /** Cierre por caída/cierre del WS SIN evento "stop" previo. BUG visto en
     *  producción: cuando colgar_llamada fallaba con Twilio y cerrábamos el WS
     *  nosotros, "stop" jamás llegaba → la llamada NO se guardaba (sin
     *  transcripción, sin nombre, sin créditos). Ahora cualquier final llega a
     *  finalizarLlamada exactamente una vez. */
    finalizarPorCierreDeSocket(): void;
    /**
     * Aviso de Odin a esta llamada viva (p. ej. "el banco confirmó el pago").
     * Con `cobroId` + `tipo`, cada aviso se dice UNA vez: Néctar reintenta sus
     * webhooks y el vigilante puede enterarse del pago antes que el webhook. Un
     * repetido responde `true` (ya se le dijo) para que Odin no lo mande además
     * por WhatsApp.
     */
    inyectarEvento(texto: string, evento?: {
        cobroId?: string;
        tipo?: string;
    }): boolean;
    /**
     * El "¿ya te llegó?" del cobro. El banco avisa solo (webhook → Odin →
     * /api/eventos-llamada), pero si ese aviso se pierde la llamada no puede
     * quedarse muda: a los 40 s y a los 2 min se le pregunta a Odin cómo va (Odin
     * a su vez le pregunta a Néctar). Pagado → se dice. Sigue vivo → el agente
     * recibe una guía para preguntarle al cliente sin presionarlo, y la segunda
     * vez para dejarlo ir: el cobro sigue válido después de colgar y el aviso
     * le llega por WhatsApp.
     */
    private vigilarCobro;
    private dejarDeVigilar;
    private revisarCobro;
    private finalizarLlamada;
}
export {};
//# sourceMappingURL=llamada.d.ts.map