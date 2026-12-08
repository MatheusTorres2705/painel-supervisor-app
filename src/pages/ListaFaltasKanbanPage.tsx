// src/pages/ListaFaltasKanbanPage.tsx
// Lista de Faltas Kanban: o que já falta hoje entre os itens kanban, em duas abas
// (Faltantes e Críticos). A regra de cada aba está em services/faltasKanbanService.
import React from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, RefreshCw, Search } from "lucide-react";

import {
  getFaltasKanban,
  type AbaKanban,
  type CompraKanban,
  type FaltaKanbanRow,
} from "@/services/faltasKanbanService";
import { brl, brlAuto, int, num, DASH } from "@/lib/formatDiretoria";
import { mensagemErro } from "@/lib/sankhyaRetorno";
import { norm, parseData, textoCombina } from "@/lib/tabela";
import { toneBadge, type Tone } from "@/lib/tone";
import { cn } from "@/lib/utils";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { exportTabela, type ExportColumn } from "@/components/ui/table-export";
import { PageHeader } from "@/components/patterns/PageHeader";
import { StatCard } from "@/components/patterns/StatCard";

const ABAS: { id: AbaKanban; label: string; descricao: string }[] = [
  { id: "FALTANTES", label: "Faltantes", descricao: "Itens kanban sem estoque" },
  { id: "CRITICOS", label: "Críticos", descricao: "Têm estoque, mas não o bastante para o que a produção requisitou" },
];

const COMPRA_UI: Record<CompraKanban, { label: string; tone: Tone }> = {
  SEM_PEDIDO: { label: "Sem pedido", tone: "danger" },
  ATRASADO: { label: "Pedido atrasado", tone: "warning" },
  NO_PRAZO: { label: "Pedido no prazo", tone: "success" },
};
const COMPRAS = Object.keys(COMPRA_UI) as CompraKanban[];

/** Quantidade sem casas sobrando: "12", "0,5", "1.234,25". */
const qtd = (v: number) => num(v, { decimals: Number.isInteger(v) ? 0 : 2 });
const qtdOuTraco = (v: number) => (v === 0 ? DASH : qtd(v));

type Col = ExportColumn<FaltaKanbanRow> & {
  /** Só no Excel. */
  soExport?: boolean;
  /** Valor de ordenação quando difere do `accessor` (datas). */
  ordem?: (r: FaltaKanbanRow) => number;
  className?: string;
};

/* Colunas da tela e do Excel numa lista só. `priority` 2 entra em md, 3 em 2xl. */
const COLUNAS: Col[] = [
  { id: "codprod", header: "Cód. Produto", accessor: r => r.codprod, soExport: true },
  {
    id: "descrprod", header: "Produto", accessor: r => r.descrprod,
    cell: r => (
      <div className="flex flex-col">
        <span className="text-xs font-medium leading-tight text-foreground">{r.descrprod || DASH}</span>
        <span className="text-2xs tabular text-muted-foreground">#{r.codprod}</span>
      </div>
    ),
  },
  { id: "codvol", header: "Un.", accessor: r => r.codvol, priority: 2, className: "text-xs text-muted-foreground" },
  { id: "grupo", header: "Grupo", accessor: r => r.grupo, soExport: true },
  { id: "estoque", header: "Estoque", accessor: r => r.estoque, cell: r => qtd(r.estoque), align: "right" },
  { id: "empenho", header: "Requisitado", accessor: r => r.empenho, cell: r => qtdOuTraco(r.empenho), align: "right" },
  {
    id: "descoberto", header: "Falta", accessor: r => r.descoberto, align: "right",
    cell: r => r.descoberto > 0
      ? <span className="font-semibold text-destructive">{qtd(r.descoberto)}</span>
      : <span className="text-muted-foreground">{DASH}</span>,
  },
  { id: "giro_dia", header: "Giro/dia", exportHeader: "Giro por dia útil", accessor: r => r.giro_dia, cell: r => (r.giro_dia > 0 ? num(r.giro_dia) : DASH), align: "right", priority: 3 },
  { id: "dias_cobertura", header: "Dias de cobertura", accessor: r => r.dias_cobertura, soExport: true },
  { id: "minimo", header: "Mínimo", accessor: r => r.minimo, cell: r => qtdOuTraco(r.minimo), align: "right", priority: 3 },
  { id: "ponto_pedido", header: "Ponto de pedido", accessor: r => r.ponto_pedido, soExport: true },
  { id: "maximo", header: "Máximo", accessor: r => r.maximo, soExport: true },
  { id: "fonte_minimo", header: "Fonte do mínimo", accessor: r => r.fonte_minimo, soExport: true },
  {
    id: "compra", header: "Compra", accessor: r => COMPRA_UI[r.compra]?.label ?? r.compra,
    cell: r => (
      <div className="flex flex-wrap gap-1">
        <Badge variant={toneBadge[COMPRA_UI[r.compra]?.tone ?? "neutral"]} className="whitespace-nowrap">
          {COMPRA_UI[r.compra]?.label ?? r.compra}
        </Badge>
        {r.sc_aberta && <Badge variant="outline" className="whitespace-nowrap" title="Solicitação de compra ainda não decidida">SC aberta</Badge>}
      </div>
    ),
  },
  { id: "sc_aberta", header: "SC aberta", accessor: r => (r.sc_aberta ? "Sim" : "Não"), soExport: true },
  {
    id: "pedido", header: "Em pedido", accessor: r => r.pedido, align: "right", priority: 2,
    cell: r => (
      <>
        {qtdOuTraco(r.pedido)}
        {r.em_aprovacao > 0 && <div className="whitespace-nowrap text-2xs text-muted-foreground">{qtd(r.em_aprovacao)} em aprovação</div>}
      </>
    ),
  },
  { id: "em_aprovacao", header: "Em aprovação", accessor: r => r.em_aprovacao, soExport: true },
  {
    id: "chega_em", header: "Chega em", accessor: r => r.chega_em, align: "right", className: "whitespace-nowrap text-xs",
    cell: r => r.chega_em || (r.pedido > 0 ? "Sem data" : DASH),
    // sem data vai para o fim na ordem crescente
    ordem: r => parseData(r.chega_em) || Number.MAX_SAFE_INTEGER,
  },
  { id: "fornecedor", header: "Fornecedor", accessor: r => r.fornecedor, priority: 2, className: "text-xs text-muted-foreground" },
  { id: "planejador", header: "Planejador", accessor: r => r.planejador, priority: 3, className: "text-xs text-muted-foreground" },
  { id: "sugestao", header: "Sugestão", exportHeader: "Sugestão de compra", accessor: r => r.sugestao, cell: r => qtdOuTraco(r.sugestao), align: "right", priority: 3 },
  { id: "custo_unit", header: "Custo unitário", accessor: r => r.custo_unit, soExport: true },
  { id: "valor_a_repor", header: "Valor a repor", accessor: r => r.valor_a_repor, cell: r => (r.valor_a_repor > 0 ? brl(r.valor_a_repor) : DASH), align: "right", priority: 3 },
];
const COLUNAS_TELA = COLUNAS.filter(c => !c.soExport);

const clsPrioridade = (c: Col) =>
  c.priority === 2 ? "hidden md:table-cell" : c.priority === 3 ? "hidden 2xl:table-cell" : "";

const TODOS = "";
const SEM_PLANEJADOR = "Sem planejador";
const planejadorDe = (r: FaltaKanbanRow) => r.planejador || SEM_PLANEJADOR;

type Sort = { id: string; dir: "asc" | "desc" } | null;

function ordenar(rows: FaltaKanbanRow[], sort: Sort): FaltaKanbanRow[] {
  const col = sort && COLUNAS_TELA.find(c => c.id === sort.id);
  if (!sort || !col) return rows; // ordem da consulta: maior falta primeiro
  const mult = sort.dir === "asc" ? 1 : -1;
  const valor = (r: FaltaKanbanRow) => (col.ordem ? col.ordem(r) : col.accessor(r) ?? "");
  return [...rows].sort((a, b) => {
    const va = valor(a), vb = valor(b);
    return mult * (typeof va === "number" && typeof vb === "number"
      ? va - vb
      : String(va).localeCompare(String(vb), "pt-BR"));
  });
}

export default function ListaFaltasKanbanPage() {
  const [rows, setRows] = React.useState<FaltaKanbanRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [erro, setErro] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);

  const [aba, setAba] = React.useState<AbaKanban>("FALTANTES");
  const [busca, setBusca] = React.useState("");
  const [planejador, setPlanejador] = React.useState(TODOS);
  const [compra, setCompra] = React.useState<CompraKanban | null>(null);
  const [sort, setSort] = React.useState<Sort>(null);

  React.useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setErro(null);
      try {
        const r = await getFaltasKanban();
        if (alive) setRows(r);
      } catch (e: unknown) {
        if (alive) {
          setErro(mensagemErro(e, "Falha ao carregar a Lista de Faltas Kanban."));
          setRows([]);
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [tick]);

  const planejadores = React.useMemo(
    () => [...new Set(rows.map(planejadorDe))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [rows]
  );

  // Busca e planejador valem nas duas abas; os contadores acompanham esses dois.
  const base = React.useMemo(() => {
    const termo = norm(busca).trim();
    return rows.filter(r =>
      (planejador === TODOS || planejadorDe(r) === planejador) &&
      (!termo || textoCombina(`${r.codprod} ${r.descrprod} ${r.fornecedor} ${r.grupo}`, termo, true))
    );
  }, [rows, busca, planejador]);

  const daAba = React.useMemo(() => base.filter(r => r.aba === aba), [base, aba]);
  const visiveis = React.useMemo(
    () => ordenar(compra ? daAba.filter(r => r.compra === compra) : daAba, sort),
    [daAba, compra, sort]
  );

  const contarCompra = (c: CompraKanban) => daAba.filter(r => r.compra === c).length;
  const abaAtual = ABAS.find(a => a.id === aba)!;
  const totalDaAba = rows.filter(r => r.aba === aba).length;
  const valorRepor = visiveis.reduce((t, r) => t + r.valor_a_repor, 0);

  const onSort = (id: string) =>
    setSort(p => (p?.id !== id ? { id, dir: "asc" } : p.dir === "asc" ? { id, dir: "desc" } : null));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Lista de Faltas Kanban"
        description="Itens kanban que já faltam hoje — posição atual do estoque, empresa toda"
        actions={
          <Button variant="outline" onClick={() => setTick(t => t + 1)} disabled={loading}>
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Atualizar
          </Button>
        }
      />

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Aba">
          {ABAS.map(a => (
            <Chip key={a.id} ativo={aba === a.id} onClick={() => setAba(a.id)} title={a.descricao}>
              {a.label}
              {!loading && !erro && <span className="tabular opacity-80">{int(base.filter(r => r.aba === a.id).length)}</span>}
            </Chip>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{abaAtual.descricao}</p>
      </div>

      {erro && <Alert variant="destructive" title="Falha ao carregar">{erro}</Alert>}

      {!erro && (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard label={abaAtual.label} value={int(daAba.length)} loading={loading} detail="itens na aba" />
            <StatCard label="Com requisição aberta" value={int(daAba.filter(r => r.empenho > 0).length)} tone="danger" loading={loading} detail="a produção já pediu" />
            <StatCard label="Sem pedido de compra" value={int(contarCompra("SEM_PEDIDO"))} tone="warning" loading={loading} detail="nem liberado, nem em aprovação" />
            <StatCard label="Valor a repor" value={brlAuto(daAba.reduce((t, r) => t + r.valor_a_repor, 0))} loading={loading} detail="sugestão de compra × custo médio" />
          </div>

          <div className="flex flex-wrap items-center gap-2 md:gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                placeholder="Buscar produto, grupo ou fornecedor…"
                aria-label="Buscar produto, grupo ou fornecedor"
                value={busca}
                onChange={e => setBusca(e.target.value)}
                className="pl-9"
              />
            </div>
            <div className="w-full max-w-[15rem] sm:w-auto">
              <Select value={planejador} onChange={e => setPlanejador(e.target.value)} aria-label="Planejador">
                <option value={TODOS}>Todos os planejadores</option>
                {planejadores.map(p => <option key={p} value={p}>{p}</option>)}
              </Select>
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por situação da compra">
              {COMPRAS.map(c => (
                <Chip key={c} ativo={compra === c} onClick={() => setCompra(p => (p === c ? null : c))}>
                  {COMPRA_UI[c].label}
                  {!loading && <span className="tabular opacity-80">{int(contarCompra(c))}</span>}
                </Chip>
              ))}
            </div>
            <Button
              variant="outline"
              className="ml-auto"
              onClick={() => exportTabela(COLUNAS, visiveis, `faltas-kanban-${aba.toLowerCase()}`, abaAtual.label)}
              disabled={loading || visiveis.length === 0}
              title="Exportar a aba atual (com os filtros aplicados) para Excel"
            >
              <Download className="h-4 w-4" /> Exportar XLSX
            </Button>
          </div>

          <Card className="overflow-hidden">
            <div className="max-h-[calc(100dvh-16rem)] overflow-auto scrollbar-slim">
              <table className="w-full min-w-[40rem] text-sm">
                <thead className="sticky top-0 z-10 bg-muted">
                  <tr className="border-b border-border">
                    {COLUNAS_TELA.map(c => {
                      const ativo = sort?.id === c.id;
                      const Icone = !ativo ? ArrowUpDown : sort!.dir === "asc" ? ArrowUp : ArrowDown;
                      return (
                        <th
                          key={c.id}
                          aria-sort={ativo ? (sort!.dir === "asc" ? "ascending" : "descending") : "none"}
                          className={cn(
                            "whitespace-nowrap px-3 py-2 text-left text-2xs font-medium uppercase tracking-wide text-muted-foreground",
                            c.align === "right" && "text-right",
                            clsPrioridade(c)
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
                </thead>
                <tbody>
                  {loading ? (
                    Array.from({ length: 8 }).map((_, i) => (
                      <tr key={i}>
                        {COLUNAS_TELA.map(c => (
                          <td key={c.id} className={cn("px-3 py-2.5", clsPrioridade(c))}><Skeleton className="h-3" /></td>
                        ))}
                      </tr>
                    ))
                  ) : visiveis.length === 0 ? (
                    <tr>
                      <td colSpan={COLUNAS_TELA.length} className="px-3 py-8 text-center text-sm text-muted-foreground">
                        {totalDaAba === 0 ? "Nenhum item nesta aba agora." : "Nenhum resultado para os filtros aplicados."}
                      </td>
                    </tr>
                  ) : (
                    visiveis.map((r, i) => (
                      <tr key={r.codprod} className={cn("border-t border-border/60 hover:bg-muted", i % 2 === 1 && "bg-muted/30")}>
                        {COLUNAS_TELA.map(c => (
                          <td
                            key={c.id}
                            className={cn("px-3 py-2 align-top", c.align === "right" && "text-right tabular", clsPrioridade(c), c.className)}
                          >
                            {c.cell ? c.cell(r) : c.accessor(r) || DASH}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {!loading && visiveis.length > 0 && (
              // Sem total de quantidades: somaria unidades diferentes (UN, M, KG).
              <div className="flex flex-wrap justify-between gap-2 border-t border-border bg-muted px-3 py-2 text-xs font-semibold tabular text-foreground">
                <span>
                  {int(visiveis.length)} {visiveis.length === 1 ? "item" : "itens"}
                  {visiveis.length !== totalDaAba && ` de ${int(totalDaAba)}`}
                </span>
                <span>Valor a repor: {brl(valorRepor)}</span>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
