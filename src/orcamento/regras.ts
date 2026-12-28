// src/orcamento/regras.ts
// As contas da página "Meu orçamento", sem tela e sem consulta.
//
// A árvore pacote → área → natureza, o DRE da área e os totais são CÓPIA de
// painel-diretoria (lib/orcamento/acompanhamento.ts, dre.ts, responsaveis.ts e
// components/orcamento/derivados.ts), sem o orçado flexível: a página mostra o
// orçado fixo, que é o compromisso do gestor. Os impactos (EBIT e tarifa) são
// desta página; a regra de cada um está no comentário dele.
import type {
  CentroDoGestor, GrupoPacote, HorasPlanta, MetasVersao, Natureza, Pacote, Planta, RealizadoRow, Versao, Vetor12,
} from "./tipos";
import { CONSUMO_DO_PACOTE, GRUPOS, naturezaDaLinha, nomeDaLinhaContabil } from "./tipos";

export const zeros = (): Vetor12 => Array.from({ length: 12 }, () => 0);
const somar = (a: Vetor12, b: Vetor12) => a.map((v, i) => (v ?? 0) + (b[i] ?? 0));

/** Meses já encerrados no ano: 12 no passado, 0 no futuro, o mês anterior ao de hoje no corrente. */
export function mesesFechados(ano: number, hoje = new Date()): number {
  const anoAtual = hoje.getFullYear();
  if (ano < anoAtual) return 12;
  if (ano > anoAtual) return 0;
  return hoje.getMonth();
}

// ── Versão ───────────────────────────────────────────────────────────────────

/**
 * A versão que a página abre: no ano mais recente, a aprovada mais recente
 * (a meta oficial); sem aprovada, a Meta mais recente (o compromisso em
 * calibração, hoje a Rev. 06); por fim, a primeira do ano.
 *
 * Difere da diretoria num ponto: lá, sem aprovada, vale a PRIMEIRA Meta do
 * ano; aqui, a MAIS RECENTE. Em 12/2026 a primeira Meta de 2027 era a
 * "Meta 2027" de outubro, com centros da estrutura antiga, e a Rev. 06 é a
 * versão que a diretoria usa (decisão do usuário em 23/12/2026).
 */
export function versaoDoGestor(versoes: Versao[]): Versao | null {
  if (!versoes.length) return null;
  const ano = Math.max(...versoes.map(v => v.ano));
  const doAno = versoes.filter(v => v.ano === ano).sort((a, b) => b.codversao - a.codversao);
  return doAno.find(v => v.status === "A") ?? doAno.find(v => v.tipo === "M") ?? doAno[doAno.length - 1] ?? null;
}

// ── Centros ──────────────────────────────────────────────────────────────────

export type Consolidador = {
  /** O centro em que um lançamento conta (o novo, se ele estiver num antigo). */
  de: (cr: number) => number;
  /** Os centros antigos somados num novo. */
  antigos: (cr: number) => number[];
};

export function consolidador(mapa: Map<number, number> | null): Consolidador {
  const antigosDe = new Map<number, number[]>();
  if (mapa) for (const [velho, novo] of mapa) antigosDe.set(novo, [...(antigosDe.get(novo) ?? []), velho]);
  return { de: cr => mapa?.get(cr) ?? cr, antigos: cr => antigosDe.get(cr) ?? [] };
}

// ── Pacotes ──────────────────────────────────────────────────────────────────

/**
 * O pacote em que uma linha do realizado conta. Um pacote só conta a fonte
 * dele; o da folha (P) conta o evento e, nas naturezas que nenhum evento
 * aponta (INSS patronal, FGTS, plano), o título. O contábil que lê um consumo
 * no lugar de uma conta (`CONSUMO_DO_PACOTE`, a entrega de EPI) conta também
 * essa baixa.
 */
export function contaNoPacote(r: RealizadoRow, pacotes: Pacote[]): Pacote | undefined {
  if (!r.codpacote) return undefined;
  const p = pacotes.find(x => x.codigo === r.codpacote);
  if (!p || p.grupo === "FORA") return undefined;
  return p.fonteReal === r.origem || (p.fonteReal === "P" && r.origem === "F")
    || (p.fonteReal === "C" && r.origem === "E" && !!CONSUMO_DO_PACOTE[p.codigo]) ? p : undefined;
}

const pacotesOrcados = (pacotes: Pacote[]) => pacotes.filter(p => p.grupo !== "FORA");

/**
 * De que se compõe o realizado de uma natureza nas áreas pedidas, no período:
 * os títulos lançados nos centros delas, a parte que receberam de um encargo
 * repartido (e de quanto ele era na empresa), os eventos da folha, o contábil
 * e o estoque. A soma é o número da linha; o detalhe mostra cada parcela com
 * a lista que a forma. Cópia de `composicaoDoRealizado` da diretoria
 * (lib/orcamento/acompanhamento.ts), com um conjunto de áreas no lugar de uma.
 */
export type Composicao = {
  titulos: number;
  repartido: number;
  /** O encargo inteiro na empresa, no período (todas as áreas). */
  repartidoTotal: number;
  /** Proporção usada na repartição; `null` se nada foi repartido. */
  baseRepartida: "desconto" | "folha" | "titulos" | null;
  eventos: number;
  contabil: number;
  /** Parte do contábil lançada sem centro e posta nestas áreas (`RealizadoRow.semCentro`). */
  contabilSemCentro: number;
  estoque: number;
  total: number;
};

export function composicaoDoRealizado({ rows, pacotes, cons, codpacote, crs, codnat, mesIni, mesFim }: {
  rows: RealizadoRow[]; pacotes: Pacote[]; cons: Consolidador;
  codpacote: string; crs: ReadonlySet<number>; codnat: number; mesIni: number; mesFim: number;
}): Composicao {
  const c: Composicao = { titulos: 0, repartido: 0, repartidoTotal: 0, baseRepartida: null, eventos: 0, contabil: 0, contabilSemCentro: 0, estoque: 0, total: 0 };
  for (const r of rows) {
    if (r.codnat !== codnat || r.mes < mesIni || r.mes > mesFim) continue;
    if (contaNoPacote(r, pacotes)?.codigo !== codpacote) continue;
    if (r.repartido) { c.repartidoTotal += r.valor; c.baseRepartida = r.repartido; }
    if (!crs.has(cons.de(r.codcencus))) continue;
    if (r.origem === "F") { if (r.repartido) c.repartido += r.valor; else c.titulos += r.valor; }
    else if (r.origem === "P") c.eventos += r.valor;
    else if (r.origem === "C") { c.contabil += r.valor; if (r.semCentro) c.contabilSemCentro += r.valor; }
    else if (r.origem === "E") c.estoque += r.valor;
    c.total += r.valor;
  }
  return c;
}

// ── Árvore pacote → área → natureza ──────────────────────────────────────────

export type NoNatureza = { codnat: number; nome: string; fixo: Vetor12; real: Vetor12 };
export type NoArea = { cr: number; nome: string; antigos: number[]; fixo: Vetor12; real: Vetor12; naturezas: NoNatureza[] };
export type NoPacote = { p: Pacote; areas: NoArea[] };

/**
 * Orçado das áreas = soma das metas delas (AD_ORCVALOR) por centro ×
 * natureza; realizado = as linhas do realizado que contam no pacote. Centro
 * antigo é somado no novo.
 */
export function montarArvore({ metas, pacotes, naturezas, nomeCR, rows, cons }: {
  metas: MetasVersao; pacotes: Pacote[]; naturezas: Natureza[]; nomeCR: (cr: number) => string;
  rows: RealizadoRow[]; cons: Consolidador;
}): NoPacote[] {
  const pacoteDaNat = new Map(naturezas.map(x => [x.codnat, x.codpacote]));
  const nomeNat = new Map(naturezas.map(x => [x.codnat, x.descricao]));
  const pacoteDe = new Map(pacotes.map(p => [p.codigo, p]));
  // Num pacote contábil, a natureza que leva o real tem o nome do pacote (a meta pode chegar antes do real).
  const nomeLinha = (pac: string, codnat: number, nome: string) => nomeDaLinhaContabil(pacoteDe.get(pac), codnat, naturezas, nome);
  type Acc = { fixo: Vetor12; real: Vetor12; nome: string };
  const porPacote = new Map<string, Map<number, Map<number, Acc>>>();
  const acc = (pac: string, cr: number, nat: number, nome: string) => {
    const areas = porPacote.get(pac) ?? new Map<number, Map<number, Acc>>();
    porPacote.set(pac, areas);
    const nats = areas.get(cr) ?? new Map<number, Acc>();
    areas.set(cr, nats);
    const e = nats.get(nat) ?? { fixo: zeros(), real: zeros(), nome };
    nats.set(nat, e);
    return e;
  };
  for (const v of metas.valores) {
    const pac = pacoteDaNat.get(v.codnat);
    if (!pac) continue;
    // Pacote contábil: a meta vai para a linha do real (naturezaDaLinha).
    const nat = naturezaDaLinha(pacoteDe.get(pac), v.codnat, naturezas);
    const e = acc(pac, cons.de(v.codcencus), nat, nomeLinha(pac, nat, nomeNat.get(nat) ?? `Natureza ${nat}`));
    e.fixo = somar(e.fixo, v.valores);
  }
  for (const r of rows) {
    const p = contaNoPacote(r, pacotes);
    if (!p || r.mes < 1 || r.mes > 12) continue;
    const e = acc(p.codigo, cons.de(r.codcencus), r.codnat, nomeLinha(p.codigo, r.codnat, r.descrnat || nomeNat.get(r.codnat) || `Natureza ${r.codnat}`));
    e.real[r.mes - 1] += r.valor;
  }
  return pacotesOrcados(pacotes).map(p => ({
    p,
    areas: [...(porPacote.get(p.codigo) ?? new Map<number, Map<number, Acc>>())].map(([cr, nats]) => {
      const ns: NoNatureza[] = [...nats].map(([codnat, e]) => ({ codnat, nome: e.nome, fixo: e.fixo, real: e.real }));
      return {
        cr, nome: cr ? nomeCR(cr) : "Sem centro de resultado", antigos: cons.antigos(cr),
        fixo: ns.reduce((a, x) => somar(a, x.fixo), zeros()), real: ns.reduce((a, x) => somar(a, x.real), zeros()),
        naturezas: ns,
      };
    }),
  }));
}

// ── DRE do gestor ────────────────────────────────────────────────────────────

export type LinhaDRE = {
  id: string;
  nivel: 0 | 1 | 2;
  tipo: "grupo" | "pacote" | "natureza" | "total";
  rotulo: string;
  grupo?: GrupoPacote;
  orc: Vetor12;
  /** `null` no mês sem leitura (pacote cujo realizado não pôde ser lido). */
  real: (number | null)[];
  filhos?: LinhaDRE[];
  semLeitura?: boolean;
  /** Só na natureza: o pacote, a natureza e as áreas do gestor em que ela aparece (para abrir o detalhe). */
  codpacote?: string;
  codnat?: number;
  crs?: number[];
};

const SEM_LEITURA: (number | null)[] = Array(12).fill(null);
const somarReal = (vs: (readonly (number | null)[])[]): (number | null)[] =>
  Array.from({ length: 12 }, (_, m) => {
    let t = 0;
    for (const v of vs) { const x = v[m]; if (x == null) return null; t += x; }
    return vs.length ? t : null;
  });
const somarOrc = (vs: Vetor12[]): Vetor12 => Array.from({ length: 12 }, (_, m) => vs.reduce((a, v) => a + (v[m] ?? 0), 0));
const temNumero = (l: Pick<LinhaDRE, "orc" | "real">) => l.orc.some(v => v) || l.real.some(v => v);

/**
 * O DRE das áreas pedidas somadas: grupo → pacote → natureza. Com uma área
 * só, é o `montarDREArea` da diretoria; com várias, a soma delas natureza a
 * natureza (o mesmo número que somar as áreas abertas uma a uma).
 */
export function montarDREGestor({ arvore, crs, semLeitura }: { arvore: NoPacote[]; crs: ReadonlySet<number>; semLeitura: ReadonlySet<string> }): LinhaDRE[] {
  const grupos = GRUPOS.filter(g => g.grupo !== "FORA").map(g => {
    const pacotes: LinhaDRE[] = [];
    for (const no of arvore.filter(x => x.p.grupo === g.grupo)) {
      const areas = no.areas.filter(a => crs.has(a.cr));
      if (!areas.length) continue;
      const nats = new Map<number, { nome: string; fixo: Vetor12; real: Vetor12; crs: number[] }>();
      for (const a of areas) for (const x of a.naturezas) {
        const e = nats.get(x.codnat) ?? { nome: x.nome, fixo: zeros(), real: zeros(), crs: [] };
        e.fixo = somar(e.fixo, x.fixo);
        e.real = somar(e.real, x.real);
        if (temNumero({ orc: x.fixo, real: x.real })) e.crs.push(a.cr);
        nats.set(x.codnat, e);
      }
      const sem = semLeitura.has(no.p.codigo);
      const filhos: LinhaDRE[] = [...nats].map(([codnat, e]) => ({
        id: `n:${no.p.codigo}:${codnat}`, nivel: 2 as const, tipo: "natureza" as const, rotulo: e.nome,
        orc: e.fixo, real: sem ? SEM_LEITURA : e.real,
        codpacote: no.p.codigo, codnat, crs: e.crs,
      })).filter(temNumero).sort((x, y) => soma12(y.orc) + soma12Real(y.real) - soma12(x.orc) - soma12Real(x.real));
      const l: LinhaDRE = {
        id: `p:${no.p.codigo}`, nivel: 1, tipo: "pacote", rotulo: no.p.descricao || no.p.codigo, grupo: g.grupo,
        orc: somarOrc(areas.map(a => a.fixo)), real: sem ? SEM_LEITURA : somarOrc(areas.map(a => a.real)), filhos,
        semLeitura: sem || undefined,
      };
      if (temNumero(l)) pacotes.push(l);
    }
    return {
      id: `g:${g.grupo}`, nivel: 0 as const, tipo: "grupo" as const, rotulo: g.rotulo, grupo: g.grupo,
      orc: somarOrc(pacotes.map(p => p.orc)), real: somarReal(pacotes.map(p => p.real)), filhos: pacotes,
    };
  }).filter(temNumero);
  return [
    ...grupos,
    { id: "total", nivel: 0, tipo: "total", rotulo: "Total", orc: somarOrc(grupos.map(g => g.orc)), real: somarReal(grupos.map(g => g.real)) },
  ];
}

const soma12 = (v: Vetor12) => v.reduce((a, b) => a + (b ?? 0), 0);
const soma12Real = (v: (number | null)[]) => v.reduce<number>((a, b) => a + (b ?? 0), 0);

// ── Totais ───────────────────────────────────────────────────────────────────

export type Totais = {
  /** Orçado de todos os meses do período, inclusive os ainda não fechados. */
  orc: number;
  /** Orçado só dos meses fechados: a base do desvio. */
  orcComparavel: number;
  /** Realizado dos meses fechados; `null` se algum não foi lido ou se nenhum fechou. */
  real: number | null;
  desvio: number | null;
  pctDesvio: number | null;
};

/**
 * Total de uma linha no período [de, ate]. Só meses fechados têm realizado, e
 * o desvio compara com o orçado desses mesmos meses: um período que entra no
 * futuro não pode parecer economia. Cópia de `totaisDRE` da diretoria.
 */
export function totais(l: Pick<LinhaDRE, "orc" | "real">, de: number, ate: number, fechados: number): Totais {
  let orc = 0, orcComparavel = 0, real = 0, algum = false, falta = false;
  for (let m = de; m <= ate; m++) {
    const o = l.orc[m - 1] ?? 0;
    orc += o;
    if (m > fechados) continue;
    orcComparavel += o;
    const r = l.real[m - 1];
    if (r == null) falta = true; else { real += r; algum = true; }
  }
  const temReal = algum && !falta;
  const desvio = temReal ? real - orcComparavel : null;
  return {
    orc, orcComparavel, real: temReal ? real : null, desvio,
    pctDesvio: desvio == null || !orcComparavel ? null : (desvio / Math.abs(orcComparavel)) * 100,
  };
}

/** Perto de zero é neutro, não verde: gastar menos que o orçado não é sempre bom. */
export function leituraDesvio(desvio: number | null): { tom: "bad" | "ok" | "neutral"; texto: string } {
  if (desvio == null) return { tom: "neutral", texto: "" };
  if (Math.abs(desvio) < 0.5) return { tom: "neutral", texto: "Igual ao orçado" };
  return desvio > 0 ? { tom: "bad", texto: "Acima do orçado" } : { tom: "ok", texto: "Abaixo do orçado" };
}

export type DesvioNatureza = {
  pacote: string; area: string; cr: number; natureza: string; t: Totais;
  /** Para abrir o detalhe. */
  codpacote: string; codnat: number; orc: Vetor12; real: Vetor12;
};

/**
 * As naturezas que mais passaram do orçado nos meses fechados, nas áreas do
 * gestor, área a área. Natureza com gasto e sem meta entra (o desvio é o
 * gasto inteiro); pacote sem leitura fica de fora. Cópia de `maioresDesvios`
 * da diretoria (lib/orcamento/responsaveis.ts).
 */
export function maioresDesvios({ arvore, crs, fechados, semLeitura, limite = 5 }: {
  arvore: NoPacote[]; crs: ReadonlySet<number>; fechados: number; semLeitura: ReadonlySet<string>; limite?: number;
}): DesvioNatureza[] {
  const out: DesvioNatureza[] = [];
  if (fechados < 1) return out;
  for (const no of arvore) {
    if (no.p.grupo === "FORA" || semLeitura.has(no.p.codigo)) continue;
    for (const a of no.areas) {
      if (!crs.has(a.cr)) continue;
      for (const x of a.naturezas) {
        const t = totais({ orc: x.fixo, real: x.real }, 1, fechados, fechados);
        if (t.desvio != null && t.desvio > 0.5) out.push({
          pacote: no.p.descricao || no.p.codigo, area: a.nome, cr: a.cr, natureza: x.nome, t,
          codpacote: no.p.codigo, codnat: x.codnat, orc: x.fixo, real: x.real,
        });
      }
    }
  }
  return out.sort((a, b) => (b.t.desvio as number) - (a.t.desvio as number)).slice(0, limite);
}

// ── Impacto no EBIT ──────────────────────────────────────────────────────────

export type ImpactoEbit = {
  budgetAno: number;
  budgetAteMes: number;
  realAteMes: number | null;
  /** Realizado até o último mês fechado + orçado dos meses que faltam. */
  forecast: number | null;
  /** Budget − Forecast: negativo = o resultado da empresa cai esse tanto. */
  impacto: number | null;
  /** Por que não há número. */
  motivo: string | null;
};

/**
 * Impacto no EBIT = Budget do ano − Forecast do ano, como na One Page do
 * gestor da Controladoria (planilha "Visão até Supervisor", 12/2026). O
 * Forecast aqui é o realizado até o último mês fechado mais o orçado dos
 * meses que faltam: sem ajuste de forecast, o impacto é o desvio acumulado
 * com o sinal trocado. Cada real gasto acima do orçado sai do EBIT.
 *
 * Sem meta nas áreas, não há impacto: o realizado inteiro pareceria estouro.
 */
export function impactoEbit(total: Pick<LinhaDRE, "orc" | "real">, fechados: number): ImpactoEbit {
  const ano = totais(total, 1, 12, fechados);
  const ytd = totais(total, 1, fechados, fechados);
  const base = { budgetAno: ano.orc, budgetAteMes: ytd.orcComparavel, realAteMes: ytd.real };
  if (ano.orc < 0.5) return { ...base, forecast: null, impacto: null, motivo: "Suas áreas não têm meta nesta versão." };
  if (fechados < 1) return { ...base, forecast: null, impacto: null, motivo: "O ano ainda não tem mês fechado." };
  if (ytd.real == null) return { ...base, forecast: null, impacto: null, motivo: "Parte do realizado não pôde ser lida." };
  const forecast = ytd.real + (ano.orc - ytd.orcComparavel);
  return { ...base, forecast, impacto: ano.orc - forecast, motivo: null };
}

/**
 * O que as ações em aberto do responsável prometem nos meses que ainda não
 * fecharam: (saving + saving de DMC − custo extra) ÷ meses do prazo, em cada
 * mês do prazo, como o efeito de uma ação no Forecast da diretoria. O ganho
 * em horas fica de fora: ele precisa da tarifa Budget da planta.
 */
export function efeitoDasAcoes(acoes: { mesIni: number; mesFim: number; saving: number; savingDmc: number; custoExtra: number }[], fechados: number): number {
  let total = 0;
  for (const a of acoes) {
    const ini = Math.max(1, Math.min(12, a.mesIni)), fim = Math.max(ini, Math.min(12, a.mesFim));
    const meses = fim - ini + 1;
    const porMes = (a.saving + a.savingDmc - a.custoExtra) / meses;
    for (let m = ini; m <= fim; m++) if (m > fechados) total += porMes;
  }
  return total;
}

// ── Impacto na tarifa ────────────────────────────────────────────────────────

/** Centro de pós-venda, pelo nome (PÓS VENDA, PÓS-VENDA - ANGRA…): o gasto dele é garantia, não tarifa. */
export const POS_VENDA = /P[ÓO]S[\s-]*VENDA/i;

/** Grupos que formam o custo de transformação (a tarifa). SG&A fica fora. */
const GRUPOS_DA_TARIFA: readonly GrupoPacote[] = ["LABOR", "OVERHEAD", "DA"];

export type BaseTarifa = "planta" | "fabrica" | "fora" | "semPlanta";

export type ImpactoTarifa = {
  cr: number;
  nome: string;
  planta: Planta | null;
  base: BaseTarifa;
  /** Desvio do custo de transformação até o último mês fechado; `null` sem leitura ou sem meta. */
  desvio: number | null;
  /** Horas apontadas no mesmo período, na planta do centro ou na fábrica inteira. */
  horas: number | null;
  /** Desvio ÷ horas: quanto a tarifa sobe (+) ou desce (−) por hora apontada. */
  porHora: number | null;
  motivo: string | null;
};

/**
 * Quanto o desvio de cada centro mexe na tarifa (R$ por hora apontada), até o
 * último mês fechado:
 *   - centro de galpão ou fábrica interna: desvio ÷ horas apontadas da planta;
 *   - centro de planta compartilhada: o gasto é repartido entre todas as
 *     plantas, então desvio ÷ horas apontadas da fábrica inteira;
 *   - SG&A (planta tipo S) e pós-venda (garantia) ficam fora da tarifa;
 *   - centro sem planta (ou planta sem tipo) não tem como ser medido.
 * Entram só Labor, Overhead e D&A: o SG&A não é custo de transformação.
 *
 * É uma medida desta página, não a tarifa da diretoria: lá a tarifa real é o
 * custo ÷ as horas de AVANÇO do barco (o motor do Budget), e o compartilhado
 * vai pelas horas-meta. Aqui o denominador é a hora apontada (AD_APOAVANCO),
 * a mesma do TLC, para o gestor ver a ordem de grandeza.
 */
export function impactoTarifa({ centros, dre, horas, fechados }: {
  centros: CentroDoGestor[];
  /** O DRE de cada centro (montarDREGestor com um centro só). */
  dre: (cr: number) => LinhaDRE[];
  horas: HorasPlanta[] | null;
  fechados: number;
}): ImpactoTarifa[] {
  const horasAte = (filtro: (codplp: number) => boolean) =>
    horas ? horas.filter(h => h.mes <= fechados && h.codplp > 0 && filtro(h.codplp)).reduce((a, h) => a + h.horas, 0) : null;
  return centros.map(c => {
    const base0 = { cr: c.codcencus, nome: c.descricao, planta: c.planta };
    const fora = (motivo: string, base: BaseTarifa): ImpactoTarifa => ({ ...base0, base, desvio: null, horas: null, porHora: null, motivo });
    if (POS_VENDA.test(c.descricao)) return fora("Pós-venda: o gasto é garantia, fora da tarifa.", "fora");
    if (!c.planta || !c.planta.tipo) return fora(c.planta ? "A planta do centro está sem tipo no cadastro." : "Centro sem planta no cadastro.", "semPlanta");
    if (c.planta.tipo === "S") return fora("SG&A: fora da tarifa.", "fora");
    const linhas = dre(c.codcencus).filter(l => l.grupo && GRUPOS_DA_TARIFA.includes(l.grupo));
    const orc = somarOrc(linhas.map(l => l.orc));
    const real = somarReal(linhas.map(l => l.real));
    const t = totais({ orc, real }, 1, fechados, fechados);
    const base: BaseTarifa = c.planta.tipo === "C" ? "fabrica" : "planta";
    const h = base === "fabrica" ? horasAte(() => true) : horasAte(p => p === c.planta!.codplp);
    let motivo: string | null = null;
    if (fechados < 1) motivo = "O ano ainda não tem mês fechado.";
    else if (totais({ orc, real }, 1, 12, fechados).orc < 0.5) motivo = "O centro não tem meta nesta versão.";
    else if (t.desvio == null) motivo = "Parte do realizado não pôde ser lida.";
    else if (h == null) motivo = "As horas apontadas não puderam ser lidas.";
    else if (h < 1) motivo = "Nenhuma hora apontada na planta no período.";
    const desvio = motivo ? null : t.desvio;
    return { ...base0, base, desvio, horas: h, porHora: desvio != null && h ? desvio / h : null, motivo };
  });
}
