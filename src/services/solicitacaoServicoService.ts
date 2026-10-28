// src/services/solicitacaoServicoService.ts
// Solicitação de Serviço — integração com o add-on nxboats-nfse-nacional
// (v2.1.0), módulo de Solicitações (tabelas NXBNFSESOLIC / NXBNFSESOLHIST).
//
// LEITURA E ESCRITA PELOS ENDPOINTS DO ADD-ON (NxbNfseSP.*), nunca gravando
// direto na tabela: as regras vivem no servidor — dono, alçada da diretoria,
// trilha de histórico, numeração de revisão e transições de status. Um save
// genérico em NXBNFSESOLIC quebraria a auditoria.
//
// O caminho é a rota genérica do nosso backend (/api/sankhya/servico), que faz
// login com o usuário do painel — o CODUSU da sessão é o que o add-on usa para
// "dono" e "alçada". Duas exigências da extensão, atendidas lá:
//  · `ascii: true` — o service.sbr lê o corpo como ISO-8859-1; o backend manda
//    o JSON com \uXXXX para os acentos chegarem íntegros;
//  · corpo de até 10 MB nessa rota — o anexo vai em base64 (até ~7 MB).
import { api } from "@/lib/api";

const MODULO = "nxboats-nfse-nacional";

/* ── Domínio ─────────────────────────────────────────────────── */

export type StatusSolic = "RASCUNHO" | "SOLICITADA" | "DEVOLVIDA" | "APROVADA" | "REPROVADA" | "ATENDIDA";

/** Rótulos de exibição — os CÓDIGOS são os do servidor e nunca são gravados pelo app. */
export const STATUS_SOLIC: Record<StatusSolic, { rotulo: string; tom: "muted" | "warning" | "accent" | "success" | "destructive" }> = {
  RASCUNHO: { rotulo: "Rascunho", tom: "muted" },
  SOLICITADA: { rotulo: "Aguardando aprovação", tom: "accent" },
  DEVOLVIDA: { rotulo: "Devolvida para ajuste", tom: "warning" },
  APROVADA: { rotulo: "Aprovada", tom: "success" },
  REPROVADA: { rotulo: "Reprovada", tom: "destructive" },
  ATENDIDA: { rotulo: "Atendida", tom: "success" },
};

export const EVENTO_SOLIC: Record<string, string> = {
  CRIACAO: "Criação",
  ENVIO: "Enviada para aprovação",
  REENVIO: "Reenviada após ajuste",
  ALTERACAO: "Alteração do solicitante",
  REVISAO: "Nova revisão",
  APROVACAO: "Aprovada",
  DEVOLUCAO: "Devolvida para ajuste",
  REPROVACAO: "Reprovada",
  VINCULO_NOTA: "Atendida (NFS-e vinculada)",
  DESVINCULO: "Vínculo com NFS-e desfeito",
};

export type Solicitacao = {
  codSol: number;
  titulo: string;
  codParc: number | null;
  nomeParc: string;
  cgcParc: string;
  necessidade: string;
  area: string;
  /** "YYYY-MM-DD" */
  dtConclusao: string;
  /** "YYYY-MM-DD" — planejamento; nunca é "vencido". */
  dtPagamento: string;
  vlrPrevisto: number | null;
  status: StatusSolic;
  revisao: number;
  codUsuSol: number;
  nomeSol: string;
  /** "YYYY-MM-DD HH:mm" */
  dhSol: string;
  nomeAprov: string;
  dhAprov: string;
  /** Motivo/observação da ÚLTIMA decisão — o histórico completo está em `obterSolicitacao`. */
  parecer: string;
  anexoNome: string;
  anexoTam: number | null;
  codNota: number | null;
};

export type EventoHistorico = { dhEvento: string; evento: string; observacao: string; revisao: number; nomeUsu: string };

export type DetalheSolicitacao = {
  escopo: string;
  entregas: string;
  impacto: string;
  anexoNome: string;
  anexoTam: number | null;
  historico: EventoHistorico[];
};

export type Parceiro = { codParc: number; nomeParc: string; cgc: string };

export type ListaMinhas = {
  usuarioAtual: number;
  nomeUsuarioAtual: string;
  souAprovador: boolean;
  solicitacoes: Solicitacao[];
};

/* ── Chamada ─────────────────────────────────────────────────── */

/** Erro de negócio do add-on (validação, alçada) — a mensagem é para o usuário. */
export class ErroSolicitacao extends Error {}

type Envelope = { status?: string; statusMessage?: string; responseBody?: unknown };

/**
 * POST no endpoint do add-on. Lança `ErroSolicitacao` com a mensagem do
 * servidor quando o envelope vem com status ≠ "1" ou quando o corpo traz
 * `{ excecao, detalhe }` (erro de negócio).
 */
async function chamar<T>(metodo: string, requestBody: Record<string, unknown>): Promise<T> {
  const { data } = await api.post("/api/sankhya/servico", {
    modulo: MODULO,
    servicoName: `NxbNfseSP.${metodo}`,
    requestBody,
    ascii: true,
  });
  const env = ((data as { RETORNO?: Envelope })?.RETORNO ?? {}) as Envelope;
  if (String(env.status ?? "") !== "1") {
    throw new ErroSolicitacao(textoSankhya(env.statusMessage) || `O Sankhya recusou ${metodo}.`);
  }
  /* A spec documenta {"responseBody":{"body":{...}}}; aceita também o corpo
     direto em responseBody, que é como alguns serviços do Om respondem. */
  const rb = env.responseBody as { body?: unknown } | undefined;
  const corpo = ((rb && typeof rb === "object" && "body" in rb ? rb.body : rb) ?? {}) as Record<string, unknown>;
  if (corpo.excecao || corpo.detalhe || corpo.erro) {
    throw new ErroSolicitacao(String(corpo.detalhe || corpo.erro || corpo.excecao));
  }
  return corpo as T;
}

/** statusMessage pode vir com HTML; a tela mostra só o texto. */
function textoSankhya(msg: unknown): string {
  return String(msg ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const s = (v: unknown) => (v == null ? "" : String(v));
const n = (v: unknown) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
/** "2026-11-15 00:00:00.0" → "2026-11-15" */
const ymd = (v: unknown) => s(v).slice(0, 10);
/** "2026-10-27 14:05:33.0" → "2026-10-27 14:05" */
const ymdHm = (v: unknown) => s(v).slice(0, 16);

function statusDe(v: unknown): StatusSolic {
  const x = s(v).toUpperCase();
  return (x in STATUS_SOLIC ? x : "RASCUNHO") as StatusSolic;
}

function mapSolic(r: Record<string, unknown>): Solicitacao {
  return {
    codSol: Number(r.codSol),
    titulo: s(r.titulo),
    codParc: n(r.codParc),
    nomeParc: s(r.nomeParc),
    cgcParc: s(r.cgcParc),
    necessidade: s(r.necessidade),
    area: s(r.area),
    dtConclusao: ymd(r.dtConclusao),
    dtPagamento: ymd(r.dtPagamento),
    vlrPrevisto: n(r.vlrPrevisto),
    status: statusDe(r.status),
    revisao: n(r.revisao) ?? 1,
    codUsuSol: Number(r.codUsuSol ?? 0),
    nomeSol: s(r.nomeSol),
    dhSol: ymdHm(r.dhSol),
    nomeAprov: s(r.nomeAprov),
    dhAprov: ymdHm(r.dhAprov),
    parecer: s(r.parecer),
    anexoNome: s(r.anexoNome),
    anexoTam: n(r.anexoTam),
    codNota: n(r.codNota),
  };
}

/* ── Leitura ─────────────────────────────────────────────────── */

/** As solicitações do usuário logado (o servidor filtra pelo CODUSU da sessão). */
export async function listarMinhas(): Promise<ListaMinhas> {
  const r = await chamar<Record<string, unknown>>("listarSolicitacoes", { escopo: "MINHAS", status: "" });
  const lista = Array.isArray(r.solicitacoes) ? (r.solicitacoes as Record<string, unknown>[]) : [];
  return {
    usuarioAtual: Number(r.usuarioAtual ?? 0),
    nomeUsuarioAtual: s(r.nomeUsuarioAtual),
    souAprovador: r.souAprovador === true || s(r.souAprovador).toUpperCase() === "TRUE" || s(r.souAprovador) === "S",
    solicitacoes: lista.map(mapSolic),
  };
}

/** Textos longos e histórico — só no detalhe (o escopo é CLOB). */
export async function obterSolicitacao(codSol: number): Promise<DetalheSolicitacao> {
  const r = await chamar<Record<string, unknown>>("obterSolicitacao", { codSol: String(codSol) });
  const hist = Array.isArray(r.historico) ? (r.historico as Record<string, unknown>[]) : [];
  return {
    escopo: s(r.escopo),
    entregas: s(r.entregas),
    impacto: s(r.impacto),
    anexoNome: s(r.anexoNome),
    anexoTam: n(r.anexoTam),
    historico: hist.map((h) => ({
      dhEvento: ymdHm(h.dhEvento),
      evento: s(h.evento),
      observacao: s(h.observacao),
      revisao: n(h.revisao) ?? 1,
      nomeUsu: s(h.nomeUsu),
    })),
  };
}

export async function baixarAnexo(codSol: number): Promise<{ nome: string; base64: string }> {
  const r = await chamar<Record<string, unknown>>("baixarAnexoSolicitacao", { codSol: String(codSol) });
  return { nome: s(r.anexoNome) || `anexo-${codSol}`, base64: s(r.anexoB64) };
}

/** Fornecedor por nome, CNPJ (só dígitos) ou código exato — no máximo 15, só ativos. */
export async function pesquisarParceiro(termo: string): Promise<Parceiro[]> {
  const r = await chamar<Record<string, unknown>>("pesquisarParceiroSolic", { termo });
  const lista = Array.isArray(r.parceiros) ? (r.parceiros as Record<string, unknown>[]) : [];
  return lista.map((p) => ({ codParc: Number(p.codParc), nomeParc: s(p.nomeParc), cgc: s(p.cgc) }));
}

/* ── Escrita ─────────────────────────────────────────────────── */

export type AcaoSolic = "RASCUNHO" | "ENVIAR";

export type DadosSolicitacao = {
  /** null = criar. */
  codSol: number | null;
  titulo: string;
  codParc: number | null;
  necessidade: string;
  impacto: string;
  area: string;
  /** "YYYY-MM-DD" */
  dtConclusao: string;
  escopo: string;
  entregas: string;
  /** "YYYY-MM-DD" */
  dtPagamento: string;
  vlrPrevisto: number | null;
  /** Só quando o anexo foi TROCADO — sem ele, o servidor preserva o existente. */
  anexo?: { nome: string; base64: string; tamanho: number } | null;
};

export type ResultadoSalvar = { codSol: number; status: StatusSolic; revisao: number };

/**
 * Cria, edita ou reenvia. O servidor decide o STATUS (rascunho, envio, reenvio
 * após ajuste, nova revisão de uma aprovada) — o app só diz a ação.
 * Strings sempre, como o add-on espera.
 */
export async function salvarSolicitacao(d: DadosSolicitacao, acao: AcaoSolic): Promise<ResultadoSalvar> {
  const corpo: Record<string, string> = {
    codSol: d.codSol == null ? "" : String(d.codSol),
    codParc: d.codParc == null ? "" : String(d.codParc),
    titulo: d.titulo.trim(),
    necessidade: d.necessidade.trim(),
    impacto: d.impacto.trim(),
    area: d.area.trim(),
    dtConclusao: d.dtConclusao,
    escopo: d.escopo,
    entregas: d.entregas.trim(),
    dtPagamento: d.dtPagamento,
    vlrPrevisto: d.vlrPrevisto == null ? "" : d.vlrPrevisto.toFixed(2),
    acao,
  };
  if (d.anexo) {
    corpo.anexoNome = d.anexo.nome;
    corpo.anexoB64 = d.anexo.base64;
    corpo.anexoTam = String(d.anexo.tamanho);
  }
  const r = await chamar<Record<string, unknown>>("salvarSolicitacao", corpo);
  return { codSol: Number(r.codSol), status: statusDe(r.status), revisao: n(r.revisao) ?? 1 };
}
