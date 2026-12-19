import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, KeyRound, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '../../lib/api.ts';
import type { LegalDTO } from '../../lib/types.ts';
import { formatRelativeTime } from '../../lib/format.ts';
import { Logo } from '../ui/Logo.tsx';

interface AdminStatus {
  configured: boolean;
  totpConfigured: boolean;
  envOverride: boolean;
  adminEmail: string;
}

interface OverviewData {
  metrics: {
    usersTotal: number;
    suspendedUsers: number;
    postsTotal: number;
    commentsTotal: number;
    communitiesTotal: number;
    pendingReports: number;
    activeSessions: number;
  };
  recentAudit: AuditItem[];
}

interface AuditItem {
  id: string;
  actorLabel: string;
  action: string;
  targetType: string;
  severity: string;
  details: string;
  ipMasked: string;
  createdAt: string;
}

export function AdminView({
  onExit,
  onToast,
}: {
  onExit: () => void;
  onToast: (message: string, tone: 'success' | 'error' | 'info') => void;
}) {
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [setupSecret, setSetupSecret] = useState('');
  const [setupUri, setSetupUri] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [tab, setTab] = useState<'overview' | 'reports' | 'users' | 'content' | 'filters' | 'audit' | 'legal'>('overview');
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [reports, setReports] = useState<Array<Record<string, unknown>>>([]);
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [posts, setPosts] = useState<Array<Record<string, unknown>>>([]);
  const [comments, setComments] = useState<Array<Record<string, unknown>>>([]);
  const [auditLogs, setAuditLogs] = useState<AuditItem[]>([]);
  const [wordFilters, setWordFilters] = useState('');
  const [autoMod, setAutoMod] = useState(true);
  const [spamRate, setSpamRate] = useState(12);
  const [legal, setLegal] = useState<LegalDTO>({ privacyPolicy: '', termsOfUse: '', updatedAt: '', updatedBy: '' });

  useEffect(() => {
    api
      .get<AdminStatus>('/api/admin/status')
      .then((s) => {
        setStatus(s);
        setEmail(s.adminEmail);
      })
      .catch(() => setError('Não foi possível verificar o estado da administração.'));
  }, []);

  const loadTabData = useCallback(
    async (t: typeof tab, token: string) => {
      try {
        if (t === 'overview') {
          setOverview(await api.get<OverviewData>('/api/admin/overview', token));
        } else if (t === 'reports') {
          const r = await api.get<{ reports: Array<Record<string, unknown>> }>('/api/admin/reports', token);
          setReports(r.reports);
        } else if (t === 'users') {
          const u = await api.get<{ users: Array<Record<string, unknown>> }>('/api/admin/users', token);
          setUsers(u.users);
        } else if (t === 'content') {
          const [p, c] = await Promise.all([
            api.get<{ posts: Array<Record<string, unknown>> }>('/api/admin/posts', token),
            api.get<{ comments: Array<Record<string, unknown>> }>('/api/admin/comments', token),
          ]);
          setPosts(p.posts);
          setComments(c.comments);
        } else if (t === 'filters') {
          const f = await api.get<{ globalWordFilters: string[]; autoModEnabled: boolean; spamRateLimitPerMinute: number }>('/api/admin/filters', token);
          setWordFilters(f.globalWordFilters.join(', '));
          setAutoMod(f.autoModEnabled);
          setSpamRate(f.spamRateLimitPerMinute);
        } else if (t === 'audit') {
          const a = await api.get<{ logs: AuditItem[] }>('/api/admin/audit', token);
          setAuditLogs(a.logs);
        } else if (t === 'legal') {
          setLegal(await api.get<LegalDTO>('/api/legal', token));
        }
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Erro ao carregar painel.', 'error');
      }
    },
    [onToast]
  );

  useEffect(() => {
    if (adminToken) loadTabData(tab, adminToken);
  }, [adminToken, tab, loadTabData]);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.post<{ configured: boolean; email: string; totpSecret: string; otpAuthUri: string }>(
        '/api/admin/claim',
        { email, password }
      );
      setSetupSecret(res.totpSecret);
      setSetupUri(res.otpAuthUri);
      setStatus((prev) => (prev ? { ...prev, configured: true, totpConfigured: true, adminEmail: res.email } : prev));
      onToast('Conta administrativa criada. Guarde a chave TOTP 2FA abaixo antes de iniciar sessão.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro na configuração inicial.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.post<{
        token?: string;
        requiresTotpEnrollment?: boolean;
        totpSecret?: string;
        otpAuthUri?: string;
      }>('/api/admin/login', { email, password, totpCode });
      if (res.requiresTotpEnrollment && res.totpSecret) {
        setSetupSecret(res.totpSecret);
        setSetupUri(res.otpAuthUri || '');
        onToast('Configure a sua aplicação de autenticação 2FA com a chave exibida.', 'info');
        return;
      }
      if (res.token) {
        setAdminToken(res.token);
        setPassword('');
        setTotpCode('');
        onToast('Sessão administrativa iniciada com 2FA.', 'success');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha na autenticação administrativa.');
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#0B092A] px-3.5 py-2.5 text-sm min-h-[44px]';

  // Admin Login / First-run Claim Gate
  if (!adminToken) {
    return (
      <div className="min-h-screen bg-[#F0F2FF] dark:bg-[#080720] text-[#120E3A] dark:text-[#F4F3FF] flex flex-col">
        <header className="h-16 px-4 sm:px-6 max-w-5xl w-full mx-auto flex items-center justify-between">
          <button type="button" onClick={onExit} className="inline-flex items-center gap-2 text-sm text-[#4B4778] dark:text-[#B2AEE6] hover:text-[#120E3A] dark:hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Voltar
          </button>
          <Logo size="sm" />
        </header>

        <main className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl vs-card-cosmic overflow-hidden">
            <div className="h-1.5 w-full vs-brand-bar" aria-hidden="true" />
            <div className="p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-2.5 text-[#5B18F5] dark:text-[#38BDF8]">
              <ShieldCheck className="h-6 w-6" />
              <h1 className="font-display text-xl font-bold text-[#120E3A] dark:text-[#F4F3FF]">
                {status && !status.configured ? 'Configuração Inicial da Administração' : 'Painel Administrativo (2FA)'}
              </h1>
            </div>

            {error && (
              <div role="alert" className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-3 text-xs text-red-700 dark:text-red-200">
                {error}
              </div>
            )}

            {setupSecret && (
              <div className="rounded-lg border border-violet-300 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/40 p-4 space-y-2 text-xs">
                <p className="font-semibold text-violet-900 dark:text-violet-200 inline-flex items-center gap-1.5">
                  <KeyRound className="h-4 w-4" /> Chave TOTP 2FA (RFC 6238)
                </p>
                <p className="text-violet-800 dark:text-violet-300">
                  Adicione esta chave manual à sua aplicação autenticadora (Google Authenticator, 1Password, FreeOTP, etc.) e introduza o código de 6 dígitos abaixo:
                </p>
                <p className="font-mono text-sm font-bold break-all bg-white dark:bg-[#0B092A] p-2 rounded border border-violet-200 dark:border-violet-900">
                  {setupSecret}
                </p>
                {setupUri && (
                  <p className="font-mono text-[10px] break-all opacity-75">{setupUri}</p>
                )}
              </div>
            )}

            {status && !status.configured ? (
              <form onSubmit={handleClaim} className="space-y-4">
                <p className="text-xs text-[#4B4778] dark:text-[#B2AEE6] leading-relaxed">
                  Nenhuma palavra-passe administrativa está definida no ambiente. Defina agora as credenciais de administração (ficarão cifradas com <span className="font-mono">scrypt</span> no servidor e este formulário será bloqueado após a configuração).
                </p>
                <div>
                  <label className="block text-sm font-medium mb-1">E-mail administrativo</label>
                  <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Palavra-passe forte (mín. 10 caracteres)</label>
                  <input type="password" required minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
                </div>
                <button type="submit" disabled={busy} className="w-full rounded-lg vs-btn-primary py-2.5 text-sm font-semibold min-h-[44px]">
                  {busy ? 'A configurar…' : 'Configurar administrador e gerar 2FA'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1">E-mail administrativo</label>
                  <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Palavra-passe</label>
                  <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">
                    {status?.totpConfigured || setupSecret ? 'Código 2FA (6 dígitos)' : 'Código 2FA (deixe em branco na 1.ª vez para gerar a chave)'}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required={Boolean(status?.totpConfigured || setupSecret)}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder={status?.totpConfigured || setupSecret ? '000000' : 'Será gerado no passo seguinte'}
                    className={`${inputCls} font-mono tracking-widest`}
                  />
                </div>
                <button type="submit" disabled={busy} className="w-full rounded-lg vs-btn-primary py-2.5 text-sm font-semibold min-h-[44px]">
                  {busy
                    ? 'A validar…'
                    : status?.totpConfigured || setupSecret
                      ? 'Entrar no painel'
                      : 'Continuar e configurar 2FA'}
                </button>
              </form>
            )}
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F0F2FF] dark:bg-[#080720] text-[#120E3A] dark:text-[#F4F3FF]">
      <header className="sticky top-0 z-20 h-16 px-4 sm:px-6 border-b border-[#D4D8F7] dark:border-[#241C6E] bg-white/90 dark:bg-[#0E0B33]/90 backdrop-blur-md flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Logo size="sm" />
          <span className="text-xs text-[#4B4778] dark:text-[#686399] hidden sm:inline">/ Administração</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              api.post('/api/auth/logout', undefined, adminToken).catch(() => {});
              setAdminToken(null);
            }}
            className="text-xs font-medium px-3 py-2 rounded-lg border border-[#B9C0F0] dark:border-[#4638A3]"
          >
            Encerrar sessão
          </button>
          <button type="button" onClick={onExit} className="text-xs font-medium px-3 py-2 rounded-lg bg-[#5B18F5] text-white">
            Sair para app
          </button>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-wrap gap-1.5 border-b border-[#D4D8F7] dark:border-[#241C6E] pb-3">
          {[
            ['overview', 'Visão geral'],
            ['reports', 'Denúncias'],
            ['users', 'Utilizadores'],
            ['content', 'Conteúdos'],
            ['filters', 'Filtros'],
            ['audit', 'Auditoria'],
            ['legal', 'Política & Termos'],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k as typeof tab)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold min-h-[38px] ${
                tab === k
                  ? 'bg-[#5B18F5] text-white dark:bg-[#6A1BFF] dark:text-[#FFFFFF]'
                  : 'text-[#4B4778] dark:text-[#B2AEE6] hover:bg-white dark:hover:bg-[#130F42]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'overview' && overview && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                ['Utilizadores ativos', overview.metrics.usersTotal],
                ['Publicações visíveis', overview.metrics.postsTotal],
                ['Denúncias pendentes', overview.metrics.pendingReports],
                ['Sessões ativas', overview.metrics.activeSessions],
              ].map(([label, val]) => (
                <div key={String(label)} className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-5">
                  <p className="text-xs text-[#4B4778] dark:text-[#686399]">{label}</p>
                  <p className="mt-1 font-display text-3xl font-bold tabular-nums">{val}</p>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#D4D8F7] dark:border-[#312875] font-display font-semibold text-sm">
                Últimos registos de auditoria
              </div>
              <div className="divide-y divide-[#E0E4FC] dark:divide-[#241C6E]">
                {overview.recentAudit.map((a) => (
                  <div key={a.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span>
                      <strong>{a.actorLabel}</strong> · {a.action} — <span className="text-[#4B4778] dark:text-[#686399]">{a.details}</span>
                    </span>
                    <span className="font-mono text-[#4B4778] dark:text-[#686399]">{formatRelativeTime(a.createdAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'reports' && (
          <div className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] divide-y divide-[#E0E4FC] dark:divide-[#241C6E]">
            {reports.length === 0 ? (
              <p className="p-8 text-sm text-center text-[#4B4778]">Sem denúncias registadas.</p>
            ) : (
              reports.map((r) => (
                <div key={String(r.id)} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-sm">
                  <div className="space-y-1">
                    <p className="font-semibold flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4 text-amber-600" />
                      {String(r.targetSummary)}
                    </p>
                    <p className="text-xs text-[#4B4778] dark:text-[#686399]">
                      Categoria: {String(r.category)} · Estado: {String(r.status)} · Reportado por {String(r.reporterName)}
                    </p>
                    <p className="text-xs">{String(r.description)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        await api.patch(
                          `/api/admin/reports/${String(r.id)}`,
                          { status: 'resolved_action', removeContent: true, decisionNote: 'Conteúdo removido após revisão manual.' },
                          adminToken
                        );
                        loadTabData('reports', adminToken);
                        onToast('Denúncia resolvida e conteúdo removido.', 'success');
                      }}
                      className="rounded-lg bg-red-700 text-white px-3 py-1.5 text-xs font-semibold"
                    >
                      Remover conteúdo
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.patch(
                          `/api/admin/reports/${String(r.id)}`,
                          { status: 'resolved_dismissed', decisionNote: 'Sem violação detetada.' },
                          adminToken
                        );
                        loadTabData('reports', adminToken);
                        onToast('Denúncia arquivada.', 'info');
                      }}
                      className="rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] px-3 py-1.5 text-xs font-medium"
                    >
                      Arquivar
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'users' && (
          <div className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-[#D4D8F7] dark:border-[#312875] text-xs text-[#4B4778] dark:text-[#686399]">
                <tr>
                  <th className="px-4 py-3 font-medium">Utilizador</th>
                  <th className="px-4 py-3 font-medium">Função</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E0E4FC] dark:divide-[#241C6E]">
                {users.map((u) => (
                  <tr key={String(u.id)}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{String(u.displayName)}</p>
                      <p className="text-xs text-[#4B4778] dark:text-[#686399]">@{String(u.username)}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">{String(u.role)}</td>
                    <td className="px-4 py-3 text-xs">{u.isSuspended ? 'Suspenso' : 'Ativo'}</td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={async () => {
                          await api.patch(
                            `/api/admin/users/${String(u.id)}`,
                            { role: u.role === 'moderator' ? 'user' : 'moderator' },
                            adminToken
                          );
                          loadTabData('users', adminToken);
                        }}
                        className="text-xs font-medium text-[#5B18F5] dark:text-[#38BDF8] hover:underline"
                      >
                        {u.role === 'moderator' ? 'Tornar utilizador' : 'Tornar moderador'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.patch(
                            `/api/admin/users/${String(u.id)}`,
                            { isSuspended: !u.isSuspended, suspendedReason: !u.isSuspended ? 'Suspensão preventiva pela moderação.' : '' },
                            adminToken
                          );
                          loadTabData('users', adminToken);
                        }}
                        className="text-xs font-medium text-red-600 hover:underline"
                      >
                        {u.isSuspended ? 'Reativar' : 'Suspender'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'content' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] divide-y divide-[#E0E4FC] dark:divide-[#241C6E]">
              <div className="p-4 font-display font-semibold text-sm">Publicações ({posts.length})</div>
              {posts.map((p) => (
                <div key={String(p.id)} className="p-4 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold">@{String(p.authorUsername)} {p.isRemoved ? '· Ocultada' : ''}</p>
                    <p className="mt-0.5 text-[#4B4778] dark:text-[#B2AEE6]">{String(p.content)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.delete(`/api/admin/posts/${String(p.id)}`, undefined, adminToken);
                      loadTabData('content', adminToken);
                    }}
                    className="text-red-600 font-medium shrink-0"
                  >
                    {p.isRemoved ? 'Restaurar' : 'Ocultar'}
                  </button>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] divide-y divide-[#E0E4FC] dark:divide-[#241C6E]">
              <div className="p-4 font-display font-semibold text-sm">Comentários ({comments.length})</div>
              {comments.map((c) => (
                <div key={String(c.id)} className="p-4 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold">@{String(c.authorUsername)} {c.isRemoved ? '· Ocultado' : ''}</p>
                    <p className="mt-0.5 text-[#4B4778] dark:text-[#B2AEE6]">{String(c.content)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.delete(`/api/admin/comments/${String(c.id)}`, undefined, adminToken);
                      loadTabData('content', adminToken);
                    }}
                    className="text-red-600 font-medium shrink-0"
                  >
                    {c.isRemoved ? 'Restaurar' : 'Ocultar'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'filters' && (
          <div className="max-w-2xl rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-6 space-y-4 text-sm">
            <label className="flex items-center justify-between">
              <span>Moderação automática de termos proibidos</span>
              <input type="checkbox" checked={autoMod} onChange={(e) => setAutoMod(e.target.checked)} className="h-4 w-4 accent-[#5B18F5]" />
            </label>
            <label className="block space-y-1">
              <span className="font-medium">Termos bloqueados (separados por vírgula)</span>
              <textarea rows={3} value={wordFilters} onChange={(e) => setWordFilters(e.target.value)} className="w-full rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#0B092A] p-3 text-sm" />
            </label>
            <label className="block space-y-1">
              <span className="font-medium">Limite anti-spam (publicações/minuto)</span>
              <input type="number" min={2} max={60} value={spamRate} onChange={(e) => setSpamRate(Number(e.target.value))} className={inputCls} />
            </label>
            <button
              type="button"
              onClick={async () => {
                await api.put(
                  '/api/admin/filters',
                  {
                    globalWordFilters: wordFilters.split(',').map((w) => w.trim()).filter(Boolean),
                    autoModEnabled: autoMod,
                    spamRateLimitPerMinute: spamRate,
                  },
                  adminToken
                );
                onToast('Filtros guardados.', 'success');
              }}
              className="rounded-lg bg-[#5B18F5] text-white px-5 py-2.5 text-sm font-semibold min-h-[42px]"
            >
              Guardar filtros
            </button>
          </div>
        )}

        {tab === 'audit' && (
          <div className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] divide-y divide-[#E0E4FC] dark:divide-[#241C6E]">
            {auditLogs.map((a) => (
              <div key={a.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span>
                  <strong>{a.actorLabel}</strong> · {a.action} ({a.severity}) — <span className="text-[#4B4778] dark:text-[#686399]">{a.details}</span>
                </span>
                <span className="font-mono text-[#4B4778] dark:text-[#686399]">{a.ipMasked} · {formatRelativeTime(a.createdAt)}</span>
              </div>
            ))}
          </div>
        )}

        {tab === 'legal' && (
          <div className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-6 space-y-4">
            <label className="block space-y-1 text-sm">
              <span className="font-semibold">Política de Privacidade (RGPD)</span>
              <textarea
                rows={9}
                value={legal.privacyPolicy}
                onChange={(e) => setLegal((l) => ({ ...l, privacyPolicy: e.target.value }))}
                className="w-full rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#0B092A] p-3 text-xs font-mono leading-relaxed"
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-semibold">Termos de Utilização</span>
              <textarea
                rows={9}
                value={legal.termsOfUse}
                onChange={(e) => setLegal((l) => ({ ...l, termsOfUse: e.target.value }))}
                className="w-full rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#0B092A] p-3 text-xs font-mono leading-relaxed"
              />
            </label>
            <button
              type="button"
              onClick={async () => {
                const updated = await api.put<{ legal: LegalDTO }>('/api/admin/legal', legal, adminToken);
                setLegal(updated.legal);
                onToast('Documentos legais atualizados.', 'success');
              }}
              className="rounded-lg bg-[#5B18F5] text-white px-5 py-2.5 text-sm font-semibold min-h-[42px]"
            >
              Publicar alterações
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
