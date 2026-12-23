// src/components/meu-orcamento/Impactos.tsx
// Os três impactos do gestor: no EBIT da empresa, na tarifa da planta e o
// CAPEX (execução e o retorno prometido). As regras estão em
// orcamento/regras.ts e orcamento/resumo.ts; aqui só a apresentação.
import * as React from "react";
import { Factory, HardHat, Landmark, type LucideIcon } from "lucide-react";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { brl, brlAuto, DASH, int, num } from "@/lib/formatDiretoria";
import { MESES_LONGO } from "@/lib/datetime";
import { toneText, type Tone } from "@/lib/tone";
import { cn } from "@/lib/utils";
import type { ResumoCapex, ResumoOrcamento } from "@/orcamento/resumo";
import { brlSinal, tomDoImpacto } from "./estilo";

function Cartao({ icon: Icon, titulo, valor, tom, sub, children, loading }: {
  icon: LucideIcon;
  titulo: string;
  valor: React.ReactNode;
  tom?: Tone;
  sub?: React.ReactNode;
  children?: React.ReactNode;
  loading?: boolean;
}) {
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-center gap-2">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent-subtle text-accent">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <p className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">{titulo}</p>
      </div>
      {loading ? (
        <div className="space-y-2"><Skeleton className="h-8 w-32" /><Skeleton className="h-3 w-48" /></div>
      ) : (
        <>
          <div className="space-y-1">
            <p className={cn("tabular text-2xl font-semibold leading-none", tom ? toneText[tom] : "text-foreground")}>{valor}</p>
            {sub ? <p className="text-2xs text-muted-foreground">{sub}</p> : null}
          </div>
          {children ? <div className="space-y-1.5 border-t border-border pt-3 text-2xs text-muted-foreground">{children}</div> : null}
        </>
      )}
    </Card>
  );
}

function Linha({ rotulo, valor, tom }: { rotulo: React.ReactNode; valor: React.ReactNode; tom?: Tone }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="min-w-0">{rotulo}</span>
      <span className={cn("tabular shrink-0 font-medium", tom ? toneText[tom] : "text-foreground")}>{valor}</span>
    </div>
  );
}

export function ImpactoEbit({ r, loading }: { r: ResumoOrcamento | null; loading: boolean }) {
  const e = r?.ebit;
  const ate = r && r.fechados ? MESES_LONGO[r.fechados].toLowerCase() : "";
  return (
    <Cartao icon={Landmark} titulo="Impacto no EBIT" loading={loading || !r}
      valor={e?.impacto == null ? DASH : brlSinal(e.impacto, { decimals: 0 })} tom={tomDoImpacto(e?.impacto ?? null)}
      sub={e?.motivo ?? "Budget do ano − Forecast do ano. Negativo: o resultado da empresa cai esse tanto."}>
      {e && r && (
        <>
          <Linha rotulo="Budget do ano" valor={r.semMeta ? "sem meta" : brl(e.budgetAno, { decimals: 0 })} />
          <Linha rotulo={`Forecast (real até ${ate || "o último mês fechado"} + orçado do resto)`}
            valor={e.forecast == null ? DASH : brl(e.forecast, { decimals: 0 })} />
          {r.acoes && r.acoes.length > 0 && (
            <Linha
              rotulo={`${int(r.acoes.length)} ${r.acoes.length === 1 ? "ação em aberto pode" : "ações em aberto podem"} mudar o forecast (não somado)`}
              valor={brlSinal(r.efeitoAcoes, { decimals: 0 })} tom={tomDoImpacto(r.efeitoAcoes)} />
          )}
        </>
      )}
    </Cartao>
  );
}

export function ImpactoTarifa({ r, loading, horasErro }: { r: ResumoOrcamento | null; loading: boolean; horasErro: string | null }) {
  const bases = r?.tarifaPorBase ?? [];
  const fora = (r?.centros ?? []).filter(c => c.tarifa.base === "fora").length;
  const semPlanta = (r?.centros ?? []).filter(c => c.tarifa.base === "semPlanta").length;
  const principal = bases[0];
  let sub: string;
  if (!r) sub = "";
  else if (horasErro) sub = `As horas apontadas não puderam ser lidas: ${horasErro}`;
  else if (r.fechados < 1) sub = "O ano ainda não tem mês fechado.";
  else if (r.semMeta) sub = "Sem meta nesta versão, não há desvio para levar à tarifa.";
  else if (!bases.length) sub = "Nenhum centro seu tem desvio medido contra horas apontadas.";
  else sub = `Desvio de Labor, Overhead e D&A ÷ horas apontadas${bases.length > 1 ? `, na planta de maior efeito (${principal.rotulo})` : ` em ${principal.rotulo}`}.`;
  return (
    <Cartao icon={Factory} titulo="Impacto na tarifa (R$/h)" loading={loading || !r}
      valor={principal ? `${brlSinal(principal.porHora)}/h` : DASH} tom={principal ? (principal.porHora > 0.005 ? "danger" : principal.porHora < -0.005 ? "success" : "neutral") : undefined}
      sub={sub}>
      {r && (
        <>
          {bases.map(b => (
            <Linha key={b.chave}
              rotulo={`${b.rotulo} · ${brlSinal(b.desvio, { decimals: 0 })} ÷ ${num(b.horas, { decimals: 0 })} h`}
              valor={`${brlSinal(b.porHora)}/h`} tom={b.porHora > 0.005 ? "danger" : b.porHora < -0.005 ? "success" : "neutral"} />
          ))}
          {fora > 0 && <p>{int(fora)} {fora === 1 ? "centro fica" : "centros ficam"} fora da tarifa (SG&A ou pós-venda).</p>}
          {semPlanta > 0 && <p>{int(semPlanta)} {semPlanta === 1 ? "centro está" : "centros estão"} sem planta no cadastro: a tarifa dele não tem como ser medida.</p>}
          <p>Por hora apontada (AD_APOAVANCO, sem retrabalho). A tarifa real da diretoria usa as horas de avanço: a ordem de grandeza é a mesma, o número não.</p>
        </>
      )}
    </Cartao>
  );
}

export function ImpactoCapex({ c, loading, erro }: { c: ResumoCapex | null; loading: boolean; erro: string | null }) {
  const aprovados = c?.projetos.filter(p => p.leitura).length ?? 0;
  let sub: string;
  if (erro) sub = `O CAPEX não pôde ser lido: ${erro}`;
  else if (!c) sub = "";
  else if (!c.projetos.length) sub = "Nenhuma One Page sua ou dos seus centros.";
  else if (!aprovados) sub = `${int(c.emAnalise)} em análise na Diretoria; nenhum projeto aprovado ainda.`;
  else sub = `${int(aprovados)} ${aprovados === 1 ? "projeto aprovado" : "projetos aprovados"}${c.emAnalise ? ` · ${int(c.emAnalise)} em análise` : ""}`;
  const pendente = c ? (c.realizado ?? 0) + (c.comprometido ?? 0) : 0;
  return (
    <Cartao icon={HardHat} titulo="CAPEX" loading={loading && !erro}
      valor={c && aprovados ? brlAuto(c.aprovado) : DASH} sub={sub}>
      {c && aprovados > 0 && (
        <>
          <Linha rotulo="Realizado + comprometido"
            valor={c.realizado == null ? DASH : brl(pendente, { decimals: 0 })}
            tom={c.saldo != null && c.saldo < -0.005 ? "danger" : undefined} />
          <Linha rotulo="Saldo dos aprovados" valor={c.saldo == null ? DASH : brl(c.saldo, { decimals: 0 })}
            tom={c.saldo != null && c.saldo < -0.005 ? "danger" : undefined} />
          {c.semProjeto > 0 && <p>{int(c.semProjeto)} sem o projeto do Sankhya: o gasto deles não é lido e fica fora da soma.</p>}
          <Linha rotulo="Faróis" valor={`${int(c.vermelhos)} vermelho · ${int(c.amarelos)} amarelo`}
            tom={c.vermelhos ? "danger" : c.amarelos ? "warning" : "success"} />
          {c.marcosVencidos > 0 && <Linha rotulo="Marcos vencidos sem entrega" valor={int(c.marcosVencidos)} tom="warning" />}
          <Linha rotulo="Retorno prometido (benefício líquido/ano)"
            valor={c.beneficioAnual == null ? "não declarado" : brl(c.beneficioAnual, { decimals: 0 })} />
          {c.paybackMeses != null && <Linha rotulo="Payback da carteira" valor={`${num(c.paybackMeses, { decimals: 1 })} meses`} />}
          <p>O retorno é o declarado na One Page; ele é conferido no encerramento do projeto.</p>
        </>
      )}
    </Cartao>
  );
}
