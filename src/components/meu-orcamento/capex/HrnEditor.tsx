// src/components/meu-orcamento/capex/HrnEditor.tsx
// HRN de Segurança (slides 21 a 23): os quatro fatores do risco atual e do
// residual estimado, com o resultado, o grau e a prioridade calculados na
// hora. Cópia de painel-diretoria (components/capex/HrnEditor.tsx).
import { Select } from "@/components/ui/select";
import { num, pct } from "@/lib/formatDiretoria";
import { CHAVES_HRN, FATORES_HRN, faixaHrn, hrn, type ChaveHrn, type FatoresHrn } from "@/orcamento/capex";
import { Campo } from "./Campos";
import { fmtHrn } from "./formulario";

function BlocoHrn({ titulo, fatores, onChange }: { titulo: string; fatores: FatoresHrn; onChange: (f: FatoresHrn) => void }) {
  const h = hrn(fatores);
  const faixa = faixaHrn(h);
  return (
    <fieldset className="space-y-2 rounded-md border border-border p-3">
      <legend className="px-1 text-sm font-semibold">{titulo}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {CHAVES_HRN.map((k: ChaveHrn) => (
          <Campo key={k} label={FATORES_HRN[k].nome}>
            {p => (
              <Select {...p} value={fatores[k] ?? ""}
                onChange={e => onChange({ ...fatores, [k]: e.target.value === "" ? null : Number(e.target.value) })}>
                <option value="">Escolha</option>
                {FATORES_HRN[k].opcoes.map(o => (
                  <option key={o.valor} value={o.valor}>{num(o.valor, { decimals: o.valor < 1 ? 3 : o.valor % 1 ? 1 : 0 })} · {o.rotulo}</option>
                ))}
              </Select>
            )}
          </Campo>
        ))}
      </div>
      <p className="text-sm" aria-live="polite">
        {h == null
          ? <span className="text-muted-foreground">HRN: escolha os quatro fatores.</span>
          : <>HRN <span className="tabular font-semibold">{fmtHrn(h)}</span>{faixa && <> · {faixa.grau} · <span className="font-semibold">{faixa.prioridade}</span> · {faixa.direcionamento}</>}</>}
      </p>
    </fieldset>
  );
}

export function HrnEditor({ atual, residual, onAtual, onResidual }: {
  atual: FatoresHrn; residual: FatoresHrn; onAtual: (f: FatoresHrn) => void; onResidual: (f: FatoresHrn) => void;
}) {
  const hA = hrn(atual), hR = hrn(residual);
  return (
    <div className="space-y-2 sm:col-span-2">
      <div className="grid gap-3 xl:grid-cols-2">
        <BlocoHrn titulo="HRN atual" fatores={atual} onChange={onAtual} />
        <BlocoHrn titulo="HRN residual estimado" fatores={residual} onChange={onResidual} />
      </div>
      {hA != null && hR != null && hA > 0 && (
        <p className="text-sm text-muted-foreground">
          Redução estimada de {pct((1 - hR / hA) * 100, { decimals: 1 })} ({num(hA - hR, { decimals: 2 })} pontos).
          O SESMT valida o residual depois da implantação.
        </p>
      )}
    </div>
  );
}
