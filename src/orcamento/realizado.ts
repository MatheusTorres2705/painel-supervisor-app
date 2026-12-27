// src/orcamento/realizado.ts
// O realizado do orçamento, das quatro fontes. CÓPIA de painel-diretoria
// (services/orcamentoService.ts, `realizadoDoAno` e as funções que ele chama,
// e lib/orcamento/realizado.ts, `repartirEncargos`): a regra é a mesma, para
// os números baterem com o Orçamento por área da diretoria.
//
// Despesa (RECDESP = −1, sem provisão) no mês de COMPETÊNCIA = TGFFIN.DTNEG.
// CR e natureza vêm do rateio (TGFRAT) quando existe — ORIGEM 'F' pelo NUFIN,
// ou 'E' pelo NUNOTA para título nascido de nota —, senão do próprio título.
// D&A (e, desde a troca, o Overhead) não passa pelo financeiro: pacotes com
// FONTEREAL = 'C' leem o TCBLAN; o EPI lê a entrega ao funcionário no lugar da
// conta de consumo (CONSUMO_DO_PACOTE).
// Material indireto (FONTEREAL = 'E') vem das baixas de estoque, a custo
// médio. A folha (FONTEREAL = 'P') vem dos eventos, pela natureza do evento.
import { CODEMP, getAny, n, primeiroDia, s, selecionar } from "./consulta";
import { CENTRO_DO_SEM_CENTRO, CONSUMO_DO_PACOTE, type Natureza, type Pacote, type RealizadoRow } from "./tipos";

/** TOPs de baixa de estoque que o orçamento lê (as mesmas do TLC na diretoria). */
export const BAIXA_TIPOPER_ORCAMENTO = "552, 523";

/** Lote da apropriação do custo (GGF → estoque): fica fora do D&A. */
export const LOTE_APROPRIACAO_CUSTO = 100;

/** Natureza das linhas de um pacote contábil sem natureza cadastrada. */
export const NATUREZA_DO_CONTABIL = -1;

export const prefixoSeguro = (c: string) => /^[0-9.]+$/.test(c);

// ── Financeiro ───────────────────────────────────────────────────────────────

export function sqlLinhasDespesaEntre(ini: { ano: number; mes: number }, fim: { ano: number; mes: number }, filtroBase = ""): string {
  return `
WITH BASE AS (
  SELECT FIN.NUFIN, FIN.NUNOTA, FIN.DTNEG, FIN.VLRDESDOB, FIN.CODCENCUS, FIN.CODNAT, FIN.CODPARC, FIN.HISTORICO
  FROM TGFFIN FIN
  WHERE FIN.RECDESP = -1
    AND NVL(FIN.PROVISAO, 'N') = 'N'
    AND FIN.CODEMP = ${CODEMP}
    AND FIN.DTNEG >= ${primeiroDia(ini)}
    AND FIN.DTNEG <  ${primeiroDia(fim)}
    ${filtroBase}
),
RAT AS (
  SELECT B.NUFIN, NULLIF(R.CODCENCUS, 0) AS CODCENCUS, NULLIF(R.CODNAT, 0) AS CODNAT, R.PERCRATEIO
  FROM BASE B JOIN TGFRAT R ON R.ORIGEM = 'F' AND R.NUFIN = B.NUFIN
  UNION ALL
  SELECT B.NUFIN, NULLIF(R.CODCENCUS, 0), NULLIF(R.CODNAT, 0), R.PERCRATEIO
  FROM BASE B JOIN TGFRAT R ON R.ORIGEM = 'E' AND R.NUFIN = B.NUNOTA
  WHERE B.NUNOTA IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM TGFRAT R2 WHERE R2.ORIGEM = 'F' AND R2.NUFIN = B.NUFIN)
)
SELECT B.NUFIN, B.DTNEG, B.CODPARC, B.HISTORICO,
       NVL(R.CODCENCUS, B.CODCENCUS) AS CODCENCUS,
       NVL(R.CODNAT, B.CODNAT)       AS CODNAT,
       B.VLRDESDOB * NVL(R.PERCRATEIO, 100) / 100 AS VALOR,
       CASE WHEN R.NUFIN IS NULL THEN 'N' ELSE 'S' END AS RATEADO
FROM BASE B
LEFT JOIN RAT R ON R.NUFIN = B.NUFIN`;
}

async function realizadoFinanceiro(ano: number): Promise<RealizadoRow[]> {
  const rows = await selecionar(
    ["EXTRACT(MONTH FROM L.DTNEG) AS MES", "L.CODCENCUS AS CODCENCUS", "L.CODNAT AS CODNAT", "NAT.AD_CODPACOTE AS CODPACOTE", "NAT.DESCRNAT AS DESCRNAT", "L.RATEADO AS RATEADO", "SUM(L.VALOR) AS VALOR"],
    `FROM (${sqlLinhasDespesaEntre({ ano, mes: 1 }, { ano: ano + 1, mes: 1 })}) L
     LEFT JOIN TGFNAT NAT ON NAT.CODNAT = L.CODNAT
     GROUP BY EXTRACT(MONTH FROM L.DTNEG), L.CODCENCUS, L.CODNAT, NAT.AD_CODPACOTE, NAT.DESCRNAT, L.RATEADO`,
    { pageSize: 5000, maxPages: 6 },
  );
  return rows.map(r => ({
    mes: n(getAny(r, "MES")), codcencus: n(getAny(r, "CODCENCUS")), codnat: n(getAny(r, "CODNAT")),
    codpacote: s(getAny(r, "CODPACOTE")), descrnat: s(getAny(r, "DESCRNAT")), origem: "F" as const,
    rateado: s(getAny(r, "RATEADO")) === "S", valor: n(getAny(r, "VALOR")),
  }));
}

// ── Contábil (D&A e Overhead) ────────────────────────────────────────────────

/**
 * Valor = débito − crédito, SEM o lote de apropriação do custo. Pacote
 * contábil sem conta volta em `semVinculo` (o motivo) e em `semLeitura` (o
 * código): a tela diz que o realizado dele não foi lido, em vez de zerá-lo.
 */
async function realizadoContabil(
  ano: number, pacotes: Pacote[], naturezas: Natureza[],
): Promise<{ rows: RealizadoRow[]; semVinculo: string[]; semLeitura: string[] }> {
  const contabeis = pacotes.filter(p => p.fonteReal === "C");
  const natDo = (p: Pacote) => naturezas.find(x => x.codpacote === p.codigo);
  const alvo = contabeis.filter(p => p.contasCtb.some(prefixoSeguro));
  const fora = contabeis.filter(p => !alvo.includes(p));
  const semVinculo = fora.map(p => `${p.codigo} (contábil sem contas no cadastro)`);
  const partes = await Promise.all(alvo.map(async p => {
    const contas = p.contasCtb.filter(prefixoSeguro).map(c => `P.CTACTB LIKE '${c}%'`).join(" OR ");
    const rows = await selecionar(
      ["EXTRACT(MONTH FROM L.DTMOV) AS MES", "L.CODCENCUS AS CODCENCUS",
       "SUM(CASE WHEN L.TIPLANC = 'D' THEN NVL(L.VLRLANC, 0) ELSE -NVL(L.VLRLANC, 0) END) AS VALOR"],
      `FROM TCBLAN L
       JOIN TCBPLA P ON L.CODCTACTB = P.CODCTACTB
       WHERE L.CODEMP = ${CODEMP}
         AND L.DTMOV >= TO_DATE('01/01/${ano}', 'DD/MM/YYYY')
         AND L.DTMOV <  TO_DATE('01/01/${ano + 1}', 'DD/MM/YYYY')
         AND (${contas})
         AND NVL(L.NUMLOTE, 0) <> ${LOTE_APROPRIACAO_CUSTO}
       GROUP BY EXTRACT(MONTH FROM L.DTMOV), L.CODCENCUS`,
    );
    const nat = natDo(p);
    const codnat = nat?.codnat ?? NATUREZA_DO_CONTABIL;
    const descrnat = nat?.descricao ?? p.descricao;
    // Sem centro: o do pacote, se ele tem um (CENTRO_DO_SEM_CENTRO); senão fica em 0.
    const destino = CENTRO_DO_SEM_CENTRO[p.codigo] ?? 0;
    return rows.map((r): RealizadoRow => {
      const cr = n(getAny(r, "CODCENCUS"));
      return {
        mes: n(getAny(r, "MES")), codcencus: cr || destino, codnat,
        codpacote: p.codigo, descrnat, origem: "C" as const, valor: n(getAny(r, "VALOR")),
        ...(!cr && destino ? { semCentro: true } : {}),
      };
    });
  }));
  return { rows: partes.flat(), semVinculo, semLeitura: fora.map(p => p.codigo) };
}

/**
 * Até que mês de `ano` o contábil está fechado (0 a 12): o mês da última
 * apropriação do custo (lote 100), que a contabilidade faz no fechamento. Um
 * lote 100 num mês fecha os anteriores; em ano seguinte, o ano inteiro.
 * Antes disso o TCBLAN do mês está incompleto (em 26/12/2026, dezembro tinha
 * R$ 80 mil contra R$ 1,96 mi em novembro). CÓPIA de painel-diretoria.
 */
export async function contabilFechadoAte(ano: number): Promise<number> {
  const rows = await selecionar(
    ["TO_CHAR(MAX(L.DTMOV), 'YYYY-MM') AS ULTIMO"],
    `FROM TCBLAN L
     WHERE L.CODEMP = ${CODEMP}
       AND L.NUMLOTE = ${LOTE_APROPRIACAO_CUSTO}
       AND L.DTMOV >= TO_DATE('01/01/${Number(ano)}', 'DD/MM/YYYY')`,
    { pageSize: 1, maxPages: 1 },
  );
  const ultimo = rows[0] ? s(getAny(rows[0], "ULTIMO")) : "";
  if (!/^\d{4}-\d{2}$/.test(ultimo)) return 0;
  const [a, m] = ultimo.split("-").map(Number);
  return a > ano ? 12 : m;
}

/**
 * As entregas de estoque a funcionários (TOPs dadas) em [ini, fim), com o
 * centro do departamento atual de quem recebeu. O funcionário é da empresa
 * CODEMPFUNC; sem ela (72% das notas), da empresa da nota. Devolve o
 * FROM/WHERE, com `CAB`, `ITE`, `FUN` e `DEP`. CÓPIA de painel-diretoria.
 */
export function sqlEntregas(tops: readonly number[], ini: { ano: number; mes: number }, fim: { ano: number; mes: number }): string {
  return `FROM TGFCAB CAB
       JOIN TGFITE ITE ON ITE.NUNOTA = CAB.NUNOTA
       LEFT JOIN TFPFUN FUN ON FUN.CODEMP = NVL(CAB.CODEMPFUNC, CAB.CODEMP) AND FUN.CODFUNC = CAB.CODFUNC
       LEFT JOIN TFPDEP DEP ON DEP.CODDEP = FUN.CODDEP
       WHERE CAB.CODTIPOPER IN (${tops.map(Number).join(", ")})
         AND ITE.ATUALESTOQUE <> 0
         AND CAB.DTMOV >= ${primeiroDia(ini)}
         AND CAB.DTMOV <  ${primeiroDia(fim)}`;
}

/**
 * O consumo que um pacote contábil lê no lugar de uma conta (a entrega de
 * EPI), no centro do departamento atual de quem recebeu, ao custo médio com
 * ICMS do dia, na natureza do pacote. Funcionário sem departamento com
 * centro: centro 0. CÓPIA de `realizadoConsumo` da diretoria.
 */
async function realizadoConsumo(ano: number, pacotes: Pacote[], naturezas: Natureza[]): Promise<RealizadoRow[]> {
  const alvo = pacotes.filter(p => p.fonteReal === "C" && CONSUMO_DO_PACOTE[p.codigo]);
  const partes = await Promise.all(alvo.map(async p => {
    const tops = CONSUMO_DO_PACOTE[p.codigo].tops.map(Number).filter(Number.isFinite);
    if (!tops.length) return [];
    const rows = await selecionar(
      ["EXTRACT(MONTH FROM BX.DTMOV) AS MES", "BX.CODCENCUS AS CODCENCUS",
       "SUM(SNK_GET_CUSTO('MEDIOCOMICMS', 1, BX.CODPROD, BX.CODLOCALORIG, ' ', BX.DTNEG) * BX.QTD) AS VALOR"],
      `FROM (
         SELECT CAB.DTMOV, CAB.DTNEG, NVL(DEP.CODCENCUS, 0) AS CODCENCUS, ITE.CODPROD, ITE.CODLOCALORIG, SUM(ITE.QTDNEG) AS QTD
         ${sqlEntregas(tops, { ano, mes: 1 }, { ano: ano + 1, mes: 1 })}
         GROUP BY CAB.DTMOV, CAB.DTNEG, NVL(DEP.CODCENCUS, 0), ITE.CODPROD, ITE.CODLOCALORIG
       ) BX
       GROUP BY EXTRACT(MONTH FROM BX.DTMOV), BX.CODCENCUS`,
      { pageSize: 5000, maxPages: 2 },
    );
    const nat = naturezas.find(x => x.codpacote === p.codigo);
    const codnat = nat?.codnat ?? NATUREZA_DO_CONTABIL;
    const descrnat = nat?.descricao ?? p.descricao;
    return rows.map(r => ({
      mes: n(getAny(r, "MES")), codcencus: n(getAny(r, "CODCENCUS")), codnat,
      codpacote: p.codigo, descrnat, origem: "E" as const, valor: n(getAny(r, "VALOR")),
    }));
  }));
  return partes.flat();
}

// ── Estoque (material indireto) ──────────────────────────────────────────────

/**
 * Consumo pelas baixas, a custo médio, na natureza que a Controladoria
 * classificou no pacote. Um pacote de estoque já cobre todo o consumo.
 */
async function realizadoEstoque(
  ano: number, pacotes: Pacote[], naturezas: Natureza[],
): Promise<{ rows: RealizadoRow[]; semVinculo: string[]; semLeitura: string[] }> {
  const deEstoque = pacotes.filter(p => p.fonteReal === "E");
  const natDo = (p: Pacote) => naturezas.find(x => x.codpacote === p.codigo)?.codnat;
  const alvo = deEstoque.filter(p => natDo(p) != null);
  const semNat = deEstoque.filter(p => !alvo.includes(p));
  const semVinculo = semNat.map(p => `${p.codigo} (estoque sem natureza no cadastro)`);
  const p = alvo[0];
  const semLeitura = [...semNat, ...alvo.slice(1)].map(x => x.codigo);
  if (!p) return { rows: [], semVinculo, semLeitura };
  const rows = await selecionar(
    ["EXTRACT(MONTH FROM BX.DTMOV) AS MES", "BX.CODCENCUS AS CODCENCUS",
     "SUM(SNK_GET_CUSTO('MEDIOCOMICMS', 1, BX.CODPROD, BX.CODLOCALORIG, ' ', BX.DTNEG) * BX.QTD) AS VALOR"],
    `FROM (
       SELECT CAB.DTMOV, CAB.DTNEG, CAB.CODCENCUS, ITE.CODPROD, ITE.CODLOCALORIG, SUM(ITE.QTDNEG) AS QTD
       FROM TGFCAB CAB
       JOIN TGFITE ITE ON ITE.NUNOTA = CAB.NUNOTA
       WHERE CAB.CODTIPOPER IN (${BAIXA_TIPOPER_ORCAMENTO})
         AND ITE.ATUALESTOQUE <> 0
         AND CAB.DTMOV >= TO_DATE('01/01/${ano}', 'DD/MM/YYYY')
         AND CAB.DTMOV <  TO_DATE('01/01/${ano + 1}', 'DD/MM/YYYY')
       GROUP BY CAB.DTMOV, CAB.DTNEG, CAB.CODCENCUS, ITE.CODPROD, ITE.CODLOCALORIG
     ) BX
     GROUP BY EXTRACT(MONTH FROM BX.DTMOV), BX.CODCENCUS`,
    { pageSize: 5000, maxPages: 2 },
  );
  const codnat = natDo(p)!;
  return {
    rows: rows.map(r => ({
      mes: n(getAny(r, "MES")), codcencus: n(getAny(r, "CODCENCUS")), codnat,
      codpacote: p.codigo, descrnat: naturezas.find(x => x.codnat === codnat)?.descricao ?? "", origem: "E" as const, valor: n(getAny(r, "VALOR")),
    })),
    semVinculo: [...semVinculo, ...alvo.slice(1).map(x => `${x.codigo} (só um pacote pode ler o estoque)`)],
    semLeitura,
  };
}

// ── Folha (fonte P) ──────────────────────────────────────────────────────────

/** Provento e neutro somam; desconto subtrai. */
export const SQL_VALOR_EVENTO = "FOL.VLREVENTO * CASE FOL.TIPEVENTO WHEN -1 THEN -1 ELSE 1 END";

export function sqlFolhaEntre(ini: { ano: number; mes: number }, fim: { ano: number; mes: number }): string {
  return `FROM TFPFOL FOL
     JOIN TFPEVE EVE ON EVE.CODEVENTO = FOL.CODEVENTO
     JOIN TFPFUN FUN ON FUN.CODEMP = FOL.CODEMP AND FUN.CODFUNC = FOL.CODFUNC
     LEFT JOIN TFPDEP DEP ON DEP.CODDEP = FUN.CODDEP
     WHERE FOL.CODEMP = ${CODEMP}
       AND FOL.REFERENCIA >= ${primeiroDia(ini)}
       AND FOL.REFERENCIA <  ${primeiroDia(fim)}`;
}

/**
 * Eventos da folha na natureza de cada evento (TFPEVE.AD_CODNAT), no mês da
 * referência e no CR do departamento ATUAL do funcionário. Devolve também as
 * naturezas que a folha substitui: o financeiro delas deixa de contar.
 */
async function realizadoFolha(ano: number, pacotes: Pacote[]): Promise<{
  rows: RealizadoRow[]; naturezas: number[]; semVinculo: string[]; semLeitura: string[];
}> {
  const daFolha = pacotes.filter(p => p.fonteReal === "P");
  const vazio = { rows: [], naturezas: [], semVinculo: [], semLeitura: [] };
  if (!daFolha.length) return vazio;
  const cods = daFolha.map(p => p.codigo).join(", ");
  const semLeitura = daFolha.map(p => p.codigo);

  let naturezas: number[];
  try {
    const r = await selecionar(["DISTINCT AD_CODNAT AS CODNAT"], "FROM TFPEVE WHERE NVL(AD_CODNAT, 0) <> 0 AND TIPEVENTO IN (0, 1)", { pageSize: 2000, maxPages: 1 });
    naturezas = r.map(x => n(getAny(x, "CODNAT")));
  } catch {
    return { ...vazio, semLeitura, semVinculo: [`${cods} (falta o campo TFPEVE.AD_CODNAT)`] };
  }
  if (!naturezas.length) return { ...vazio, semLeitura, semVinculo: [`${cods} (nenhum provento da folha tem natureza)`] };

  const periodo = sqlFolhaEntre({ ano, mes: 1 }, { ano: ano + 1, mes: 1 });
  try {
    const rows = await selecionar(
      ["EXTRACT(MONTH FROM FOL.REFERENCIA) AS MES", "NVL(DEP.CODCENCUS, 0) AS CODCENCUS", "EVE.AD_CODNAT AS CODNAT",
       "NAT.AD_CODPACOTE AS CODPACOTE", "NAT.DESCRNAT AS DESCRNAT", `SUM(${SQL_VALOR_EVENTO}) AS VALOR`],
      `${periodo.replace("WHERE", "LEFT JOIN TGFNAT NAT ON NAT.CODNAT = EVE.AD_CODNAT\n     WHERE")}
         AND NVL(EVE.AD_CODNAT, 0) <> 0
       GROUP BY EXTRACT(MONTH FROM FOL.REFERENCIA), NVL(DEP.CODCENCUS, 0), EVE.AD_CODNAT, NAT.AD_CODPACOTE, NAT.DESCRNAT`,
      { pageSize: 5000, maxPages: 4 },
    );
    const lidas: RealizadoRow[] = rows.map(r => ({
      mes: n(getAny(r, "MES")), codcencus: n(getAny(r, "CODCENCUS")), codnat: n(getAny(r, "CODNAT")),
      codpacote: s(getAny(r, "CODPACOTE")), descrnat: s(getAny(r, "DESCRNAT")), origem: "P" as const, valor: n(getAny(r, "VALOR")),
    }));
    const pacotesP = new Set(daFolha.map(p => p.codigo));
    const fora = [...new Set(lidas.filter(r => !pacotesP.has(r.codpacote)).map(r => r.descrnat || `natureza ${r.codnat}`))];
    return {
      rows: lidas, naturezas,
      semVinculo: fora.length ? [`eventos da folha com natureza fora dos pacotes de folha (${fora.join(", ")})`] : [],
      semLeitura: [],
    };
  } catch (e) {
    return { ...vazio, naturezas, semLeitura, semVinculo: [`${cods} (a folha não pôde ser lida: ${String((e as Error)?.message ?? e)})`] };
  }
}

// ── Encargos da folha ────────────────────────────────────────────────────────

/** O pacote cujo realizado sem rateio é repartido pelos salários. */
const PACOTE_FOLHA = "FOLHA";

/**
 * Reparte os encargos da folha (INSS, FGTS, plano: títulos sem rateio, que
 * caem inteiros num CR) entre as áreas, na proporção dos salários de cada uma
 * no mês. Cópia de painel-diretoria/src/lib/orcamento/realizado.ts.
 */
function repartirEncargos(rows: RealizadoRow[]): RealizadoRow[] {
  const folha = rows.filter(r => r.origem === "F" && r.codpacote === PACOTE_FOLHA);
  const porNat = new Map<number, { rateado: number; total: number }>();
  for (const r of folha) {
    const e = porNat.get(r.codnat) ?? { rateado: 0, total: 0 };
    e.total += r.valor;
    if (r.rateado) e.rateado += r.valor;
    porNat.set(r.codnat, e);
  }
  const repartidas = [...porNat].filter(([, e]) => e.total > 0 && e.rateado / e.total < 0.5).map(([x]) => x);
  if (repartidas.length === 0) return rows;
  const repartir = new Set(repartidas);

  const eventos = rows.filter(r => r.origem === "P" && r.codpacote === PACOTE_FOLHA && r.valor > 0);
  const daBase = eventos.length ? eventos : folha.filter(r => r.rateado && !repartir.has(r.codnat) && r.valor > 0);
  const base = new Map<number, Map<number, number>>();
  for (const r of daBase) {
    const m = base.get(r.mes) ?? new Map<number, number>();
    m.set(r.codcencus, (m.get(r.codcencus) ?? 0) + r.valor);
    base.set(r.mes, m);
  }

  const basePorNat = new Map<string, Map<number, number>>();
  for (const r of rows) {
    if (r.origem !== "P" || r.codpacote !== PACOTE_FOLHA || r.valor >= 0 || !repartir.has(r.codnat)) continue;
    const k = `${r.codnat}:${r.mes}`;
    const m = basePorNat.get(k) ?? new Map<number, number>();
    m.set(r.codcencus, (m.get(r.codcencus) ?? 0) - r.valor);
    basePorNat.set(k, m);
  }

  const out: RealizadoRow[] = [];
  for (const r of rows) {
    if (!(r.origem === "F" && r.codpacote === PACOTE_FOLHA && repartir.has(r.codnat))) { out.push(r); continue; }
    const doDesconto = basePorNat.get(`${r.codnat}:${r.mes}`);
    const b = doDesconto ?? base.get(r.mes);
    const totalBase = b ? [...b.values()].reduce((a, v) => a + v, 0) : 0;
    if (!b || totalBase <= 0) { out.push(r); continue; }
    const como = doDesconto ? "desconto" as const : eventos.length ? "folha" as const : "titulos" as const;
    for (const [cr, v] of b) out.push({ ...r, codcencus: cr, valor: r.valor * (v / totalBase), rateado: true, repartido: como });
  }
  return out;
}

// ── O ano ────────────────────────────────────────────────────────────────────

export type Realizado = {
  rows: RealizadoRow[];
  /** Pacotes cujo realizado não pôde ser lido, cada um com o motivo. */
  semVinculo: string[];
  /** Código dos pacotes sem realizado nenhum: a tela mostra "—", não zero. */
  semLeitura: string[];
  /** Até que mês o contábil fechou (`contabilFechadoAte`); `null` = não foi possível ler. */
  contabilAte: number | null;
};

/**
 * O realizado da empresa inteira no ano, já com os encargos da folha
 * repartidos. Precisa ser da empresa inteira: a repartição usa a folha de
 * todas as áreas. A página filtra depois os centros do responsável.
 */
export async function realizadoDoAno(ano: number, pacotes: Pacote[], naturezas: Natureza[]): Promise<Realizado> {
  const [fin, ctb, est, fol, cons, contabilAte] = await Promise.all([
    realizadoFinanceiro(ano),
    realizadoContabil(ano, pacotes, naturezas),
    realizadoEstoque(ano, pacotes, naturezas),
    realizadoFolha(ano, pacotes),
    realizadoConsumo(ano, pacotes, naturezas),
    // Sem pacote contábil, ninguém espera o fechamento.
    pacotes.some(p => p.fonteReal === "C") ? contabilFechadoAte(ano).catch(() => null) : Promise.resolve(12),
  ]);
  const pacotesP = new Set(pacotes.filter(p => p.fonteReal === "P").map(p => p.codigo));
  const lidasPelaFolha = new Set(fol.naturezas);
  const finSemFolha = fin.filter(r => !(pacotesP.has(r.codpacote) && lidasPelaFolha.has(r.codnat)));
  return {
    rows: repartirEncargos([...finSemFolha, ...ctb.rows, ...est.rows, ...fol.rows, ...cons]),
    contabilAte,
    semVinculo: [...ctb.semVinculo, ...est.semVinculo, ...fol.semVinculo],
    semLeitura: [...ctb.semLeitura, ...est.semLeitura, ...fol.semLeitura],
  };
}
