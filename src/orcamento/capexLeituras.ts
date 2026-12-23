// src/orcamento/capexLeituras.ts
// O CAPEX do gestor: as One Pages de que ele é o responsável ou que são de um
// centro dele, com o cronograma, os títulos e os pedidos dos projetos.
// Só leitura.
//
// As consultas são CÓPIA de painel-diretoria/src/services/capexService.ts e
// capexRealService.ts (commit 0580c2c9): o projeto de um título é resolvido
// na mesma ordem (rateio → título → nota → pedido de origem), para o real de
// cada projeto bater com o acompanhamento da diretoria.
import { CODEMP, getAny, n, nOuNull, primeiroDia, s, selecionar } from "./consulta";
import { CONSOME_VERBA, type FatoresHrn, type OrcadoCapex, type StatusCapex, type TipoCapex } from "./capex";

export type Capex = {
  nucapex: number; ano: number; codigo: string; titulo: string;
  tipo: TipoCapex; orcado: OrcadoCapex;
  codcencus: number | null; codusuResp: number | null;
  impacto: string;
  kpi: string; kpiAtual: number | null; kpiMeta: number | null;
  valor: number | null; beneficio: number | null; custoRec: number | null;
  hrnAtual: FatoresHrn; hrnResidual: FatoresHrn;
  status: StatusCapex;
  vlrAprov: number | null; dtAprov: string;
  codproj: number | null; dtEncerr: string; hrnValid: number | null; resultado: string;
  /** Nome do centro (TSICUS) e do responsável (TSIUSU), para a tabela. */
  centro: string;
  responsavel: string;
};

const CAMPOS = [
  "NUCAPEX", "ANO", "CODIGO", "TITULO", "TIPO", "ORCADO", "CODCENCUS", "CODUSURESP",
  "IMPACTO", "KPI", "KPIATUAL", "KPIMETA", "VALOR", "BENEFICIO", "CUSTOREC",
  "LO", "FE", "DPH", "NP", "LORES", "FERES", "DPHRES", "NPRES",
  "STATUS", "VLRAPROV", "DTAPROV", "CODPROJ", "DTENCERR", "HRNVALID", "RESULTADO",
] as const;

const COLUNA: Partial<Record<(typeof CAMPOS)[number], string>> = {
  DTAPROV: "TO_CHAR(X.DTAPROV, 'DD/MM/YYYY') AS DTAPROV",
  DTENCERR: "TO_CHAR(X.DTENCERR, 'DD/MM/YYYY') AS DTENCERR",
};

function paraCapex(r: Record<string, unknown>): Capex {
  const g = (k: string) => getAny(r, k);
  return {
    nucapex: n(g("NUCAPEX")), ano: n(g("ANO")), codigo: s(g("CODIGO")), titulo: s(g("TITULO")),
    tipo: (s(g("TIPO")) || "M") as TipoCapex, orcado: (s(g("ORCADO")) || "P") as OrcadoCapex,
    codcencus: nOuNull(g("CODCENCUS")), codusuResp: nOuNull(g("CODUSURESP")),
    impacto: s(g("IMPACTO")),
    kpi: s(g("KPI")), kpiAtual: nOuNull(g("KPIATUAL")), kpiMeta: nOuNull(g("KPIMETA")),
    valor: nOuNull(g("VALOR")), beneficio: nOuNull(g("BENEFICIO")), custoRec: nOuNull(g("CUSTOREC")),
    hrnAtual: { LO: nOuNull(g("LO")), FE: nOuNull(g("FE")), DPH: nOuNull(g("DPH")), NP: nOuNull(g("NP")) },
    hrnResidual: { LO: nOuNull(g("LORES")), FE: nOuNull(g("FERES")), DPH: nOuNull(g("DPHRES")), NP: nOuNull(g("NPRES")) },
    status: (s(g("STATUS")) || "R") as StatusCapex,
    vlrAprov: nOuNull(g("VLRAPROV")), dtAprov: s(g("DTAPROV")),
    codproj: nOuNull(g("CODPROJ")), dtEncerr: s(g("DTENCERR")), hrnValid: nOuNull(g("HRNVALID")), resultado: s(g("RESULTADO")),
    centro: s(g("CENTRO")), responsavel: s(g("RESPONSAVEL")),
  };
}

/**
 * As One Pages do gestor, de qualquer ano: ele é o responsável
 * (AD_CAPEX.CODUSURESP) ou o centro dela é um dos dele. Canceladas ficam de
 * fora; rascunho, só o dele (responsável ou quem lançou): o rascunho de
 * outra pessoa ainda não é pedido de ninguém. O que pede ação dele vem
 * primeiro: devolvida, rascunho, aguardando a Diretoria.
 */
export async function capexDoGestor(codusu: number, centros: number[]): Promise<Capex[]> {
  const crs = [...new Set(centros.filter(c => Number.isFinite(c) && c > 0))];
  const deQuem = [`X.CODUSURESP = ${Number(codusu)}`, ...(crs.length ? [`X.CODCENCUS IN (${crs.join(", ")})`] : [])].join(" OR ");
  const rows = await selecionar(
    [...CAMPOS.map(c => COLUNA[c] ?? `X.${c} AS ${c}`), "C.DESCRCENCUS AS CENTRO", "NVL(TRIM(U.NOMEUSUCPLT), U.NOMEUSU) AS RESPONSAVEL"],
    `FROM AD_CAPEX X
     LEFT JOIN TSICUS C ON C.CODCENCUS = X.CODCENCUS
     LEFT JOIN TSIUSU U ON U.CODUSU = X.CODUSURESP
     WHERE X.STATUS <> 'X'
       AND (((${deQuem}) AND X.STATUS <> 'R')
         OR (X.STATUS = 'R' AND (X.CODUSURESP = ${Number(codusu)} OR X.CODUSU = ${Number(codusu)})))
     ORDER BY CASE X.STATUS WHEN 'V' THEN 0 WHEN 'R' THEN 1 WHEN 'E' THEN 2 ELSE 3 END, X.ANO DESC, X.CODIGO`,
  );
  return rows.map(paraCapex);
}

export type Marco = {
  seq: number; marco: string;
  /** "DD/MM/YYYY" ou "". */
  dtMarco: string; dtPagto: string; valor: number | null;
  dtMarcoRev: string; dtPagtoRev: string; valorRev: number | null; dtReal: string;
};

/** O cronograma das One Pages pedidas, por NUCAPEX, na ordem da diretoria. */
export async function marcosDe(nucapex: number[]): Promise<Map<number, Marco[]>> {
  const nus = [...new Set(nucapex.filter(x => x > 0))];
  const out = new Map<number, Marco[]>();
  if (!nus.length) return out;
  const d = (c: string) => `TO_CHAR(M.${c}, 'DD/MM/YYYY') AS ${c}`;
  const rows = await selecionar(
    ["M.NUCAPEX AS NUCAPEX", "M.SEQ AS SEQ", "M.MARCO AS MARCO", d("DTMARCO"), d("DTPAGTO"), "M.VALOR AS VALOR",
      d("DTMARCOREV"), d("DTPAGTOREV"), "M.VALORREV AS VALORREV", d("DTREAL")],
    `FROM AD_CAPEXMARCO M WHERE M.NUCAPEX IN (${nus.join(", ")})
     ORDER BY M.NUCAPEX, NVL(M.DTMARCO, M.DTPAGTO) NULLS LAST, M.SEQ`,
    { pageSize: 5000, maxPages: 1 },
  );
  for (const r of rows) {
    const nu = n(getAny(r, "NUCAPEX"));
    out.set(nu, [...(out.get(nu) ?? []), {
      seq: n(getAny(r, "SEQ")), marco: s(getAny(r, "MARCO")),
      dtMarco: s(getAny(r, "DTMARCO")), dtPagto: s(getAny(r, "DTPAGTO")), valor: nOuNull(getAny(r, "VALOR")),
      dtMarcoRev: s(getAny(r, "DTMARCOREV")), dtPagtoRev: s(getAny(r, "DTPAGTOREV")), valorRev: nOuNull(getAny(r, "VALORREV")),
      dtReal: s(getAny(r, "DTREAL")),
    }]);
  }
  return out;
}

/** Só o que a leitura do projeto precisa de um título (o MovProjeto da diretoria). */
export type TituloProjeto = {
  codproj: number;
  /** "DD/MM/YYYY" */
  dtneg: string;
  /** "DD/MM/YYYY" ou "" em aberto. */
  dtbaixa: string;
  valor: number;
  pago: number;
  codpacote: string;
  grupo: string;
};

const PEDIDO_ORIGEM = `FROM TGFVAR V JOIN TGFCAB PD ON PD.NUNOTA = V.NUNOTAORIG WHERE V.NUNOTA = FIN.NUNOTA AND PD.TIPMOV = 'O'`;

/**
 * Títulos de despesa dos projetos desde 1º de janeiro de `desdeAno`, com o
 * projeto resolvido como na diretoria: rateio (TGFRAT.CODPROJ), título
 * (TGFFIN.CODPROJ), nota (TGFCAB.CODPROJ) e, por fim, o pedido de origem
 * (TGFVAR). Valor = desdobramento × % do rateio; pago = baixa × % do rateio.
 */
export async function titulosDosProjetos(codprojs: number[], desdeAno: number): Promise<TituloProjeto[]> {
  const ps = [...new Set(codprojs.filter(x => Number.isFinite(x) && x > 0))];
  if (!ps.length) return [];
  const em = ps.join(", ");
  const sql = `
WITH BASE AS (
  SELECT FIN.NUFIN, FIN.NUNOTA, FIN.DTNEG, FIN.DHBAIXA, FIN.VLRDESDOB, NVL(FIN.VLRBAIXA, 0) AS VLRBAIXA, FIN.CODNAT,
         NULLIF(FIN.CODPROJ, 0) AS PROJFIN, NULLIF(CAB.CODPROJ, 0) AS PROJNOTA,
         (SELECT MAX(PD.CODPROJ) ${PEDIDO_ORIGEM} AND NVL(PD.CODPROJ, 0) <> 0) AS PROJPED
  FROM TGFFIN FIN
  LEFT JOIN TGFCAB CAB ON CAB.NUNOTA = FIN.NUNOTA
  WHERE FIN.RECDESP = -1
    AND NVL(FIN.PROVISAO, 'N') = 'N'
    AND FIN.CODEMP = ${CODEMP}
    AND FIN.DTNEG >= ${primeiroDia({ ano: desdeAno, mes: 1 })}
    AND (FIN.CODPROJ IN (${em}) OR CAB.CODPROJ IN (${em})
      OR EXISTS (SELECT 1 ${PEDIDO_ORIGEM} AND PD.CODPROJ IN (${em}))
      OR EXISTS (SELECT 1 FROM TGFRAT R0 WHERE R0.CODPROJ IN (${em})
                 AND ((R0.ORIGEM = 'F' AND R0.NUFIN = FIN.NUFIN) OR (R0.ORIGEM = 'E' AND R0.NUFIN = FIN.NUNOTA))))
),
RAT AS (
  SELECT B.NUFIN, NULLIF(R.CODNAT, 0) AS CODNAT, NULLIF(R.CODPROJ, 0) AS CODPROJ, R.PERCRATEIO
  FROM BASE B JOIN TGFRAT R ON R.ORIGEM = 'F' AND R.NUFIN = B.NUFIN
  UNION ALL
  SELECT B.NUFIN, NULLIF(R.CODNAT, 0), NULLIF(R.CODPROJ, 0), R.PERCRATEIO
  FROM BASE B JOIN TGFRAT R ON R.ORIGEM = 'E' AND R.NUFIN = B.NUNOTA
  WHERE B.NUNOTA IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM TGFRAT R2 WHERE R2.ORIGEM = 'F' AND R2.NUFIN = B.NUFIN)
),
L AS (
  SELECT B.*, NVL(R.CODNAT, B.CODNAT) AS NAT,
         COALESCE(R.CODPROJ, B.PROJFIN, B.PROJNOTA, B.PROJPED) AS PROJ,
         NVL(R.PERCRATEIO, 100) / 100 AS FRAC
  FROM BASE B LEFT JOIN RAT R ON R.NUFIN = B.NUFIN
)
SELECT NVL(L.PROJ, 0) AS CODPROJ, TO_CHAR(L.DTNEG, 'DD/MM/YYYY') AS DTNEG, TO_CHAR(L.DHBAIXA, 'DD/MM/YYYY') AS DTBAIXA,
       L.VLRDESDOB * L.FRAC AS VALOR, CASE WHEN L.DHBAIXA IS NOT NULL THEN L.VLRBAIXA * L.FRAC ELSE 0 END AS PAGO,
       NAT.AD_CODPACOTE AS CODPACOTE, PAC.GRUPO AS GRUPO
FROM L
LEFT JOIN TGFNAT NAT ON NAT.CODNAT = L.NAT
LEFT JOIN AD_ORCPACOTE PAC ON PAC.CODPACOTE = NAT.AD_CODPACOTE
WHERE L.PROJ IN (${em})`;
  const cols = ["CODPROJ", "DTNEG", "DTBAIXA", "VALOR", "PAGO", "CODPACOTE", "GRUPO"];
  const rows = await selecionar(cols, `FROM (${sql})`, { pageSize: 5000, maxPages: 4 });
  return rows.map(r => ({
    codproj: n(getAny(r, "CODPROJ")), dtneg: s(getAny(r, "DTNEG")), dtbaixa: s(getAny(r, "DTBAIXA")),
    valor: n(getAny(r, "VALOR")), pago: n(getAny(r, "PAGO")), codpacote: s(getAny(r, "CODPACOTE")), grupo: s(getAny(r, "GRUPO")),
  }));
}

/**
 * Pedidos de compra dos projetos com saldo a receber (posição de hoje): o
 * comprometido. (QTDNEG − QTDENTREGUE) × VLRUNIT, projeto do cabeçalho.
 */
export async function pedidosDosProjetos(codprojs: number[]): Promise<{ codproj: number; valor: number }[]> {
  const ps = [...new Set(codprojs.filter(x => Number.isFinite(x) && x > 0))];
  if (!ps.length) return [];
  const rows = await selecionar(
    ["NVL(C.CODPROJ, 0) AS CODPROJ", "SUM((I.QTDNEG - NVL(I.QTDENTREGUE, 0)) * I.VLRUNIT) AS VALOR"],
    `FROM TGFCAB C
     JOIN TGFITE I ON I.NUNOTA = C.NUNOTA
     WHERE C.TIPMOV = 'O' AND C.PENDENTE = 'S' AND C.CODEMP = ${CODEMP}
       AND I.PENDENTE = 'S' AND I.QTDNEG > NVL(I.QTDENTREGUE, 0)
       AND C.CODPROJ IN (${ps.join(", ")})
     GROUP BY C.NUNOTA, C.CODPROJ
     HAVING SUM((I.QTDNEG - NVL(I.QTDENTREGUE, 0)) * I.VLRUNIT) > 0.005`,
    { pageSize: 5000, maxPages: 1 },
  );
  return rows.map(r => ({ codproj: n(getAny(r, "CODPROJ")), valor: n(getAny(r, "VALOR")) }));
}

/** O projeto consome verba (aprovado ou encerrado): só ele tem real a acompanhar. */
export const temReal = (c: Pick<Capex, "status">) => CONSOME_VERBA.includes(c.status);
