// src/orcamento/detalhe.ts
// O que está por trás de cada número do realizado, até o documento: os
// títulos (com o rateio, a nota de origem e os itens), os eventos da folha,
// os lançamentos contábeis e as baixas de estoque. Só leitura.
//
// CÓPIA de painel-diretoria (services/detalheRealizadoService.ts e
// titulosDaArea/eventosDaArea de acompanhamentoService.ts): os mesmos filtros
// da consulta que forma o número, só sem agrupar, para a soma do detalhe
// bater com a célula.
//
// Diferença de propósito: aqui a folha para no EVENTO. A diretoria abre cada
// evento por funcionário (nome, cargo e valor); no app dos líderes isso
// mostraria o salário de cada pessoa (decisão do usuário em 23/12/2026).
import { CODEMP, getAny, n, primeiroDia, s, selecionar } from "./consulta";
import {
  BAIXA_TIPOPER_ORCAMENTO, LOTE_APROPRIACAO_CUSTO, SQL_VALOR_EVENTO, prefixoSeguro, sqlEntregas, sqlFolhaEntre, sqlLinhasDespesaEntre,
} from "./realizado";

/** Meses de um ano, de mesIni a mesFim (1–12). */
export type Periodo = { ano: number; mesIni: number; mesFim: number };

const inicio = (p: Periodo) => ({ ano: p.ano, mes: p.mesIni });
const fimExclusivo = (p: Periodo) => (p.mesFim === 12 ? { ano: p.ano + 1, mes: 1 } : { ano: p.ano, mes: p.mesFim + 1 });
const cods = (centros: number[]) => [...new Set(centros.filter(c => Number.isFinite(c)).map(Number))];
const emCentros = (campo: string, centros: number[]) => {
  const cs = cods(centros);
  return cs.length ? `${campo} IN (${cs.join(", ")})` : "1 = 0";
};

/** Lista com o total de TODAS as linhas (antes do limite), para dizer "mostrando N de M". */
export type Lista<T> = { itens: T[]; qtd: number; valor: number };
const totais = (rows: Record<string, unknown>[]) => ({
  qtd: rows[0] ? n(getAny(rows[0], "TOTQTD")) : 0,
  valor: rows[0] ? n(getAny(rows[0], "TOTVAL")) : 0,
});

// ── Títulos ──────────────────────────────────────────────────────────────────

export type Titulo = { nufin: number; data: string; parceiro: string; historico: string; codcencus: number; valor: number };

/**
 * Títulos de despesa de uma natureza nos centros pedidos (ou, no encargo
 * repartido, em todos: `centros = null`), já com o rateio aplicado — a
 * consulta do realizado financeiro. Os 200 maiores; o total é de todos.
 */
export async function titulosDaArea(p: Periodo, centros: number[] | null, codnat: number): Promise<Lista<Titulo>> {
  const cs = cods(centros ?? []);
  if (centros && !cs.length) return { itens: [], qtd: 0, valor: 0 };
  const rows = await selecionar(
    ["L.NUFIN AS NUFIN", "TO_CHAR(L.DTNEG, 'DD/MM/YYYY') AS DATA", "PAR.NOMEPARC AS PARCEIRO", "L.HISTORICO AS HISTORICO",
     "L.CODCENCUS AS CODCENCUS", "L.VALOR AS VALOR", "COUNT(*) OVER () AS TOTQTD", "SUM(L.VALOR) OVER () AS TOTVAL"],
    `FROM (${sqlLinhasDespesaEntre(inicio(p), fimExclusivo(p))}) L
     LEFT JOIN TGFPAR PAR ON PAR.CODPARC = L.CODPARC
     WHERE ${centros ? `L.CODCENCUS IN (${cs.join(", ")}) AND ` : ""}L.CODNAT = ${Number(codnat)}
     ORDER BY L.VALOR DESC`,
    { pageSize: 200, maxPages: 1 },
  );
  return {
    itens: rows.map(r => ({
      nufin: n(getAny(r, "NUFIN")), data: s(getAny(r, "DATA")), parceiro: s(getAny(r, "PARCEIRO")),
      historico: s(getAny(r, "HISTORICO")), codcencus: n(getAny(r, "CODCENCUS")), valor: n(getAny(r, "VALOR")),
    })),
    ...totais(rows),
  };
}

export type RateioTitulo = { codcencus: number; centro: string; codnat: number; natureza: string; perc: number; valor: number };
export type NotaOrigem = { nunota: number; numnota: number; data: string; top: string; parceiro: string; valor: number };
export type ItemNota = { sequencia: number; codprod: number; produto: string; qtd: number; unidade: string; valor: number };
export type DocumentoTitulo = { rateio: RateioTitulo[]; nota: NotaOrigem | null; itens: ItemNota[]; qtdItens: number };

/**
 * O documento por trás de um título: como ele foi repartido (o rateio do
 * próprio título ou, sem ele, o da nota — a regra do realizado), a nota que
 * o gerou e os itens dela.
 */
export async function documentoDoTitulo(nufin: number): Promise<DocumentoTitulo> {
  const id = Number(nufin);
  const [rateio, nota] = await Promise.all([
    selecionar(
      ["NVL(NULLIF(R.CODCENCUS, 0), FIN.CODCENCUS) AS CODCENCUS", "CUS.DESCRCENCUS AS CENTRO",
       "NVL(NULLIF(R.CODNAT, 0), FIN.CODNAT) AS CODNAT", "NAT.DESCRNAT AS NATUREZA",
       "NVL(R.PERCRATEIO, 100) AS PERC", "FIN.VLRDESDOB * NVL(R.PERCRATEIO, 100) / 100 AS VALOR"],
      `FROM TGFFIN FIN
       LEFT JOIN TGFRAT R ON (R.ORIGEM = 'F' AND R.NUFIN = FIN.NUFIN)
         OR (R.ORIGEM = 'E' AND R.NUFIN = FIN.NUNOTA
             AND NOT EXISTS (SELECT 1 FROM TGFRAT R2 WHERE R2.ORIGEM = 'F' AND R2.NUFIN = FIN.NUFIN))
       LEFT JOIN TSICUS CUS ON CUS.CODCENCUS = NVL(NULLIF(R.CODCENCUS, 0), FIN.CODCENCUS)
       LEFT JOIN TGFNAT NAT ON NAT.CODNAT = NVL(NULLIF(R.CODNAT, 0), FIN.CODNAT)
       WHERE FIN.NUFIN = ${id}
       ORDER BY 6 DESC`,
      { pageSize: 500, maxPages: 1 },
    ),
    selecionar(
      ["CAB.NUNOTA AS NUNOTA", "CAB.NUMNOTA AS NUMNOTA", "TO_CHAR(CAB.DTNEG, 'DD/MM/YYYY') AS DATA",
       "CAB.CODTIPOPER || ' · ' || TPO.DESCROPER AS TOPER", "PAR.NOMEPARC AS PARCEIRO", "CAB.VLRNOTA AS VALOR"],
      `FROM TGFFIN FIN
       JOIN TGFCAB CAB ON CAB.NUNOTA = FIN.NUNOTA
       LEFT JOIN TGFTOP TPO ON TPO.CODTIPOPER = CAB.CODTIPOPER AND TPO.DHALTER = CAB.DHTIPOPER
       LEFT JOIN TGFPAR PAR ON PAR.CODPARC = CAB.CODPARC
       WHERE FIN.NUFIN = ${id}`,
      { pageSize: 1, maxPages: 1 },
    ),
  ]);
  const cab = nota[0];
  const nunota = cab ? n(getAny(cab, "NUNOTA")) : 0;
  const itens = nunota
    ? await selecionar(
        ["ITE.SEQUENCIA AS SEQUENCIA", "ITE.CODPROD AS CODPROD", "PRO.DESCRPROD AS PRODUTO", "ITE.QTDNEG AS QTD",
         "ITE.CODVOL AS UNIDADE", "ITE.VLRTOT AS VALOR", "COUNT(*) OVER () AS TOTQTD"],
        `FROM TGFITE ITE JOIN TGFPRO PRO ON PRO.CODPROD = ITE.CODPROD
         WHERE ITE.NUNOTA = ${nunota}
         ORDER BY ITE.SEQUENCIA`,
        { pageSize: 300, maxPages: 1 },
      )
    : [];
  return {
    rateio: rateio.map(r => ({
      codcencus: n(getAny(r, "CODCENCUS")), centro: s(getAny(r, "CENTRO")), codnat: n(getAny(r, "CODNAT")),
      natureza: s(getAny(r, "NATUREZA")), perc: n(getAny(r, "PERC")), valor: n(getAny(r, "VALOR")),
    })),
    nota: cab ? {
      nunota, numnota: n(getAny(cab, "NUMNOTA")), data: s(getAny(cab, "DATA")), top: s(getAny(cab, "TOPER")),
      parceiro: s(getAny(cab, "PARCEIRO")), valor: n(getAny(cab, "VALOR")),
    } : null,
    itens: itens.map(r => ({
      sequencia: n(getAny(r, "SEQUENCIA")), codprod: n(getAny(r, "CODPROD")), produto: s(getAny(r, "PRODUTO")),
      qtd: n(getAny(r, "QTD")), unidade: s(getAny(r, "UNIDADE")), valor: n(getAny(r, "VALOR")),
    })),
    qtdItens: itens[0] ? n(getAny(itens[0], "TOTQTD")) : 0,
  };
}

// ── Folha: só por evento ─────────────────────────────────────────────────────

export type EventoDaArea = { codevento: number; descricao: string; tipo: "provento" | "desconto" | "neutro"; pessoas: number; valor: number };

/**
 * Os eventos da folha por trás de uma natureza nos centros pedidos (pacote de
 * fonte P), agregados por evento: a mesma consulta do realizado da folha.
 * Não abre por funcionário (ver o cabeçalho).
 */
export async function eventosDaArea(p: Periodo, centros: number[], codnat: number): Promise<EventoDaArea[]> {
  const cs = cods(centros);
  if (!cs.length) return [];
  const rows = await selecionar(
    ["FOL.CODEVENTO AS CODEVENTO", "EVE.DESCREVENTO AS DESCREVENTO", "FOL.TIPEVENTO AS TIPEVENTO",
     "COUNT(DISTINCT FOL.CODFUNC) AS PESSOAS", `SUM(${SQL_VALOR_EVENTO}) AS VALOR`],
    `${sqlFolhaEntre(inicio(p), fimExclusivo(p))}
       AND EVE.AD_CODNAT = ${Number(codnat)}
       AND NVL(DEP.CODCENCUS, 0) IN (${cs.join(", ")})
     GROUP BY FOL.CODEVENTO, EVE.DESCREVENTO, FOL.TIPEVENTO
     ORDER BY 5 DESC`,
    { pageSize: 500, maxPages: 1 },
  );
  return rows.map(r => {
    const t = n(getAny(r, "TIPEVENTO"));
    return {
      codevento: n(getAny(r, "CODEVENTO")), descricao: s(getAny(r, "DESCREVENTO")),
      tipo: t === 1 ? "provento" as const : t === -1 ? "desconto" as const : "neutro" as const,
      pessoas: n(getAny(r, "PESSOAS")), valor: n(getAny(r, "VALOR")),
    };
  });
}

// ── Contábil (D&A e Overhead) ────────────────────────────────────────────────

export type LancamentoContabil = {
  data: string; lote: number; numlanc: number; conta: string; descrConta: string; historico: string; codcencus: number; valor: number;
};

/**
 * Os lançamentos contábeis de um pacote de fonte C nos centros: as contas do
 * pacote, débito − crédito, sem o lote da apropriação do custo. Os 300 maiores.
 */
export async function lancamentosContabeis(p: Periodo, centros: number[], contasCtb: string[]): Promise<Lista<LancamentoContabil>> {
  const contas = contasCtb.filter(prefixoSeguro).map(c => `P.CTACTB LIKE '${c}%'`).join(" OR ");
  if (!contas) return { itens: [], qtd: 0, valor: 0 };
  const valor = "CASE WHEN L.TIPLANC = 'D' THEN NVL(L.VLRLANC, 0) ELSE -NVL(L.VLRLANC, 0) END";
  const rows = await selecionar(
    ["TO_CHAR(L.DTMOV, 'DD/MM/YYYY') AS DATA", "L.NUMLOTE AS LOTE", "L.NUMLANC AS NUMLANC", "P.CTACTB AS CONTA", "P.DESCRCTA AS DESCRCONTA",
     "NVL(TRIM(L.COMPLHIST), H.HISTORICO) AS HISTORICO", "L.CODCENCUS AS CODCENCUS", `${valor} AS VALOR`,
     "COUNT(*) OVER () AS TOTQTD", `SUM(${valor}) OVER () AS TOTVAL`],
    `FROM TCBLAN L
     JOIN TCBPLA P ON L.CODCTACTB = P.CODCTACTB
     LEFT JOIN TCBHIS H ON H.CODHISTCTB = L.CODHISTCTB
     WHERE L.CODEMP = ${CODEMP}
       AND L.DTMOV >= ${primeiroDia(inicio(p))}
       AND L.DTMOV <  ${primeiroDia(fimExclusivo(p))}
       AND (${contas})
       AND NVL(L.NUMLOTE, 0) <> ${LOTE_APROPRIACAO_CUSTO}
       AND ${emCentros("NVL(L.CODCENCUS, 0)", centros)}
     ORDER BY ABS(${valor}) DESC`,
    { pageSize: 300, maxPages: 1 },
  );
  return {
    itens: rows.map(r => ({
      data: s(getAny(r, "DATA")), lote: n(getAny(r, "LOTE")), numlanc: n(getAny(r, "NUMLANC")), conta: s(getAny(r, "CONTA")),
      descrConta: s(getAny(r, "DESCRCONTA")), historico: s(getAny(r, "HISTORICO")), codcencus: n(getAny(r, "CODCENCUS")), valor: n(getAny(r, "VALOR")),
    })),
    ...totais(rows),
  };
}

// ── Estoque ──────────────────────────────────────────────────────────────────

export type BaixaEstoque = { nunota: number; numnota: number; data: string; top: string; codprod: number; produto: string; qtd: number; unidade: string; valor: number };

/**
 * As baixas de estoque dos centros, por nota e produto, ao custo médio com
 * ICMS do dia — a regra do realizado de estoque. As 300 maiores.
 */
export async function baixasDeEstoque(p: Periodo, centros: number[]): Promise<Lista<BaixaEstoque>> {
  const custo = "SNK_GET_CUSTO('MEDIOCOMICMS', 1, BX.CODPROD, BX.CODLOCALORIG, ' ', BX.DTNEG) * BX.QTD";
  const rows = await selecionar(
    ["BX.NUNOTA AS NUNOTA", "BX.NUMNOTA AS NUMNOTA", "TO_CHAR(BX.DTMOV, 'DD/MM/YYYY') AS DATA",
     "BX.CODTIPOPER || ' · ' || TPO.DESCROPER AS TOPER", "BX.CODPROD AS CODPROD", "PRO.DESCRPROD AS PRODUTO",
     "BX.QTD AS QTD", "PRO.CODVOL AS UNIDADE", `${custo} AS VALOR`,
     "COUNT(*) OVER () AS TOTQTD", `SUM(${custo}) OVER () AS TOTVAL`],
    `FROM (
       SELECT CAB.NUNOTA, CAB.NUMNOTA, CAB.DTMOV, CAB.DTNEG, CAB.CODTIPOPER, CAB.DHTIPOPER, ITE.CODPROD, ITE.CODLOCALORIG, SUM(ITE.QTDNEG) AS QTD
       FROM TGFCAB CAB
       JOIN TGFITE ITE ON ITE.NUNOTA = CAB.NUNOTA
       WHERE CAB.CODTIPOPER IN (${BAIXA_TIPOPER_ORCAMENTO})
         AND ITE.ATUALESTOQUE <> 0
         AND CAB.DTMOV >= ${primeiroDia(inicio(p))}
         AND CAB.DTMOV <  ${primeiroDia(fimExclusivo(p))}
         AND ${emCentros("NVL(CAB.CODCENCUS, 0)", centros)}
       GROUP BY CAB.NUNOTA, CAB.NUMNOTA, CAB.DTMOV, CAB.DTNEG, CAB.CODTIPOPER, CAB.DHTIPOPER, ITE.CODPROD, ITE.CODLOCALORIG
     ) BX
     JOIN TGFPRO PRO ON PRO.CODPROD = BX.CODPROD
     LEFT JOIN TGFTOP TPO ON TPO.CODTIPOPER = BX.CODTIPOPER AND TPO.DHALTER = BX.DHTIPOPER
     ORDER BY 9 DESC`,
    { pageSize: 300, maxPages: 1 },
  );
  return {
    itens: rows.map(r => ({
      nunota: n(getAny(r, "NUNOTA")), numnota: n(getAny(r, "NUMNOTA")), data: s(getAny(r, "DATA")), top: s(getAny(r, "TOPER")),
      codprod: n(getAny(r, "CODPROD")), produto: s(getAny(r, "PRODUTO")), qtd: n(getAny(r, "QTD")), unidade: s(getAny(r, "UNIDADE")),
      valor: n(getAny(r, "VALOR")),
    })),
    ...totais(rows),
  };
}

// ── Entrega ao funcionário (EPI) ─────────────────────────────────────────────

export type EntregaConsumo = {
  nunota: number; data: string; codfunc: number; funcionario: string; departamento: string;
  codprod: number; produto: string; qtd: number; unidade: string; valor: number;
};

/**
 * As entregas que formam o consumo de um pacote contábil nos centros
 * (`CONSUMO_DO_PACOTE`, a entrega de EPI): por nota, funcionário e produto, no
 * centro do departamento atual de quem recebeu, ao custo médio com ICMS do dia
 * — a regra do realizado. As 300 maiores. Cópia de `entregasDoConsumo` da diretoria.
 */
export async function entregasDoConsumo(p: Periodo, centros: number[], tops: readonly number[]): Promise<Lista<EntregaConsumo>> {
  const custo = "SNK_GET_CUSTO('MEDIOCOMICMS', 1, BX.CODPROD, BX.CODLOCALORIG, ' ', BX.DTNEG) * BX.QTD";
  const rows = await selecionar(
    ["BX.NUNOTA AS NUNOTA", "TO_CHAR(BX.DTMOV, 'DD/MM/YYYY') AS DATA", "BX.CODFUNC AS CODFUNC", "BX.NOMEFUNC AS FUNCIONARIO",
     "BX.DESCRDEP AS DEPARTAMENTO", "BX.CODPROD AS CODPROD", "PRO.DESCRPROD AS PRODUTO", "BX.QTD AS QTD", "PRO.CODVOL AS UNIDADE",
     `${custo} AS VALOR`, "COUNT(*) OVER () AS TOTQTD", `SUM(${custo}) OVER () AS TOTVAL`],
    `FROM (
       SELECT CAB.NUNOTA, CAB.DTMOV, CAB.DTNEG, CAB.CODFUNC, FUN.NOMEFUNC, DEP.DESCRDEP, ITE.CODPROD, ITE.CODLOCALORIG, SUM(ITE.QTDNEG) AS QTD
       ${sqlEntregas(tops, inicio(p), fimExclusivo(p))}
         AND ${emCentros("NVL(DEP.CODCENCUS, 0)", centros)}
       GROUP BY CAB.NUNOTA, CAB.DTMOV, CAB.DTNEG, CAB.CODFUNC, FUN.NOMEFUNC, DEP.DESCRDEP, ITE.CODPROD, ITE.CODLOCALORIG
     ) BX
     JOIN TGFPRO PRO ON PRO.CODPROD = BX.CODPROD
     ORDER BY 10 DESC`,
    { pageSize: 300, maxPages: 1 },
  );
  return {
    itens: rows.map(r => ({
      nunota: n(getAny(r, "NUNOTA")), data: s(getAny(r, "DATA")), codfunc: n(getAny(r, "CODFUNC")),
      funcionario: s(getAny(r, "FUNCIONARIO")), departamento: s(getAny(r, "DEPARTAMENTO")),
      codprod: n(getAny(r, "CODPROD")), produto: s(getAny(r, "PRODUTO")), qtd: n(getAny(r, "QTD")), unidade: s(getAny(r, "UNIDADE")),
      valor: n(getAny(r, "VALOR")),
    })),
    ...totais(rows),
  };
}
