// src/services/presencaService.ts
// Consultas do Controle de Presença. As regras (horas, situação de agora,
// agregações) ficam em lib/presenca; aqui só SQL e o mapeamento das linhas.
//
// Bases (ver o cabeçalho de lib/presenca):
//  · AD_APUPONTO       — apuração do ponto (Pontotel). Falta e atraso do dia; a
//                        falta só aparece 1 a 2 dias depois. É a tabela por
//                        trás das views AD_VFALTA e AD_VAPUPONTO.
//  · AD_SESMTATESTADO  — atestados entregues ao SESMT. MAT = CODFUNC em texto.
//                        Conta mesmo antes da validação do RH (VALIDRH = 'N'),
//                        como a tela do RH. O CID nunca sai daqui.
//  · AD_BATPONTO       — batidas, gravadas segundos depois de acontecerem. É o
//                        que torna a visão "Agora" possível. CODFUNC é VARCHAR.
import { obterReg } from "@/lib/obterReg";
import { txt, type ErpRow } from "@/lib/format";
import {
  minutosJornada,
  isoValido,
  type Ocorrencia,
  type PessoaHojeRaw,
  type TipoOcorrencia,
} from "@/lib/presenca";
import { escopoFun, type Sup } from "@/services/absenteismoService";

export const SEM_GERENTE = "(sem gerente)";
export const SEM_CHEFIA = "(sem chefia)";
export const SEM_DEPARTAMENTO = "(sem departamento)";
export const SEM_FUNCAO = "(sem função)";

const numero = (v: unknown) => (v == null || v === "" ? 0 : Number(v));
const textoOu = (v: unknown, padrao: string) => txt(v).trim() || padrao;

/** "YYYY-MM-DD" → TO_DATE. A data é validada antes de encostar na SQL. */
function dataSql(iso: string): string {
  if (!isoValido(iso)) throw new Error(`Data inválida: "${iso}" (esperado AAAA-MM-DD).`);
  return `TO_DATE('${iso}','YYYY-MM-DD')`;
}

/* Cadastro da pessoa: o mesmo em todas as consultas. A chefia é o supervisor
   do cadastro (TFPFUN.USUVPJSUP), o mesmo GESTOR das views AD_VFALTA e
   AD_VAPUPONTO — conferido contra a coluna "Chefia" da tela do RH. */
const COLUNAS_PESSOA = `
  F.NOMEFUNC,
  NVL(C.DESCRCARGO, '${SEM_FUNCAO}')     AS FUNCAO,
  NVL(F.AD_GERENTE, '${SEM_GERENTE}')    AS GERENTE,
  NVL(U.NOMEUSU, '${SEM_CHEFIA}')        AS CHEFIA,
  NVL(DEP.DESCRDEP, '${SEM_DEPARTAMENTO}') AS DEPARTAMENTO,
  F.SITUACAO`;
const JOINS_PESSOA = `
  LEFT JOIN TSIUSU U   ON U.CODUSU     = F.USUVPJSUP
  LEFT JOIN TFPDEP DEP ON DEP.CODDEP   = F.CODDEP
  LEFT JOIN TFPCAR C   ON C.CODCARGO   = F.CODCARGO`;

/** Jornada do dia, do JSON da apuração. */
const colunasJornada = (alias: string) => `
  JSON_VALUE(${alias}.RAWJSON, '$.jornada.inicio_jornada') AS J_INI,
  JSON_VALUE(${alias}.RAWJSON, '$.jornada.fim_jornada')    AS J_FIM,
  JSON_VALUE(${alias}.RAWJSON, '$.jornada.inicio_pausa')   AS J_IP,
  JSON_VALUE(${alias}.RAWJSON, '$.jornada.fim_pausa')      AS J_FP`;

const pessoaDe = (r: ErpRow) => ({
  codfunc: numero(r.CODFUNC),
  nome: txt(r.NOMEFUNC).trim(),
  funcao: textoOu(r.FUNCAO, SEM_FUNCAO),
  gerente: textoOu(r.GERENTE, SEM_GERENTE),
  chefia: textoOu(r.CHEFIA, SEM_CHEFIA),
  departamento: textoOu(r.DEPARTAMENTO, SEM_DEPARTAMENTO),
  situacao: txt(r.SITUACAO),
});

/* ── Até onde a apuração já fechou ───────────────────────────── */

export const sqlUltimasApuracoes = () => `
SELECT TO_CHAR(MAX(CASE WHEN VERBA = '__DIA__' AND TIPORUBRICA = 'FALTA' THEN DTREF END), 'YYYY-MM-DD') AS ULT_FALTA,
       TO_CHAR(MAX(CASE WHEN VERBA = 'delay_time' THEN DTREF END), 'YYYY-MM-DD')                        AS ULT_ATRASO
FROM AD_APUPONTO
WHERE DTREF >= TRUNC(SYSDATE) - 60
  AND (VERBA = 'delay_time' OR (VERBA = '__DIA__' AND TIPORUBRICA = 'FALTA'))`.trim();

export type UltimasApuracoes = { falta: string | null; atraso: string | null };

export async function getUltimasApuracoes(): Promise<UltimasApuracoes> {
  const [r] = (await obterReg(sqlUltimasApuracoes())) as ErpRow[];
  return { falta: txt(r?.ULT_FALTA) || null, atraso: txt(r?.ULT_ATRASO) || null };
}

/* ── Ocorrências do período ──────────────────────────────────── */

/**
 * Faltas, atestados e atrasos de `ini` a `fim` ("YYYY-MM-DD"), uma linha por
 * pessoa × dia × tipo — conferido: a apuração não repete o resumo do dia nem o
 * atraso de uma pessoa no mesmo dia.
 *
 * Atestado é a falta que um atestado do SESMT cobre. O EXISTS só roda nas
 * linhas de falta (o CASE para no atraso antes).
 *
 * Só conta dentro do vínculo: o Pontotel continua lançando FALTA depois do
 * desligamento (dez/2026: 136 dias de 27 demitidos), e isso não é ausência.
 */
export const sqlOcorrencias = (ini: string, fim: string, sup: Sup) => `
SELECT
  TO_CHAR(A.DTREF, 'YYYY-MM-DD') AS DIA,
  A.CODFUNC,${COLUNAS_PESSOA},
  CASE
    WHEN A.VERBA = 'delay_time' THEN 'ATRASO'
    WHEN EXISTS (SELECT 1 FROM AD_SESMTATESTADO S
                  WHERE LTRIM(TRIM(S.MAT), '0') = TO_CHAR(A.CODFUNC)
                    AND NVL(S.EXCLUIDO, 'N') <> 'S'
                    AND A.DTREF BETWEEN TRUNC(S.DTINIAF) AND TRUNC(S.DTFINAFAST)) THEN 'ATESTADO'
    ELSE 'FALTA'
  END AS TIPO,
  CASE WHEN A.VERBA = 'delay_time' THEN A.VALOR END AS MIN_ATRASO,${colunasJornada("A")}
FROM AD_APUPONTO A
  JOIN TFPFUN F ON F.CODFUNC = A.CODFUNC${JOINS_PESSOA}
WHERE A.DTREF >= ${dataSql(ini)}
  AND A.DTREF <  ${dataSql(fim)} + 1
  AND (A.VERBA = 'delay_time' OR (A.VERBA = '__DIA__' AND A.TIPORUBRICA = 'FALTA'))
  AND (F.DTADM IS NULL OR A.DTREF >= TRUNC(F.DTADM))
  AND (F.DTDEM IS NULL OR A.DTREF <= TRUNC(F.DTDEM))${escopoFun("F", sup)}
ORDER BY A.DTREF, A.CODFUNC, A.VERBA`.trim();

export async function getOcorrencias(ini: string, fim: string, sup: Sup): Promise<Ocorrencia[]> {
  const rows = (await obterReg(sqlOcorrencias(ini, fim, sup), { pageSize: 5000, maxPages: 10 })) as ErpRow[];
  return rows.map((r) => {
    const tipo = txt(r.TIPO) as TipoOcorrencia;
    const minutos =
      tipo === "ATRASO"
        ? numero(r.MIN_ATRASO)
        : minutosJornada(txt(r.J_INI) || null, txt(r.J_FIM) || null, txt(r.J_IP) || null, txt(r.J_FP) || null) ?? 0;
    return { dia: txt(r.DIA), ...pessoaDe(r), tipo, minutos };
  });
}

/* ── Agora ───────────────────────────────────────────────────── */

/**
 * Quem está no ponto hoje, com a jornada de referência e as batidas do dia.
 *
 *  · POP   — quem apareceu na apuração nas últimas 6 semanas: é o universo do
 *            ponto. Uns 350 ativos do cadastro não batem ponto (e não podem
 *            aparecer como "sem batida").
 *  · REF   — a jornada do mesmo dia da semana mais recente, só de dias normais
 *            ou de falta (férias e afastamento não têm horário).
 *  · BAT   — batidas de hoje nos relógios em uso (TFPEQP.AD_USADO, o mesmo
 *            filtro do OPE).
 *  · ATEST — atestado do SESMT cobrindo hoje.
 */
export const sqlPresencaHoje = (sup: Sup) => `
WITH POP AS (
  SELECT A.CODFUNC,
         MAX(CASE WHEN A.DTREF = TRUNC(SYSDATE) THEN A.TIPORUBRICA END) AS TIPO_HOJE
  FROM AD_APUPONTO A
  WHERE A.VERBA = '__DIA__'
    AND A.DTREF >= TRUNC(SYSDATE) - 42
    AND A.DTREF <  TRUNC(SYSDATE) + 1
  GROUP BY A.CODFUNC
),
REF AS (
  SELECT CODFUNC, J_INI, J_FIM FROM (
    SELECT A.CODFUNC,${colunasJornada("A")},
           ROW_NUMBER() OVER (PARTITION BY A.CODFUNC ORDER BY A.DTREF DESC) AS RN
    FROM AD_APUPONTO A
    WHERE A.VERBA = '__DIA__'
      AND A.TIPORUBRICA IN ('NORMAL', 'FALTA')
      AND A.DTREF >= TRUNC(SYSDATE) - 42
      AND A.DTREF <  TRUNC(SYSDATE)
      AND TO_CHAR(A.DTREF, 'DY', 'NLS_DATE_LANGUAGE=ENGLISH') = TO_CHAR(SYSDATE, 'DY', 'NLS_DATE_LANGUAGE=ENGLISH')
  ) WHERE RN = 1
),
BAT AS (
  SELECT PON.CODFUNC,
         LISTAGG(TO_CHAR(PON.DHRPONTO, 'HH24:MI'), ',') WITHIN GROUP (ORDER BY PON.DHRPONTO) AS BATIDAS
  FROM AD_BATPONTO PON
    JOIN TFPEQP EQ ON EQ.CODEQP = PON.CODEQP
  WHERE PON.DHRPONTO >= TRUNC(SYSDATE)
    AND EQ.AD_USADO = '1'
  GROUP BY PON.CODFUNC
),
ATEST AS (
  SELECT DISTINCT LTRIM(TRIM(S.MAT), '0') AS MAT
  FROM AD_SESMTATESTADO S
  WHERE NVL(S.EXCLUIDO, 'N') <> 'S'
    AND TRUNC(SYSDATE) BETWEEN TRUNC(S.DTINIAF) AND TRUNC(S.DTFINAFAST)
)
SELECT
  F.CODFUNC,${COLUNAS_PESSOA},
  P.TIPO_HOJE,
  R.J_INI,
  R.J_FIM,
  B.BATIDAS,
  CASE WHEN ATS.MAT IS NULL THEN 'N' ELSE 'S' END AS ATESTADO
FROM POP P
  JOIN TFPFUN F ON F.CODFUNC = P.CODFUNC${JOINS_PESSOA}
  LEFT JOIN REF R     ON R.CODFUNC = P.CODFUNC
  LEFT JOIN BAT B     ON B.CODFUNC = TO_CHAR(P.CODFUNC)
  LEFT JOIN ATEST ATS ON ATS.MAT   = TO_CHAR(P.CODFUNC)
WHERE TRUNC(F.DTADM) <= TRUNC(SYSDATE)
  AND (F.DTDEM IS NULL OR TRUNC(F.DTDEM) >= TRUNC(SYSDATE))${escopoFun("F", sup)}
ORDER BY F.NOMEFUNC`.trim();

/* O relógio é o do banco, não o do navegador: "sem batida há 40 min" não pode
   depender do relógio da máquina de quem olha. FERIADO é a função do Sankhya
   que o calendário do painel já usa; se ela falhar nesta base, segue sem. */
const SQL_RELOGIO_FERIADO = `SELECT TO_CHAR(SYSDATE, 'YYYY-MM-DD"T"HH24:MI:SS') AS AGORA, FERIADO(TRUNC(SYSDATE), 0) AS FERIADO FROM DUAL`;
const SQL_RELOGIO = `SELECT TO_CHAR(SYSDATE, 'YYYY-MM-DD"T"HH24:MI:SS') AS AGORA FROM DUAL`;

async function relogio(): Promise<{ agora: string; feriado: boolean }> {
  try {
    const [r] = (await obterReg(SQL_RELOGIO_FERIADO)) as ErpRow[];
    return { agora: txt(r?.AGORA), feriado: numero(r?.FERIADO) === 1 };
  } catch {
    const [r] = (await obterReg(SQL_RELOGIO)) as ErpRow[];
    return { agora: txt(r?.AGORA), feriado: false };
  }
}

export type PresencaHoje = {
  /** Data e hora do banco, "YYYY-MM-DDTHH:MM:SS". */
  agora: string;
  feriado: boolean;
  pessoas: PessoaHojeRaw[];
};

export async function getPresencaHoje(sup: Sup): Promise<PresencaHoje> {
  const [rel, rows] = await Promise.all([
    relogio(),
    obterReg(sqlPresencaHoje(sup), { pageSize: 5000, maxPages: 2 }) as Promise<ErpRow[]>,
  ]);
  return {
    ...rel,
    pessoas: rows.map((r) => ({
      ...pessoaDe(r),
      tipoHoje: txt(r.TIPO_HOJE) || null,
      jornadaIni: txt(r.J_INI) || null,
      jornadaFim: txt(r.J_FIM) || null,
      batidas: txt(r.BATIDAS).split(",").map((s) => s.trim()).filter(Boolean),
      atestado: txt(r.ATESTADO) === "S",
    })),
  };
}
