// src/pages/ControlePresencaPage.tsx
// Controle de Presença: réplica da tela "NX People – Gestão de Absenteísmo" do
// RH (Apps Script), mais a visão "Agora", que a tela do RH não tem.
//
//  · Agora                         — batidas de hoje (AD_BATPONTO), em tempo real;
//  · Detalhamento diário, Controle
//    diário por empregado, Gráficos — apuração do ponto (AD_APUPONTO) com os
//                                     atestados do SESMT, fechada 1 a 2 dias depois.
//
// Diferença de número em relação à tela do RH: a base dela é uma cópia
// exportada (em 23/12 ainda parava em 17/12) e conta 9h por atestado; aqui é a
// apuração do dia, e atestado vale as horas da jornada, como a falta.
// Fontes e regras: lib/presenca e services/presencaService.
import React from "react";
import { Clock, Hourglass, RefreshCw, Stethoscope, Timer, Users, UserX } from "lucide-react";

import { useAuth } from "@/auth/AuthProvider";
import {
  FILTROS_VAZIOS,
  dataBR,
  diaMes,
  horasMin,
  isoDeData,
  isoValido,
  minutoDoDia,
  ocorrenciaPassa,
  opcoes,
  pessoaPassa,
  resumir,
  situacaoAgora,
  tamanhoPeriodo,
  type Filtros,
  type Ocorrencia,
} from "@/lib/presenca";
import { int } from "@/lib/formatDiretoria";
import { mensagemErro } from "@/lib/sankhyaRetorno";
import { cn } from "@/lib/utils";
import type { Sup } from "@/services/absenteismoService";
import {
  getOcorrencias,
  getPresencaHoje,
  getUltimasApuracoes,
  type PresencaHoje,
  type UltimasApuracoes,
} from "@/services/presencaService";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Select } from "@/components/ui/select";
import { PageHeader } from "@/components/patterns/PageHeader";
import { StatCard } from "@/components/patterns/StatCard";
import { FiltrosPresenca, type OpcoesFiltro } from "@/components/presenca/FiltrosPresenca";
import { AgoraPresenca } from "@/components/presenca/AgoraPresenca";
import { DetalhamentoDiario } from "@/components/presenca/DetalhamentoDiario";
import { ControleDiario } from "@/components/presenca/ControleDiario";
import { GraficosPresenca } from "@/components/presenca/GraficosPresenca";

type Aba = "AGORA" | "DETALHE" | "MATRIZ" | "GRAFICOS";
const ABAS: { id: Aba; label: string }[] = [
  { id: "AGORA", label: "Agora" },
  { id: "DETALHE", label: "Detalhamento diário" },
  { id: "MATRIZ", label: "Controle diário por empregado" },
  { id: "GRAFICOS", label: "Gráficos gerenciais" },
];

/** Período máximo da apuração: acima disso a matriz e a consulta ficam pesadas demais. */
const MAX_DIAS = 93;
const AUTO_OPCOES = [
  { s: 60, label: "Auto: 60 s" },
  { s: 300, label: "Auto: 5 min" },
  { s: 0, label: "Auto: desligado" },
];

/* "Apenas meus colaboradores": mesma regra do Absenteísmo (TFPFUN.USUVPJSUP),
   chave própria para uma tela não mudar a outra. */
const CHAVE_MEUS = "presenca:apenas-meus";
function lerMeus(): boolean {
  try { return localStorage.getItem(CHAVE_MEUS) !== "0"; } catch { return true; }
}
function gravarMeus(v: boolean) {
  try { localStorage.setItem(CHAVE_MEUS, v ? "1" : "0"); } catch { /* armazenamento bloqueado: só não lembra */ }
}

const ontem = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return isoDeData(d);
};
const horaLocal = (d: Date) => d.toLocaleTimeString("pt-BR");

export default function ControlePresencaPage() {
  const { user } = useAuth();
  const codusu = user?.codusu != null && Number.isFinite(Number(user.codusu)) ? Number(user.codusu) : null;
  const [apenasMeus, setApenasMeus] = React.useState(lerMeus);
  const sup: Sup = apenasMeus && codusu != null ? codusu : null;
  const trocarEscopo = (v: boolean) => { setApenasMeus(v); gravarMeus(v); };

  const [aba, setAba] = React.useState<Aba>("AGORA");
  const [filtros, setFiltros] = React.useState<Filtros>(FILTROS_VAZIOS);
  const [periodo, setPeriodo] = React.useState<{ ini: string; fim: string }>({ ini: "", fim: "" });
  /* O <input type="date"> muda a cada dígito: a consulta espera o usuário parar. */
  const [periodoConsulta, setPeriodoConsulta] = React.useState(periodo);
  React.useEffect(() => {
    const t = window.setTimeout(() => setPeriodoConsulta(periodo), 400);
    return () => window.clearTimeout(t);
  }, [periodo]);

  const [auto, setAuto] = React.useState(60);
  const [tickAgora, setTickAgora] = React.useState(0);
  const [tickApuracao, setTickApuracao] = React.useState(0);

  /* ── Até onde a apuração fechou; define o período inicial ── */
  const [ultimas, setUltimas] = React.useState<UltimasApuracoes | null>(null);
  React.useEffect(() => {
    let alive = true;
    getUltimasApuracoes()
      .then((u) => {
        if (!alive) return;
        setUltimas(u);
        // Como a tela do RH: abre no último dia com falta apurada.
        setPeriodo((p) => (p.ini ? p : { ini: u.falta ?? ontem(), fim: u.falta ?? ontem() }));
      })
      .catch(() => {
        if (alive) setPeriodo((p) => (p.ini ? p : { ini: ontem(), fim: ontem() }));
      });
    return () => { alive = false; };
  }, [tickApuracao]);

  const erroPeriodo = React.useMemo(() => {
    const { ini, fim } = periodo;
    if (!ini || !fim) return undefined;
    if (!isoValido(ini) || !isoValido(fim)) return "Data inválida.";
    if (ini > fim) return "A data inicial é depois da final.";
    if (tamanhoPeriodo(ini, fim) > MAX_DIAS) return `Escolha até ${MAX_DIAS} dias.`;
    return undefined;
  }, [periodo]);

  /* ── Ocorrências da apuração ─────────────────────────────── */
  const chaveOcor = `${periodoConsulta.ini}|${periodoConsulta.fim}|${sup ?? "todos"}`;
  const [ocor, setOcor] = React.useState<{ chave: string; rows: Ocorrencia[]; em: Date } | null>(null);
  const [ocorErro, setOcorErro] = React.useState<string | null>(null);
  const [ocorBuscando, setOcorBuscando] = React.useState(false);
  const periodoOk =
    isoValido(periodoConsulta.ini) && isoValido(periodoConsulta.fim) && periodoConsulta.ini <= periodoConsulta.fim &&
    tamanhoPeriodo(periodoConsulta.ini, periodoConsulta.fim) <= MAX_DIAS;

  React.useEffect(() => {
    if (!periodoOk) return;
    let alive = true;
    setOcorBuscando(true);
    setOcorErro(null);
    getOcorrencias(periodoConsulta.ini, periodoConsulta.fim, sup)
      .then((rows) => { if (alive) setOcor({ chave: chaveOcor, rows, em: new Date() }); })
      .catch((e: unknown) => { if (alive) setOcorErro(mensagemErro(e, "Falha ao carregar as ocorrências.")); })
      .finally(() => { if (alive) setOcorBuscando(false); });
    return () => { alive = false; };
    // chaveOcor resume período e escopo; o tick é a atualização.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveOcor, periodoOk, tickApuracao]);

  /* Só vale o que foi consultado para o recorte da tela. Esqueleto só quando o
     recorte muda (ou antes de saber o período inicial); na atualização
     automática os números antigos ficam na tela até chegarem os novos. */
  const ocorAtual = ocor?.chave === chaveOcor ? ocor : null;
  const ocorCarregando = !ocorErro && !ocorAtual && (periodoOk || !periodoConsulta.ini);

  /* ── Presença de hoje ───────────────────────────────────── */
  const [pres, setPres] = React.useState<{ sup: Sup; dados: PresencaHoje; em: Date } | null>(null);
  const [presErro, setPresErro] = React.useState<string | null>(null);
  const [presBuscando, setPresBuscando] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    setPresBuscando(true);
    setPresErro(null);
    getPresencaHoje(sup)
      .then((dados) => { if (alive) setPres({ sup, dados, em: new Date() }); })
      .catch((e: unknown) => { if (alive) setPresErro(mensagemErro(e, "Falha ao carregar a presença de hoje.")); })
      .finally(() => { if (alive) setPresBuscando(false); });
    return () => { alive = false; };
  }, [sup, tickAgora]);

  const presCarregando = !presErro && (!pres || pres.sup !== sup);

  /* ── Atualização automática: só a visão aberta ──────────── */
  React.useEffect(() => {
    if (!auto) return;
    const t = window.setInterval(() => {
      if (document.visibilityState !== "visible") return; // aba do navegador escondida: não consulta à toa
      if (aba === "AGORA") setTickAgora((n) => n + 1);
      else setTickApuracao((n) => n + 1);
    }, auto * 1000);
    return () => window.clearInterval(t);
  }, [auto, aba]);

  const atualizarTudo = () => { setTickAgora((n) => n + 1); setTickApuracao((n) => n + 1); };

  /* ── Filtros aplicados ──────────────────────────────────── */
  const ocorFiltradas = React.useMemo(
    () => (ocorAtual ? ocorAtual.rows.filter((o) => ocorrenciaPassa(o, filtros)) : []),
    [ocorAtual, filtros]
  );
  const pessoasAgora = React.useMemo(() => {
    if (!pres || presCarregando) return [];
    const agoraMin = minutoDoDia(pres.dados.agora) ?? 0;
    return pres.dados.pessoas
      .map((p) => situacaoAgora(p, agoraMin, pres.dados.feriado))
      .filter((p) => pessoaPassa(p, filtros));
  }, [pres, presCarregando, filtros]);

  /* Opções dos selects: tudo o que as duas bases trouxeram. */
  const opcoesFiltro: OpcoesFiltro = React.useMemo(() => {
    const todos = [...(ocor?.rows ?? []), ...(pres?.dados.pessoas ?? [])];
    return {
      gerentes: opcoes(todos, (p) => p.gerente),
      chefias: opcoes(todos, (p) => p.chefia),
      departamentos: opcoes(todos, (p) => p.departamento),
      funcoes: opcoes(todos, (p) => p.funcao),
      situacoes: opcoes(todos, (p) => p.situacao),
    };
  }, [ocor, pres]);

  const resumo = React.useMemo(() => resumir(ocorFiltradas), [ocorFiltradas]);

  const emAgora = aba === "AGORA";
  const buscando = emAgora ? presBuscando : ocorBuscando;
  const ultimaConsulta = emAgora ? pres?.em : ocorAtual?.em;
  const { ini, fim } = periodoConsulta;
  const alemDaApuracao = !emAgora && ultimas?.falta && fim > ultimas.falta;
  const arquivo = (nome: string) => `presenca-${nome}-${ini}_${fim}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Controle de Presença"
        description="Quem está e quem faltou hoje, pelas batidas de ponto; faltas, atrasos e atestados de cada dia, pela apuração."
        actions={
          <>
            <div className="w-40">
              <Select value={auto} onChange={(e) => setAuto(Number(e.target.value))} aria-label="Atualização automática">
                {AUTO_OPCOES.map((o) => <option key={o.s} value={o.s}>{o.label}</option>)}
              </Select>
            </div>
            <Button variant="outline" onClick={atualizarTudo} disabled={buscando}>
              <RefreshCw className={cn("h-4 w-4", buscando && "animate-spin")} /> Atualizar
            </Button>
          </>
        }
      >
        <div className="flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-2">
          {codusu != null ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Colaboradores">
                <Chip ativo={sup != null} onClick={() => trocarEscopo(true)}>Apenas meus colaboradores</Chip>
                <Chip ativo={sup == null} onClick={() => trocarEscopo(false)}>Todos</Chip>
              </div>
              <span className="text-2xs text-muted-foreground">
                {sup != null ? `Supervisor no cadastro: ${user?.name || `usuário ${codusu}`}` : "Empresa toda"}
              </span>
            </div>
          ) : <span />}
          <p className="text-2xs text-muted-foreground">
            {ultimaConsulta && <>Última consulta: <b className="tabular text-foreground">{horaLocal(ultimaConsulta)}</b> · </>}
            {ultimas?.falta
              ? <>Apuração: faltas até <b className="tabular text-foreground">{diaMes(ultimas.falta)}</b>, atrasos até <b className="tabular text-foreground">{diaMes(ultimas.atraso ?? ultimas.falta)}</b></>
              : "Apuração: consultando…"}
          </p>
        </div>
      </PageHeader>

      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Visão">
        {ABAS.map((a) => (
          <Chip key={a.id} ativo={aba === a.id} onClick={() => setAba(a.id)}>
            {a.id === "AGORA" && (
              <span className={cn("h-2 w-2 rounded-full", aba === "AGORA" ? "bg-primary-foreground" : "bg-success")} aria-hidden="true" />
            )}
            {a.label}
          </Chip>
        ))}
      </div>

      <FiltrosPresenca
        filtros={filtros}
        onFiltros={setFiltros}
        opcoes={opcoesFiltro}
        periodo={periodo}
        onPeriodo={setPeriodo}
        mostrarPeriodo={!emAgora}
        onLimpar={() => setFiltros(FILTROS_VAZIOS)}
        erroPeriodo={erroPeriodo}
      />

      {sup != null && codusu != null && emAgora && !presCarregando && pres?.dados.pessoas.length === 0 && (
        <Alert variant="info" title="Nenhum colaborador seu no ponto">
          Ninguém com você como supervisor no cadastro (TFPFUN.USUVPJSUP) aparece na apuração do ponto. Selecione “Todos” para ver a empresa toda.
        </Alert>
      )}

      {emAgora ? (
        presErro ? (
          <Alert variant="destructive" title="Falha ao carregar">{presErro}</Alert>
        ) : (
          <AgoraPresenca
            pessoas={pessoasAgora}
            loading={presCarregando}
            agora={pres?.dados.agora ?? ""}
            feriado={pres?.dados.feriado ?? false}
            chefiaAtiva={filtros.chefia}
            onChefia={(chefia) => setFiltros((f) => ({ ...f, chefia }))}
          />
        )
      ) : ocorErro ? (
        <Alert variant="destructive" title="Falha ao carregar">{ocorErro}</Alert>
      ) : (
        <>
          {alemDaApuracao && (
            <Alert variant="info" title="Período além da apuração">
              Faltas e atestados estão apurados até {dataBR(ultimas!.falta!)}, e atrasos até {dataBR(ultimas!.atraso ?? ultimas!.falta!)}.
              A apuração do ponto fecha 1 a 2 dias depois. Para hoje, use a visão “Agora”.
            </Alert>
          )}

          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard icon={Users} label="Colaboradores com ocorrências" loading={ocorCarregando}
              value={int(resumo.pessoas)} detail={`${int(resumo.registros)} ocorrências registradas`} />
            <StatCard icon={UserX} label="Colaboradores com faltas" loading={ocorCarregando}
              value={int(resumo.porTipo.FALTA.pessoas)} detail={`${int(resumo.porTipo.FALTA.registros)} registros`} />
            <StatCard icon={Hourglass} label="Horas de faltas" loading={ocorCarregando}
              value={horasMin(resumo.porTipo.FALTA.minutos)} detail="acumulado no período" />
            <StatCard icon={Clock} label="Colaboradores com atrasos" loading={ocorCarregando}
              value={int(resumo.porTipo.ATRASO.pessoas)} detail={`${int(resumo.porTipo.ATRASO.registros)} registros`} />
            <StatCard icon={Clock} label="Horas de atrasos" loading={ocorCarregando}
              value={horasMin(resumo.porTipo.ATRASO.minutos)} detail="acumulado no período" />
            <StatCard icon={Stethoscope} label="Colaboradores com atestados" loading={ocorCarregando}
              value={int(resumo.porTipo.ATESTADO.pessoas)} detail={`${int(resumo.porTipo.ATESTADO.registros)} registros`} />
            <StatCard icon={Stethoscope} label="Horas de atestados" loading={ocorCarregando}
              value={horasMin(resumo.porTipo.ATESTADO.minutos)} detail="horas da jornada do dia" />
            <StatCard icon={Timer} label="Total geral de horas" loading={ocorCarregando}
              value={horasMin(resumo.minutos)} detail="faltas + atrasos + atestados" />
          </div>

          {aba === "DETALHE" && (
            <DetalhamentoDiario rows={ocorFiltradas} loading={ocorCarregando} nomeArquivo={arquivo("detalhamento")} />
          )}
          {aba === "MATRIZ" && (
            <ControleDiario rows={ocorFiltradas} ini={ini} fim={fim} loading={ocorCarregando} nomeArquivo={arquivo("controle-diario")} />
          )}
          {aba === "GRAFICOS" && (
            <GraficosPresenca rows={ocorFiltradas} ini={ini} fim={fim} loading={ocorCarregando} />
          )}
        </>
      )}

      <p className="text-xs text-muted-foreground">
        <b>Agora</b>: batidas de ponto de hoje (<span className="font-mono">AD_BATPONTO</span>), contra a jornada do mesmo dia da
        semana na apuração. Sem batida = a jornada começou há mais de 10 min e não há batida. Só entra quem está no ponto.{" "}
        <b>Falta</b> e <b>atraso</b>: apuração do ponto (<span className="font-mono">AD_APUPONTO</span>); a falta vale as horas da
        jornada do dia. <b>Atestado</b>: falta coberta por atestado entregue ao SESMT (<span className="font-mono">AD_SESMTATESTADO</span>),
        com as mesmas horas da jornada. O símbolo “—” significa só que não há ocorrência registrada na data, não presença confirmada.
      </p>
    </div>
  );
}
