// src/components/meu-orcamento/comum.tsx
// Componentes comuns da página "Meu orçamento" (constantes em estilo.ts).
import * as React from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function Secao({ titulo, descricao, acao, children, semPadding, className }: {
  titulo: string;
  descricao?: React.ReactNode;
  acao?: React.ReactNode;
  children: React.ReactNode;
  semPadding?: boolean;
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <CardTitle className="text-base">{titulo}</CardTitle>
            {descricao ? <p className="text-2xs text-muted-foreground">{descricao}</p> : null}
          </div>
          {acao}
        </div>
      </CardHeader>
      <CardContent className={semPadding ? "p-0" : undefined}>{children}</CardContent>
    </Card>
  );
}

/** Rótulo pequeno de "de onde vem o número", sob um valor. */
export function Origem({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-2xs leading-snug text-muted-foreground", className)}>{children}</p>;
}
