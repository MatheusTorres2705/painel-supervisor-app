// src/components/meu-orcamento/DreTabela.tsx
// O DRE dos centros do gestor: grupo → pacote → natureza, com o orçado do
// ano, o orçado e o realizado até o último mês fechado e o desvio. Abre por
// nível, como o DRE da área na diretoria; a natureza abre o detalhe até o
// documento (DetalheNatureza).
import * as React from "react";
import { ChevronRight } from "lucide-react";

import { brl, DASH, pct } from "@/lib/formatDiretoria";
import { MESES_CURTO } from "@/lib/datetime";
import { toneText } from "@/lib/tone";
import { cn } from "@/lib/utils";
import { totais, type LinhaDRE } from "@/orcamento/regras";
import { brlSinal, TD, TDN, TH, THEAD_CLS, THEAD_TR, THN, tomDoDesvio } from "./estilo";

/** Reais inteiros: o número continua completo e a tabela cabe no tablet. */
const R0 = { decimals: 0 } as const;

export function DreTabela({ dre, fechados, onAbrir }: {
  dre: LinhaDRE[];
  fechados: number;
  /** Abre o detalhe de uma natureza. Sem mês fechado não há o que detalhar. */
  onAbrir?: (l: LinhaDRE) => void;
}) {
  const [abertos, setAbertos] = React.useState<ReadonlySet<string>>(() => new Set(dre.filter(l => l.tipo === "grupo").map(l => l.id)));
  const alternar = (id: string) => setAbertos(s => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const ate = fechados ? `jan–${MESES_CURTO[fechados].toLowerCase()}` : "";

  const linhas: { l: LinhaDRE; nivel: number }[] = [];
  const visitar = (l: LinhaDRE, nivel: number) => {
    linhas.push({ l, nivel });
    if (l.filhos && abertos.has(l.id)) for (const f of l.filhos) visitar(f, nivel + 1);
  };
  for (const l of dre) visitar(l, 0);

  return (
    <div className="max-h-[36rem] overflow-auto">
      <table className="w-full min-w-[42rem] text-sm">
        <thead className={THEAD_CLS}>
          <tr className={THEAD_TR}>
            <th className={cn(TH, "min-w-[15rem]")}>Linha</th>
            <th className={cn(THN, "hidden xl:table-cell")}>Orçado no ano</th>
            <th className={THN}>Orçado {ate}</th>
            <th className={THN}>Realizado {ate}</th>
            <th className={THN}>Desvio</th>
            <th className={cn(THN, "hidden lg:table-cell")}>%</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map(({ l, nivel }) => {
            const ano = totais(l, 1, 12, fechados);
            const t = totais(l, 1, fechados, fechados);
            const abre = !!l.filhos?.length;
            const total = l.tipo === "total";
            const semReal = fechados > 0 && t.real == null;
            return (
              <tr key={l.id} className={cn(
                "border-t border-border/60",
                total ? "bg-muted font-semibold" : l.tipo === "grupo" ? "bg-muted/40 font-medium" : "bg-card",
              )}>
                <td className={TD}>
                  <div className="flex flex-wrap items-center gap-x-2" style={{ paddingLeft: `${nivel * 1.25 + (abre ? 0 : 1.25)}rem` }}>
                    {abre ? (
                      <button type="button" onClick={() => alternar(l.id)} aria-expanded={abertos.has(l.id)}
                        className="-ml-0.5 flex items-center gap-1 rounded text-left hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        <ChevronRight className={cn("h-4 w-4 shrink-0 transition-transform", abertos.has(l.id) && "rotate-90")} aria-hidden="true" />
                        <span>{l.rotulo}</span>
                      </button>
                    ) : onAbrir && fechados > 0 && l.tipo === "natureza" ? (
                      <button type="button" onClick={() => onAbrir(l)} title="Ver os lançamentos até o documento"
                        className="rounded text-left text-muted-foreground underline decoration-dotted underline-offset-4 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        {l.rotulo}
                      </button>
                    ) : (
                      <span className={cn(nivel > 1 && "text-muted-foreground")}>{l.rotulo}</span>
                    )}
                    {l.semLeitura ? <span className="text-2xs font-normal text-warning">sem leitura do realizado</span> : null}
                  </div>
                </td>
                <td className={cn(TDN, "hidden xl:table-cell")}>{brl(ano.orc, R0)}</td>
                <td className={TDN}>{fechados ? brl(t.orcComparavel, R0) : DASH}</td>
                <td className={TDN}>{semReal || !fechados ? DASH : brl(t.real, R0)}</td>
                <td className={cn(TDN, toneText[tomDoDesvio(t.desvio)])}>{brlSinal(t.desvio, R0)}</td>
                <td className={cn(TDN, "hidden lg:table-cell text-muted-foreground")}>
                  {t.pctDesvio == null ? (t.desvio != null && t.desvio > 0.5 ? "sem meta" : DASH) : pct(t.pctDesvio, { signed: true })}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
