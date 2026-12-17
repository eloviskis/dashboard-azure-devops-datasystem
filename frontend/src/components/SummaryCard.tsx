import React from 'react';

interface SummaryCardProps {
  title: string;
  value: string | number;
  unit?: string;
  subtitle?: string;
  onClick?: () => void;
}

// Com onClick vira <button> (foco e Enter/Espaço pelo teclado); por dentro só <span>, que é o que um botão aceita.
const SummaryCard = ({ title, value, unit, subtitle, onClick }: SummaryCardProps) => {
  const classe = 'bg-ds-navy p-5 rounded-lg border border-ds-border text-center transform hover:-translate-y-1 transition-transform duration-200';
  const conteudo = (
    <>
      <span className="block text-ds-text text-sm font-normal uppercase tracking-wider mb-2">{title}</span>
      <span className="block text-ds-green text-5xl font-bold">
        {value}
        {unit && <span className="text-ds-text text-base ml-1.5">{unit}</span>}
      </span>
      {subtitle && <span className="block text-ds-text text-xs mt-1">{subtitle}</span>}
    </>
  );
  return onClick
    ? <button type="button" onClick={onClick} className={`w-full ${classe} cursor-pointer hover:border-ds-green`}>{conteudo}</button>
    : <div className={classe}>{conteudo}</div>;
};

export default SummaryCard;
