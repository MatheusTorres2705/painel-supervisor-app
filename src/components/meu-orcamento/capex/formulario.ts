// src/components/meu-orcamento/capex/formulario.ts
// Leituras comuns do formulário da One Page (fora dos arquivos de componente,
// para o HMR do Vite). Cópia de painel-diretoria (components/capex/comum.tsx,
// CronogramaEditor.tsx e components/ui/editable-grid.tsx: lerNumero).
import { DASH, num } from "@/lib/formatDiretoria";
import type { Tone } from "@/lib/tone";
import type { Retorno, StatusCapex } from "@/orcamento/capex";

/** Número digitado em pt-BR: "1.234,56", "1234,5", "R$ 1.000". `null` se vazio ou inválido. */
export function lerNumero(texto: string): number | null {
  const t = texto.replace(/R\$|%|\s/g, "").replace(/−/g, "-");
  if (t === "" || t === "-") return null;
  let norm: string;
  if (t.includes(",")) norm = t.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) norm = t.replace(/\./g, "");
  else norm = t;
  const v = Number(norm);
  return Number.isFinite(v) ? v : null;
}

export const paraTexto = (v: number | null | undefined) => (v == null ? "" : String(v).replace(".", ","));
export const lido = (t: string) => (t.trim() ? lerNumero(t) : null);
export const invalido = (t: string) => t.trim() !== "" && lerNumero(t) == null;

/** "DD/MM/YYYY" do Sankhya ↔ "YYYY-MM-DD" do campo de data. */
export const brParaIso = (d: string) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(d); return m ? `${m[3]}-${m[2]}-${m[1]}` : ""; };
export const isoParaBr = (d: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
const pad2 = (x: number) => String(x).padStart(2, "0");
export const isoLocal = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/** HRN com duas casas abaixo de 10 (2,11), inteiro acima (512). */
export const fmtHrn = (h: number | null | undefined) => (h == null ? DASH : num(h, { decimals: h < 10 ? 2 : 0 }));

export function fmtPayback(r: Retorno | null): string {
  if (!r) return DASH;
  if (r.paybackMeses == null) return "sem payback";
  return `${num(r.paybackMeses, { decimals: 1 })} meses`;
}

/** Aguardando e devolvida pedem ação de alguém; aprovado é o que anda. */
export const TOM_STATUS: Record<StatusCapex, Tone> = {
  R: "neutral", E: "warning", V: "warning", A: "success", N: "danger", C: "neutral", X: "neutral",
};

export type MarcoForm = {
  /** Chave da linha na tela; não vai ao Sankhya. */
  chave: string;
  /** SEQ gravado; `null` = marco novo. */
  seq: number | null;
  marco: string;
  /** "YYYY-MM-DD" ou "". */
  dtMarco: string;
  dtPagto: string;
  valor: string;
};

let proxChave = 0;
export const novoMarco = (m?: Partial<MarcoForm>): MarcoForm => ({
  chave: `m${++proxChave}`, seq: null, marco: "", dtMarco: "", dtPagto: "", valor: "", ...m,
});

export const campoCls = "flex h-10 w-full rounded-md border border-input bg-card px-3 py-1 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive";
export const areaCls = "w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
