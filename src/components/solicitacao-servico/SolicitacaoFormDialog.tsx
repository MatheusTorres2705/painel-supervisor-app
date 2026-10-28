// src/components/solicitacao-servico/SolicitacaoFormDialog.tsx
// Formulário da Solicitação de Serviço — criar, continuar rascunho, corrigir e
// reenviar, ou editar uma aprovada (nova revisão). Três blocos como a tela do
// ERP: Serviço · Fornecedor e pagamento · Escopo e documentos.
//
// O servidor decide o STATUS; o app só diz a ação (RASCUNHO ou ENVIAR) e
// valida antes, para o erro não aparecer só depois do clique.
import * as React from "react";
import { Check, ChevronsUpDown, FileText, Paperclip, Trash2 } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toBR } from "@/lib/format";
import { mensagemErro } from "@/lib/sankhyaRetorno";
import {
  ANEXO_ACCEPT,
  ANEXO_EXTENSOES,
  ANEXO_MAX_BYTES,
  extensao,
  lerValor,
  moeda,
  prazoPagamento,
  tamanhoLegivel,
  temPrevia,
  validar,
  type ErrosSolic,
} from "@/lib/solicitacaoServico";
import { cn } from "@/lib/utils";
import {
  ErroSolicitacao,
  obterSolicitacao,
  pesquisarParceiro,
  salvarSolicitacao,
  type AcaoSolic,
  type DadosSolicitacao,
  type Parceiro,
  type ResultadoSalvar,
  type Solicitacao,
} from "@/services/solicitacaoServicoService";

type Anexo = { nome: string; base64: string; tamanho: number; url: string };

const TEXTAREA =
  "flex w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50";

/** Lê o arquivo como base64 SEM o prefixo "data:...;base64," — é o que o add-on espera. */
function lerBase64(f: File): Promise<string> {
  return new Promise((ok, falha) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ""));
    r.onerror = () => falha(r.error ?? new Error("Não foi possível ler o arquivo."));
    r.readAsDataURL(f);
  });
}

function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-3 rounded-lg border border-border p-3 sm:p-4">
      <legend className="px-1 text-2xs font-semibold uppercase tracking-wide text-muted-foreground">{titulo}</legend>
      {children}
    </fieldset>
  );
}

export function SolicitacaoFormDialog({
  open,
  onOpenChange,
  base,
  permiteRascunho,
  aviso,
  nomeSolicitante,
  areaSugerida,
  areas,
  onSalvo,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** null = nova solicitação. */
  base: Solicitacao | null;
  permiteRascunho: boolean;
  aviso?: string;
  nomeSolicitante: string;
  /** A última área usada — pré-preenche o pedido novo. */
  areaSugerida: string;
  areas: string[];
  onSalvo: (r: ResultadoSalvar, acao: AcaoSolic) => void;
}) {
  const [titulo, setTitulo] = React.useState("");
  const [area, setArea] = React.useState("");
  const [necessidade, setNecessidade] = React.useState("");
  const [impacto, setImpacto] = React.useState("");
  const [dtConclusao, setDtConclusao] = React.useState("");
  const [parceiro, setParceiro] = React.useState<Parceiro | null>(null);
  const [valorTxt, setValorTxt] = React.useState("");
  const [dtPagamento, setDtPagamento] = React.useState("");
  const [escopo, setEscopo] = React.useState("");
  const [entregas, setEntregas] = React.useState("");
  /** Anexo NOVO escolhido agora — só ele vai no envio (o existente o servidor preserva). */
  const [anexoNovo, setAnexoNovo] = React.useState<Anexo | null>(null);

  const [carregandoDetalhe, setCarregandoDetalhe] = React.useState(false);
  const [enviando, setEnviando] = React.useState<AcaoSolic | null>(null);
  const [erros, setErros] = React.useState<ErrosSolic>({});
  const [erroGeral, setErroGeral] = React.useState<string | null>(null);
  const [sujo, setSujo] = React.useState(false);

  // Busca de fornecedor — no servidor, com espera curta entre teclas.
  const [buscaAberta, setBuscaAberta] = React.useState(false);
  const [termo, setTermo] = React.useState("");
  const [parceiros, setParceiros] = React.useState<Parceiro[]>([]);
  const [buscando, setBuscando] = React.useState(false);

  /* Cada abertura começa do registro (ou vazia): o formulário não herda o rascunho do anterior. */
  React.useEffect(() => {
    if (!open) return;
    setTitulo(base?.titulo ?? "");
    setArea(base ? base.area : areaSugerida);
    setNecessidade(base?.necessidade ?? "");
    setImpacto("");
    setDtConclusao(base?.dtConclusao ?? "");
    setParceiro(base?.codParc != null ? { codParc: base.codParc, nomeParc: base.nomeParc, cgc: base.cgcParc } : null);
    setValorTxt(base?.vlrPrevisto != null ? base.vlrPrevisto.toFixed(2).replace(".", ",") : "");
    setDtPagamento(base?.dtPagamento ?? "");
    setEscopo("");
    setEntregas("");
    setAnexoNovo(null);
    setErros({});
    setErroGeral(null);
    setSujo(false);
    setTermo("");
    setParceiros([]);
    if (!base) return;
    // Os textos longos (escopo é CLOB) só vêm no detalhe.
    let vivo = true;
    setCarregandoDetalhe(true);
    obterSolicitacao(base.codSol)
      .then((d) => {
        if (!vivo) return;
        setImpacto(d.impacto);
        setEscopo(d.escopo);
        setEntregas(d.entregas);
      })
      .catch((e: unknown) => vivo && setErroGeral(mensagemErro(e, "Não foi possível carregar o escopo e as entregas.")))
      .finally(() => vivo && setCarregandoDetalhe(false));
    return () => {
      vivo = false;
    };
  }, [open, base, areaSugerida]);

  // Libera a URL da prévia quando o anexo muda ou o diálogo fecha.
  React.useEffect(() => () => {
    if (anexoNovo) URL.revokeObjectURL(anexoNovo.url);
  }, [anexoNovo]);

  // Proteção contra perda: fechar a aba com o formulário sujo pede confirmação.
  React.useEffect(() => {
    if (!open || !sujo) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [open, sujo]);

  React.useEffect(() => {
    const t = termo.trim();
    if (t.length < 2) {
      setParceiros([]);
      return;
    }
    let vivo = true;
    setBuscando(true);
    const h = window.setTimeout(() => {
      pesquisarParceiro(t)
        .then((ps) => vivo && setParceiros(ps))
        .catch(() => vivo && setParceiros([]))
        .finally(() => vivo && setBuscando(false));
    }, 350);
    return () => {
      vivo = false;
      window.clearTimeout(h);
    };
  }, [termo]);

  const mexeu = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setSujo(true);
  };

  const vlrPrevisto = lerValor(valorTxt);
  const dados: DadosSolicitacao = {
    codSol: base?.codSol ?? null,
    titulo,
    codParc: parceiro?.codParc ?? null,
    necessidade,
    impacto,
    area,
    dtConclusao,
    escopo,
    entregas,
    dtPagamento,
    vlrPrevisto,
    anexo: anexoNovo ? { nome: anexoNovo.nome, base64: anexoNovo.base64, tamanho: anexoNovo.tamanho } : null,
  };

  const escolherArquivo = async (f: File | undefined) => {
    setErros((e) => ({ ...e, anexo: undefined }));
    if (!f) return;
    if (!(ANEXO_EXTENSOES as readonly string[]).includes(extensao(f.name))) {
      setErros((e) => ({ ...e, anexo: `Tipo não aceito. Use ${ANEXO_EXTENSOES.join(", ")}.` }));
      return;
    }
    if (f.size > ANEXO_MAX_BYTES) {
      setErros((e) => ({ ...e, anexo: `O arquivo tem ${tamanhoLegivel(f.size)}; o limite é 5 MB.` }));
      return;
    }
    try {
      const base64 = await lerBase64(f);
      setAnexoNovo({ nome: f.name, base64, tamanho: f.size, url: URL.createObjectURL(f) });
      setSujo(true);
    } catch (e: unknown) {
      setErros((x) => ({ ...x, anexo: mensagemErro(e, "Não foi possível ler o arquivo.") }));
    }
  };

  const enviar = async (acao: AcaoSolic) => {
    if (enviando) return; // trava de duplo envio: o servidor não deduplica criação
    const e = validar(dados, acao);
    setErros((x) => ({ ...e, anexo: x.anexo }));
    if (Object.keys(e).length) {
      setErroGeral(acao === "ENVIAR" ? "Faltam campos obrigatórios para enviar à diretoria." : "Dê um título para salvar o rascunho.");
      return;
    }
    setEnviando(acao);
    setErroGeral(null);
    try {
      const r = await salvarSolicitacao(dados, acao);
      setSujo(false);
      onSalvo(r, acao);
      onOpenChange(false);
    } catch (err: unknown) {
      setErroGeral(err instanceof ErroSolicitacao ? err.message : mensagemErro(err, "Não foi possível gravar a solicitação."));
    } finally {
      setEnviando(null);
    }
  };

  const fechar = (v: boolean) => {
    if (v) return onOpenChange(true);
    if (enviando) return;
    if (sujo && !window.confirm("Descartar as alterações desta solicitação?")) return;
    onOpenChange(false);
  };

  const previa = anexoNovo ? temPrevia(anexoNovo.nome) : null;
  const bloqueado = !!enviando || carregandoDetalhe;
  const titulo_ = base ? `Solicitação nº ${base.codSol}${base.revisao > 1 ? ` · revisão ${base.revisao}` : ""}` : "Nova solicitação de serviço";

  return (
    <Dialog open={open} onOpenChange={fechar}>
      <DialogContent className="flex max-h-[94vh] w-[96vw] max-w-3xl flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle>{titulo_}</DialogTitle>
          <DialogDescription>
            Solicitante: <b className="text-foreground">{nomeSolicitante || "você"}</b>. Campos com * são obrigatórios para enviar à
            diretoria; o rascunho só exige o título.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
          {aviso && <Alert variant="info">{aviso}</Alert>}

          <Bloco titulo="Serviço">
            <Field label="Título" required error={erros.titulo}>
              {(p) => <Input {...p} value={titulo} maxLength={120} onChange={(e) => mexeu(setTitulo)(e.target.value)} disabled={bloqueado} placeholder="Ex.: Manutenção do compressor da linha 3" />}
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Área solicitante" required error={erros.area}>
                {(p) => (
                  <>
                    <Input {...p} list="areas-solic" value={area} maxLength={60} onChange={(e) => mexeu(setArea)(e.target.value)} disabled={bloqueado} />
                    <datalist id="areas-solic">
                      {areas.map((a) => (
                        <option key={a} value={a} />
                      ))}
                    </datalist>
                  </>
                )}
              </Field>
              <Field label="Concluir até" required error={erros.dtConclusao}>
                {(p) => <Input {...p} type="date" value={dtConclusao} onChange={(e) => mexeu(setDtConclusao)(e.target.value)} disabled={bloqueado} />}
              </Field>
            </div>
            <Field label="Necessidade (justificativa)" required error={erros.necessidade} hint="Por que este serviço é preciso — mínimo 10 caracteres">
              {(p) => <textarea {...p} rows={3} maxLength={500} className={TEXTAREA} value={necessidade} onChange={(e) => mexeu(setNecessidade)(e.target.value)} disabled={bloqueado} />}
            </Field>
            <Field label="Impacto se não for feito">
              {(p) => <textarea {...p} rows={2} maxLength={1000} className={TEXTAREA} value={impacto} onChange={(e) => mexeu(setImpacto)(e.target.value)} disabled={bloqueado} />}
            </Field>
          </Bloco>

          <Bloco titulo="Fornecedor e pagamento">
            <Field label="Fornecedor" required error={erros.codParc} hint="Busque por nome, CNPJ ou código">
              {(p) => (
                <Popover open={buscaAberta} onOpenChange={setBuscaAberta}>
                  <PopoverTrigger asChild>
                    <Button {...p} type="button" variant="outline" role="combobox" className="w-full justify-between font-normal" disabled={bloqueado}>
                      <span className="truncate">{parceiro ? `${parceiro.nomeParc}${parceiro.cgc ? ` · ${parceiro.cgc}` : ""}` : "Selecione o fornecedor"}</span>
                      <ChevronsUpDown className="ml-2 h-4 w-4 opacity-60" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" sideOffset={8} className="w-[--radix-popover-trigger-width] p-0">
                    {/* A busca é no servidor: o Command não filtra por conta própria. */}
                    <Command shouldFilter={false}>
                      <CommandInput placeholder="Nome, CNPJ ou código…" value={termo} onValueChange={setTermo} />
                      <CommandList className="max-h-[260px]">
                        <CommandEmpty>
                          {termo.trim().length < 2 ? "Digite ao menos 2 caracteres." : buscando ? "Buscando…" : "Nenhum fornecedor ativo encontrado."}
                        </CommandEmpty>
                        <CommandGroup>
                          {parceiros.map((pc) => (
                            <CommandItem
                              key={pc.codParc}
                              value={String(pc.codParc)}
                              onSelect={() => {
                                setParceiro(pc);
                                setSujo(true);
                                setBuscaAberta(false);
                              }}
                            >
                              <Check className={cn("mr-2 h-4 w-4", parceiro?.codParc === pc.codParc ? "opacity-100" : "opacity-0")} />
                              <span className="min-w-0">
                                <span className="block truncate text-sm">{pc.nomeParc}</span>
                                <span className="block truncate text-2xs text-muted-foreground">
                                  cód. {pc.codParc}
                                  {pc.cgc ? ` · ${pc.cgc}` : ""}
                                </span>
                              </span>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              )}
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Valor previsto (R$)" required error={erros.vlrPrevisto} hint={vlrPrevisto != null && vlrPrevisto > 0 ? moeda(vlrPrevisto) : "Ex.: 10.000,00"}>
                {(p) => <Input {...p} inputMode="decimal" value={valorTxt} onChange={(e) => mexeu(setValorTxt)(e.target.value)} disabled={bloqueado} placeholder="0,00" />}
              </Field>
              <Field label="Pagamento previsto" required error={erros.dtPagamento} hint={dtPagamento ? prazoPagamento(dtPagamento) : "Planejamento — não é vencimento"}>
                {(p) => <Input {...p} type="date" value={dtPagamento} onChange={(e) => mexeu(setDtPagamento)(e.target.value)} disabled={bloqueado} />}
              </Field>
            </div>
          </Bloco>

          <Bloco titulo="Escopo e documentos">
            <Field label="Escopo (detalhamento técnico)">
              {(p) => <textarea {...p} rows={4} className={TEXTAREA} value={escopo} onChange={(e) => mexeu(setEscopo)(e.target.value)} disabled={bloqueado} placeholder={carregandoDetalhe ? "Carregando…" : ""} />}
            </Field>
            <Field label="Entregas previstas">
              {(p) => <textarea {...p} rows={2} maxLength={2000} className={TEXTAREA} value={entregas} onChange={(e) => mexeu(setEntregas)(e.target.value)} disabled={bloqueado} />}
            </Field>
            <Field label="Anexo" error={erros.anexo} hint={`Um arquivo, até 5 MB (${ANEXO_EXTENSOES.join(", ")})`}>
              {(p) => (
                <div className="space-y-2">
                  {base?.anexoNome && !anexoNovo && (
                    <p className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Paperclip className="h-4 w-4" aria-hidden="true" />
                      Anexo atual: <b className="text-foreground">{base.anexoNome}</b> {tamanhoLegivel(base.anexoTam)} — fica como está se você não trocar.
                    </p>
                  )}
                  {anexoNovo ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-md border border-border p-2 text-sm">
                      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">
                        {anexoNovo.nome} <span className="text-muted-foreground">· {extensao(anexoNovo.nome).toUpperCase()} · {tamanhoLegivel(anexoNovo.tamanho)}</span>
                      </span>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setAnexoNovo(null)} disabled={bloqueado}>
                        <Trash2 className="h-4 w-4" /> Tirar
                      </Button>
                    </div>
                  ) : (
                    <Input {...p} type="file" accept={ANEXO_ACCEPT} onChange={(e) => escolherArquivo(e.target.files?.[0])} disabled={bloqueado} className="h-auto py-1.5 text-sm" />
                  )}
                  {anexoNovo && previa === "imagem" && <img src={anexoNovo.url} alt={`Prévia de ${anexoNovo.nome}`} className="max-h-64 rounded-md border border-border object-contain" />}
                  {anexoNovo && previa === "pdf" && <iframe title={`Prévia de ${anexoNovo.nome}`} src={anexoNovo.url} className="h-72 w-full rounded-md border border-border" />}
                </div>
              )}
            </Field>
          </Bloco>

          {/* Conferência viva: o que a diretoria vai ver no topo da fila. */}
          <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
            <p className="mb-1 text-2xs font-semibold uppercase tracking-wide text-muted-foreground">Resumo</p>
            <p>
              <b>{parceiro?.nomeParc || "Fornecedor a escolher"}</b> · {vlrPrevisto != null && vlrPrevisto > 0 ? moeda(vlrPrevisto) : "valor a informar"}
            </p>
            <p className="text-muted-foreground">
              Pagamento {dtPagamento ? `em ${toBR(dtPagamento)} (${prazoPagamento(dtPagamento)})` : "a informar"} · conclusão {dtConclusao ? `até ${toBR(dtConclusao)}` : "a informar"}
            </p>
          </div>

          {erroGeral && (
            <Alert variant="destructive" title="Não foi gravado">
              {erroGeral}
            </Alert>
          )}
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="outline" onClick={() => fechar(false)} disabled={!!enviando}>
            Cancelar
          </Button>
          <div className="flex flex-wrap gap-2">
            {permiteRascunho && (
              <Button variant="secondary" onClick={() => enviar("RASCUNHO")} disabled={bloqueado}>
                {enviando === "RASCUNHO" ? "Salvando…" : "Salvar rascunho"}
              </Button>
            )}
            <Button onClick={() => enviar("ENVIAR")} disabled={bloqueado}>
              {enviando === "ENVIAR" ? "Enviando…" : base && base.status !== "RASCUNHO" ? "Reenviar à diretoria" : "Enviar à diretoria"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
