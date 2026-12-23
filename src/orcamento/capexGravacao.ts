// src/orcamento/capexGravacao.ts
// A One Page do líder: ler, gravar o rascunho, enviar à Diretoria, cancelar
// antes da decisão e registrar a entrega dos marcos de projeto aprovado.
//
// CÓPIA de painel-diretoria/src/services/capexService.ts (o mesmo dataset/save,
// a mesma numeração MAX + 1, a mesma releitura antes de mudar a situação),
// sem o que é da Diretoria e da Controladoria: aprovar, devolver, reprovar e
// vincular o projeto do Sankhya ficam só no painel da diretoria.
//
// Gravação uma de cada vez. Nada é apagado: One Page desistida vira STATUS =
// X. A exceção é o marco de cronograma tirado de um rascunho, que ainda não
// foi plano de ninguém. Toda mudança de situação relê a One Page antes de
// gravar: se outra pessoa decidiu no meio, a tela recusa em vez de sobrescrever.
import { api } from "@/lib/api";

import { getAny, n, nOuNull, s, selecionar } from "./consulta";
import {
  NOME_STATUS, dataBr, hrn, proximoCodigo,
  type AcaoCapex, type FatoresHrn, type OrcadoCapex, type ProjetoNaVerba, type StatusCapex, type TipoCapex,
} from "./capex";

export type Resultado = { ok: boolean; msg: string };
type Valor = string | number | null;

const pad2 = (x: number) => String(x).padStart(2, "0");
/** "DD/MM/YYYY HH:MM:SS" — o formato que o dataset/save aceita em data/hora. */
export function agoraSankhya(d = new Date()): string {
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

/** Número como número (6 casas, sem ruído de ponto flutuante); ausência como "", que o dataset/save lê como limpar. */
function paraEnvio(v: Valor): string | number {
  if (v == null) return "";
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : "";
  return v;
}

/** Cópia de `gravar` da diretoria (services/orcamentoService.ts). */
export async function gravar(entity: string, campos: Record<string, Valor>, pk?: Record<string, number | string>): Promise<Resultado> {
  const fields = Object.keys(campos);
  const values = Object.fromEntries(fields.map((f, i) => [String(i), paraEnvio(campos[f])]));
  try {
    const { data } = await api.post("/api/sankhya/dataset/save", pk ? { entity, fields, values, pk } : { entity, fields, values });
    if (String(data?.STATUS) === "1") return { ok: true, msg: "Gravado." };
    const motivo = s((data as { statusMessage?: unknown })?.statusMessage);
    return { ok: false, msg: motivo ? `Não foi possível gravar: ${motivo}` : "Não foi possível gravar." };
  } catch (e) {
    const detalhe =
      (e as { response?: { data?: { erro?: string } } })?.response?.data?.erro ??
      (e as { message?: string })?.message ?? "";
    return { ok: false, msg: `Erro ao comunicar com o servidor${detalhe ? `: ${detalhe}` : "."}` };
  }
}

async function remover(entityName: string, pk: Record<string, number>): Promise<Resultado> {
  try {
    const { data } = await api.post("/api/sankhya/servico", {
      servicoName: "DatasetSP.removeRecord", modulo: "mge", requestBody: { entityName, pks: [pk] }, timeOut: 60000,
    });
    const ok = String(data?.STATUS) === "1" || String(data?.RETORNO?.status) === "1";
    return ok ? { ok, msg: "Removido." } : { ok, msg: "Não foi possível remover o marco." };
  } catch (e) {
    return { ok: false, msg: `Erro ao remover o marco: ${(e as { message?: string })?.message ?? ""}` };
  }
}

const txt = (v: string, max = 4000) => v.trim().slice(0, max) || null;
/** Data só do dia, no formato que o dataset/save aceita em campo data e hora. */
const dia = (br: string) => (br ? `${br} 00:00:00` : null);

// ── Leitura ──────────────────────────────────────────────────────────────────

/** A One Page inteira (o `Capex` da diretoria). */
export type OnePageCapex = {
  nucapex: number; ano: number; codigo: string; titulo: string;
  tipo: TipoCapex; orcado: OrcadoCapex;
  codcencus: number | null; codusuResp: number | null; codgrupoprod: number | null;
  problema: string; escopo: string; impacto: string;
  kpi: string; kpiAtual: number | null; kpiMeta: number | null;
  valor: number | null; composicao: string; beneficio: number | null; custoRec: number | null;
  hrnAtual: FatoresHrn; hrnResidual: FatoresHrn;
  prioridade: string; riscos: string; validacao: string;
  status: StatusCapex; revisao: number;
  vlrAprov: number | null; dtAprov: string; codusuAprov: number | null; condicoes: string;
  codproj: number | null; dtEncerr: string; resultado: string;
  /** Quem lançou (gravado só na criação). */
  codusu: number | null;
  /** Última alteração, "DD/MM/YYYY HH:MI". */
  dhalter: string;
};

const CAMPOS = [
  "NUCAPEX", "ANO", "CODIGO", "TITULO", "TIPO", "ORCADO", "CODCENCUS", "CODUSURESP", "CODGRUPOPROD",
  "PROBLEMA", "ESCOPO", "IMPACTO", "KPI", "KPIATUAL", "KPIMETA", "VALOR", "COMPOSICAO", "BENEFICIO", "CUSTOREC",
  "LO", "FE", "DPH", "NP", "LORES", "FERES", "DPHRES", "NPRES", "PRIORIDADE", "RISCOS", "VALIDACAO",
  "STATUS", "REVISAO", "VLRAPROV", "DTAPROV", "CODUSUAPROV", "CONDICOES", "CODPROJ", "DTENCERR",
  "RESULTADO", "CODUSU", "DHALTER",
] as const;

const COLUNA: Partial<Record<(typeof CAMPOS)[number], string>> = {
  DTAPROV: "TO_CHAR(DTAPROV, 'DD/MM/YYYY') AS DTAPROV",
  DTENCERR: "TO_CHAR(DTENCERR, 'DD/MM/YYYY') AS DTENCERR",
  DHALTER: "TO_CHAR(DHALTER, 'DD/MM/YYYY HH24:MI') AS DHALTER",
};

function paraOnePage(r: Record<string, unknown>): OnePageCapex {
  const g = (k: string) => getAny(r, k);
  return {
    nucapex: n(g("NUCAPEX")), ano: n(g("ANO")), codigo: s(g("CODIGO")), titulo: s(g("TITULO")),
    tipo: (s(g("TIPO")) || "M") as TipoCapex, orcado: (s(g("ORCADO")) || "P") as OrcadoCapex,
    codcencus: nOuNull(g("CODCENCUS")), codusuResp: nOuNull(g("CODUSURESP")), codgrupoprod: nOuNull(g("CODGRUPOPROD")),
    problema: s(g("PROBLEMA")), escopo: s(g("ESCOPO")), impacto: s(g("IMPACTO")),
    kpi: s(g("KPI")), kpiAtual: nOuNull(g("KPIATUAL")), kpiMeta: nOuNull(g("KPIMETA")),
    valor: nOuNull(g("VALOR")), composicao: s(g("COMPOSICAO")), beneficio: nOuNull(g("BENEFICIO")), custoRec: nOuNull(g("CUSTOREC")),
    hrnAtual: { LO: nOuNull(g("LO")), FE: nOuNull(g("FE")), DPH: nOuNull(g("DPH")), NP: nOuNull(g("NP")) },
    hrnResidual: { LO: nOuNull(g("LORES")), FE: nOuNull(g("FERES")), DPH: nOuNull(g("DPHRES")), NP: nOuNull(g("NPRES")) },
    prioridade: s(g("PRIORIDADE")), riscos: s(g("RISCOS")), validacao: s(g("VALIDACAO")),
    status: (s(g("STATUS")) || "R") as StatusCapex, revisao: n(g("REVISAO")),
    vlrAprov: nOuNull(g("VLRAPROV")), dtAprov: s(g("DTAPROV")), codusuAprov: nOuNull(g("CODUSUAPROV")), condicoes: s(g("CONDICOES")),
    codproj: nOuNull(g("CODPROJ")), dtEncerr: s(g("DTENCERR")), resultado: s(g("RESULTADO")),
    codusu: nOuNull(g("CODUSU")), dhalter: s(g("DHALTER")),
  };
}

async function lerCapex(nucapex: number): Promise<OnePageCapex | null> {
  const rows = await selecionar(CAMPOS.map(c => COLUNA[c] ?? c), `FROM AD_CAPEX WHERE NUCAPEX = ${Number(nucapex)}`);
  return rows[0] ? paraOnePage(rows[0]) : null;
}

export type MarcoOnePage = {
  seq: number; marco: string;
  /** "DD/MM/YYYY" ou "". */
  dtMarco: string; dtPagto: string; valor: number | null;
  dtMarcoRev: string; dtPagtoRev: string; valorRev: number | null; dtReal: string;
};

export type Decisao = {
  seq: number; acao: AcaoCapex; revisao: number; valor: number | null; orcado: OrcadoCapex | null;
  parecer: string; codusu: number | null; dh: string;
};

export type OnePage = { capex: OnePageCapex; marcos: MarcoOnePage[]; decisoes: Decisao[] };

export async function carregarOnePage(nucapex: number): Promise<OnePage | null> {
  const capex = await lerCapex(nucapex);
  if (!capex) return null;
  const d = (c: string) => `TO_CHAR(M.${c}, 'DD/MM/YYYY') AS ${c}`;
  const [marcos, decisoes] = await Promise.all([
    selecionar(
      ["M.SEQ AS SEQ", "M.MARCO AS MARCO", d("DTMARCO"), d("DTPAGTO"), "M.VALOR AS VALOR", d("DTMARCOREV"), d("DTPAGTOREV"), "M.VALORREV AS VALORREV", d("DTREAL")],
      `FROM AD_CAPEXMARCO M WHERE M.NUCAPEX = ${Number(nucapex)} ORDER BY NVL(M.DTMARCO, M.DTPAGTO) NULLS LAST, M.SEQ`,
    ),
    selecionar(
      ["SEQ", "ACAO", "REVISAO", "VALOR", "ORCADO", "PARECER", "CODUSU", "TO_CHAR(DHDECISAO, 'DD/MM/YYYY HH24:MI') AS DHDECISAO"],
      `FROM AD_CAPEXDECISAO WHERE NUCAPEX = ${Number(nucapex)} ORDER BY SEQ`,
    ),
  ]);
  return {
    capex,
    marcos: marcos.map(r => ({
      seq: n(getAny(r, "SEQ")), marco: s(getAny(r, "MARCO")),
      dtMarco: s(getAny(r, "DTMARCO")), dtPagto: s(getAny(r, "DTPAGTO")), valor: nOuNull(getAny(r, "VALOR")),
      dtMarcoRev: s(getAny(r, "DTMARCOREV")), dtPagtoRev: s(getAny(r, "DTPAGTOREV")), valorRev: nOuNull(getAny(r, "VALORREV")),
      dtReal: s(getAny(r, "DTREAL")),
    })),
    decisoes: decisoes.map(r => ({
      seq: n(getAny(r, "SEQ")), acao: s(getAny(r, "ACAO")) as AcaoCapex, revisao: n(getAny(r, "REVISAO")),
      valor: nOuNull(getAny(r, "VALOR")), orcado: (s(getAny(r, "ORCADO")) || null) as OrcadoCapex | null,
      parecer: s(getAny(r, "PARECER")), codusu: nOuNull(getAny(r, "CODUSU")), dh: s(getAny(r, "DHDECISAO")),
    })),
  };
}

// ── Cadastros de apoio ───────────────────────────────────────────────────────

export type VerbaTipo = { tipo: TipoCapex; valor: number };

export async function listarVerbas(ano: number): Promise<VerbaTipo[]> {
  const rows = await selecionar(["TIPO", "VALOR"], `FROM AD_CAPEXVERBA WHERE ANO = ${Number(ano)} ORDER BY NUVERBA`);
  return rows.map(r => ({ tipo: s(getAny(r, "TIPO")) as TipoCapex, valor: n(getAny(r, "VALOR")) }));
}

/** As One Pages do ano, só com o que o saldo da verba precisa (resumoPorTipo). */
export async function projetosDoAno(ano: number): Promise<ProjetoNaVerba[]> {
  const rows = await selecionar(["NUCAPEX", "TIPO", "ORCADO", "STATUS", "VALOR", "VLRAPROV"], `FROM AD_CAPEX WHERE ANO = ${Number(ano)}`);
  return rows.map(r => ({
    nucapex: n(getAny(r, "NUCAPEX")), tipo: (s(getAny(r, "TIPO")) || "M") as TipoCapex, orcado: (s(getAny(r, "ORCADO")) || "P") as OrcadoCapex,
    status: (s(getAny(r, "STATUS")) || "R") as StatusCapex, valor: nOuNull(getAny(r, "VALOR")), vlrAprov: nOuNull(getAny(r, "VLRAPROV")),
  }));
}

/** Os anos com verba de CAPEX: a One Page nova é de um deles. */
export async function anosComVerba(): Promise<number[]> {
  const rows = await selecionar(["DISTINCT ANO AS ANO"], "FROM AD_CAPEXVERBA ORDER BY ANO");
  return rows.map(r => n(getAny(r, "ANO"))).filter(a => a > 0);
}

export type CentroCapex = { codcencus: number; descricao: string; planta: string; codusuResp: number | null };

/**
 * Centros ativos e analíticos, com a planta: a da área do centro
 * (AD_AREA.CODPLP) e, na falta dela, a do próprio centro (TSICUS.AD_CODPLP).
 */
export async function listarCentrosCapex(): Promise<CentroCapex[]> {
  const cols = ["C.CODCENCUS AS CODCENCUS", "C.DESCRCENCUS AS DESCRCENCUS", "P.NOME AS PLANTA", "NULLIF(C.CODUSURESP, 0) AS CODUSURESP"];
  const filtro = "WHERE C.ATIVO = 'S' AND C.ANALITICO = 'S' ORDER BY P.NOME, C.DESCRCENCUS";
  let rows: Record<string, unknown>[];
  try {
    rows = await selecionar(cols, `FROM TSICUS C LEFT JOIN AD_AREA A ON A.CODAREA = C.AD_CODAREA LEFT JOIN TPRPLP P ON P.CODPLP = NVL(A.CODPLP, C.AD_CODPLP) ${filtro}`);
  } catch {
    rows = await selecionar(cols, `FROM TSICUS C LEFT JOIN TPRPLP P ON P.CODPLP = C.AD_CODPLP ${filtro}`);
  }
  return rows.map(r => ({
    codcencus: n(getAny(r, "CODCENCUS")), descricao: s(getAny(r, "DESCRCENCUS")),
    planta: s(getAny(r, "PLANTA")), codusuResp: nOuNull(getAny(r, "CODUSURESP")),
  }));
}

/** Nome completo do cadastro do usuário, quando preenchido; senão o login. */
export async function nomesDeUsuarios(cods: number[]): Promise<Map<number, string>> {
  const unicos = [...new Set(cods.filter(c => Number.isFinite(c) && c > 0).map(Number))];
  if (!unicos.length) return new Map();
  const rows = await selecionar(["CODUSU", "NVL(TRIM(NOMEUSUCPLT), NOMEUSU) AS NOMEUSU"], `FROM TSIUSU WHERE CODUSU IN (${unicos.join(", ")})`, { pageSize: 2000, maxPages: 1 });
  return new Map(rows.map(r => [n(getAny(r, "CODUSU")), s(getAny(r, "NOMEUSU"))]));
}

export type ModeloBarco = { codGrupo: number; descricao: string; linha: string };

/** Modelos de barco do cadastro (Produto). Cópia enxuta de `listarModelosBarco` da diretoria. */
export async function listarModelosBarco(): Promise<ModeloBarco[]> {
  const rows = await selecionar(
    ["G.CODGRUPOPROD AS CODGRUPOPROD", "G.DESCRGRUPOPROD AS DESCRGRUPOPROD", "LIN.DESCRICAO AS LINHA"],
    `FROM TGFGRU G
     LEFT JOIN AD_LINHAPROD LIN ON LIN.CODLINHAPROD = G.AD_CODLINHAPROD
     LEFT JOIN TPRPLP PLA ON PLA.CODPLP = G.AD_CODPLP
     WHERE LIN.CODLINHAPROD IS NOT NULL
        OR G.CODGRUPOPROD IN (SELECT L.CODGRUPOPROD FROM AD_ORCLINHA L)
     ORDER BY PLA.NOME, G.DESCRGRUPOPROD`,
  );
  return rows.map(r => ({ codGrupo: n(getAny(r, "CODGRUPOPROD")), descricao: s(getAny(r, "DESCRGRUPOPROD")), linha: s(getAny(r, "LINHA")) }));
}

// ── Gravação ─────────────────────────────────────────────────────────────────

/** O que a One Page grava do formulário. */
export type CamposOnePage = Pick<OnePageCapex,
  "ano" | "titulo" | "tipo" | "orcado" | "codcencus" | "codusuResp" | "codgrupoprod" |
  "problema" | "escopo" | "impacto" | "kpi" | "kpiAtual" | "kpiMeta" | "valor" | "composicao" |
  "beneficio" | "custoRec" | "hrnAtual" | "hrnResidual" | "prioridade" | "riscos" | "validacao">;

export type MarcoEdicao = { seq: number | null; marco: string; dtMarco: string; dtPagto: string; valor: number | null };

const ehChaveRepetida = (msg: string) => /unique|única|chave|ORA-00001/i.test(msg);

async function proximaSeq(tabela: string, nucapex: number): Promise<number> {
  const r = await selecionar(["NVL(MAX(SEQ), 0) AS N"], `FROM ${tabela} WHERE NUCAPEX = ${Number(nucapex)}`);
  return n(getAny(r[0] ?? {}, "N")) + 1;
}

function camposDaOnePage(c: CamposOnePage) {
  const sit = c.tipo === "S";
  return {
    ANO: c.ano, TITULO: txt(c.titulo, 100), TIPO: c.tipo, ORCADO: c.orcado,
    CODCENCUS: c.codcencus, CODUSURESP: c.codusuResp, CODGRUPOPROD: c.tipo === "P" ? c.codgrupoprod : null,
    PROBLEMA: txt(c.problema), ESCOPO: txt(c.escopo), IMPACTO: txt(c.impacto),
    KPI: txt(c.kpi), KPIATUAL: c.kpiAtual, KPIMETA: c.kpiMeta,
    VALOR: c.valor, COMPOSICAO: txt(c.composicao),
    BENEFICIO: sit ? null : c.beneficio, CUSTOREC: sit ? null : c.custoRec,
    LO: sit ? c.hrnAtual.LO : null, FE: sit ? c.hrnAtual.FE : null, DPH: sit ? c.hrnAtual.DPH : null, NP: sit ? c.hrnAtual.NP : null,
    HRNATUAL: sit ? hrn(c.hrnAtual) : null,
    LORES: sit ? c.hrnResidual.LO : null, FERES: sit ? c.hrnResidual.FE : null, DPHRES: sit ? c.hrnResidual.DPH : null, NPRES: sit ? c.hrnResidual.NP : null,
    PRIORIDADE: txt(c.prioridade, 10), RISCOS: txt(c.riscos), VALIDACAO: txt(c.validacao),
    DHALTER: agoraSankhya(),
  };
}

/**
 * Grava a One Page (nova ou em rascunho/devolvida) e o cronograma. Marco sem
 * `seq` é novo; marco que estava gravado e saiu da lista é removido.
 */
export async function salvarOnePage(
  c: CamposOnePage, marcos: MarcoEdicao[], seqsGravadas: number[], codusu: number, nucapex?: number,
): Promise<{ ok: boolean; msg: string; nucapex?: number }> {
  const campos = camposDaOnePage(c);
  let nu = nucapex;
  if (nu) {
    const atual = await lerCapex(nu);
    if (!atual) return { ok: false, msg: "A One Page não existe mais no Sankhya." };
    if (atual.status !== "R" && atual.status !== "V") {
      return { ok: false, msg: `A One Page passou para "${NOME_STATUS[atual.status]}" desde a última leitura: recarregue a tela.` };
    }
    const r = await gravar("AD_CAPEX", campos, { NUCAPEX: nu });
    if (!r.ok) return r;
  } else {
    for (let tentativa = 0; tentativa < 3 && !nu; tentativa++) {
      const [mx, codigos] = await Promise.all([
        selecionar(["NVL(MAX(NUCAPEX), 0) AS N"], "FROM AD_CAPEX"),
        selecionar(["CODIGO"], `FROM AD_CAPEX WHERE ANO = ${Number(c.ano)} AND TIPO = '${c.tipo}'`),
      ]);
      const novo = n(getAny(mx[0] ?? {}, "N")) + 1;
      const codigo = proximoCodigo(c.tipo, codigos.map(r => s(getAny(r, "CODIGO"))));
      const r = await gravar("AD_CAPEX", { NUCAPEX: novo, CODIGO: codigo, STATUS: "R", REVISAO: 0, CODUSU: codusu, ...campos });
      if (r.ok) nu = novo;
      else if (!ehChaveRepetida(r.msg)) return r;
    }
    if (!nu) return { ok: false, msg: "Não foi possível numerar a One Page: outra gravação ao mesmo tempo. Tente de novo." };
  }

  const ficam = new Set(marcos.filter(m => m.seq != null).map(m => m.seq as number));
  for (const seq of seqsGravadas.filter(x => !ficam.has(x))) {
    const r = await remover("AD_CAPEXMARCO", { NUCAPEX: nu, SEQ: seq });
    if (!r.ok) return { ...r, nucapex: nu };
  }
  let seq = await proximaSeq("AD_CAPEXMARCO", nu);
  for (const m of marcos) {
    const valores = { MARCO: txt(m.marco), DTMARCO: dia(m.dtMarco), DTPAGTO: dia(m.dtPagto), VALOR: m.valor };
    const r = m.seq != null
      ? await gravar("AD_CAPEXMARCO", valores, { NUCAPEX: nu, SEQ: m.seq })
      : await gravar("AD_CAPEXMARCO", { NUCAPEX: nu, SEQ: seq++, ...valores });
    if (!r.ok) return { ok: false, msg: `A One Page foi gravada, mas o cronograma não: ${r.msg}`, nucapex: nu };
  }
  return { ok: true, msg: "One Page gravada.", nucapex: nu };
}

async function registrar(nucapex: number, d: Omit<Decisao, "seq" | "dh">): Promise<Resultado> {
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const seq = await proximaSeq("AD_CAPEXDECISAO", nucapex);
    const r = await gravar("AD_CAPEXDECISAO", {
      NUCAPEX: nucapex, SEQ: seq, ACAO: d.acao, REVISAO: d.revisao, VALOR: d.valor, ORCADO: d.orcado,
      PARECER: txt(d.parecer), CODUSU: d.codusu, DHDECISAO: agoraSankhya(),
    });
    if (r.ok || !ehChaveRepetida(r.msg)) return r;
  }
  return { ok: false, msg: "Não foi possível numerar o histórico: outra gravação ao mesmo tempo." };
}

/** A situação gravada tem de ser a que a tela mostrava; senão, recusa. */
async function conferirSituacao(nucapex: number, esperadas: StatusCapex[]): Promise<OnePageCapex | string> {
  const atual = await lerCapex(nucapex);
  if (!atual) return "A One Page não existe mais no Sankhya.";
  if (!esperadas.includes(atual.status)) {
    return `A One Page passou para "${NOME_STATUS[atual.status]}" desde a última leitura: recarregue a tela.`;
  }
  return atual;
}

const comHistorico = async (r: Resultado, h: Promise<Resultado>, feito: string): Promise<Resultado> => {
  if (!r.ok) return r;
  const hist = await h;
  return hist.ok ? { ok: true, msg: feito } : { ok: false, msg: `${feito} Mas o histórico não foi gravado: ${hist.msg}` };
};

/**
 * Envia à Diretoria. Grave a One Page antes: o envio leva o que está no
 * Sankhya. Só o responsável envia (relido aqui, não só na tela).
 */
export async function enviarOnePage(nucapex: number, codusu: number): Promise<Resultado> {
  const atual = await conferirSituacao(nucapex, ["R", "V"]);
  if (typeof atual === "string") return { ok: false, msg: atual };
  if (atual.codusuResp !== codusu) return { ok: false, msg: "Só o responsável envia a One Page: é ele quem assume o compromisso." };
  const r = await gravar("AD_CAPEX", { STATUS: "E", DHALTER: agoraSankhya() }, { NUCAPEX: nucapex });
  return comHistorico(r, registrar(nucapex, {
    acao: "E", revisao: atual.revisao, valor: atual.valor, orcado: atual.orcado, parecer: "", codusu,
  }), "One Page enviada à Diretoria.");
}

/** Desistência antes da aprovação: a One Page vira cancelada, com o motivo no histórico. */
export async function cancelarOnePage(nucapex: number, motivo: string, codusu: number): Promise<Resultado> {
  const atual = await conferirSituacao(nucapex, ["R", "V"]);
  if (typeof atual === "string") return { ok: false, msg: atual };
  const r = await gravar("AD_CAPEX", { STATUS: "X", DHALTER: agoraSankhya() }, { NUCAPEX: nucapex });
  return comHistorico(r, registrar(nucapex, {
    acao: "X", revisao: atual.revisao, valor: atual.valor, orcado: atual.orcado, parecer: motivo, codusu,
  }), "One Page cancelada.");
}

/**
 * Registra (ou desfaz, com `dtReal` vazio) a entrega de um marco de projeto
 * aprovado. Só mexe no DTREAL: o plano aprovado fica como foi aprovado.
 */
export async function registrarEntrega(nucapex: number, seq: number, dtReal: string): Promise<Resultado> {
  if (dtReal) {
    const d = /^\d{2}\/\d{2}\/\d{4}$/.test(dtReal) ? dataBr(dtReal) : null;
    if (!d) return { ok: false, msg: "Data de entrega inválida." };
    const fimHoje = new Date(); fimHoje.setHours(23, 59, 59, 999);
    if (d > fimHoje) return { ok: false, msg: "A entrega realizada não pode ter data futura." };
  }
  const atual = await conferirSituacao(nucapex, ["A"]);
  if (typeof atual === "string") return { ok: false, msg: atual };
  const existe = await selecionar(["COUNT(*) AS N"], `FROM AD_CAPEXMARCO WHERE NUCAPEX = ${Number(nucapex)} AND SEQ = ${Number(seq)}`);
  if (!n(getAny(existe[0] ?? {}, "N"))) return { ok: false, msg: "O marco não existe mais no Sankhya: recarregue a tela." };
  const r = await gravar("AD_CAPEXMARCO", { DTREAL: dia(dtReal) }, { NUCAPEX: nucapex, SEQ: seq });
  return r.ok ? { ok: true, msg: dtReal ? "Entrega registrada." : "Registro da entrega desfeito." } : r;
}
