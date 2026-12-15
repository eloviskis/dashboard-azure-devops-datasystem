// Dia civil em Brasília (UTC-3). A GetNaves conta o fim pelo dia, não pelo horário.
function diaBRT(ts) {
  return new Date(new Date(ts).getTime() - 3 * 3600e3).toISOString().slice(0, 10);
}

module.exports = { diaBRT };
