// src/pages/MeuCapexPage.tsx
// A One Page de CAPEX do líder (docs/MEU-ORCAMENTO.md, fase 2), no formato da
// ficha do workshop do Dia 3: 01 justificativa e escopo, 02 investimento e
// retorno, 03 execução e riscos.
//
// O líder lança a One Page como responsável, para qualquer centro (os dele
// vêm primeiro), grava o rascunho e envia à Diretoria. Devolvida, ele corrige
// e reenvia; aprovada, registra a entrega dos marcos. Aprovar, devolver,
// reprovar e vincular o projeto do Sankhya ficam no painel da diretoria.
//
// Porte de painel-diretoria (pages/CapexProjetoPage.tsx), com as mesmas
// pendências para enviar e as mesmas recusas: a regra é uma só.
import * as React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Ban, CalendarCheck, Save, Send } from "lucide-react";

import { useAuth } from "@/auth/AuthProvider";
import { PageHeader } from "@/components/patterns/PageHeader";
import { StatCard } from "@/components/patterns/StatCard";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { SkeletonText } from "@/components/ui/skeleton";
import { Secao } from "@/components/meu-orcamento/comum";
import { TD, TDN, TH, THEAD_TR, THN, zebra } from "@/components/meu-orcamento/estilo";
import { AreaTexto, BotaoComMotivo, Campo, StatusCapexBadge } from "@/components/meu-orcamento/capex/Campos";
import { CronogramaEditor } from "@/components/meu-orcamento/capex/CronogramaEditor";
import { CancelarDialog, EntregaDialog } from "@/components/meu-orcamento/capex/Dialogos";
import { HrnEditor } from "@/components/meu-orcamento/capex/HrnEditor";
import { OnePageVista, type DadosVista } from "@/components/meu-orcamento/capex/OnePageVista";
import {
  brParaIso, campoCls, fmtPayback, invalido, isoParaBr, lido, novoMarco, paraTexto, type MarcoForm,
} from "@/components/meu-orcamento/capex/formulario";
import { brl, brlAuto, DASH, pct } from "@/lib/formatDiretoria";
import { cn } from "@/lib/utils";
import {
  FATORES_VAZIOS, NOME_ACAO, NOME_ORCADO, NOME_TIPO, PRIORIDADES_GERAIS, TIPOS,
  faixaHrn, hrn, marcosVencidos, motivoSemEdicao, motivoSemEnvio, motivoSemRito, pendenciasParaEnviar,
  resumoPorTipo, retorno, usaRetorno,
  type FatoresHrn, type OrcadoCapex, type ProjetoNaVerba, type StatusCapex, type TipoCapex, type UsuarioCapex,
} from "@/orcamento/capex";
import {
  anosComVerba, cancelarOnePage, carregarOnePage, enviarOnePage, listarCentrosCapex, listarModelosBarco, listarVerbas,
  nomesDeUsuarios, projetosDoAno, registrarEntrega, salvarOnePage,
  type CamposOnePage, type CentroCapex, type MarcoOnePage, type ModeloBarco, type OnePage, type Resultado, type VerbaTipo,
} from "@/orcamento/capexGravacao";
import { erroDe } from "@/orcamento/consulta";
import { centrosDoGestor } from "@/orcamento/leituras";

type Form = {
  ano: number;
  titulo: string; tipo: TipoCapex; orcado: OrcadoCapex;
  codcencus: number | null; codusuResp: number | null; codgrupoprod: number | null;
  problema: string; escopo: string; impacto: string; kpi: string; kpiAtual: string; kpiMeta: string;
  valor: string; beneficio: string; custoRec: string; composicao: string;
  hrnAtual: FatoresHrn; hrnResidual: FatoresHrn; prioridade: string; riscos: string; validacao: string;
  marcos: MarcoForm[];
};

type Base = {
  op: OnePage | null;
  anos: number[];
  centros: CentroCapex[];
  /** Os centros de que o líder é o responsável (TSICUS.CODUSURESP). */
  meus: Set<number>;
  modelos: ModeloBarco[];
  nomes: Map<number, string>;
};

/** O que conta como alteração: o formulário sem as chaves de tela. */
const foto = (f: Form) => JSON.stringify({ ...f, marcos: f.marcos.map(m => [m.seq, m.marco, m.dtMarco, m.dtPagto, m.valor]) });

function formDe(op: OnePage | null, ano: number, codusu: number, sugestao: number | null): Form {
  const c = op?.capex;
  return {
    ano: c?.ano ?? ano,
    titulo: c?.titulo ?? "", tipo: c?.tipo ?? "M", orcado: c?.orcado ?? "P",
    codcencus: c ? c.codcencus : sugestao, codusuResp: c ? c.codusuResp : codusu, codgrupoprod: c?.codgrupoprod ?? null,
    problema: c?.problema ?? "", escopo: c?.escopo ?? "", impacto: c?.impacto ?? "",
    kpi: c?.kpi ?? "", kpiAtual: paraTexto(c?.kpiAtual), kpiMeta: paraTexto(c?.kpiMeta),
    valor: paraTexto(c?.valor), beneficio: paraTexto(c?.beneficio), custoRec: paraTexto(c?.custoRec), composicao: c?.composicao ?? "",
    hrnAtual: c?.hrnAtual ?? FATORES_VAZIOS, hrnResidual: c?.hrnResidual ?? FATORES_VAZIOS,
    prioridade: c?.prioridade ?? "", riscos: c?.riscos ?? "", validacao: c?.validacao ?? "",
    marcos: op?.marcos.length
      ? op.marcos.map(m => novoMarco({ seq: m.seq, marco: m.marco, dtMarco: brParaIso(m.dtMarco), dtPagto: brParaIso(m.dtPagto), valor: paraTexto(m.valor) }))
      : [novoMarco()],
  };
}

/** A One Page nova é do ano que vem, se ele já tem verba; senão, do último ano com verba. */
function anoPadrao(anos: number[]): number {
  const proximo = new Date().getFullYear() + 1;
  return anos.includes(proximo) ? proximo : anos[anos.length - 1] ?? proximo;
}

export default function MeuCapexPage() {
  const { nucapex: param } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const codusu = user?.codusu != null && Number.isFinite(Number(user.codusu)) ? Number(user.codusu) : null;
  const usuario: UsuarioCapex = { codusu, papel: null };
  const nova = param === "nova";
  const nucapex = nova ? null : Number(param);

  const [base, setBase] = React.useState<Base | null>(null);
  const [form, setForm] = React.useState<Form | null>(null);
  const [inicial, setInicial] = React.useState("");
  const [erro, setErro] = React.useState<string | null>(null);
  const [resultado, setResultado] = React.useState<Resultado | null>(null);
  const [ocupado, setOcupado] = React.useState(false);
  const [cancelar, setCancelar] = React.useState(false);
  const [entrega, setEntrega] = React.useState<MarcoOnePage | null>(null);
  const [recarga, setRecarga] = React.useState(0);
  const [verba, setVerba] = React.useState<{ ano: number; verbas: VerbaTipo[]; projetos: ProjetoNaVerba[] } | null>(null);

  React.useEffect(() => {
    let vivo = true;
    setErro(null);
    (async () => {
      if (codusu == null) throw new Error("Não foi possível identificar o seu usuário do Sankhya nesta sessão. Saia e entre de novo.");
      if (nucapex != null && !(nucapex > 0)) throw new Error("Endereço de One Page inválido.");
      const op = nucapex ? await carregarOnePage(nucapex) : null;
      if (nucapex && !op) throw new Error(`A One Page ${nucapex} não existe no Sankhya.`);
      const [anos, centros, meusCentros, modelos] = await Promise.all([
        anosComVerba(), listarCentrosCapex(), centrosDoGestor(codusu), listarModelosBarco().catch(() => [] as ModeloBarco[]),
      ]);
      const meus = new Set(meusCentros.map(c => c.codcencus));
      const c = op?.capex;
      // O líder vê as One Pages dele (responsável ou quem lançou) e as dos centros dele, como na lista.
      if (c && c.codusuResp !== codusu && c.codusu !== codusu && !(c.codcencus != null && meus.has(c.codcencus))) {
        throw new Error(`A One Page ${c.codigo} não é sua nem de um centro seu. Ela se acompanha no painel da diretoria.`);
      }
      const nomes = await nomesDeUsuarios([codusu, c?.codusuResp, c?.codusu, c?.codusuAprov, ...(op?.decisoes ?? []).map(d => d.codusu)]
        .filter((x): x is number => x != null));
      if (!vivo) return;
      const meusAtivos = centros.filter(x => meus.has(x.codcencus));
      const f = formDe(op, anoPadrao(anos), codusu, meusAtivos.length === 1 ? meusAtivos[0].codcencus : null);
      setBase({ op, anos, centros, meus, modelos, nomes });
      setForm(f);
      setInicial(foto(f));
    })().catch(e => { if (vivo) setErro(erroDe(e)); });
    return () => { vivo = false; };
  }, [param, recarga, codusu]); // eslint-disable-line react-hooks/exhaustive-deps -- nucapex deriva de param

  // A verba e as One Pages do ano: o saldo muda com o ano escolhido.
  const ano = form?.ano ?? null;
  React.useEffect(() => {
    if (ano == null) return;
    let vivo = true;
    Promise.all([listarVerbas(ano), projetosDoAno(ano)])
      .then(([verbas, projetos]) => { if (vivo) setVerba({ ano, verbas, projetos }); })
      .catch(e => { if (vivo) setErro(erroDe(e)); });
    return () => { vivo = false; };
  }, [ano, recarga]);

  const sujo = !!form && foto(form) !== inicial;
  React.useEffect(() => {
    if (!sujo) return;
    const aviso = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [sujo]);

  const voltar = (
    <Button variant="outline" size="sm" asChild>
      <Link to="/meu-orcamento"><ArrowLeft aria-hidden="true" /> Meu orçamento</Link>
    </Button>
  );

  if (erro) {
    return (
      <div className="space-y-4">
        <PageHeader title="One Page de CAPEX" actions={voltar} />
        <Alert variant="destructive" title="Não foi possível abrir a One Page">{erro}</Alert>
      </div>
    );
  }
  if (!base || !form || codusu == null) {
    return (
      <div className="space-y-4">
        <PageHeader title="One Page de CAPEX" actions={voltar} />
        <SkeletonText lines={8} />
      </div>
    );
  }

  const { op } = base;
  const capex = op?.capex ?? null;
  const status: StatusCapex | null = capex?.status ?? null;
  const muda = (p: Partial<Form>) => setForm(f => (f ? { ...f, ...p } : f));
  const nome = (c: number | null | undefined) => (c == null ? "" : base.nomes.get(c) ?? `Usuário ${c}`);

  // ── Números da tela ──
  const verbaDoAno = verba && verba.ano === form.ano ? verba : null;
  const valor = lido(form.valor), beneficio = lido(form.beneficio), custoRec = lido(form.custoRec);
  const resumo = verbaDoAno ? resumoPorTipo(verbaDoAno.verbas, verbaDoAno.projetos, capex?.nucapex) : null;
  const saldo = resumo ? resumo[form.tipo].saldo : null;
  const ret = usaRetorno(form.tipo) ? retorno(valor, beneficio, custoRec) : null;
  const faixaAtual = faixaHrn(hrn(form.hrnAtual));
  const prioridade = form.tipo === "S" ? faixaAtual?.prioridade ?? "" : form.prioridade;
  const errados = ([["CAPEX solicitado", form.valor], ["benefício", form.beneficio], ["custos recorrentes", form.custoRec],
    ["KPI atual", form.kpiAtual], ["meta do KPI", form.kpiMeta]] as const)
    .filter(([, t]) => invalido(t)).map(([n]): string => n)
    .concat(form.marcos.some(m => invalido(m.valor)) ? ["valor de marco"] : []);
  const pendencias = pendenciasParaEnviar({
    ano: form.ano, titulo: form.titulo, tipo: form.tipo, orcado: form.orcado, codcencus: form.codcencus, codusuResp: form.codusuResp,
    problema: form.problema, escopo: form.escopo, impacto: form.impacto,
    kpi: form.kpi, kpiAtual: lido(form.kpiAtual), kpiMeta: lido(form.kpiMeta),
    valor, beneficio, hrnAtual: form.hrnAtual, hrnResidual: form.hrnResidual, prioridade, validacao: form.validacao,
    marcos: form.marcos.map(m => ({ marco: m.marco, dtMarco: isoParaBr(m.dtMarco), dtPagto: isoParaBr(m.dtPagto), valor: lido(m.valor) })),
  }, saldo);

  // ── Quem pode ──
  const motivoEdicao = motivoSemEdicao(usuario, capex);
  const editavel = !motivoEdicao;
  const semVerba = verbaDoAno ? null : "Lendo a verba do ano…";
  const motivoGravar = motivoEdicao ?? (errados.length ? `Não é número: ${errados.join(", ")}.` : null);
  const motivoEnviar = motivoEdicao ?? motivoSemEnvio(usuario, status, form.codusuResp)
    ?? (errados.length ? `Não é número: ${errados.join(", ")}.` : null)
    ?? semVerba
    ?? (pendencias.length ? "Falta preencher: veja a lista ao lado." : null);
  const motivoRito = capex ? motivoSemRito(usuario, capex) : null;

  // ── Ações ──
  const camposParaGravar = (): CamposOnePage => ({
    ano: form.ano, titulo: form.titulo, tipo: form.tipo, orcado: form.orcado, codcencus: form.codcencus,
    codusuResp: form.codusuResp, codgrupoprod: form.codgrupoprod,
    problema: form.problema, escopo: form.escopo, impacto: form.impacto,
    kpi: form.kpi, kpiAtual: lido(form.kpiAtual), kpiMeta: lido(form.kpiMeta),
    valor, composicao: form.composicao, beneficio, custoRec,
    hrnAtual: form.hrnAtual, hrnResidual: form.hrnResidual, prioridade, riscos: form.riscos, validacao: form.validacao,
  });
  const gravarForm = () => salvarOnePage(
    camposParaGravar(),
    form.marcos.filter(m => m.seq != null || m.marco.trim() || m.dtMarco || m.dtPagto || m.valor.trim())
      .map(m => ({ seq: m.seq, marco: m.marco, dtMarco: isoParaBr(m.dtMarco), dtPagto: isoParaBr(m.dtPagto), valor: lido(m.valor) })),
    (op?.marcos ?? []).map(m => m.seq), codusu, capex?.nucapex,
  );
  /** Depois de gravar: a One Page nova ganha endereço; a existente relê o Sankhya. */
  const depois = (nu: number | undefined, r: Resultado) => {
    setResultado(r);
    if (nu && nova) navigate(`/meu-orcamento/capex/${nu}`, { replace: true });
    else setRecarga(x => x + 1);
  };
  const salvar = async () => {
    if (motivoGravar || ocupado) return;
    setOcupado(true);
    setResultado(null);
    const r = await gravarForm();
    setOcupado(false);
    if (!r.ok && !r.nucapex) { setResultado(r); return; }
    depois(r.nucapex, r);
  };
  const enviar = async () => {
    if (motivoEnviar || ocupado) return;
    setOcupado(true);
    setResultado(null);
    let nu = capex?.nucapex;
    if (sujo || !nu) {
      const g = await gravarForm();
      if (!g.ok) { setOcupado(false); if (g.nucapex) depois(g.nucapex, g); else setResultado(g); return; }
      nu = g.nucapex;
    }
    const r = await enviarOnePage(nu as number, codusu);
    setOcupado(false);
    depois(nu, r);
  };
  const confirmarCancelamento = async (motivo: string): Promise<Resultado> => {
    if (!capex) return { ok: false, msg: "Sem One Page." };
    const r = await cancelarOnePage(capex.nucapex, motivo, codusu);
    if (r.ok) depois(capex.nucapex, r);
    return r;
  };
  const confirmarEntrega = async (dt: string): Promise<Resultado> => {
    if (!capex || !entrega) return { ok: false, msg: "Sem marco." };
    const r = await registrarEntrega(capex.nucapex, entrega.seq, dt);
    if (r.ok) depois(capex.nucapex, r);
    return r;
  };

  // ── Ficha ──
  const centro = base.centros.find(c => c.codcencus === form.codcencus);
  const areaNome = centro ? `${centro.planta ? `${centro.planta} · ` : ""}${centro.descricao}` : form.codcencus != null ? `Centro ${form.codcencus}` : "";
  const ultima = op?.decisoes.length ? op.decisoes[op.decisoes.length - 1] : null;
  const vista: DadosVista = {
    codigo: capex?.codigo ?? "", titulo: form.titulo, tipo: form.tipo, orcado: form.orcado, status, revisao: capex?.revisao ?? 0,
    data: capex?.dhalter.slice(0, 10) ?? "", area: areaNome, responsavel: nome(form.codusuResp), prioridade,
    modelo: base.modelos.find(m => m.codGrupo === form.codgrupoprod)?.descricao ?? "",
    problema: form.problema, escopo: form.escopo, impacto: form.impacto,
    kpi: form.kpi, kpiAtual: lido(form.kpiAtual), kpiMeta: lido(form.kpiMeta),
    hrnAtual: form.hrnAtual, hrnResidual: form.hrnResidual,
    valor, saldo, retorno: ret, composicao: form.composicao,
    marcos: form.marcos.map(m => ({ marco: m.marco, dtMarco: m.dtMarco, dtPagto: m.dtPagto, valor: lido(m.valor) })),
    riscos: form.riscos, validacao: form.validacao,
    aprovacao: capex && (status === "A" || status === "C")
      ? { valor: capex.vlrAprov, data: capex.dtAprov, quem: nome(capex.codusuAprov), condicoes: capex.condicoes } : null,
    ultimaDecisao: ultima ? { acao: NOME_ACAO[ultima.acao], parecer: ultima.parecer, quem: nome(ultima.codusu), dh: ultima.dh } : null,
  };

  const situacao = situacaoDaOnePage(capex, ultima ? { ...ultima, quem: nome(ultima.codusu) } : null, nome);
  const outros = base.centros.filter(c => !base.meus.has(c.codcencus));
  const centrosPorPlanta = agrupar(outros, c => c.planta || "Sem planta");
  const meusCentros = base.centros.filter(c => base.meus.has(c.codcencus));
  const titulo = capex ? `${capex.codigo} · ${capex.titulo || "Sem título"}` : "Nova One Page de CAPEX";
  const vencidos = capex && (status === "A") && op ? new Map(marcosVencidos(op.marcos, new Date()).map(v => [v.seq, v])) : new Map();

  return (
    <div className="space-y-4">
      <PageHeader title={titulo}
        description={`CAPEX ${form.ano} · ${NOME_TIPO[form.tipo]}${capex ? ` · Rev. ${String(capex.revisao).padStart(2, "0")}` : ""} · responsável: ${nome(form.codusuResp) || DASH}`}
        actions={<>{status && <StatusCapexBadge status={status} />}{voltar}</>} />

      {situacao && <Alert variant={situacao.tom} title={situacao.titulo}>{situacao.texto}</Alert>}
      {resultado && (
        <Alert variant={resultado.ok ? "success" : "destructive"} title={resultado.ok ? resultado.msg : "Não gravou"}>
          {resultado.ok ? null : resultado.msg}
        </Alert>
      )}

      {capex && op && status === "A" && (
        <Secao titulo="Marcos e entrega" semPadding
          descricao="Registre a entrega de cada marco: sem o registro, marco vencido aparece como atraso. O plano aprovado não muda; reprogramação entra com o rito mensal.">
          {!op.marcos.length ? <p className="px-4 pb-4 text-sm text-muted-foreground">A One Page não tem cronograma.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-sm">
                <thead><tr className={THEAD_TR}>
                  <th className={cn(TH, "min-w-[10rem]")}>Marco</th><th className={TH}>Entrega prevista</th>
                  <th className={cn(TH, "hidden md:table-cell")}>Pagamento previsto</th><th className={cn(THN, "hidden sm:table-cell")}>Valor</th>
                  <th className={TH}>Entrega realizada</th><th className={TH}><span className="sr-only">Ação</span></th>
                </tr></thead>
                <tbody>
                  {op.marcos.map((m, i) => {
                    const v = vencidos.get(m.seq);
                    return (
                      <tr key={m.seq} className={cn("border-t border-border/60", zebra(i))}>
                        <td className={TD}>{m.marco || DASH}</td>
                        <td className={cn(TD, "tabular whitespace-nowrap")}>{m.dtMarcoRev || m.dtMarco || DASH}</td>
                        <td className={cn(TD, "tabular hidden whitespace-nowrap md:table-cell")}>{m.dtPagto || DASH}</td>
                        <td className={cn(TDN, "hidden sm:table-cell")}>{brl(m.valor)}</td>
                        <td className={cn(TD, "tabular whitespace-nowrap")}>
                          {m.dtReal || (v
                            ? <span className="text-warning">Vencido há {v.dias} dia{v.dias === 1 ? "" : "s"}</span>
                            : <span className="text-muted-foreground">A vencer</span>)}
                        </td>
                        <td className={TD}>
                          <BotaoComMotivo size="sm" variant="outline" motivo={motivoRito} onClick={() => setEntrega(m)}>
                            <CalendarCheck aria-hidden="true" /> {m.dtReal ? "Corrigir" : "Registrar entrega"}
                          </BotaoComMotivo>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Secao>
      )}

      {editavel ? (
        <>
          <Secao titulo="Identificação">
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Título do projeto" className="sm:col-span-2">
                {p => <input {...p} value={form.titulo} onChange={e => muda({ titulo: e.target.value })} maxLength={100} className={campoCls}
                  placeholder="Ex.: Molde da churrasqueira de fibra" />}
              </Campo>
              <Campo label="Ano do CAPEX" dica={capex ? "O ano define o código; para mudar, cancele e lance outra One Page." : "A One Page entra na verba deste ano."}>
                {p => (
                  <Select {...p} value={form.ano} disabled={!!capex} onChange={e => muda({ ano: Number(e.target.value) })}>
                    {(base.anos.includes(form.ano) ? base.anos : [...base.anos, form.ano]).map(a => <option key={a} value={a}>{a}</option>)}
                  </Select>
                )}
              </Campo>
              <Campo label="Tipo" dica={capex ? "O tipo define o código; para mudar, cancele e lance outra One Page." : undefined}>
                {p => (
                  <Select {...p} value={form.tipo} disabled={!!capex} onChange={e => muda({ tipo: e.target.value as TipoCapex, prioridade: "" })}>
                    {TIPOS.map(t => <option key={t} value={t}>{NOME_TIPO[t]}</option>)}
                  </Select>
                )}
              </Campo>
              <Campo label="Orçamento"
                dica={!verbaDoAno ? "Lendo a verba do ano…" : saldo == null ? `Sem verba de ${NOME_TIPO[form.tipo]} para ${form.ano}: só como Extra.` : `Saldo da verba de ${NOME_TIPO[form.tipo]} para aprovar: ${brl(saldo)}. Acima dele, só como Extra.`}>
                {p => (
                  <Select {...p} value={form.orcado} onChange={e => muda({ orcado: e.target.value as OrcadoCapex })}>
                    <option value="P">{NOME_ORCADO.P}</option>
                    <option value="E">{NOME_ORCADO.E}: fora da verba, só a Diretoria aprova</option>
                  </Select>
                )}
              </Campo>
              <Campo label="Área (centro de resultado)" dica="Qualquer centro: os seus vêm primeiro.">
                {p => (
                  <Select {...p} value={form.codcencus ?? ""} onChange={e => muda({ codcencus: e.target.value ? Number(e.target.value) : null })}>
                    <option value="">Escolha</option>
                    {form.codcencus != null && !centro && <option value={form.codcencus}>Centro {form.codcencus} (inativo)</option>}
                    {meusCentros.length > 0 && (
                      <optgroup label="Seus centros">
                        {meusCentros.map(c => <option key={c.codcencus} value={c.codcencus}>{c.descricao}{c.planta ? ` · ${c.planta}` : ""}</option>)}
                      </optgroup>
                    )}
                    {centrosPorPlanta.map(([planta, cs]) => (
                      <optgroup key={planta} label={planta}>
                        {cs.map(c => <option key={c.codcencus} value={c.codcencus}>{c.descricao}</option>)}
                      </optgroup>
                    ))}
                  </Select>
                )}
              </Campo>
              <Campo label="Responsável pela implantação e pelo benefício"
                dica={form.codusuResp === codusu ? "Você: é quem envia à Diretoria e assume o resultado." : "Só o responsável envia esta One Page."}>
                {p => <input {...p} value={nome(form.codusuResp) || DASH} readOnly className={cn(campoCls, "bg-muted")} />}
              </Campo>
              {form.tipo === "S" ? (
                <Campo label="Prioridade" dica="Segurança: pela faixa do HRN atual. Não se reduz a prioridade por falta de orçamento.">
                  {p => <input {...p} readOnly value={faixaAtual ? `${faixaAtual.prioridade} · ${faixaAtual.grau}` : "Preencha o HRN atual"} className={cn(campoCls, "bg-muted")} />}
                </Campo>
              ) : (
                <Campo label="Prioridade">
                  {p => (
                    <Select {...p} value={form.prioridade} onChange={e => muda({ prioridade: e.target.value })}>
                      <option value="">Escolha</option>
                      {Object.entries(PRIORIDADES_GERAIS).map(([k, r]) => <option key={k} value={k}>{r}</option>)}
                    </Select>
                  )}
                </Campo>
              )}
              {form.tipo === "P" && (
                <Campo label="Modelo (quando já existe no cadastro)">
                  {p => (
                    <Select {...p} value={form.codgrupoprod ?? ""} onChange={e => muda({ codgrupoprod: e.target.value ? Number(e.target.value) : null })}>
                      <option value="">Sem modelo no cadastro</option>
                      {base.modelos.map(m => <option key={m.codGrupo} value={m.codGrupo}>{m.descricao}{m.linha ? ` · ${m.linha}` : ""}</option>)}
                    </Select>
                  )}
                </Campo>
              )}
            </div>
          </Secao>

          <Secao titulo="01 · Justificativa e escopo">
            <div className="grid gap-3 sm:grid-cols-2">
              <AreaTexto label="Problema ou oportunidade" value={form.problema} onChange={v => muda({ problema: v })}
                placeholder="Situação atual, causa, perda ou demanda" />
              <AreaTexto label="Escopo e solução proposta" value={form.escopo} onChange={v => muda({ escopo: v })}
                placeholder="Entregável, alternativas comparadas (inclusive não fazer) e por que esta" />
              {form.tipo === "S" ? (
                <HrnEditor atual={form.hrnAtual} residual={form.hrnResidual}
                  onAtual={f => muda({ hrnAtual: f })} onResidual={f => muda({ hrnResidual: f })} />
              ) : (
                <>
                  <Campo label="Indicador de resultado (KPI)" className="sm:col-span-2">
                    {p => <input {...p} value={form.kpi} onChange={e => muda({ kpi: e.target.value })} maxLength={400} className={campoCls}
                      placeholder="Ex.: horas de retrabalho por ano" />}
                  </Campo>
                  <Campo label="KPI atual (baseline)">
                    {p => <input {...p} value={form.kpiAtual} onChange={e => muda({ kpiAtual: e.target.value })} inputMode="decimal"
                      aria-invalid={invalido(form.kpiAtual)} className={cn(campoCls, "tabular")} />}
                  </Campo>
                  <Campo label="Meta do KPI">
                    {p => <input {...p} value={form.kpiMeta} onChange={e => muda({ kpiMeta: e.target.value })} inputMode="decimal"
                      aria-invalid={invalido(form.kpiMeta)} className={cn(campoCls, "tabular")} />}
                  </Campo>
                </>
              )}
              <AreaTexto label="Impacto de não executar" value={form.impacto} onChange={v => muda({ impacto: v })} linhas={2}
                placeholder="Risco, perda, atraso ou não conformidade" />
            </div>
          </Secao>

          <Secao titulo="02 · Investimento e retorno">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Campo label="CAPEX solicitado (R$)">
                {p => <input {...p} value={form.valor} onChange={e => muda({ valor: e.target.value })} inputMode="decimal"
                  aria-invalid={invalido(form.valor)} className={cn(campoCls, "tabular")} />}
              </Campo>
              {usaRetorno(form.tipo) && (
                <>
                  <Campo label={form.tipo === "P" ? "Caixa incremental anual (R$)" : "Benefício bruto anual (R$)"}
                    dica={form.tipo === "P" ? "Não é preço menos custo do barco: é o caixa que recupera o CAPEX." : "Saving de caixa: quantidade evitada × custo unitário evitável."}>
                    {p => <input {...p} value={form.beneficio} onChange={e => muda({ beneficio: e.target.value })} inputMode="decimal"
                      aria-invalid={invalido(form.beneficio)} className={cn(campoCls, "tabular")} />}
                  </Campo>
                  <Campo label="Custos recorrentes anuais (R$)" dica="Manutenção, energia, consumíveis, licenças.">
                    {p => <input {...p} value={form.custoRec} onChange={e => muda({ custoRec: e.target.value })} inputMode="decimal"
                      aria-invalid={invalido(form.custoRec)} className={cn(campoCls, "tabular")} />}
                  </Campo>
                </>
              )}
              <AreaTexto label="Composição do CAPEX e premissas do retorno" value={form.composicao} onChange={v => muda({ composicao: v })}
                className="sm:col-span-2 lg:col-span-3"
                placeholder="Equipamentos, projeto, moldes, instalação; volume, saving líquido, margem incremental, ramp-up"
                dica="Horas liberadas só viram benefício com redução de custo ou venda comprovada: escreva a premissa." />
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Budget disponível" value={!verbaDoAno ? DASH : saldo == null ? "Sem verba" : brlAuto(saldo)} loading={!verbaDoAno}
                detail={`Saldo da verba de ${NOME_TIPO[form.tipo]} ${form.ano}, sem esta One Page`} />
              {usaRetorno(form.tipo) ? (
                <>
                  <StatCard label="Benefício líquido anual" value={ret ? brlAuto(ret.liquidoAnual) : DASH} detail="Benefício bruto − custos recorrentes" />
                  <StatCard label="Payback" value={fmtPayback(ret)} tone={ret ? (ret.atende ? "success" : "danger") : "neutral"}
                    detail="CAPEX ÷ benefício líquido mensal. Regra: menor que 12 meses" />
                  <StatCard label="ROI anual simples" value={ret ? pct(ret.roiPct, { decimals: 1 }) : DASH} detail="Benefício líquido anual ÷ CAPEX × 100" />
                </>
              ) : (
                <StatCard label="Payback" value="Não se aplica" detail="Segurança: a decisão é pelo risco (HRN), não pelo retorno" />
              )}
            </div>
            {usaRetorno(form.tipo) && ret && !ret.atende && (
              <p className="mt-2 text-sm text-destructive">
                {ret.paybackMeses == null ? "O benefício líquido não é positivo: não há payback." : "Não atende à regra de payback menor que 12 meses."}
                {form.tipo === "P" ? " Produto acima de 12 meses só segue como exceção da Diretoria." : " A Diretoria só aprova como exceção, com justificativa."}
              </p>
            )}
          </Secao>

          <Secao titulo="03 · Execução e riscos">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <p className="text-2xs text-muted-foreground">Cronograma e cash out: o Financeiro precisa da data de saída de caixa, não só da entrega.</p>
                <CronogramaEditor marcos={form.marcos} onChange={m => muda({ marcos: m })} capex={valor} />
              </div>
              <AreaTexto label="Principais riscos e contramedidas" value={form.riscos} onChange={v => muda({ riscos: v })}
                placeholder={form.tipo === "S" ? "Perigo, ação imediata e mitigação" : "O que pode dar errado e como evitar"} />
              <AreaTexto label="Critério de validação do benefício" value={form.validacao} onChange={v => muda({ validacao: v })} linhas={2}
                placeholder={form.tipo === "S" ? "SESMT verifica as proteções, os testes e o HRN residual" : "Quem mede o quê, e quem valida a economia"} />
            </div>
          </Secao>

          <Secao titulo="Gravar e enviar">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex flex-wrap content-start items-start gap-3">
                <BotaoComMotivo variant="outline" motivo={motivoGravar} ocupado={ocupado} onClick={salvar}>
                  <Save aria-hidden="true" /> {ocupado ? "Gravando…" : "Gravar rascunho"}
                </BotaoComMotivo>
                <BotaoComMotivo motivo={motivoEnviar} ocupado={ocupado} onClick={enviar}>
                  <Send aria-hidden="true" /> {status === "V" ? "Reenviar à Diretoria" : "Enviar à Diretoria"}
                </BotaoComMotivo>
                {capex && (
                  <BotaoComMotivo variant="ghost" motivo={motivoEdicao} ocupado={ocupado} onClick={() => setCancelar(true)}>
                    <Ban aria-hidden="true" /> Cancelar a One Page
                  </BotaoComMotivo>
                )}
                {sujo && <span className="basis-full text-sm text-muted-foreground">Há alterações não gravadas. Enviar grava antes.</span>}
              </div>
              {pendencias.length > 0 ? (
                <div className="text-sm">
                  <div className="font-semibold">Para enviar à Diretoria, falta:</div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
                    {pendencias.map(p => <li key={p}>{p}</li>)}
                  </ul>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">A One Page está completa para ir à Diretoria.</p>
              )}
            </div>
          </Secao>
        </>
      ) : (
        <>
          {motivoEdicao && status && ["R", "V"].includes(status) && <Alert variant="info" title="Você não edita esta One Page">{motivoEdicao}</Alert>}
          <OnePageVista v={vista} />
        </>
      )}

      {op && op.decisoes.length > 0 && (
        <Secao titulo="Histórico" semPadding descricao="Cada envio e cada decisão da Diretoria (AD_CAPEXDECISAO).">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-sm">
              <thead><tr className={THEAD_TR}>
                <th className={TH}>Quando</th><th className={TH}>Ação</th><th className={cn(TH, "hidden lg:table-cell")}>Rev.</th>
                <th className={cn(THN, "hidden sm:table-cell")}>Valor</th><th className={cn(TH, "min-w-[14rem]")}>Parecer</th>
                <th className={cn(TH, "hidden md:table-cell")}>Quem</th>
              </tr></thead>
              <tbody>
                {[...op.decisoes].reverse().map((d, i) => (
                  <tr key={d.seq} className={cn("border-t border-border/60 align-top", zebra(i))}>
                    <td className={cn(TD, "tabular whitespace-nowrap")}>{d.dh}</td>
                    <td className={TD}>{NOME_ACAO[d.acao] ?? d.acao}</td>
                    <td className={cn(TD, "tabular hidden lg:table-cell")}>{String(d.revisao).padStart(2, "0")}</td>
                    <td className={cn(TDN, "hidden sm:table-cell")}>{brl(d.valor)}</td>
                    <td className={cn(TD, "whitespace-pre-line")}>{d.parecer || DASH}</td>
                    <td className={cn(TD, "hidden md:table-cell")}>{nome(d.codusu) || DASH}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Secao>
      )}

      {cancelar && capex && <CancelarDialog codigo={capex.codigo} onConfirmar={confirmarCancelamento} onClose={() => setCancelar(false)} />}
      {entrega && capex && <EntregaDialog codigo={capex.codigo} marco={entrega} onConfirmar={confirmarEntrega} onClose={() => setEntrega(null)} />}
    </div>
  );
}

function agrupar<T>(itens: T[], chave: (t: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const i of itens) { const k = chave(i); m.set(k, [...(m.get(k) ?? []), i]); }
  return [...m];
}

/** A faixa do topo: em que pé está a One Page e de quem é a vez. */
function situacaoDaOnePage(
  c: OnePage["capex"] | null, ultima: { acao: string; parecer: string; quem: string; dh: string } | null, nome: (c: number | null) => string,
): { tom: "info" | "warning" | "success"; titulo: string; texto: React.ReactNode } | null {
  if (!c) return null;
  const quando = ultima ? ` por ${ultima.quem || DASH} em ${ultima.dh}` : "";
  switch (c.status) {
    case "R": return null;
    case "E": return { tom: "info", titulo: `Aguardando a Diretoria${ultima?.acao === "E" ? ` desde ${ultima.dh}` : ""}`, texto: "A Diretoria aprova, devolve para revisão ou reprova. Enquanto isso, a One Page não se edita." };
    case "V": return { tom: "warning", titulo: `Devolvida para revisão${quando}`, texto: <>{ultima?.parecer || "Sem parecer."} Ajuste a One Page e envie de novo.</> };
    case "A": return {
      tom: "success",
      titulo: `Aprovado: ${brl(c.vlrAprov)} (${NOME_ORCADO[c.orcado].toLowerCase()}) em ${c.dtAprov || DASH} por ${nome(c.codusuAprov) || DASH}`,
      texto: c.codproj
        ? "Compras lança os pedidos com o projeto do Sankhya no cabeçalho; o gasto aparece no Meu orçamento."
        : "Falta a Controladoria vincular o projeto do Sankhya: sem ele, Compras não tem onde lançar o pedido.",
    };
    case "N": return { tom: "warning", titulo: `Reprovada${quando}`, texto: ultima?.parecer || "Sem parecer." };
    case "X": return { tom: "info", titulo: `Cancelada${quando}`, texto: ultima?.parecer || "Sem motivo registrado." };
    case "C": return { tom: "info", titulo: "Encerrado", texto: c.resultado || "Sem resultado registrado." };
  }
}
