// src/services/faltasKanbanService.ts
// Lista de Faltas Kanban: itens kanban ativos que já faltam hoje, em duas abas.
//
//  · FALTANTES — sem estoque (ESTOQUE <= 0);
//  · CRITICOS  — tem estoque, mas menos do que a produção já requisitou
//                (ESTOQUE < EMPENHO).
//
// A regra das abas mora só no CASE `ABA` da consulta. A consulta de origem (a do
// PCM) juntava os dois casos em "FALTAS" e chamava de "CRITICOS" o item abaixo do
// mínimo ou do ponto de pedido que ainda cobre o empenho; esse não entra aqui.
// O resto (fontes, mínimo, ponto de pedido, sugestão, custo) é igual ao de lá.
//
// Rótulos com acento ficam na tela: a consulta devolve só códigos ASCII.
import { obterReg } from "@/lib/obterReg";

const SQL_FALTAS_KANBAN = `
WITH EST AS (
  SELECT CODPROD, MAX(SALDO_ATUAL) AS QTD
    FROM V_PLAN_POSICAO_ESTOQUE
   GROUP BY CODPROD
), GIR AS (
  SELECT CODPROD, MAX(GIRO) KEEP (DENSE_RANK LAST ORDER BY DTREF) AS GIRO
    FROM CND_TF_GIRO_DIARIO
   GROUP BY CODPROD
), EMP AS (          /* requisicao da producao ainda nao entregue */
  SELECT ITE.CODPROD, SUM(ITE.QTDNEG - ITE.QTDENTREGUE) AS QTD
    FROM TGFCAB CAB
    JOIN TGFITE ITE ON ITE.NUNOTA = CAB.NUNOTA
   WHERE ITE.PENDENTE = 'S'
     AND CAB.CODTIPOPER IN (400, 401, 403, 450, 451, 452)
     AND CAB.STATUSNOTA = 'L'
     AND NOT EXISTS (SELECT 1 FROM TPRIPROC PX
                      WHERE PX.IDIPROC = CAB.IDIPROC AND PX.STATUSPROC = 'S')
   GROUP BY ITE.CODPROD
), PED AS (          /* pedido liberado */
  SELECT CODPROD, SUM(QTD_PENDENTE) AS QTD, MIN(DT_PREV_CHEGADA) AS PREV
    FROM V_PLAN_PEDIDOS_PENDENTES
   GROUP BY CODPROD
), APR AS (          /* pedido em aprovacao (reprovado fica fora) */
  SELECT III.CODPROD,
         NVL(SUM(III.QTDNEG), 0) - NVL(SUM(III.QTDENTREGUE), 0) AS QTD,
         MIN(PEDI.DTPREVENT) AS PREV
    FROM TGFCAB PEDI
    JOIN TGFITE III ON III.NUNOTA = PEDI.NUNOTA
   WHERE PEDI.TIPMOV = 'O' AND PEDI.STATUSNOTA IN ('A', 'P') AND PEDI.CODTIPOPER <> 4
     AND III.PENDENTE = 'S'
     AND NOT EXISTS (SELECT 1 FROM TSILIB L
                      WHERE L.NUCHAVE = PEDI.NUNOTA AND NVL(L.REPROVADO, 'N') = 'S')
   GROUP BY III.CODPROD
  HAVING NVL(SUM(III.QTDNEG), 0) - NVL(SUM(III.QTDENTREGUE), 0) > 0
), SC AS (           /* solicitacao de compra ainda nao decidida */
  SELECT DISTINCT ITE.CODPROD
    FROM AD_SOLICITACOMPRAITE ITE
    JOIN AD_SOLICITACOMPRA SOL ON SOL.CODSOLICITACAO = ITE.CODSOLICITACAO
   WHERE NVL(SOL.APROVADO, 'N') = 'N' AND NVL(SOL.CANCELADO, 'N') = 'N'
), BASE AS (         /* uma linha por item kanban ativo */
  SELECT PRO.CODPROD, PRO.DESCRPROD, PRO.CODVOL, GRU.DESCRGRUPOPROD,
         PRO.CODPARCFORN, PAR.NOMEPARC AS FORNECEDOR, USU.NOMEUSU AS PLANEJADOR,
         NVL(EST.QTD, 0) AS ESTOQUE,
         NVL(EMP.QTD, 0) AS EMPENHO,
         CASE WHEN UPPER(TRIM(PRO.AD_EMPENHO)) = 'S' THEN 0 ELSE NVL(EMP.QTD, 0) END AS EMP_CALC,
         ROUND(NVL(GIR.GIRO, 0) * 30 / 22, 4) AS GIRO_DIA,      /* consumo por dia util */
         NVL(PED.QTD, 0) + NVL(APR.QTD, 0) AS PEDIDO,
         NVL(APR.QTD, 0) AS EM_APROVACAO,
         LEAST(NVL(PED.PREV, APR.PREV), NVL(APR.PREV, PED.PREV)) AS CHEGA_EM,
         CASE WHEN SC.CODPROD IS NULL THEN 'N' ELSE 'S' END AS SC_ABERTA,
         NVL(PRO.ESTMIN, 0) AS ESTMIN, NVL(PRO.ESTMAX, 0) AS ESTMAX,
         CASE WHEN NVL(PRO.LEADTIME, 0) > 0 THEN PRO.LEADTIME ELSE 30 END AS LEAD,
         CASE WHEN NVL(PRO.AD_DIASEG, 0) > 0 THEN PRO.AD_DIASEG ELSE 15 END AS DIASEG
    FROM TGFPRO PRO
    LEFT JOIN TGFGRU GRU ON GRU.CODGRUPOPROD = PRO.CODGRUPOPROD
    LEFT JOIN TGFPAR PAR ON PAR.CODPARC = PRO.CODPARCFORN
    LEFT JOIN TSIUSU USU ON USU.CODUSU = PAR.AD_CODUSUPLA
    LEFT JOIN EST ON EST.CODPROD = PRO.CODPROD
    LEFT JOIN GIR ON GIR.CODPROD = PRO.CODPROD
    LEFT JOIN EMP ON EMP.CODPROD = PRO.CODPROD
    LEFT JOIN PED ON PED.CODPROD = PRO.CODPROD
    LEFT JOIN APR ON APR.CODPROD = PRO.CODPROD
    LEFT JOIN SC  ON SC.CODPROD  = PRO.CODPROD
   WHERE PRO.ATIVO = 'S'
     AND PRO.AD_KAMBAM = 'S'
     AND NVL(UPPER(TRIM(PRO.AD_TIPODEMANDA)), 'R') NOT IN ('E', 'A')
), MINIMO AS (       /* ESTMIN manda, salvo se cobrir mais de 3 anos de consumo */
  SELECT B.*,
         CASE WHEN B.ESTMIN > 0 AND (B.GIRO_DIA <= 0 OR ROUND(B.ESTMIN / B.GIRO_DIA) <= 1095)
              THEN 'CADASTRO'
              WHEN B.GIRO_DIA > 0 THEN 'FORMULA'
              ELSE 'NENHUM' END AS FONTE_MINIMO
    FROM BASE B
), GAT AS (
  SELECT M.*,
         CASE M.FONTE_MINIMO WHEN 'CADASTRO' THEN M.ESTMIN
                             WHEN 'FORMULA'  THEN M.GIRO_DIA * M.DIASEG ELSE 0 END AS MINIMO,
         CASE M.FONTE_MINIMO WHEN 'CADASTRO' THEN M.ESTMIN + M.GIRO_DIA * M.LEAD
                             WHEN 'FORMULA'  THEN M.GIRO_DIA * (M.DIASEG + M.LEAD) ELSE 0 END AS PONTO_PEDIDO
    FROM MINIMO M
), CALC AS (
  SELECT G.*,
         G.ESTOQUE + G.PEDIDO - G.EMP_CALC AS DISPONIVEL,
         CASE WHEN G.FONTE_MINIMO = 'CADASTRO' AND G.ESTMAX > G.ESTMIN
              THEN G.ESTMAX ELSE G.PONTO_PEDIDO END AS MAXIMO,
         CASE WHEN G.ESTOQUE <= 0 THEN 'FALTANTES'
              WHEN G.ESTOQUE < G.EMPENHO THEN 'CRITICOS'
         END AS ABA
    FROM GAT G
), FIM AS (
  SELECT C.*,
         CASE WHEN C.FONTE_MINIMO = 'NENHUM' OR C.DISPONIVEL >= C.PONTO_PEDIDO
                   OR C.MAXIMO <= C.DISPONIVEL THEN 0
              WHEN UPPER(TRIM(C.CODVOL)) IN ('KG','G','GR','TON','T','MT','M','CM','MM',
                                             'M2','M3','LT','L','ML','H','HR')
              THEN ROUND(C.MAXIMO - C.DISPONIVEL, 4)
              ELSE CEIL(C.MAXIMO - C.DISPONIVEL - 0.000000001) END AS SUGESTAO,
         NVL(SNK_GET_CUSTO('MEDIOSEMICMS', 1, C.CODPROD, 0, ' ', SYSDATE), 0) AS CUSTO_UNIT
    FROM CALC C
   WHERE C.ABA IS NOT NULL
)
SELECT F.ABA,
       F.CODPROD, F.DESCRPROD, F.CODVOL, F.DESCRGRUPOPROD,
       F.CODPARCFORN, F.FORNECEDOR, F.PLANEJADOR,
       F.ESTOQUE, F.EMPENHO,
       GREATEST(F.EMPENHO - F.ESTOQUE, 0) AS DESCOBERTO,
       ROUND(F.MINIMO, 4) AS MINIMO,
       ROUND(F.PONTO_PEDIDO, 4) AS PONTO_PEDIDO,
       ROUND(F.MAXIMO, 4) AS MAXIMO,
       F.FONTE_MINIMO,
       F.GIRO_DIA,
       CASE WHEN F.GIRO_DIA > 0 THEN ROUND(F.ESTOQUE / F.GIRO_DIA, 1) END AS DIAS_COBERTURA,
       F.PEDIDO, F.EM_APROVACAO,
       CASE WHEN F.PEDIDO > 0 THEN TO_CHAR(F.CHEGA_EM, 'DD/MM/YYYY') END AS CHEGA_EM,
       CASE WHEN F.PEDIDO <= 0 THEN 'SEM_PEDIDO'
            WHEN F.CHEGA_EM IS NULL OR F.CHEGA_EM < TRUNC(SYSDATE) THEN 'ATRASADO'
            ELSE 'NO_PRAZO' END AS COMPRA,
       F.SC_ABERTA,
       F.SUGESTAO,
       ROUND(F.CUSTO_UNIT, 4) AS CUSTO_UNIT,
       ROUND(F.SUGESTAO * F.CUSTO_UNIT, 2) AS VALOR_A_REPOR
  FROM FIM F
 ORDER BY F.ABA DESC,
          GREATEST(F.EMPENHO - F.ESTOQUE, 0) DESC,
          F.GIRO_DIA DESC, F.CODPROD
`;

export type AbaKanban = "FALTANTES" | "CRITICOS";
export type CompraKanban = "SEM_PEDIDO" | "ATRASADO" | "NO_PRAZO";

/** Uma linha = um item kanban. Quantidades na unidade do produto (`codvol`). */
export type FaltaKanbanRow = {
  aba: AbaKanban;
  codprod: number;
  descrprod: string;
  codvol: string;
  grupo: string;
  codparcforn: number;
  fornecedor: string;
  planejador: string;
  estoque: number;
  /** Requisitado pela produção e ainda não entregue. */
  empenho: number;
  /** Requisitado que o estoque não cobre. */
  descoberto: number;
  minimo: number;
  ponto_pedido: number;
  maximo: number;
  fonte_minimo: string;
  /** Consumo por dia útil. */
  giro_dia: number;
  /** `null` quando o item não tem giro. */
  dias_cobertura: number | null;
  /** Liberado + em aprovação. */
  pedido: number;
  em_aprovacao: number;
  /** DD/MM/YYYY; vazio sem pedido ou sem data prometida. */
  chega_em: string;
  /** Pedido sem data prometida conta como ATRASADO. */
  compra: CompraKanban;
  sc_aberta: boolean;
  sugestao: number;
  custo_unit: number;
  valor_a_repor: number;
};

const n = (v: unknown) => Number(v ?? 0) || 0;
const s = (v: unknown) => (v == null ? "" : String(v).trim());

function mapRow(r: Record<string, unknown>): FaltaKanbanRow {
  return {
    aba: s(r.ABA) as AbaKanban,
    codprod: n(r.CODPROD),
    descrprod: s(r.DESCRPROD),
    codvol: s(r.CODVOL),
    grupo: s(r.DESCRGRUPOPROD),
    codparcforn: n(r.CODPARCFORN),
    fornecedor: s(r.FORNECEDOR),
    planejador: s(r.PLANEJADOR),
    estoque: n(r.ESTOQUE),
    empenho: n(r.EMPENHO),
    descoberto: n(r.DESCOBERTO),
    minimo: n(r.MINIMO),
    ponto_pedido: n(r.PONTO_PEDIDO),
    maximo: n(r.MAXIMO),
    fonte_minimo: s(r.FONTE_MINIMO),
    giro_dia: n(r.GIRO_DIA),
    dias_cobertura: r.DIAS_COBERTURA == null || r.DIAS_COBERTURA === "" ? null : n(r.DIAS_COBERTURA),
    pedido: n(r.PEDIDO),
    em_aprovacao: n(r.EM_APROVACAO),
    chega_em: s(r.CHEGA_EM),
    compra: s(r.COMPRA) as CompraKanban,
    sc_aberta: s(r.SC_ABERTA) === "S",
    sugestao: n(r.SUGESTAO),
    custo_unit: n(r.CUSTO_UNIT),
    valor_a_repor: n(r.VALOR_A_REPOR),
  };
}

/** Posição de agora, da empresa toda: as duas abas numa consulta só. */
export async function getFaltasKanban(): Promise<FaltaKanbanRow[]> {
  const rows = await obterReg(SQL_FALTAS_KANBAN);
  return rows.map(mapRow);
}
