// Geometria do board livre da Retrô ao vivo (estilo Miro): cada coluna do modelo é uma área do board, e a área onde
// o card está é a coluna dele (o que vai pra Retros, IA e exportação). Sem React — testado em retroCanvas.check.mjs.
export const AREA_W = 1000;
export const AREA_H = 750;
export const CARD_W = 224;
const TOPO = 100; // título e descrição da área
const VAGA_W = 240;
const VAGA_H = 200;

export interface Area { i: number; x: number; y: number; w: number; h: number }
export interface Board { w: number; h: number; areas: Area[] }
export interface Pos { x: number; y: number }

// 4 áreas = quadrantes; até 3 lado a lado; até 6 em linhas de 3; até 10 em linhas de 4.
const porLinha = (n: number) => (n === 4 ? 2 : n <= 3 ? n : n <= 6 ? 3 : 4);

// A última linha estica as áreas pra cobrir a largura: todo ponto do board é de exatamente uma área.
export function areasDoBoard(n: number): Board {
  const total = Math.max(1, n);
  const cols = porLinha(total);
  const linhas = Math.ceil(total / cols);
  const w = cols * AREA_W;
  const areas: Area[] = [];
  for (let i = 0; i < total; i++) {
    const linha = Math.floor(i / cols);
    const naLinha = linha === linhas - 1 ? total - linha * cols : cols;
    const k = i - linha * cols;
    const x0 = Math.round((k * w) / naLinha);
    const x1 = Math.round(((k + 1) * w) / naLinha);
    areas.push({ i, x: x0, y: linha * AREA_H, w: x1 - x0, h: AREA_H });
  }
  return { w, h: linhas * AREA_H, areas };
}

export function areaNoPonto(b: Board, x: number, y: number): number {
  const px = Math.min(Math.max(x, 0), b.w - 1);
  const py = Math.min(Math.max(y, 0), b.h - 1);
  return b.areas.find(a => px >= a.x && px < a.x + a.w && py >= a.y && py < a.y + a.h)?.i ?? 0;
}

// A área do card é a do meio do topo dele (onde a pessoa "segura" o post-it).
export const areaDoCard = (b: Board, p: Pos) => areaNoPonto(b, p.x + CARD_W / 2, p.y + 16);

// Card inteiro dentro do board, em inteiros (o servidor só aceita inteiro).
export const encaixar = (b: Board, p: Pos): Pos => ({
  x: Math.round(Math.min(Math.max(p.x, 0), b.w - CARD_W)),
  y: Math.round(Math.min(Math.max(p.y, 0), b.h - 60)),
});

// k-ésima vaga da área, numa grade abaixo do título; quando lota, recomeça um pouco deslocada (ainda dentro da área).
export function vagaNaArea(a: Area, k: number): Pos {
  const cols = Math.max(1, Math.floor((a.w - 24) / VAGA_W));
  const linhas = Math.max(1, Math.floor((a.h - TOPO - 24) / VAGA_H));
  const volta = Math.floor(k / (cols * linhas)) % 8;
  const j = k % (cols * linhas);
  return { x: a.x + 24 + (j % cols) * VAGA_W + volta * 16, y: a.y + TOPO + Math.floor(j / cols) * VAGA_H + volta * 16 };
}
