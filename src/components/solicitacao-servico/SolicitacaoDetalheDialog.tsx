// src/components/solicitacao-servico/SolicitacaoDetalheDialog.tsx
// Consulta de uma solicitação: os campos, o retorno da diretoria em destaque,
// o anexo e o histórico completo (NXBNFSESOLHIST) — que é onde ficam as
// decisões anteriores quando a solicitação é reenviada ou revisada.
import * as React from "react";
import { Download, Paperclip } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { toBR } from "@/lib/format";
import { mensagemErro } from "@/lib/sankhyaRetorno";
import { mimeDe, moeda, prazoPagamento, tamanhoLegivel, temPrevia, temRetorno, type Edicao } from "@/lib/solicitacaoServico";
import {
  EVENTO_SOLIC,
  STATUS_SOLIC,
  baixarAnexo,
  obterSolicitacao,
  type DetalheSolicitacao,
  type Solicitacao,
} from "@/services/solicitacaoServicoService";

/** "YYYY-MM-DD HH:mm" → "DD/MM/YYYY HH:mm" */
const dataHora = (v: string) => (v ? `${toBR(v.slice(0, 10))}${v.length > 10 ? ` ${v.slice(11, 16)}` : ""}` : "—");

function Linha({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-0.5 sm:grid-cols-[11rem_1fr] sm:gap-3">
      <dt className="text-2xs font-medium uppercase tracking-wide text-muted-foreground sm:pt-0.5">{rotulo}</dt>
      <dd className="whitespace-pre-wrap break-words text-sm text-foreground">{children || <span className="text-muted-foreground">—</span>}</dd>
    </div>
  );
}

export function SolicitacaoDetalheDialog({
  sol,
  edicao,
  onFechar,
  onEditar,
}: {
  sol: Solicitacao | null;
  edicao: Edicao | null;
  onFechar: () => void;
  onEditar: () => void;
}) {
  const [det, setDet] = React.useState<DetalheSolicitacao | null>(null);
  const [erro, setErro] = React.useState<string | null>(null);
  const [baixando, setBaixando] = React.useState(false);
  const [previa, setPrevia] = React.useState<{ url: string; tipo: "pdf" | "imagem" } | null>(null);

  React.useEffect(() => {
    setDet(null);
    setErro(null);
    setPrevia(null);
    if (!sol) return;
    let vivo = true;
    obterSolicitacao(sol.codSol)
      .then((d) => vivo && setDet(d))
      .catch((e: unknown) => vivo && setErro(mensagemErro(e, "Não foi possível carregar o detalhe.")));
    return () => {
      vivo = false;
    };
  }, [sol]);

  React.useEffect(() => () => {
    if (previa) URL.revokeObjectURL(previa.url);
  }, [previa]);

  /** Baixa o anexo; PDF e imagem também abrem prévia aqui mesmo. */
  const abrirAnexo = async () => {
    if (!sol) return;
    setBaixando(true);
    try {
      const { nome, base64 } = await baixarAnexo(sol.codSol);
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: mimeDe(nome) }));
      const tipo = temPrevia(nome);
      if (tipo) setPrevia({ url, tipo });
      const a = document.createElement("a");
      a.href = url;
      a.download = nome;
      a.click();
      if (!tipo) window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e: unknown) {
      setErro(mensagemErro(e, "Não foi possível baixar o anexo."));
    } finally {
      setBaixando(false);
    }
  };

  const st = sol ? STATUS_SOLIC[sol.status] : null;
  const anexoNome = det?.anexoNome || sol?.anexoNome || "";

  return (
    <Dialog open={!!sol} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="flex max-h-[94vh] w-[96vw] max-w-3xl flex-col overflow-hidden">
        {sol && st && (
          <>
            <DialogHeader>
              <DialogTitle className="flex flex-wrap items-center gap-2">
                Solicitação nº {sol.codSol}
                {sol.revisao > 1 && <span className="text-sm font-normal text-muted-foreground">revisão {sol.revisao}</span>}
                <Badge variant={st.tom}>{st.rotulo}</Badge>
              </DialogTitle>
              <DialogDescription>{sol.titulo}</DialogDescription>
            </DialogHeader>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
              {temRetorno(sol.status) && sol.parecer && (
                <Alert
                  variant={sol.status === "APROVADA" ? "success" : sol.status === "REPROVADA" ? "destructive" : "warning"}
                  title={`Retorno da diretoria${sol.nomeAprov ? ` — ${sol.nomeAprov}` : ""}${sol.dhAprov ? `, ${dataHora(sol.dhAprov)}` : ""}`}
                >
                  {sol.parecer}
                </Alert>
              )}
              {sol.status === "ATENDIDA" && sol.codNota != null && <Alert variant="success">Atendida pela NFS-e de código {sol.codNota}.</Alert>}

              <dl className="space-y-2.5">
                <Linha rotulo="Fornecedor">{sol.nomeParc ? `${sol.nomeParc}${sol.cgcParc ? ` · ${sol.cgcParc}` : ""}` : ""}</Linha>
                <Linha rotulo="Valor previsto">{moeda(sol.vlrPrevisto)}</Linha>
                <Linha rotulo="Pagamento previsto">{sol.dtPagamento ? `${toBR(sol.dtPagamento)} · ${prazoPagamento(sol.dtPagamento)}` : ""}</Linha>
                <Linha rotulo="Concluir até">{sol.dtConclusao ? toBR(sol.dtConclusao) : ""}</Linha>
                <Linha rotulo="Área">{sol.area}</Linha>
                <Linha rotulo="Necessidade">{sol.necessidade}</Linha>
                <Linha rotulo="Impacto">{det ? det.impacto : <Skeleton className="h-4 w-48" />}</Linha>
                <Linha rotulo="Escopo">{det ? det.escopo : <Skeleton className="h-4 w-64" />}</Linha>
                <Linha rotulo="Entregas">{det ? det.entregas : <Skeleton className="h-4 w-40" />}</Linha>
                <Linha rotulo="Anexo">
                  {anexoNome ? (
                    <Button size="sm" variant="outline" onClick={abrirAnexo} disabled={baixando}>
                      <Paperclip className="h-4 w-4" /> {anexoNome} {tamanhoLegivel(det?.anexoTam ?? sol.anexoTam)}
                      <Download className="h-3.5 w-3.5 opacity-70" />
                    </Button>
                  ) : (
                    ""
                  )}
                </Linha>
                <Linha rotulo="Solicitada por">{`${sol.nomeSol || "você"} · ${dataHora(sol.dhSol)}`}</Linha>
              </dl>

              {previa?.tipo === "imagem" && <img src={previa.url} alt={`Prévia de ${anexoNome}`} className="max-h-80 rounded-md border border-border object-contain" />}
              {previa?.tipo === "pdf" && <iframe title={`Prévia de ${anexoNome}`} src={previa.url} className="h-96 w-full rounded-md border border-border" />}

              <div>
                <p className="mb-2 text-2xs font-semibold uppercase tracking-wide text-muted-foreground">Histórico</p>
                {!det && !erro ? (
                  <div className="space-y-2">
                    <Skeleton className="h-10" />
                    <Skeleton className="h-10" />
                  </div>
                ) : det && det.historico.length > 0 ? (
                  <ol className="space-y-2 border-l border-border pl-4">
                    {det.historico.map((h, i) => (
                      <li key={`${h.dhEvento}-${i}`} className="relative">
                        <span className="absolute -left-[1.3rem] top-1.5 h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
                        <p className="text-sm">
                          <b>{EVENTO_SOLIC[h.evento] ?? h.evento}</b>
                          {h.revisao > 1 && <span className="text-muted-foreground"> · revisão {h.revisao}</span>}
                        </p>
                        <p className="text-2xs text-muted-foreground">
                          {dataHora(h.dhEvento)}
                          {h.nomeUsu ? ` · ${h.nomeUsu}` : ""}
                        </p>
                        {h.observacao && <p className="mt-0.5 whitespace-pre-wrap text-sm text-muted-foreground">{h.observacao}</p>}
                      </li>
                    ))}
                  </ol>
                ) : (
                  !erro && <p className="text-sm text-muted-foreground">Sem eventos registrados.</p>
                )}
              </div>

              {erro && <Alert variant="destructive">{erro}</Alert>}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={onFechar}>
                Fechar
              </Button>
              {edicao && <Button onClick={onEditar}>{edicao.rotulo}</Button>}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
