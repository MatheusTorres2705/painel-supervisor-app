// src/components/meu-orcamento/GraficoMensal.tsx
// Orçado × realizado mês a mês, num eixo só (mesma unidade). O realizado só
// aparece nos meses fechados: o mês corrente ainda recebe lançamento.
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { brl, compact, DASH } from "@/lib/formatDiretoria";
import { MESES_CURTO } from "@/lib/datetime";
import { axisProps, barRadius, chartSemantic, gridProps, legendProps, token, tooltipProps } from "@/lib/chartTheme";
import type { LinhaDRE } from "@/orcamento/regras";

export function GraficoMensal({ total, fechados }: { total: LinhaDRE; fechados: number }) {
  const dados = Array.from({ length: 12 }, (_, m) => ({
    mes: MESES_CURTO[m + 1],
    orcado: total.orc[m] ?? 0,
    realizado: m + 1 <= fechados ? total.real[m] : null,
  }));
  return (
    <div className="h-56 md:h-64 2xl:h-72">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={dados} margin={{ top: 8, right: 16, left: 8, bottom: 0 }} barGap={2}>
          <CartesianGrid {...gridProps} />
          <XAxis {...axisProps} dataKey="mes" tickMargin={8} />
          <YAxis {...axisProps} width={56} tickFormatter={v => compact(Number(v))} />
          <Tooltip {...tooltipProps} formatter={v => (v == null ? DASH : brl(Number(v)))} />
          <Legend {...legendProps} formatter={v => <span style={{ color: token("muted-foreground") }}>{v}</span>} />
          <Bar dataKey="orcado" name="Orçado" fill={token("muted-foreground", 0.35)} radius={barRadius.vertical} maxBarSize={22} isAnimationActive={false} />
          <Bar dataKey="realizado" name="Realizado" fill={chartSemantic.primary} radius={barRadius.vertical} maxBarSize={22} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
