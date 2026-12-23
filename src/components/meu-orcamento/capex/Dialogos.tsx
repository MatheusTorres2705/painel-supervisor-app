// src/components/meu-orcamento/capex/Dialogos.tsx
// Os dois diálogos do líder na One Page: registrar a entrega de um marco de
// projeto aprovado (AD_CAPEXMARCO.DTREAL; cópia do EntregaModal da diretoria)
// e cancelar a One Page antes da decisão, com o motivo no histórico.
import * as React from "react";
import { Ban, CalendarCheck } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Resultado } from "@/orcamento/capexGravacao";
import { AreaTexto, BotaoComMotivo, Campo } from "./Campos";
import { brParaIso, campoCls, isoLocal, isoParaBr } from "./formulario";

type MarcoEntrega = { marco: string; dtMarco: string; dtMarcoRev: string; dtPagto: string; dtReal: string };

export function EntregaDialog({ codigo, marco, onConfirmar, onClose }: {
  codigo: string;
  marco: MarcoEntrega;
  /** "DD/MM/YYYY", ou "" para desfazer o registro. */
  onConfirmar: (dtReal: string) => Promise<Resultado>;
  onClose: () => void;
}) {
  const hoje = isoLocal(new Date());
  const [data, setData] = React.useState(brParaIso(marco.dtReal) || hoje);
  const [gravando, setGravando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);

  const motivo = !data ? "Informe a data da entrega."
    : data > hoje ? "A entrega realizada não pode ter data futura."
    : brParaIso(marco.dtReal) === data ? "Esta já é a data registrada." : null;

  const gravar = async (dt: string) => {
    setGravando(true);
    setErro(null);
    const r = await onConfirmar(dt);
    setGravando(false);
    if (!r.ok) { setErro(r.msg); return; }
    onClose();
  };

  const previsto = marco.dtMarcoRev || marco.dtMarco;
  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader className="pr-8">
          <DialogTitle>Entrega do marco · {codigo}</DialogTitle>
          <DialogDescription>
            {marco.marco || "Marco sem nome"}{previsto ? ` · entrega prevista em ${previsto}` : marco.dtPagto ? ` · pagamento previsto em ${marco.dtPagto}` : ""}
          </DialogDescription>
        </DialogHeader>
        <Campo label="Data da entrega realizada" dica="O plano aprovado não muda: reprogramação de data e valor entra com o rito mensal.">
          {p => <input {...p} type="date" value={data} max={hoje} onChange={e => setData(e.target.value)} className={`${campoCls} tabular`} />}
        </Campo>
        {erro && <Alert variant="destructive" title="Não gravou">{erro}</Alert>}
        <DialogFooter className="gap-2 sm:flex-wrap sm:items-start sm:space-x-0">
          <Button variant="ghost" onClick={onClose}>Voltar</Button>
          {marco.dtReal && <Button variant="outline" onClick={() => gravar("")} disabled={gravando}>Desfazer o registro</Button>}
          <BotaoComMotivo motivo={motivo} ocupado={gravando} onClick={() => gravar(isoParaBr(data))}>
            <CalendarCheck aria-hidden="true" /> {gravando ? "Gravando…" : "Registrar a entrega"}
          </BotaoComMotivo>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CancelarDialog({ codigo, onConfirmar, onClose }: {
  codigo: string;
  onConfirmar: (motivo: string) => Promise<Resultado>;
  onClose: () => void;
}) {
  const [motivo, setMotivo] = React.useState("");
  const [gravando, setGravando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  const falta = motivo.trim() ? null : "Escreva o motivo: ele fica no histórico da One Page.";

  const confirmar = async () => {
    setGravando(true);
    setErro(null);
    const r = await onConfirmar(motivo.trim());
    setGravando(false);
    if (!r.ok) { setErro(r.msg); return; }
    onClose();
  };

  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader className="pr-8">
          <DialogTitle>Cancelar a One Page {codigo}</DialogTitle>
          <DialogDescription>
            A One Page sai da sua lista e não vai à Diretoria. Ela não é apagada: fica no Sankhya como cancelada, com o motivo.
          </DialogDescription>
        </DialogHeader>
        <AreaTexto label="Motivo" value={motivo} onChange={setMotivo} className="" placeholder="Ex.: o problema foi resolvido sem investimento" />
        {erro && <Alert variant="destructive" title="Não gravou">{erro}</Alert>}
        <DialogFooter className="gap-2 sm:flex-wrap sm:items-start sm:space-x-0">
          <Button variant="ghost" onClick={onClose}>Voltar</Button>
          <BotaoComMotivo variant="destructive" motivo={falta} ocupado={gravando} onClick={confirmar}>
            <Ban aria-hidden="true" /> {gravando ? "Cancelando…" : "Cancelar a One Page"}
          </BotaoComMotivo>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
