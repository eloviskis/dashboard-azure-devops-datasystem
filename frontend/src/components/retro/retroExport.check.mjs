// Check da exportação do board da retro. Sem framework — `node src/components/retro/retroExport.check.mjs`.
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { montarRetroHtml, montarRetroXlsx, nomeArquivoRetro } from './retroExport.ts';

const retro = {
  id: 'r1', teamKey: 'Sustentacao', title: 'Sustentação 01/12', date: '2026-12-01', sourceFile: null,
  stats: { cards: 3, votes: 4, comments: 2 }, insights: null, createdAt: '', createdByName: null, actions: [],
  columns: [
    { name: 'O que foi bem', description: 'Comemorar', cards: [
      { t: 'Deploy rápido\n---\nDeploy ágil', v: 3, c: ['concordo', 'muito'], img: ['/api/retro-board/img/abc'] },
      { t: '<script>alert(1)</script> & "aspas"', v: 1, c: [] },
    ] },
    { name: 'Melhorar', description: '', cards: [] },
    { name: 'Ações', description: '', cards: [{ t: 'Mais testes', v: 0, c: [] }] },
  ],
};
const o = { time: 'Sustentação', data: '01/12/2026', cores: ['#E8CB6A', '#A6D893', '#94CBE4'], imgUrl: src => `https://dsmetrics.online${src}` };

assert.equal(nomeArquivoRetro(retro), 'Retro_Sustentação_01_12_2026-12-01');
// Singular no resumo: 1 voto, 1 comentário
const umDeCada = { ...retro, stats: { cards: 1, votes: 1, comments: 1 } };
assert.ok(montarRetroHtml(umDeCada, { time: 'X', data: 'd', cores: ['#fff'], imgUrl: s => s }).includes('1 card · 1 voto · 1 comentário'));

// Excel: título, resumo, cabeçalho na linha 4 e uma linha por card (com comentários e link da imagem)
const wb = await montarRetroXlsx(retro, o);
const lido = new ExcelJS.Workbook();
await lido.xlsx.load(await wb.xlsx.writeBuffer());
const ws = lido.getWorksheet('Board');
assert.equal(ws.getCell('A1').value, 'Sustentação 01/12');
assert.equal(ws.getCell('A2').value, 'Time: Sustentação · Data: 01/12/2026 · 3 cards · 4 votos · 2 comentários');
assert.deepEqual(ws.getRow(4).values.slice(1), ['Coluna', 'Card', 'Votos', 'Comentários', 'Imagens']);
assert.deepEqual(ws.getRow(5).values.slice(1), ['O que foi bem', 'Deploy rápido\n---\nDeploy ágil', 3, 'concordo\nmuito', 'https://dsmetrics.online/api/retro-board/img/abc']);
assert.equal(ws.getRow(7).getCell(1).value, 'Ações', 'coluna sem cards não gera linha');
assert.equal(ws.getRow(8).getCell(1).value, null, '3 cards = 3 linhas');
assert.equal(ws.getRow(7).getCell(1).fill.fgColor.argb, 'FF94CBE4', 'cor da 3ª coluna');

// PDF (HTML da impressão): texto escapado, imagem com URL absoluta, coluna vazia avisada
const html = montarRetroHtml(retro, o);
assert.ok(!html.includes('<script>alert(1)</script>'), 'card com <script> não vira HTML');
assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;aspas&quot;'));
assert.ok(html.includes('src="https://dsmetrics.online/api/retro-board/img/abc"'));
assert.ok(html.includes('Sem cards.'), 'coluna vazia');
assert.ok(html.includes('▲ 3 votos · 2 comentários') && html.includes('▲ 1 voto'));
assert.ok(html.includes('<title>Retro_Sustentação_01_12_2026-12-01</title>'), 'título = nome sugerido do PDF');

console.log('✅ retroExport: Excel (uma linha por card, comentários, imagens, cores) e HTML do PDF (escapado) OK');
