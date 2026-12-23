// src/components/presenca/GraficosPresenca.tsx
// Aba "Gráficos gerenciais": evolução diária, composição por tipo e os rankings
// de gerente e chefia. Diferenças em relação à tela do RH, de propósito:
//  · a evolução é em barras empilhadas por tipo, não uma linha do total — com
//    um dia só, a linha do RH virava um ponto solto num eixo de 169h a 191h;
//  · a composição é uma barra 100% com os números ao lado, no lugar da rosca:
//    três fatias se comparam melhor por comprimento do que por ângulo;
//  · os rankings também separam o tipo — 10h de atraso e 10h de falta pedem
//    conversas diferentes com a chefia.
import React from "react";
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3 } from "lucide-react";

import { horasMin, ranking, resumir, serieDiaria, TIPOS, TIPO_UI, type MinutosPorTipo, type Ocorrencia } from "@/lib/presenca";
import { int, pct } from "@/lib/formatDiretoria";
import { axisProps, gridProps, token } from "@/lib/chartTheme";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/patterns/EmptyState";
import { MarcaTipo } from "@/components/presenca/MarcaTipo";

const TOP_RANKING = 12;
/* Separação de 2px entre segmentos empilhados, na cor do cartão. */
const GAP = { stroke: token("card"), strokeWidth: 2 };
const eixoHoras = (min: number) => `${int(min / 60)}h`;
const ALTURA_EVOLUCAO = 288;

/**
 * Marcas do eixo em horas inteiras e redondas (0, 20h, 40h, 60h), em minutos —
 * a escala automática do Recharts dividia os minutos e saía 14h, 28h, 43h.
 */
function ticksHoras(maxMin: number, alvo = 5): number[] {
  const maxH = Math.max(maxMin / 60, 1);
  const bruto = maxH / alvo;
  const pot = bruto < 1 ? 1 : 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 5, 10].map((m) => m * pot).find((p) => p >= bruto) ?? 10 * pot;
  return Array.from({ length: Math.ceil(maxH / passo) + 1 }, (_, i) => i * passo * 60);
}

type ComTipos = MinutosPorTipo & { total: number };
type TooltipProps<T> = { active?: boolean; payload?: ReadonlyArray<{ payload: T }>; label?: string | number };

function TooltipTipos({ active, payload, label }: TooltipProps<ComTipos & { pessoas?: number; nome?: string }>) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="min-w-[11rem] rounded-md border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-overlay">
      <div className="mb-1 font-semibold text-foreground">{d.nome ?? label}</div>
      {TIPOS.map((t) => (
        <div key={t} className="flex items-center justify-between gap-4">
          <MarcaTipo tipo={t} plural />
          <span className="tabular">{horasMin(d[t])}</span>
        </div>
      ))}
      <div className="mt-1 flex justify-between gap-4 border-t border-border pt-1 font-semibold text-foreground">
        <span>Total</span>
        <span className="tabular">{horasMin(d.total)}</span>
      </div>
      {d.pessoas != null && <div className="mt-0.5 text-2xs text-muted-foreground">{int(d.pessoas)} colaboradores</div>}
    </div>
  );
}

function barrasPorTipo(layout: "horizontal" | "vertical") {
  return TIPOS.map((t) => (
    <Bar
      key={t}
      dataKey={t}
      name={TIPO_UI[t].plural}
      stackId="tipo"
      fill={TIPO_UI[t].cor}
      {...GAP}
      maxBarSize={layout === "horizontal" ? 48 : 22}
      isAnimationActive={false}
    />
  ));
}

/** Legenda dos tipos, na ordem da pilha (falta, atraso, atestado). */
function LegendaTipos() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {TIPOS.map((t) => <MarcaTipo key={t} tipo={t} plural />)}
    </div>
  );
}

function Painel({ titulo, legenda, children, className }: {
  titulo: string; legenda?: boolean; children: React.ReactNode; className?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-x-4 gap-y-1 space-y-0 pb-2">
        <CardTitle className="text-base">{titulo}</CardTitle>
        {legenda && <LegendaTipos />}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Ranking({ rows, chave, rotulo }: { rows: Ocorrencia[]; chave: (o: Ocorrencia) => string; rotulo: string }) {
  const todos = React.useMemo(() => ranking(rows, chave), [rows, chave]);
  const dados = todos.slice(0, TOP_RANKING);
  const altura = Math.max(120, dados.length * 34 + 32);
  const ticks = ticksHoras(Math.max(0, ...dados.map((d) => d.total)));
  return (
    <>
      <BarChart responsive style={{ width: "100%", height: altura }} data={dados} layout="vertical"
        margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
        <CartesianGrid {...gridProps} horizontal={false} vertical />
        <XAxis {...axisProps} type="number" ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={eixoHoras} />
        <YAxis {...axisProps} type="category" dataKey="nome" width={132} interval={0}
          tickFormatter={(v: string) => (v.length > 18 ? `${v.slice(0, 17)}…` : v)} />
        <Tooltip content={<TooltipTipos />} cursor={{ fill: token("muted-foreground", 0.08) }} />
        {barrasPorTipo("vertical")}
      </BarChart>
      {todos.length > TOP_RANKING && (
        <p className="mt-2 text-2xs text-muted-foreground">
          Os {TOP_RANKING} {rotulo} com mais horas, de {int(todos.length)}.
        </p>
      )}
    </>
  );
}

const porGerente = (o: Ocorrencia) => o.gerente;
const porChefia = (o: Ocorrencia) => o.chefia;

export function GraficosPresenca({
  rows,
  ini,
  fim,
  loading,
}: {
  rows: Ocorrencia[];
  ini: string;
  fim: string;
  loading: boolean;
}) {
  const serie = React.useMemo(() => serieDiaria(rows, ini, fim), [rows, ini, fim]);
  const resumo = React.useMemo(() => resumir(rows), [rows]);
  const ticksSerie = React.useMemo(() => ticksHoras(Math.max(0, ...serie.map((d) => d.total))), [serie]);

  if (loading) {
    return (
      <div className="grid gap-4 xl:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-72 w-full rounded-xl" />)}
      </div>
    );
  }
  if (rows.length === 0) {
    return (
      <Card>
        <EmptyState icon={BarChart3} title="Nenhuma ocorrência no período" />
      </Card>
    );
  }

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <Painel titulo="Evolução diária das horas de ausência" legenda>
        <BarChart responsive style={{ width: "100%", height: ALTURA_EVOLUCAO }} data={serie}
          margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis {...axisProps} dataKey="label" tickMargin={8} interval="preserveStartEnd" />
          <YAxis {...axisProps} ticks={ticksSerie} domain={[0, ticksSerie[ticksSerie.length - 1]]}
            tickFormatter={eixoHoras} width={48} />
          <Tooltip content={<TooltipTipos />} cursor={{ fill: token("muted-foreground", 0.08) }} />
          {barrasPorTipo("horizontal")}
        </BarChart>
      </Painel>

      <Painel titulo="Composição por tipo de ausência">
        <div className="space-y-5">
          {/* Barra 100%: cada segmento é a parte do tipo no total de horas. */}
          <div className="flex h-4 w-full gap-0.5 overflow-hidden rounded-[4px]" role="img"
            aria-label={TIPOS.map((t) => `${TIPO_UI[t].plural} ${pct((resumo.porTipo[t].minutos / resumo.minutos) * 100, { decimals: 0 })}`).join(", ")}>
            {TIPOS.filter((t) => resumo.porTipo[t].minutos > 0).map((t) => (
              <div key={t} style={{ width: `${(resumo.porTipo[t].minutos / resumo.minutos) * 100}%`, backgroundColor: TIPO_UI[t].cor }} />
            ))}
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-2xs uppercase tracking-wide text-muted-foreground">
                <th className="py-1.5 text-left font-medium">Tipo</th>
                <th className="py-1.5 text-right font-medium">Horas</th>
                <th className="py-1.5 text-right font-medium">% das horas</th>
                <th className="py-1.5 text-right font-medium">Registros</th>
                <th className="py-1.5 text-right font-medium">Colaboradores</th>
              </tr>
            </thead>
            <tbody>
              {TIPOS.map((t) => {
                const r = resumo.porTipo[t];
                return (
                  <tr key={t} className="border-b border-border/60">
                    <td className="py-2"><MarcaTipo tipo={t} plural /></td>
                    <td className="py-2 text-right text-xs font-semibold tabular text-foreground">{horasMin(r.minutos)}</td>
                    <td className="py-2 text-right text-xs tabular text-muted-foreground">
                      {pct(resumo.minutos > 0 ? (r.minutos / resumo.minutos) * 100 : 0, { decimals: 0 })}
                    </td>
                    <td className="py-2 text-right text-xs tabular text-muted-foreground">{int(r.registros)}</td>
                    <td className="py-2 text-right text-xs tabular text-muted-foreground">{int(r.pessoas)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="font-semibold text-foreground">
                <td className="py-2 text-xs">Total</td>
                <td className="py-2 text-right text-xs tabular">{horasMin(resumo.minutos)}</td>
                <td className="py-2 text-right text-xs tabular">100%</td>
                <td className="py-2 text-right text-xs tabular">{int(resumo.registros)}</td>
                <td className="py-2 text-right text-xs tabular">{int(resumo.pessoas)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Painel>

      <Painel titulo="Ranking de gerentes (horas)" legenda>
        <Ranking rows={rows} chave={porGerente} rotulo="gerentes" />
      </Painel>

      <Painel titulo="Ranking de chefias (horas)" legenda>
        <Ranking rows={rows} chave={porChefia} rotulo="chefias" />
      </Painel>
    </div>
  );
}
