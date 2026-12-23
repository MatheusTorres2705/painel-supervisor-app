// src/orcamento/useLeitura.ts
// Uma leitura do Sankhya com estado de carga, erro e "tentar de novo", para o
// detalhe do realizado. `ativa = false` não lê (ex.: linha ainda fechada).
// Cópia de painel-diretoria (components/acompanhamento/useLeitura.ts).
import * as React from "react";

import { erroDe } from "./consulta";

export type Leitura<T> = { dados?: T; erro?: string; carregando: boolean; tentar: () => void };

export function useLeitura<T>(ler: () => Promise<T>, chave: string, ativa = true): Leitura<T> {
  const [estado, setEstado] = React.useState<{ chave: string; dados?: T; erro?: string } | null>(null);
  const [tentativa, setTentativa] = React.useState(0);
  React.useEffect(() => {
    if (!ativa) return;
    let vivo = true;
    setEstado({ chave });
    ler()
      .then(dados => { if (vivo) setEstado({ chave, dados }); })
      .catch(e => { if (vivo) setEstado({ chave, erro: erroDe(e) }); });
    return () => { vivo = false; };
  }, [chave, ativa, tentativa]); // eslint-disable-line react-hooks/exhaustive-deps -- `chave` identifica a leitura; `ler` muda a cada render
  const atual = estado?.chave === chave ? estado : null;
  return {
    dados: atual?.dados, erro: atual?.erro,
    carregando: ativa && !atual?.dados && !atual?.erro,
    tentar: () => setTentativa(x => x + 1),
  };
}
