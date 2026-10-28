// src/pages/SolicitacoesServicoPage.tsx
// Solicitação de Serviço — o lado do SOLICITANTE: ver as próprias
// solicitações, acompanhar o status e o retorno da diretoria, criar uma nova,
// continuar rascunho, corrigir e reenviar.
//
// A diretoria decide na tela de Aprovação do ERP (add-on
// nxboats-nfse-nacional). Leitura e escrita passam pelos endpoints do add-on
// (services/solicitacaoServicoService) — nunca por save direto na tabela.
import * as React from "react";
import { ClipboardPen, Eye, MessageSquareWarning, Plus, RefreshCw, Search } from "lucide-react";

import { PageHeader } from "@/components/patterns/PageHeader";
import { StatCard } from "@/components/patterns/StatCard";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/use-toast";
import { SolicitacaoDetalheDialog } from "@/components/solicitacao-servico/SolicitacaoDetalheDialog";
import { SolicitacaoFormDialog } from "@/components/solicitacao-servico/SolicitacaoFormDialog";
import { toBR } from "@/lib/format";
import { mensagemErro } from "@/lib/sankhyaRetorno";
import { aguardaHa, areasUsadas, edicaoDe, moeda, prazoPagamento, temRetorno, type Edicao } from "@/lib/solicitacaoServico";
import { cn } from "@/lib/utils";
import {
  STATUS_SOLIC,
  listarMinhas,
  type ListaMinhas,
  type Solicitacao,
  type StatusSolic,
} from "@/services/solicitacaoServicoService";

/** Grupos do filtro — "com retorno" junta o que pede ação do solicitante. */
type Filtro = "todas" | "acao" | "aguardando" | "aprovadas" | "encerradas";
const FILTROS: { id: Filtro; rotulo: string; status: StatusSolic[] | null }[] = [
  { id: "todas", rotulo: "Todas", status: null },
  { id: "acao", rotulo: "Precisam de mim", status: ["RASCUNHO", "DEVOLVIDA", "REPROVADA"] },
  { id: "aguardando", rotulo: "Aguardando aprovação", status: ["SOLICITADA"] },
  { id: "aprovadas", rotulo: "Aprovadas", status: ["APROVADA"] },
  { id: "encerradas", rotulo: "Atendidas", status: ["ATENDIDA"] },
];

const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function SolicitacoesServicoPage() {
  const { success } = useToast();
  const [dados, setDados] = React.useState<ListaMinhas | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [erro, setErro] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);
  const [filtro, setFiltro] = React.useState<Filtro>("todas");
  const [busca, setBusca] = React.useState("");

  const [consultando, setConsultando] = React.useState<Solicitacao | null>(null);
  const [form, setForm] = React.useState<{ base: Solicitacao | null; edicao: Edicao } | null>(null);

  React.useEffect(() => {
    let vivo = true;
    setLoading(true);
    setErro(null);
    listarMinhas()
      .then((d) => vivo && setDados(d))
      .catch((e: unknown) => vivo && setErro(mensagemErro(e, "Não foi possível carregar as solicitações.")))
      .finally(() => vivo && setLoading(false));
    return () => {
      vivo = false;
    };
  }, [tick]);

  const recarregar = React.useCallback(() => setTick((t) => t + 1), []);
  const lista = React.useMemo(() => dados?.solicitacoes ?? [], [dados]);
  const usuario = dados?.usuarioAtual ?? 0;
  const areas = React.useMemo(() => areasUsadas(lista), [lista]);

  const contagem = (f: (typeof FILTROS)[number]) => (f.status ? lista.filter((s) => f.status!.includes(s.status)).length : lista.length);
  const visiveis = React.useMemo(() => {
    const f = FILTROS.find((x) => x.id === filtro)!;
    const termos = norm(busca).split(/\s+/).filter(Boolean);
    return lista.filter(
      (s) =>
        (!f.status || f.status.includes(s.status)) &&
        termos.every((t) => norm(`${s.codSol} ${s.titulo} ${s.nomeParc} ${s.area}`).includes(t))
    );
  }, [lista, filtro, busca]);

  const precisamDeMim = lista.filter((s) => s.status === "DEVOLVIDA" || s.status === "REPROVADA").length;
  const aguardando = lista.filter((s) => s.status === "SOLICITADA");
  const valorAguardando = aguardando.reduce((a, s) => a + (s.vlrPrevisto ?? 0), 0);

  const abrirNovo = () => setForm({ base: null, edicao: { rotulo: "Nova", permiteRascunho: true } });
  const abrirEdicao = (s: Solicitacao) => {
    const e = edicaoDe(s, usuario);
    if (e) setForm({ base: s, edicao: e });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Solicitação de Serviço"
        description="Peça a contratação de um serviço para a diretoria aprovar e acompanhe cada pedido até a NFS-e."
        actions={
          <>
            <Button variant="ghost" size="icon-sm" onClick={recarregar} aria-label="Atualizar">
              <RefreshCw className="h-4 w-4" />
            </Button>
            <Button onClick={abrirNovo} disabled={loading && !dados}>
              <Plus className="h-4 w-4" /> Nova solicitação
            </Button>
          </>
        }
      />

      {erro && (
        <Alert variant="destructive" title="Não foi possível carregar">
          {erro}
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <StatCard
          icon={MessageSquareWarning}
          label="Devolvidas ou reprovadas"
          value={String(precisamDeMim)}
          detail={precisamDeMim ? "a diretoria pediu ajuste — veja o retorno" : "nada esperando por você"}
          tone={precisamDeMim ? "warning" : undefined}
          loading={loading}
          onClick={precisamDeMim ? () => setFiltro("acao") : undefined}
        />
        <StatCard
          icon={ClipboardPen}
          label="Aguardando aprovação"
          value={String(aguardando.length)}
          detail={aguardando.length ? `${moeda(valorAguardando)} em análise` : "nenhuma na fila da diretoria"}
          loading={loading}
          onClick={aguardando.length ? () => setFiltro("aguardando") : undefined}
        />
        <StatCard icon={Eye} label="Total de solicitações" value={String(lista.length)} detail={dados?.nomeUsuarioAtual ? `de ${dados.nomeUsuarioAtual}` : ""} loading={loading} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por situação">
          {FILTROS.map((f) => (
            <Chip key={f.id} ativo={filtro === f.id} onClick={() => setFiltro(f.id)}>
              {f.rotulo}
              <Badge variant={filtro === f.id ? "secondary" : "muted"} className="ml-1.5">
                {contagem(f)}
              </Badge>
            </Chip>
          ))}
        </div>
        <div className="relative ml-auto w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nº, título, fornecedor ou área…" className="pl-9" aria-label="Buscar solicitação" />
        </div>
      </div>

      <div className="space-y-3">
        {loading && !dados ? (
          Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28 w-full" />)
        ) : visiveis.length === 0 ? (
          <Card className="px-4 py-10 text-center text-sm text-muted-foreground">
            {lista.length === 0 ? (
              <>
                Você ainda não fez nenhuma solicitação.{" "}
                <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={abrirNovo}>
                  Fazer a primeira
                </button>
              </>
            ) : (
              "Nenhuma solicitação com esse filtro."
            )}
          </Card>
        ) : (
          visiveis.map((s) => {
            const st = STATUS_SOLIC[s.status];
            const edicao = edicaoDe(s, usuario);
            const retorno = temRetorno(s.status) && !!s.parecer;
            return (
              <Card key={s.codSol} className={cn("p-4", (s.status === "DEVOLVIDA" || s.status === "REPROVADA") && "border-warning/40")}>
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tabular text-2xs text-muted-foreground">nº {s.codSol}{s.revisao > 1 ? ` · rev. ${s.revisao}` : ""}</span>
                      <Badge variant={st.tom}>{st.rotulo}</Badge>
                    </div>
                    <p className="mt-1 truncate font-medium text-foreground">{s.titulo}</p>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {s.nomeParc || "fornecedor a escolher"} · {moeda(s.vlrPrevisto)}
                      {s.area ? ` · ${s.area}` : ""}
                    </p>
                    <p className="mt-0.5 text-2xs text-muted-foreground">
                      {s.dtPagamento ? `${toBR(s.dtPagamento)} — ${prazoPagamento(s.dtPagamento)}` : "pagamento a informar"}
                      {s.status === "SOLICITADA" && s.dhSol ? ` · ${aguardaHa(s.dhSol)}` : ""}
                      {s.status === "ATENDIDA" && s.codNota != null ? ` · NFS-e ${s.codNota}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => setConsultando(s)}>
                      Consultar
                    </Button>
                    {edicao && (
                      <Button size="sm" onClick={() => abrirEdicao(s)}>
                        {edicao.rotulo}
                      </Button>
                    )}
                  </div>
                </div>
                {retorno && (
                  <div
                    className={cn(
                      "mt-3 rounded-md border px-3 py-2 text-sm",
                      s.status === "APROVADA" ? "border-success/30 bg-success-subtle" : s.status === "REPROVADA" ? "border-destructive/30 bg-destructive-subtle" : "border-warning/30 bg-warning-subtle"
                    )}
                  >
                    <p className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Retorno da diretoria{s.nomeAprov ? ` · ${s.nomeAprov}` : ""}
                    </p>
                    <p className="whitespace-pre-wrap">{s.parecer}</p>
                  </div>
                )}
              </Card>
            );
          })
        )}
      </div>

      <SolicitacaoDetalheDialog
        sol={consultando}
        edicao={consultando ? edicaoDe(consultando, usuario) : null}
        onFechar={() => setConsultando(null)}
        onEditar={() => {
          const s = consultando;
          setConsultando(null);
          if (s) abrirEdicao(s);
        }}
      />

      <SolicitacaoFormDialog
        open={!!form}
        onOpenChange={(v) => !v && setForm(null)}
        base={form?.base ?? null}
        permiteRascunho={form?.edicao.permiteRascunho ?? true}
        aviso={form?.edicao.aviso}
        nomeSolicitante={dados?.nomeUsuarioAtual ?? ""}
        areaSugerida={areas[0] ?? ""}
        areas={areas}
        onSalvo={(r, acao) => {
          success(
            acao === "RASCUNHO" ? `Rascunho nº ${r.codSol} salvo` : `Solicitação nº ${r.codSol} enviada`,
            acao === "RASCUNHO" ? "Ele só aparece para você até ser enviado." : `Agora está com a diretoria (${STATUS_SOLIC[r.status].rotulo.toLowerCase()}).`
          );
          recarregar();
        }}
      />
    </div>
  );
}
