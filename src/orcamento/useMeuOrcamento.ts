// src/orcamento/useMeuOrcamento.ts
// Carga da página "Meu orçamento", em três partes independentes: um erro numa
// não apaga as outras.
//   1. Cadastro: versões, pacotes, naturezas, os centros do gestor e o mapa
//      de centros antigos. Lido uma vez.
//   2. A versão escolhida: metas, realizado do ano (só se algum mês fechou),
//      horas apontadas, ações e, no ano corrente, os pedidos em aberto.
//   3. O CAPEX do gestor: One Pages, cronograma, títulos e pedidos.
import * as React from "react";

import { realizadoDoAno, type Realizado } from "./realizado";
import {
  acoesDoResponsavel, centrosDoGestor, contaNoComprometido, horasPorPlanta, listarNaturezas, listarPacotes,
  listarVersoes, mapaCentrosAntigos, metasDaVersao, pedidosEmAberto,
} from "./leituras";
import { capexDoGestor, marcosDe, pedidosDosProjetos, temReal, titulosDosProjetos, type Capex, type Marco, type TituloProjeto } from "./capexLeituras";
import { consolidador, mesesFechados, type Consolidador } from "./regras";
import { erroDe } from "./consulta";
import { MESES_LONGO } from "@/lib/datetime";
import type { Acao, CentroDoGestor, HorasPlanta, MetasVersao, Natureza, Pacote, PedidoAberto, Versao } from "./tipos";

/** `null` = carregando; senão os dados ou o erro. */
export type Carga<T> = { dados: T; erro?: undefined } | { dados?: undefined; erro: string } | null;

export type Cadastro = {
  versoes: Versao[];
  pacotes: Pacote[];
  naturezas: Natureza[];
  centros: CentroDoGestor[];
  cons: Consolidador;
  /** O mapa de centros antigos não pôde ser lido: a página compara sem consolidar. */
  semConsolidacao: boolean;
};

export type DadosVersao = {
  versao: Versao;
  /** Meses fechados no calendário E no contábil (ver `fechadosDoContabil`). */
  fechados: number;
  /** Frase para a página quando o contábil segurou algum mês ou não pôde ser lido; `null` se nada a dizer. */
  aguardaContabil: string | null;
  metas: MetasVersao;
  /** "naoSeAplica" quando nenhum mês fechou: não há realizado a ler. */
  real: Carga<Realizado> | "naoSeAplica";
  horas: Carga<HorasPlanta[]> | "naoSeAplica";
  acoes: Acao[] | null;
  /** Só no ano corrente: pedidos em aberto são a posição de hoje. */
  pedidos: Carga<PedidoAberto[]> | "naoSeAplica";
};

export type DadosCapex = {
  projetos: Capex[];
  marcos: Map<number, Marco[]>;
  titulos: TituloProjeto[];
  pedidos: { codproj: number; valor: number }[];
};

export function useCadastro(codusu: number | null) {
  const [carga, setCarga] = React.useState<Carga<Cadastro>>(null);
  const [tick, setTick] = React.useState(0);
  React.useEffect(() => {
    if (codusu == null) return;
    let vivo = true;
    setCarga(null);
    Promise.all([listarVersoes(), listarPacotes(), listarNaturezas(), centrosDoGestor(codusu), mapaCentrosAntigos()])
      .then(([versoes, pacotes, naturezas, centros, mapa]) => {
        if (vivo) setCarga({ dados: { versoes, pacotes, naturezas, centros, cons: consolidador(mapa), semConsolidacao: mapa == null } });
      })
      .catch(e => { if (vivo) setCarga({ erro: erroDe(e) }); });
    return () => { vivo = false; };
  }, [codusu, tick]);
  return { carga, recarregar: () => setTick(t => t + 1) };
}

/**
 * Os dados de uma versão. O realizado é o da empresa inteira (a repartição
 * dos encargos da folha precisa de todas as áreas), como na diretoria, e é a
 * leitura mais pesada: só acontece quando algum mês do ano já fechou.
 */
export function useVersao(cad: Cadastro | undefined, versao: Versao | null, codusu: number | null) {
  const [carga, setCarga] = React.useState<Carga<DadosVersao>>(null);
  const [tick, setTick] = React.useState(0);
  React.useEffect(() => {
    if (!cad || !versao || codusu == null) return;
    let vivo = true;
    setCarga(null);
    const calendario = mesesFechados(versao.ano);
    const anoAtual = new Date().getFullYear();
    const crs = cad.centros.map(c => c.codcencus);
    const comAntigos = [...crs, ...crs.flatMap(cr => cad.cons.antigos(cr))];
    const tentar = <T,>(p: Promise<T>): Promise<Carga<T>> => p.then(dados => ({ dados }), e => ({ erro: erroDe(e) }));
    (async () => {
      try {
        const [metas, real, horas, acoes, pedidos] = await Promise.all([
          metasDaVersao(versao.codversao),
          calendario > 0 ? tentar(realizadoDoAno(versao.ano, cad.pacotes, cad.naturezas)) : Promise.resolve("naoSeAplica" as const),
          calendario > 0 ? tentar(horasPorPlanta(versao.ano, calendario)) : Promise.resolve("naoSeAplica" as const),
          acoesDoResponsavel(versao.ano, codusu),
          versao.ano === anoAtual
            ? tentar(pedidosEmAberto(comAntigos).then(ps => ps.filter(p => contaNoComprometido(p, cad.pacotes))))
            : Promise.resolve("naoSeAplica" as const),
        ]);
        const lido = real !== "naoSeAplica" && real?.dados ? real.dados : null;
        const { fechados, aguarda } = fechadosDoContabil(versao.ano, calendario, cad.pacotes, lido);
        if (vivo) setCarga({ dados: { versao, fechados, aguardaContabil: aguarda, metas, real, horas, acoes, pedidos } });
      } catch (e) {
        if (vivo) setCarga({ erro: erroDe(e) });
      }
    })();
    return () => { vivo = false; };
  }, [cad, versao, codusu, tick]);
  return { carga, recarregar: () => setTick(t => t + 1) };
}

/**
 * Os meses do calendário limitados ao fechamento contábil, quando algum
 * pacote lê o contábil (D&A e, desde a troca, o Overhead): num mês com o
 * contábil em aberto o TCBLAN ainda está incompleto, e somado à folha e ao
 * financeiro daria um desvio melhor do que foi. A página inteira (DRE,
 * impactos, detalhe) vai só até o último mês fechado nas duas pontas. Mesma
 * regra das telas de planta da diretoria (useFechadosReal).
 */
function fechadosDoContabil(
  ano: number, calendario: number, pacotes: Pacote[], real: Realizado | null,
): { fechados: number; aguarda: string | null } {
  // Sem realizado lido, a página já diz por quê; não há o que limitar.
  if (!real || calendario < 1 || !pacotes.some(p => p.fonteReal === "C" && p.grupo !== "FORA")) return { fechados: calendario, aguarda: null };
  const contabilAte = real.contabilAte;
  const grupos = [
    pacotes.some(p => p.fonteReal === "C" && p.grupo === "OVERHEAD") && "o Overhead",
    pacotes.some(p => p.fonteReal === "C" && p.grupo === "DA") && "o D&A",
  ].filter(Boolean).join(" e ") || "os pacotes contábeis";
  const plural = grupos.includes(" e ");
  if (contabilAte == null) {
    return {
      fechados: calendario,
      aguarda: `Não foi possível ler até que mês o contábil fechou: o último mês pode estar com ${grupos} incompleto${plural ? "s" : ""}.`,
    };
  }
  const fechados = Math.min(calendario, contabilAte);
  if (fechados >= calendario) return { fechados, aguarda: null };
  const abertos = Array.from({ length: calendario - fechados }, (_, i) => MESES_LONGO[fechados + 1 + i].toLowerCase());
  const meses = abertos.length > 1 ? `${abertos.slice(0, -1).join(", ")} e ${abertos[abertos.length - 1]}` : abertos[0];
  return {
    fechados,
    aguarda: `${meses[0].toUpperCase()}${meses.slice(1)} de ${ano} ${abertos.length > 1 ? "ficam" : "fica"} de fora: o contábil ainda não fechou`
      + ` (o lote 100 da apropriação do custo), e ${grupos} ${abertos.length > 1 ? "desses meses" : "do mês"} ${plural ? "estão incompletos" : "está incompleto"}.`,
  };
}

/** O CAPEX do gestor, de qualquer ano. O real é lido desde o ano anterior ao projeto mais antigo. */
export function useCapex(cad: Cadastro | undefined, codusu: number | null) {
  const [carga, setCarga] = React.useState<Carga<DadosCapex>>(null);
  const [tick, setTick] = React.useState(0);
  React.useEffect(() => {
    if (!cad || codusu == null) return;
    let vivo = true;
    setCarga(null);
    (async () => {
      try {
        const projetos = await capexDoGestor(codusu, cad.centros.map(c => c.codcencus));
        const aprovados = projetos.filter(temReal);
        const codprojs = aprovados.flatMap(p => (p.codproj ? [p.codproj] : []));
        const desde = aprovados.length ? Math.min(...aprovados.map(p => p.ano)) - 1 : new Date().getFullYear();
        const [marcos, titulos, pedidos] = await Promise.all([
          marcosDe(aprovados.map(p => p.nucapex)),
          titulosDosProjetos(codprojs, desde),
          pedidosDosProjetos(codprojs),
        ]);
        if (vivo) setCarga({ dados: { projetos, marcos, titulos, pedidos } });
      } catch (e) {
        if (vivo) setCarga({ erro: erroDe(e) });
      }
    })();
    return () => { vivo = false; };
  }, [cad, codusu, tick]);
  return { carga, recarregar: () => setTick(t => t + 1) };
}
