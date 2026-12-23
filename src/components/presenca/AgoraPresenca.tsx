// src/components/presenca/AgoraPresenca.tsx
// Visão "Agora": quem já devia ter chegado e não bateu ponto, para cobrar
// enquanto ainda dá. As batidas (AD_BATPONTO) chegam segundos depois de
// acontecerem; a apuração só fecha a falta 1 ou 2 dias depois, então esta é a
// única visão do dia de hoje.
import React from "react";
import { Download, UserCheck, UserX, Clock, Hourglass, CalendarOff } from "lucide-react";

import {
  STATUS_UI,
  TOLERANCIA_MIN,
  horaDeMinuto,
  horasMin,
  presencaPorChefia,
  resumirAgora,
  type PessoaHoje,
  type StatusHoje,
} from "@/lib/presenca";
import { int, pct } from "@/lib/formatDiretoria";
import { toneBadge } from "@/lib/tone";
import { cn } from "@/lib/utils";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Skeleton } from "@/components/ui/skeleton";
import { exportTabela, type ExportColumn } from "@/components/ui/table-export";
import { EmptyState } from "@/components/patterns/EmptyState";
import { StatCard } from "@/components/patterns/StatCard";

type Recorte = "SEM_BATIDA" | "ATRASADO" | "PRESENTE" | "AGUARDANDO" | "PREVISTA" | "FOLGA" | "TODOS";

const PREVISTAS: StatusHoje[] = ["ATESTADO", "FERIAS", "AFASTADO"];

const RECORTES: { id: Recorte; label: string; inclui: (s: StatusHoje) => boolean }[] = [
  { id: "SEM_BATIDA", label: "Sem batida", inclui: (s) => s === "SEM_BATIDA" },
  { id: "ATRASADO", label: "Chegaram atrasados", inclui: (s) => s === "ATRASADO" },
  { id: "PRESENTE", label: "Presentes", inclui: (s) => s === "PRESENTE" || s === "ATRASADO" },
  { id: "AGUARDANDO", label: "Aguardando início", inclui: (s) => s === "AGUARDANDO" },
  { id: "PREVISTA", label: "Férias, afast. e atestado", inclui: (s) => PREVISTAS.includes(s) },
  { id: "FOLGA", label: "Sem jornada hoje", inclui: (s) => s === "FOLGA" },
  { id: "TODOS", label: "Todos", inclui: () => true },
];

/** Ordem da lista: o que precisa de ação primeiro. */
const PRIORIDADE: Record<StatusHoje, number> = {
  SEM_BATIDA: 0, ATRASADO: 1, AGUARDANDO: 2, PRESENTE: 3, ATESTADO: 4, AFASTADO: 5, FERIAS: 6, FOLGA: 7,
};

/** "40 min" ou "1h12min". */
const duracao = (min: number) => (min < 60 ? `${Math.round(min)} min` : horasMin(min));

const jornadaTexto = (p: PessoaHoje) =>
  p.inicioMin == null ? "—" : `${horaDeMinuto(p.inicioMin)}–${horaDeMinuto(p.fimMin)}`;

function tempoTexto(p: PessoaHoje): string {
  if (p.minutos == null) return "";
  if (p.status === "SEM_BATIDA") return `há ${duracao(p.minutos)}`;
  if (p.status === "ATRASADO") return `+${duracao(p.minutos)}`;
  return "";
}

const COLUNAS_EXPORT: ExportColumn<PessoaHoje>[] = [
  { id: "codfunc", header: "Código", accessor: (p) => p.codfunc },
  { id: "nome", header: "Colaborador", accessor: (p) => p.nome },
  { id: "funcao", header: "Função", accessor: (p) => p.funcao },
  { id: "chefia", header: "Chefia", accessor: (p) => p.chefia },
  { id: "gerente", header: "Gerente", accessor: (p) => p.gerente },
  { id: "departamento", header: "Departamento", accessor: (p) => p.departamento },
  { id: "jornada", header: "Jornada", accessor: jornadaTexto },
  { id: "batidas", header: "Batidas de hoje", accessor: (p) => p.batidas.join(" ") },
  { id: "status", header: "Situação", accessor: (p) => STATUS_UI[p.status].label },
  { id: "tempo", header: "Tempo", accessor: tempoTexto },
];

const TH = "whitespace-nowrap px-3 py-2 text-left text-2xs font-medium uppercase tracking-wide text-muted-foreground";

export function AgoraPresenca({
  pessoas,
  loading,
  agora,
  feriado,
  chefiaAtiva,
  onChefia,
}: {
  /** Já com os filtros gerenciais aplicados. */
  pessoas: PessoaHoje[];
  loading: boolean;
  /** "YYYY-MM-DDTHH:MM:SS" do banco. */
  agora: string;
  feriado: boolean;
  chefiaAtiva: string;
  onChefia: (chefia: string) => void;
}) {
  const [recorte, setRecorte] = React.useState<Recorte>("SEM_BATIDA");
  const resumo = React.useMemo(() => resumirAgora(pessoas), [pessoas]);
  const porChefia = React.useMemo(() => presencaPorChefia(pessoas), [pessoas]);

  const r = RECORTES.find((x) => x.id === recorte)!;
  const lista = React.useMemo(
    () =>
      pessoas
        .filter((p) => r.inclui(p.status))
        .sort(
          (a, b) =>
            PRIORIDADE[a.status] - PRIORIDADE[b.status] ||
            (b.minutos ?? 0) - (a.minutos ?? 0) ||
            a.chefia.localeCompare(b.chefia, "pt-BR") ||
            a.nome.localeCompare(b.nome, "pt-BR")
        ),
    [pessoas, r]
  );
  const contar = (id: Recorte) => pessoas.filter((p) => RECORTES.find((x) => x.id === id)!.inclui(p.status)).length;

  const previstas = resumo.ATESTADO + resumo.FERIAS + resumo.AFASTADO;
  const hora = agora.slice(11, 16);

  return (
    <div className="space-y-4">
      {feriado && (
        <Alert variant="info" title="Hoje é feriado no calendário do ERP">
          Ninguém aparece como &ldquo;sem batida&rdquo;. Quem trabalhou mesmo assim aparece como presente.
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 2xl:grid-cols-5">
        <StatCard
          icon={UserCheck}
          label="Presentes"
          loading={loading}
          value={int(resumo.presentes)}
          detail={resumo.deveriam > 0
            ? `${pct((resumo.presentes / resumo.deveriam) * 100, { decimals: 0 })} dos ${int(resumo.deveriam)} que já deveriam ter chegado`
            : "ninguém com jornada iniciada"}
        />
        <StatCard
          icon={UserX}
          label="Sem batida"
          tone={resumo.SEM_BATIDA > 0 ? "danger" : undefined}
          loading={loading}
          value={int(resumo.SEM_BATIDA)}
          detail="jornada já começou e não bateu ponto"
          onClick={() => setRecorte("SEM_BATIDA")}
        />
        <StatCard
          icon={Clock}
          label="Chegaram atrasados"
          loading={loading}
          value={int(resumo.ATRASADO)}
          detail={`mais de ${TOLERANCIA_MIN} min depois do início`}
          onClick={() => setRecorte("ATRASADO")}
        />
        <StatCard
          icon={Hourglass}
          label="Aguardando início"
          loading={loading}
          value={int(resumo.AGUARDANDO)}
          detail="jornada de hoje ainda não começou"
          onClick={() => setRecorte("AGUARDANDO")}
        />
        <StatCard
          icon={CalendarOff}
          label="Férias, afastamento e atestado"
          loading={loading}
          value={int(previstas)}
          detail={`${int(resumo.FERIAS)} férias · ${int(resumo.AFASTADO)} afastados · ${int(resumo.ATESTADO)} atestado`}
          onClick={() => setRecorte("PREVISTA")}
        />
      </div>

      <div className="grid gap-4 2xl:grid-cols-3">
        <Card className="overflow-hidden 2xl:col-span-2">
          <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Situação">
              {RECORTES.map((x) => (
                <Chip key={x.id} ativo={recorte === x.id} onClick={() => setRecorte(x.id)}>
                  {x.label}
                  {!loading && <span className="tabular opacity-80">{int(contar(x.id))}</span>}
                </Chip>
              ))}
            </div>
            <Button
              variant="outline"
              size="sm"
              className="ml-auto"
              disabled={loading || lista.length === 0}
              onClick={() => exportTabela(COLUNAS_EXPORT, lista, `presenca-agora-${agora.slice(0, 10)}`, "Agora")}
              title="Exportar a lista (com os filtros aplicados) para Excel"
            >
              <Download className="h-4 w-4" /> Exportar XLSX
            </Button>
          </div>
          <div className="max-h-[36rem] overflow-auto scrollbar-slim">
            <table className="w-full min-w-[44rem] text-sm">
              <thead className="sticky top-0 z-10 bg-muted">
                <tr className="border-b border-border">
                  <th className={TH}>Colaborador</th>
                  <th className={TH}>Chefia / gerente</th>
                  <th className={cn(TH, "hidden xl:table-cell")}>Departamento</th>
                  <th className={TH}>Jornada</th>
                  <th className={TH}>1ª batida</th>
                  <th className={TH}>Situação</th>
                  <th className={cn(TH, "text-right")}>Tempo</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 8 }).map((_, i) => (
                    <tr key={i}>
                      <td colSpan={7} className="px-3 py-2.5"><Skeleton className="h-3" /></td>
                    </tr>
                  ))
                ) : lista.length === 0 ? (
                  <tr>
                    <td colSpan={7}>
                      <EmptyState
                        icon={UserCheck}
                        title={recorte === "SEM_BATIDA" ? `Ninguém sem batida às ${hora}` : "Ninguém nesta situação"}
                        description={recorte === "SEM_BATIDA" && resumo.AGUARDANDO > 0
                          ? `${int(resumo.AGUARDANDO)} pessoas ainda não começaram a jornada.`
                          : undefined}
                      />
                    </td>
                  </tr>
                ) : (
                  lista.map((p, i) => (
                    <tr key={p.codfunc} className={cn("border-t border-border/60 hover:bg-muted", i % 2 === 1 && "bg-muted/30")}>
                      <td className="px-3 py-2">
                        <div className="flex flex-col">
                          <span className="text-xs font-medium leading-tight text-foreground">{p.nome}</span>
                          <span className="text-2xs text-muted-foreground">
                            <span className="tabular">#{p.codfunc}</span>{p.funcao && ` · ${p.funcao}`}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-col">
                          <span className="text-xs leading-tight text-foreground">{p.chefia}</span>
                          <span className="text-2xs text-muted-foreground">{p.gerente}</span>
                        </div>
                      </td>
                      <td className="hidden px-3 py-2 text-xs text-muted-foreground xl:table-cell">{p.departamento}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-xs tabular">{jornadaTexto(p)}</td>
                      <td className="px-3 py-2 text-xs tabular" title={p.batidas.length ? `Batidas de hoje: ${p.batidas.join(" · ")}` : undefined}>
                        {p.primeiraBatida ?? "—"}
                      </td>
                      <td className="px-3 py-2">
                        <Badge variant={toneBadge[STATUS_UI[p.status].tone]} className="whitespace-nowrap" title={STATUS_UI[p.status].descricao}>
                          {STATUS_UI[p.status].label}
                        </Badge>
                      </td>
                      <td className={cn("whitespace-nowrap px-3 py-2 text-right text-xs tabular", p.status === "SEM_BATIDA" && "font-semibold text-foreground")}>
                        {tempoTexto(p) || "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Por chefia</CardTitle>
            <p className="text-2xs text-muted-foreground">
              Só quem já devia ter chegado às {hora}. Clique numa chefia para filtrar.
            </p>
          </CardHeader>
          <CardContent className="p-0">
            <div className="max-h-[32rem] overflow-auto scrollbar-slim">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10 bg-muted">
                  <tr className="border-b border-border">
                    <th className={TH}>Chefia</th>
                    <th className={cn(TH, "text-right")}>Devem estar</th>
                    <th className={cn(TH, "text-right")}>Sem batida</th>
                    <th className={cn(TH, "text-right")}>Presença</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    Array.from({ length: 6 }).map((_, i) => (
                      <tr key={i}><td colSpan={4} className="px-3 py-2.5"><Skeleton className="h-3" /></td></tr>
                    ))
                  ) : porChefia.length === 0 ? (
                    <tr><td colSpan={4} className="px-3 py-6 text-center text-xs text-muted-foreground">Nenhuma jornada iniciada ainda.</td></tr>
                  ) : (
                    porChefia.map((c, i) => (
                      <tr key={c.chefia} className={cn("border-t border-border/60 hover:bg-muted", i % 2 === 1 && "bg-muted/30", chefiaAtiva === c.chefia && "bg-accent-subtle")}>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => onChefia(chefiaAtiva === c.chefia ? "" : c.chefia)}
                            className="rounded-sm text-left text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            title={chefiaAtiva === c.chefia ? "Tirar o filtro" : "Filtrar por esta chefia"}
                          >
                            {c.chefia}
                          </button>
                        </td>
                        <td className="px-3 py-2 text-right text-xs tabular">{int(c.deveriam)}</td>
                        <td className={cn("px-3 py-2 text-right text-xs tabular", c.semBatida > 0 ? "font-semibold text-destructive" : "text-muted-foreground")}>
                          {int(c.semBatida)}
                        </td>
                        <td className="px-3 py-2 text-right text-xs tabular text-muted-foreground">
                          {pct((c.presentes / c.deveriam) * 100, { decimals: 0 })}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
