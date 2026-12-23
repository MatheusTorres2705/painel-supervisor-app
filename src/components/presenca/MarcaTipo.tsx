// src/components/presenca/MarcaTipo.tsx
// Marca de tipo de ocorrência: quadradinho na cor do tipo + o nome em texto
// comum. O nome nunca vai na cor do tipo — o amarelo do atraso não tem
// contraste para texto, e a cor sozinha não identifica nada para quem não
// distingue as cores.
import { TIPO_UI, type TipoOcorrencia } from "@/lib/presenca";
import { cn } from "@/lib/utils";

export function Quadradinho({ tipo, className }: { tipo: TipoOcorrencia; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]", className)}
      style={{ backgroundColor: TIPO_UI[tipo].cor }}
    />
  );
}

export function MarcaTipo({ tipo, plural, className }: { tipo: TipoOcorrencia; plural?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-foreground", className)}>
      <Quadradinho tipo={tipo} />
      {plural ? TIPO_UI[tipo].plural : TIPO_UI[tipo].label}
    </span>
  );
}
