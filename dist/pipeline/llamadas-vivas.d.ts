export interface LlamadaViva {
    inyectarEvento(texto: string): boolean;
}
export declare function registrarLlamadaViva(callSid: string, llamada: LlamadaViva): void;
export declare function olvidarLlamadaViva(callSid: string, llamada: LlamadaViva): void;
export declare function llamadaViva(callSid: string): LlamadaViva | null;
//# sourceMappingURL=llamadas-vivas.d.ts.map