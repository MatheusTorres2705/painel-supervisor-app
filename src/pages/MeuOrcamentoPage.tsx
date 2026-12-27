// src/pages/MeuOrcamentoPage.tsx
// "Meu orçamento": o orçamento, o CAPEX e os impactos dos centros de
// resultado de que o usuário logado é o responsável (TSICUS.CODUSURESP, o
// mesmo campo do Orçamento por área da diretoria).
//
// Os números são os da diretoria: as regras estão copiadas em src/orcamento/
// (ver docs/MEU-ORCAMENTO.md). Sem meta na versão, a página diz isso em vez
// de mostrar desvio: o realizado inteiro pareceria estouro.
import * as React from "react";
import { Link } from "react-router-dom";
import { Building2, CircleDollarSign, FilePlus2, Landmark, PiggyBank, Receipt, TrendingUp, Wallet } from "lucide-react";

import { useAuth } from "@/auth/AuthProvider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { SkeletonText } from "@/components/ui/skeleton";
import { AsyncBoundary } from "@/components/patterns/AsyncBoundary";
import { EmptyState } from "@/components/patterns/EmptyState";
import { PageHeader } from "@/components/patterns/PageHeader";
import { StatCard } from "@/components/patterns/StatCard";
import { Secao } from "@/components/meu-orcamento/comum";
import { brlAutoSinal, tomDoDesvio } from "@/components/meu-orcamento/estilo";
import { DetalheNatureza, type AlvoDetalhe } from "@/components/meu-orcamento/DetalheNatureza";
import { DreTabela } from "@/components/meu-orcamento/DreTabela";
import { GraficoMensal } from "@/components/meu-orcamento/GraficoMensal";
import { ImpactoCapex, ImpactoEbit, ImpactoTarifa } from "@/components/meu-orcamento/Impactos";
import { AcoesTabela, CapexTabela, CentrosTabela, DesviosLista, PedidosTabela } from "@/components/meu-orcamento/Tabelas";
import { brl, brlAuto, DASH, int, pct } from "@/lib/formatDiretoria";
import { MESES_LONGO } from "@/lib/datetime";
import { versaoDoGestor } from "@/orcamento/regras";
import { resumirCapex, resumirOrcamento } from "@/orcamento/resumo";
import { ROTULO_STATUS, ROTULO_TIPO, type Versao } from "@/orcamento/tipos";
import { useCadastro, useCapex, useVersao } from "@/orcamento/useMeuOrcamento";

/** "Rev. 06 2027 · em construção": o ano só entra se a descrição não o trouxer. */
function rotuloVersao(v: Versao): string {
  const nome = v.descricao || ROTULO_TIPO[v.tipo];
  return `${nome.includes(String(v.ano)) ? nome : `${v.ano} · ${nome}`} · ${ROTULO_STATUS[v.status].toLowerCase()}`;
}

export default function MeuOrcamentoPage() {
  const { user } = useAuth();
  const codusu = user?.codusu != null && Number.isFinite(Number(user.codusu)) ? Number(user.codusu) : null;

  const { carga: cadCarga, recarregar: recarregarCad } = useCadastro(codusu);
  const cad = cadCarga?.dados;
  const [escolhida, setEscolhida] = React.useState<number | null>(null);
  const versao = React.useMemo(
    () => (cad ? cad.versoes.find(v => v.codversao === escolhida) ?? versaoDoGestor(cad.versoes) : null),
    [cad, escolhida],
  );
  const temCentros = !!cad?.centros.length;
  const { carga: vCarga, recarregar: recarregarVersao } = useVersao(temCentros ? cad : undefined, versao, codusu);
  const { carga: capexCarga, recarregar: recarregarCapex } = useCapex(cad, codusu);

  const dv = vCarga?.dados && vCarga.dados.versao.codversao === versao?.codversao ? vCarga.dados : null;
  const r = React.useMemo(() => (cad && dv ? resumirOrcamento(cad, dv) : null), [cad, dv]);
  const c = React.useMemo(() => (capexCarga?.dados ? resumirCapex(capexCarga.dados) : null), [capexCarga]);
  const carregandoVersao = temCentros && !vCarga?.erro && !dv;
  const [alvo, setAlvo] = React.useState<AlvoDetalhe | null>(null);
  const nomeCR = React.useCallback(
    (cr: number) => cad?.centros.find(x => x.codcencus === cr)?.descricao,
    [cad],
  );

  if (codusu == null) {
    return (
      <div className="space-y-6">
        <PageHeader title="Meu orçamento" />
        <Alert variant="warning" title="Usuário não identificado">
          Não foi possível identificar o seu usuário do Sankhya nesta sessão. Saia e entre de novo.
        </Alert>
      </div>
    );
  }

  const ate = r && r.fechados ? MESES_LONGO[r.fechados].toLowerCase() : "";
  const real = dv && dv.real !== "naoSeAplica" ? dv.real : null;
  const horasErro = dv && dv.horas !== "naoSeAplica" && dv.horas?.erro ? dv.horas.erro : null;
  const pedidosErro = dv && dv.pedidos !== "naoSeAplica" && dv.pedidos?.erro ? dv.pedidos.erro : null;
  // O detalhe compõe a linha com o realizado lido: sem ele, não abre.
  const rowsReal = real?.dados?.rows ?? null;
  const podeAbrir = !!(rowsReal && r && r.fechados > 0);
  const anoAtual = new Date().getFullYear();
  const desvioTom = tomDoDesvio(r?.ytd.desvio ?? null);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Meu orçamento"
        description="Orçamento, CAPEX e impactos dos centros de resultado em que você é o responsável."
        actions={cad && temCentros && cad.versoes.length > 0 && versao ? (
          <Field label="Versão do orçamento" className="w-full sm:w-[22rem]">
            {props => (
              <Select {...props} value={versao.codversao} title={rotuloVersao(versao)} onChange={e => setEscolhida(Number(e.target.value))}>
                {cad.versoes.map(v => (
                  <option key={v.codversao} value={v.codversao}>
                    {rotuloVersao(v)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : undefined}
      />

      <AsyncBoundary loading={!cadCarga} error={cadCarga?.erro} onRetry={recarregarCad} skeleton={<SkeletonText lines={6} />}>
        {cad && (
          <div className="space-y-6">
            {!temCentros ? (
              <EmptyState icon={Building2} title="Você não é o responsável de nenhum centro de resultado"
                description="A página mostra os centros em que o seu usuário está no campo “Usuário Responsável” do centro de resultado, no Sankhya. Se algum centro é seu, peça à Controladoria para fazer o cadastro." />
            ) : (
              <>
                <p className="text-2xs text-muted-foreground">
                  {cad.centros.length === 1 ? "Seu centro: " : `Seus ${int(cad.centros.length)} centros${cad.centros.length > 3 ? " de resultado, um a um em “Seus centros e a tarifa”" : ": "}`}
                  {cad.centros.length <= 3 && cad.centros.map(x => `${x.codcencus} ${x.descricao}`).join(" · ")}
                </p>

                {vCarga?.erro && (
                  <Alert variant="destructive" title="Não foi possível carregar o orçamento desta versão">
                    <div className="space-y-2">
                      <p>{vCarga.erro}</p>
                      <Button variant="outline" size="sm" onClick={recarregarVersao}>Tentar novamente</Button>
                    </div>
                  </Alert>
                )}
                {r && r.semMeta && versao && (
                  <Alert variant="warning" title={`Sem meta para os seus centros na versão ${versao.descricao || versao.codversao}`}>
                    A Controladoria ainda não carregou as metas por área desta versão. O realizado aparece, mas sem meta não há
                    desvio, disponível nem impacto: esses números ficam em branco até a carga.
                  </Alert>
                )}
                {r && r.fechados === 0 && versao && (
                  <Alert variant="info" title={`${versao.ano} ainda não tem mês fechado`}>
                    O realizado é comparado só com meses encerrados: ele começa a aparecer quando janeiro de {versao.ano} fechar.
                  </Alert>
                )}
                {dv?.aguardaContabil && (
                  <Alert variant="info" title="Fechamento contábil">{dv.aguardaContabil}</Alert>
                )}
                {real?.erro && (
                  <Alert variant="destructive" title="O realizado não pôde ser lido">
                    {real.erro}. O orçado aparece; realizado, desvio e impactos ficam em branco.
                  </Alert>
                )}
                {real?.dados && real.dados.semVinculo.length > 0 && (
                  <Alert variant="warning" title="Parte do realizado não pôde ser lida">
                    <ul className="list-disc space-y-0.5 pl-4">
                      {real.dados.semVinculo.map(m => <li key={m}>{m}</li>)}
                    </ul>
                  </Alert>
                )}
                {cad.semConsolidacao && (
                  <Alert variant="info" title="Centros antigos não consolidados">
                    O vínculo dos centros antigos com os novos (TSICUS.AD_CODCENCUSORI) não pôde ser lido: o gasto lançado em centro antigo não aparece no novo.
                  </Alert>
                )}

                <div className="grid grid-cols-2 gap-4 md:grid-cols-3 2xl:grid-cols-6">
                  <StatCard icon={Wallet} label="Orçado no ano" loading={carregandoVersao}
                    value={r ? (r.semMeta ? "Sem meta" : brlAuto(r.ano.orc)) : DASH}
                    detail={r ? `Metas das áreas (AD_ORCVALOR), ${versao?.descricao ?? ""}` : undefined} />
                  <StatCard icon={Receipt} label={ate ? `Orçado até ${ate}` : "Orçado até o mês fechado"} loading={carregandoVersao}
                    value={r && r.fechados && !r.semMeta ? brlAuto(r.ytd.orcComparavel) : DASH}
                    detail={r && !r.fechados ? "Nenhum mês fechado" : "Base do desvio: só meses encerrados"} />
                  <StatCard icon={CircleDollarSign} label={ate ? `Realizado até ${ate}` : "Realizado"} loading={carregandoVersao}
                    value={r?.ytd.real != null ? brlAuto(r.ytd.real) : DASH}
                    detail={r && !r.fechados ? "Nenhum mês fechado" : "Financeiro, contábil, estoque e folha, pela fonte de cada pacote"} />
                  <StatCard icon={TrendingUp} label="Desvio" loading={carregandoVersao} tone={r?.semMeta ? undefined : desvioTom}
                    value={r && !r.semMeta && r.ytd.desvio != null ? brlAutoSinal(r.ytd.desvio) : DASH}
                    detail={r?.semMeta ? "Sem meta, não há desvio"
                      : r?.ytd.desvio == null ? "Realizado − orçado dos meses fechados"
                        : `${r.ytd.desvio > 0.5 ? "Acima" : r.ytd.desvio < -0.5 ? "Abaixo" : "Igual ao"}${Math.abs(r.ytd.desvio) < 0.5 ? " orçado" : " do orçado"}${r.ytd.pctDesvio == null ? "" : ` (${pct(r.ytd.pctDesvio, { signed: true })})`}`} />
                  <StatCard icon={Landmark} label="Comprometido" loading={carregandoVersao}
                    value={typeof r?.comprometido === "number" ? brlAuto(r.comprometido) : DASH}
                    detail={r?.comprometido === "naoSeAplica" ? `Pedidos em aberto são a posição de hoje: só descontam do orçamento de ${anoAtual}`
                      : pedidosErro ? `Pedidos não lidos: ${pedidosErro}`
                        : `${int(new Set(r?.pedidos.map(p => p.nunota)).size)} pedidos de compra com saldo a receber`} />
                  <StatCard icon={PiggyBank} label={`Disponível em ${versao?.ano ?? ""}`} loading={carregandoVersao}
                    tone={r?.disponivel != null && r.disponivel < -0.5 ? "danger" : undefined}
                    value={r && !r.semMeta && r.disponivel != null ? brlAuto(r.disponivel) : DASH}
                    detail={r?.semMeta ? "Sem meta" : "Orçado do ano − realizado − comprometido"} />
                </div>

                <div className="grid gap-4 lg:grid-cols-3">
                  <ImpactoEbit r={r} loading={carregandoVersao} />
                  <ImpactoTarifa r={r} loading={carregandoVersao} horasErro={horasErro} />
                  <ImpactoCapex c={c} loading={!capexCarga} erro={capexCarga?.erro ?? null} />
                </div>

                {r && (
                  <>
                    <div className="grid gap-4 xl:grid-cols-3">
                      <Secao className="xl:col-span-2" titulo="Orçado × realizado por mês"
                        descricao={r.fechados ? `Realizado até ${ate}; o mês corrente ainda recebe lançamento.` : "Sem mês fechado ainda: só o orçado."}>
                        <GraficoMensal total={r.total} fechados={r.fechados} />
                      </Secao>
                      <Secao titulo="Onde o gasto passou do orçado" semPadding
                        descricao={r.fechados ? `As naturezas com maior desvio até ${ate}, centro a centro.` : undefined}>
                        {r.desvios.length ? (
                          <DesviosLista desvios={r.desvios} onAbrir={podeAbrir ? d => setAlvo({
                            codpacote: d.codpacote, codnat: d.codnat, natureza: d.natureza, crs: [d.cr], orc: d.orc, real: d.real,
                          }) : undefined} />
                        ) : (
                          <EmptyState title={r.fechados ? "Nenhuma natureza acima do orçado" : "Sem mês fechado"}
                            description={r.semMeta && r.fechados ? "Sem meta, todo gasto apareceria aqui: a lista espera a carga das metas." : undefined} />
                        )}
                      </Secao>
                    </div>

                    <Secao titulo="DRE dos seus centros" semPadding
                      descricao="Grupo → pacote → natureza. O orçado é a meta da área; o realizado conta só a fonte de cada pacote, como na diretoria. Toque numa natureza para ver os lançamentos até o documento.">
                      {r.dre.length > 1 ? (
                        <DreTabela dre={r.dre} fechados={r.fechados} onAbrir={podeAbrir ? l => {
                          if (l.codpacote && l.codnat != null && l.crs?.length) {
                            setAlvo({ codpacote: l.codpacote, codnat: l.codnat, natureza: l.rotulo, crs: l.crs, orc: l.orc, real: l.real });
                          }
                        } : undefined} />
                      ) : (
                        <EmptyState title="Nenhuma meta nem gasto nos seus centros nesta versão" />
                      )}
                    </Secao>

                    <Secao titulo="Seus centros e a tarifa" semPadding
                      descricao="Tarifa: desvio de Labor, Overhead e D&A do centro ÷ horas apontadas da planta dele (ou da fábrica inteira, no compartilhado).">
                      <CentrosTabela centros={r.centros} fechados={r.fechados} />
                    </Secao>

                    {r.pedidos.length > 0 && (
                      <Secao titulo="Pedidos de compra em aberto" semPadding
                        descricao={`O que já está comprometido nos seus centros (posição de hoje): ${brl(typeof r.comprometido === "number" ? r.comprometido : 0)}.`}>
                        <PedidosTabela pedidos={r.pedidos} />
                      </Secao>
                    )}

                    <Secao titulo="Suas ações em aberto" semPadding
                      descricao="Ações planejadas ou em execução em que você é o responsável (cadastro da diretoria, AD_ACAO).">
                      {r.acoes == null ? (
                        <EmptyState title="As ações não puderam ser lidas" />
                      ) : r.acoes.length ? <AcoesTabela acoes={r.acoes} fechados={r.fechados} /> : (
                        <EmptyState title={`Nenhuma ação em aberto em ${versao?.ano ?? ""}`} />
                      )}
                    </Secao>
                  </>
                )}
              </>
            )}

            <Secao titulo="CAPEX" semPadding
              descricao="One Pages em que você é o responsável ou que são de um centro seu, e os seus rascunhos. Real: títulos e pedidos do projeto do Sankhya, como no acompanhamento da diretoria."
              acao={
                <Button size="sm" asChild>
                  <Link to="/meu-orcamento/capex/nova"><FilePlus2 aria-hidden="true" /> Nova One Page</Link>
                </Button>
              }>
              <AsyncBoundary loading={!capexCarga} error={capexCarga?.erro} onRetry={recarregarCapex}
                isEmpty={!!c && !c.projetos.length} emptyTitle="Nenhuma One Page sua ou dos seus centros"
                emptyDescription="Para pedir um investimento, lance uma One Page: você grava o rascunho e envia à Diretoria quando estiver completa.">
                {c && <CapexTabela projetos={c.projetos} />}
              </AsyncBoundary>
            </Secao>
          </div>
        )}
      </AsyncBoundary>

      {alvo && cad && rowsReal && r && versao && (
        <DetalheNatureza alvo={alvo} ano={versao.ano} fechados={r.fechados} rows={rowsReal}
          pacotes={cad.pacotes} cons={cad.cons} nomeCR={nomeCR} onClose={() => setAlvo(null)} />
      )}
    </div>
  );
}
