// Check da geometria do board livre. Sem framework — `node src/components/retro/retroCanvas.check.mjs`.
import assert from 'node:assert/strict';
import { AREA_H, AREA_W, CARD_W, areaDoCard, areaNoPonto, areasDoBoard, encaixar, vagaNaArea } from './retroCanvas.ts';

const linhas = (b) => [...new Set(b.areas.map(a => a.y))].length;

// 2 lado a lado; 4 em quadrantes; 5 = 3 + 2 (a linha de baixo estica); 10 = 4 + 4 + 2
{
  const b2 = areasDoBoard(2);
  assert.deepEqual([b2.w, b2.h, linhas(b2)], [2 * AREA_W, AREA_H, 1]);
  const b4 = areasDoBoard(4);
  assert.deepEqual(b4.areas.map(a => [a.x, a.y]), [[0, 0], [AREA_W, 0], [0, AREA_H], [AREA_W, AREA_H]], 'quadrantes');
  const b5 = areasDoBoard(5);
  assert.deepEqual([b5.w, linhas(b5)], [3 * AREA_W, 2]);
  assert.deepEqual(b5.areas.slice(3).map(a => a.w), [1500, 1500], 'última linha estica');
  const b10 = areasDoBoard(10);
  assert.deepEqual([b10.w, linhas(b10), b10.areas[9].w], [4 * AREA_W, 3, 2000]);
  assert.equal(areasDoBoard(1).areas.length, 1);
}

// Todo ponto do board cai em exatamente uma área (sem buraco nem sobreposição), de 1 a 10 áreas
for (let n = 1; n <= 10; n++) {
  const b = areasDoBoard(n);
  for (let x = 0; x < b.w; x += 37) {
    for (let y = 0; y < b.h; y += 41) {
      const dentro = b.areas.filter(a => x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h);
      assert.equal(dentro.length, 1, `n=${n} ponto ${x},${y}`);
      assert.equal(areaNoPonto(b, x, y), dentro[0].i);
    }
  }
  // Cada vaga fica dentro da própria área (inclusive quando lota e recomeça deslocada)
  for (const a of b.areas) for (let k = 0; k < 60; k++) assert.equal(areaDoCard(b, vagaNaArea(a, k)), a.i, `n=${n} área ${a.i} vaga ${k}`);
}

// Fora do board: encaixa nas bordas, em inteiros; ponto fora conta como a área da borda
{
  const b = areasDoBoard(4);
  assert.deepEqual(encaixar(b, { x: -50, y: 99999 }), { x: 0, y: b.h - 60 });
  assert.deepEqual(encaixar(b, { x: 99999, y: 10.6 }), { x: b.w - CARD_W, y: 11 });
  assert.equal(areaNoPonto(b, -10, -10), 0);
  assert.equal(areaNoPonto(b, 1e9, 1e9), 3);
  assert.equal(areaDoCard(b, { x: AREA_W + 5, y: AREA_H + 5 }), 3, 'card no quadrante de baixo à direita');
}

console.log('retroCanvas: ok');
