import React, { useEffect, useMemo, useState } from 'react';
import { addDays, addMonths, addWeeks, endOfMonth, format, startOfMonth, startOfWeek, subMonths, subWeeks } from 'date-fns';
import { useAuth } from '../contexts/AuthContext';

// Aba Fluxo Dev/QA: linha do tempo por pessoa de quando cada card esteve em Desenvolvendo e em Testando QA.
// Regras e cálculo (trechos, dias úteis, esquecido, impedimento/block) em backend/fluxoDevQa.js; especificação da
// coordenação em PROMPT-FLUXO-DEV-QA.md. Aqui só filtros, agrupamento por pessoa e o desenho.
const AZURE_DEVOPS_BASE_URL = 'https://dev.azure.com/datasystemsoftwares/USE/_workitems/edit';
const TIMES = ['Condado', 'Mordor', 'Gotham', 'Wakanda', 'CTC'];
const MOTIVOS = ['Day-off', 'Férias', 'Banco de horas', 'Atestado', 'Licença', 'Feriado local', 'Ponte'];
// Cores da especificação; feriado e ausência ajustados ao fundo escuro (cinza-claro e salmão translúcidos)
const COR = { dev: '#1F9E79', qa: '#3B6FD9', esquecido: '#D97706', impedimento: '#E11D48', block: '#C026D3' };
const FERIADO_BG = 'rgba(203, 213, 225, 0.16)';
const AUSENCIA_BG = 'rgba(250, 128, 114, 0.30)';
const HOJE_BG = 'rgba(127, 211, 32, 0.10)';

type Fase = 'dev' | 'qa';
type Visao = 'semana' | 'quinzena' | 'mes' | 'trimestre';
type Papel = 'Dev' | 'Dev e QA' | 'QA';
interface Intervalo { de: string; ate: string | null }
interface Trecho {
  chave: string; workItemId: number; titulo: string; tipo: string; time: string; fase: Fase; pessoa: string;
  inicio: string; fim: string | null; diaInicio: string; diaFim: string | null; diasUteis: number; esquecido: boolean;
  destino?: string; repassadoPara?: string; impedimentos: Intervalo[]; blocks: Intervalo[]; detalhe: string;
}
interface Ausencia {
  id: number; pessoa: string | null; equipe: string | null; inicio: string; fim: string; motivo: string;
  deck: string | null; criado_por: string | null; semCorrespondencia: boolean;
}
interface Resposta {
  trechos: Trecho[]; feriados: string[]; pessoas: string[]; ausencias: Ausencia[]; hoje: string;
  ultimaColeta: string | null; totalCards: number;
  auditoria?: { divergencias: { id: number; titulo: string; em: string; estado: string; coluna: string }[]; totalDivergencias: number; semPessoa: number };
}

const VISOES: [Visao, string][] = [['semana', 'Semana'], ['quinzena', 'Quinzena'], ['mes', 'Mês'], ['trimestre', 'Trimestre']];
const ORDEM_PAPEL: Record<Papel, number> = { Dev: 0, 'Dev e QA': 1, QA: 2 };
const dia = (d: Date) => format(d, 'yyyy-MM-dd');
const deDia = (d: string) => new Date(d + 'T00:00:00');
const diaBRT = (iso: string) => new Date(Date.parse(iso) - 3 * 3600e3).toISOString().slice(0, 10);
const comparavel = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
}).replace(',', '');
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const pct = (n: number, total: number) => `${(n / total) * 100}%`;

// Semana: segunda a domingo da referência; quinzena: ela e a anterior; mês; trimestre: o mês e os dois anteriores.
function periodo(visao: Visao, ref: Date): [string, string] {
  const semana = startOfWeek(ref, { weekStartsOn: 1 });
  if (visao === 'semana') return [dia(semana), dia(addDays(semana, 6))];
  if (visao === 'quinzena') return [dia(subWeeks(semana, 1)), dia(addDays(semana, 6))];
  if (visao === 'mes') return [dia(startOfMonth(ref)), dia(endOfMonth(ref))];
  return [dia(startOfMonth(subMonths(ref, 2))), dia(endOfMonth(ref))];
}
function andar(visao: Visao, ref: Date, n: number) {
  if (visao === 'semana') return addWeeks(ref, n);
  if (visao === 'quinzena') return addWeeks(ref, 2 * n);
  return addMonths(ref, visao === 'mes' ? n : 3 * n);
}
// Colunas [primeira, última] que um intervalo de dias ocupa (só há colunas de segunda a sexta).
function posicao(colunas: string[], a: string, b: string): [number, number] | null {
  let s = colunas.findIndex(c => c >= a);
  let e = -1;
  for (let i = colunas.length - 1; i >= 0; i--) if (colunas[i] <= b) { e = i; break; }
  if (s === -1 && e === -1) return null;
  if (s === -1) s = e;
  if (e < s) e = s; // caiu só num fim de semana: marca o dia útil mais próximo
  return [s, e];
}
function papelDe(trechos: Trecho[]): Papel {
  const dev = trechos.some(t => t.fase === 'dev');
  const qa = trechos.some(t => t.fase === 'qa');
  if (dev && qa) return 'Dev e QA';
  return dev ? 'Dev' : 'QA';
}
function resumo(trechos: Trecho[]) {
  const itens = new Set(trechos.map(t => t.workItemId)).size;
  const andamento = trechos.filter(t => !t.fim).length;
  return [
    plural(itens, 'item', 'itens'),
    plural(trechos.length - andamento, 'trecho concluído', 'trechos concluídos'),
    `${andamento} em andamento`,
    plural(trechos.filter(t => t.esquecido).length, 'esquecido', 'esquecidos'),
    `${trechos.filter(t => t.impedimentos.length + t.blocks.length > 0).length} com impedimento/block`,
  ].join(' · ');
}

const FluxoDevQADashboard: React.FC = () => {
  const { token } = useAuth();
  const API_URL = import.meta.env.VITE_API_URL || '';
  const [visao, setVisao] = useState<Visao>('semana');
  const [ref, setRef] = useState(() => new Date());
  const [time, setTime] = useState('todos');
  const [fase, setFase] = useState<'todas' | Fase>('todas');
  const [categoria, setCategoria] = useState<'todos' | 'esquecidos' | 'impedimento'>('todos');
  const [dados, setDados] = useState<Resposta | null>(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [versao, setVersao] = useState(0); // recarrega depois de lançar/apagar ausência
  const [dica, setDica] = useState<{ t: Trecho; x: number; y: number } | null>(null);
  const [form, setForm] = useState({ alvo: 'pessoa', pessoa: '', equipe: 'Condado', inicio: '', fim: '', motivo: 'Day-off', deck: '' });
  const [erroAusencia, setErroAusencia] = useState('');
  const [inicio, fim] = periodo(visao, ref);

  useEffect(() => {
    if (!token) return;
    let ativo = true; // navegar rápido entre períodos: só vale a resposta do último
    setCarregando(true);
    fetch(`${API_URL}/api/fluxo-dev-qa?inicio=${inicio}&fim=${fim}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async r => {
        const json = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(json.error || `HTTP ${r.status}`);
        if (ativo) { setDados(json); setErro(''); }
      })
      .catch(e => { if (ativo) setErro(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [API_URL, token, inicio, fim, versao]);

  const colunas = useMemo(() => {
    const out: string[] = [];
    for (let d = deDia(inicio); dia(d) <= fim; d = addDays(d, 1)) if (d.getDay() % 6 !== 0) out.push(dia(d));
    return out;
  }, [inicio, fim]);
  const semanas = useMemo(() => {
    const out: string[][] = [];
    colunas.forEach((d, i) => {
      if (i === 0 || deDia(d).getDay() === 1) out.push([]);
      out[out.length - 1].push(d);
    });
    return out;
  }, [colunas]);

  // Uma pessoa por bloco: papel e time (o com mais trechos) vêm dos trechos dela no período, já com o filtro de
  // time; fase e categoria decidem as linhas mostradas — quem fica sem nenhuma some.
  const pessoas = useMemo(() => {
    if (!dados) return [];
    const porPessoa = new Map<string, Trecho[]>();
    for (const t of dados.trechos) {
      if (time !== 'todos' && t.time !== time) continue;
      const k = comparavel(t.pessoa);
      porPessoa.set(k, [...(porPessoa.get(k) || []), t]);
    }
    return [...porPessoa.values()].map(lista => {
      let timeDaPessoa = '';
      let maior = 0;
      for (const tm of TIMES) {
        const n = lista.filter(t => t.time === tm).length;
        if (n > maior) { timeDaPessoa = tm; maior = n; }
      }
      const linhas = lista
        .filter(t => fase === 'todas' || t.fase === fase)
        .filter(t => categoria === 'todos' || (categoria === 'esquecidos' ? t.esquecido : t.impedimentos.length + t.blocks.length > 0))
        .sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));
      return { nome: lista[0].pessoa, papel: papelDe(lista), time: timeDaPessoa, linhas };
    })
      .filter(p => p.linhas.length > 0)
      .sort((a, b) => TIMES.indexOf(a.time) - TIMES.indexOf(b.time) || ORDEM_PAPEL[a.papel] - ORDEM_PAPEL[b.papel] || a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [dados, time, fase, categoria]);

  const n = colunas.length;
  const hoje = dados?.hoje ?? dia(new Date());
  const feriados = new Set(dados?.feriados ?? []);
  const nomeDesconhecido = form.alvo === 'pessoa' && form.pessoa.trim() !== '' && !!dados
    && !dados.pessoas.some(p => comparavel(p) === comparavel(form.pessoa));

  const lancar = async (e: React.FormEvent) => {
    e.preventDefault();
    const corpo = { ...form, pessoa: form.alvo === 'pessoa' ? form.pessoa : '', equipe: form.alvo === 'time' ? form.equipe : '' };
    const r = await fetch(`${API_URL}/api/fluxo-dev-qa/ausencias`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(corpo),
    });
    const json = await r.json().catch(() => ({}));
    if (!r.ok) { setErroAusencia(json.error || `HTTP ${r.status}`); return; }
    setErroAusencia('');
    setForm(f => ({ ...f, pessoa: '', inicio: '', fim: '', deck: '' }));
    setVersao(v => v + 1);
  };
  const apagar = async (a: Ausencia) => {
    if (!window.confirm(`Apagar a ausência de ${a.pessoa || `todo o time ${a.equipe}`} (${ddmm(a.inicio)} a ${ddmm(a.fim)})?`)) return;
    const r = await fetch(`${API_URL}/api/fluxo-dev-qa/ausencias/${a.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) { setErroAusencia(`Não foi possível apagar (HTTP ${r.status})`); return; }
    setVersao(v => v + 1);
  };

  // Fundo de uma linha: feriado (todos), ausência (só da pessoa ou do time dela) e hoje.
  const fundo = (ausencias: Ausencia[]) => colunas.map((d, i) => {
    const ausencia = ausencias.find(a => a.inicio <= d && d <= a.fim);
    const bg = [feriados.has(d) && FERIADO_BG, ausencia && AUSENCIA_BG, d === hoje && HOJE_BG].find(Boolean);
    if (!bg) return null;
    const titulo = ausencia ? `${ausencia.motivo}${ausencia.deck ? ` (deck ${ausencia.deck})` : ''}` : feriados.has(d) ? 'Feriado' : 'Hoje';
    return <span key={d} title={titulo} className="absolute inset-y-0" style={{ left: pct(i, n), width: pct(1, n), background: bg }} />;
  });

  const barra = (t: Trecho) => {
    const p = posicao(colunas, t.diaInicio, t.diaFim ?? hoje);
    if (!p) return null;
    const cor = t.esquecido ? COR.esquecido : COR[t.fase];
    const largura = p[1] - p[0] + 1;
    const ambos = t.impedimentos.length > 0 && t.blocks.length > 0;
    // Impedimento e block por cima da barra, nos dias em que estiveram ligados (os dois juntos: metade cada)
    const marcas = (lista: Intervalo[], corMarca: string, metade: string) => lista.map((iv, k) => {
      const q = posicao(colunas, diaBRT(iv.de), iv.ate ? diaBRT(iv.ate) : hoje);
      if (!q) return null;
      const a = Math.max(q[0], p[0]);
      const b = Math.min(q[1], p[1]);
      if (a > b) return null;
      return <span key={`${corMarca}${k}`} className={`absolute ${ambos ? metade : 'inset-y-0'}`} style={{ left: pct(a - p[0], largura), width: pct(b - a + 1, largura), background: corMarca }} />;
    });
    return (
      <a
        href={`${AZURE_DEVOPS_BASE_URL}/${t.workItemId}`} target="_blank" rel="noopener noreferrer"
        aria-label={`${t.fase === 'dev' ? 'Desenvolvimento' : 'Teste'} do card ${t.workItemId}: ${t.detalhe}`}
        className="absolute top-2 bottom-2 rounded overflow-hidden focus:outline focus:outline-2 focus:outline-ds-light-text"
        style={{ left: pct(p[0], n), width: pct(largura, n), ...(t.fim ? { background: cor } : { background: `${cor}40`, border: `2px dashed ${cor}` }) }}
        onMouseMove={e => setDica({ t, x: e.clientX, y: e.clientY })}
        onMouseLeave={() => setDica(null)}
        onFocus={e => { const r = e.currentTarget.getBoundingClientRect(); setDica({ t, x: r.left, y: r.bottom }); }}
        onBlur={() => setDica(null)}
      >
        {marcas(t.impedimentos, COR.impedimento, 'top-0 h-1/2')}
        {marcas(t.blocks, COR.block, 'bottom-0 h-1/2')}
      </a>
    );
  };

  const legenda: [string, React.CSSProperties][] = [
    ['Desenvolvimento', { background: COR.dev }], ['Teste (QA)', { background: COR.qa }],
    ['Em andamento', { background: `${COR.dev}40`, border: `2px dashed ${COR.dev}` }], ['Esquecido (+10 dias úteis)', { background: COR.esquecido }],
    ['Impedimento', { background: COR.impedimento }], ['Block', { background: COR.block }],
    ['Feriado', { background: FERIADO_BG }], ['Day-off / férias (decks)', { background: AUSENCIA_BG }],
  ];
  const seletor = 'bg-ds-navy border border-ds-border text-ds-light-text text-sm rounded-md p-1.5';
  const botao = 'px-3 py-1.5 text-sm rounded-md border border-ds-border text-ds-light-text hover:bg-ds-muted';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Visão" className="flex rounded-md overflow-hidden border border-ds-border">
          {VISOES.map(([v, rotulo]) => (
            <button key={v} type="button" aria-pressed={visao === v} onClick={() => setVisao(v)}
              className={`px-3 py-1.5 text-sm ${visao === v ? 'bg-ds-green text-ds-dark-blue font-bold' : 'text-ds-light-text hover:bg-ds-muted'}`}>{rotulo}</button>
          ))}
        </div>
        <button type="button" className={botao} aria-label="Período anterior" onClick={() => setRef(r => andar(visao, r, -1))}>‹</button>
        <button type="button" className={botao} onClick={() => setRef(new Date())}>Hoje</button>
        <button type="button" className={botao} aria-label="Próximo período" onClick={() => setRef(r => andar(visao, r, 1))}>›</button>
        <span className="text-ds-light-text font-semibold">{ddmm(inicio)} – {ddmm(fim)}/{fim.slice(0, 4)}</span>
        {carregando && <span className="text-ds-text text-sm">Carregando…</span>}
        <div className="flex flex-wrap items-center gap-3 ml-auto text-sm text-ds-text">
          <label className="flex items-center gap-1">Time
            <select className={seletor} value={time} onChange={e => setTime(e.target.value)}>
              <option value="todos">Todos</option>
              {TIMES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1">Fase
            <select className={seletor} value={fase} onChange={e => setFase(e.target.value as 'todas' | Fase)}>
              <option value="todas">Dev e QA</option><option value="dev">Só desenvolvimento</option><option value="qa">Só testes</option>
            </select>
          </label>
          <label className="flex items-center gap-1">Categoria
            <select className={seletor} value={categoria} onChange={e => setCategoria(e.target.value as typeof categoria)}>
              <option value="todos">Todos os cards</option><option value="esquecidos">Só esquecidos</option><option value="impedimento">Só com impedimento/block</option>
            </select>
          </label>
        </div>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ds-text" aria-label="Legenda">
        {legenda.map(([rotulo, estilo]) => (
          <span key={rotulo} className="flex items-center gap-1.5"><span className="inline-block w-5 h-3 rounded-sm" style={estilo} />{rotulo}</span>
        ))}
      </div>

      {erro && <p role="alert" className="text-red-400 text-sm">Não foi possível carregar: {erro}</p>}

      {dados && (
        <div className="overflow-x-auto bg-ds-navy border border-ds-border rounded-lg">
          <div className="grid min-w-[1000px]" style={{ gridTemplateColumns: '340px 1fr' }}>
            <div className="px-3 py-2 text-xs text-ds-text border-b border-ds-border self-end">Pessoa · card</div>
            <div className="border-b border-ds-border text-xs text-ds-text">
              <div className="flex">
                {semanas.map(s => (
                  <div key={s[0]} className="text-center py-1 border-l border-ds-border/60 truncate" style={{ width: pct(s.length, n) }}>
                    {visao === 'trimestre' ? ddmm(s[0]) : `${s[0].slice(8)}–${ddmm(s[s.length - 1])}`}
                  </div>
                ))}
              </div>
              {visao !== 'trimestre' && (
                <div className="flex">
                  {colunas.map(d => (
                    <div key={d} className={`text-center pb-1 ${d === hoje ? 'text-ds-green font-bold' : ''}`} style={{ width: pct(1, n) }}>{Number(d.slice(8))}</div>
                  ))}
                </div>
              )}
            </div>

            {pessoas.length === 0 && (
              <p className="col-span-2 p-6 text-center text-ds-text">Nenhuma movimentação neste período com esses filtros.</p>
            )}
            {pessoas.map((p, i) => {
              const ausencias = dados.ausencias.filter(a => (a.pessoa ? comparavel(a.pessoa) === comparavel(p.nome) : a.equipe === p.time));
              return (
                <React.Fragment key={p.nome}>
                  {(i === 0 || pessoas[i - 1].time !== p.time) && (
                    <div className="col-span-2 px-3 pt-4 pb-1 text-xs font-bold uppercase tracking-wide text-ds-green">{p.time}</div>
                  )}
                  <div className="col-span-2 flex flex-wrap items-baseline gap-x-3 px-3 py-2 bg-ds-dark-blue/60 border-y border-ds-border">
                    <span className="font-semibold text-ds-light-text">{p.nome}</span>
                    <span className="text-xs text-ds-text">{p.papel} · {p.time}</span>
                    <span className="text-xs text-ds-text">{resumo(p.linhas)}</span>
                  </div>
                  {p.linhas.map(t => (
                    <React.Fragment key={t.chave}>
                      <div className="px-3 h-12 flex flex-col justify-center border-b border-ds-border/40 min-w-0">
                        <a href={`${AZURE_DEVOPS_BASE_URL}/${t.workItemId}`} target="_blank" rel="noopener noreferrer"
                          className="text-sm text-ds-light-text hover:text-ds-green truncate" title={`${t.workItemId} · ${t.titulo}`}>
                          <span className="inline-block w-2 h-2 rounded-sm mr-1.5 align-middle" style={{ background: COR[t.fase] }} />
                          <span className="text-xs text-ds-text mr-1">{t.fase === 'dev' ? 'Dev' : 'QA'}</span>
                          {t.workItemId} · {t.titulo}
                        </a>
                        <span className="text-xs text-ds-text truncate" title={t.detalhe}>{t.detalhe}</span>
                      </div>
                      <div className="relative h-12 border-b border-ds-border/40"
                        style={{ backgroundImage: 'linear-gradient(to right, rgba(122,158,184,0.14) 1px, transparent 1px)', backgroundSize: `${100 / n}% 100%` }}>
                        {fundo(ausencias)}
                        {barra(t)}
                      </div>
                    </React.Fragment>
                  ))}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}

      {dica && (
        <div className="chart-tooltip fixed z-50 pointer-events-none text-xs max-w-sm space-y-0.5"
          style={{ left: Math.min(dica.x + 14, window.innerWidth - 400), top: dica.y + 220 > window.innerHeight ? dica.y - 200 : dica.y + 14 }}>
          <p className="chart-tooltip-title">#{dica.t.workItemId} · {dica.t.titulo}</p>
          <p>{dica.t.fase === 'dev' ? 'Desenvolvimento' : 'Teste (QA)'} · {dica.t.time} · {dica.t.tipo} · {dica.t.pessoa}</p>
          <p>Entrada: {dataHora(dica.t.inicio)}</p>
          <p>Saída: {dica.t.fim ? dataHora(dica.t.fim) : 'em andamento'}</p>
          {dica.t.repassadoPara && <p>Repassado para {dica.t.repassadoPara}</p>}
          {!dica.t.repassadoPara && dica.t.destino && <p>Destino: {dica.t.destino}</p>}
          {dica.t.impedimentos.map(iv => <p key={iv.de}>Impedimento: {dataHora(iv.de)} → {iv.ate ? dataHora(iv.ate) : 'ainda ligado'}</p>)}
          {dica.t.blocks.map(iv => <p key={iv.de}>Block: {dataHora(iv.de)} → {iv.ate ? dataHora(iv.ate) : 'ainda ligado'}</p>)}
          <p className="chart-tooltip-cta">Clique para abrir no Azure</p>
        </div>
      )}

      {dados && (
        <details className="bg-ds-navy border border-ds-border rounded-lg p-3 text-sm text-ds-light-text">
          <summary className="cursor-pointer font-semibold">
            Ausências dos decks ({dados.ausencias.length})
            {dados.ausencias.some(a => a.semCorrespondencia) && <span className="text-amber-400 font-normal"> · ⚠ {dados.ausencias.filter(a => a.semCorrespondencia).length} com nome que não bate com nenhum dev/QA</span>}
          </summary>
          <p className="text-xs text-ds-text mt-2">
            Fonte única: bloco "Pessoas" do slide "Panorama Geral" do deck semanal de cada time. Só dia inteiro (day-off, férias,
            banco de horas, atestado, licença); meio período e ausência sem data definida não são lançados. Nome como aparece no Azure.
          </p>
          <form onSubmit={lancar} className="flex flex-wrap items-end gap-2 mt-3">
            <label className="flex flex-col text-xs text-ds-text">Para
              <select className={seletor} value={form.alvo} onChange={e => setForm(f => ({ ...f, alvo: e.target.value }))}>
                <option value="pessoa">Pessoa</option><option value="time">Time inteiro</option>
              </select>
            </label>
            {form.alvo === 'pessoa' ? (
              <label className="flex flex-col text-xs text-ds-text">Pessoa
                <input className={`${seletor} w-56`} list="fluxo-pessoas" required value={form.pessoa} onChange={e => setForm(f => ({ ...f, pessoa: e.target.value }))} />
              </label>
            ) : (
              <label className="flex flex-col text-xs text-ds-text">Time
                <select className={seletor} value={form.equipe} onChange={e => setForm(f => ({ ...f, equipe: e.target.value }))}>
                  {TIMES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
            )}
            <datalist id="fluxo-pessoas">{dados.pessoas.map(p => <option key={p} value={p} />)}</datalist>
            <label className="flex flex-col text-xs text-ds-text">Início
              <input type="date" className={seletor} required value={form.inicio} onChange={e => setForm(f => ({ ...f, inicio: e.target.value }))} />
            </label>
            <label className="flex flex-col text-xs text-ds-text">Fim
              <input type="date" className={seletor} required value={form.fim} onChange={e => setForm(f => ({ ...f, fim: e.target.value }))} />
            </label>
            <label className="flex flex-col text-xs text-ds-text">Motivo
              <select className={seletor} value={form.motivo} onChange={e => setForm(f => ({ ...f, motivo: e.target.value }))}>
                {MOTIVOS.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
            <label className="flex flex-col text-xs text-ds-text">Deck de origem
              <input className={`${seletor} w-48`} placeholder="ex.: Condado 15/12" value={form.deck} onChange={e => setForm(f => ({ ...f, deck: e.target.value }))} />
            </label>
            <button type="submit" className="px-3 py-1.5 text-sm rounded-md bg-ds-green text-ds-dark-blue font-bold">Lançar</button>
          </form>
          {nomeDesconhecido && <p className="text-amber-400 text-xs mt-1">⚠ Esse nome não aparece em nenhum trecho de dev/QA dos dados. Confira como está no Azure.</p>}
          {erroAusencia && <p role="alert" className="text-red-400 text-xs mt-1">{erroAusencia}</p>}
          {dados.ausencias.length > 0 && (
            <table className="w-full mt-3 text-xs">
              <thead className="text-ds-text text-left">
                <tr><th className="py-1">Pessoa / time</th><th>Período</th><th>Motivo</th><th>Deck</th><th>Lançado por</th><th /></tr>
              </thead>
              <tbody>
                {dados.ausencias.map(a => (
                  <tr key={a.id} className="border-t border-ds-border/50">
                    <td className="py-1">{a.pessoa || `Time ${a.equipe}`}{a.semCorrespondencia && <span className="text-amber-400" title="Nome não bate com nenhum dev/QA dos dados"> ⚠</span>}</td>
                    <td>{ddmm(a.inicio)}/{a.inicio.slice(0, 4)} a {ddmm(a.fim)}/{a.fim.slice(0, 4)}</td>
                    <td>{a.motivo}</td>
                    <td>{a.deck || '—'}</td>
                    <td>{a.criado_por || '—'}</td>
                    <td className="text-right"><button type="button" className="text-red-400 hover:underline" onClick={() => apagar(a)}>Apagar</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </details>
      )}

      {dados?.auditoria && (
        <details className="bg-ds-navy border border-ds-border rounded-lg p-3 text-sm text-ds-light-text">
          <summary className="cursor-pointer font-semibold">Auditoria da carga (admin)</summary>
          <p className="text-xs text-ds-text mt-2">
            {plural(dados.auditoria.semPessoa, 'trecho sem pessoa identificável (fora do gráfico)', 'trechos sem pessoa identificável (fora do gráfico)')}.
            {' '}{plural(dados.auditoria.totalDivergencias, 'evento', 'eventos')} neste período com coluna e estado divergentes
            {dados.auditoria.totalDivergencias > dados.auditoria.divergencias.length ? ` (mostrando ${dados.auditoria.divergencias.length})` : ''}.
          </p>
          {dados.auditoria.divergencias.length > 0 && (
            <table className="w-full mt-2 text-xs">
              <thead className="text-ds-text text-left"><tr><th className="py-1">Card</th><th>Quando</th><th>Estado</th><th>Coluna</th></tr></thead>
              <tbody>
                {dados.auditoria.divergencias.map(d => (
                  <tr key={`${d.id}-${d.em}`} className="border-t border-ds-border/50">
                    <td className="py-1"><a className="hover:text-ds-green" href={`${AZURE_DEVOPS_BASE_URL}/${d.id}`} target="_blank" rel="noopener noreferrer">{d.id} · {d.titulo}</a></td>
                    <td>{dataHora(d.em)}</td><td>{d.estado}</td><td>{d.coluna}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </details>
      )}

      {dados && (
        <p className="text-xs text-ds-text">
          {dados.ultimaColeta ? `Última coleta do Azure: ${dataHora(dados.ultimaColeta)}` : 'Ainda sem coleta do Azure'} · {plural(dados.totalCards, 'card', 'cards')}
        </p>
      )}
    </div>
  );
};

export default FluxoDevQADashboard;
