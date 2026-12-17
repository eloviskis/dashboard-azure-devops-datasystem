import React, { useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, LabelList, Tooltip, ResponsiveContainer } from 'recharts';
import { WorkItem } from '../types.ts';
import { CHART_COLORS } from '../constants.ts';
import { EmptyState } from './ChartStates.tsx';

interface ClientItemDistributionChartProps {
  data: WorkItem[];
}

interface ModalData {
  title: string;
  items: WorkItem[];
  color: string;
}

const AZURE_DEVOPS_BASE_URL = 'https://dev.azure.com/datasystemsoftwares/USE/_workitems/edit';

const getWorkItemUrl = (workItemId: number | string): string => {
  return `${AZURE_DEVOPS_BASE_URL}/${workItemId}`;
};

const ItemListModal: React.FC<{ data: ModalData | null; onClose: () => void }> = ({ data, onClose }) => {
  if (!data) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50" onClick={onClose}>
      <div
        className="bg-ds-navy border border-ds-border rounded-lg shadow-2xl max-w-4xl w-full mx-4 max-h-[85vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        <div className="p-4 rounded-t-lg flex justify-between items-center bg-blue-600">
          <h2 className="text-white font-bold text-lg">{data.title}</h2>
          <button
            onClick={onClose}
            className="text-white hover:text-gray-200 text-2xl font-bold leading-none"
          >
            ×
          </button>
        </div>
        
        <div className="p-4 overflow-y-auto flex-1">
          <div className="text-ds-text mb-3 text-sm">
            Total: <span className="font-bold text-white">{data.items.length}</span> itens
          </div>
          
          <ul className="space-y-2">
            {data.items.map((item, idx) => (
              <li
                key={item.workItemId || idx}
                className="bg-ds-dark-blue border border-ds-border rounded-lg p-3 hover:border-ds-green transition-colors"
              >
                <div className="flex items-start gap-3">
                  <span className="text-xs font-mono px-2 py-1 rounded bg-blue-600 text-white flex-shrink-0">
                    #{item.workItemId}
                  </span>
                  <div className="flex-1 min-w-0">
                    <a
                      href={getWorkItemUrl(item.workItemId)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-white hover:text-ds-green font-medium block truncate mb-2"
                      title={item.title}
                    >
                      {item.title}
                    </a>
                    <div className="grid grid-cols-2 gap-2 text-xs text-ds-text">
                      <div>👤 {item.assignedTo || 'Não atribuído'}</div>
                      <div>👥 {item.team || 'Sem time'}</div>
                      <div>🏷️ {item.type}</div>
                      <div>📊 {item.state}</div>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
        
        <div className="p-4 border-t border-ds-border">
          <button
            onClick={onClose}
            className="w-full bg-ds-border hover:bg-ds-green text-white py-2 px-4 rounded-lg transition-colors"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};

const ClientItemDistributionChart: React.FC<ClientItemDistributionChartProps> = ({ data }) => {
  const [modalData, setModalData] = useState<ModalData | null>(null);

  const chartData = useMemo(() => {
    const itemsByClient = data.reduce((acc, item) => {
      const client = item.tipoCliente || 'Não especificado';
      acc[client] = (acc[client] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    return Object.entries(itemsByClient)
      .map(([name, value]) => ({ name, value, pct: Math.round((value / data.length) * 100) }))
      .sort((a, b) => b.value - a.value);
  }, [data]);

  const handleClick = (entry: any) => {
    const items = data.filter(item => (item.tipoCliente || 'Não especificado') === entry.name);
    setModalData({ title: `Cliente: ${entry.name}`, items, color: '#47C5FB' });
  };

  if (chartData.length === 0) {
    return <EmptyState message="Nenhum dado de cliente para exibir." />;
  }

  // Barras ordenadas no lugar da pizza: com muitos tipos de cliente as fatias ficavam ilegíveis
  return (
    <>
      <ItemListModal data={modalData} onClose={() => setModalData(null)} />
      <ResponsiveContainer width="100%" height={Math.max(250, chartData.length * 28)}>
        <BarChart data={chartData} layout="vertical" margin={{ left: 10, right: 60 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} horizontal={false} />
          <XAxis type="number" stroke={CHART_COLORS.text} tick={{ fontSize: 11 }} allowDecimals={false} />
          <YAxis type="category" dataKey="name" stroke={CHART_COLORS.text} tick={{ fontSize: 11 }} width={130} />
          <Tooltip
            cursor={{ fill: 'rgba(100, 255, 218, 0.06)' }}
            contentStyle={{ backgroundColor: '#0a192f', border: '1px solid #64ffda', borderRadius: '8px', color: '#e6f1ff', padding: '10px 14px' }}
            labelStyle={{ color: '#64ffda', fontWeight: 'bold', marginBottom: '4px' }}
            itemStyle={{ color: '#e6f1ff' }}
            formatter={(v: number, _n: string, p: any) => [`${v} itens (${p.payload.pct}%) — clique para ver`, 'Itens']}
          />
          <Bar dataKey="value" fill="#47C5FB" radius={[0, 4, 4, 0]} cursor="pointer" onClick={handleClick}>
            <LabelList dataKey="pct" position="right" formatter={(v: number) => `${v}%`} fill="#e6f1ff" fontSize={11} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </>
  );
};

export default ClientItemDistributionChart;
