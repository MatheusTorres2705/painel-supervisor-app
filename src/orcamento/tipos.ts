// src/orcamento/tipos.ts
// Tipos do orçamento, copiados do painel-diretoria (lib/orcamento/premissas.ts,
// lib/orcamento/modelo.ts e services/orcamentoService.ts). Só o que a página
// "Meu orçamento" usa.

/** Um valor por mês, de janeiro (0) a dezembro (11). */
export type Vetor12 = number[];

export type GrupoPacote = "LABOR" | "OVERHEAD" | "DA" | "SGA" | "FORA";

export const GRUPOS: { grupo: GrupoPacote; rotulo: string }[] = [
  { grupo: "LABOR", rotulo: "Labor" },
  { grupo: "OVERHEAD", rotulo: "Overhead" },
  { grupo: "DA", rotulo: "D&A" },
  { grupo: "SGA", rotulo: "SG&A" },
];

/** F = fixo no mês · V = proporcional ao HH · R = proporcional ao faturamento. */
export type Comportamento = "F" | "V" | "R";

/**
 * F = TGFFIN por competência · C = TCBLAN (D&A e, desde a troca, o Overhead) ·
 * E = baixas de estoque a custo médio · P = eventos da folha (TFPFOL), pela
 * natureza de cada evento.
 */
export type FonteReal = "F" | "C" | "E" | "P";

/**
 * Consumo de estoque que entra num pacote CONTÁBIL no lugar de uma conta.
 * CÓPIA de painel-diretoria (lib/orcamento/premissas.ts).
 *
 * EPI (decisão de 26/12/2026): a conta 5.3.1.05.010 é o consumo do estoque
 * contabilizado sem centro. A entrega ao funcionário (TOP 1706) é o mesmo
 * consumo, com quem recebeu: o centro é o do departamento ATUAL do funcionário
 * (TFPFUN.CODDEP → TFPDEP.CODCENCUS), a regra da folha. O cadastro do pacote
 * NÃO leva a 5.3.1.05.010, senão o consumo entraria duas vezes.
 */
export const CONSUMO_DO_PACOTE: Readonly<Record<string, { tops: readonly number[]; descricao: string }>> = {
  EPI: { tops: [1706], descricao: "entrega de EPI ao funcionário (TOP 1706)" },
};

/**
 * Centro que recebe o lançamento contábil SEM centro de um pacote (decisão de
 * 26/12/2026): o material predial é lançado sem centro e quem cuida dele é
 * Infraestrutura/Manutenção. CÓPIA de painel-diretoria.
 */
export const CENTRO_DO_SEM_CENTRO: Readonly<Record<string, number>> = {
  PREDIAL: 2020107,
};

/**
 * A natureza que leva o realizado de um pacote CONTÁBIL e a meta dele (decisão
 * de 28/12/2026): a da principal conta contábil do pacote. O TCBLAN não tem
 * natureza, então o real do pacote inteiro cai numa linha só, e a meta tem de
 * estar nessa mesma natureza. Fixa, para uma natureza nova no pacote não mudar
 * a linha do real. Na tela a linha leva o nome do pacote. CÓPIA de painel-diretoria.
 */
export const NATUREZA_DO_PACOTE_CONTABIL: Readonly<Record<string, number>> = {
  MANUTENCAO: 70202,      // peças p/ máquinas (5.3.1.05.009)
  ENERGIA: 20502,         // energia elétrica (5.3.1.07.002)
  CONTRATOS_APOIO: 21001, // instalação nas embarcações (5.3.1.06.006)
  PREDIAL: 70201,         // materiais de manutenção predial (5.3.1.05.011)
  MOVIMENTACAO: 21101,    // locação de máquinas e equipamentos (5.3.1.05.001)
  TI_SERVICOS: 20901,     // licença de software (5.3.1.05.004)
  RESIDUOS: 21023,        // coleta de resíduos (5.3.1.06.001)
  COMBUSTIVEL: 70213,     // combustíveis e lubrificantes (5.3.1.08.001)
  EPI: 70204,             // EPI (entrega TOP 1706)
  MAT_ADM: 21303,         // bens de pequeno valor (5.3.1.05.002)
};

/** A natureza do realizado de um pacote contábil: a fixa, se continua no pacote; senão a primeira por nome. */
export function naturezaDoContabil<N extends { codnat: number; codpacote: string }>(codpacote: string, naturezas: readonly N[]): N | undefined {
  const fixa = NATUREZA_DO_PACOTE_CONTABIL[codpacote];
  return naturezas.find(x => x.codpacote === codpacote && x.codnat === fixa) ?? naturezas.find(x => x.codpacote === codpacote);
}

/** O nome da linha: num pacote contábil, a natureza que leva o real aparece com o nome do pacote, como o D&A. */
export function nomeDaLinhaContabil<N extends { codnat: number; codpacote: string }>(
  p: Pick<Pacote, "codigo" | "descricao" | "fonteReal"> | undefined, codnat: number, naturezas: readonly N[], nome: string,
): string {
  return p?.fonteReal === "C" && naturezaDoContabil(p.codigo, naturezas)?.codnat === codnat ? p.descricao : nome;
}

/**
 * A linha (natureza) em que uma meta aparece: num pacote contábil, toda meta do
 * pacote vai para a natureza que leva o real, seja qual for a natureza em que
 * foi lançada (o orçamento de 2026 tem essas metas em várias naturezas
 * financeiras, e o real cai numa só). Nos outros pacotes, a da própria meta.
 * CÓPIA de painel-diretoria.
 */
export function naturezaDaLinha<N extends { codnat: number; codpacote: string }>(
  p: Pick<Pacote, "codigo" | "fonteReal"> | undefined, codnat: number, naturezas: readonly N[],
): number {
  return p?.fonteReal === "C" ? naturezaDoContabil(p.codigo, naturezas)?.codnat ?? codnat : codnat;
}

export type Pacote = {
  codigo: string;
  descricao: string;
  grupo: GrupoPacote;
  comport: Comportamento;
  fonteReal: FonteReal;
  /** Prefixos de CTACTB, só para FONTEREAL = 'C'. */
  contasCtb: string[];
  ordem: number;
};

export type TipoVersao = "B" | "M" | "F";
export type StatusVersao = "R" | "C" | "A" | "X";

export const ROTULO_TIPO: Record<TipoVersao, string> = { B: "Base", M: "Meta", F: "Forecast" };
/** Os mesmos rótulos da diretoria: R e C aparecem como "Em construção". */
export const ROTULO_STATUS: Record<StatusVersao, string> = {
  R: "Em construção", C: "Em construção", A: "Aprovada", X: "Encerrada",
};

export type Versao = {
  codversao: number;
  ano: number;
  descricao: string;
  tipo: TipoVersao;
  status: StatusVersao;
};

export type Natureza = { codnat: number; descricao: string; codpacote: string };

/**
 * Tipo da planta (TPRPLP.AD_TIPOCENTRO): G galpão, F fábrica interna,
 * C compartilhada, S SG&A (fora da tarifa). Vazio = sem tipo.
 */
export type TipoPlanta = "G" | "F" | "C" | "S" | "";

export type Planta = { codplp: number; nome: string; tipo: TipoPlanta };

/** Um centro de resultado do responsável, com a planta dele. */
export type CentroDoGestor = {
  codcencus: number;
  descricao: string;
  ativo: boolean;
  /** Planta da área do centro (AD_AREA.CODPLP) ou, na falta, TSICUS.AD_CODPLP. */
  planta: Planta | null;
};

export type EnvelopeRow = { codpacote: string; valores: Vetor12 };
export type ValorRow = { codcencus: number; codnat: number; valores: Vetor12 };
export type MetasVersao = { envelopes: EnvelopeRow[]; valores: ValorRow[] };

export type RealizadoRow = {
  mes: number;
  codcencus: number;
  codnat: number;
  /** "" = natureza sem pacote. */
  codpacote: string;
  descrnat: string;
  /** De onde a linha veio. Um pacote só conta a fonte dele (ver `contaNoPacote`). */
  origem: FonteReal;
  /** Só no financeiro: o título tinha rateio (TGFRAT). */
  rateado?: boolean;
  /** Parte de um encargo da folha repartida entre as áreas, e pela proporção de quê. */
  repartido?: "desconto" | "folha" | "titulos";
  /** Só no contábil: o lançamento não tinha centro e está no centro que cuida do pacote (`CENTRO_DO_SEM_CENTRO`). */
  semCentro?: boolean;
  valor: number;
};

export type PedidoAberto = {
  nunota: number;
  numnota: number;
  /** "DD/MM/YYYY" */
  dtneg: string;
  parceiro: string;
  codcencus: number;
  codnat: number;
  descrnat: string;
  codpacote: string;
  valor: number;
};

export type StatusAcao = "P" | "E" | "C" | "X";
export const STATUS_ACAO: Record<StatusAcao, string> = { P: "Planejada", E: "Em execução", C: "Concluída", X: "Cancelada" };

export type Acao = {
  nuacao: number;
  titulo: string;
  mesIni: number;
  mesFim: number;
  horas: number;
  saving: number;
  custoExtra: number;
  savingDmc: number;
  status: StatusAcao;
  /** "DD/MM/YYYY" ou "". */
  dtPrazo: string;
};

/** Horas apontadas (sem retrabalho) por planta e mês. */
export type HorasPlanta = { codplp: number; mes: number; horas: number };
