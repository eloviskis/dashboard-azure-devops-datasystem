// backend/fluxoDevQa.js
// Aba "Fluxo Dev/QA": linha do tempo por pessoa de quando cada card esteve em Desenvolvendo (dev) e em Testando QA
// (QA), a partir do histórico de revisões do Azure. Regras da coordenação (PROMPT-FLUXO-DEV-QA.md, dez/2026) — não
// mudar limites (10 dias úteis, 1 hora do repasse) nem nomes de coluna sem confirmar com ela.
// Aqui: regras puras (testadas em fluxoDevQa.check.js), coleta no Azure, tabelas e rotas /api/fluxo-dev-qa.
const axios = require('axios');
const { fetchRevisions } = require('./services/codeReviewLevelDates');
const { diaBRT } = require('./services/businessDays');

const ABA = 'fluxo-dev-qa';
// Área do Azure (2º nível do Area Path) → time e board ("time" no Azure).
const AREAS = {
  Tatico: { time: 'Condado', board: 'Tatico (Condado)' },
  Boltz: { time: 'Mordor', board: 'Boltz (MORDOR)' },
  Estrategico: { time: 'Gotham', board: 'Estrategico(GOTHAM)' },
  Wakanda: { time: 'Wakanda', board: 'Wakanda' },
  Franquia: { time: 'CTC', board: 'Franquia' },
  Constance: { time: 'CTC', board: 'Franquia' },
};
const TIMES = ['Condado', 'Mordor', 'Gotham', 'Wakanda', 'CTC']; // Frente de Loja antes de Retaguarda
const TIPOS = ['User Story', 'Bug', 'Issue', 'Eventuality'];
// Colunas do board "Stories" (iguais nos 5 times) e os estados de cada uma. No Azure têm emoji ("⚙Desenvolvendo").
const COLUNAS = [
  ['Backlog', ['New']],
  ['Para Desenvolver', ['Para desenvolver']],
  ['Desenvolvendo', ['Active']],
  ['Aguardando Code Review', ['Aguardando code review']],
  ['Fazendo Code Review', ['Fazendo code review']],
  ['Aguardando QA', ['Aguardando QA']],
  ['Testando QA', ['Testando QA']],
  ['Pronto', ['Finished', 'Resolved', 'Pronto']],
  ['Entregue', ['Closed']],
];
const FASES = {
  dev: { coluna: 'Desenvolvendo', campo: 'responsavel', esperado: ['Aguardando Code Review'] },
  qa: { coluna: 'Testando QA', campo: 'qa', esperado: ['Pronto', 'Entregue'] },
};
const REPASSE_MS = 3600e3; // troca de pessoa até 1 hora depois da entrada na coluna = acerto de cadastro
const ESQUECIDO_DIAS = 10; // mais de 10 dias úteis com o dev ou com o QA
const MOTIVOS = ['Day-off', 'Férias', 'Banco de horas', 'Atestado', 'Licença', 'Feriado local', 'Ponte'];
const DIA_MS = 864e5;

// Sem maiúsculas, acentos, emoji nem pontuação — para comparar nomes de pessoa e de coluna.
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();
const colunaPorNome = new Map(COLUNAS.map(([nome]) => [norm(nome), nome]));
const colunaPorEstado = new Map(COLUNAS.flatMap(([nome, estados]) => estados.map((e) => [norm(e), nome])));
// Nome da coluna sem o emoji: o oficial quando bate com uma das 9 colunas.
const nomeColuna = (bruto) => (norm(bruto) ? colunaPorNome.get(norm(bruto)) || String(bruto).replace(/[^\p{L}\p{N} ]+/gu, '').trim() : null);
const nomePessoa = (v) => (v?.displayName || (typeof v === 'string' ? v.split('<')[0] : '')).trim();

// Revisões da API (retrato completo do card em cada uma) → um evento por revisão em que mudou estado, coluna,
// responsável, QA, impedimento ou block, com o valor vigente de todos naquele momento.
function reduzirRevisoes(revisoes, campoColuna) {
  const eventos = [];
  let anterior = '';
  for (const r of revisoes || []) {
    const f = r.fields || {};
    const e = {
      rev: r.rev, em: f['System.ChangedDate'], estado: f['System.State'] || '',
      coluna: campoColuna ? nomeColuna(f[campoColuna]) : null,
      responsavel: nomePessoa(f['System.AssignedTo']), qa: nomePessoa(f['Custom.QA']), por: nomePessoa(f['System.ChangedBy']),
      impedimento: f['Custom.Impedimento'] === true, block: f['Custom.Block'] === true,
    };
    const chave = JSON.stringify([e.estado, e.coluna, e.responsavel, e.qa, e.impedimento, e.block]);
    if (chave !== anterior) eventos.push(e);
    anterior = chave;
  }
  return eventos;
}

// Na fase só quando coluna e estado concordam; evento sem coluna registrada (card antigo, Bug): vale só o estado.
const naFase = (e, fase) => colunaPorEstado.get(norm(e.estado)) === fase.coluna && (!e.coluna || e.coluna === fase.coluna);
// Destino: a coluna nova; se a coluna ainda não mudou (ou não foi registrada), a equivalente ao estado novo.
const destinoDe = (e, fase) => (e.coluna && e.coluna !== fase.coluna ? e.coluna : colunaPorEstado.get(norm(e.estado)) || e.estado);

// Trechos de uma fase de um card. Dono: Responsável (dev) ou QA; campo vazio → quem moveu o card para a coluna.
// Troca de pessoa até 1 hora da entrada na coluna = acerto de cadastro (o trecho todo passa para a pessoa nova);
// depois disso = repasse (o trecho fecha "repassado para" e abre outro para a pessoa nova).
function trechosDaFase(eventos, faseKey) {
  const fase = FASES[faseKey];
  const trechos = [];
  let aberto = null;
  for (const e of eventos || []) {
    const dentro = naFase(e, fase);
    if (!aberto) {
      if (dentro) aberto = { fase: faseKey, entrada: e.em, inicio: e.em, movidoPor: e.por, pessoa: e[fase.campo] || e.por };
      continue;
    }
    if (!dentro) {
      const destino = destinoDe(e, fase);
      trechos.push({ ...aberto, fim: e.em, destino, inesperado: !fase.esperado.includes(destino) });
      aberto = null;
      continue;
    }
    const pessoa = e[fase.campo] || aberto.movidoPor;
    if (norm(pessoa) === norm(aberto.pessoa)) continue;
    if (Date.parse(e.em) - Date.parse(aberto.entrada) <= REPASSE_MS) {
      aberto.pessoa = pessoa;
      continue;
    }
    trechos.push({ ...aberto, fim: e.em, repassadoPara: pessoa });
    aberto = { ...aberto, inicio: e.em, pessoa };
  }
  if (aberto) trechos.push({ ...aberto, fim: null });
  return trechos.map(({ entrada, movidoPor, ...t }) => t);
}

// Intervalos em que um booleano do card (impedimento ou block) esteve ligado; ate null = ainda ligado.
function intervalos(eventos, campo) {
  const lista = [];
  let de = null;
  for (const e of eventos || []) {
    if (e[campo] && de === null) de = e.em;
    else if (!e[campo] && de !== null) {
      lista.push({ de, ate: e.em });
      de = null;
    }
  }
  if (de !== null) lista.push({ de, ate: null });
  return lista;
}

// Parte de cada intervalo que cai dentro do trecho (fim null = em andamento). Só destaque: não mexe nos dias úteis.
function recortar(lista, inicio, fim) {
  const ini = Date.parse(inicio);
  const fi = fim ? Date.parse(fim) : Infinity;
  return lista.flatMap(({ de, ate }) => {
    const a = Math.max(Date.parse(de), ini);
    const b = Math.min(ate ? Date.parse(ate) : Infinity, fi);
    return a < b ? [{ de: new Date(a).toISOString(), ate: b === Infinity ? null : new Date(b).toISOString() }] : [];
  });
}

const somaDias = (dia, n) => new Date(Date.parse(dia + 'T00:00:00Z') + n * DIA_MS).toISOString().slice(0, 10);
// Páscoa (algoritmo de Meeus/Jones/Butcher): base da Sexta-feira Santa e da segunda e terça de Carnaval.
function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const x = h + l - 7 * m + 114;
  return `${ano}-${String(Math.floor(x / 31)).padStart(2, '0')}-${String((x % 31) + 1).padStart(2, '0')}`;
}
const FIXOS = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];
const feriadosPorAno = new Map();
function ehFeriado(dia) {
  const ano = Number(dia.slice(0, 4));
  if (!feriadosPorAno.has(ano)) {
    const p = pascoa(ano);
    feriadosPorAno.set(ano, new Set([...FIXOS.map((md) => `${ano}-${md}`), somaDias(p, -2), somaDias(p, -48), somaDias(p, -47)]));
  }
  return feriadosPorAno.get(ano).has(dia);
}
const ehDiaUtil = (dia) => ![0, 6].includes(new Date(dia + 'T00:00:00Z').getUTCDay()) && !ehFeriado(dia);
// Dias úteis DEPOIS do dia de início até o dia do fim (mesmo dia = 0; sexta → segunda = 1), sem fim de semana,
// feriado nacional nem ausência da pessoa. Não é o calcularDiasUteis (services/businessDays.js), que conta os
// dois dias e não tem feriado — aquele alimenta o cycle time em dias úteis do /api/items.
function diasUteis(inicio, fim, ausente = () => false) {
  let n = 0;
  for (let d = somaDias(inicio, 1); d <= fim; d = somaDias(d, 1)) if (ehDiaUtil(d) && !ausente(d)) n++;
  return n;
}

// Ausências (decks) que valem para o trecho: as da pessoa e as do time inteiro do card.
function ausenteNoTrecho(ausencias, pessoa, time) {
  const p = norm(pessoa);
  const valem = ausencias.filter((a) => (a.pessoa ? norm(a.pessoa) === p : a.equipe === time));
  return (dia) => valem.some((a) => a.inicio <= dia && dia <= a.fim);
}

const contagem = (n) => {
  if (n === 0) return 'mesmo dia';
  return n === 1 ? '1 dia útil' : `${n} dias úteis`;
};
const dataCurta = (dia, ano) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}${dia.slice(0, 4) === ano ? '' : '/' + dia.slice(0, 4)}`;
// Texto abaixo do "id · título" (seção 4 da especificação).
function detalhe(t, { inicio, fim, hoje }) {
  const p = [];
  const ano = fim.slice(0, 4);
  if (t.esquecido) p.push('esquecido');
  if (t.impedimentos.length && t.blocks.length) p.push('impedimento e block ativo');
  else if (t.impedimentos.length) p.push('impedimento ativo');
  else if (t.blocks.length) p.push('block');
  if (!t.fim) {
    p.push('em andamento');
    if (t.diaInicio === hoje) p.push('começou hoje');
    else p.push(`desde ${dataCurta(t.diaInicio, ano)}`, contagem(t.diasUteis));
    return p.join(' · ');
  }
  if (t.diaInicio < inicio) p.push(`desde ${dataCurta(t.diaInicio, ano)}`);
  p.push(contagem(t.diasUteis));
  if (t.repassadoPara) p.push(`repassado para ${t.repassadoPara}`);
  else if (t.inesperado) p.push(`foi para ${t.destino}`);
  return p.join(' · ');
}

// Trechos que tocam o intervalo [inicio, fim] (dias 'YYYY-MM-DD', Brasília), com dias úteis, esquecido,
// impedimento/block recortados e o texto da linha; mais a auditoria da carga.
// cards: [{ id, titulo, tipo, area, eventos }]; ausencias: [{ pessoa | equipe, inicio, fim, motivo, ... }].
function montarFluxo({ cards, ausencias = [], inicio, fim, hoje }) {
  const trechos = [];
  const pessoas = new Map(); // nome comparável → como aparece no Azure (todos os devs/QAs dos dados)
  const divergencias = [];
  let semPessoa = 0;
  for (const card of cards) {
    const time = AREAS[String(card.area || '').split('\\')[1]]?.time;
    if (!time) continue;
    const eventos = card.eventos || [];
    for (const e of eventos) {
      const dia = diaBRT(e.em);
      if (e.coluna && colunaPorEstado.get(norm(e.estado)) !== e.coluna && dia >= inicio && dia <= fim) {
        divergencias.push({ id: card.id, titulo: card.titulo, em: e.em, estado: e.estado, coluna: e.coluna });
      }
    }
    const impedimentos = intervalos(eventos, 'impedimento');
    const blocks = intervalos(eventos, 'block');
    for (const fase of ['dev', 'qa']) {
      trechosDaFase(eventos, fase).forEach((t, n) => {
        if (!t.pessoa) {
          semPessoa++;
          return;
        }
        if (!pessoas.has(norm(t.pessoa))) pessoas.set(norm(t.pessoa), t.pessoa);
        const diaInicio = diaBRT(t.inicio);
        const diaFim = t.fim ? diaBRT(t.fim) : hoje;
        if (diaInicio > fim || diaFim < inicio) return;
        const dias = diasUteis(diaInicio, diaFim, ausenteNoTrecho(ausencias, t.pessoa, time));
        const item = {
          ...t, chave: `${card.id}-${fase}-${n}`, workItemId: card.id, titulo: card.titulo, tipo: card.tipo, time,
          diaInicio, diaFim: t.fim ? diaFim : null, diasUteis: dias, esquecido: dias > ESQUECIDO_DIAS,
          impedimentos: recortar(impedimentos, t.inicio, t.fim), blocks: recortar(blocks, t.inicio, t.fim),
        };
        item.detalhe = detalhe(item, { inicio, fim, hoje });
        trechos.push(item);
      });
    }
  }
  const feriados = [];
  for (let d = inicio; d <= fim; d = somaDias(d, 1)) if (ehFeriado(d)) feriados.push(d);
  return {
    trechos,
    feriados,
    pessoas: [...pessoas.values()].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    // Aviso: ausência com nome que não bate com nenhum dev/QA dos dados
    ausencias: ausencias.map((a) => ({ ...a, semCorrespondencia: !!a.pessoa && !pessoas.has(norm(a.pessoa)) })),
    auditoria: { divergencias: divergencias.slice(0, 500), totalDivergencias: divergencias.length, semPessoa },
  };
}

const dataValida = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
  && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
// Ausência lançada a partir do deck: da pessoa (nome como no Azure) OU do time inteiro, só dia inteiro.
function validarAusencia(b = {}) {
  const pessoa = String(b.pessoa ?? '').trim().slice(0, 120);
  const equipe = TIMES.includes(b.equipe) ? b.equipe : '';
  if (Boolean(pessoa) === Boolean(equipe)) return { erro: 'Informe a pessoa ou o time inteiro (um dos dois).' };
  if (!dataValida(b.inicio) || !dataValida(b.fim)) return { erro: 'Datas inválidas.' };
  if (b.inicio > b.fim) return { erro: 'O fim vem antes do início.' };
  if (!MOTIVOS.includes(b.motivo)) return { erro: 'Motivo inválido.' };
  return { pessoa: pessoa || null, equipe: equipe || null, inicio: b.inicio, fim: b.fim, motivo: b.motivo, deck: String(b.deck ?? '').trim().slice(0, 200) || null };
}

// ---------------------------------------------------------------- coleta no Azure
// Campo de coluna (WEF_..._Kanban.Column) do board "Stories" de cada time — cada time tem o seu. Sem ele, a
// coleta não roda: gravar card sem coluna trocaria o histórico bom por um só de estado.
async function camposDeColuna(azure) {
  const campos = {};
  for (const board of new Set(Object.values(AREAS).map((a) => a.board))) {
    const url = `https://dev.azure.com/${azure.organization}/${azure.project}/${encodeURIComponent(board)}/_apis/work/boards/Stories?api-version=7.1`;
    const { data } = await axios.get(url, { headers: { Authorization: 'Basic ' + Buffer.from(':' + azure.pat).toString('base64') }, timeout: 30000 });
    const campo = data?.fields?.columnField?.referenceName;
    if (!campo) throw new Error(`board Stories de "${board}" sem campo de coluna`);
    campos[board] = campo;
  }
  return campos;
}

// Recoleta o histórico dos cards dos 5 times que entram na regra (estado mudou na janela, em Desenvolvendo ou
// Testando QA, ou com impedimento/block) e mudaram desde a última coleta. O histórico vem inteiro, então dá o
// mesmo que recoletar a janela toda, com bem menos chamadas. ponytail: changed_date no lugar do StateChangeDate
// (o sync não guarda esse campo) pega também card editado sem mudar de estado — só custa a chamada a mais.
// Um card por vez, de propósito (não martelar a API do Azure); falha num card: segue, e ele volta na rodada seguinte.
async function coletarFluxo(sql, azure, { janelaDias = 45, limite = 400, log = () => {} } = {}) {
  const campos = await camposDeColuna(azure);
  const desde = new Date(Date.now() - janelaDias * DIA_MS).toISOString();
  const pendentes = await sql`
    SELECT w.work_item_id AS id, w.area_path, w.changed_date FROM work_items w
    LEFT JOIN fluxo_cards f ON f.work_item_id = w.work_item_id
    WHERE w.type = ANY(${TIPOS}) AND split_part(w.area_path, '\\', 2) = ANY(${Object.keys(AREAS)})
      AND (NULLIF(w.changed_date, '')::timestamptz >= ${desde}::timestamptz
           OR w.state IN ('Active', 'Testando QA') OR w.impedimento = true OR w.bloqueio = true)
      AND (f.work_item_id IS NULL OR f.changed_date IS DISTINCT FROM w.changed_date)
    ORDER BY w.changed_date DESC
    LIMIT ${limite}`;
  let coletados = 0;
  let falhas = 0;
  let divergentes = 0;
  let semPessoa = 0;
  for (const c of pendentes) {
    try {
      const eventos = reduzirRevisoes(await fetchRevisions(azure, c.id), campos[AREAS[c.area_path.split('\\')[1]].board]);
      await sql`
        INSERT INTO fluxo_cards (work_item_id, changed_date, eventos, coletado_em)
        VALUES (${c.id}, ${c.changed_date}, ${JSON.stringify(eventos)}::jsonb, NOW())
        ON CONFLICT (work_item_id) DO UPDATE SET changed_date = EXCLUDED.changed_date, eventos = EXCLUDED.eventos, coletado_em = NOW()`;
      coletados++;
      divergentes += eventos.filter((e) => e.coluna && colunaPorEstado.get(norm(e.estado)) !== e.coluna).length;
      semPessoa += ['dev', 'qa'].flatMap((f) => trechosDaFase(eventos, f)).filter((t) => !t.pessoa).length;
      if (coletados % 100 === 0) log(`   ${coletados}/${pendentes.length} cards`);
    } catch (err) {
      falhas++;
      log(`   card ${c.id}: ${err.response?.status || ''} ${err.message}`);
    }
  }
  return { pendentes: pendentes.length, coletados, falhas, divergentes, semPessoa };
}

// ---------------------------------------------------------------- tabelas e rotas
async function initFluxoSchema(sql) {
  await sql`
    CREATE TABLE IF NOT EXISTS fluxo_cards (
      work_item_id INTEGER PRIMARY KEY,
      changed_date TEXT,
      eventos JSONB NOT NULL,
      coletado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
  await sql`
    CREATE TABLE IF NOT EXISTS fluxo_ausencias (
      id SERIAL PRIMARY KEY,
      pessoa TEXT,
      equipe TEXT,
      inicio DATE NOT NULL,
      fim DATE NOT NULL,
      motivo TEXT NOT NULL,
      deck TEXT,
      criado_por TEXT,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CHECK (inicio <= fim),
      CHECK ((pessoa IS NULL) <> (equipe IS NULL))
    )`;
}

// Quem tem a aba: admin, usuário sem lista de abas, ou com 'fluxo-dev-qa' na lista.
async function podeVer(sql, user) {
  const [u] = await sql`SELECT role, tab_permissions FROM users WHERE id = ${user.id}`;
  if (!u) return false;
  if (u.role === 'admin' || !u.tab_permissions) return true;
  try {
    return JSON.parse(u.tab_permissions).includes(ABA);
  } catch {
    return false;
  }
}

function registerFluxoDevQa(app, { getSql, authenticateToken }) {
  const comAcesso = async (req, res, next) => {
    try {
      if (await podeVer(getSql(), req.user)) return next();
      res.status(403).json({ error: 'Sem acesso à aba Fluxo Dev/QA' });
    } catch (err) {
      console.error('❌ fluxo-dev-qa, acesso:', err.message);
      res.status(500).json({ error: 'Falha ao verificar o acesso' });
    }
  };

  app.get('/api/fluxo-dev-qa', authenticateToken, comAcesso, async (req, res) => {
    const { inicio, fim } = req.query;
    if (!dataValida(inicio) || !dataValida(fim) || inicio > fim || Date.parse(fim) - Date.parse(inicio) > 100 * DIA_MS) {
      return res.status(400).json({ error: 'Período inválido' });
    }
    try {
      const sql = getSql();
      const cards = await sql`
        SELECT f.work_item_id AS id, w.title AS titulo, w.type AS tipo, w.area_path AS area, f.eventos
        FROM fluxo_cards f JOIN work_items w ON w.work_item_id = f.work_item_id`;
      const ausencias = await sql`
        SELECT id, pessoa, equipe, to_char(inicio, 'YYYY-MM-DD') AS inicio, to_char(fim, 'YYYY-MM-DD') AS fim,
               motivo, deck, criado_por
        FROM fluxo_ausencias ORDER BY inicio DESC, id DESC`;
      const [coleta] = await sql`SELECT MAX(coletado_em) AS ultima, COUNT(*)::int AS cards FROM fluxo_cards`;
      const fluxo = montarFluxo({ cards, ausencias, inicio, fim, hoje: diaBRT(Date.now()) });
      if (req.user.role !== 'admin') delete fluxo.auditoria;
      res.json({ ...fluxo, hoje: diaBRT(Date.now()), ultimaColeta: coleta.ultima, totalCards: coleta.cards });
    } catch (err) {
      console.error('❌ GET /api/fluxo-dev-qa:', err.message);
      res.status(500).json({ error: 'Falha ao montar o fluxo dev/QA' });
    }
  });

  app.post('/api/fluxo-dev-qa/ausencias', authenticateToken, comAcesso, async (req, res) => {
    const a = validarAusencia(req.body);
    if (a.erro) return res.status(400).json({ error: a.erro });
    try {
      const [row] = await getSql()`
        INSERT INTO fluxo_ausencias (pessoa, equipe, inicio, fim, motivo, deck, criado_por)
        VALUES (${a.pessoa}, ${a.equipe}, ${a.inicio}, ${a.fim}, ${a.motivo}, ${a.deck}, ${req.user.username || null})
        RETURNING id`;
      res.status(201).json({ id: row.id });
    } catch (err) {
      console.error('❌ POST /api/fluxo-dev-qa/ausencias:', err.message);
      res.status(500).json({ error: 'Falha ao lançar a ausência' });
    }
  });

  app.delete('/api/fluxo-dev-qa/ausencias/:id', authenticateToken, comAcesso, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'id inválido' });
    try {
      const apagadas = await getSql()`DELETE FROM fluxo_ausencias WHERE id = ${id} RETURNING pessoa, equipe, inicio, fim`;
      if (apagadas.length) console.log(`🗑️ Ausência ${id} apagada por ${req.user.username}:`, JSON.stringify(apagadas[0]));
      res.json({ ok: true });
    } catch (err) {
      console.error('❌ DELETE /api/fluxo-dev-qa/ausencias:', err.message);
      res.status(500).json({ error: 'Falha ao apagar a ausência' });
    }
  });
}

module.exports = {
  ABA, TIMES, MOTIVOS, norm, nomeColuna, reduzirRevisoes, trechosDaFase, intervalos, pascoa, ehFeriado, diasUteis,
  montarFluxo, validarAusencia, coletarFluxo, initFluxoSchema, registerFluxoDevQa,
};

// Carga inicial, com janela maior (padrão 180 dias): na pasta do backend, `node fluxoDevQa.js 180`.
// Pode rodar de novo: só busca o que falta ou mudou.
if (require.main === module) {
  require('dotenv').config();
  const { Pool } = require('pg');
  const url = process.env.DATABASE_URL || '';
  const pool = new Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
  const sql = async (s, ...v) => (await pool.query(s.reduce((a, c, i) => a + '$' + i + c), v)).rows;
  const limpa = (v) => String(v || '').replace(/[\r\n]/g, '').trim();
  const azure = { organization: limpa(process.env.AZURE_ORG), project: limpa(process.env.AZURE_PROJECT), pat: limpa(process.env.AZURE_PAT) };
  initFluxoSchema(sql)
    .then(() => coletarFluxo(sql, azure, { janelaDias: Number(process.argv[2]) || 180, limite: null, log: console.log }))
    .then((r) => console.log('✅ Fluxo dev/QA, carga inicial:', JSON.stringify(r)))
    .catch((err) => {
      console.error('❌ Fluxo dev/QA, carga inicial:', err.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
