import React, { useState, useEffect, useCallback } from 'react';
import { useAuth, ROLE_LABELS, UserRole } from '../contexts/AuthContext';
import NotificationRoleConfigModal from './NotificationRoleConfigModal';

interface User {
  id: number;
  username: string;
  email: string;
  role: UserRole;
  tabPermissions?: string[] | null;
  createdAt: string;
  updatedAt?: string;
}

const ROLE_BADGE_COLORS: Record<UserRole, string> = {
  admin: 'bg-purple-500/20 text-purple-400',
  QA: 'bg-teal-500/20 text-teal-400',
  PO: 'bg-orange-500/20 text-orange-400',
  DEV: 'bg-cyan-500/20 text-cyan-400',
  GESTOR: 'bg-pink-500/20 text-pink-400',
  user: 'bg-blue-500/20 text-blue-400',
};

// Lista de todas as abas do dashboard (espelha DEFAULT_TAB_CONFIG do App.tsx)
const ALL_TABS = [
  { id: 'performance',         label: 'Performance Geral' },
  { id: 'executive',           label: 'Visão Executiva' },
  { id: 'team-insights',       label: 'Insights por Time' },
  { id: 'team-evolution',      label: 'Evolução Times' },
  { id: 'metas',               label: 'Metas por Time' },
  { id: 'sla',                 label: 'SLA Tracking' },
  { id: 'kanban',              label: 'Fluxo Contínuo (Kanban)' },
  { id: 'cycle-analytics',     label: 'Cycle Time Analytics' },
  { id: 'detailed-throughput', label: 'Vazão Detalhada' },
  { id: 'po-analysis',         label: 'Análise de Demanda' },
  { id: 'backlog',             label: 'Análise de Backlog' },
  { id: 'montecarlo',          label: 'Previsão (Monte Carlo)' },
  { id: 'bottlenecks',         label: 'Gargalos (Estimado)' },
  { id: 'impedimentos',        label: 'Impedimentos' },
  { id: 'quality',             label: 'Qualidade' },
  { id: 'rootcause',           label: 'Root Cause (Issues)' },
  { id: 'period-comparison',   label: 'Comparação de Períodos' },
  { id: 'pull-requests',       label: 'Pull Requests & Code Review' },
  { id: 'dora',                label: 'Indicadores DevOps' },
  { id: 'tags',                label: 'Análise de Tags' },
  { id: 'clients',             label: 'Análise por Cliente' },
  { id: 'scrum-ctc',           label: 'Scrum' },
  { id: 'gantt',                label: 'Gantt por Time' },
  { id: 'team-comparison',     label: 'Pessoas & Senioridade' },
  { id: 'item-list',           label: 'Lista de Itens' },
  { id: 'documentation',       label: '📖 Documentação' },
  { id: 'devtracker',          label: '🗂️ DevTracker' },
  { id: 'fluxo-dev-qa',        label: '🧭 Fluxo Dev/QA' },
  { id: 'rituals',             label: '🗓️ Ritos & Cerimônias' },
  { id: 'retro',               label: '🔁 Retrô' },
  { id: 'qa-tracker',         label: '🧪 QA Tracker' },
  { id: 'painel-mensal',       label: '📅 Painel por Time' },
];

const UserManagementPage: React.FC = () => {
  const { token } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [formData, setFormData] = useState({ 
    username: '', 
    email: '', 
    password: '', 
    role: 'user' as UserRole,
    tabPermissions: null as string[] | null,  // null = acesso total
  });
  const [restrictTabs, setRestrictTabs] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showNotificationConfig, setShowNotificationConfig] = useState(false);
  const [resendingId, setResendingId] = useState<number | null>(null);

  const API_URL = import.meta.env.VITE_API_URL || '';

  const fetchUsers = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/api/users`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.ok) {
        const data = await response.json();
        // Normaliza snake_case → camelCase
        setUsers(data.map((u: any) => ({ ...u, tabPermissions: u.tab_permissions ?? null })));
      } else {
        setError('Erro ao carregar usuários');
      }
    } catch (err) {
      setError('Erro de conexão ao carregar usuários');
    } finally {
      setIsLoading(false);
    }
  }, [token, API_URL]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError('');
    setSuccess('');

    try {
      const response = await fetch(`${API_URL}/api/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          ...formData,
          tab_permissions: restrictTabs ? (formData.tabPermissions ?? ALL_TABS.map(t => t.id)) : null,
        })
      });

      const data = await response.json();

      if (response.ok) {
        setSuccess('Usuário criado com sucesso!');
        setShowCreateForm(false);
        setFormData({ username: '', email: '', password: '', role: 'user', tabPermissions: null });
        setRestrictTabs(false);
        fetchUsers();
      } else {
        setError(data.error || 'Erro ao criar usuário');
      }
    } catch (err) {
      setError('Erro de conexão');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;

    setIsSubmitting(true);
    setError('');
    setSuccess('');

    try {
      const updateData: Record<string, unknown> = { 
        role: formData.role,
        tab_permissions: restrictTabs ? (formData.tabPermissions ?? ALL_TABS.map(t => t.id)) : null,
      };
      if (formData.password) {
        updateData.password = formData.password;
      }

      const response = await fetch(`${API_URL}/api/users/${editingUser.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(updateData)
      });

      const data = await response.json();

      if (response.ok) {
        setSuccess('Usuário atualizado com sucesso!');
        setEditingUser(null);
        setFormData({ username: '', email: '', password: '', role: 'user', tabPermissions: null });
        setRestrictTabs(false);
        fetchUsers();
      } else {
        setError(data.error || 'Erro ao atualizar usuário');
      }
    } catch (err) {
      setError('Erro de conexão');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteUser = async (user: User) => {
    if (!confirm(`Tem certeza que deseja excluir o usuário "${user.username}"?`)) {
      return;
    }

    setError('');
    setSuccess('');

    try {
      const response = await fetch(`${API_URL}/api/users/${user.id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      const data = await response.json();

      if (response.ok) {
        setSuccess('Usuário excluído com sucesso!');
        fetchUsers();
      } else {
        setError(data.error || 'Erro ao excluir usuário');
      }
    } catch (err) {
      setError('Erro de conexão');
    }
  };

  const handleResendCredentials = async (user: User) => {
    if (!confirm(`Gerar uma nova senha temporária e reenviar por email para "${user.username}" (${user.email})?`)) {
      return;
    }

    setError('');
    setSuccess('');
    setResendingId(user.id);

    try {
      const response = await fetch(`${API_URL}/api/users/${user.id}/resend-credentials`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      const data = await response.json();

      if (response.ok) {
        setSuccess(`Credenciais reenviadas para ${user.email}.`);
      } else {
        setError(data.error || 'Erro ao reenviar credenciais');
      }
    } catch (err) {
      setError('Erro de conexão');
    } finally {
      setResendingId(null);
    }
  };

  const startEdit = (user: User) => {
    setEditingUser(user);
    const hasRestrictions = Array.isArray(user.tabPermissions);
    setRestrictTabs(hasRestrictions);
    setFormData({ 
      username: user.username, 
      email: user.email, 
      password: '', 
      role: user.role,
      tabPermissions: user.tabPermissions ?? null,
    });
    setShowCreateForm(false);
  };

  const cancelForm = () => {
    setShowCreateForm(false);
    setEditingUser(null);
    setRestrictTabs(false);
    setFormData({ username: '', email: '', password: '', role: 'user', tabPermissions: null });
    setError('');
  };

  const toggleTab = (tabId: string) => {
    setFormData(prev => {
      const current = prev.tabPermissions ?? ALL_TABS.map(t => t.id);
      const isSelected = current.includes(tabId);
      return {
        ...prev,
        tabPermissions: isSelected ? current.filter(id => id !== tabId) : [...current, tabId],
      };
    });
  };

  const toggleAllTabs = (selectAll: boolean) => {
    setFormData(prev => ({
      ...prev,
      tabPermissions: selectAll ? ALL_TABS.map(t => t.id) : [],
    }));
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-ds-green"></div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-ds-light-text">Gerenciamento de Usuários</h1>
        {!showCreateForm && !editingUser && (
          <div className="flex gap-2">
            <button
              onClick={() => setShowNotificationConfig(true)}
              className="px-4 py-2 bg-ds-navy hover:bg-ds-border border border-ds-border text-ds-light-text font-semibold rounded-lg transition-all flex items-center gap-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
              </svg>
              Notificações por Cargo
            </button>
            <button
              onClick={() => setShowCreateForm(true)}
              className="px-4 py-2 bg-ds-green hover:bg-ds-green/90 text-ds-dark-blue font-semibold rounded-lg transition-all flex items-center gap-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
              </svg>
              Novo Usuário
            </button>
          </div>
        )}
      </div>

      {showNotificationConfig && (
        <NotificationRoleConfigModal onClose={() => setShowNotificationConfig(false)} />
      )}

      {/* Messages */}
      {error && (
        <div className="mb-4 bg-red-500/10 border border-red-500/50 text-red-400 px-4 py-3 rounded-lg">
          {error}
        </div>
      )}
      {success && (
        <div className="mb-4 bg-green-500/10 border border-green-500/50 text-green-400 px-4 py-3 rounded-lg">
          {success}
        </div>
      )}

      {/* Create/Edit Form */}
      {(showCreateForm || editingUser) && (
        <div className="bg-ds-navy rounded-lg p-6 mb-6 border border-ds-border">
          <h2 className="text-lg font-semibold text-ds-light-text mb-4">
            {editingUser ? `Editar Usuário: ${editingUser.username}` : 'Criar Novo Usuário'}
          </h2>
          <form onSubmit={editingUser ? handleUpdateUser : handleCreateUser} className="space-y-4">
            {!editingUser && (
              <>
              <div>
                <label htmlFor="um-username" className="block text-sm font-medium text-ds-text mb-2">Usuário</label>
                <input
                  id="um-username"
                  type="text"
                  value={formData.username}
                  onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                  className="w-full px-4 py-2 bg-ds-dark-blue border border-ds-border rounded-lg text-ds-light-text focus:outline-none focus:ring-2 focus:ring-ds-green"
                  required
                  disabled={isSubmitting}
                />
              </div>
              <div>
                <label htmlFor="um-email" className="block text-sm font-medium text-ds-text mb-2">Email</label>
                <input
                  id="um-email"
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full px-4 py-2 bg-ds-dark-blue border border-ds-border rounded-lg text-ds-light-text focus:outline-none focus:ring-2 focus:ring-ds-green"
                  required
                  disabled={isSubmitting}
                />
              </div>
              </>
            )}

            <div>
              <label htmlFor="um-password" className="block text-sm font-medium text-ds-text mb-2">
                {editingUser ? 'Nova Senha (deixe em branco para manter)' : 'Senha'}
              </label>
              <input
                id="um-password"
                type="password"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                className="w-full px-4 py-2 bg-ds-dark-blue border border-ds-border rounded-lg text-ds-light-text focus:outline-none focus:ring-2 focus:ring-ds-green"
                required={!editingUser}
                disabled={isSubmitting}
              />
            </div>

            <div>
              <label htmlFor="um-role" className="block text-sm font-medium text-ds-text mb-2">Função</label>
              <select
                id="um-role"
                value={formData.role}
                onChange={(e) => setFormData({ ...formData, role: e.target.value as UserRole })}
                className="w-full px-4 py-2 bg-ds-dark-blue border border-ds-border rounded-lg text-ds-light-text focus:outline-none focus:ring-2 focus:ring-ds-green"
                disabled={isSubmitting}
              >
                <option value="user">Usuário (sem cargo definido)</option>
                <option value="QA">QA</option>
                <option value="PO">PO</option>
                <option value="DEV">Desenvolvedor(a)</option>
                <option value="GESTOR">Gestor(a)</option>
                <option value="admin">Administrador</option>
              </select>
            </div>

            {/* Restrições de abas */}
            <div className="border border-ds-border rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-ds-light-text">Restringir acesso a abas</p>
                  <p className="text-xs text-ds-text mt-0.5">
                    {restrictTabs
                      ? 'Marque as abas que este usuário pode acessar'
                      : 'Desativado: usuário vê todas as abas visíveis'}
                  </p>
                </div>
                <button
                  type="button"
                  title={restrictTabs ? 'Desativar restrição de abas' : 'Ativar restrição de abas'}
                  onClick={() => {
                    const next = !restrictTabs;
                    setRestrictTabs(next);
                    if (next && formData.tabPermissions === null) {
                      // Iniciar sem nenhuma aba selecionada — admin escolhe quais permitir
                      setFormData(prev => ({ ...prev, tabPermissions: [] }));
                    }
                  }}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    restrictTabs ? 'bg-ds-green' : 'bg-ds-border'
                  }`}
                >
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    restrictTabs ? 'translate-x-6' : 'translate-x-1'
                  }`} />
                </button>
              </div>

              {restrictTabs && (
                <>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => toggleAllTabs(true)}
                      className="text-xs px-2 py-1 rounded border border-ds-green/40 text-ds-green hover:bg-ds-green/10 transition-colors">
                      Marcar todas
                    </button>
                    <button type="button" onClick={() => toggleAllTabs(false)}
                      className="text-xs px-2 py-1 rounded border border-ds-border text-ds-text hover:bg-ds-dark-blue transition-colors">
                      Desmarcar todas
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-64 overflow-y-auto pr-1">
                    {ALL_TABS.map(tab => {
                      const checked = (formData.tabPermissions ?? ALL_TABS.map(t => t.id)).includes(tab.id);
                      return (
                        <label
                          key={tab.id}
                          className={`flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer border transition-colors ${
                            checked
                              ? 'bg-ds-green/10 border-ds-green/30 text-ds-light-text'
                              : 'bg-ds-dark-blue border-ds-border text-ds-text'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleTab(tab.id)}
                            className="accent-ds-green w-4 h-4 shrink-0"
                          />
                          <span className="text-xs truncate">{tab.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            <div className="flex gap-3">
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-2 bg-ds-green hover:bg-ds-green/90 disabled:bg-ds-green/50 text-ds-dark-blue font-semibold rounded-lg transition-all"
              >
                {isSubmitting ? 'Salvando...' : (editingUser ? 'Salvar' : 'Criar')}
              </button>
              <button
                type="button"
                onClick={cancelForm}
                disabled={isSubmitting}
                className="px-4 py-2 bg-ds-border hover:bg-ds-border/80 text-ds-light-text font-semibold rounded-lg transition-all"
              >
                Cancelar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Users Table */}
      <div className="bg-ds-navy rounded-lg border border-ds-border overflow-hidden">
        <table className="w-full">
          <thead className="bg-ds-dark-blue">
            <tr>
              <th className="px-4 py-3 text-left text-sm font-semibold text-ds-text">Usuário</th>
              <th className="px-4 py-3 text-left text-sm font-semibold text-ds-text">Função</th>
              <th className="px-4 py-3 text-left text-sm font-semibold text-ds-text">Criado em</th>
              <th className="px-4 py-3 text-right text-sm font-semibold text-ds-text">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ds-border">
            {users.map((user) => (
              <tr key={user.id} className="hover:bg-ds-dark-blue/50 transition-colors">
                <td className="px-4 py-3 text-ds-light-text">{user.username}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-1 rounded text-xs font-medium ${ROLE_BADGE_COLORS[user.role] || ROLE_BADGE_COLORS.user}`}>
                    {ROLE_LABELS[user.role] || 'Usuário'}
                  </span>
                  {Array.isArray(user.tabPermissions) ? (
                    <span className="ml-2 px-2 py-1 rounded text-xs font-medium bg-yellow-500/20 text-yellow-400" title={`Acesso restrito a ${user.tabPermissions.length} aba(s)`}>
                      🔒 {user.tabPermissions.length} aba{user.tabPermissions.length === 1 ? '' : 's'}
                    </span>
                  ) : (
                    <span className="ml-2 px-2 py-1 rounded text-xs font-medium bg-ds-green/10 text-ds-green/70" title="Acesso total a todas as abas">
                      ✅ Total
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-ds-text text-sm">
                  {user.createdAt ? new Date(user.createdAt).toLocaleDateString('pt-BR') : '-'}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => handleResendCredentials(user)}
                      disabled={resendingId === user.id}
                      className="p-2 text-ds-text hover:text-blue-400 transition-colors disabled:opacity-40"
                      title="Reenviar cadastro/senha"
                    >
                      {resendingId === user.id ? (
                        <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                        </svg>
                      ) : (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                        </svg>
                      )}
                    </button>
                    <button
                      onClick={() => startEdit(user)}
                      className="p-2 text-ds-text hover:text-ds-green transition-colors"
                      title="Editar"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>
                    <button
                      onClick={() => handleDeleteUser(user)}
                      className="p-2 text-ds-text hover:text-red-400 transition-colors"
                      title="Excluir"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {users.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-ds-text">
                  Nenhum usuário encontrado
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default UserManagementPage;
