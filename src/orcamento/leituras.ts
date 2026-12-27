// src/orcamento/leituras.ts
// Leituras da página "Meu orçamento". As que vêm da diretoria são cópias de
// painel-diretoria/src/services (orcamentoService, acompanhamentoService,
// comprometidoService, acaoService): mesmas tabelas, mesmos filtros.
import { CODEMP, getAny, n, nOuNull, primeiroDia, s, selecionar } from "./consulta";
import type {
  Acao, CentroDoGestor, Comportamento, FonteReal, GrupoPacote, HorasPlanta, MetasVersao, Natureza, Pacote,
  PedidoAberto, Planta, StatusAcao, StatusVersao, TipoPlanta, TipoVersao, Versao, Vetor12,
} from "./tipos";
import { CONSUMO_DO_PACOTE } from "./tipos";

const MESES = Array.from({ length: 12 }, (_, i) => `V${String(i + 1).padStart(2, "0")}`);
const vetor = (o: Record<string, unknown>): Vetor12 => MESES.map(c => n(getAny(o, c)));

export async function listarVersoes(): Promise<Versao[]> {
  const rows = await selecionar(["CODVERSAO", "ANO", "DESCRICAO", "TIPO", "STATUS"], "FROM AD_ORCVERSAO ORDER BY ANO DESC, CODVERSAO");
  return rows.map(r => ({
    codversao: n(getAny(r, "CODVERSAO")),
    ano: n(getAny(r, "ANO")),
    descricao: s(getAny(r, "DESCRICAO")),
    tipo: (s(getAny(r, "TIPO")) || "M") as TipoVersao,
    status: (s(getAny(r, "STATUS")) || "R") as StatusVersao,
  }));
}

export async function listarPacotes(): Promise<Pacote[]> {
  const rows = await selecionar(
    ["CODPACOTE", "DESCRICAO", "GRUPO", "COMPORT", "FONTEREAL", "CONTASCTB", "ORDEM"],
    "FROM AD_ORCPACOTE WHERE NVL(ATIVO, 'S') = 'S' ORDER BY ORDEM, CODPACOTE",
  );
  return rows.map(r => ({
    codigo: s(getAny(r, "CODPACOTE")),
    descricao: s(getAny(r, "DESCRICAO")),
    grupo: (s(getAny(r, "GRUPO")) || "OVERHEAD") as GrupoPacote,
    comport: (s(getAny(r, "COMPORT")) || "F") as Comportamento,
    fonteReal: (s(getAny(r, "FONTEREAL")) || "F") as FonteReal,
    contasCtb: s(getAny(r, "CONTASCTB")).split(/[,;\s]+/).filter(Boolean),
    ordem: n(getAny(r, "ORDEM")),
  }));
}

/** Só as naturezas já classificadas em pacote: são as que entram no orçamento. */
export async function listarNaturezas(): Promise<Natureza[]> {
  const rows = await selecionar(["CODNAT", "DESCRNAT", "AD_CODPACOTE"], "FROM TGFNAT WHERE AD_CODPACOTE IS NOT NULL ORDER BY DESCRNAT");
  return rows.map(r => ({ codnat: n(getAny(r, "CODNAT")), descricao: s(getAny(r, "DESCRNAT")), codpacote: s(getAny(r, "AD_CODPACOTE")) }));
}

const TIPOS_PLANTA: readonly TipoPlanta[] = ["G", "F", "C", "S"];
const tipoPlanta = (v: unknown): TipoPlanta => {
  const t = s(v).toUpperCase() as TipoPlanta;
  return TIPOS_PLANTA.includes(t) ? t : "";
};

export async function listarPlantas(): Promise<Planta[]> {
  const rows = await selecionar(["CODPLP", "NOME", "AD_TIPOCENTRO"], `FROM TPRPLP WHERE CODEMP = ${CODEMP} ORDER BY CODPLP`);
  return rows.map(r => ({ codplp: n(getAny(r, "CODPLP")), nome: s(getAny(r, "NOME")), tipo: tipoPlanta(getAny(r, "AD_TIPOCENTRO")) }));
}

/**
 * Os centros de resultado de que o usuário é o responsável: o campo nativo
 * "Usuário Responsável" do centro (TSICUS.CODUSURESP), o mesmo que a
 * diretoria usa no Orçamento por área. A planta é a da área do centro
 * (AD_AREA.CODPLP) e, na falta dela, TSICUS.AD_CODPLP — a regra da diretoria.
 */
export async function centrosDoGestor(codusu: number): Promise<CentroDoGestor[]> {
  const cols = ["C.CODCENCUS AS CODCENCUS", "C.DESCRCENCUS AS DESCRCENCUS", "C.ATIVO AS ATIVO",
    "P.CODPLP AS CODPLP", "P.NOME AS PLANTA", "P.AD_TIPOCENTRO AS TIPOPLANTA"];
  const filtro = `WHERE C.CODUSURESP = ${Number(codusu)} ORDER BY C.DESCRCENCUS`;
  let rows: Record<string, unknown>[];
  try {
    rows = await selecionar(cols, `FROM TSICUS C LEFT JOIN AD_AREA A ON A.CODAREA = C.AD_CODAREA LEFT JOIN TPRPLP P ON P.CODPLP = NVL(A.CODPLP, C.AD_CODPLP) ${filtro}`);
  } catch {
    rows = await selecionar(cols, `FROM TSICUS C LEFT JOIN TPRPLP P ON P.CODPLP = C.AD_CODPLP ${filtro}`);
  }
  return rows.map(r => {
    const codplp = nOuNull(getAny(r, "CODPLP"));
    return {
      codcencus: n(getAny(r, "CODCENCUS")),
      descricao: s(getAny(r, "DESCRCENCUS")),
      ativo: s(getAny(r, "ATIVO")) !== "N",
      planta: codplp ? { codplp, nome: s(getAny(r, "PLANTA")), tipo: tipoPlanta(getAny(r, "TIPOPLANTA")) } : null,
    };
  });
}

/** Envelopes (por pacote) e metas das áreas (centro × natureza) da versão. */
export async function metasDaVersao(codversao: number): Promise<MetasVersao> {
  const cv = Number(codversao);
  const [e, v] = await Promise.all([
    selecionar(["CODPACOTE", ...MESES], `FROM AD_ORCENVELOPE WHERE CODVERSAO = ${cv} AND CODPLP IS NULL`),
    selecionar(["CODCENCUS", "CODNAT", ...MESES], `FROM AD_ORCVALOR WHERE CODVERSAO = ${cv}`, { pageSize: 5000, maxPages: 4 }),
  ]);
  return {
    envelopes: e.map(r => ({ codpacote: s(getAny(r, "CODPACOTE")), valores: vetor(r) })),
    valores: v.map(r => ({ codcencus: n(getAny(r, "CODCENCUS")), codnat: n(getAny(r, "CODNAT")), valores: vetor(r) })),
  };
}

/**
 * Centro antigo → centro novo, pelo TSICUS.AD_CODCENCUSORI do antigo (a troca
 * do plano de centros de 2026). `null` quando o campo não existe ou a leitura
 * falhou: a página compara sem consolidar e diz isso.
 */
export async function mapaCentrosAntigos(): Promise<Map<number, number> | null> {
  try {
    const rows = await selecionar(
      ["CODCENCUS", "AD_CODCENCUSORI"],
      "FROM TSICUS WHERE NVL(AD_CODCENCUSORI, 0) <> 0 AND AD_CODCENCUSORI <> CODCENCUS",
      { pageSize: 2000, maxPages: 1 },
    );
    return new Map(rows.map(r => [n(getAny(r, "CODCENCUS")), n(getAny(r, "AD_CODCENCUSORI"))]));
  } catch {
    return null;
  }
}

/**
 * Pedidos de compra com saldo a receber (TIPMOV = 'O', pendentes) dos centros
 * pedidos, com natureza em pacote. Saldo = (pedida − entregue) × preço
 * unitário. É a posição de hoje, não de um mês.
 */
export async function pedidosEmAberto(centros: number[]): Promise<PedidoAberto[]> {
  const crs = [...new Set(centros.filter(c => Number.isFinite(c) && c > 0))];
  if (!crs.length) return [];
  const rows = await selecionar(
    [
      "C.NUNOTA AS NUNOTA", "C.NUMNOTA AS NUMNOTA", "TO_CHAR(C.DTNEG, 'DD/MM/YYYY') AS DTNEG", "P.NOMEPARC AS NOMEPARC",
      "NVL(C.CODCENCUS, 0) AS CODCENCUS", "C.CODNAT AS CODNAT", "N.DESCRNAT AS DESCRNAT", "N.AD_CODPACOTE AS CODPACOTE",
      "SUM((I.QTDNEG - NVL(I.QTDENTREGUE, 0)) * I.VLRUNIT) AS VALOR",
    ],
    `FROM TGFCAB C
     JOIN TGFITE I ON I.NUNOTA = C.NUNOTA
     JOIN TGFNAT N ON N.CODNAT = C.CODNAT
     LEFT JOIN TGFPAR P ON P.CODPARC = C.CODPARC
     WHERE C.TIPMOV = 'O' AND C.PENDENTE = 'S' AND C.CODEMP = ${CODEMP}
       AND I.PENDENTE = 'S' AND I.QTDNEG > NVL(I.QTDENTREGUE, 0)
       AND N.AD_CODPACOTE IS NOT NULL
       AND C.CODCENCUS IN (${crs.join(", ")})
     GROUP BY C.NUNOTA, C.NUMNOTA, C.DTNEG, P.NOMEPARC, C.CODCENCUS, C.CODNAT, N.DESCRNAT, N.AD_CODPACOTE`,
    { pageSize: 5000, maxPages: 2 },
  );
  return rows.map(r => ({
    nunota: n(getAny(r, "NUNOTA")), numnota: n(getAny(r, "NUMNOTA")), dtneg: s(getAny(r, "DTNEG")),
    parceiro: s(getAny(r, "NOMEPARC")), codcencus: n(getAny(r, "CODCENCUS")), codnat: n(getAny(r, "CODNAT")),
    descrnat: s(getAny(r, "DESCRNAT")), codpacote: s(getAny(r, "CODPACOTE")), valor: n(getAny(r, "VALOR")),
  }));
}

/**
 * O pedido entra no orçamento da área: pacote que lê o financeiro (F ou P) ou
 * o contábil (C: o serviço pedido vira lançamento quando chega a nota), fora
 * do grupo FORA. Material para o estoque (fonte E, e o EPI, lido pela entrega:
 * CONSUMO_DO_PACOTE) só vira gasto quando consumido. Cópia da diretoria.
 */
export function contaNoComprometido(p: PedidoAberto, pacotes: Pacote[]): boolean {
  const pc = pacotes.find(x => x.codigo === p.codpacote);
  const lePedido = pc && (pc.fonteReal === "F" || pc.fonteReal === "P" || (pc.fonteReal === "C" && !CONSUMO_DO_PACOTE[pc.codigo]));
  return !!pc && !!lePedido && pc.grupo !== "FORA" && p.valor > 0.005;
}

/**
 * Ações em aberto (planejadas ou em execução) do responsável no ano, da
 * AD_ACAO da diretoria. `null` quando a tabela não pôde ser lida.
 */
export async function acoesDoResponsavel(ano: number, codusu: number): Promise<Acao[] | null> {
  try {
    const rows = await selecionar(
      ["NUACAO", "TITULO", "MESINI", "MESFIM", "HORAS", "SAVING", "CUSTOEXTRA", "SAVINGDMC", "STATUS", "TO_CHAR(DTPRAZO, 'DD/MM/YYYY') AS DTPRAZO"],
      `FROM AD_ACAO WHERE ANO = ${Number(ano)} AND CODUSURESP = ${Number(codusu)} AND STATUS IN ('P', 'E') ORDER BY MESINI, NUACAO`,
    );
    return rows.map(r => ({
      nuacao: n(getAny(r, "NUACAO")), titulo: s(getAny(r, "TITULO")),
      mesIni: n(getAny(r, "MESINI")) || 1, mesFim: n(getAny(r, "MESFIM")) || 12,
      horas: n(getAny(r, "HORAS")), saving: n(getAny(r, "SAVING")), custoExtra: n(getAny(r, "CUSTOEXTRA")),
      savingDmc: n(getAny(r, "SAVINGDMC")), status: (s(getAny(r, "STATUS")) || "P") as StatusAcao, dtPrazo: s(getAny(r, "DTPRAZO")),
    }));
  } catch {
    return null;
  }
}

/**
 * Setores que são fábrica interna (TSIUSU.CODGRUPO → CODPLP), copiado de
 * painel-diretoria/src/lib/orcamento/avancoFabricas.ts: a atividade apontada
 * por eles é hora da fábrica interna; as demais, do galpão do modelo.
 */
const SETOR_DA_FABRICA: Readonly<Record<number, number>> = {
  27: 8,  // MARCENARIA (PRÉ)      → GALPAO MARCENARIA
  28: 8,  // MARCENARIA (MONTAGEM) → GALPAO MARCENARIA
  31: 5,  // COMPONENTES           → GALPAO COMPONENTE
  30: 9,  // ELÉTRICA (CHICOTES)   → GALPAO CHICOTE
  34: 10, // CAPOTARIA             → GALPAO CAPOTARIA
};
const SQL_PLANTA_DA_HORA = `CASE U.CODGRUPO ${Object.entries(SETOR_DA_FABRICA).map(([g, p]) => `WHEN ${Number(g)} THEN ${Number(p)}`).join(" ")} ELSE NVL(G.AD_CODPLP, 0) END`;

/**
 * Horas apontadas (AD_APOAVANCO, sem retrabalho) por planta e mês, de
 * janeiro até o fim do mês `ate`: as mesmas atividades que a diretoria usa no
 * TLC. A hora vai para a fábrica interna do setor que apontou ou, nos demais
 * setores, para a planta do modelo do barco (TGFGRU.AD_CODPLP).
 */
export async function horasPorPlanta(ano: number, ate: number): Promise<HorasPlanta[]> {
  if (ate < 1) return [];
  const fim = ate >= 12 ? { ano: ano + 1, mes: 1 } : { ano, mes: ate + 1 };
  const rows = await selecionar(
    ["EXTRACT(MONTH FROM APO.DATA) AS MES", `${SQL_PLANTA_DA_HORA} AS CODPLP`, "SUM(COMP.QTD) / 60 AS HORAS"],
    `FROM AD_APOAVANCO APO
     JOIN AD_COMPONENTECRONO COMP ON COMP.SEQ = APO.SEQ AND COMP.CODUSU = APO.CODUSU AND COMP.CODPRODSP = APO.CODPRODSP
     JOIN AD_CRONOGRAMA CRO ON CRO.SEQ = APO.SEQ
     JOIN TSIUSU U ON U.CODUSU = APO.CODUSU
     JOIN TCSPRJ PRJ ON PRJ.CODPROJ = CRO.CODPROJ
     JOIN TCSPRJ PAI ON PAI.CODPROJ = PRJ.CODPROJPAI
     LEFT JOIN TGFGRU G ON G.CODGRUPOPROD = PAI.AD_CODGRUPOPROD
     WHERE APO.DATA >= ${primeiroDia({ ano, mes: 1 })} AND APO.DATA < ${primeiroDia(fim)}
       AND COMP.RETRABALHO IS NULL
     GROUP BY EXTRACT(MONTH FROM APO.DATA), ${SQL_PLANTA_DA_HORA}`,
    { pageSize: 2000, maxPages: 1 },
  );
  return rows.map(r => ({ mes: n(getAny(r, "MES")), codplp: n(getAny(r, "CODPLP")), horas: n(getAny(r, "HORAS")) }));
}
