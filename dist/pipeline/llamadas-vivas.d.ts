export interface LlamadaViva {
    /** `evento` (cobroId + tipo) evita decir dos veces el mismo aviso. */
    inyectarEvento(texto: string, evento?: {
        cobroId?: string;
        tipo?: string;
    }): boolean;
}
export declare function registrarLlamadaViva(callSid: string, llamada: LlamadaViva): void;
export declare function olvidarLlamadaViva(callSid: string, llamada: LlamadaViva): void;
export declare function llamadaViva(callSid: string): LlamadaViva | null;
//# sourceMappingURL=llamadas-vivas.d.ts.map