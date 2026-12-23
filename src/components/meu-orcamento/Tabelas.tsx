// src/components/meu-orcamento/Tabelas.tsx
// As tabelas da página "Meu orçamento": os centros do gestor (com o efeito
// na tarifa), os projetos de CAPEX, as ações em aberto, os pedidos que
// comprometem o orçamento e as naturezas que mais passaram do orçado.
import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";

import { Badge } from "@/components/ui/badge";
import { brl, DASH, int, num, pct } from "@/lib/formatDiretoria";
import { MESES_CURTO } from "@/lib/datetime";
import { toneBadge, toneText, type Tone } from "@/lib/tone";
import { cn } from "@/lib/utils";
import { NOME_TIPO, PAYBACK_MAXIMO } from "@/orcamento/capex";
import type { DesvioNatureza } from "@/orcamento/regras";
import type { ProjetoDoGestor, ResumoCentro } from "@/orcamento/resumo";
import { STATUS_ACAO, type Acao, type PedidoAberto } from "@/orcamento/tipos";
import { StatusCapexBadge } from "./capex/Campos";
import { brlSinal, TD, TDN, TH, THEAD_CLS, THEAD_TR, THN, tomDoDesvio, zebra } from "./estilo";

const NOME_TIPO_PLANTA: Record<string, string> = { G: "Galpão", F: "Fábrica interna", C: "Compartilhada", S: "SG&A" };

export function CentrosTabela({ centros, fechados }: { centros: ResumoCentro[]; fechados: number }) {
  const ate = fechados ? `jan–${MESES_CURTO[fechados].toLowerCase()}` : "";
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] text-sm">
        <thead className={THEAD_CLS}>
          <tr className={THEAD_TR}>
            <th className={cn(TH, "min-w-[14rem]")}>Centro de resultado</th>
            <th className={cn(THN, "hidden xl:table-cell")}>Orçado no ano</th>
            <th className={THN}>Orçado {ate}</th>
            <th className={THN}>Realizado {ate}</th>
            <th className={THN}>Desvio</th>
            <th className={THN}>Tarifa</th>
          </tr>
        </thead>
        <tbody>
          {centros.map((c, i) => {
            const t = c.tarifa;
            return (
              <tr key={c.cr} className={cn("border-t border-border/60", zebra(i))}>
                <td className={TD}>
                  <div className="font-medium">{c.nome}</div>
                  <div className="text-2xs text-muted-foreground">
                    {c.cr} · {t.planta ? `${t.planta.nome} (${(NOME_TIPO_PLANTA[t.planta.tipo] ?? "sem tipo").toLowerCase()})` : "sem planta"}
                    {!c.ativo && " · inativo"}
                    {c.contaEm ? ` · centro antigo: o gasto conta no ${c.contaEm}` : !c.temNumero ? " · sem meta nem gasto nesta versão" : ""}
                  </div>
                </td>
                <td className={cn(TDN, "hidden xl:table-cell")}>{brl(c.ano.orc, { decimals: 0 })}</td>
                <td className={TDN}>{fechados ? brl(c.ytd.orcComparavel, { decimals: 0 }) : DASH}</td>
                <td className={TDN}>{fechados && c.ytd.real != null ? brl(c.ytd.real, { decimals: 0 }) : DASH}</td>
                <td className={cn(TDN, toneText[tomDoDesvio(c.ytd.desvio)])}>{brlSinal(c.ytd.desvio, { decimals: 0 })}</td>
                <td className={cn(TDN, "max-w-[10rem] whitespace-normal")}>
                  {c.contaEm ? DASH : t.porHora != null ? (
                    <span className={toneText[t.porHora > 0.005 ? "danger" : t.porHora < -0.005 ? "success" : "neutral"]}>
                      {brlSinal(t.porHora)}/h
                    </span>
                  ) : (
                    <span className="text-2xs text-muted-foreground">{t.motivo ?? DASH}</span>
                  )}
                  {t.porHora != null && t.horas != null && (
                    <div className="text-2xs text-muted-foreground">
                      ÷ {num(t.horas, { decimals: 0 })} h{t.base === "fabrica" ? " (fábrica)" : ""}
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const TOM_FAROL: Record<"ok" | "warn" | "bad", Tone> = { ok: "success", warn: "warning", bad: "danger" };

export function CapexTabela({ projetos }: { projetos: ProjetoDoGestor[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[44rem] text-sm">
        <thead className={THEAD_CLS}>
          <tr className={THEAD_TR}>
            <th className={cn(TH, "min-w-[15rem]")}>Projeto</th>
            <th className={THN}>Aprovado</th>
            <th className={THN}>Realizado</th>
            <th className={cn(THN, "hidden xl:table-cell")}>Comprometido</th>
            <th className={THN}>Saldo</th>
            <th className={TH}>Situação</th>
            <th className={cn(TH, "hidden md:table-cell")}>Retorno prometido</th>
          </tr>
        </thead>
        <tbody>
          {projetos.map(({ capex: c, leitura: l, retorno: r }, i) => {
            const real = l?.real ?? null;
            return (
              <tr key={c.nucapex} className={cn("border-t border-border/60 align-top", zebra(i))}>
                <td className={TD}>
                  <Link to={`/meu-orcamento/capex/${c.nucapex}`}
                    className="font-medium underline decoration-dotted underline-offset-4 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {c.codigo} · {c.titulo || "Sem título"}
                  </Link>
                  <div className="text-2xs text-muted-foreground">
                    {NOME_TIPO[c.tipo]} · {c.ano}{c.centro ? ` · ${c.centro}` : ""}{c.responsavel ? ` · ${c.responsavel}` : ""}
                  </div>
                </td>
                <td className={TDN}>{l ? brl(l.aprovado, { decimals: 0 }) : <span className="text-muted-foreground">{brl(c.valor, { decimals: 0 })} {c.status === "R" ? "no rascunho" : "pedido"}</span>}</td>
                <td className={TDN}>{real ? brl(real.realizado, { decimals: 0 }) : DASH}</td>
                <td className={cn(TDN, "hidden xl:table-cell")}>{real ? brl(real.comprometido, { decimals: 0 }) : DASH}</td>
                <td className={cn(TDN, l?.saldo != null && l.saldo < -0.005 && toneText.danger)}>{l?.saldo != null ? brl(l.saldo, { decimals: 0 }) : DASH}</td>
                <td className={TD}>
                  {l ? (
                    <Badge className="whitespace-nowrap" variant={toneBadge[TOM_FAROL[l.farol.tom]]} title={l.farol.motivos.join(" ") || undefined}>{l.farol.rotulo}</Badge>
                  ) : (
                    <StatusCapexBadge status={c.status} />
                  )}
                  {l && l.totalMarcos > 0 && (
                    <div className="mt-1 whitespace-nowrap text-2xs text-muted-foreground">
                      {int(l.entregues)} de {int(l.totalMarcos)} marcos entregues
                      {l.vencidos.length > 0 && <span className="text-warning"> · {int(l.vencidos.length)} vencido{l.vencidos.length > 1 ? "s" : ""}</span>}
                    </div>
                  )}
                  {l && c.status === "C" && <div className="mt-1 text-2xs text-muted-foreground">Encerrado {c.dtEncerr}</div>}
                </td>
                <td className={cn(TD, "hidden text-2xs md:table-cell")}>
                  {c.tipo === "S" ? (
                    <span className="text-muted-foreground">Segurança: sem exigência de retorno</span>
                  ) : r ? (
                    <>
                      <div className="tabular text-sm">{brl(r.liquidoAnual, { decimals: 0 })}/ano</div>
                      <div className={cn("tabular", r.atende ? "text-muted-foreground" : "text-warning")}>
                        {r.paybackMeses == null ? "sem payback" : `payback ${num(r.paybackMeses, { decimals: 1 })} meses`}
                        {!r.atende && r.paybackMeses != null && ` (meta < ${PAYBACK_MAXIMO})`}
                      </div>
                    </>
                  ) : <span className="text-muted-foreground">benefício não declarado</span>}
                  {c.kpi && (
                    <div className="text-muted-foreground">
                      {c.kpi}: {c.kpiAtual == null ? DASH : num(c.kpiAtual, { decimals: 2 })} → {c.kpiMeta == null ? DASH : num(c.kpiMeta, { decimals: 2 })}
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function AcoesTabela({ acoes, fechados }: { acoes: Acao[]; fechados: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] text-sm">
        <thead className={THEAD_CLS}>
          <tr className={THEAD_TR}>
            <th className={TH}>Ação</th>
            <th className={TH}>Meses</th>
            <th className={THN}>Saving</th>
            <th className={cn(THN, "hidden md:table-cell")}>Custo extra</th>
            <th className={cn(THN, "hidden md:table-cell")}>Horas</th>
            <th className={TH}>Situação</th>
          </tr>
        </thead>
        <tbody>
          {acoes.map((a, i) => {
            const passou = a.mesFim <= fechados;
            return (
              <tr key={a.nuacao} className={cn("border-t border-border/60", zebra(i))}>
                <td className={TD}>
                  <div className="font-medium">{a.titulo || `Ação ${a.nuacao}`}</div>
                  {a.dtPrazo && <div className="text-2xs text-muted-foreground">prazo {a.dtPrazo}</div>}
                </td>
                <td className={cn(TD, "whitespace-nowrap")}>
                  {MESES_CURTO[a.mesIni]}{a.mesFim !== a.mesIni ? `–${MESES_CURTO[a.mesFim]}` : ""}
                  {passou && <div className="text-2xs text-warning">prazo já fechado</div>}
                </td>
                <td className={TDN}>{brl(a.saving + a.savingDmc, { decimals: 0 })}</td>
                <td className={cn(TDN, "hidden md:table-cell")}>{a.custoExtra ? brl(a.custoExtra, { decimals: 0 }) : DASH}</td>
                <td className={cn(TDN, "hidden md:table-cell")}>{a.horas ? num(a.horas, { decimals: 0 }) : DASH}</td>
                <td className={TD}><Badge variant={a.status === "E" ? "accent" : "muted"}>{STATUS_ACAO[a.status]}</Badge></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function PedidosTabela({ pedidos }: { pedidos: PedidoAberto[] }) {
  // Um pedido com itens em mais de uma natureza vem em mais de uma linha.
  const porPedido = [...pedidos.reduce((m, p) => {
    const e = m.get(p.nunota) ?? { ...p, valor: 0, naturezas: new Set<string>() };
    e.valor += p.valor;
    e.naturezas.add(p.descrnat);
    return m.set(p.nunota, e);
  }, new Map<number, PedidoAberto & { naturezas: Set<string> }>()).values()].sort((a, b) => b.valor - a.valor);
  return (
    <div className="max-h-[24rem] overflow-auto">
      <table className="w-full min-w-[34rem] text-sm">
        <thead className={THEAD_CLS}>
          <tr className={THEAD_TR}>
            <th className={TH}>Pedido</th>
            <th className={TH}>Fornecedor</th>
            <th className={cn(TH, "hidden md:table-cell")}>Natureza</th>
            <th className={THN}>Saldo a receber</th>
          </tr>
        </thead>
        <tbody>
          {porPedido.map((p, i) => (
            <tr key={p.nunota} className={cn("border-t border-border/60", zebra(i))}>
              <td className={cn(TD, "whitespace-nowrap")}>
                <div className="tabular">{p.numnota || p.nunota}</div>
                <div className="text-2xs text-muted-foreground">{p.dtneg}</div>
              </td>
              <td className={TD}>{p.parceiro || DASH}</td>
              <td className={cn(TD, "hidden text-2xs text-muted-foreground md:table-cell")}>{[...p.naturezas].join(", ")}</td>
              <td className={TDN}>{brl(p.valor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DesviosLista({ desvios, onAbrir }: { desvios: DesvioNatureza[]; onAbrir?: (d: DesvioNatureza) => void }) {
  return (
    <ol className="divide-y divide-border">
      {desvios.map((d, i) => {
        const conteudo = (
          <>
            <div className="min-w-0">
              <div className="font-medium"><span className="tabular text-muted-foreground">{i + 1}.</span> {d.natureza}</div>
              <div className="text-2xs text-muted-foreground">{d.pacote} · {d.area}</div>
            </div>
            <div className="flex shrink-0 items-start gap-1 text-right">
              <div>
                <div className={cn("tabular font-medium", toneText.danger)}>{brlSinal(d.t.desvio, { decimals: 0 })}</div>
                <div className="tabular text-2xs text-muted-foreground">
                  {d.t.orcComparavel ? `${pct(d.t.pctDesvio, { signed: true })} sobre ${brl(d.t.orcComparavel, { decimals: 0 })}` : "sem meta"}
                </div>
              </div>
              {onAbrir ? <ChevronRight className="mt-0.5 h-4 w-4 text-muted-foreground" aria-hidden="true" /> : null}
            </div>
          </>
        );
        return (
          <li key={`${d.cr}-${d.codpacote}-${d.codnat}`}>
            {onAbrir ? (
              <button type="button" onClick={() => onAbrir(d)} title="Ver os lançamentos até o documento"
                className="flex w-full items-start justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                {conteudo}
              </button>
            ) : (
              <div className="flex items-start justify-between gap-3 px-4 py-2.5 text-sm">{conteudo}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
