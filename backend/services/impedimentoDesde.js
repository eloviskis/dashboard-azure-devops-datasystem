// Desde quando um item está impedido: a data da revisão em que ele entrou no impedimento atual (campo
// Custom.Impedimento marcado ou tag IMPEDIMENTO — a mesma regra da aba Impedimentos), tirada do histórico de
// revisões. A changed_date não serve pra isso: muda com qualquer edição (um comentário zerava os "dias parado").
// Medido ao vivo: #87577 impedido desde 18/09/2026, changed_date 27/10/2026 (a tela mostrava 45 dias, eram 83).
//
// Só busca o histórico de quem está impedido e ainda sem data (dezenas de itens, uma chamada cada); ao sair do
// impedimento a sync zera a data, e se o item voltar a ficar impedido ela é buscada de novo.
// ponytail: tag tirada e posta de volta entre duas syncs (30 min) mantém a data antiga; não vale o custo de
// reler o histórico de todo impedido a cada ciclo.
const { fetchRevisions } = require('./codeReviewLevelDates');

const estaImpedido = (fields) => fields?.['Custom.Impedimento'] === true || /IMPEDIMENTO/i.test(fields?.['System.Tags'] || '');

// Puro: revisões cruas (em ordem) → início do impedimento atual (a última entrada), ou null se não está impedido.
function findImpedimentoDesde(revisions) {
  let desde = null;
  for (const rev of revisions || []) {
    const fields = rev.fields || {};
    if (!estaImpedido(fields)) desde = null;
    else if (!desde) desde = fields['System.ChangedDate'] || null;
  }
  return desde;
}

// Sem achar no histórico (não deveria acontecer pra item impedido), grava a changed_date: o que a tela já usava.
async function syncImpedimentoDesde(pool, azure, workItemId) {
  const { rows } = await pool.query('SELECT changed_date FROM work_items WHERE work_item_id = $1', [workItemId]);
  if (!rows[0]) return null;
  const desde = findImpedimentoDesde(await fetchRevisions(azure, workItemId));
  await pool.query('UPDATE work_items SET impedimento_desde = $1 WHERE work_item_id = $2', [desde || rows[0].changed_date || null, workItemId]);
  return desde;
}

module.exports = { estaImpedido, findImpedimentoDesde, syncImpedimentoDesde };
