import { useEffect, useState } from 'react';
import { Download, LogOut, Moon, ShieldCheck, Sun, Trash2 } from 'lucide-react';
import { api, getAuthToken } from '../../lib/api.ts';
import type { AuthUserDTO, LegalDTO } from '../../lib/types.ts';
import { formatRelativeTime } from '../../lib/format.ts';
import { PWAInstallButton } from '../ui/PWAInstallButton.tsx';

export function SettingsView({
  me,
  darkMode,
  onToggleTheme,
  onUserUpdated,
  onOpenPrivacy,
  onLogout,
  onToast,
}: {
  me: AuthUserDTO;
  darkMode: boolean;
  onToggleTheme: () => void;
  onUserUpdated: (user: AuthUserDTO) => void;
  onOpenPrivacy: () => void;
  onLogout: () => void;
  onToast: (message: string, tone: 'success' | 'error' | 'info') => void;
}) {
  const [notif, setNotif] = useState(me.notifications);
  const [saving, setSaving] = useState(false);

  const saveNotif = async (next: AuthUserDTO['notifications']) => {
    setNotif(next);
    setSaving(true);
    try {
      const res = await api.patch<{ user: AuthUserDTO }>('/api/users/me', { notifications: next });
      onUserUpdated(res.user);
      onToast('Preferências atualizadas.', 'success');
    } catch {
      onToast('Erro ao guardar definições.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Definições</h1>
        <p className="text-sm text-[#4B4778] dark:text-[#B2AEE6]">
          Aparência, notificações, horário de silêncio e instalação opcional da aplicação.
        </p>
      </div>

      <section className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-semibold text-base">Aparência e instalação</h2>
          <p className="text-xs text-[#4B4778] dark:text-[#686399]">Alterne entre modo claro/escuro ou instale como PWA.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] px-3.5 py-2 text-xs font-medium min-h-[40px]"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            {darkMode ? 'Modo claro' : 'Modo escuro'}
          </button>
          <PWAInstallButton />
        </div>
      </section>

      <section className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-5 space-y-4">
        <h2 className="font-display font-semibold text-base">Notificações</h2>

        <label className="flex items-center justify-between gap-4 text-sm">
          <span>Ocultar pré-visualização do texto das mensagens (recomendado)</span>
          <input
            type="checkbox"
            checked={notif.hideMessagePreview}
            onChange={(e) => saveNotif({ ...notif, hideMessagePreview: e.target.checked })}
            className="h-4 w-4 accent-[#5B18F5]"
          />
        </label>

        <label className="flex items-center justify-between gap-4 text-sm">
          <span>Ativar horário de silêncio ({notif.quietHoursStart} – {notif.quietHoursEnd})</span>
          <input
            type="checkbox"
            checked={notif.quietHoursEnabled}
            onChange={(e) => saveNotif({ ...notif, quietHoursEnabled: e.target.checked })}
            className="h-4 w-4 accent-[#5B18F5]"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E0E4FC] dark:border-[#241C6E]">
          {[
            ['message', 'Novas mensagens'],
            ['connection_request', 'Pedidos de ligação'],
            ['follower', 'Novos seguidores'],
            ['reaction', 'Gostos e reações'],
            ['comment', 'Comentários'],
            ['mention', 'Menções'],
            ['group_invite', 'Convites para grupos'],
            ['security', 'Alertas de segurança'],
          ].map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-3 text-sm">
              <span>{label}</span>
              <input
                type="checkbox"
                checked={Boolean(notif.categories[key])}
                onChange={(e) =>
                  saveNotif({
                    ...notif,
                    categories: { ...notif.categories, [key]: e.target.checked },
                  })
                }
                className="h-4 w-4 accent-[#5B18F5]"
              />
            </label>
          ))}
        </div>
        {saving && <p className="text-xs text-[#4B4778]">A guardar…</p>}
      </section>

      <section className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onOpenPrivacy}
          className="inline-flex items-center gap-2 rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] px-4 py-2 text-sm font-medium min-h-[42px]"
        >
          <ShieldCheck className="h-4 w-4 text-[#5B18F5] dark:text-[#38BDF8]" />
          Privacidade, Segurança e RGPD
        </button>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-2 rounded-lg border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 px-4 py-2 text-sm font-medium min-h-[42px]"
        >
          <LogOut className="h-4 w-4" />
          Terminar sessão
        </button>
      </section>
    </div>
  );
}

interface SessionItem {
  id: string;
  deviceLabel: string;
  browser: string;
  ipMasked: string;
  createdAt: string;
  lastSeenAt: string;
  isCurrent: boolean;
  isNewDevice: boolean;
}

export function PrivacySecurityView({
  me,
  onUserUpdated,
  onAccountDeleted,
  onToast,
}: {
  me: AuthUserDTO;
  onUserUpdated: (user: AuthUserDTO) => void;
  onAccountDeleted: () => void;
  onToast: (message: string, tone: 'success' | 'error' | 'info') => void;
}) {
  const [privacy, setPrivacy] = useState(me.privacy);
  const [wordFiltersText, setWordFiltersText] = useState(me.privacy.wordFilters.join(', '));
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  const loadSessions = async () => {
    try {
      const res = await api.get<{ sessions: SessionItem[] }>('/api/auth/sessions');
      setSessions(res.sessions);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadSessions();
  }, []);

  const updatePrivacy = async (next: AuthUserDTO['privacy']) => {
    setPrivacy(next);
    try {
      const res = await api.patch<{ user: AuthUserDTO }>('/api/users/me', { privacy: next });
      onUserUpdated(res.user);
      onToast('Definições de privacidade guardadas.', 'success');
    } catch {
      onToast('Erro ao guardar privacidade.', 'error');
    }
  };

  const handleExport = async () => {
    const token = getAuthToken();
    const res = await fetch('/api/users/me/export', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      onToast('Erro ao exportar dados.', 'error');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vibersocial-dados-${me.username}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('Exportação RGPD concluída.', 'success');
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Privacidade, Segurança e RGPD</h1>
        <p className="text-sm text-[#4B4778] dark:text-[#B2AEE6]">
          Controle a visibilidade da conta, consentimentos, sessões ativas e os seus direitos de dados na União Europeia.
        </p>
      </div>

      <section className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-5 space-y-4">
        <h2 className="font-display font-semibold text-base">Visibilidade e mensagens</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <label className="space-y-1">
            <span className="font-medium block">Visibilidade do perfil</span>
            <select
              value={privacy.profileVisibility}
              onChange={(e) =>
                updatePrivacy({ ...privacy, profileVisibility: e.target.value as AuthUserDTO['privacy']['profileVisibility'] })
              }
              className="w-full rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#0B092A] px-3 py-2 min-h-[42px]"
            >
              <option value="public">Público</option>
              <option value="followers">Apenas seguidores</option>
              <option value="connections">Apenas ligações</option>
              <option value="private">Privado</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="font-medium block">Quem pode enviar mensagens</span>
            <select
              value={privacy.allowMessagesFrom}
              onChange={(e) =>
                updatePrivacy({ ...privacy, allowMessagesFrom: e.target.value as AuthUserDTO['privacy']['allowMessagesFrom'] })
              }
              className="w-full rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#0B092A] px-3 py-2 min-h-[42px]"
            >
              <option value="everyone">Qualquer pessoa</option>
              <option value="followers">Seguidores</option>
              <option value="connections">Apenas ligações</option>
            </select>
          </label>
        </div>

        <label className="flex items-center justify-between text-sm">
          <span>Mostrar recibos de leitura nas mensagens</span>
          <input
            type="checkbox"
            checked={privacy.readReceipts}
            onChange={(e) => updatePrivacy({ ...privacy, readReceipts: e.target.checked })}
            className="h-4 w-4 accent-[#5B18F5]"
          />
        </label>
        <label className="flex items-center justify-between text-sm">
          <span>Mostrar estado online a outros utilizadores</span>
          <input
            type="checkbox"
            checked={privacy.showOnlineStatus}
            onChange={(e) => updatePrivacy({ ...privacy, showOnlineStatus: e.target.checked })}
            className="h-4 w-4 accent-[#5B18F5]"
          />
        </label>
      </section>

      <section className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-5 space-y-3">
        <h2 className="font-display font-semibold text-base">Consentimentos explícitos (RGPD)</h2>
        {[
          ['allowMicConsent', 'Autorizar microfone para mensagens de voz'],
          ['allowCameraConsent', 'Autorizar câmara para futuras funcionalidades'],
          ['allowLocationConsent', 'Autorizar localização opcional em publicações'],
          ['allowContactsConsent', 'Autorizar futura sincronização de contactos'],
          ['gdprAnalyticsConsent', 'Métricas anónimas agregadas de melhoria do serviço'],
        ].map(([k, label]) => (
          <label key={k} className="flex items-center justify-between text-sm">
            <span>{label}</span>
            <input
              type="checkbox"
              checked={Boolean(privacy[k as keyof typeof privacy])}
              onChange={(e) => updatePrivacy({ ...privacy, [k]: e.target.checked })}
              className="h-4 w-4 accent-[#5B18F5]"
            />
          </label>
        ))}

        <div className="pt-3 border-t border-[#E0E4FC] dark:border-[#241C6E]">
          <label htmlFor="word-filters" className="block text-sm font-medium mb-1.5">
            Filtro pessoal de palavras nos comentários (separadas por vírgula)
          </label>
          <div className="flex gap-2">
            <input
              id="word-filters"
              value={wordFiltersText}
              onChange={(e) => setWordFiltersText(e.target.value)}
              placeholder="ex.: spam, aposta"
              className="flex-1 rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#0B092A] px-3 py-2 text-sm min-h-[40px]"
            />
            <button
              type="button"
              onClick={() =>
                updatePrivacy({
                  ...privacy,
                  wordFilters: wordFiltersText.split(',').map((w) => w.trim()).filter(Boolean),
                })
              }
              className="rounded-lg bg-[#5B18F5] text-white px-4 py-2 text-xs font-semibold min-h-[40px]"
            >
              Guardar
            </button>
          </div>
        </div>
      </section>

      <section className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-5 space-y-3">
        <h2 className="font-display font-semibold text-base">Sessões ativas</h2>
        <div className="divide-y divide-[#E0E4FC] dark:divide-[#241C6E]">
          {sessions.map((s) => (
            <div key={s.id} className="py-3 flex items-center justify-between gap-3 text-sm">
              <div>
                <p className="font-medium">
                  {s.deviceLabel} {s.isCurrent ? '· Sessão atual' : ''}
                </p>
                <p className="text-xs text-[#4B4778] dark:text-[#686399] font-mono">
                  {s.ipMasked} · {formatRelativeTime(s.lastSeenAt)}
                </p>
              </div>
              {!s.isCurrent && (
                <button
                  type="button"
                  onClick={async () => {
                    await api.delete(`/api/auth/sessions/${s.id}`);
                    loadSessions();
                    onToast('Sessão encerrada remotamente.', 'info');
                  }}
                  className="text-xs font-medium text-red-600 hover:underline"
                >
                  Encerrar
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-5 space-y-4">
        <h2 className="font-display font-semibold text-base">Direitos RGPD: Exportação e eliminação</h2>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] px-4 py-2 text-sm font-medium min-h-[42px]"
          >
            <Download className="h-4 w-4" /> Exportar os meus dados (JSON)
          </button>
          <button
            type="button"
            onClick={() => setDeleteConfirm((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg border border-red-300 dark:border-red-900 text-red-700 dark:text-red-300 px-4 py-2 text-sm font-medium min-h-[42px]"
          >
            <Trash2 className="h-4 w-4" /> Eliminar ou desativar conta
          </button>
        </div>

        {deleteConfirm && (
          <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-4 space-y-3 text-sm">
            <p className="text-red-800 dark:text-red-200">
              Escolha se pretende apenas desativar temporariamente a conta ou eliminá-la com anonimização dos seus dados pessoais.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  await api.delete('/api/users/me', { mode: 'deactivate' });
                  onToast('Conta desativada.', 'info');
                  onAccountDeleted();
                }}
                className="rounded-lg border border-red-300 px-3.5 py-2 text-xs font-semibold text-red-800 dark:text-red-200"
              >
                Desativar conta
              </button>
              <button
                type="button"
                onClick={async () => {
                  await api.delete('/api/users/me', { mode: 'delete' });
                  onToast('Conta eliminada e dados anonimizados.', 'info');
                  onAccountDeleted();
                }}
                className="rounded-lg bg-red-700 text-white px-3.5 py-2 text-xs font-semibold"
              >
                Eliminar definitivamente
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export function HelpView({ onBack }: { onBack?: () => void }) {
  const [legal, setLegal] = useState<LegalDTO | null>(null);
  const [tab, setTab] = useState<'faq' | 'privacy' | 'terms'>('faq');

  useEffect(() => {
    api.get<LegalDTO>('/api/legal').then(setLegal).catch(() => {});
  }, []);

  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Centro de ajuda e transparência</h1>
          <p className="text-sm text-[#4B4778] dark:text-[#B2AEE6]">
            Perguntas frequentes, Política de Privacidade e Termos de Utilização editáveis pela administração.
          </p>
        </div>
        {onBack && (
          <button type="button" onClick={onBack} className="text-sm font-medium text-[#5B18F5] dark:text-[#38BDF8] hover:underline whitespace-nowrap">
            Voltar
          </button>
        )}
      </div>

      <div className="inline-flex p-1 rounded-lg bg-[#E0E4FC] dark:bg-[#1C1758] text-xs font-medium">
        <button type="button" onClick={() => setTab('faq')} className={`px-3 py-1.5 rounded-md min-h-[36px] ${tab === 'faq' ? 'bg-white dark:bg-[#080720] shadow-xs' : ''}`}>
          Ajuda rápida
        </button>
        <button type="button" onClick={() => setTab('privacy')} className={`px-3 py-1.5 rounded-md min-h-[36px] ${tab === 'privacy' ? 'bg-white dark:bg-[#080720] shadow-xs' : ''}`}>
          Política de Privacidade
        </button>
        <button type="button" onClick={() => setTab('terms')} className={`px-3 py-1.5 rounded-md min-h-[36px] ${tab === 'terms' ? 'bg-white dark:bg-[#080720] shadow-xs' : ''}`}>
          Termos de Utilização
        </button>
      </div>

      {tab === 'faq' && (
        <div className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] divide-y divide-[#E0E4FC] dark:divide-[#241C6E] text-sm">
          {[
            ['Como funciona a proteção das palavras-passe?', 'Cada palavra-passe é cifrada no servidor com scrypt e sal aleatório único. Nunca é guardada em texto simples nem registada em logs.'],
            ['As mensagens já têm encriptação ponta a ponta?', 'Nesta primeira versão (MVP), as mensagens circulam por WebSockets autenticados no servidor e são protegidas por controlo de acesso. A encriptação ponta a ponta com protocolo auditado (ex.: Signal/MLS) e as chamadas de vídeo ficam planeadas para uma fase posterior.'],
            ['Como funciona o algoritmo do feed?', 'Pode usar ordem cronológica pura a qualquer momento. No modo Recomendado, explicamos sempre junto a cada publicação o motivo (ligação, etiqueta seguida, comunidade ou recência).'],
            ['Como posso exportar ou eliminar os meus dados (RGPD)?', 'Aceda a Definições > Privacidade, Segurança e RGPD para descarregar uma cópia JSON completa ou desativar/eliminar a sua conta.'],
            ['É possível instalar como aplicação no telemóvel?', 'Sim. O Viber Social é instalável opcionalmente como PWA. Apenas recursos públicos estáticos ficam em cache offline — mensagens privadas nunca são guardadas em cache público.'],
          ].map(([q, a]) => (
            <div key={q} className="p-5">
              <h2 className="font-display font-semibold text-base">{q}</h2>
              <p className="mt-1.5 text-[#4B4778] dark:text-[#B2AEE6] leading-relaxed">{a}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'privacy' && (
        <article className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-6 whitespace-pre-wrap text-sm leading-relaxed text-[#4638A3] dark:text-[#B9C0F0]">
          {legal?.privacyPolicy || 'A carregar Política de Privacidade…'}
        </article>
      )}

      {tab === 'terms' && (
        <article className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-6 whitespace-pre-wrap text-sm leading-relaxed text-[#4638A3] dark:text-[#B9C0F0]">
          {legal?.termsOfUse || 'A carregar Termos de Utilização…'}
        </article>
      )}
    </div>
  );
}
