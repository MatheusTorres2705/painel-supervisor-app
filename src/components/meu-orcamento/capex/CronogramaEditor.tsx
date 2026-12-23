// src/components/meu-orcamento/capex/CronogramaEditor.tsx
// Cronograma e cash out da One Page (slide 10): cada marco com a entrega
// prevista, a data de pagamento e o valor. Marco e pagamento podem ter datas
// diferentes; o Financeiro precisa da data de saída de caixa. A soma dos
// pagamentos tem de fechar com o CAPEX solicitado. Cópia de painel-diretoria
// (components/capex/CronogramaEditor.tsx).
import { Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { brl } from "@/lib/formatDiretoria";
import { cn } from "@/lib/utils";
import { TD, TDN, TH, THEAD_TR, THN } from "../estilo";
import { campoCls, lerNumero, novoMarco, type MarcoForm } from "./formulario";

export function CronogramaEditor({ marcos, onChange, capex }: {
  marcos: MarcoForm[]; onChange: (m: MarcoForm[]) => void; capex: number | null;
}) {
  const muda = (chave: string, p: Partial<MarcoForm>) => onChange(marcos.map(m => (m.chave === chave ? { ...m, ...p } : m)));
  const total = marcos.reduce((a, m) => a + (lerNumero(m.valor) ?? 0), 0);
  const fecha = capex != null && Math.abs(total - capex) <= 0.005;
  return (
    <div className="space-y-2 sm:col-span-2">
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full min-w-[36rem] text-sm">
          <caption className="sr-only">Cronograma e cash out</caption>
          <thead>
            <tr className={THEAD_TR}>
              <th className={cn(TH, "min-w-[8rem] px-2")}>Marco</th>
              <th className={cn(TH, "px-2")}>Entrega prevista</th>
              <th className={cn(TH, "px-2")}>Pagamento</th>
              <th className={cn(THN, "px-2")}>R$</th>
              <th className="w-11 py-2"><span className="sr-only">Remover</span></th>
            </tr>
          </thead>
          <tbody>
            {marcos.map((m, i) => (
              <tr key={m.chave} className="border-t border-border/60">
                <td className="px-2 py-1.5">
                  <input aria-label={`Marco ${i + 1}`} value={m.marco} maxLength={400} onChange={e => muda(m.chave, { marco: e.target.value })}
                    className={campoCls} placeholder={i === 0 ? "Pedido / sinal" : ""} />
                </td>
                <td className="px-2 py-1.5">
                  <input type="date" aria-label={`Entrega prevista do marco ${i + 1}`} value={m.dtMarco}
                    onChange={e => muda(m.chave, { dtMarco: e.target.value })} className={cn(campoCls, "w-[9rem] px-2")} />
                </td>
                <td className="px-2 py-1.5">
                  <input type="date" aria-label={`Data de pagamento do marco ${i + 1}`} value={m.dtPagto}
                    onChange={e => muda(m.chave, { dtPagto: e.target.value })} className={cn(campoCls, "w-[9rem] px-2")} />
                </td>
                <td className="px-2 py-1.5">
                  <input aria-label={`Valor do marco ${i + 1}`} value={m.valor} inputMode="decimal"
                    onChange={e => muda(m.chave, { valor: e.target.value })}
                    aria-invalid={m.valor.trim() !== "" && lerNumero(m.valor) == null}
                    className={cn(campoCls, "tabular w-28 text-right")} />
                </td>
                <td className="py-1.5 pr-1 text-center">
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remover o marco ${i + 1}`}
                    onClick={() => onChange(marcos.filter(x => x.chave !== m.chave))}>
                    <Trash2 aria-hidden="true" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-border bg-muted font-semibold">
              <td className={TD} colSpan={3}>Total</td>
              <td className={cn(TDN, capex != null && !fecha && marcos.length > 0 && "text-destructive")}>{brl(total)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...marcos, novoMarco()])}>
          <Plus aria-hidden="true" /> Marco
        </Button>
        {capex != null && marcos.length > 0 && (
          <span className={cn("text-sm", fecha ? "text-muted-foreground" : "text-destructive")}>
            {fecha ? "Os pagamentos fecham com o CAPEX solicitado."
              : capex > total ? `Faltam ${brl(capex - total)} para fechar com o CAPEX solicitado.`
              : `Os pagamentos passam do CAPEX solicitado em ${brl(total - capex)}.`}
          </span>
        )}
      </div>
    </div>
  );
}
