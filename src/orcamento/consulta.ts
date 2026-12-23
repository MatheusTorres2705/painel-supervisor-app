// src/orcamento/consulta.ts
// Leitura genérica do /api/obter-reg para a pasta orcamento/, que é uma CÓPIA
// das contas do painel-diretoria (Orçamento por área e CAPEX). A cópia existe
// para os números da página "Meu orçamento" baterem com os da diretoria: quem
// mudar uma regra lá precisa mudar aqui também (ver docs/MEU-ORCAMENTO.md).
//
// Duas diferenças do `obterReg` deste projeto, as mesmas da diretoria:
//  1. Página de 5.000 linhas e a resposta lida nas duas formas (objeto ou vetor).
//  2. A API do Sankhya repete, no início da 2ª página, a última linha da 1ª
//     (LN 5000): conferido na diretoria em 22/12/2026, toda leitura com mais
//     de uma página vinha com uma linha em dobro. Fica a primeira de cada LN.
import { api } from "@/lib/api";

/** A empresa das consultas do orçamento. */
export const CODEMP = 1;

export const n = (v: unknown) => (v == null || v === "" ? 0 : Number(v));
export const s = (v: unknown) => (v == null ? "" : String(v).trim());
export const nOuNull = (v: unknown) => (v == null || v === "" ? null : Number(v));

export function getAny(row: Record<string, unknown>, key: string) {
  if (!row) return undefined;
  if (key in row) return row[key];
  const up = key.toUpperCase(), low = key.toLowerCase();
  return up in row ? row[up] : low in row ? row[low] : undefined;
}

export function semLinhaRepetida(rows: unknown[]): unknown[] {
  const vistos = new Set<unknown>();
  return rows.filter(r => {
    const o = r && typeof r === "object" && !Array.isArray(r) ? (r as Record<string, unknown>) : null;
    const ln = o ? (o.LN ?? o.ln) : undefined;
    if (ln == null) return true;
    if (vistos.has(ln)) return false;
    vistos.add(ln);
    return true;
  });
}

async function obterRegOrcamento(consulta: string, opts?: { pageSize?: number; maxPages?: number }): Promise<unknown[]> {
  const { data } = await api.post<{ rows?: unknown[]; items?: unknown[] }>("/api/obter-reg", {
    consulta,
    pageSize: opts?.pageSize ?? 5000,
    maxPages: opts?.maxPages ?? 5,
  });
  const rows = Array.isArray(data?.rows) ? data.rows : Array.isArray(data?.items) ? data.items : [];
  return semLinhaRepetida(rows);
}

/**
 * SELECT montado a partir da lista de colunas, para que uma resposta em vetor
 * seja lida pela mesma ordem.
 */
export async function selecionar(cols: string[], resto: string, opts?: { pageSize?: number; maxPages?: number }) {
  const sql = `SELECT ${cols.join(", ")} ${resto}`;
  const nomes = cols.map(c => c.split(/\s+AS\s+|\s+/i).pop()!.replace(/^.*\./, ""));
  const rows = await obterRegOrcamento(sql, opts);
  return rows.map((r): Record<string, unknown> =>
    Array.isArray(r) ? Object.fromEntries(nomes.map((c, i) => [c, r[i]])) : (r as Record<string, unknown>),
  );
}

export const pad2 = (x: number) => String(x).padStart(2, "0");

/** Primeiro dia de um mês, no formato que o Oracle espera aqui. */
export const primeiroDia = (m: { ano: number; mes: number }) => `TO_DATE('01/${pad2(m.mes)}/${Number(m.ano)}', 'DD/MM/YYYY')`;

export const erroDe = (e: unknown) => String((e as Error)?.message ?? e);
