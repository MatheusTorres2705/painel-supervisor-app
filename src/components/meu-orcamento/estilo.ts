// src/components/meu-orcamento/estilo.ts
// Constantes e leituras comuns da página "Meu orçamento" (fora do arquivo de
// componentes, para o HMR do Vite: arquivo de componente só exporta componente).
import { brl, brlAuto, DASH } from "@/lib/formatDiretoria";
import type { Tone } from "@/lib/tone";

/* Tabela: o mesmo cabeçalho e zebra das outras páginas (AbsenteismoPage). */
export const TH = "px-3 py-2 font-medium";
export const THN = "whitespace-nowrap px-3 py-2 text-right font-medium";
export const THEAD_CLS = "sticky top-0 z-10 bg-muted";
export const THEAD_TR = "border-b border-border text-left text-2xs uppercase tracking-wide text-muted-foreground";
export const TD = "px-3 py-2";
export const TDN = "tabular whitespace-nowrap px-3 py-2 text-right";
export const zebra = (i: number) => (i % 2 === 0 ? "bg-card" : "bg-muted/30");

/** Valor completo com sinal: "+R$ 1.234,00" / "−R$ 1.234,00". Para desvio e impacto. */
export const brlSinal = (v: number | null | undefined, o?: { decimals?: 0 | 2 }) =>
  v == null ? DASH : Math.abs(v) < 0.005 ? brl(0, o) : v > 0 ? `+${brl(v, o)}` : brl(v, o);

/** Abreviado com sinal, para KPI: "+R$ 1,2 mi" / "−R$ 87.400". */
export const brlAutoSinal = (v: number | null | undefined) =>
  v == null ? DASH : Math.abs(v) < 0.5 ? brlAuto(0) : v > 0 ? `+${brlAuto(v)}` : brlAuto(v);

/** Desvio de custo (realizado − orçado): acima é ruim; perto de zero, neutro. */
export const tomDoDesvio = (d: number | null): Tone =>
  d == null || Math.abs(d) < 0.5 ? "neutral" : d > 0 ? "danger" : "success";

/** Impacto no resultado: negativo tira do EBIT. */
export const tomDoImpacto = (v: number | null): Tone =>
  v == null || Math.abs(v) < 0.5 ? "neutral" : v < 0 ? "danger" : "success";
