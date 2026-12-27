// src/components/meu-orcamento/DetalheNatureza.tsx
// Uma natureza nos centros do gestor, até o documento. Abre com a CONTA: de
// que se compõe o realizado da linha (títulos lançados nos centros, a parte
// recebida de um encargo repartido, eventos da folha, contábil, estoque) e,
// abaixo, a lista que forma cada parcela, com a soma conferida contra ela:
//   · títulos: cada título abre o rateio, a nota de origem e os itens;
//   · encargo repartido: os títulos de origem e a fração que coube aos centros;
//   · folha: os eventos, com quantas pessoas e o total de cada um;
//   · contábil (D&A, Overhead): os lançamentos do TCBLAN;
//   · estoque: as baixas por nota e produto; no pacote contábil que lê a
//     entrega de EPI, as entregas por funcionário.
// A faixa de meses no alto é o filtro: tocar num mês mostra só os lançamentos
// dele; sem mês, vale de janeiro ao último mês fechado.
//
// Porte do DetalheArea da diretoria (components/acompanhamento/DetalheArea.tsx)
// com uma diferença de propósito: a folha para no evento. Lá cada evento abre
// por funcionário; aqui isso mostraria o salário de cada pessoa da equipe.
import * as React from "react";
import { ArrowDown, ArrowUp, Check, ChevronRight, TriangleAlert } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { brl, brlAuto, DASH, int, num, pct } from "@/lib/formatDiretoria";
import { MESES_CURTO, MESES_LONGO } from "@/lib/datetime";
import { toneText } from "@/lib/tone";
import { cn } from "@/lib/utils";
import {
  baixasDeEstoque, documentoDoTitulo, entregasDoConsumo, eventosDaArea, lancamentosContabeis, titulosDaArea, type Periodo,
} from "@/orcamento/detalhe";
import { composicaoDoRealizado, type Consolidador } from "@/orcamento/regras";
import { CENTRO_DO_SEM_CENTRO, CONSUMO_DO_PACOTE, GRUPOS, type Pacote, type RealizadoRow, type Vetor12 } from "@/orcamento/tipos";
import { useLeitura } from "@/orcamento/useLeitura";
import { brlSinal, TD, TDN, TH, THEAD_TR, THN, tomDoDesvio, zebra } from "./estilo";

/** O que abrir: uma natureza de um pacote, nos centros (novos) em que ela aparece. */
export type AlvoDetalhe = {
  codpacote: string;
  codnat: number;
  natureza: string;
  crs: number[];
  orc: Vetor12;
  /** `null` no mês sem leitura. */
  real: (number | null)[];
};

type Ctx = { per: Periodo; rotulo: string; centros: number[]; codnat: number };

const chaveDe = (ctx: Ctx, ...extra: (string | number)[]) =>
  [ctx.per.ano, ctx.per.mesIni, ctx.per.mesFim, ctx.centros.join("-"), ctx.codnat, ...extra].join("|");

const TABELA = "w-full text-sm";
const CAIXA = "overflow-x-auto rounded-md border border-border";
const TFOOT = "border-t border-border bg-muted font-semibold";
const qtdComUnidade = (q: number, u: string) => `${num(q, { decimals: q % 1 ? 2 : 0 })} ${u}`.trim();

function Falha({ titulo, detalhe, onTentar }: { titulo: string; detalhe: string; onTentar: () => void }) {
  return (
    <Alert variant="destructive" title={titulo}>
      <p className="break-words">{detalhe}</p>
      <Button variant="outline" size="sm" className="mt-2" onClick={onTentar}>Tentar de novo</Button>
    </Alert>
  );
}

function Carregando({ linhas = 4 }: { linhas?: number }) {
  return (
    <div className="space-y-2 p-3" aria-busy="true">
      <span className="sr-only">Lendo…</span>
      {Array.from({ length: linhas }, (_, i) => <Skeleton key={i} className="h-5 w-full" />)}
    </div>
  );
}

/**
 * A soma da lista contra a parcela que ela explica. Bate: diz que bate. Não
 * bate: diz quanto falta, em vez de deixar o leitor fazer a conta.
 */
function Confere({ soma, esperado, oQue }: { soma: number; esperado: number; oQue: string }) {
  const dif = soma - esperado;
  const bate = Math.abs(dif) < 1;
  const Icone = bate ? Check : TriangleAlert;
  return (
    <p className="mt-2 flex items-start gap-1.5 text-sm text-muted-foreground">
      <Icone className={cn("mt-0.5 h-4 w-4 shrink-0", bate ? "text-success" : "text-warning")} aria-hidden="true" />
      <span>
        {bate
          ? <>A soma, <span className="tabular font-semibold text-foreground">{brl(soma)}</span>, é {oQue}.</>
          : <>A soma é <span className="tabular font-semibold text-foreground">{brl(soma)}</span>, e {oQue} é {brl(esperado)}: diferença de {brlSinal(dif)}.</>}
      </span>
    </p>
  );
}

/** "Mostrando os N maiores de M" — quando a lista foi cortada. */
function Corte({ mostrados, total, nome }: { mostrados: number; total: number; nome: string }) {
  if (total <= mostrados) return null;
  return <p className="mb-2 text-sm text-muted-foreground">Mostrando os {int(mostrados)} maiores de {int(total)} {nome}; o total abaixo é de todos.</p>;
}

/** Linha que abre um nível abaixo, numa linha inteira logo depois dela. */
function LinhaQueAbre({ colunas, aberto, onAlternar, rotulo, celulas, i, children }: {
  colunas: number; aberto: boolean; onAlternar: () => void; rotulo: string;
  celulas: React.ReactNode; i: number; children: React.ReactNode;
}) {
  return (
    <>
      <tr onClick={onAlternar} title={rotulo}
        className={cn("cursor-pointer border-t border-border/60 hover:bg-muted/60", aberto ? "bg-muted/60" : zebra(i))}>
        <td className="w-8 py-2 pl-3 pr-0">
          {/* Sem handler próprio: o clique (e o Enter) sobe para a linha. */}
          <button type="button" aria-expanded={aberto}
            className="flex rounded text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronRight className={cn("h-4 w-4 transition-transform", aberto && "rotate-90")} aria-hidden="true" />
            <span className="sr-only">{aberto ? "Fechar: " : "Abrir: "}{rotulo}</span>
          </button>
        </td>
        {celulas}
      </tr>
      {aberto && (
        <tr>
          <td colSpan={colunas} className="bg-muted/40 px-3 py-3">
            <div className="rounded-md border border-border bg-card p-3">{children}</div>
          </td>
        </tr>
      )}
    </>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section aria-label={titulo}>
      <h3 className="mb-2 text-sm font-semibold text-foreground">{titulo}</h3>
      {children}
    </section>
  );
}

// ── Financeiro: título → documento ───────────────────────────────────────────

function DocumentoDoTitulo({ nufin }: { nufin: number }) {
  const doc = useLeitura(() => documentoDoTitulo(nufin), String(nufin));
  if (doc.erro) return <Falha titulo="Não foi possível ler o documento do título" detalhe={doc.erro} onTentar={doc.tentar} />;
  if (!doc.dados) return <Carregando linhas={3} />;
  const { rateio, nota, itens, qtdItens } = doc.dados;
  return (
    <div className="space-y-3 text-sm">
      <div>
        <h4 className="mb-1 font-semibold">Rateio do título {nufin}</h4>
        <div className={CAIXA}>
          <table className={cn(TABELA, "min-w-[30rem]")}>
            <caption className="sr-only">Rateio do título {nufin} por centro de resultado</caption>
            <thead><tr className={THEAD_TR}><th className={TH}>Centro</th><th className={cn(TH, "hidden sm:table-cell")}>Natureza</th><th className={THN}>%</th><th className={THN}>Valor</th></tr></thead>
            <tbody>
              {rateio.map((r, i) => (
                <tr key={i} className={cn("border-t border-border/60", zebra(i))}>
                  <td className={TD}>{r.centro || `Centro ${r.codcencus}`} <span className="tabular text-muted-foreground">· {r.codcencus}</span></td>
                  <td className={cn(TD, "hidden text-muted-foreground sm:table-cell")}>{r.natureza || r.codnat}</td>
                  <td className={TDN}>{pct(r.perc)}</td>
                  <td className={TDN}>{brl(r.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {nota ? (
        <div>
          <h4 className="mb-1 font-semibold">
            Nota {nota.numnota || nota.nunota} <span className="font-normal text-muted-foreground">· nº único {nota.nunota} · {nota.data} · {nota.top}</span>
          </h4>
          <p className="mb-1 text-muted-foreground">{nota.parceiro || DASH} · valor da nota {brl(nota.valor)}</p>
          <Corte mostrados={itens.length} total={qtdItens} nome="itens" />
          <div className={CAIXA}>
            <table className={cn(TABELA, "min-w-[30rem]")}>
              <caption className="sr-only">Itens da nota {nota.numnota || nota.nunota}</caption>
              <thead><tr className={THEAD_TR}><th className={TH}>Produto</th><th className={THN}>Qtd.</th><th className={THN}>Valor</th></tr></thead>
              <tbody>
                {itens.length === 0 ? (
                  <tr><td colSpan={3} className="px-3 py-4 text-center text-muted-foreground">A nota não tem itens.</td></tr>
                ) : itens.map((it, i) => (
                  <tr key={it.sequencia} className={cn("border-t border-border/60", zebra(i))}>
                    <td className={TD}>{it.produto} <span className="tabular text-muted-foreground">· {it.codprod}</span></td>
                    <td className={TDN}>{qtdComUnidade(it.qtd, it.unidade)}</td>
                    <td className={TDN}>{brl(it.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <p className="text-muted-foreground">O título foi lançado direto no financeiro, sem nota de origem.</p>
      )}
    </div>
  );
}

/** Títulos de uma natureza: nos centros pedidos ou, no encargo repartido, em todos (`centros = null`). */
function Titulos({ ctx, centros, titulo, esperado, oQue, nota, nomeCR }: {
  ctx: Ctx; centros: number[] | null; titulo: string; esperado: number; oQue: string; nota?: React.ReactNode;
  nomeCR: (cr: number) => string | undefined;
}) {
  const lista = useLeitura(() => titulosDaArea(ctx.per, centros, ctx.codnat), chaveDe(ctx, centros ? "area" : "todos"));
  const [aberto, setAberto] = React.useState<number | null>(null);
  // A coluna do centro só ajuda quando os títulos estão em mais de um centro.
  const comCentro = new Set(lista.dados?.itens.map(t => t.codcencus) ?? []).size > 1;
  const colunas = comCentro ? 7 : 6;
  return (
    <Secao titulo={titulo}>
      {nota}
      {lista.erro ? <Falha titulo="Não foi possível ler os títulos" detalhe={lista.erro} onTentar={lista.tentar} /> : (
        <>
          {lista.dados && <Corte mostrados={lista.dados.itens.length} total={lista.dados.qtd} nome="títulos" />}
          <div className={CAIXA}>
            <table className={cn(TABELA, "min-w-[40rem]")}>
              <caption className="sr-only">{titulo}</caption>
              <thead>
                <tr className={THEAD_TR}>
                  <th className="w-8 py-2 pl-3"><span className="sr-only">Abrir</span></th>
                  <th className={TH}>Nº único</th><th className={TH}>Data</th><th className={TH}>Parceiro</th>
                  {comCentro && <th className={cn(TH, "hidden md:table-cell")}>Centro</th>}
                  <th className={cn(TH, "hidden lg:table-cell")}>Histórico</th>
                  <th className={THN}>Valor</th>
                </tr>
              </thead>
              <tbody>
                {!lista.dados ? (
                  <tr><td colSpan={colunas}><Carregando /></td></tr>
                ) : lista.dados.itens.length === 0 ? (
                  <tr><td colSpan={colunas} className="px-3 py-4 text-center text-muted-foreground">Nenhum título desta natureza em {ctx.rotulo}.</td></tr>
                ) : lista.dados.itens.map((t, i) => (
                  <LinhaQueAbre key={t.nufin} i={i} colunas={colunas} aberto={aberto === t.nufin}
                    onAlternar={() => setAberto(aberto === t.nufin ? null : t.nufin)}
                    rotulo={`rateio, nota e itens do título ${t.nufin}`}
                    celulas={<>
                      <td className={cn(TD, "tabular")}>{t.nufin}</td>
                      <td className={cn(TD, "tabular whitespace-nowrap")}>{t.data}</td>
                      <td className={TD}>{t.parceiro || DASH}</td>
                      {comCentro && (
                        <td className={cn(TD, "hidden text-muted-foreground md:table-cell")}>
                          {nomeCR(t.codcencus) ?? "Centro"} <span className="tabular">· {t.codcencus}</span>
                        </td>
                      )}
                      <td className={cn(TD, "hidden max-w-[20rem] truncate text-muted-foreground lg:table-cell")} title={t.historico || undefined}>{t.historico || DASH}</td>
                      <td className={TDN}>{brl(t.valor)}</td>
                    </>}>
                    <DocumentoDoTitulo nufin={t.nufin} />
                  </LinhaQueAbre>
                ))}
              </tbody>
              {lista.dados && lista.dados.itens.length > 0 && (
                <tfoot><tr className={TFOOT}>
                  <td className={TD} colSpan={colunas - 1}>Total ({int(lista.dados.qtd)} títulos)</td>
                  <td className={TDN}>{brl(lista.dados.valor)}</td>
                </tr></tfoot>
              )}
            </table>
          </div>
          {lista.dados && <Confere soma={lista.dados.valor} esperado={esperado} oQue={oQue} />}
        </>
      )}
    </Secao>
  );
}

// ── Folha: só por evento ─────────────────────────────────────────────────────

const ROTULO_TIPO_EVENTO = { provento: "Provento", desconto: "Desconto", neutro: "Neutro" } as const;

function Eventos({ ctx, esperado }: { ctx: Ctx; esperado: number }) {
  const lista = useLeitura(() => eventosDaArea(ctx.per, ctx.centros, ctx.codnat), chaveDe(ctx));
  const total = lista.dados?.reduce((s, e) => s + e.valor, 0) ?? 0;
  const titulo = `Eventos da folha de ${ctx.rotulo}`;
  return (
    <Secao titulo={titulo}>
      {lista.erro ? <Falha titulo="Não foi possível ler os eventos da folha" detalhe={lista.erro} onTentar={lista.tentar} /> : (
        <>
          <div className={CAIXA}>
            <table className={cn(TABELA, "min-w-[30rem]")}>
              <caption className="sr-only">{titulo}</caption>
              <thead>
                <tr className={THEAD_TR}><th className={TH}>Evento</th><th className={cn(TH, "hidden sm:table-cell")}>Tipo</th><th className={THN}>Pessoas</th><th className={THN}>Valor</th></tr>
              </thead>
              <tbody>
                {!lista.dados ? (
                  <tr><td colSpan={4}><Carregando /></td></tr>
                ) : lista.dados.length === 0 ? (
                  <tr><td colSpan={4} className="px-3 py-4 text-center text-muted-foreground">Nenhum evento desta natureza nos seus centros em {ctx.rotulo}.</td></tr>
                ) : lista.dados.map((ev, i) => (
                  <tr key={`${ev.codevento}-${ev.tipo}`} className={cn("border-t border-border/60", zebra(i))}>
                    <td className={TD}>{ev.descricao || `Evento ${ev.codevento}`} <span className="tabular text-muted-foreground">· {ev.codevento}</span></td>
                    <td className={cn(TD, "hidden text-muted-foreground sm:table-cell")}>{ROTULO_TIPO_EVENTO[ev.tipo]}</td>
                    <td className={TDN}>{int(ev.pessoas)}</td>
                    <td className={TDN}>{brl(ev.valor)}</td>
                  </tr>
                ))}
              </tbody>
              {lista.dados && lista.dados.length > 0 && (
                <tfoot><tr className={TFOOT}><td className={TD} colSpan={3}>Total</td><td className={TDN}>{brl(total)}</td></tr></tfoot>
              )}
            </table>
          </div>
          {lista.dados && <Confere soma={total} esperado={esperado} oQue="a parcela da folha" />}
          <p className="mt-1 text-2xs text-muted-foreground">
            Folha calculada (TFPFOL) pela referência, no centro do departamento atual de cada pessoa; adiantamentos não contam e desconto
            entra subtraindo. Os eventos não abrem por funcionário: o valor de cada pessoa fica com o RH.
          </p>
        </>
      )}
    </Secao>
  );
}

// ── Contábil e estoque ───────────────────────────────────────────────────────

function Contabil({ ctx, contas, esperado, comSemCentro, semCentro }: {
  ctx: Ctx; contas: string[]; esperado: number;
  /** Um dos centros recebe os lançamentos sem centro do pacote (`CENTRO_DO_SEM_CENTRO`): lê também o centro 0. */
  comSemCentro: boolean;
  /** Quanto do realizado contábil veio sem centro. */
  semCentro: number;
}) {
  const centros = comSemCentro ? [...ctx.centros, 0] : ctx.centros;
  const lista = useLeitura(() => lancamentosContabeis(ctx.per, centros, contas), chaveDe(ctx, contas.join(","), comSemCentro ? "sc" : ""));
  const titulo = `Lançamentos contábeis de ${ctx.rotulo}`;
  return (
    <Secao titulo={titulo}>
      {lista.erro ? <Falha titulo="Não foi possível ler os lançamentos contábeis" detalhe={lista.erro} onTentar={lista.tentar} /> : (
        <>
          {lista.dados && <Corte mostrados={lista.dados.itens.length} total={lista.dados.qtd} nome="lançamentos" />}
          <div className={CAIXA}>
            <table className={cn(TABELA, "min-w-[36rem]")}>
              <caption className="sr-only">{titulo}</caption>
              <thead>
                <tr className={THEAD_TR}><th className={TH}>Data</th><th className={cn(TH, "hidden md:table-cell")}>Lote e lançamento</th><th className={TH}>Conta</th><th className={cn(TH, "hidden lg:table-cell")}>Histórico</th><th className={THN}>Valor</th></tr>
              </thead>
              <tbody>
                {!lista.dados ? (
                  <tr><td colSpan={5}><Carregando /></td></tr>
                ) : lista.dados.itens.length === 0 ? (
                  <tr><td colSpan={5} className="px-3 py-4 text-center text-muted-foreground">Nenhum lançamento nas contas do pacote em {ctx.rotulo}.</td></tr>
                ) : lista.dados.itens.map((l, i) => (
                  <tr key={`${l.lote}-${l.numlanc}-${i}`} className={cn("border-t border-border/60", zebra(i))}>
                    <td className={cn(TD, "tabular whitespace-nowrap")}>{l.data}</td>
                    <td className={cn(TD, "tabular hidden md:table-cell")}>lote {l.lote} · {l.numlanc}</td>
                    <td className={TD}>{l.descrConta} <span className="tabular text-muted-foreground">· {l.conta}</span></td>
                    <td className={cn(TD, "hidden max-w-[20rem] truncate text-muted-foreground lg:table-cell")} title={l.historico || undefined}>{l.historico || DASH}</td>
                    <td className={TDN}>{brl(l.valor)}</td>
                  </tr>
                ))}
              </tbody>
              {lista.dados && lista.dados.itens.length > 0 && (
                <tfoot><tr className={TFOOT}><td className={TD} colSpan={4}>Total ({int(lista.dados.qtd)} lançamentos)</td><td className={TDN}>{brl(lista.dados.valor)}</td></tr></tfoot>
              )}
            </table>
          </div>
          {lista.dados && <Confere soma={lista.dados.valor} esperado={esperado} oQue="o realizado contábil" />}
          <p className="mt-1 text-2xs text-muted-foreground">
            Débito menos crédito nas contas do pacote (TCBLAN), sem o lote 100 da apropriação do custo, como no realizado.
            {Math.abs(semCentro) >= 0.5 && <> Inclui {brl(semCentro)} lançados sem centro de resultado, que ficam com o seu centro (decisão de 26/12/2026): na lista, centro 0.</>}
          </p>
        </>
      )}
    </Secao>
  );
}

function Estoque({ ctx, esperado }: { ctx: Ctx; esperado: number }) {
  const lista = useLeitura(() => baixasDeEstoque(ctx.per, ctx.centros), chaveDe(ctx));
  const titulo = `Baixas de estoque de ${ctx.rotulo}`;
  return (
    <Secao titulo={titulo}>
      {lista.erro ? <Falha titulo="Não foi possível ler as baixas de estoque" detalhe={lista.erro} onTentar={lista.tentar} /> : (
        <>
          {lista.dados && <Corte mostrados={lista.dados.itens.length} total={lista.dados.qtd} nome="itens baixados" />}
          <div className={CAIXA}>
            <table className={cn(TABELA, "min-w-[36rem]")}>
              <caption className="sr-only">{titulo}</caption>
              <thead>
                <tr className={THEAD_TR}><th className={TH}>Nota</th><th className={TH}>Data</th><th className={TH}>Produto</th><th className={cn(THN, "hidden sm:table-cell")}>Qtd.</th><th className={THN}>Custo</th></tr>
              </thead>
              <tbody>
                {!lista.dados ? (
                  <tr><td colSpan={5}><Carregando /></td></tr>
                ) : lista.dados.itens.length === 0 ? (
                  <tr><td colSpan={5} className="px-3 py-4 text-center text-muted-foreground">Nenhuma baixa de estoque nos seus centros em {ctx.rotulo}.</td></tr>
                ) : lista.dados.itens.map((b, i) => (
                  <tr key={`${b.nunota}-${b.codprod}-${i}`} className={cn("border-t border-border/60", zebra(i))}>
                    <td className={cn(TD, "tabular whitespace-nowrap")}>{b.numnota || b.nunota} <span className="text-muted-foreground">· {b.nunota}</span></td>
                    <td className={cn(TD, "tabular whitespace-nowrap")}>{b.data}</td>
                    <td className={TD}>{b.produto} <span className="tabular text-muted-foreground">· {b.codprod}</span></td>
                    <td className={cn(TDN, "hidden sm:table-cell")}>{qtdComUnidade(b.qtd, b.unidade)}</td>
                    <td className={TDN}>{brl(b.valor)}</td>
                  </tr>
                ))}
              </tbody>
              {lista.dados && lista.dados.itens.length > 0 && (
                <tfoot><tr className={TFOOT}><td className={TD} colSpan={4}>Total ({int(lista.dados.qtd)} itens)</td><td className={TDN}>{brl(lista.dados.valor)}</td></tr></tfoot>
              )}
            </table>
          </div>
          {lista.dados && <Confere soma={lista.dados.valor} esperado={esperado} oQue="o realizado de estoque" />}
          <p className="mt-1 text-2xs text-muted-foreground">
            Baixas das operações de consumo, ao custo médio com ICMS do dia de cada nota, como no realizado.
          </p>
        </>
      )}
    </Secao>
  );
}

function Entregas({ ctx, tops, descricao, esperado }: { ctx: Ctx; tops: readonly number[]; descricao: string; esperado: number }) {
  const lista = useLeitura(() => entregasDoConsumo(ctx.per, ctx.centros, tops), chaveDe(ctx, "entregas", tops.join(",")));
  const titulo = `Entregas de ${ctx.rotulo}`;
  return (
    <Secao titulo={titulo}>
      {lista.erro ? <Falha titulo="Não foi possível ler as entregas" detalhe={lista.erro} onTentar={lista.tentar} /> : (
        <>
          {lista.dados && <Corte mostrados={lista.dados.itens.length} total={lista.dados.qtd} nome="itens entregues" />}
          <div className={CAIXA}>
            <table className={cn(TABELA, "min-w-[36rem]")}>
              <caption className="sr-only">{titulo}</caption>
              <thead>
                <tr className={THEAD_TR}><th className={TH}>Data</th><th className={TH}>Funcionário</th><th className={cn(TH, "hidden md:table-cell")}>Produto</th><th className={cn(THN, "hidden sm:table-cell")}>Qtd.</th><th className={THN}>Custo</th></tr>
              </thead>
              <tbody>
                {!lista.dados ? (
                  <tr><td colSpan={5}><Carregando /></td></tr>
                ) : lista.dados.itens.length === 0 ? (
                  <tr><td colSpan={5} className="px-3 py-4 text-center text-muted-foreground">Nenhuma entrega a funcionário dos seus centros em {ctx.rotulo}.</td></tr>
                ) : lista.dados.itens.map((e, i) => (
                  <tr key={`${e.nunota}-${e.codprod}-${i}`} className={cn("border-t border-border/60", zebra(i))}>
                    <td className={cn(TD, "tabular whitespace-nowrap")}>{e.data} <span className="text-muted-foreground">· {e.nunota}</span></td>
                    <td className={TD}>{e.funcionario || `Funcionário ${e.codfunc}`}{e.departamento && <span className="text-muted-foreground"> · {e.departamento}</span>}</td>
                    <td className={cn(TD, "hidden md:table-cell")}>{e.produto} <span className="tabular text-muted-foreground">· {e.codprod}</span></td>
                    <td className={cn(TDN, "hidden sm:table-cell")}>{qtdComUnidade(e.qtd, e.unidade)}</td>
                    <td className={TDN}>{brl(e.valor)}</td>
                  </tr>
                ))}
              </tbody>
              {lista.dados && lista.dados.itens.length > 0 && (
                <tfoot><tr className={TFOOT}><td className={TD} colSpan={4}>Total ({int(lista.dados.qtd)} itens)</td><td className={TDN}>{brl(lista.dados.valor)}</td></tr></tfoot>
              )}
            </table>
          </div>
          {lista.dados && <Confere soma={lista.dados.valor} esperado={esperado} oQue="o realizado das entregas" />}
          <p className="mt-1 text-2xs text-muted-foreground">
            {descricao[0].toUpperCase()}{descricao.slice(1)}, no centro do departamento atual de quem recebeu, ao custo médio com ICMS do dia de cada nota, como no realizado.
          </p>
        </>
      )}
    </Secao>
  );
}

// ── O detalhe ────────────────────────────────────────────────────────────────

const BASE_REPARTIDA = {
  desconto: "na proporção do desconto desta natureza na folha de cada área",
  folha: "na proporção da folha (eventos) de cada área",
  titulos: "na proporção dos salários rateados de cada área",
} as const;

const rotuloCentros = (crs: number[], nomeCR: (cr: number) => string | undefined) =>
  crs.length === 1 ? `${nomeCR(crs[0]) ?? "Centro"} · ${crs[0]}`
    : crs.length <= 3 ? crs.map(cr => nomeCR(cr) ?? `Centro ${cr}`).join(", ")
    : `${crs.length} dos seus centros`;

export function DetalheNatureza({ alvo, ano, fechados, rows, pacotes, cons, nomeCR, onClose }: {
  alvo: AlvoDetalhe;
  ano: number;
  fechados: number;
  /** O realizado do ano da empresa inteira (Realizado.rows), para compor a linha. */
  rows: RealizadoRow[];
  pacotes: Pacote[];
  cons: Consolidador;
  nomeCR: (cr: number) => string | undefined;
  onClose: () => void;
}) {
  const pacote = pacotes.find(p => p.codigo === alvo.codpacote);
  const semLeitura = alvo.real.every(v => v == null);
  const periodo: Periodo = { ano, mesIni: 1, mesFim: Math.max(fechados, 1) };
  const rotuloPeriodo = fechados > 1 ? `jan–${MESES_CURTO[fechados].toLowerCase()} de ${ano}` : `${MESES_LONGO[1].toLowerCase()} de ${ano}`;
  const [mes, setMes] = React.useState<number | null>(null);
  const per: Periodo = mes ? { ano, mesIni: mes, mesFim: mes } : periodo;
  const antigos = alvo.crs.flatMap(cr => cons.antigos(cr));
  const ctx: Ctx = {
    per,
    rotulo: mes ? `${MESES_LONGO[mes].toLowerCase()} de ${ano}` : rotuloPeriodo,
    centros: [...alvo.crs, ...antigos],
    codnat: alvo.codnat,
  };
  const comp = React.useMemo(
    () => composicaoDoRealizado({
      rows, pacotes, cons, codpacote: alvo.codpacote, crs: new Set(alvo.crs), codnat: alvo.codnat, mesIni: per.mesIni, mesFim: per.mesFim,
    }),
    [rows, pacotes, cons, alvo.codpacote, alvo.crs, alvo.codnat, per.mesIni, per.mesFim],
  );
  const tem = (v: number) => Math.abs(v) >= 0.5;
  const consumo = CONSUMO_DO_PACOTE[alvo.codpacote];
  const fracao = comp.repartidoTotal ? comp.repartido / comp.repartidoTotal : null;
  const parcelas = [
    tem(comp.titulos) && { rotulo: "Títulos lançados nos centros", valor: comp.titulos },
    tem(comp.repartido) && { rotulo: `Parte repartida do encargo (${pct(fracao, { fraction: true })} de ${brl(comp.repartidoTotal)})`, valor: comp.repartido },
    tem(comp.eventos) && { rotulo: "Eventos da folha", valor: comp.eventos },
    tem(comp.contabil) && { rotulo: "Lançamentos contábeis", valor: comp.contabil },
    tem(comp.estoque) && { rotulo: consumo ? "Entregas a funcionários" : "Baixas de estoque", valor: comp.estoque },
  ].filter(Boolean) as { rotulo: string; valor: number }[];

  // Orçado × realizado do período e de cada mês.
  const realDe = (m: number) => (m <= fechados ? alvo.real[m - 1] ?? null : null);
  const mesesDoPeriodo = Array.from({ length: fechados }, (_, i) => i + 1);
  const orcPer = mesesDoPeriodo.reduce((s, m) => s + (alvo.orc[m - 1] ?? 0), 0);
  const realPer = semLeitura ? null : mesesDoPeriodo.reduce((s, m) => s + (realDe(m) ?? 0), 0);
  const grupo = GRUPOS.find(g => g.grupo === pacote?.grupo)?.rotulo;

  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-6xl overflow-y-auto">
        <DialogHeader className="pr-8">
          <DialogTitle>{alvo.natureza}</DialogTitle>
          <DialogDescription>
            {[grupo, pacote?.descricao || alvo.codpacote].filter(Boolean).join(" › ")} · {rotuloCentros(alvo.crs, nomeCR)}
            {antigos.length ? ` · inclui ${antigos.length === 1 ? "o centro antigo" : "os centros antigos"} ${antigos.join(", ")}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="min-w-0 space-y-5">
          {/* Os meses do ano: realizado e desvio de cada um; os fechados filtram a lista. */}
          <section aria-label="Mês a mês">
            <p className="mb-2 text-sm text-muted-foreground">
              {rotuloPeriodo}: orçado <span className="tabular font-semibold text-foreground">{brl(orcPer)}</span>, realizado{" "}
              <span className="tabular font-semibold text-foreground">{realPer == null ? DASH : brl(realPer)}</span>
              {realPer != null && <>, desvio <span className={cn("tabular font-semibold", toneText[tomDoDesvio(realPer - orcPer)])}>{brlSinal(realPer - orcPer)}</span></>}.
              {!semLeitura && " Toque num mês para ver só os lançamentos dele."}
            </p>
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
              {MESES_CURTO.slice(1).map((rot, i) => {
                const m = i + 1;
                const r = realDe(m);
                const d = r == null ? null : r - (alvo.orc[i] ?? 0);
                const filtra = !semLeitura && m <= fechados;
                const ativo = mes === m;
                const Seta = d != null && d > 0 ? ArrowUp : ArrowDown;
                return (
                  <button key={m} type="button" disabled={!filtra} aria-pressed={filtra ? ativo : undefined}
                    onClick={() => setMes(ativo ? null : m)}
                    title={!filtra ? (m > fechados ? "Mês ainda não fechado" : "Mês sem leitura do realizado") : ativo ? "Voltar ao período todo" : `Só ${MESES_LONGO[m].toLowerCase()}`}
                    className={cn(
                      "rounded-md border px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
                      ativo ? "border-accent bg-accent-subtle ring-1 ring-accent" : "border-border bg-card hover:bg-muted",
                      m > fechados && "opacity-60",
                    )}>
                    <span className="flex items-center justify-between text-2xs text-muted-foreground">
                      <span>{rot}</span>
                      {ativo && <span className="font-semibold text-foreground">filtrando</span>}
                    </span>
                    <span className="tabular block text-sm font-semibold">{r == null ? DASH : brlAuto(r)}</span>
                    <span className={cn("tabular flex items-center gap-0.5 text-2xs", d != null && d > 0.5 ? toneText.danger : "text-muted-foreground")}>
                      {d != null && Math.abs(d) >= 0.5 && <Seta className="h-3 w-3" aria-hidden="true" />}
                      {d == null ? `orçado ${brlAuto(alvo.orc[i] ?? 0)}` : Math.abs(d) < 0.5 ? "no orçado" : `${d > 0 ? "+" : ""}${brlAuto(d)}`}
                      {d != null && Math.abs(d) >= 0.5 && <span className="sr-only">{d > 0 ? " acima do orçado" : " abaixo do orçado"}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {semLeitura ? (
            <Alert variant="warning" title="O realizado deste pacote não foi lido">
              Por isso o realizado e o desvio aparecem como “—”, e não há lançamentos para listar. O aviso no alto da página diz o motivo.
            </Alert>
          ) : (
            <>
              <section aria-label="De que se compõe o realizado" className="rounded-md border border-border bg-muted/40 p-3">
                <h3 className="text-sm font-semibold">Realizado de {ctx.rotulo}: <span className="tabular">{brl(comp.total)}</span></h3>
                {parcelas.length > 1 ? (
                  <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
                    {parcelas.map(x => (
                      <li key={x.rotulo} className="flex flex-wrap justify-between gap-x-3">
                        <span>{x.rotulo}</span><span className="tabular text-foreground">{brl(x.valor)}</span>
                      </li>
                    ))}
                  </ul>
                ) : parcelas.length === 1 ? (
                  <p className="mt-1 text-sm text-muted-foreground">Tudo em {parcelas[0].rotulo.toLowerCase()}.</p>
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground">Nada realizado nesta natureza nos seus centros em {ctx.rotulo}.</p>
                )}
              </section>

              {tem(comp.titulos) && (
                <Titulos ctx={ctx} centros={ctx.centros} nomeCR={nomeCR} titulo={`Títulos lançados nos centros em ${ctx.rotulo}`}
                  esperado={comp.titulos} oQue="a parcela dos títulos" />
              )}
              {tem(comp.repartido) && comp.baseRepartida && (
                <Titulos ctx={ctx} centros={null} nomeCR={nomeCR} titulo={`Encargo repartido: os títulos de ${ctx.rotulo}`}
                  esperado={comp.repartidoTotal} oQue="o encargo inteiro"
                  nota={
                    <p className="mb-2 text-sm text-muted-foreground">
                      Este encargo é lançado num centro só e repartido entre as áreas {BASE_REPARTIDA[comp.baseRepartida]}. A empresa
                      teve <span className="tabular font-semibold text-foreground">{brl(comp.repartidoTotal)}</span>; os seus centros
                      receberam <span className="tabular font-semibold text-foreground">{pct(fracao, { fraction: true })}</span>,{" "}
                      <span className="tabular font-semibold text-foreground">{brl(comp.repartido)}</span>. Abaixo, os títulos da empresa inteira.
                    </p>
                  } />
              )}
              {tem(comp.eventos) && <Eventos ctx={ctx} esperado={comp.eventos} />}
              {tem(comp.contabil) && (
                <Contabil ctx={ctx} contas={pacote?.contasCtb ?? []} esperado={comp.contabil}
                  comSemCentro={alvo.crs.includes(CENTRO_DO_SEM_CENTRO[alvo.codpacote])} semCentro={comp.contabilSemCentro} />
              )}
              {tem(comp.estoque) && (consumo
                ? <Entregas ctx={ctx} tops={consumo.tops} descricao={consumo.descricao} esperado={comp.estoque} />
                : <Estoque ctx={ctx} esperado={comp.estoque} />)}
            </>
          )}
          <p className="text-2xs text-muted-foreground">
            Fonte: metas da versão (AD_ORCVALOR) e o realizado até o documento (TGFFIN, TGFRAT, TFPFOL, TCBLAN, TGFCAB).
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
