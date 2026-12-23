// src/lib/presenca.ts
// Regras puras do Controle de Presença: tipos de ocorrência, horas da jornada,
// situação de cada pessoa agora e as agregações da tela. Sem rede e sem React:
// o serviço (services/presencaService) traz as linhas e a página só desenha.
//
// De onde vem cada coisa (conferido contra a tela do RH, gerente DANYANDRO,
// 17/12/2026):
//  · FALTA    — AD_APUPONTO, linha-resumo do dia (VERBA '__DIA__') com
//               TIPORUBRICA 'FALTA'. Horas = a jornada daquele dia, que vem no
//               RAWJSON da apuração (07:24–17:00 com 1h de pausa = 8h36min).
//  · ATESTADO — a mesma falta, quando um atestado da AD_SESMTATESTADO cobre o
//               dia. As horas também são as da jornada (o RH usa 9h fixas; foi
//               decisão nossa usar a jornada, para falta e atestado somarem na
//               mesma régua).
//  · ATRASO   — AD_APUPONTO, VERBA 'delay_time', VALOR em minutos.
import { int } from "@/lib/formatDiretoria";
import { norm } from "@/lib/tabela";
import type { Tone } from "@/lib/tone";

/* ── Tipos de ocorrência ─────────────────────────────────────── */

export type TipoOcorrencia = "FALTA" | "ATRASO" | "ATESTADO";
export const TIPOS: TipoOcorrencia[] = ["FALTA", "ATRASO", "ATESTADO"];

/**
 * Cores dos gráficos e da matriz. As três foram validadas JUNTAS para
 * daltonismo (ΔE ≥ 20 em todos os pares) — o vermelho e o laranja da tela do
 * RH não passam. Trocar uma exige validar o trio de novo. O amarelo tem
 * contraste < 3:1 sobre branco: por isso toda marca vem com legenda, rótulo ou
 * tooltip, e o texto nunca usa estas cores.
 *
 * "Misto" (mais de um tipo no mesmo dia) não tem cor própria: uma quarta cor
 * não passava no validador. A célula mostra as marcas de cada tipo lado a lado.
 */
export const TIPO_UI: Record<TipoOcorrencia, { label: string; plural: string; cor: string }> = {
  FALTA: { label: "Falta", plural: "Faltas", cor: "#C0392B" },
  ATRASO: { label: "Atraso", plural: "Atrasos", cor: "#F2A600" },
  ATESTADO: { label: "Atestado", plural: "Atestados", cor: "#257DE0" },
};

/** Uma ocorrência: uma pessoa, um dia, um tipo. */
export type Ocorrencia = {
  /** "YYYY-MM-DD" */
  dia: string;
  codfunc: number;
  nome: string;
  funcao: string;
  gerente: string;
  chefia: string;
  departamento: string;
  /** Código de TFPFUN.SITUACAO (ver SITUACOES). */
  situacao: string;
  tipo: TipoOcorrencia;
  minutos: number;
};

/* ── Situação do cadastro (TFPFUN.SITUACAO) ──────────────────────
   Rótulos do dicionário do Sankhya (TDDOPC), encurtados para caber num select. */
export const SITUACOES: Record<string, string> = {
  "0": "Demitido",
  "1": "Ativo",
  "2": "Afastado sem remuneração",
  "3": "Afastado por acidente de trabalho",
  "4": "Afastado para serviço militar",
  "5": "Licença maternidade",
  "6": "Afastado por doença (+15 dias)",
  "7": "Outros",
  "8": "Transferido",
  "9": "Aposentadoria por invalidez",
};
export const situacaoLabel = (cod: string) => SITUACOES[cod] ?? (cod ? `Situação ${cod}` : "Sem situação");

/* ── Horas ───────────────────────────────────────────────────── */

/** "8h36min", "128h21min", "1.204h05min" — o formato da tela do RH. */
export function horasMin(min: number): string {
  const m = Math.max(0, Math.round(min));
  return `${int(Math.floor(m / 60))}h${String(m % 60).padStart(2, "0")}min`;
}

/** "2026-12-17T07:24:00" → minutos desde 01/01/1970, sem passar por fuso. */
function minutosAbsolutos(iso: string | null | undefined): number | null {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso) : null;
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  return Date.UTC(y, mo - 1, d, h, mi) / 60000;
}

/** "2026-12-17T07:24:00" → minutos desde a meia-noite (444). */
export function minutoDoDia(iso: string | null | undefined): number | null {
  const m = iso ? /T(\d{2}):(\d{2})/.exec(iso) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** "HH:MM" → minutos desde a meia-noite. */
export function minutoDeHora(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Minutos desde a meia-noite → "07:24". */
export function horaDeMinuto(min: number | null): string {
  if (min == null) return "—";
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/**
 * Horas de trabalho de uma jornada: fim − início − pausa. A jornada noturna
 * (20:28 → 05:00) vem com as datas certas no JSON; a correção de +24h é só
 * para o caso de virem sem a data do dia seguinte.
 */
export function minutosJornada(
  ini: string | null,
  fim: string | null,
  pausaIni: string | null,
  pausaFim: string | null
): number | null {
  const a = minutosAbsolutos(ini);
  const b = minutosAbsolutos(fim);
  if (a == null || b == null) return null;
  let total = b - a;
  if (total <= 0) total += 1440;
  const p1 = minutosAbsolutos(pausaIni);
  const p2 = minutosAbsolutos(pausaFim);
  let pausa = p1 != null && p2 != null ? p2 - p1 : 0;
  if (pausa < 0) pausa += 1440;
  const m = total - pausa;
  return m > 0 ? m : null;
}

/* ── Datas ───────────────────────────────────────────────────── */

const RE_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "YYYY-MM-DD" → Date local. */
export function dataDeIso(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function isoDeData(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const isoValido = (s: string) => RE_ISO.test(s);

/** "2026-12-17" → "17/12". */
export const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
/** "2026-12-17" → "17/12/2026". */
export const dataBR = (iso: string) => (isoValido(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);

const DIAS_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const diaSemana = (iso: string) => DIAS_SEMANA[dataDeIso(iso).getDay()];
export const fimDeSemana = (iso: string) => {
  const d = dataDeIso(iso).getDay();
  return d === 0 || d === 6;
};

/** Todos os dias de `ini` a `fim`, inclusive. */
export function diasDoPeriodo(ini: string, fim: string): string[] {
  if (!isoValido(ini) || !isoValido(fim) || ini > fim) return [];
  const out: string[] = [];
  for (let d = dataDeIso(ini); isoDeData(d) <= fim; d.setDate(d.getDate() + 1)) out.push(isoDeData(d));
  return out;
}

/** Dias entre as duas datas, contando as pontas. */
export const tamanhoPeriodo = (ini: string, fim: string) => diasDoPeriodo(ini, fim).length;

/* ── Filtros ─────────────────────────────────────────────────── */

export const TODOS = "";

export type Filtros = {
  gerente: string;
  chefia: string;
  departamento: string;
  funcao: string;
  situacao: string;
  /** Só vale para as ocorrências; a visão "Agora" ignora. */
  tipo: string;
  /** Nome ou código. */
  busca: string;
};

export const FILTROS_VAZIOS: Filtros = {
  gerente: TODOS, chefia: TODOS, departamento: TODOS, funcao: TODOS, situacao: TODOS, tipo: TODOS, busca: "",
};

/** O que gerente, chefia, departamento, função, situação e busca olham. */
export type Pessoa = {
  codfunc: number;
  nome: string;
  funcao: string;
  gerente: string;
  chefia: string;
  departamento: string;
  situacao: string;
};

/** Busca por código exato ou por todas as palavras do nome, em qualquer ordem. */
export function buscaCombina(p: Pick<Pessoa, "codfunc" | "nome">, busca: string): boolean {
  const termo = norm(busca).trim();
  if (!termo) return true;
  if (/^\d+$/.test(termo)) return String(p.codfunc) === termo || norm(p.nome).includes(termo);
  const nome = norm(p.nome);
  return termo.split(/\s+/).every((w) => nome.includes(w));
}

export function pessoaPassa(p: Pessoa, f: Filtros): boolean {
  return (
    (f.gerente === TODOS || p.gerente === f.gerente) &&
    (f.chefia === TODOS || p.chefia === f.chefia) &&
    (f.departamento === TODOS || p.departamento === f.departamento) &&
    (f.funcao === TODOS || p.funcao === f.funcao) &&
    (f.situacao === TODOS || p.situacao === f.situacao) &&
    buscaCombina(p, f.busca)
  );
}

export const ocorrenciaPassa = (o: Ocorrencia, f: Filtros) =>
  (f.tipo === TODOS || o.tipo === f.tipo) && pessoaPassa(o, f);

/** Valores distintos de um campo, em ordem alfabética, para os selects. */
export function opcoes<T>(rows: T[], campo: (r: T) => string): string[] {
  return [...new Set(rows.map(campo).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/* ── Resumo do período (os 8 cartões) ────────────────────────── */

export type ResumoTipo = { pessoas: number; registros: number; minutos: number };
export type Resumo = {
  pessoas: number;
  registros: number;
  minutos: number;
  porTipo: Record<TipoOcorrencia, ResumoTipo>;
};

export function resumir(rows: Ocorrencia[]): Resumo {
  const porTipo = Object.fromEntries(
    TIPOS.map((t) => [t, { pessoas: 0, registros: 0, minutos: 0 }])
  ) as Record<TipoOcorrencia, ResumoTipo>;
  const pessoas = new Set<number>();
  const pessoasTipo = Object.fromEntries(TIPOS.map((t) => [t, new Set<number>()])) as Record<TipoOcorrencia, Set<number>>;
  let minutos = 0;
  for (const r of rows) {
    pessoas.add(r.codfunc);
    pessoasTipo[r.tipo].add(r.codfunc);
    porTipo[r.tipo].registros += 1;
    porTipo[r.tipo].minutos += r.minutos;
    minutos += r.minutos;
  }
  for (const t of TIPOS) porTipo[t].pessoas = pessoasTipo[t].size;
  return { pessoas: pessoas.size, registros: rows.length, minutos, porTipo };
}

/* ── Gráficos ────────────────────────────────────────────────── */

export type MinutosPorTipo = Record<TipoOcorrencia, number>;
const zeroPorTipo = (): MinutosPorTipo => ({ FALTA: 0, ATRASO: 0, ATESTADO: 0 });

/** Horas por dia e por tipo, com todos os dias do período (dia sem nada = 0). */
export function serieDiaria(rows: Ocorrencia[], ini: string, fim: string) {
  const mapa = new Map<string, MinutosPorTipo>(diasDoPeriodo(ini, fim).map((d) => [d, zeroPorTipo()]));
  for (const r of rows) {
    const m = mapa.get(r.dia);
    if (m) m[r.tipo] += r.minutos;
  }
  return [...mapa].map(([dia, m]) => ({ dia, label: diaMes(dia), ...m, total: m.FALTA + m.ATRASO + m.ATESTADO }));
}

/** Horas por gerente, chefia etc., do maior para o menor. */
export function ranking(rows: Ocorrencia[], chave: (r: Ocorrencia) => string) {
  const mapa = new Map<string, MinutosPorTipo & { pessoas: Set<number> }>();
  for (const r of rows) {
    const k = chave(r);
    const m = mapa.get(k) ?? { ...zeroPorTipo(), pessoas: new Set<number>() };
    m[r.tipo] += r.minutos;
    m.pessoas.add(r.codfunc);
    mapa.set(k, m);
  }
  return [...mapa]
    .map(([nome, m]) => ({
      nome, FALTA: m.FALTA, ATRASO: m.ATRASO, ATESTADO: m.ATESTADO,
      total: m.FALTA + m.ATRASO + m.ATESTADO, pessoas: m.pessoas.size,
    }))
    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR"));
}

/* ── Controle diário por empregado (matriz pessoa × dia) ─────── */

export type CelulaMatriz = { minutos: number; tipos: TipoOcorrencia[] };
export type LinhaMatriz = Pessoa & { celulas: Record<string, CelulaMatriz>; total: number };

/**
 * Linhas = quem teve ocorrência; colunas = dias úteis do período, mais o fim de
 * semana que teve alguma ocorrência (sábado sem ninguém só ocuparia espaço).
 */
export function montarMatriz(rows: Ocorrencia[], ini: string, fim: string) {
  const comOcorrencia = new Set(rows.map((r) => r.dia));
  const dias = diasDoPeriodo(ini, fim).filter((d) => !fimDeSemana(d) || comOcorrencia.has(d));

  const linhas = new Map<number, LinhaMatriz>();
  for (const r of rows) {
    const l = linhas.get(r.codfunc) ?? {
      codfunc: r.codfunc, nome: r.nome, funcao: r.funcao, gerente: r.gerente, chefia: r.chefia,
      departamento: r.departamento, situacao: r.situacao, celulas: {}, total: 0,
    };
    const c = (l.celulas[r.dia] ??= { minutos: 0, tipos: [] });
    c.minutos += r.minutos;
    if (!c.tipos.includes(r.tipo)) c.tipos.push(r.tipo);
    l.total += r.minutos;
    linhas.set(r.codfunc, l);
  }
  const ordenadas = [...linhas.values()].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR"));
  const totaisDia = Object.fromEntries(dias.map((d) => [d, 0])) as Record<string, number>;
  for (const r of rows) if (r.dia in totaisDia) totaisDia[r.dia] += r.minutos;
  return { dias, linhas: ordenadas, totaisDia };
}

/* ── Agora: quem já devia ter chegado e não bateu ponto ───────── */

/** Tolerância de chegada (CLT, art. 58 §1º: até 10 minutos no dia). */
export const TOLERANCIA_MIN = 10;
/**
 * A batida conta para a jornada de hoje a partir de 3h antes do início. Sem
 * essa janela, a saída das 05:00 de quem trabalha à noite marcaria presença
 * na jornada das 20:28 de hoje.
 */
export const JANELA_ANTES_MIN = 180;

export type StatusHoje =
  | "SEM_BATIDA"
  | "ATRASADO"
  | "PRESENTE"
  | "AGUARDANDO"
  | "ATESTADO"
  | "FERIAS"
  | "AFASTADO"
  | "FOLGA";

export const STATUS_UI: Record<StatusHoje, { label: string; tone: Tone; descricao: string }> = {
  SEM_BATIDA: { label: "Sem batida", tone: "danger", descricao: "A jornada já começou e não há batida de ponto" },
  ATRASADO: { label: "Chegou atrasado", tone: "warning", descricao: `Primeira batida mais de ${TOLERANCIA_MIN} min depois do início da jornada` },
  PRESENTE: { label: "Presente", tone: "success", descricao: "Bateu ponto dentro da tolerância" },
  AGUARDANDO: { label: "Aguardando início", tone: "neutral", descricao: "A jornada de hoje ainda não começou" },
  ATESTADO: { label: "Atestado", tone: "info", descricao: "Atestado do SESMT cobrindo hoje" },
  FERIAS: { label: "Férias", tone: "info", descricao: "Férias lançadas na apuração do ponto" },
  AFASTADO: { label: "Afastado", tone: "info", descricao: "Afastamento lançado na apuração do ponto" },
  FOLGA: { label: "Sem jornada hoje", tone: "neutral", descricao: "Não trabalha neste dia da semana, ou é feriado" },
};

/** Uma pessoa do ponto, como o serviço devolve. */
export type PessoaHojeRaw = Pessoa & {
  /** TIPORUBRICA da apuração de hoje, quando já existe (férias e afastamentos vêm antes). */
  tipoHoje: string | null;
  /** Jornada do mesmo dia da semana mais recente (ISO), ou null se não trabalha neste dia. */
  jornadaIni: string | null;
  jornadaFim: string | null;
  /** Batidas de hoje, "HH:MM", em ordem. */
  batidas: string[];
  /** Atestado do SESMT cobrindo hoje. */
  atestado: boolean;
};

export type PessoaHoje = PessoaHojeRaw & {
  status: StatusHoje;
  inicioMin: number | null;
  fimMin: number | null;
  primeiraBatida: string | null;
  /** ATRASADO: minutos depois do início. SEM_BATIDA: minutos desde o início. */
  minutos: number | null;
};

/**
 * Situação de uma pessoa agora.
 *
 * A jornada de hoje é a do mesmo dia da semana mais recente na apuração: a
 * escala da sexta (07:24–16:00) não é a da segunda (07:24–17:00), e quem não
 * tem esse dia da semana na apuração não trabalha nele. A apuração de hoje só
 * existe para férias e afastamentos — o resto fecha 1 ou 2 dias depois.
 *
 * @param agoraMin minutos desde a meia-noite, pelo relógio do banco.
 */
export function situacaoAgora(p: PessoaHojeRaw, agoraMin: number, feriado: boolean): PessoaHoje {
  const inicioMin = minutoDoDia(p.jornadaIni);
  const fimMin = minutoDoDia(p.jornadaFim);
  const base = { ...p, inicioMin, fimMin, primeiraBatida: null as string | null, minutos: null as number | null };

  if (p.tipoHoje === "FERIAS") return { ...base, status: "FERIAS" };
  if (p.tipoHoje === "AFASTAMENTO") return { ...base, status: "AFASTADO" };

  const inicioJanela = inicioMin == null ? 0 : inicioMin - JANELA_ANTES_MIN;
  const primeira = p.batidas.find((b) => (minutoDeHora(b) ?? -1) >= inicioJanela) ?? null;

  if (primeira) {
    const chegada = minutoDeHora(primeira)!;
    const atraso = inicioMin == null ? 0 : chegada - inicioMin;
    return atraso > TOLERANCIA_MIN
      ? { ...base, status: "ATRASADO", primeiraBatida: primeira, minutos: atraso }
      : { ...base, status: "PRESENTE", primeiraBatida: primeira };
  }

  if (p.atestado) return { ...base, status: "ATESTADO" };
  if (inicioMin == null || feriado || p.tipoHoje === "FERIADO") return { ...base, status: "FOLGA" };
  if (agoraMin <= inicioMin + TOLERANCIA_MIN) return { ...base, status: "AGUARDANDO" };
  return { ...base, status: "SEM_BATIDA", minutos: agoraMin - inicioMin };
}

/** Já deveriam estar: chegaram (no horário ou não) ou estão sem batida. */
export const jaDeveriaEstar = (s: StatusHoje) => s === "PRESENTE" || s === "ATRASADO" || s === "SEM_BATIDA";

export type ResumoAgora = Record<StatusHoje, number> & { deveriam: number; presentes: number };

export function resumirAgora(pessoas: PessoaHoje[]): ResumoAgora {
  const r = {
    SEM_BATIDA: 0, ATRASADO: 0, PRESENTE: 0, AGUARDANDO: 0, ATESTADO: 0, FERIAS: 0, AFASTADO: 0, FOLGA: 0,
    deveriam: 0, presentes: 0,
  };
  for (const p of pessoas) {
    r[p.status] += 1;
    if (jaDeveriaEstar(p.status)) r.deveriam += 1;
  }
  r.presentes = r.PRESENTE + r.ATRASADO;
  return r;
}

/** Presença por chefia, para cobrar: quem tem mais gente sem batida primeiro. */
export function presencaPorChefia(pessoas: PessoaHoje[]) {
  const mapa = new Map<string, { chefia: string; deveriam: number; presentes: number; semBatida: number; atrasados: number }>();
  for (const p of pessoas) {
    if (!jaDeveriaEstar(p.status)) continue;
    const m = mapa.get(p.chefia) ?? { chefia: p.chefia, deveriam: 0, presentes: 0, semBatida: 0, atrasados: 0 };
    m.deveriam += 1;
    if (p.status === "SEM_BATIDA") m.semBatida += 1;
    else m.presentes += 1;
    if (p.status === "ATRASADO") m.atrasados += 1;
    mapa.set(p.chefia, m);
  }
  return [...mapa.values()].sort(
    (a, b) => b.semBatida - a.semBatida || b.deveriam - a.deveriam || a.chefia.localeCompare(b.chefia, "pt-BR")
  );
}
