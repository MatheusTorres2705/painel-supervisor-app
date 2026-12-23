# Meu orçamento

Página `/meu-orcamento`: o orçamento, o CAPEX e os impactos dos centros de resultado de que o usuário logado é o responsável.

## Quem vê o quê

- **Centros do gestor:** são os do `TSICUS.CODUSURESP` igual ao `codusu` do login. É o campo nativo "Usuário Responsável" do centro de resultado, o mesmo do Orçamento por área da diretoria. Quem não é responsável de nenhum centro vê um aviso; quem cadastra é a Controladoria.
- **CAPEX:** entram as One Pages com `AD_CAPEX.CODUSURESP` igual ao usuário ou com `CODCENCUS` num centro dele. Rascunho (R) e cancelada (X) ficam de fora.

## A cópia da diretoria (manter em sincronia)

A pasta `src/orcamento/` é cópia das regras do `painel-diretoria`, para os números baterem com o Orçamento por área. Se uma regra mudar lá, mude aqui também.

| Aqui | Lá (painel-diretoria) |
|---|---|
| `consulta.ts` | `services/orcamentoService.ts` (`selecionar`) e o filtro da linha repetida da paginação (`lib/api.ts`) |
| `realizado.ts` | `services/orcamentoService.ts` (`realizadoDoAno` e as quatro fontes) e `lib/orcamento/realizado.ts` (`repartirEncargos`) |
| `leituras.ts` | `orcamentoService`, `acompanhamentoService`, `comprometidoService`, `acaoService`, `lib/orcamento/avancoFabricas.ts` (setor → fábrica) |
| `regras.ts` | `lib/orcamento/acompanhamento.ts`, `dre.ts`, `responsaveis.ts`, `components/orcamento/derivados.ts` |
| `capex.ts` | `lib/capex.ts` (commit 0580c2c9), só com o import do `brl` trocado |
| `capexLeituras.ts` | `services/capexService.ts` e `capexRealService.ts` |

As regras copiadas:

- **Orçado da área:** Σ `AD_ORCVALOR` (centro × natureza) da versão.
- **Realizado:** quatro fontes, por competência:
  - financeiro: `TGFFIN` + `TGFRAT`;
  - contábil (D&A): `TCBLAN`, sem o lote 100;
  - estoque: baixas das TOPs 552 e 523 a custo médio;
  - folha: eventos da `TFPFOL`, pela natureza do evento.

  Depois disso, os encargos da folha são repartidos entre as áreas. Por isso o realizado é lido da empresa inteira e só depois filtrado. Cada pacote conta só a sua fonte (`contaNoPacote`).
- **Centro antigo:** conta no centro novo, por `TSICUS.AD_CODCENCUSORI`.
- **Desvio:** compara só os meses fechados (no ano corrente, até o mês anterior). Desvio = realizado − orçado desses meses.
- **Comprometido:** pedidos de compra pendentes (`TIPMOV = 'O'`) em pacote de fonte F ou P. É a posição de hoje, então só vale no ano corrente.
- **Disponível:** orçado do ano − realizado − comprometido.

Conferido em 23/12/2026 contra a diretoria, na versão 3 (2026), para os 17 responsáveis com áreas. Orçado do ano, orçado até novembro, realizado e desvio batem centavo a centavo, centro a centro.

## Versão que a página abre

Abre a versão aprovada mais recente do ano mais recente. Sem versão aprovada, abre a **Meta mais recente** (em 12/2026, a Rev. 06).

A diretoria, sem aprovada, abre a primeira Meta. Aqui a escolha difere por decisão do usuário em 23/12/2026: a primeira Meta de 2027 é a de outubro, com os centros antigos.

Sem meta para os centros na versão, a página diz "sem meta" e deixa em branco desvio, disponível e impactos. Ela não mostra número provisório.

## Os três impactos

1. **EBIT:** Budget do ano − Forecast do ano, como na One Page do gestor da planilha da Controladoria ("Visão até Supervisor").
   - Forecast = realizado até o último mês fechado + orçado dos meses que faltam. Sem ajuste de forecast, o impacto é o desvio acumulado com o sinal trocado. Negativo tira do resultado.
   - As ações em aberto do responsável (`AD_ACAO`, P/E) aparecem à parte como potencial, sem somar. A conta é (saving + saving de DMC − custo extra), repartida pelos meses da ação, só nos meses que não fecharam. O ganho em horas fica de fora, porque precisa da tarifa Budget.
2. **Tarifa (R$/h):** desvio de Labor + Overhead + D&A do centro ÷ horas apontadas (`AD_APOAVANCO`, sem retrabalho), até o último mês fechado. O denominador depende do tipo da planta do centro (`NVL(AD_AREA.CODPLP, TSICUS.AD_CODPLP)` → `TPRPLP.AD_TIPOCENTRO`):
   - galpão (G) e fábrica interna (F): horas da própria planta;
   - compartilhada (C): horas da fábrica inteira;
   - SG&A (S) e pós-venda (pelo nome do centro): ficam fora da tarifa (pós-venda é garantia);
   - centro sem planta: a página diz que não há como medir.

   A hora vai para a fábrica interna do setor que apontou ou, nos demais setores, para a planta do modelo (`TGFGRU.AD_CODPLP`).

   **Não é a tarifa real da diretoria.** Lá o denominador são as horas de avanço do barco. A página diz isso ao lado do número.
3. **CAPEX:** o aprovado, o realizado e o comprometido do projeto do Sankhya, o saldo, o farol (`lerProjeto`) e os marcos vencidos. Mostra também o retorno prometido: benefício líquido anual e payback (`retorno`), o KPI atual → meta. Segurança não exige retorno. O retorno entregue só é conferido no encerramento (fase 3 do CAPEX na diretoria).

## Operação

A produção é o Vite dev server atrás do Caddy (3120 → 3121). Um `git pull` no servidor publica e recarrega os clientes conectados, então publique fora do horário de reunião.

A página lê o realizado da empresa inteira quando o ano tem mês fechado. É a leitura mais pesada e leva alguns segundos.
