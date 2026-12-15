import React from 'react';

// Arco "quanto falta entregar". Trilho claro e preenchimento na cor de destaque; laranja e a palavra "atrasado" só
// quando a aba diz que está atrasado. Paleta validada no fundo dos cards (#0A1E35): ciano #00B3A4 × laranja #E5792A,
// ΔE 15,2 para daltonismo (o verde do tema com laranja dá ΔE 1,5). O clique abre a lista do que falta no modal da aba.
interface ArcGaugeProps {
  titulo: string;
  total: number;
  feitos: number;
  atrasado?: boolean;
  detalhe?: string;
  rotulo?: string; // "de M · X% <rotulo>" (QA Tracker: testado)
  onClick: () => void;
}

const ARCO = 'M12 80 A68 68 0 0 1 148 80';

const ArcGauge: React.FC<ArcGaugeProps> = ({ titulo, total, feitos, atrasado = false, detalhe, rotulo = 'entregue', onClick }) => {
  const faltam = Math.max(total - feitos, 0);
  const fracao = total > 0 ? Math.min(feitos / total, 1) : 0;
  const pct = Math.round(fracao * 100);
  return (
    <button type="button" onClick={onClick}
      aria-label={`${titulo}: faltam ${faltam} de ${total}, ${pct}% ${rotulo}${atrasado ? ', atrasado' : ''}. Abre a lista do que falta.`}
      className="flex flex-col items-center rounded-lg px-2 py-2 hover:bg-ds-muted/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-ds-cyan transition-colors">
      <svg viewBox="0 0 160 88" className="w-44" aria-hidden="true">
        <path d={ARCO} pathLength={100} fill="none" stroke="#D8EBF5" strokeOpacity={0.15} strokeWidth={12} strokeLinecap="round" />
        {fracao > 0 && <path d={ARCO} pathLength={100} fill="none" stroke={atrasado ? '#E5792A' : '#00B3A4'} strokeWidth={12}
          strokeLinecap="round" strokeDasharray={`${fracao * 100} 100`} />}
        <text x={80} y={60} textAnchor="middle" fill="#D8EBF5" fontSize={20} fontWeight={700}>faltam {faltam}</text>
        <text x={80} y={78} textAnchor="middle" fill="#7A9EB8" fontSize={10}>de {total} · {pct}% {rotulo}</text>
      </svg>
      <span className="text-sm font-semibold text-ds-light-text">{titulo}</span>
      {atrasado && <span className="text-xs font-bold" style={{ color: '#E5792A' }}>⚠ atrasado</span>}
      {detalhe && <span className="text-xs text-ds-text">{detalhe}</span>}
    </button>
  );
};

export default ArcGauge;
