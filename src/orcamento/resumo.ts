// src/orcamento/resumo.ts
// Tudo o que a página "Meu orçamento" mostra, calculado a partir do que foi
// lido, sem tela. Separado da página para poder ser conferido contra o
// Orçamento por área da diretoria com os mesmos dados.
import {
  efeitoDasAcoes, impactoEbit, impactoTarifa, maioresDesvios, montarArvore, montarDREGestor, totais,
  type DesvioNatureza, type ImpactoEbit, type ImpactoTarifa, type LinhaDRE, type Totais,
} from "./regras";
import { lerProjeto, realDoProjeto, retorno, usaRetorno, type LeituraProjeto, type Retorno } from "./capex";
import { temReal, type Capex } from "./capexLeituras";
import type { Cadastro, DadosCapex, DadosVersao } from "./useMeuOrcamento";
import type { Acao, PedidoAberto } from "./tipos";

export type ResumoCentro = {
  cr: number;
  nome: string;
  ativo: boolean;
  ano: Totais;
  ytd: Totais;
  tarifa: ImpactoTarifa;
  /** O centro tem gasto ou meta nesta versão. */
  temNumero: boolean;
  /** Centro antigo: o gasto dele conta no centro novo (TSICUS.AD_CODCENCUSORI). */
  contaEm: number | null;
};

/** Impacto na tarifa somado por base (uma planta, ou a fábrica inteira para o compartilhado). */
export type TarifaPorBase = { chave: string; rotulo: string; desvio: number; horas: number; porHora: number; centros: number };

export type ResumoOrcamento = {
  fechados: number;
  dre: LinhaDRE[];
  total: LinhaDRE;
  ano: Totais;
  ytd: Totais;
  semMeta: boolean;
  /** "naoSeAplica" fora do ano corrente; `null` carregando ou sem leitura. */
  comprometido: number | null | "naoSeAplica";
  pedidos: PedidoAberto[];
  /** Orçado do ano − realizado − comprometido. */
  disponivel: number | null;
  ebit: ImpactoEbit;
  /** O que as ações em aberto prometem nos meses que faltam. */
  acoes: Acao[] | null;
  efeitoAcoes: number;
  centros: ResumoCentro[];
  tarifaPorBase: TarifaPorBase[];
  desvios: DesvioNatureza[];
  /** Pacotes cujo realizado não foi lido. */
  semLeitura: string[];
};

export function resumirOrcamento(cad: Cadastro, dv: DadosVersao): ResumoOrcamento {
  const { fechados } = dv;
  const crs = new Set(cad.centros.map(c => c.codcencus));
  const nomes = new Map(cad.centros.map(c => [c.codcencus, c.descricao]));
  const real = dv.real === "naoSeAplica" ? null : dv.real;
  const rows = real?.dados?.rows ?? [];
  // Sem leitura nenhuma (erro), todo pacote fica sem realizado: zero seria lido como economia.
  const semLeitura = new Set(
    dv.real === "naoSeAplica" ? [] : real?.dados ? real.dados.semLeitura : cad.pacotes.map(p => p.codigo),
  );
  const arvore = montarArvore({
    metas: dv.metas, pacotes: cad.pacotes, naturezas: cad.naturezas, rows, cons: cad.cons,
    nomeCR: cr => nomes.get(cr) ?? `Centro ${cr}`,
  });
  const dre = montarDREGestor({ arvore, crs, semLeitura });
  const total = dre.find(l => l.id === "total")!;
  const ano = totais(total, 1, 12, fechados);
  const ytd = totais(total, 1, fechados, fechados);

  const pedidosCarga = dv.pedidos === "naoSeAplica" ? null : dv.pedidos;
  const pedidos = (pedidosCarga?.dados ?? []).filter(p => crs.has(cad.cons.de(p.codcencus)));
  const comprometido = dv.pedidos === "naoSeAplica" ? "naoSeAplica" as const
    : pedidosCarga?.dados ? pedidos.reduce((a, p) => a + p.valor, 0) : null;
  // A mesma conta do "Disponível" da diretoria: orçado do ano menos o
  // realizado dos meses fechados e o comprometido.
  const base = fechados === 0 ? ano.orc : ano.real == null ? null : ano.orc - ano.real;
  const disponivel = base == null ? null : base - (typeof comprometido === "number" ? comprometido : 0);

  const dreDe = new Map<number, LinhaDRE[]>();
  const dreDoCentro = (cr: number) => {
    if (!dreDe.has(cr)) dreDe.set(cr, montarDREGestor({ arvore, crs: new Set([cr]), semLeitura }));
    return dreDe.get(cr)!;
  };
  const horas = dv.horas === "naoSeAplica" ? [] : dv.horas?.dados ?? null;
  const tarifas = impactoTarifa({ centros: cad.centros, dre: dreDoCentro, horas, fechados });
  // Os centros com número primeiro, na ordem do cadastro (nome).
  const centros: ResumoCentro[] = cad.centros.map((c, i) => {
    const t = dreDoCentro(c.codcencus).find(l => l.id === "total")!;
    const novo = cad.cons.de(c.codcencus);
    return {
      cr: c.codcencus, nome: c.descricao, ativo: c.ativo,
      ano: totais(t, 1, 12, fechados), ytd: totais(t, 1, fechados, fechados), tarifa: tarifas[i],
      temNumero: t.orc.some(v => v) || t.real.some(v => v),
      contaEm: novo !== c.codcencus ? novo : null,
    };
  }).sort((a, b) => Number(b.temNumero) - Number(a.temNumero));

  const porBase = new Map<string, TarifaPorBase>();
  for (const t of tarifas) {
    if (t.porHora == null || t.desvio == null || !t.horas) continue;
    const chave = t.base === "fabrica" ? "fabrica" : `p${t.planta?.codplp}`;
    const rotulo = t.base === "fabrica" ? "Fábrica inteira (compartilhado)" : t.planta?.nome || "Planta";
    const e = porBase.get(chave) ?? { chave, rotulo, desvio: 0, horas: t.horas, porHora: 0, centros: 0 };
    e.desvio += t.desvio;
    e.centros += 1;
    e.porHora = e.desvio / e.horas;
    porBase.set(chave, e);
  }

  return {
    fechados, dre, total, ano, ytd,
    semMeta: ano.orc < 0.5,
    comprometido, pedidos, disponivel,
    ebit: impactoEbit(total, fechados),
    acoes: dv.acoes, efeitoAcoes: efeitoDasAcoes(dv.acoes ?? [], fechados),
    centros, tarifaPorBase: [...porBase.values()].sort((a, b) => Math.abs(b.porHora) - Math.abs(a.porHora)),
    desvios: maioresDesvios({ arvore, crs, fechados, semLeitura }),
    semLeitura: [...semLeitura],
  };
}

// ── CAPEX ────────────────────────────────────────────────────────────────────

export type ProjetoDoGestor = {
  capex: Capex;
  /** Só aprovado e encerrado têm leitura (os outros ainda não gastam). */
  leitura: LeituraProjeto | null;
  retorno: Retorno | null;
};

export type ResumoCapex = {
  projetos: ProjetoDoGestor[];
  aprovado: number;
  /** `null` quando nenhum aprovado tem projeto do Sankhya: não há por onde ler o gasto. */
  realizado: number | null;
  comprometido: number | null;
  saldo: number | null;
  /** Aprovados sem projeto do Sankhya: o gasto deles fica fora da soma. */
  semProjeto: number;
  vermelhos: number;
  amarelos: number;
  marcosVencidos: number;
  /** Benefício líquido anual prometido pelos aprovados com retorno (Segurança não entra). */
  beneficioAnual: number | null;
  /** Payback da carteira: Σ aprovado ÷ Σ benefício líquido mensal, dos que declararam benefício. */
  paybackMeses: number | null;
  emAnalise: number;
};

export function resumirCapex(dc: DadosCapex, hoje = new Date()): ResumoCapex {
  const projetos: ProjetoDoGestor[] = dc.projetos.map(c => {
    if (!temReal(c)) return { capex: c, leitura: null, retorno: usaRetorno(c.tipo) ? retorno(c.valor, c.beneficio, c.custoRec) : null };
    const real = c.codproj ? realDoProjeto(c.codproj, dc.titulos, dc.pedidos) : null;
    const leitura = lerProjeto({ vlrAprov: c.vlrAprov, codproj: c.codproj }, dc.marcos.get(c.nucapex) ?? [], real, hoje);
    return { capex: c, leitura, retorno: usaRetorno(c.tipo) ? retorno(c.vlrAprov ?? c.valor, c.beneficio, c.custoRec) : null };
  });
  const aprov = projetos.filter(p => p.leitura);
  const lidos = aprov.filter(p => p.leitura!.real);
  const soma = (f: (p: ProjetoDoGestor) => number) => aprov.reduce((a, p) => a + f(p), 0);
  const algumLido = lidos.length > 0;
  const realizado = algumLido ? lidos.reduce((a, p) => a + p.leitura!.real!.realizado, 0) : null;
  const comprometido = algumLido ? lidos.reduce((a, p) => a + p.leitura!.real!.comprometido, 0) : null;
  const comRetorno = aprov.filter(p => p.retorno && p.retorno.liquidoAnual > 0);
  const beneficioAnual = comRetorno.length ? comRetorno.reduce((a, p) => a + p.retorno!.liquidoAnual, 0) : null;
  const investido = comRetorno.reduce((a, p) => a + (p.leitura?.aprovado ?? 0), 0);
  return {
    projetos,
    aprovado: soma(p => p.leitura!.aprovado),
    realizado, comprometido,
    saldo: algumLido ? lidos.reduce((a, p) => a + (p.leitura!.saldo ?? 0), 0) : null,
    semProjeto: aprov.length - lidos.length,
    vermelhos: aprov.filter(p => p.leitura!.farol.tom === "bad").length,
    amarelos: aprov.filter(p => p.leitura!.farol.tom === "warn").length,
    marcosVencidos: soma(p => p.leitura!.vencidos.length),
    beneficioAnual,
    paybackMeses: beneficioAnual && beneficioAnual > 0 ? investido / (beneficioAnual / 12) : null,
    emAnalise: projetos.filter(p => p.capex.status === "E" || p.capex.status === "V").length,
  };
}
