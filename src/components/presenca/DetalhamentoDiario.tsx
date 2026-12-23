// src/components/presenca/DetalhamentoDiario.tsx
// Aba "Detalhamento diário": uma linha por pessoa × dia × tipo, com ordenação e
// filtro por coluna, como a tela do RH. Os filtros gerenciais já chegaram
// aplicados; os desta tabela refinam por cima.
import React from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, CalendarX, Download } from "lucide-react";

import { dataBR, horasMin, TIPO_UI, type Ocorrencia } from "@/lib/presenca";
import { int } from "@/lib/formatDiretoria";
import { textoCombina } from "@/lib/tabela";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { exportTabela, type ExportColumn } from "@/components/ui/table-export";
import { EmptyState } from "@/components/patterns/EmptyState";
import { MarcaTipo } from "@/components/presenca/MarcaTipo";

/** Acima disso a tela fica pesada; o Excel continua levando tudo. */
const LIMITE_LINHAS = 500;

type Col = ExportColumn<Ocorrencia> & {
  /** Valor usado na ordenação (padrão: accessor). */
  ordem?: (o: Ocorrencia) => string | number;
  className?: string;
  /** Some em telas estreitas. */
  classeResponsiva?: string;
};

const COLUNAS: Col[] = [
  { id: "dia", header: "Data", accessor: (o) => dataBR(o.dia), ordem: (o) => o.dia, className: "whitespace-nowrap tabular" },
  { id: "codfunc", header: "Cód.", accessor: (o) => o.codfunc, className: "tabular text-muted-foreground" },
  { id: "nome", header: "Colaborador", accessor: (o) => o.nome, className: "font-medium text-foreground" },
  { id: "funcao", header: "Função", accessor: (o) => o.funcao, className: "text-muted-foreground", classeResponsiva: "hidden lg:table-cell" },
  { id: "gerente", header: "Gerente", accessor: (o) => o.gerente, classeResponsiva: "hidden xl:table-cell" },
  { id: "chefia", header: "Chefia", accessor: (o) => o.chefia },
  { id: "departamento", header: "Departamento", accessor: (o) => o.departamento, className: "text-muted-foreground", classeResponsiva: "hidden md:table-cell" },
  { id: "tipo", header: "Status", accessor: (o) => TIPO_UI[o.tipo].label },
  {
    id: "minutos", header: "Horas", accessor: (o) => horasMin(o.minutos), ordem: (o) => o.minutos,
    exportHeader: "Horas", exportValue: (o) => horasMin(o.minutos), align: "right", className: "whitespace-nowrap tabular font-medium",
  },
  { id: "minutos_num", header: "Minutos", accessor: (o) => o.minutos, exportable: true },
];
const COLUNAS_TELA = COLUNAS.filter((c) => c.id !== "minutos_num");

type Sort = { id: string; dir: "asc" | "desc" };
const ORDEM_PADRAO: Sort = { id: "dia", dir: "desc" };

export function DetalhamentoDiario({
  rows,
  loading,
  nomeArquivo,
}: {
  rows: Ocorrencia[];
  loading: boolean;
  nomeArquivo: string;
}) {
  const [sort, setSort] = React.useState<Sort>(ORDEM_PADRAO);
  const [filtrosCol, setFiltrosCol] = React.useState<Record<string, string>>({});

  const visiveis = React.useMemo(() => {
    const ativos = Object.entries(filtrosCol).filter(([, v]) => v.trim());
    const filtradas = ativos.length
      ? rows.filter((o) =>
          ativos.every(([id, termo]) => {
            const c = COLUNAS_TELA.find((x) => x.id === id)!;
            return textoCombina(String(c.accessor(o) ?? ""), termo, true);
          })
        )
      : rows;
    const col = COLUNAS_TELA.find((c) => c.id === sort.id)!;
    const valor = (o: Ocorrencia) => (col.ordem ? col.ordem(o) : col.accessor(o) ?? "");
    const mult = sort.dir === "asc" ? 1 : -1;
    return [...filtradas].sort((a, b) => {
      const va = valor(a), vb = valor(b);
      const d = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "pt-BR");
      // Empate: maior volume primeiro, depois o nome — a ordem não "pula" entre atualizações.
      return mult * d || b.minutos - a.minutos || a.nome.localeCompare(b.nome, "pt-BR");
    });
  }, [rows, filtrosCol, sort]);

  const onSort = (id: string) =>
    setSort((p) => (p.id !== id ? { id, dir: id === "minutos" ? "desc" : "asc" } : { id, dir: p.dir === "asc" ? "desc" : "asc" }));

  const totalMin = visiveis.reduce((t, o) => t + o.minutos, 0);
  const mostradas = visiveis.slice(0, LIMITE_LINHAS);

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
        <h3 className="text-base font-semibold text-foreground">Detalhamento diário dos colaboradores</h3>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setSort({ id: "minutos", dir: "desc" })} disabled={loading}>
            Ordenar por maior volume
          </Button>
          <Button
            size="sm"
            onClick={() => exportTabela(COLUNAS, visiveis, nomeArquivo, "Detalhamento")}
            disabled={loading || visiveis.length === 0}
            title="Exportar as linhas filtradas para Excel"
          >
            <Download className="h-4 w-4" /> Exportar XLSX
          </Button>
        </div>
      </div>

      <div className="max-h-[calc(100dvh-14rem)] overflow-auto scrollbar-slim">
        <table className="w-full min-w-[40rem] text-sm">
          <thead className="sticky top-0 z-10 bg-muted">
            <tr className="border-b border-border">
              {COLUNAS_TELA.map((c) => {
                const ativo = sort.id === c.id;
                const Icone = !ativo ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
                return (
                  <th
                    key={c.id}
                    aria-sort={ativo ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
                    className={cn(
                      "whitespace-nowrap px-3 pb-1 pt-2 text-left text-2xs font-medium uppercase tracking-wide text-muted-foreground",
                      c.align === "right" && "text-right",
                      c.classeResponsiva
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onSort(c.id)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-sm uppercase tracking-wide hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        c.align === "right" && "flex-row-reverse",
                        ativo && "text-foreground"
                      )}
                    >
                      {c.header}
                      <Icone className={cn("h-3 w-3", !ativo && "opacity-40")} aria-hidden="true" />
                    </button>
                  </th>
                );
              })}
            </tr>
            <tr className="border-b border-border">
              {COLUNAS_TELA.map((c) => (
                <th key={c.id} className={cn("px-2 pb-2", c.classeResponsiva)}>
                  {c.id !== "minutos" && (
                    <Input
                      value={filtrosCol[c.id] ?? ""}
                      onChange={(e) => setFiltrosCol((f) => ({ ...f, [c.id]: e.target.value }))}
                      placeholder="Filtrar…"
                      aria-label={`Filtrar ${String(c.header)}`}
                      className="h-8 min-w-[4.5rem] px-2 text-xs font-normal"
                    />
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <tr key={i}>
                  <td colSpan={COLUNAS_TELA.length} className="px-3 py-2.5"><Skeleton className="h-3" /></td>
                </tr>
              ))
            ) : mostradas.length === 0 ? (
              <tr>
                <td colSpan={COLUNAS_TELA.length}>
                  <EmptyState
                    icon={CalendarX}
                    title={rows.length === 0 ? "Nenhuma ocorrência no período" : "Nenhuma linha para os filtros da tabela"}
                  />
                </td>
              </tr>
            ) : (
              mostradas.map((o, i) => (
                <tr key={`${o.codfunc}-${o.dia}-${o.tipo}`} className={cn("border-t border-border/60 hover:bg-muted", i % 2 === 1 && "bg-muted/30")}>
                  {COLUNAS_TELA.map((c) => (
                    <td
                      key={c.id}
                      className={cn("px-3 py-2 text-xs", c.align === "right" && "text-right", c.className, c.classeResponsiva)}
                    >
                      {c.id === "tipo" ? <MarcaTipo tipo={o.tipo} /> : String(c.accessor(o) ?? "")}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {!loading && visiveis.length > 0 && (
        <div className="flex flex-wrap justify-between gap-2 border-t border-border bg-muted px-3 py-2 text-xs font-semibold tabular text-foreground">
          <span>
            {int(visiveis.length)} {visiveis.length === 1 ? "ocorrência" : "ocorrências"}
            {visiveis.length > LIMITE_LINHAS && (
              <span className="font-normal text-muted-foreground">
                {" "}· mostrando as {int(LIMITE_LINHAS)} primeiras; o Excel leva todas
              </span>
            )}
          </span>
          <span>{horasMin(totalMin)}</span>
        </div>
      )}
    </Card>
  );
}
