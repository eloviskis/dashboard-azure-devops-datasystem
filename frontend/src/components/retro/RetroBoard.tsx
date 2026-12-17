// Retrô ao vivo: o quadro (cards, votos, comentários, grupos, cronômetro, imagens e GIFs). O participante usa na
// página pública /retro/<token> (RetroBoardPage); o facilitador usa dentro da aba Retrô, com a barra de controles
// (prop toolbar). Cards ocultos e anonimato já chegam resolvidos do servidor: a tela só mostra o que recebeu.
// Dois formatos: colunas (como o EasyRetro) ou board livre (como o Miro, CanvasBoard: as colunas viram áreas).
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { boardApi, boardCred, boardImg } from './retroApi.ts';
import type { BoardApi, BoardCard, BoardError, BoardState, Gif } from './retroApi.ts';
import { Btn, Input, NOTE_COLORS, NOTE_INK, Select, TextArea, fmtDate, useToast } from './retroUi.tsx';
import { giphyMediaUrl } from '../../utils/retroParser.ts';
import { CARD_W, areaDoCard, areasDoBoard, encaixar, vagaNaArea } from './retroCanvas.ts';
import type { Pos } from './retroCanvas.ts';

// ponytail: polling a cada 2 s com número de versão (resposta curta quando nada mudou). Se o atraso incomodar, o
// caminho é SSE (o Nginx já repassa os cabeçalhos de Upgrade).
const POLL_MS = 2000;
const MAX_MB = 5;
const MAX_IMAGES = 4;
const IMG_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const INK_SOFT = `${NOTE_INK}55`;

type Toast = (text: string, error?: boolean) => void;
type Run = (fn: () => Promise<unknown>, ok?: string) => Promise<void>;

async function uploadImage(api: BoardApi, file: File) {
  if (!IMG_TYPES.includes(file.type)) throw new Error('Use imagem PNG, JPG, GIF ou WEBP');
  if (file.size > MAX_MB * 1024 * 1024) throw new Error(`Imagem maior que ${MAX_MB} MB`);
  return (await api.upload(file)).src;
}

// ---------------------------------------------------------------- GIFs: busca enquanto digita (KLIPY/GIPHY, com chave no servidor)
// e link da GIPHY (sempre). Aberto sem texto, mostra os GIFs em alta; rolando até o fim, carrega mais.
const PROVIDER_LABEL: Record<string, string> = { klipy: 'KLIPY', giphy: 'GIPHY' };
const GifPicker: React.FC<{ api: BoardApi; toast: Toast; provider: string | null; onPick: (src: string) => void; onClose: () => void }> = ({ api, toast, provider, onPick, onClose }) => {
  const [q, setQ] = useState('');
  const [link, setLink] = useState('');
  const [showLink, setShowLink] = useState(!provider);
  const [list, setList] = useState<Gif[]>([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(!!provider);
  const reqId = useRef(0);

  // Busca 300 ms depois de parar de digitar; resposta de uma busca antiga (reqId mudou) é descartada.
  useEffect(() => {
    if (!provider) return;
    const id = ++reqId.current;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const r = await api.gifs(q.trim(), 1);
        if (id === reqId.current) { setList(r.items); setPage(1); setHasNext(r.hasNext); }
      } catch (err) { if (id === reqId.current) { setList([]); setHasNext(false); toast((err as Error).message, true); } }
      finally { if (id === reqId.current) setLoading(false); }
    }, q.trim() ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, provider]); // eslint-disable-line react-hooks/exhaustive-deps

  const more = async () => {
    if (loading || !hasNext) return;
    const id = reqId.current;
    setLoading(true);
    try {
      const r = await api.gifs(q.trim(), page + 1);
      if (id === reqId.current) { setList(l => [...l, ...r.items.filter(g => !l.some(x => x.src === g.src))]); setPage(page + 1); setHasNext(r.hasNext); }
    } catch { if (id === reqId.current) setHasNext(false); }
    finally { if (id === reqId.current) setLoading(false); }
  };
  const addLink = (e: React.FormEvent) => {
    e.preventDefault();
    const src = giphyMediaUrl(link);
    if (!src) { toast('Cole o link de um GIF da GIPHY (giphy.com/gifs/…). De outro site, baixe o GIF e use o botão Imagem.', true); return; }
    onPick(src);
  };
  return (
    <div className="mt-2 rounded-lg border border-ds-border bg-ds-dark-blue p-2 space-y-2 shadow-xl"
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div className="flex items-center gap-1">
        {provider ? (
          <Input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={`🔍 Pesquisar ${PROVIDER_LABEL[provider] || 'GIF'}`}
            aria-label="Pesquisar GIF" maxLength={50} className="!py-1.5" />
        ) : <span className="flex-1 text-xs font-medium text-ds-light-text">GIF</span>}
        <Btn onClick={onClose} aria-label="Fechar GIF">✕</Btn>
      </div>

      {provider && (
        <div className="grid grid-cols-2 gap-1 max-h-72 overflow-y-auto pr-0.5" aria-busy={loading}
          onScroll={e => { const el = e.currentTarget; if (el.scrollTop + el.clientHeight > el.scrollHeight - 120) more(); }}>
          {list.map(g => (
            <button key={g.src} type="button" onClick={() => onPick(g.src)} title={g.title}
              className="rounded overflow-hidden bg-ds-navy focus:outline-none focus-visible:ring-2 focus-visible:ring-ds-green">
              <img src={g.preview} alt={g.title || 'GIF'} loading="lazy" className="w-full h-24 object-cover" />
            </button>
          ))}
          {loading && <p className="col-span-2 text-center text-xs text-ds-text py-2" role="status">Carregando GIFs…</p>}
          {!loading && !list.length && <p className="col-span-2 text-center text-xs text-ds-text py-2">Nenhum GIF encontrado.</p>}
        </div>
      )}

      {showLink ? (
        <>
          <form onSubmit={addLink} className="flex gap-1">
            <Input autoFocus={!provider} value={link} onChange={e => setLink(e.target.value)} placeholder="Cole o link do GIF da GIPHY" aria-label="Link do GIF da GIPHY" maxLength={500} />
            <Btn type="submit" disabled={!link.trim()}>Usar</Btn>
          </form>
          {!provider && (
            <p className="text-[11px] text-ds-text">
              Ache o GIF em <a href="https://giphy.com" target="_blank" rel="noreferrer" className="underline hover:text-ds-light-text">giphy.com</a>, copie o link e cole acima.
              Tem o arquivo .gif? Use o botão 🖼️ Imagem, ou cole/arraste no card.
            </p>
          )}
        </>
      ) : <button type="button" className="text-[11px] text-ds-text underline hover:text-ds-light-text" onClick={() => setShowLink(true)}>Colar link da GIPHY</button>}

      {provider && <p className="text-[10px] text-center text-ds-text">Powered by {PROVIDER_LABEL[provider] || provider}</p>}
    </div>
  );
};

// ---------------------------------------------------------------- escrever / editar card
const Composer: React.FC<{
  api: BoardApi; gifs: string | null; toast: Toast; label: string; submitLabel: string;
  initial?: { text: string; images: string[] }; onSubmit: (text: string, images: string[]) => Promise<void>; onCancel?: () => void;
}> = ({ api, gifs, toast, label, submitLabel, initial, onSubmit, onCancel }) => {
  const [text, setText] = useState(initial?.text || '');
  const [images, setImages] = useState<string[]>(initial?.images || []);
  const [uploading, setUploading] = useState(false);
  const [gifOpen, setGifOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const full = images.length >= MAX_IMAGES;

  const addFiles = async (files: File[]) => {
    const imgs = files.filter(f => f.type.startsWith('image/')).slice(0, MAX_IMAGES - images.length);
    if (!imgs.length) return;
    setUploading(true);
    try { for (const f of imgs) { const src = await uploadImage(api, f); setImages(l => [...l, src].slice(0, MAX_IMAGES)); } }
    catch (e) { toast((e as Error).message, true); } finally { setUploading(false); }
  };
  const submit = async () => {
    if (!text.trim() && !images.length) return;
    setBusy(true);
    try {
      await onSubmit(text.trim(), images);
      if (!initial) { setText(''); setImages([]); setGifOpen(false); }
    } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-2"
      onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
      onDrop={e => { if (e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); addFiles(Array.from(e.dataTransfer.files)); } }}>
      <TextArea value={text} onChange={e => setText(e.target.value)} maxLength={2000} rows={2} aria-label={label}
        placeholder="Escreva um card…" title="Ctrl+Enter envia. Dá para colar (Ctrl+V) ou arrastar uma imagem aqui."
        onPaste={e => { const f = Array.from(e.clipboardData.files); if (f.length) { e.preventDefault(); addFiles(f); } }}
        onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } }} />
      {images.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {images.map(src => (
            <span key={src} className="relative">
              <img src={boardImg(src)} alt="Imagem anexada" className="h-14 rounded" />
              <button type="button" onClick={() => setImages(l => l.filter(x => x !== src))} aria-label="Remover imagem"
                className="absolute -top-1.5 -right-1.5 bg-ds-dark-blue text-ds-light-text border border-ds-border rounded-full w-5 h-5 text-xs leading-none">×</button>
            </span>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1">
        <input ref={fileRef} type="file" accept={IMG_TYPES.join(',')} multiple className="sr-only" tabIndex={-1} aria-hidden
          onChange={e => { addFiles(Array.from(e.target.files || [])); e.target.value = ''; }} />
        <Btn onClick={() => fileRef.current?.click()} disabled={uploading || full} title={`PNG, JPG, GIF ou WEBP até ${MAX_MB} MB`}>🖼️ Imagem</Btn>
        <Btn onClick={() => setGifOpen(o => !o)} disabled={full} aria-expanded={gifOpen}>GIF</Btn>
        {uploading && <span className="text-[11px] text-ds-text" role="status">Enviando imagem…</span>}
        <span className="flex-1" />
        {onCancel && <Btn onClick={onCancel}>Cancelar</Btn>}
        <Btn variant="primary" disabled={busy || uploading || (!text.trim() && !images.length)} onClick={submit}>{submitLabel}</Btn>
      </div>
      {gifOpen && <GifPicker api={api} toast={toast} provider={gifs} onClose={() => setGifOpen(false)}
        onPick={src => { setImages(l => [...l, src].slice(0, MAX_IMAGES)); setGifOpen(false); }} />}
    </div>
  );
};

// ---------------------------------------------------------------- cronômetro (servidor guarda só o fim)
const Timer: React.FC<{ endsAt: string | null; offset: number }> = ({ endsAt, offset }) => {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    if (!endsAt) return;
    setNow(Date.now() + offset);
    const t = setInterval(() => setNow(Date.now() + offset), 500);
    return () => clearInterval(t);
  }, [endsAt, offset]);
  if (!endsAt) return null;
  const left = Math.max(0, Math.round((Date.parse(endsAt) - now) / 1000));
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  const cls = !left ? 'border-red-400/60 text-red-300 animate-pulse' : left <= 30 ? 'border-amber-300/60 text-amber-300' : 'border-ds-border text-ds-light-text';
  return (
    <span role="timer" aria-label={left ? `Faltam ${mm} minutos e ${ss} segundos` : 'Tempo esgotado'}
      className={`font-mono text-sm px-2 py-1 rounded-lg border ${cls}`}>⏱ {left ? `${mm}:${ss}` : 'Tempo esgotado'}</span>
  );
};

// ---------------------------------------------------------------- card
const chip = 'text-[11px] px-2 py-0.5 rounded-full border disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-ds-dark-blue';

const CardView: React.FC<{
  card: BoardCard; color: string; state: BoardState; api: BoardApi; run: Run; toast: Toast;
  others: { id: number; label: string }[]; dragId: React.MutableRefObject<number | null>; livre?: boolean;
}> = ({ card, color, state, api, run, toast, others, dragId, livre }) => {
  const [editing, setEditing] = useState<number | null>(null);
  const [showComments, setShowComments] = useState(false);
  const [comment, setComment] = useState('');
  const [grouping, setGrouping] = useState(false);
  const [reacting, setReacting] = useState(false);
  const [over, setOver] = useState(false);

  if (card.hidden) {
    return (
      <div className="p-3 text-xs select-none shadow-md" style={{ background: `${color}66`, color: NOTE_INK, borderRadius: '2px 2px 14px 2px' }}>
        <span aria-hidden className="block blur-[3px]">████ ██████ ███ ████</span>
        <p className="mt-1">🙈 Oculto até o facilitador revelar</p>
      </div>
    );
  }
  const items = card.items || [];
  const comments = card.comments || [];
  const votingOpen = state.settings.votingOpen;
  const canVote = votingOpen && (card.myVote || state.me.votesLeft === null || state.me.votesLeft > 0);

  return (
    <div draggable={!livre && editing === null}
      onDragStart={e => { dragId.current = card.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(card.id)); }}
      onDragEnd={() => { dragId.current = null; }}
      onDragOver={e => { if (dragId.current && dragId.current !== card.id) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={e => {
        const from = dragId.current;
        if (!from) return;
        e.preventDefault(); setOver(false); dragId.current = null;
        if (from !== card.id) run(() => api.group(from, card.id), 'Cards agrupados');
      }}
      className={`p-3 text-sm space-y-2 shadow-md ${over ? 'ring-2 ring-ds-green' : ''}`}
      style={{ background: color, color: NOTE_INK, borderRadius: '2px 2px 14px 2px' }}>
      {items.map((it, i) => (
        <div key={it.id}>
          {i > 0 && <hr className="my-1.5 border-0 border-t border-dashed" style={{ borderColor: INK_SOFT }} />}
          {editing === it.id ? (
            <Composer api={api} gifs={state.gifProvider} toast={toast} label="Editar card" submitLabel="Salvar" initial={{ text: it.text, images: it.images }}
              onCancel={() => setEditing(null)}
              onSubmit={async (t, im) => { await api.editCard(it.id, t, im); setEditing(null); await run(async () => undefined); }} />
          ) : (
            <>
              {it.text && <p className="whitespace-pre-wrap break-words">{it.text}</p>}
              {/* Largura toda do card, na proporção da imagem; uma muito alta é cortada em 24rem (não toma a coluna) */}
              {it.images.map(src => <img key={src} src={boardImg(src)} alt="Imagem do card" loading="lazy" className="mt-1 block w-full h-auto max-h-96 object-cover rounded" />)}
              <div className="flex flex-wrap items-center gap-2 text-[11px] opacity-80 mt-1">
                {it.author && <span>— {it.author}</span>}
                {it.mine && <>
                  <button type="button" className="underline" onClick={() => setEditing(it.id)}>Editar</button>
                  <button type="button" className="underline" onClick={() => { if (window.confirm('Apagar este card?')) run(() => api.deleteCard(it.id), 'Card apagado'); }}>Apagar</button>
                </>}
                {i > 0 && <button type="button" className="underline" onClick={() => run(() => api.ungroup(it.id), 'Card separado do grupo')}>Separar</button>}
              </div>
            </>
          )}
        </div>
      ))}

      {/* Reações: clicar liga/desliga a sua; em quadro com nomes, o título mostra quem reagiu */}
      {!!card.reactions?.length && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {card.reactions.map(r => (
            <button key={r.emoji} type="button" aria-pressed={r.mine} onClick={() => run(() => api.react(card.id, r.emoji))}
              title={r.who?.length ? r.who.join(', ') : r.mine ? 'Tirar minha reação' : 'Reagir também'}
              aria-label={`${r.emoji} ${r.count}${r.mine ? ', você reagiu' : ''}`}
              className={chip} style={r.mine ? { background: NOTE_INK, color: '#fff', borderColor: NOTE_INK } : { borderColor: INK_SOFT }}>
              {r.emoji} {r.count}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        <button type="button" aria-pressed={!!card.myVote} disabled={!canVote}
          onClick={() => run(() => (card.myVote ? api.unvote(card.id) : api.vote(card.id)))}
          title={!votingOpen ? 'Votação fechada' : !canVote ? 'Você já usou seus votos' : card.myVote ? 'Tirar meu voto' : 'Votar'}
          className={`${chip} font-semibold`} style={card.myVote ? { background: NOTE_INK, color: '#fff', borderColor: NOTE_INK } : { borderColor: INK_SOFT }}>
          ▲ {card.votes} {card.votes === 1 ? 'voto' : 'votos'}
        </button>
        <button type="button" aria-expanded={showComments} onClick={() => setShowComments(s => !s)} className={chip} style={{ borderColor: INK_SOFT }}>
          💬 {comments.length}<span className="sr-only"> comentários</span>
        </button>
        <button type="button" aria-expanded={grouping} onClick={() => setGrouping(g => !g)} className={chip} style={{ borderColor: INK_SOFT }}
          title="Juntar com outro card (ou arraste este card sobre outro)">⧉ Agrupar</button>
        {!!state.reactionOptions?.length && (
          <button type="button" aria-expanded={reacting} onClick={() => setReacting(v => !v)} className={chip} style={{ borderColor: INK_SOFT }}>😊 Reagir</button>
        )}
      </div>

      {reacting && (
        <div role="group" aria-label="Escolha a reação" className="flex flex-wrap gap-0.5">
          {(state.reactionOptions || []).map(e => (
            <button key={e} type="button" aria-label={`Reagir com ${e}`} onClick={() => { setReacting(false); run(() => api.react(card.id, e)); }}
              className="text-lg leading-none px-1 py-0.5 rounded hover:bg-white/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-ds-dark-blue">{e}</button>
          ))}
        </div>
      )}

      {grouping && (
        <Select aria-label="Agrupar com qual card" value="" className="!text-xs !py-1"
          onChange={e => { const into = Number(e.target.value); if (into) { setGrouping(false); run(() => api.group(card.id, into), 'Cards agrupados'); } }}>
          <option value="">Juntar com…</option>
          {others.filter(o => o.id !== card.id).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </Select>
      )}

      {showComments && (
        <div className="space-y-1">
          {comments.map(c => (
            <p key={c.id} className="text-[12px] break-words">
              ↳ {c.text}{c.author ? ` — ${c.author}` : ''}
              {c.mine && <button type="button" className="ml-1 underline opacity-70" onClick={() => run(() => api.deleteComment(c.id))}>apagar</button>}
            </p>
          ))}
          <form className="flex gap-1" onSubmit={e => {
            e.preventDefault();
            const t = comment.trim();
            if (t) run(async () => { await api.comment(card.id, t); setComment(''); });
          }}>
            <input value={comment} onChange={e => setComment(e.target.value)} maxLength={1000} placeholder="Comentar…" aria-label="Comentário"
              className="flex-1 min-w-0 rounded px-2 py-1 text-xs bg-white/60 focus:outline-none focus:ring-1" style={{ color: NOTE_INK }} />
            <button type="submit" className="text-[11px] font-semibold underline">Enviar</button>
          </form>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------- board livre (estilo Miro)
// Board grande com uma área por coluna (retroCanvas.ts), navegado com translate + scale. Arrastar o fundo navega,
// arrastar o card move (todo mundo move, ao soltar grava posição e área), duplo clique num espaço vazio cria card ali.
// ponytail: sem pinça de dois dedos no celular (lá o zoom é pelos botões) e sem ordem de sobreposição gravada: o card
// sob o mouse/foco vem pra frente. Se fizer falta, o caminho é tratar 2 ponteiros e guardar um z por card.
const ZOOM_MIN = 0.2;
const ZOOM_MAX = 2;
const INTERATIVO = 'button:not([data-alca]), a, input, textarea, select, [data-sem-gesto]';
const SETAS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const clamp = (n: number, a: number, b: number) => Math.min(Math.max(n, a), b);

type Gesto = { id: number | null; inicio: Pos; origem: Pos; moveu: boolean };

const CanvasBoard: React.FC<{
  state: BoardState; api: BoardApi; run: Run; toast: Toast; refresh: () => Promise<void>;
  others: { id: number; label: string }[]; dragId: React.MutableRefObject<number | null>;
}> = ({ state, api, run, toast, refresh, others, dragId }) => {
  const board = useMemo(() => areasDoBoard(state.columns.length), [state.columns.length]);
  const vpRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, z: 1 });
  const viewRef = useRef(view);
  viewRef.current = view;
  // Posição local enquanto arrasta (ou move pelo teclado), até o servidor confirmar
  const [local, setLocal] = useState<Record<number, Pos>>({});
  const localRef = useRef(local);
  localRef.current = local;
  const [arrastando, setArrastando] = useState<number | null>(null);
  const gesto = useRef<Gesto | null>(null);
  const [novo, setNovo] = useState<{ col: number; pos: Pos; tela: Pos } | null>(null);
  const novoRef = useRef<HTMLDivElement>(null);

  // Onde cada card aparece: posição gravada; card sem posição vai pra próxima vaga da área dele
  const posicoes = useMemo(() => {
    const m = new Map<number, Pos>();
    const conta: number[] = [];
    for (const c of state.cards) {
      const k = (conta[c.col] = (conta[c.col] ?? -1) + 1);
      m.set(c.id, c.x != null && c.y != null ? { x: c.x, y: c.y } : vagaNaArea(board.areas[c.col] ?? board.areas[0], k));
    }
    return m;
  }, [state.cards, board]);
  const posDe = (id: number): Pos => localRef.current[id] ?? posicoes.get(id) ?? { x: 0, y: 0 };

  const tamanho = () => vpRef.current?.getBoundingClientRect() ?? { width: 800, height: 600, left: 0, top: 0 };
  const ajustar = useCallback(() => {
    const { width, height } = tamanho();
    const z = clamp(Math.min(width / board.w, height / board.h) * 0.96, ZOOM_MIN, ZOOM_MAX);
    setView({ z, x: (width - board.w * z) / 2, y: (height - board.h * z) / 2 });
  }, [board]);
  useLayoutEffect(() => { ajustar(); }, [ajustar]);

  // Zoom mantendo parado o ponto (cx, cy) da tela; sem ponto, o centro
  const zoomEm = (fator: number, cx?: number, cy?: number) => setView(v => {
    const r = tamanho();
    const px = cx ?? r.width / 2;
    const py = cy ?? r.height / 2;
    const z = clamp(v.z * fator, ZOOM_MIN, ZOOM_MAX);
    return { z, x: px - ((px - v.x) * z) / v.z, y: py - ((py - v.y) * z) / v.z };
  });

  // Roda: navega (Shift = de lado); Ctrl/⌘ + roda ou pinça do trackpad: zoom. Listener não passivo pra segurar a página.
  useEffect(() => {
    const el = vpRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('.overflow-y-auto, [data-sem-gesto]')) return; // lista de GIFs, card novo
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoomEm(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
      else setView(v => ({ ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey ? 0 : e.deltaY) }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (novo) novoRef.current?.querySelector('textarea')?.focus(); }, [novo]);

  const salvar = (id: number) => {
    const p = localRef.current[id];
    if (!p) return;
    run(() => api.move(id, p.x, p.y, areaDoCard(board, p))).then(() => setLocal(l => {
      const { [id]: _, ...resto } = l; // eslint-disable-line @typescript-eslint/no-unused-vars
      return resto;
    }));
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const alvo = e.target as HTMLElement;
    if (e.button !== 0 || gesto.current || alvo.closest(INTERATIVO)) return;
    const cardEl = alvo.closest<HTMLElement>('[data-card]');
    const id = cardEl ? Number(cardEl.dataset.card) : null;
    gesto.current = { id, inicio: { x: e.clientX, y: e.clientY }, origem: id !== null ? posDe(id) : { x: viewRef.current.x, y: viewRef.current.y }, moveu: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gesto.current;
    if (!g) return;
    const dx = e.clientX - g.inicio.x;
    const dy = e.clientY - g.inicio.y;
    if (!g.moveu && Math.hypot(dx, dy) < 4) return;
    if (!g.moveu && g.id !== null) setArrastando(g.id);
    g.moveu = true;
    if (g.id === null) setView(v => ({ ...v, x: g.origem.x + dx, y: g.origem.y + dy }));
    else {
      const z = viewRef.current.z;
      const id = g.id;
      setLocal(l => ({ ...l, [id]: encaixar(board, { x: g.origem.x + dx / z, y: g.origem.y + dy / z }) }));
    }
  };
  const onPointerUp = () => {
    const g = gesto.current;
    gesto.current = null;
    setArrastando(null);
    if (g?.moveu && g.id !== null) salvar(g.id);
  };
  const aTela = (e: { clientX: number; clientY: number }): Pos => { const r = tamanho(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const onDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const alvo = e.target as HTMLElement;
    if (alvo.closest('[data-card]') || alvo.closest(INTERATIVO)) return;
    const t = aTela(e);
    const v = viewRef.current;
    // O meio do topo do card fica no ponto clicado
    const pos = encaixar(board, { x: (t.x - v.x) / v.z - CARD_W / 2, y: (t.y - v.y) / v.z - 16 });
    setNovo({ col: areaDoCard(board, pos), pos, tela: t });
  };
  const novoNaArea = (i: number) => {
    const a = board.areas[i];
    const v = viewRef.current;
    const pos = vagaNaArea(a, state.cards.filter(c => c.col === i).length);
    setNovo({ col: i, pos, tela: { x: pos.x * v.z + v.x, y: pos.y * v.z + v.y } });
  };
  const moverPeloTeclado = (id: number, e: React.KeyboardEvent) => {
    const d = SETAS[e.key];
    if (!d) return;
    e.preventDefault();
    const passo = e.shiftKey ? 100 : 20;
    const p = posDe(id);
    setLocal(l => ({ ...l, [id]: encaixar(board, { x: p.x + d[0] * passo, y: p.y + d[1] * passo }) }));
  };

  const { width: vw, height: vh } = tamanho();
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Zoom do board" className="flex items-center gap-1">
          <Btn onClick={() => zoomEm(1 / 1.25)} aria-label="Diminuir zoom">−</Btn>
          <Btn onClick={() => zoomEm(1 / viewRef.current.z)} title="Voltar para 100%" aria-label={`Zoom ${Math.round(view.z * 100)}%, voltar para 100%`}>{Math.round(view.z * 100)}%</Btn>
          <Btn onClick={() => zoomEm(1.25)} aria-label="Aumentar zoom">+</Btn>
          <Btn onClick={ajustar} title="Mostrar o board inteiro">Ajustar</Btn>
        </div>
        <p className="text-[11px] text-ds-text">
          Arraste o fundo para navegar · Ctrl + roda para zoom · duplo clique num espaço vazio cria um card · arraste o card (ou foque ✥ e use as setas) para mover
        </p>
      </div>
      <div ref={vpRef} role="region" aria-label="Board livre"
        className="relative h-[72vh] min-h-96 overflow-hidden rounded-lg border border-ds-border bg-ds-navy select-none cursor-grab"
        style={{ touchAction: 'none' }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onDoubleClick={onDoubleClick}>
        <div data-board className="absolute left-0 top-0 origin-top-left"
          style={{ width: board.w, height: board.h, transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
          {board.areas.map(a => {
            const col = state.columns[a.i];
            const color = NOTE_COLORS[a.i % NOTE_COLORS.length];
            const lista = state.cards.filter(k => k.col === a.i);
            return (
              <section key={a.i} aria-labelledby={`board-area-${a.i}`} className="absolute rounded-2xl border-2"
                style={{ left: a.x, top: a.y, width: a.w, height: a.h, background: `${color}1a`, borderColor: `${color}66` }}>
                {/* Grande de propósito: precisa dar para ler com o board inteiro na tela (zoom ~40%) */}
                <header className="flex items-start gap-4 px-6 pt-4">
                  <div className="min-w-0 flex-1">
                    <h3 id={`board-area-${a.i}`} className="text-4xl font-bold truncate" style={{ color }}>
                      {col?.name} <span className="text-2xl font-normal text-ds-text">{lista.length}</span>
                    </h3>
                    {col?.description && <p className="text-xl text-ds-text truncate">{col.description}</p>}
                  </div>
                  <Btn onClick={() => novoNaArea(a.i)} aria-label={`Novo card em ${col?.name}`} className="!text-xl !px-4 !py-2">+ Card</Btn>
                </header>
                {lista.map(card => {
                  const p = posDe(card.id);
                  return (
                    <div key={card.id} data-card={card.hidden ? undefined : card.id}
                      className={`absolute ${arrastando === card.id ? 'z-30 cursor-grabbing opacity-90' : 'z-10 hover:z-20 focus-within:z-20'}`}
                      style={{ left: p.x - a.x, top: p.y - a.y, width: CARD_W }}>
                      {!card.hidden && (
                        <button type="button" data-alca aria-label="Mover card: use as setas (Shift anda mais)"
                          title="Arraste para mover, ou use as setas do teclado"
                          onKeyDown={e => moverPeloTeclado(card.id, e)} onKeyUp={e => { if (SETAS[e.key]) salvar(card.id); }}
                          className="absolute -top-2.5 -right-2.5 z-10 w-6 h-6 rounded-full text-xs leading-none bg-ds-dark-blue text-ds-light-text border border-ds-border cursor-grab focus:outline-none focus-visible:ring-2 focus-visible:ring-ds-green">✥</button>
                      )}
                      <CardView card={card} color={color} state={state} api={api} run={run} toast={toast} others={others} dragId={dragId} livre />
                    </div>
                  );
                })}
              </section>
            );
          })}
        </div>
        {novo && (
          <div ref={novoRef} data-sem-gesto role="dialog" aria-label={`Novo card em ${state.columns[novo.col]?.name}`}
            className="absolute z-40 w-80 max-w-[calc(100%-1rem)] rounded-lg border border-ds-border bg-ds-dark-blue p-3 shadow-2xl cursor-auto select-text"
            style={{ left: clamp(novo.tela.x, 8, Math.max(8, vw - 328)), top: clamp(novo.tela.y, 8, Math.max(8, vh - 230)) }}
            onKeyDown={e => { if (e.key === 'Escape') setNovo(null); }}>
            <p className="text-xs font-semibold text-ds-light-text mb-2">Novo card em {state.columns[novo.col]?.name}</p>
            <Composer api={api} gifs={state.gifProvider} toast={toast} label={`Novo card em ${state.columns[novo.col]?.name}`} submitLabel="Adicionar"
              onCancel={() => setNovo(null)}
              onSubmit={async (t, im) => { await api.addCard(novo.col, t, im, novo.pos); setNovo(null); await refresh(); }} />
          </div>
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- entrar (nome ou anônimo)
type BoardInfo = Awaited<ReturnType<BoardApi['info']>>;
const JoinForm: React.FC<{ api: BoardApi; token: string; onJoined: () => void; onGone: (msg: string) => void }> = ({ api, token, onJoined, onGone }) => {
  const [info, setInfo] = useState<BoardInfo | null>(null);
  const [name, setName] = useState(() => boardCred.lastName());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api.info().then(setInfo).catch(e => onGone((e as Error).message)); }, [api]); // eslint-disable-line react-hooks/exhaustive-deps

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      const r = await api.join(name.trim());
      boardCred.set(token, r.participant);
      boardCred.lastName(name.trim());
      onJoined();
    } catch (ex) { setErr((ex as Error).message); } finally { setBusy(false); }
  };
  if (!info) return <p className="text-sm text-ds-text">Carregando…</p>;
  return (
    <form onSubmit={join} className="max-w-md mx-auto mt-10 bg-ds-navy border border-ds-border rounded-xl p-6 space-y-4">
      <div>
        <h2 className="text-lg font-bold text-ds-light-text">{info.title}</h2>
        <p className="text-sm text-ds-text">{info.teamLabel}{info.date ? ` · ${fmtDate(info.date, true)}` : ''}</p>
      </div>
      <label className="block">
        <span className="block text-xs font-medium text-ds-text mb-1">Seu nome (opcional)</span>
        <Input value={name} onChange={e => setName(e.target.value)} maxLength={60} placeholder="Anônimo" autoFocus />
      </label>
      <p className="text-xs text-ds-text">
        {info.anonymous
          ? 'Esta retro é anônima: na tela ninguém vê quem escreveu cada card, nem o facilitador.'
          : 'Nesta retro o seu nome aparece nos cards e comentários que você escrever.'}
      </p>
      {err && <p className="text-sm text-red-300" role="alert">{err}</p>}
      <Btn type="submit" variant="primary" disabled={busy} className="w-full !py-2 !text-sm">Entrar na retro</Btn>
    </form>
  );
};

// ---------------------------------------------------------------- quadro
export const RetroBoard: React.FC<{ token: string; toolbar?: (s: BoardState, refresh: () => Promise<void>) => React.ReactNode }> = ({ token, toolbar }) => {
  const api = useMemo(() => boardApi(token), [token]);
  const [joined, setJoined] = useState(() => !!boardCred.get(token));
  const [state, setState] = useState<BoardState | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [byVotes, setByVotes] = useState(false);
  const vRef = useRef(0);
  const dragId = useRef<number | null>(null);
  const { toast, toastNode } = useToast();

  const refresh = useCallback(async () => {
    try {
      const s = await api.state(vRef.current);
      if (s.unchanged) return;
      vRef.current = s.v;
      setOffset(Date.parse(s.serverNow) - Date.now());
      setState(s);
    } catch (e) {
      const status = (e as BoardError).status;
      if (status === 401) { boardCred.clear(token); vRef.current = 0; setJoined(false); }
      else if (status === 404 || status === 410) setGone((e as Error).message);
      // sem rede: tenta de novo no próximo ciclo
    }
  }, [api, token]);

  useEffect(() => {
    if (!joined || gone) return;
    let stop = false;
    let t = 0;
    const loop = async () => {
      if (!document.hidden) await refresh();
      if (!stop) t = window.setTimeout(loop, POLL_MS);
    };
    loop();
    const onVis = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { stop = true; clearTimeout(t); document.removeEventListener('visibilitychange', onVis); };
  }, [joined, gone, refresh]);

  const run: Run = useCallback(async (fn, ok) => {
    try { await fn(); if (ok) toast(ok); } catch (e) { toast((e as Error).message, true); }
    await refresh();
  }, [refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  if (gone) return <div className="text-center py-16 text-sm text-ds-light-text bg-ds-navy rounded-xl border border-ds-border">{gone}</div>;
  if (!joined) return <JoinForm api={api} token={token} onJoined={() => setJoined(true)} onGone={setGone} />;
  if (!state) return <div className="flex justify-center py-20"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-ds-green" /></div>;

  const hiddenMode = state.settings.hideUntilReveal && !state.revealed;
  const livre = state.settings.layout === 'livre';
  const label = (c: BoardCard) => `${state.columns[c.col]?.name || ''}: ${(c.items?.[0]?.text || '(imagem)').slice(0, 50)}`;
  const others = state.cards.filter(c => !c.hidden).map(c => ({ id: c.id, label: label(c) }));
  const pill = 'text-[11px] px-2 py-1 rounded-full border';

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-ds-light-text">{state.title}</h2>
          <p className="text-xs text-ds-text">
            {state.teamLabel}{state.date ? ` · ${fmtDate(state.date, true)}` : ''} · {state.participants} {state.participants === 1 ? 'participante' : 'participantes'} · você: {state.me.name}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Timer endsAt={state.timerEndsAt} offset={offset} />
          {hiddenMode && <span className={`${pill} border-amber-300/40 text-amber-300`}>🙈 Cards ocultos até revelar</span>}
          <span className={`${pill} ${state.settings.votingOpen ? 'border-ds-green/40 text-ds-green' : 'border-ds-border text-ds-text'}`}>
            {state.settings.votingOpen ? `Votação aberta${state.me.votesLeft !== null ? ` · restam ${state.me.votesLeft}` : ''}` : 'Votação fechada'}
          </span>
          {state.settings.anonymous && <span className={`${pill} border-ds-border text-ds-text`}>Anônima</span>}
          {!livre && <Btn onClick={() => setByVotes(b => !b)} aria-pressed={byVotes}>{byVotes ? 'Ordem: mais votados' : 'Ordem: chegada'}</Btn>}
        </div>
      </header>

      {toolbar?.(state, refresh)}

      {/* Colunas dividem a largura da tela (mínimo 12rem cada; abaixo disso rola de lado). No celular, uma embaixo da outra. */}
      {livre ? <CanvasBoard state={state} api={api} run={run} toast={toast} refresh={refresh} others={others} dragId={dragId} /> : (
      <div className="overflow-x-auto pb-4">
        <div className="grid gap-4 items-start grid-cols-1 sm:grid-cols-(--retro-cols)"
          style={{ '--retro-cols': `repeat(${state.columns.length}, minmax(12rem, 1fr))` } as React.CSSProperties}>
        {state.columns.map((c, i) => {
          const color = NOTE_COLORS[i % NOTE_COLORS.length];
          const list = state.cards.filter(k => k.col === i);
          const sorted = byVotes ? [...list].sort((a, b) => (b.votes || 0) - (a.votes || 0)) : list;
          return (
            <section key={i} className="min-w-0 space-y-3" aria-labelledby={`board-col-${i}`}>
              <div>
                <div className="flex items-center gap-2">
                  <span aria-hidden className="w-3 h-3 rounded-sm" style={{ background: color }} />
                  <h3 id={`board-col-${i}`} className="text-sm font-semibold text-ds-light-text">{c.name}</h3>
                  <span className="text-xs text-ds-text">{list.length}</span>
                </div>
                {c.description && <p className="text-xs text-ds-text mt-1">{c.description}</p>}
              </div>
              <Composer api={api} gifs={state.gifProvider} toast={toast} label={`Novo card em ${c.name}`} submitLabel="Adicionar"
                onSubmit={async (t, im) => { await api.addCard(i, t, im); await refresh(); }} />
              {sorted.map(card => (
                <CardView key={card.id} card={card} color={color} state={state} api={api} run={run} toast={toast} others={others} dragId={dragId} />
              ))}
            </section>
          );
        })}
        </div>
      </div>
      )}
      {toastNode}
    </div>
  );
};

// Página pública /retro/<token> (sem login, sem o resto do app).
export const RetroBoardPage: React.FC<{ token: string }> = ({ token }) => {
  useEffect(() => { document.title = 'Retrô ao vivo · DSMetrics'; }, []);
  return (
    <div className="min-h-screen bg-ds-dark-blue text-ds-light-text">
      <header className="px-4 sm:px-6 py-3 border-b border-ds-border flex items-center gap-2">
        <span className="font-bold text-ds-green">DSMetrics</span><span className="text-sm text-ds-text">· Retrô ao vivo</span>
      </header>
      <main className="p-4 sm:p-6"><RetroBoard token={token} /></main>
    </div>
  );
};
