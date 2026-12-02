// Exporta o board de uma retro (colunas, cards, votos, comentários e imagens) em Excel e em PDF.
// - Excel: exceljs (já usado no Painel por Time), uma linha por card, baixado pelo mesmo caminho de baixarXlsx.
// - PDF: impressão do próprio navegador ("Salvar como PDF") de uma página montada aqui, num iframe escondido —
//   sem biblioteca nova. Os montadores são puros (testáveis no Node, ver retroExport.check.mjs).
import type { Workbook } from 'exceljs';
import type { RetroDetail } from './retroApi.ts';
import { baixarXlsx } from '../../utils/painelXlsx.ts';

// O que vem da tela: nome do time, data já formatada, cores das colunas e URL absoluta das imagens.
export interface OpcoesExport { time: string; data: string; cores: string[]; imgUrl: (src: string) => string }

export const nomeArquivoRetro = (r: Pick<RetroDetail, 'title' | 'date'>) =>
  `Retro_${r.title.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '')}${r.date ? `_${r.date}` : ''}`;

const qtd = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const resumo = (r: RetroDetail, o: OpcoesExport) =>
  `Time: ${o.time} · Data: ${o.data} · ${qtd(r.stats.cards, 'card', 'cards')} · ${qtd(r.stats.votes, 'voto', 'votos')} · ${qtd(r.stats.comments, 'comentário', 'comentários')}`;

export async function montarRetroXlsx(r: RetroDetail, o: OpcoesExport): Promise<Workbook> {
  // mod.default no Node (CJS); no navegador o Vite já expõe Workbook direto no módulo (igual a painelXlsx.ts)
  const mod = await import('exceljs');
  const ExcelJS = (mod.default ?? mod) as unknown as typeof import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DS Metrics';
  const ws = wb.addWorksheet('Board');
  ws.getCell('A1').value = r.title;
  ws.getCell('A1').font = { bold: true, size: 14 };
  ws.getCell('A2').value = resumo(r, o);
  const CAB = 4;
  ['Coluna', 'Card', 'Votos', 'Comentários', 'Imagens'].forEach((t, i) => {
    const c = ws.getCell(CAB, i + 1);
    c.value = t;
    c.font = { bold: true };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
  });
  let linha = CAB + 1;
  r.columns.forEach((col, ci) => col.cards.forEach(k => {
    const row = ws.getRow(linha++);
    row.values = [col.name, k.t, k.v, k.c.join('\n'), (k.img ?? []).map(o.imgUrl).join('\n')];
    row.alignment = { vertical: 'top', wrapText: true };
    row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${o.cores[ci % o.cores.length].slice(1)}` } };
  }));
  [24, 70, 8, 50, 50].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  ws.views = [{ state: 'frozen', ySplit: CAB }];
  ws.autoFilter = { from: { row: CAB, column: 1 }, to: { row: Math.max(CAB, linha - 1), column: 5 } };
  return wb;
}

// Texto dos cards vem de participantes: escapa tudo que vai para o HTML da impressão (iframe do mesmo site).
const esc = (s: string) => s.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));

export function montarRetroHtml(r: RetroDetail, o: OpcoesExport): string {
  const colunas = r.columns.map((col, ci) => {
    const cor = o.cores[ci % o.cores.length];
    const cards = col.cards.map(k => `
      <div class="card" style="background:${cor}">
        <p>${esc(k.t)}</p>
        ${(k.img ?? []).map(src => `<img src="${esc(o.imgUrl(src))}" alt="Imagem do card">`).join('')}
        <div class="info">▲ ${qtd(k.v, 'voto', 'votos')}${k.c.length ? ` · ${qtd(k.c.length, 'comentário', 'comentários')}` : ''}</div>
        ${k.c.length ? `<ul class="com">${k.c.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
      </div>`).join('');
    return `
    <section class="col">
      <h2 style="border-left:8px solid ${cor}">${esc(col.name)} <small>(${col.cards.length})</small></h2>
      ${col.description ? `<p class="desc">${esc(col.description)}</p>` : ''}
      <div class="cards">${cards || '<p class="desc">Sem cards.</p>'}</div>
    </section>`;
  }).join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(nomeArquivoRetro(r))}</title>
<style>
  @page { size: A4; margin: 14mm; }
  :root { color-scheme: light; }
  body { font-family: "Segoe UI", Arial, sans-serif; color: #14273A; background: #fff; margin: 0; }
  h1 { font-size: 18pt; margin: 0 0 4px; }
  .meta { color: #555; font-size: 10pt; margin: 0 0 14px; }
  .col { margin-bottom: 16px; }
  .col h2 { font-size: 12pt; margin: 0 0 4px; padding-left: 8px; break-after: avoid; }
  .col h2 small { font-weight: normal; color: #666; }
  .desc { font-size: 9pt; color: #555; margin: 0 0 8px; }
  .cards { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; align-items: start; }
  .card { border-radius: 6px; padding: 8px; font-size: 10pt; break-inside: avoid; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .card p { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; }
  .card img { display: block; width: 100%; max-height: 7cm; object-fit: contain; margin-top: 6px; border-radius: 4px; }
  .info { font-size: 9pt; margin-top: 6px; opacity: .8; }
  .com { margin: 4px 0 0 16px; padding: 0; font-size: 9pt; }
</style></head><body>
  <h1>${esc(r.title)}</h1>
  <p class="meta">${esc(resumo(r, o))}</p>
  ${colunas}
</body></html>`;
}

export async function baixarRetroXlsx(r: RetroDetail, o: OpcoesExport): Promise<void> {
  await baixarXlsx(await montarRetroXlsx(r, o), `${nomeArquivoRetro(r)}.xlsx`);
}

// Abre a impressão do navegador com o board; o usuário escolhe "Salvar como PDF". Espera as imagens (até 8 s).
export async function imprimirRetroPdf(r: RetroDetail, o: OpcoesExport): Promise<void> {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  const carregou = new Promise(res => { frame.onload = res; });
  frame.srcdoc = montarRetroHtml(r, o);
  document.body.appendChild(frame);
  await carregou;
  const doc = frame.contentDocument as Document;
  const imagens = [...doc.images].filter(i => !i.complete).map(i => new Promise(res => { i.onload = res; i.onerror = res; }));
  await Promise.race([Promise.all(imagens), new Promise(res => setTimeout(res, 8000))]);
  const win = frame.contentWindow as Window;
  win.onafterprint = () => frame.remove();
  win.focus();
  win.print();
  setTimeout(() => frame.remove(), 60000); // se o navegador não avisar o fim da impressão
}
