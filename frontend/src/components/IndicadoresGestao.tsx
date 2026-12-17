// Indicadores da Gestão no layout da aba "Indicadores 2026" da planilha: uma linha por indicador, uma coluna por mês,
// Var. (dois últimos meses completos), Média (meses completos) e Meta. Escalações e Vigilante são lançados à mão
// (admin); SLA, Bugs e Throughput saem do Azure (regras em utils/painelMensal.ts, indicadoresGestao).
import React, { useState } from 'react';
import type { WorkItem } from '../types';
import ChartInfoLamp from './ChartInfoLamp';
import type { PeriodBucket } from '../utils/periodGrouping.ts';
import {
  chaveMes, dentroDaFaixa, temMeta, textoFaixa,
  type Faixa, type GrupoSla, type IndicadoresGestao as Dados, type Lancamentos, type MapaSla, type MetasPainel,
} from '../utils/painelMensal.ts';

const INFO = 'Mesmo layout da aba "Indicadores 2026" da planilha da gestão. Escalações e Vigilante vêm do helpdesk e são lançados à mão, por mês (admin). SLA = % das Issues dos times do departamento concluídas no mês dentro do prazo do seu nível (Tipo Cliente), da abertura à primeira conclusão, em dias corridos; nível sem prazo fica fora da conta. Grandes Contas, Franquias e SMB = os níveis marcados com cada grupo em Prazos de SLA. Bugs = critério da gestão (Correção vinda de cliente, pela data de abertura). Throughput geral = Issue, User Story e Eventuality concluídas no mês pelos times do departamento. Var. compara os dois últimos meses completos e a Média usa só meses completos: o mês em andamento (*) fica fora das duas. Clique num número do Azure para ver os itens; no SLA, a lista traz as Issues fora do prazo.';

const GRUPOS: { value: GrupoSla | ''; label: string }[] = [
  { value: '', label: 'Só no Geral' }, { value: 'grandesContas', label: 'Grandes Contas' }, { value: 'franquias', label: 'Franquias' },
  { value: 'smb', label: 'SMB' },
];

// Até 2 casas: valor lançado pode vir de fórmula da planilha (ex.: 1,7450980…)
const formatar = (v: number | null, unidade: string) => (v === null ? '—' : `${Math.round(v * 100) / 100}${unidade}`);
const numero = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? null : Number(v));
const textoVar = (v: number | null) => {
  if (v === null) return '—';
  const seta = v > 0 ? '↑' : v < 0 ? '↓' : '=';
  return `${seta} ${Math.abs(Math.round(v * 100))}%`;
};
// Verde/vermelho pela meta; sem meta, cor normal; sem valor, apagado
const corDoValor = (v: number | null, faixa: Faixa | null) => {
  if (v === null) return 'text-ds-text/40';
  const ok = faixa && temMeta(faixa) ? dentroDaFaixa(v, faixa) : null;
  if (ok === null) return 'text-ds-light-text';
  return ok ? 'text-green-400' : 'text-red-400';
};

type Editor = 'lancamentos' | 'mapaSla';
interface Props {
  dados: Dados;
  periodos: PeriodBucket[];
  metas: MetasPainel;
  lancamentos: Lancamentos;
  mapaSla: MapaSla;
  niveis: string[];             // níveis de SLA (Tipo Cliente) que aparecem nas Issues, para o editor de prazos
  // Só admin: grava a configuração e devolve a mensagem de erro (ou null, se gravou)
  salvar?: (qual: Editor, valor: Lancamentos | MapaSla) => Promise<string | null>;
  abrirLista: (titulo: string, itens: WorkItem[]) => void;
}

const IndicadoresGestao: React.FC<Props> = ({ dados, periodos, metas, lancamentos, mapaSla, niveis, salvar, abrirLista }) => {
  const [editando, setEditando] = useState<Editor | null>(null);
  const [rascLanc, setRascLanc] = useState<Lancamentos>({});
  const [rascMapa, setRascMapa] = useState<MapaSla>({});
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const alternar = (qual: Editor) => {
    setRascLanc(lancamentos);
    setRascMapa(mapaSla);
    setErro('');
    setEditando(e => (e === qual ? null : qual));
  };
  const gravar = async () => {
    if (!salvar || !editando) return;
    setSalvando(true);
    const e = await salvar(editando, editando === 'lancamentos' ? rascLanc : rascMapa);
    setSalvando(false);
    if (e) setErro(e); else setEditando(null);
  };
  const lancar = (mes: string, campo: string, v: string) =>
    setRascLanc(prev => ({ ...prev, [mes]: { ...prev[mes], [campo]: numero(v) } }));
  const ajustarNivel = (nivel: string, mudanca: Partial<MapaSla[string]>) =>
    setRascMapa(prev => ({ ...prev, [nivel]: { grupo: null, prazoDias: null, ...prev[nivel], ...mudanca } }));

  const { linhas, anterior, atual, emAndamento } = dados;
  const semPrazos = !Object.values(mapaSla).some(n => typeof n?.prazoDias === 'number');
  const tamanho = (g: string) => linhas.filter(l => l.grupo === g).length;
  const rotuloVar = anterior !== null && atual !== null ? `Var. ${periodos[atual].label} x ${periodos[anterior].label}` : 'Var.';
  const botao = 'text-xs px-3 py-2 rounded-md border border-ds-border text-ds-light-text hover:bg-ds-border/50';
  const campo = 'bg-ds-dark-blue border border-ds-border rounded px-2 py-1 text-ds-light-text';

  return (
    <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h3 className="text-ds-light-text font-bold text-base">Indicadores da Gestão</h3>
        {salvar && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => alternar('lancamentos')} className={botao}>
              {editando === 'lancamentos' ? 'Fechar lançamento' : '✏️ Lançar Escalações e Vigilante'}
            </button>
            <button type="button" onClick={() => alternar('mapaSla')} className={botao}>
              {editando === 'mapaSla' ? 'Fechar prazos' : '⚙️ Prazos de SLA'}
            </button>
          </div>
        )}
        <ChartInfoLamp info={INFO} />
      </div>
      <p className="text-xs text-ds-text/80 mb-2">Como é calculado: {INFO}</p>

      {editando === 'mapaSla' && (
        <div className="mb-3 rounded-lg border border-ds-green/40 bg-ds-green/5 p-3 space-y-2">
          <p className="text-xs text-ds-text">
            Prazo de cada nível de SLA (Tipo Cliente), em dias corridos da abertura da Issue à conclusão. Aceita fração:
            0,5 = 12 horas. Nível sem prazo fica fora da conta. O grupo diz em qual linha o nível entra, além da Geral.
          </p>
          <table className="text-xs text-ds-light-text">
            <thead className="text-ds-text">
              <tr><th className="pr-4 py-1 text-left">Nível</th><th className="pr-4 py-1 text-left">Grupo</th><th className="py-1 text-left">Prazo (dias)</th></tr>
            </thead>
            <tbody>
              {niveis.map(nv => (
                <tr key={nv}>
                  <td className="pr-4 py-1 whitespace-nowrap">{nv}</td>
                  <td className="pr-4 py-1">
                    <select value={rascMapa[nv]?.grupo ?? ''} aria-label={`${nv}: grupo`} className={campo}
                      onChange={e => ajustarNivel(nv, { grupo: (e.target.value || null) as GrupoSla | null })}>
                      {GRUPOS.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}
                    </select>
                  </td>
                  <td className="py-1">
                    <input type="number" step="any" min="0" value={rascMapa[nv]?.prazoDias ?? ''} aria-label={`${nv}: prazo em dias`}
                      onChange={e => ajustarNivel(nv, { prazoDias: numero(e.target.value) })} className={`w-20 ${campo}`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editando && (
        <div className="flex flex-wrap items-center gap-2 mb-3">
          {editando === 'lancamentos' && <span className="text-xs text-ds-text">Digite os valores nas linhas de Escalações e Vigilante. Vazio = sem valor.</span>}
          <button type="button" onClick={gravar} disabled={salvando}
            className="text-xs px-3 py-2 rounded-md bg-ds-green text-ds-dark-blue font-semibold disabled:opacity-50">
            {salvando ? 'Salvando...' : `Salvar ${editando === 'lancamentos' ? 'lançamentos' : 'prazos'}`}
          </button>
          <button type="button" onClick={() => setEditando(null)} className="text-xs px-3 py-2 rounded-md border border-ds-border text-ds-text">Cancelar</button>
          {erro && <span className="text-xs text-red-400">{erro}</span>}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left text-ds-text">
          <thead className="text-ds-light-text border-b border-ds-border">
            <tr>
              <th className="px-2 py-2 sticky left-0 bg-ds-navy">Indicador</th>
              {periodos.map((b, i) => <th key={b.label} className="px-2 py-2 text-right whitespace-nowrap">{b.label}{emAndamento[i] ? '*' : ''}</th>)}
              <th className="px-2 py-2 text-right whitespace-nowrap">{rotuloVar}</th>
              <th className="px-2 py-2 text-right">Média</th>
              <th className="px-2 py-2 text-right">Meta</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l, n) => {
              const faixa = l.meta ? metas[l.meta] : null;
              const emGrupo = tamanho(l.grupo) > 1;
              return (
                <React.Fragment key={`${l.grupo}|${l.rotulo}`}>
                  {emGrupo && linhas[n - 1]?.grupo !== l.grupo && (
                    <tr><td colSpan={periodos.length + 4} className="px-2 pt-3 pb-1 font-semibold uppercase text-ds-green">{l.grupo}</td></tr>
                  )}
                  <tr className="border-b border-ds-border/50">
                    <td className={`py-1.5 pr-2 whitespace-nowrap sticky left-0 bg-ds-navy ${emGrupo ? 'pl-5' : 'pl-2 font-semibold uppercase text-ds-green'}`}>{l.rotulo}</td>
                    {l.valores.map((v, i) => {
                      const mes = chaveMes(periodos[i]);
                      if (editando === 'lancamentos' && l.campo) {
                        const c = l.campo;
                        return (
                          <td key={mes} className="px-1 py-1 text-right">
                            <input type="number" step="any" value={rascLanc[mes]?.[c] ?? ''} aria-label={`${l.grupo}, ${l.rotulo}, ${periodos[i].label}`}
                              onChange={e => lancar(mes, c, e.target.value)} className={`w-16 text-right ${campo}`} />
                          </td>
                        );
                      }
                      const lista = l.listas?.[i] ?? [];
                      const titulo = l.base
                        ? `SLA ${l.rotulo} — ${periodos[i].label} — ${lista.length} de ${l.base[i]} Issues fora do prazo`
                        : `${l.rotulo} — ${periodos[i].label}`;
                      return (
                        <td key={mes} className={`px-2 py-1.5 text-right font-mono whitespace-nowrap ${corDoValor(v, faixa)}`}>
                          {lista.length > 0 ? (
                            <button type="button" onClick={() => abrirLista(titulo, lista)} aria-label={`${titulo}: ver itens`}
                              className="underline decoration-dotted hover:text-ds-green">{formatar(v, l.unidade)}</button>
                          ) : formatar(v, l.unidade)}
                        </td>
                      );
                    })}
                    <td className="px-2 py-1.5 text-right font-mono whitespace-nowrap">{textoVar(l.variacao)}</td>
                    <td className="px-2 py-1.5 text-right font-mono">{formatar(l.media, l.unidade)}</td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap">{faixa && temMeta(faixa) ? textoFaixa(faixa, l.unidade) : '—'}</td>
                  </tr>
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-2 space-y-1 text-xs text-ds-text/70">
        {emAndamento.some(Boolean) && <p>* mês em andamento: fica fora da Var. e da Média.</p>}
        {semPrazos && (
          <p>SLA sem número: nenhum nível de SLA tem prazo ainda. {salvar ? 'Defina em ⚙️ Prazos de SLA.' : 'Um admin define os prazos aqui no painel.'}</p>
        )}
      </div>
    </div>
  );
};

export default IndicadoresGestao;
