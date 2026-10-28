// src/lib/solicitacaoServico.ts
// Regras da Solicitação de Serviço que o app aplica ANTES de chamar o
// servidor — sem React e sem rede. O servidor (add-on nxboats-nfse-nacional)
// valida tudo de novo: aqui é para o usuário não descobrir o erro só depois do
// clique, e para a tela mostrar só as ações que o status permite.
import { brl } from "@/lib/formatDiretoria";
import { toBR, todayYMD } from "@/lib/format";
import type { AcaoSolic, DadosSolicitacao, Solicitacao, StatusSolic } from "@/services/solicitacaoServicoService";

/* ── Validação por ação (spec §4.1) ─────────────────────────────
   RASCUNHO exige só o título (≥ 3). ENVIAR exige título, fornecedor,
   necessidade (≥ 10), área, data de conclusão, valor > 0 e data de pagamento. */

export type CampoSolic = "titulo" | "codParc" | "necessidade" | "area" | "dtConclusao" | "vlrPrevisto" | "dtPagamento" | "anexo";
export type ErrosSolic = Partial<Record<CampoSolic, string>>;

export function validar(d: DadosSolicitacao, acao: AcaoSolic): ErrosSolic {
  const e: ErrosSolic = {};
  if (d.titulo.trim().length < 3) e.titulo = "Dê um título de pelo menos 3 letras.";
  if (acao === "RASCUNHO") return e;
  if (d.codParc == null) e.codParc = "Escolha o fornecedor.";
  if (d.necessidade.trim().length < 10) e.necessidade = "Explique a necessidade em pelo menos 10 caracteres.";
  if (!d.area.trim()) e.area = "Informe a área solicitante.";
  if (!d.dtConclusao) e.dtConclusao = "Informe quando o serviço precisa estar concluído.";
  if (d.vlrPrevisto == null || !(d.vlrPrevisto > 0)) e.vlrPrevisto = "Informe o valor previsto, maior que zero.";
  if (!d.dtPagamento) e.dtPagamento = "Informe a data prevista de pagamento.";
  return e;
}

/* ── Anexo (spec §4.5) ────────────────────────────────────────── */

export const ANEXO_MAX_BYTES = 5 * 1024 * 1024;
export const ANEXO_EXTENSOES = ["pdf", "png", "jpg", "jpeg", "gif", "webp", "xlsx", "docx"] as const;
export const ANEXO_ACCEPT = ANEXO_EXTENSOES.map((x) => `.${x}`).join(",");

export function extensao(nome: string): string {
  return nome.split(".").pop()?.toLowerCase() ?? "";
}

/** Só PDF e imagem têm prévia no app; o resto é baixar. */
export function temPrevia(nome: string): "pdf" | "imagem" | null {
  const ext = extensao(nome);
  if (ext === "pdf") return "pdf";
  if (["png", "jpg", "jpeg", "gif", "webp"].includes(ext)) return "imagem";
  return null;
}

export function mimeDe(nome: string): string {
  const ext = extensao(nome);
  return (
    {
      pdf: "application/pdf",
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      gif: "image/gif",
      webp: "image/webp",
      xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    } as Record<string, string>
  )[ext] ?? "application/octet-stream";
}

export function tamanhoLegivel(bytes: number | null | undefined): string {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

/* ── O que cada status permite (spec §2) ─────────────────────── */

export type Edicao = {
  /** Texto do botão que abre o formulário. */
  rotulo: string;
  /** "Salvar rascunho" só existe para o próprio rascunho (e para o pedido novo). */
  permiteRascunho: boolean;
  /** Aviso no formulário sobre o que o envio vai fazer. */
  aviso?: string;
};

/**
 * Como o DONO pode mexer na solicitação, ou `null` se não pode (ATENDIDA, ou
 * de outra pessoa). O servidor valida de novo; aqui é só para mostrar o botão certo.
 */
export function edicaoDe(sol: Solicitacao, usuarioAtual: number): Edicao | null {
  if (sol.codUsuSol !== usuarioAtual) return null;
  switch (sol.status) {
    case "RASCUNHO":
      return { rotulo: "Continuar", permiteRascunho: true };
    case "SOLICITADA":
      return {
        rotulo: "Editar",
        permiteRascunho: false,
        aviso: "Ela está com a diretoria. A alteração fica registrada no histórico e a solicitação continua aguardando aprovação — não volta para rascunho.",
      };
    case "DEVOLVIDA":
      return { rotulo: "Corrigir e reenviar", permiteRascunho: false, aviso: "Ajuste o que a diretoria pediu e reenvie." };
    case "REPROVADA":
      return { rotulo: "Corrigir e reenviar", permiteRascunho: false, aviso: "A diretoria reprovou. Corrija e reenvie, se fizer sentido." };
    case "APROVADA":
      return {
        rotulo: "Editar",
        permiteRascunho: false,
        aviso: "Já está aprovada. Qualquer alteração gera uma NOVA REVISÃO e volta para a fila da diretoria — a aprovação anterior fica no histórico.",
      };
    case "ATENDIDA":
      return null;
  }
}

/** O retorno da diretoria aparece em destaque nesses status. */
export function temRetorno(status: StatusSolic): boolean {
  return status === "DEVOLVIDA" || status === "REPROVADA" || status === "APROVADA";
}

/* ── Formatos pt-BR (spec §4.7) ──────────────────────────────── */

/** "10.000,00", "10000,5", "10000.50" → número; vazio ou inválido → null. */
export function lerValor(texto: string): number | null {
  const t = texto.trim().replace(/\s|R\$/g, "");
  if (!t) return null;
  const normal = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  const v = Number(normal);
  return Number.isFinite(v) ? v : null;
}

export const moeda = (v: number | null | undefined) => (v == null ? "—" : brl(v, { decimals: 2 }));

/** Dias inteiros de hoje até `ymd` (negativo = passou). */
export function diasAte(ymd: string, hoje = todayYMD()): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [a, b] = [hoje, ymd].map((x) => {
    const [y, m, d] = x.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  });
  return Math.round((b - a) / 86_400_000);
}

/**
 * Data de pagamento é PLANEJAMENTO, nunca dívida: data passada vira "planejado
 * para dd/mm (data anterior a hoje)", e não "vencido".
 */
export function prazoPagamento(ymd: string, hoje = todayYMD()): string {
  const d = diasAte(ymd, hoje);
  if (d == null) return "";
  if (d < 0) return `planejado para ${toBR(ymd).slice(0, 5)} (data anterior a hoje)`;
  if (d === 0) return "pagamento previsto para hoje";
  return `pagamento previsto em ${d} ${d === 1 ? "dia" : "dias"}`;
}

/** Há quantos dias está com a diretoria (a partir da criação/envio). */
export function aguardaHa(dh: string, hoje = todayYMD()): string {
  const d = diasAte(dh.slice(0, 10), hoje);
  if (d == null) return "";
  const passados = -d;
  if (passados <= 0) return "aguarda desde hoje";
  return `aguarda há ${passados} ${passados === 1 ? "dia" : "dias"}`;
}

/** A última área usada vira sugestão do campo (spec §3.1, AREA). */
export function areasUsadas(lista: Solicitacao[]): string[] {
  const vistas = new Set<string>();
  for (const s of lista) if (s.area.trim()) vistas.add(s.area.trim());
  return [...vistas];
}
