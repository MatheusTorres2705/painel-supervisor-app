// src/components/presenca/ControleDiario.tsx
// Aba "Controle diário por empregado": matriz pessoa × dia, como a tela do RH.
// Só entra quem teve ocorrência no período; quem teve mais horas vem primeiro.
import React from "react";
import { CalendarX, Download } from "lucide-react";

import {
  diaMes,
  diaSemana,
  horasMin,
  montarMatriz,
  TIPOS,
  TIPO_UI,
  type LinhaMatriz,
  type Ocorrencia,
} from "@/lib/presenca";
import { int } from "@/lib/formatDiretoria";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { exportTabela, type ExportColumn } from "@/components/ui/table-export";
import { EmptyState } from "@/components/patterns/EmptyState";
import { MarcaTipo, Quadradinho } from "@/components/presenca/MarcaTipo";

const LIMITE_LINHAS = 300;

export function ControleDiario({
  rows,
  ini,
  fim,
  loading,
  nomeArquivo,
}: {
  rows: Ocorrencia[];
  ini: string;
  fim: string;
  loading: boolean;
  nomeArquivo: string;
}) {
  const { dias, linhas, totaisDia } = React.useMemo(() => montarMatriz(rows, ini, fim), [rows, ini, fim]);
  const total = linhas.reduce((t, l) => t + l.total, 0);
  const mostradas = linhas.slice(0, LIMITE_LINHAS);

  const exportar = () => {
    const cols: ExportColumn<LinhaMatriz>[] = [
      { id: "codfunc", header: "Código", accessor: (l) => l.codfunc },
      { id: "nome", header: "Colaborador", accessor: (l) => l.nome },
      { id: "chefia", header: "Chefia", accessor: (l) => l.chefia },
      { id: "gerente", header: "Gerente", accessor: (l) => l.gerente },
      { id: "departamento", header: "Departamento", accessor: (l) => l.departamento },
      ...dias.map<ExportColumn<LinhaMatriz>>((d) => ({
        id: d,
        header: diaMes(d),
        accessor: (l) => {
          const c = l.celulas[d];
          return c ? `${horasMin(c.minutos)} (${c.tipos.map((t) => TIPO_UI[t].label).join(" + ")})` : "";
        },
      })),
      { id: "total", header: "Total", accessor: (l) => horasMin(l.total) },
      { id: "total_min", header: "Total (minutos)", accessor: (l) => l.total },
    ];
    exportTabela(cols, linhas, nomeArquivo, "Controle diário");
  };

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border p-3">
        <h3 className="text-base font-semibold text-foreground">Controle diário por empregado</h3>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground" aria-label="Legenda">
          {TIPOS.map((t) => <MarcaTipo key={t} tipo={t} />)}
          <span className="inline-flex items-center gap-1.5 text-foreground">
            <span className="inline-flex gap-0.5"><Quadradinho tipo="FALTA" /><Quadradinho tipo="ATRASO" /></span>
            Misto
          </span>
          <span>— sem ocorrência registrada</span>
        </div>
        <Button variant="outline" size="sm" className="ml-auto" onClick={exportar} disabled={loading || linhas.length === 0}>
          <Download className="h-4 w-4" /> Exportar XLSX
        </Button>
      </div>

      <div className="max-h-[calc(100dvh-14rem)] overflow-auto scrollbar-slim">
        {loading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-5" />)}
          </div>
        ) : linhas.length === 0 ? (
          <EmptyState icon={CalendarX} title="Nenhuma ocorrência no período" />
        ) : (
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead className="sticky top-0 z-20 bg-muted">
              <tr>
                <th className="sticky left-0 z-30 min-w-[14rem] border-b border-border bg-muted px-3 py-2 text-left text-2xs font-medium uppercase tracking-wide text-muted-foreground">
                  Colaborador
                </th>
                {dias.map((d) => (
                  <th key={d} className="whitespace-nowrap border-b border-border px-2 py-2 text-center text-2xs font-medium text-muted-foreground">
                    <div className="tabular text-foreground">{diaMes(d)}</div>
                    <div className="font-normal">{diaSemana(d)}</div>
                  </th>
                ))}
                <th className="whitespace-nowrap border-b border-l border-border px-3 py-2 text-right text-2xs font-medium uppercase tracking-wide text-muted-foreground">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {mostradas.map((l) => (
                <tr key={l.codfunc} className="group">
                  <td className="sticky left-0 z-10 border-b border-border/60 bg-card px-3 py-1.5 group-hover:bg-muted">
                    <span className="text-xs font-medium text-foreground">{l.nome}</span>{" "}
                    <span className="text-2xs tabular text-muted-foreground">({l.codfunc})</span>
                    <div className="truncate text-2xs text-muted-foreground">{l.chefia}</div>
                  </td>
                  {dias.map((d) => {
                    const c = l.celulas[d];
                    if (!c) {
                      return <td key={d} className="border-b border-border/60 px-2 py-1.5 text-center text-xs text-muted-foreground/60 group-hover:bg-muted">—</td>;
                    }
                    const unico = c.tipos.length === 1 ? c.tipos[0] : null;
                    const descricao = `${diaMes(d)} · ${c.tipos.map((t) => TIPO_UI[t].label).join(" + ")} · ${horasMin(c.minutos)}`;
                    return (
                      <td
                        key={d}
                        title={descricao}
                        className="whitespace-nowrap border-b border-border/60 px-2 py-1.5 text-center"
                        // Fundo de 10% da cor do tipo; o número fica no texto comum.
                        style={unico ? { backgroundColor: `${TIPO_UI[unico].cor}1A` } : undefined}
                      >
                        <span className="inline-flex items-center gap-1 text-xs font-medium tabular text-foreground">
                          <span className="inline-flex gap-0.5">{c.tipos.map((t) => <Quadradinho key={t} tipo={t} />)}</span>
                          {horasMin(c.minutos)}
                        </span>
                        <span className="sr-only">{descricao}</span>
                      </td>
                    );
                  })}
                  <td className="whitespace-nowrap border-b border-l border-border/60 bg-muted/40 px-3 py-1.5 text-right text-xs font-semibold tabular text-foreground">
                    {horasMin(l.total)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0 z-20 bg-muted">
              <tr>
                <td className="sticky left-0 z-30 border-t-2 border-border bg-muted px-3 py-2 text-xs font-semibold text-foreground">
                  Total do dia
                </td>
                {dias.map((d) => (
                  <td key={d} className="whitespace-nowrap border-t-2 border-border px-2 py-2 text-center text-xs font-semibold tabular text-foreground">
                    {totaisDia[d] ? horasMin(totaisDia[d]) : "—"}
                  </td>
                ))}
                <td className="whitespace-nowrap border-l border-t-2 border-border px-3 py-2 text-right text-xs font-semibold tabular text-foreground">
                  {horasMin(total)}
                </td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>

      {!loading && linhas.length > LIMITE_LINHAS && (
        <div className="border-t border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
          {int(linhas.length)} colaboradores · mostrando os {int(LIMITE_LINHAS)} com mais horas; o total do dia e o Excel contam todos.
        </div>
      )}
    </Card>
  );
}
