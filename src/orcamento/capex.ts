// src/orcamento/capex.ts
// CÓPIA de painel-diretoria/src/lib/capex.ts (commit 0580c2c9), só com o
// import do `brl` trocado. As regras do CAPEX (docs/capex-2027.md da
// diretoria, §2 e §3), sem acesso a dados: os nomes das listas, o HRN, o
// payback e o ROI, o saldo da verba por tipo, o que falta para enviar uma One
// Page e quem pode fazer o quê. Mudou lá, copie aqui (docs/MEU-ORCAMENTO.md).
//
// As tabelas de fatores e de faixas do HRN são as dos slides 22 e 23 do
// workshop do Dia 3 (17/12/2026). Escala única: não misturar com outras.
import { brl } from "@/lib/formatDiretoria";

export type TipoCapex = "M" | "S" | "P";
export type OrcadoCapex = "P" | "E";
export type StatusCapex = "R" | "E" | "V" | "A" | "N" | "C" | "X";
export type AcaoCapex = "E" | "A" | "V" | "N" | "C" | "X";
export type PapelCapex = "D" | "C";

export const TIPOS: TipoCapex[] = ["M", "S", "P"];
export const NOME_TIPO: Record<TipoCapex, string> = { M: "Melhoria", S: "Segurança", P: "Produto" };
export const NOME_ORCADO: Record<OrcadoCapex, string> = { P: "Previsto na verba", E: "Extra" };
export const NOME_STATUS: Record<StatusCapex, string> = {
  R: "Rascunho", E: "Aguardando a Diretoria", V: "Devolvido para revisão",
  A: "Aprovado", N: "Reprovado", C: "Encerrado", X: "Cancelado",
};
export const NOME_ACAO: Record<AcaoCapex, string> = {
  E: "Enviado", A: "Aprovado", V: "Devolvido para revisão", N: "Reprovado", C: "Encerrado", X: "Cancelado",
};

/** Aprovado e encerrado consomem a verba (ou somam no Extra). */
export const CONSOME_VERBA: readonly StatusCapex[] = ["A", "C"];
/** Só rascunho e devolvido se editam. */
export const EDITAVEL: readonly StatusCapex[] = ["R", "V"];

// ── HRN ──────────────────────────────────────────────────────────────────────

export type ChaveHrn = "LO" | "FE" | "DPH" | "NP";
export const CHAVES_HRN: ChaveHrn[] = ["LO", "FE", "DPH", "NP"];
export type FatoresHrn = Record<ChaveHrn, number | null>;
export const FATORES_VAZIOS: FatoresHrn = { LO: null, FE: null, DPH: null, NP: null };

/** Slide 22: o valor de cada fator e o que ele quer dizer. */
export const FATORES_HRN: Record<ChaveHrn, { nome: string; opcoes: { valor: number; rotulo: string }[] }> = {
  LO: {
    nome: "Probabilidade (LO)",
    opcoes: [
      { valor: 0.033, rotulo: "Quase impossível" }, { valor: 1, rotulo: "Altamente improvável" },
      { valor: 1.5, rotulo: "Improvável" }, { valor: 2, rotulo: "Possível" },
      { valor: 5, rotulo: "Chance considerável" }, { valor: 8, rotulo: "Provável" },
      { valor: 10, rotulo: "Muito provável" }, { valor: 15, rotulo: "Certeza" },
    ],
  },
  FE: {
    nome: "Frequência da exposição (FE)",
    opcoes: [
      { valor: 0.5, rotulo: "Anual" }, { valor: 1, rotulo: "Mensal" }, { valor: 1.5, rotulo: "Semanal" },
      { valor: 2.5, rotulo: "Diária" }, { valor: 4, rotulo: "A cada hora" }, { valor: 5, rotulo: "Contínua" },
    ],
  },
  DPH: {
    nome: "Gravidade (DPH)",
    opcoes: [
      { valor: 0.1, rotulo: "Escoriação" }, { valor: 0.5, rotulo: "Lesão leve" }, { valor: 1, rotulo: "Fratura menor" },
      { valor: 2, rotulo: "Fratura importante" }, { valor: 4, rotulo: "Perda de dedos" }, { valor: 8, rotulo: "Perda de membro" },
      { valor: 10, rotulo: "Perda de 2 membros" }, { valor: 12, rotulo: "Doença crítica ou permanente" },
      { valor: 15, rotulo: "Fatalidade" },
    ],
  },
  NP: {
    nome: "Pessoas expostas (NP)",
    opcoes: [
      { valor: 1, rotulo: "1 a 2" }, { valor: 2, rotulo: "3 a 7" }, { valor: 4, rotulo: "8 a 15" },
      { valor: 8, rotulo: "16 a 50" }, { valor: 12, rotulo: "Mais de 50" },
    ],
  },
};

/** HRN = LO × FE × DPH × NP. `null` enquanto faltar um fator. */
export function hrn(f: FatoresHrn): number | null {
  if (CHAVES_HRN.some(k => f[k] == null)) return null;
  return (f.LO as number) * (f.FE as number) * (f.DPH as number) * (f.NP as number);
}

export type PrioridadeHrn = "P0" | "P1" | "P2" | "P3" | "P4";
export type FaixaHrn = { grau: string; prioridade: PrioridadeHrn; direcionamento: string };

/** Slide 23, do maior para o menor: a primeira faixa cujo piso o HRN alcança. */
const FAIXAS_HRN: (FaixaHrn & { piso: number })[] = [
  { piso: 1000, grau: "Inaceitável", prioridade: "P0", direcionamento: "Interromper a exposição imediatamente" },
  { piso: 500, grau: "Extremo", prioridade: "P0", direcionamento: "Intervenção imediata; controlar a exposição" },
  { piso: 100, grau: "Muito alto", prioridade: "P1", direcionamento: "Máxima prioridade; plano urgente" },
  { piso: 50, grau: "Alto", prioridade: "P2", direcionamento: "Correção prioritária" },
  { piso: 10, grau: "Significativo", prioridade: "P3", direcionamento: "Plano de redução do risco" },
  { piso: 5, grau: "Baixo", prioridade: "P4", direcionamento: "Melhoria programada" },
  { piso: 1, grau: "Muito baixo", prioridade: "P4", direcionamento: "Monitorar e melhorar" },
  { piso: 0, grau: "Insignificante", prioridade: "P4", direcionamento: "Manter e verificar os controles" },
];

export function faixaHrn(h: number | null): FaixaHrn | null {
  if (h == null || !Number.isFinite(h) || h < 0) return null;
  const f = FAIXAS_HRN.find(x => h >= x.piso)!;
  return { grau: f.grau, prioridade: f.prioridade, direcionamento: f.direcionamento };
}

/** Slide 26: prioridade de Melhoria e Produto. Segurança usa P0–P4 pelo HRN. */
export const PRIORIDADES_GERAIS: Record<"P1" | "P2" | "P3", string> = {
  P1: "P1 · Crítico: continuidade ou obrigação",
  P2: "P2 · Retorno: eficiência, redução de custo, produto estratégico",
  P3: "P3 · Complementar: melhoria sem urgência ou de menor impacto",
};

// ── Retorno ──────────────────────────────────────────────────────────────────

/** Regra da apresentação: payback MENOR que 12 meses. 12 exatos não atendem. */
export const PAYBACK_MAXIMO = 12;

export type Retorno = {
  /** Benefício bruto anual − custos recorrentes anuais. */
  liquidoAnual: number;
  /** CAPEX ÷ benefício líquido mensal; `null` quando o líquido não é positivo. */
  paybackMeses: number | null;
  /** Benefício líquido anual ÷ CAPEX × 100. */
  roiPct: number;
  atende: boolean;
};

/**
 * Payback e ROI simples (slide 15), sem ramp-up. `null` quando falta o CAPEX
 * ou o benefício: o painel não supõe benefício que ninguém declarou.
 */
export function retorno(valor: number | null, beneficio: number | null, custoRec: number | null): Retorno | null {
  if (valor == null || !(valor > 0) || beneficio == null) return null;
  const liquidoAnual = beneficio - (custoRec ?? 0);
  const mensal = liquidoAnual / 12;
  const paybackMeses = mensal > 0 ? valor / mensal : null;
  return {
    liquidoAnual,
    paybackMeses,
    roiPct: (liquidoAnual / valor) * 100,
    atende: paybackMeses != null && paybackMeses < PAYBACK_MAXIMO,
  };
}

/** Segurança não depende de retorno (slide 4); os outros dois seguem a regra. */
export const usaRetorno = (t: TipoCapex) => t !== "S";

// ── Verba e saldo ────────────────────────────────────────────────────────────

export type ProjetoNaVerba = {
  nucapex: number; tipo: TipoCapex; orcado: OrcadoCapex; status: StatusCapex;
  valor: number | null; vlrAprov: number | null;
};

export type ResumoTipo = {
  tipo: TipoCapex;
  /** `null` = sem verba cadastrada para o ano e o tipo. */
  verba: number | null;
  /** Σ valor aprovado dos projetos previstos na verba, aprovados ou encerrados. */
  aprovado: number;
  /** Verba − aprovado. `null` sem verba. */
  saldo: number | null;
  /** Σ valor aprovado dos projetos Extra: fora da verba, mostrado à parte. */
  extra: number;
  /** Σ valor solicitado das One Pages que esperam a Diretoria. */
  aguardando: number;
  nAguardando: number;
  nAprovados: number;
};

export function resumoPorTipo(
  verbas: { tipo: TipoCapex; valor: number }[],
  projetos: ProjetoNaVerba[],
  exceto?: number,
): Record<TipoCapex, ResumoTipo> {
  const r = {} as Record<TipoCapex, ResumoTipo>;
  for (const tipo of TIPOS) {
    const vs = verbas.filter(v => v.tipo === tipo);
    const verba = vs.length ? vs.reduce((a, v) => a + v.valor, 0) : null;
    const doTipo = projetos.filter(p => p.tipo === tipo && p.nucapex !== exceto);
    const consome = doTipo.filter(p => CONSOME_VERBA.includes(p.status));
    const aprovado = consome.filter(p => p.orcado === "P").reduce((a, p) => a + (p.vlrAprov ?? 0), 0);
    const extra = consome.filter(p => p.orcado === "E").reduce((a, p) => a + (p.vlrAprov ?? 0), 0);
    const esperando = doTipo.filter(p => p.status === "E");
    r[tipo] = {
      tipo, verba, aprovado, saldo: verba == null ? null : verba - aprovado, extra,
      aguardando: esperando.reduce((a, p) => a + (p.valor ?? 0), 0),
      nAguardando: esperando.length,
      nAprovados: consome.length,
    };
  }
  return r;
}

/** Previsto na verba só cabe até o saldo (com tolerância de centavo). */
export function cabeNoSaldo(valor: number, saldo: number | null): boolean {
  return saldo != null && valor <= saldo + 0.005;
}

/** "M-001": tipo + sequência do ano, a partir do maior código já usado. */
export function proximoCodigo(tipo: TipoCapex, codigosDoAno: string[]): string {
  const re = new RegExp(`^${tipo}-(\\d+)$`);
  const max = codigosDoAno.reduce((m, c) => { const x = re.exec(c.trim()); return x ? Math.max(m, Number(x[1])) : m; }, 0);
  return `${tipo}-${String(max + 1).padStart(3, "0")}`;
}

/** 4000100001 → "4.0001.00001", a máscara X.XXXX.XXXXX do projeto no Sankhya. */
export function mascaraProjeto(c: number): string {
  const d = String(c).padStart(10, "0");
  return `${d.slice(0, 1)}.${d.slice(1, 5)}.${d.slice(5)}`;
}

// ── Envio ────────────────────────────────────────────────────────────────────

export type MarcoPlano = { marco: string; dtMarco: string; dtPagto: string; valor: number | null };

export type DadosEnvio = {
  ano: number;
  titulo: string; tipo: TipoCapex; orcado: OrcadoCapex;
  codcencus: number | null; codusuResp: number | null;
  problema: string; escopo: string; impacto: string;
  kpi: string; kpiAtual: number | null; kpiMeta: number | null;
  valor: number | null; beneficio: number | null;
  hrnAtual: FatoresHrn; hrnResidual: FatoresHrn;
  prioridade: string; validacao: string;
  marcos: MarcoPlano[];
};

/**
 * O que falta para a One Page ir à Diretoria, na ordem da ficha. Lista vazia =
 * pode enviar. O saldo é o do tipo no ano, sem contar esta One Page.
 */
export function pendenciasParaEnviar(d: DadosEnvio, saldo: number | null): string[] {
  const p: string[] = [];
  if (!d.titulo.trim()) p.push("Dê um título ao projeto.");
  if (d.codcencus == null) p.push("Escolha a área (centro de resultado).");
  if (d.codusuResp == null) p.push("Escolha o responsável pela implantação e pelo benefício.");
  if (!d.problema.trim()) p.push("Descreva o problema ou a oportunidade.");
  if (!d.escopo.trim()) p.push("Descreva o escopo e a solução proposta.");
  if (!d.impacto.trim()) p.push("Diga o que acontece se o projeto não for executado.");
  if (d.tipo === "M") {
    if (!d.kpi.trim()) p.push("Informe o indicador de resultado (KPI).");
    if (d.kpiAtual == null || d.kpiMeta == null) p.push("Informe o valor atual e a meta do KPI.");
  }
  if (d.tipo === "S") {
    if (hrn(d.hrnAtual) == null) p.push("Preencha os quatro fatores do HRN atual.");
    if (hrn(d.hrnResidual) == null) p.push("Preencha os quatro fatores do HRN residual estimado.");
  } else if (!d.prioridade) {
    p.push("Escolha a prioridade (P1, P2 ou P3).");
  }
  if (!(d.valor != null && d.valor > 0)) p.push("Informe o CAPEX solicitado.");
  if (usaRetorno(d.tipo) && d.beneficio == null) {
    p.push(d.tipo === "P"
      ? "Informe o caixa incremental anual: sem ele não há payback."
      : "Informe o benefício bruto anual: sem ele não há payback.");
  }
  const marcos = d.marcos.filter(m => m.marco.trim() || m.dtPagto || m.valor != null);
  if (!marcos.length) p.push("Monte o cronograma: ao menos um marco com data de pagamento e valor.");
  else if (marcos.some(m => !m.marco.trim() || !m.dtPagto || !(m.valor != null && m.valor > 0))) {
    p.push("Há marco do cronograma sem nome, data de pagamento ou valor.");
  } else if (d.valor != null && Math.abs(marcos.reduce((a, m) => a + (m.valor ?? 0), 0) - d.valor) > 0.005) {
    p.push(`Os pagamentos do cronograma somam ${brl(marcos.reduce((a, m) => a + (m.valor ?? 0), 0))} e o CAPEX solicitado é ${brl(d.valor)}: têm de fechar.`);
  }
  if (!d.validacao.trim()) p.push("Diga como o benefício será validado e por quem.");
  if (d.orcado === "P" && d.valor != null && d.valor > 0 && !cabeNoSaldo(d.valor, saldo)) {
    p.push(saldo == null
      ? `Não há verba de ${NOME_TIPO[d.tipo]} para ${d.ano}: só pode seguir como Extra.`
      : `O CAPEX passa do saldo da verba de ${NOME_TIPO[d.tipo]} (${brl(saldo)}): só pode seguir como Extra.`);
  }
  return p;
}

// ── Quem pode ────────────────────────────────────────────────────────────────

export type UsuarioCapex = { codusu: number | null; papel: PapelCapex | null };
type Dono = { status: StatusCapex; codusuResp: number | null; codusu: number | null };

/**
 * Lançar: qualquer usuário identificado. Editar uma One Page em rascunho ou
 * devolvida: o responsável, quem lançou, a Diretoria e a Controladoria.
 */
export function motivoSemEdicao(u: UsuarioCapex, c: Dono | null): string | null {
  if (!u.codusu) return "Não foi possível identificar o seu usuário no Sankhya.";
  if (!c) return null;
  if (!EDITAVEL.includes(c.status)) return `One Page ${NOME_STATUS[c.status].toLowerCase()}: não se edita mais.`;
  if (u.papel || u.codusu === c.codusuResp || u.codusu === c.codusu) return null;
  return "Só o responsável, quem lançou, a Diretoria e a Controladoria editam esta One Page.";
}

/** Enviar é do responsável: é ele quem assume o compromisso pelo resultado. */
export function motivoSemEnvio(u: UsuarioCapex, status: StatusCapex | null, codusuResp: number | null): string | null {
  if (!u.codusu) return "Não foi possível identificar o seu usuário no Sankhya.";
  if (status && !EDITAVEL.includes(status)) return null;
  if (codusuResp == null) return "Escolha o responsável: é ele quem envia.";
  if (u.codusu !== codusuResp) return "Só o responsável envia a One Page: é ele quem assume o compromisso.";
  return null;
}

export function motivoSemDecisao(u: UsuarioCapex, status: StatusCapex): string | null {
  if (status !== "E") return null;
  return u.papel === "D" ? null : "Só a Diretoria aprova, devolve ou reprova.";
}

export function motivoSemVinculo(u: UsuarioCapex, status: StatusCapex): string | null {
  if (status !== "A") return null;
  return u.papel ? null : "Só a Controladoria e a Diretoria vinculam o projeto do Sankhya.";
}

/**
 * A Diretoria aprova fora da regra só com justificativa escrita: Melhoria e
 * Produto sem payback menor que 12 meses (Produto: "exceção da Diretoria").
 */
export function excecaoDeRetorno(tipo: TipoCapex, r: Retorno | null): string | null {
  if (!usaRetorno(tipo)) return null;
  if (!r) return "A One Page não tem benefício declarado, então não há payback.";
  if (r.atende) return null;
  return r.paybackMeses == null
    ? "O benefício líquido não é positivo: não há payback."
    : "O payback não é menor que 12 meses.";
}

// ── Acompanhamento (fase 2) ──────────────────────────────────────────────────
//
// O real vem do Sankhya pelo projeto (TCSPRJ) ligado à One Page. As regras de
// como o projeto chega ao título e ao pedido ficam no capexRealService; aqui,
// só a leitura: quanto foi gasto, comprometido e pago contra o aprovado, os
// marcos vencidos e o farol.

/** Natureza do pacote CAPEX: é o que a verba cobre e o que o alerta procura. */
export const PACOTE_CAPEX = "CAPEX";
/**
 * Adiantamento a fornecedor não é custo: vira custo quando a nota chega, e o
 * título da nota é baixado por compensação. Contar os dois dobraria o gasto.
 */
export const PACOTE_ADIANTAMENTO = "ADIANT_FORNEC";
/** Grupo dos pacotes que não são orçamento de área (CAPEX, tributos, patrimoniais). */
export const GRUPO_FORA = "FORA";

/** Um título do projeto: o que a leitura precisa dele. */
export type MovProjeto = {
  codproj: number;
  /** Competência (TGFFIN.DTNEG), "DD/MM/YYYY". */
  dtneg: string;
  /** Data da baixa, "DD/MM/YYYY" ou "" quando em aberto. */
  dtbaixa: string;
  valor: number;
  /** Valor baixado; 0 em aberto. */
  pago: number;
  codpacote: string;
  /** Grupo do pacote da natureza (AD_ORCPACOTE.GRUPO). */
  grupo: string;
};

export type RealDoProjeto = {
  realizado: number;
  pago: number;
  comprometido: number;
  /**
   * Parte do realizado em natureza de orçamento de área (pacote de grupo
   * diferente de FORA): conta no projeto e também no orçamento da área.
   */
  opex: number;
  nTitulos: number;
  nPedidos: number;
};

/** O título entra no realizado do projeto? Adiantamento não (ver acima). */
export const contaNoRealizado = (m: Pick<MovProjeto, "codpacote">) => m.codpacote !== PACOTE_ADIANTAMENTO;
/** Natureza que também está no orçamento de alguma área. */
export const ehNaturezaDeArea = (m: Pick<MovProjeto, "codpacote" | "grupo">) =>
  !!m.codpacote && m.grupo !== GRUPO_FORA && m.codpacote !== PACOTE_CAPEX;

export function realDoProjeto(codproj: number, titulos: MovProjeto[], pedidos: { codproj: number; valor: number }[]): RealDoProjeto {
  const ts = titulos.filter(t => t.codproj === codproj && contaNoRealizado(t));
  const ps = pedidos.filter(p => p.codproj === codproj);
  return {
    realizado: ts.reduce((a, t) => a + t.valor, 0),
    pago: ts.reduce((a, t) => a + t.pago, 0),
    comprometido: ps.reduce((a, p) => a + p.valor, 0),
    opex: ts.filter(ehNaturezaDeArea).reduce((a, t) => a + t.valor, 0),
    nTitulos: ts.length,
    nPedidos: ps.length,
  };
}

/**
 * "DD/MM/YYYY" → data local, sem hora. `null` se vazio ou inválido, inclusive
 * dia que o mês não tem ("31/02" não vira 03/03, como o `Date` faria calado).
 */
export function dataBr(s: string): Date | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s ?? "");
  if (!m) return null;
  const [dd, mm, aa] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const d = new Date(aa, mm, dd);
  return d.getFullYear() === aa && d.getMonth() === mm && d.getDate() === dd ? d : null;
}

const DIA_MS = 86_400_000;
const inicioDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export type MarcoAcomp = {
  seq: number; marco: string;
  dtMarco: string; dtPagto: string; valor: number | null;
  dtMarcoRev: string; dtPagtoRev: string; valorRev: number | null;
  dtReal: string;
};

/**
 * Data do marco: a entrega reprogramada, a entrega do plano e, sem data de
 * entrega, o pagamento (marco "Pedido / sinal" acontece quando se paga).
 */
export const dataDoMarco = (m: MarcoAcomp) => m.dtMarcoRev || m.dtMarco || m.dtPagtoRev || m.dtPagto;

export type MarcoVencido = { seq: number; marco: string; data: string; dias: number };

export function marcosVencidos(marcos: MarcoAcomp[], hoje: Date): MarcoVencido[] {
  const h = inicioDia(hoje).getTime();
  return marcos.flatMap(m => {
    if (m.dtReal) return [];
    const data = dataDoMarco(m);
    const d = dataBr(data);
    if (!d || d.getTime() >= h) return [];
    return [{ seq: m.seq, marco: m.marco, data, dias: Math.round((h - d.getTime()) / DIA_MS) }];
  });
}

/** Σ dos pagamentos do plano aprovado com data até hoje. O plano não muda depois da aprovação. */
export function previstoAte(marcos: MarcoAcomp[], hoje: Date): number {
  const h = inicioDia(hoje).getTime();
  return marcos.reduce((a, m) => {
    const d = dataBr(m.dtPagto);
    return d && d.getTime() <= h ? a + (m.valor ?? 0) : a;
  }, 0);
}

export type TomFarol = "ok" | "warn" | "bad";
export const MOTIVO_SEM_PROJETO = "Sem o projeto do Sankhya vinculado, o gasto não é lido.";
export type Farol = { tom: TomFarol; rotulo: string; motivos: string[] };

export type LeituraProjeto = {
  aprovado: number;
  /** `null` sem projeto do Sankhya: o gasto não tem por onde ser lido. */
  real: RealDoProjeto | null;
  /** Realizado + comprometido: o mínimo que o projeto vai custar. */
  exposicao: number | null;
  /** Aprovado − realizado − comprometido. */
  saldo: number | null;
  previstoAteHoje: number;
  /** Pago − previsto até hoje: negativo = atrás do plano, nunca "economia". */
  pagoMenosPrevisto: number | null;
  vencidos: MarcoVencido[];
  entregues: number;
  totalMarcos: number;
  farol: Farol;
};

/**
 * A leitura de um projeto aprovado (§6.3), no que a fase 2 já tem:
 * - vermelho: realizado + comprometido passam do aprovado;
 * - amarelo: marco vencido sem entrega registrada, ou sem projeto do Sankhya;
 * - verde: o resto.
 * Pagamento reprogramado e gasto à frente do físico entram com o rito mensal.
 */
export function lerProjeto(
  p: { vlrAprov: number | null; codproj: number | null },
  marcos: MarcoAcomp[], real: RealDoProjeto | null, hoje: Date,
): LeituraProjeto {
  const aprovado = p.vlrAprov ?? 0;
  const r = p.codproj == null ? null : real;
  const exposicao = r ? r.realizado + r.comprometido : null;
  const saldo = exposicao == null ? null : aprovado - exposicao;
  const previstoAteHoje = previstoAte(marcos, hoje);
  const vencidos = marcosVencidos(marcos, hoje);
  const motivos: string[] = [];
  let tom: TomFarol = "ok";
  let rotulo = "No plano";
  if (saldo != null && saldo < -0.005) {
    tom = "bad"; rotulo = "Acima do aprovado";
    motivos.push(`Realizado + comprometido passam do aprovado em ${brl(-saldo)}.`);
  }
  if (p.codproj == null) {
    if (tom === "ok") { tom = "warn"; rotulo = "Sem projeto do Sankhya"; }
    motivos.push(MOTIVO_SEM_PROJETO);
  }
  if (vencidos.length) {
    if (tom === "ok") { tom = "warn"; rotulo = vencidos.length === 1 ? "Marco atrasado" : "Marcos atrasados"; }
    const pior = vencidos.reduce((a, v) => (v.dias > a.dias ? v : a));
    motivos.push(vencidos.length === 1
      ? `"${pior.marco}" venceu em ${pior.data} sem entrega registrada (${pior.dias} dia${pior.dias === 1 ? "" : "s"}).`
      : `${vencidos.length} marcos vencidos sem entrega registrada; o mais antigo, "${pior.marco}", há ${pior.dias} dias.`);
  }
  return {
    aprovado, real: r, exposicao, saldo, previstoAteHoje,
    pagoMenosPrevisto: r ? r.pago - previstoAteHoje : null,
    vencidos, entregues: marcos.filter(m => m.dtReal).length, totalMarcos: marcos.length,
    farol: { tom, rotulo, motivos },
  };
}

export type PontoMes = {
  ano: number; mes: number;
  previsto: number; pago: number; realizado: number;
  previstoAcum: number; pagoAcum: number; realizadoAcum: number;
};

/**
 * Mês a mês, do primeiro movimento (plano ou real) até o último pagamento do
 * plano ou o mês de hoje, o que vier depois. O acumulado do real para no mês
 * de hoje: depois dele, só o plano.
 */
export function serieMensal(marcos: MarcoAcomp[], titulos: MovProjeto[], hoje: Date): PontoMes[] {
  const chave = (d: Date) => d.getFullYear() * 12 + d.getMonth();
  const plano = new Map<number, number>(), pago = new Map<number, number>(), real = new Map<number, number>();
  const soma = (m: Map<number, number>, d: Date | null, v: number) => { if (d && v) m.set(chave(d), (m.get(chave(d)) ?? 0) + v); };
  for (const m of marcos) soma(plano, dataBr(m.dtPagto), m.valor ?? 0);
  for (const t of titulos.filter(contaNoRealizado)) { soma(real, dataBr(t.dtneg), t.valor); soma(pago, dataBr(t.dtbaixa), t.pago); }
  const todas = [...plano.keys(), ...pago.keys(), ...real.keys()];
  if (!todas.length) return [];
  const agora = chave(hoje);
  const ini = Math.min(...todas), fim = Math.max(...todas, agora);
  const pontos: PontoMes[] = [];
  let pa = 0, pg = 0, re = 0;
  for (let k = ini; k <= fim; k++) {
    const previsto = plano.get(k) ?? 0, p = pago.get(k) ?? 0, r = real.get(k) ?? 0;
    pa += previsto; pg += p; re += r;
    pontos.push({
      ano: Math.floor(k / 12), mes: (k % 12) + 1, previsto, pago: p, realizado: r,
      previstoAcum: pa, pagoAcum: k <= agora ? pg : NaN, realizadoAcum: k <= agora ? re : NaN,
    });
  }
  return pontos;
}

/**
 * Gasto de CAPEX sem One Page aprovada, no ano da carteira:
 * - anterior: veio de pedido feito antes do ano (decisão de 23/12/2026: os
 *   pedidos de 2026 ficam à parte, fora da verba de 2027);
 * - semProjeto: sem projeto no título, na nota nem no pedido;
 * - foraDaCarteira: com projeto, mas de nenhuma One Page aprovada.
 */
export type ClasseFora = "anterior" | "semProjeto" | "foraDaCarteira";

export function classeFora(codproj: number, dtPedido: string, ano: number): ClasseFora {
  const d = dataBr(dtPedido);
  if (d && d.getFullYear() < ano) return "anterior";
  return codproj ? "foraDaCarteira" : "semProjeto";
}

/** Registrar a entrega de um marco: o responsável, a Controladoria e a Diretoria (o rito mensal, §4.3). */
export function motivoSemRito(u: UsuarioCapex, c: Dono): string | null {
  if (!u.codusu) return "Não foi possível identificar o seu usuário no Sankhya.";
  if (c.status !== "A") return `One Page ${NOME_STATUS[c.status].toLowerCase()}: a entrega dos marcos só se registra em projeto aprovado.`;
  if (u.papel || u.codusu === c.codusuResp) return null;
  return "Só o responsável, a Controladoria e a Diretoria registram a entrega dos marcos.";
}
