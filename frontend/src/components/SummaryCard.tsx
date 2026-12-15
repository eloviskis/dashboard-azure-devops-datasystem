import React from 'react';

interface SummaryCardProps {
  title: string;
  value: string | number;
  unit?: string;
  subtitle?: string;
  onClick?: () => void;
}

const SummaryCard = ({ title, value, unit, subtitle, onClick }: SummaryCardProps) => {
  return (
    <div
      onClick={onClick}
      className={`bg-ds-navy p-5 rounded-lg border border-ds-border text-center transform hover:-translate-y-1 transition-transform duration-200 ${onClick ? 'cursor-pointer hover:border-ds-green' : ''}`}
    >
      <h3 className="text-ds-text text-sm font-normal uppercase tracking-wider mb-2">{title}</h3>
      <p className="text-ds-green text-5xl font-bold">
        {value}
        {unit && <span className="text-ds-text text-base ml-1.5">{unit}</span>}
      </p>
      {subtitle && <p className="text-ds-text text-xs mt-1">{subtitle}</p>}
    </div>
  );
};

export default SummaryCard;
