// src/components/presenca/FiltrosPresenca.tsx
// Filtros gerenciais do Controle de Presença. Gerente, chefia, departamento,
// função, situação e busca valem em todas as visões; período e tipo de
// ausência só nas visões da apuração (a "Agora" é sempre hoje).
import { Search, X } from "lucide-react";

import { situacaoLabel, TIPOS, TIPO_UI, TODOS, type Filtros } from "@/lib/presenca";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export type OpcoesFiltro = {
  gerentes: string[];
  chefias: string[];
  departamentos: string[];
  funcoes: string[];
  situacoes: string[];
};

export function FiltrosPresenca({
  filtros,
  onFiltros,
  opcoes,
  periodo,
  onPeriodo,
  mostrarPeriodo,
  onLimpar,
  erroPeriodo,
}: {
  filtros: Filtros;
  onFiltros: (f: Filtros) => void;
  opcoes: OpcoesFiltro;
  periodo: { ini: string; fim: string };
  onPeriodo: (p: { ini: string; fim: string }) => void;
  /** Período e tipo de ausência só fazem sentido nas visões da apuração. */
  mostrarPeriodo: boolean;
  onLimpar: () => void;
  erroPeriodo?: string;
}) {
  const set = <K extends keyof Filtros>(k: K, v: Filtros[K]) => onFiltros({ ...filtros, [k]: v });

  const selectDe = (label: string, k: keyof Filtros, valores: string[], rotulo: (v: string) => string = (v) => v) => (
    <Field label={label}>
      {(p) => (
        <Select {...p} value={filtros[k]} onChange={(e) => set(k, e.target.value)}>
          <option value={TODOS}>Todos</option>
          {/* Valor escolhido que sumiu das opções (outra visão, outro período) continua visível. */}
          {filtros[k] !== TODOS && !valores.includes(filtros[k]) && <option value={filtros[k]}>{rotulo(filtros[k])}</option>}
          {valores.map((v) => (
            <option key={v} value={v}>{rotulo(v)}</option>
          ))}
        </Select>
      )}
    </Field>
  );

  return (
    <Card className="p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">Filtros</h2>
        <Button variant="ghost" size="sm" onClick={onLimpar}>
          <X className="h-4 w-4" /> Limpar filtros
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7">
        {mostrarPeriodo && (
          <>
            <Field label="Data inicial" error={erroPeriodo}>
              {(p) => (
                <Input {...p} type="date" value={periodo.ini} max={periodo.fim || undefined}
                  onChange={(e) => onPeriodo({ ...periodo, ini: e.target.value })} />
              )}
            </Field>
            <Field label="Data final">
              {(p) => (
                <Input {...p} type="date" value={periodo.fim} min={periodo.ini || undefined}
                  onChange={(e) => onPeriodo({ ...periodo, fim: e.target.value })} />
              )}
            </Field>
          </>
        )}
        {selectDe("Gerente", "gerente", opcoes.gerentes)}
        {selectDe("Chefia", "chefia", opcoes.chefias)}
        {selectDe("Departamento", "departamento", opcoes.departamentos)}
        {selectDe("Função", "funcao", opcoes.funcoes)}
        {selectDe("Situação", "situacao", opcoes.situacoes, situacaoLabel)}
        {mostrarPeriodo && (
          <Field label="Tipo de ausência">
            {(p) => (
              <Select {...p} value={filtros.tipo} onChange={(e) => set("tipo", e.target.value)}>
                <option value={TODOS}>Todos</option>
                {TIPOS.map((t) => <option key={t} value={t}>{TIPO_UI[t].plural}</option>)}
              </Select>
            )}
          </Field>
        )}
        <Field label="Nome ou código" className="sm:col-span-2">
          {(p) => (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input {...p} className="pl-9" placeholder="Ex.: 1042 ou Bruno Lima" value={filtros.busca}
                onChange={(e) => set("busca", e.target.value)} />
            </div>
          )}
        </Field>
      </div>
    </Card>
  );
}
