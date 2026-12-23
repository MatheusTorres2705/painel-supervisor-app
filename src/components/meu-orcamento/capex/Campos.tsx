// src/components/meu-orcamento/capex/Campos.tsx
// Peças do formulário da One Page: o campo rotulado, a área de texto, a
// pílula da situação e o botão que diz por que está desligado.
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { toneBadge } from "@/lib/tone";
import { cn } from "@/lib/utils";
import { NOME_STATUS, type StatusCapex } from "@/orcamento/capex";
import { areaCls, TOM_STATUS } from "./formulario";

type PropsControle = { id: string; "aria-describedby"?: string; "aria-invalid"?: true; required?: boolean };

export function Campo({ label, dica, className, children }: {
  label: string; dica?: string; className?: string; children: (p: PropsControle) => React.ReactNode;
}) {
  return <Field label={label} hint={dica} className={className}>{children}</Field>;
}

export function AreaTexto({ label, value, onChange, linhas = 3, placeholder, dica, className = "sm:col-span-2" }: {
  label: string; value: string; onChange: (v: string) => void; linhas?: number; placeholder?: string; dica?: string; className?: string;
}) {
  return (
    <Campo label={label} dica={dica} className={className}>
      {p => <textarea {...p} value={value} onChange={e => onChange(e.target.value)} maxLength={4000} rows={linhas} placeholder={placeholder} className={areaCls} />}
    </Campo>
  );
}

export function StatusCapexBadge({ status, className }: { status: StatusCapex; className?: string }) {
  return <Badge variant={toneBadge[TOM_STATUS[status]]} className={cn("whitespace-nowrap", className)}>{NOME_STATUS[status]}</Badge>;
}

/**
 * Botão que, desligado, diz por quê: no `title` (num invólucro, porque botão
 * desligado não recebe o ponteiro) e em texto logo abaixo, para o tablet.
 */
export function BotaoComMotivo({ motivo, ocupado, children, ...props }: ButtonProps & { motivo: string | null; ocupado?: boolean }) {
  return (
    <span className="flex flex-col items-start gap-1">
      <span title={motivo ?? undefined}>
        <Button {...props} disabled={!!motivo || ocupado}>{children}</Button>
      </span>
      {motivo ? <span className="max-w-[22rem] text-2xs text-muted-foreground">{motivo}</span> : null}
    </span>
  );
}
