// src/components/meu-orcamento/capex/OnePageVista.tsx
// A One Page no formato da ficha do workshop (slide 28, "ONE PAGE | Aprovação
// de Projeto CAPEX"): cabeçalho, 01 Justificativa e escopo, 02 Investimento e
// retorno, 03 Execução e riscos, e a decisão. É a leitura da One Page que não
// se edita mais. Cópia de painel-diretoria (components/capex/OnePageVista.tsx).
import * as React from "react";

import { brl, DASH, num, pct } from "@/lib/formatDiretoria";
import { cn } from "@/lib/utils";
import {
  NOME_ORCADO, NOME_STATUS, NOME_TIPO, faixaHrn, hrn, usaRetorno,
  type FatoresHrn, type OrcadoCapex, type Retorno, type StatusCapex, type TipoCapex,
} from "@/orcamento/capex";
import { fmtHrn, fmtPayback, isoParaBr } from "./formulario";

export type DadosVista = {
  codigo: string; titulo: string; tipo: TipoCapex; orcado: OrcadoCapex; status: StatusCapex | null; revisao: number;
  /** Data da ficha: última alteração, "DD/MM/YYYY". */
  data: string;
  area: string; responsavel: string; prioridade: string; modelo: string;
  problema: string; escopo: string; impacto: string;
  kpi: string; kpiAtual: number | null; kpiMeta: number | null;
  hrnAtual: FatoresHrn; hrnResidual: FatoresHrn;
  valor: number | null; saldo: number | null; retorno: Retorno | null; composicao: string;
  /** Datas "YYYY-MM-DD". */
  marcos: { marco: string; dtMarco: string; dtPagto: string; valor: number | null }[];
  riscos: string; validacao: string;
  aprovacao: { valor: number | null; data: string; quem: string; condicoes: string } | null;
  ultimaDecisao: { acao: string; parecer: string; quem: string; dh: string } | null;
};

/** Inteiro sem casas (1.000), fração com duas (0,85). */
const numKpi = (x: number | null) => num(x, { decimals: x != null && !Number.isInteger(x) ? 2 : 0 });

const Rotulo = ({ children }: { children: React.ReactNode }) => (
  <div className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground">{children}</div>
);

function Texto({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="space-y-0.5">
      <Rotulo>{rotulo}</Rotulo>
      <p className={cn("whitespace-pre-line text-sm", !valor && "text-muted-foreground")}>{valor || "Não preenchido"}</p>
    </div>
  );
}

function Numero({ rotulo, valor, destaque }: { rotulo: string; valor: string; destaque?: "bad" | "ok" }) {
  return (
    <div className="rounded-md border border-border p-2">
      <Rotulo>{rotulo}</Rotulo>
      <div className={cn("tabular text-base font-semibold", destaque === "bad" && "text-destructive", destaque === "ok" && "text-success")}>{valor}</div>
    </div>
  );
}

function Bloco({ numero, titulo, children, className }: { numero: string; titulo: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 space-y-3 rounded-lg border border-border bg-card p-3", className)}>
      <h3 className="text-sm font-semibold"><span className="tabular text-muted-foreground">{numero}</span> {titulo}</h3>
      {children}
    </section>
  );
}

export function OnePageVista({ v }: { v: DadosVista }) {
  const seg = v.tipo === "S";
  const hA = hrn(v.hrnAtual), hR = hrn(v.hrnResidual);
  const fA = faixaHrn(hA), fR = faixaHrn(hR);
  const totalMarcos = v.marcos.reduce((a, m) => a + (m.valor ?? 0), 0);
  /** Reprovada ou cancelada não consome a verba: o "saldo depois" não existe. */
  const semConsumo = v.status === "N" || v.status === "X";
  const depois = !semConsumo && v.orcado === "P" && v.saldo != null && v.valor != null ? v.saldo - v.valor : null;
  return (
    <article className="space-y-3">
      <header className="space-y-2 rounded-lg border border-border bg-card p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">ONE PAGE · Aprovação de projeto CAPEX</h2>
          <span className="text-sm text-muted-foreground">{v.status ? NOME_STATUS[v.status] : "Rascunho não gravado"}</span>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <div><Rotulo>Projeto / ID</Rotulo><div className="text-sm font-semibold">{v.codigo || "Sem código"} · {v.titulo || "Sem título"}</div></div>
          <div><Rotulo>Fábrica / área</Rotulo><div className="text-sm">{v.area || DASH}</div></div>
          <div><Rotulo>Responsável</Rotulo><div className="text-sm">{v.responsavel || DASH}</div></div>
          <div><Rotulo>Data / revisão</Rotulo><div className="tabular text-sm">{v.data || DASH} · Rev. {String(v.revisao).padStart(2, "0")}</div></div>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span><span className="text-muted-foreground">Tipo:</span> {NOME_TIPO[v.tipo]}{v.modelo ? ` · ${v.modelo}` : ""}</span>
          <span><span className="text-muted-foreground">Budget:</span> {NOME_ORCADO[v.orcado]}</span>
          <span><span className="text-muted-foreground">Prioridade:</span> {v.prioridade || DASH}</span>
        </div>
      </header>

      <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
        <Bloco numero="01" titulo="Justificativa e escopo">
          <Texto rotulo="Problema / oportunidade" valor={v.problema} />
          <Texto rotulo="Escopo / solução proposta" valor={v.escopo} />
          {seg ? (
            <div className="space-y-1">
              <Rotulo>HRN (segurança)</Rotulo>
              <table className="w-full text-sm">
                <thead><tr className="text-muted-foreground"><th className="text-left font-normal" /><th className="text-right font-normal">Atual</th><th className="text-right font-normal">Residual*</th></tr></thead>
                <tbody>
                  <tr><td>HRN</td><td className="tabular text-right">{fmtHrn(hA)}</td><td className="tabular text-right">{fmtHrn(hR)}</td></tr>
                  <tr><td>Grau</td><td className="text-right">{fA?.grau ?? DASH}</td><td className="text-right">{fR?.grau ?? DASH}</td></tr>
                  <tr><td>Prioridade</td><td className="text-right">{fA?.prioridade ?? DASH}</td><td className="text-right">{fR?.prioridade ?? DASH}</td></tr>
                </tbody>
              </table>
              <p className="text-2xs text-muted-foreground">*Residual estimado: o SESMT valida depois da implantação.</p>
            </div>
          ) : (
            <div className="space-y-1">
              <Rotulo>Indicador de resultado (KPI)</Rotulo>
              <table className="w-full text-sm">
                <thead><tr className="text-muted-foreground"><th className="text-left font-normal">Indicador</th><th className="text-right font-normal">Atual</th><th className="text-right font-normal">Meta</th></tr></thead>
                <tbody><tr><td>{v.kpi || DASH}</td><td className="tabular text-right">{numKpi(v.kpiAtual)}</td><td className="tabular text-right">{numKpi(v.kpiMeta)}</td></tr></tbody>
              </table>
            </div>
          )}
          <Texto rotulo="Impacto de não executar" valor={v.impacto} />
        </Bloco>

        <Bloco numero="02" titulo="Investimento e retorno">
          <div className="grid grid-cols-2 gap-2">
            <Numero rotulo="CAPEX solicitado" valor={brl(v.valor)} />
            <Numero rotulo="Budget disponível" valor={v.saldo == null ? "Sem verba" : brl(v.saldo)} />
            {usaRetorno(v.tipo) ? (
              <>
                <Numero rotulo="Benefício líquido anual" valor={brl(v.retorno?.liquidoAnual)} />
                <Numero rotulo="Payback" valor={fmtPayback(v.retorno)} destaque={v.retorno ? (v.retorno.atende ? "ok" : "bad") : undefined} />
                <Numero rotulo="ROI anual simples" valor={v.retorno ? pct(v.retorno.roiPct, { decimals: 1 }) : DASH} />
              </>
            ) : (
              <>
                <Numero rotulo="Benefício líquido anual" valor="N/A" />
                <Numero rotulo="Payback" valor="N/A" />
                <Numero rotulo="ROI anual simples" valor="N/A" />
              </>
            )}
            <Numero rotulo={v.orcado === "E" ? "Extra" : "Saldo depois deste"} valor={v.orcado === "E" ? "Fora da verba" : semConsumo ? "Não consome a verba" : brl(depois)}
              destaque={depois != null && depois < -0.005 ? "bad" : undefined} />
          </div>
          <Texto rotulo="Composição do CAPEX / premissas do retorno" valor={v.composicao} />
          <p className="text-2xs text-muted-foreground">
            {seg ? "Segurança: HRN atual e residual; payback não se aplica a proteção obrigatória."
              : "Payback menor que 12 meses. ROI anual = benefício líquido anual ÷ CAPEX × 100."}
          </p>
        </Bloco>

        <Bloco numero="03" titulo="Execução e riscos" className="lg:col-span-2 2xl:col-span-1">
          <div className="space-y-1">
            <Rotulo>Cronograma / cash out</Rotulo>
            <table className="w-full text-sm">
              <thead><tr className="text-muted-foreground"><th className="text-left font-normal">Marco</th><th className="pl-2 text-right font-normal">Entrega</th><th className="pl-2 text-right font-normal">Pagamento</th><th className="pl-2 text-right font-normal">R$</th></tr></thead>
              <tbody>
                {v.marcos.length ? v.marcos.map((m, i) => (
                  <tr key={i}>
                    <td className="align-top">{m.marco || DASH}</td>
                    <td className="tabular whitespace-nowrap pl-2 text-right align-top">{isoParaBr(m.dtMarco) || DASH}</td>
                    <td className="tabular whitespace-nowrap pl-2 text-right align-top">{isoParaBr(m.dtPagto) || DASH}</td>
                    <td className="tabular whitespace-nowrap pl-2 text-right align-top">{num(m.valor, { decimals: 0 })}</td>
                  </tr>
                )) : <tr><td colSpan={4} className="text-muted-foreground">Sem marcos</td></tr>}
              </tbody>
              {v.marcos.length > 0 && (
                <tfoot><tr className="font-semibold"><td colSpan={3}>Total</td><td className="tabular whitespace-nowrap pl-2 text-right">{num(totalMarcos, { decimals: 0 })}</td></tr></tfoot>
              )}
            </table>
          </div>
          <Texto rotulo="Principais riscos / contramedidas" valor={v.riscos} />
          <Texto rotulo="Critério de validação do benefício" valor={v.validacao} />
        </Bloco>
      </div>

      <section className="space-y-2 rounded-lg border border-border bg-card p-3">
        <h3 className="text-sm font-semibold">Decisão</h3>
        {v.aprovacao ? (
          <div className="grid gap-2 text-sm sm:grid-cols-3">
            <div><Rotulo>Aprovado</Rotulo><div className="tabular font-semibold">{brl(v.aprovacao.valor)} · {NOME_ORCADO[v.orcado]}</div></div>
            <div><Rotulo>Diretoria</Rotulo><div>{v.aprovacao.quem || DASH} · {v.aprovacao.data || DASH}</div></div>
            <div className="sm:col-span-3"><Texto rotulo="Condições / prazo" valor={v.aprovacao.condicoes} /></div>
          </div>
        ) : v.ultimaDecisao ? (
          <p className="text-sm">{v.ultimaDecisao.acao} por {v.ultimaDecisao.quem || DASH} em {v.ultimaDecisao.dh}{v.ultimaDecisao.parecer ? `: ${v.ultimaDecisao.parecer}` : "."}</p>
        ) : (
          <p className="text-sm text-muted-foreground">A Diretoria aprova, devolve para revisão ou reprova depois do envio.</p>
        )}
      </section>
    </article>
  );
}
