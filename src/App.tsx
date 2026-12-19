import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  HelpCircle,
  Home,
  MessageSquare,
  Moon,
  Search,
  Settings,
  Shield,
  Sun,
  User,
  Users,
  UserPlus,
  WifiOff,
} from 'lucide-react';
import { api, setAuthToken } from './lib/api.ts';
import type { AuthUserDTO, NotificationDTO, RoutePage } from './lib/types.ts';
import { useOnlineStatus } from './hooks/usePWA.ts';
import { useRealtime, type RealtimeEvent } from './hooks/useRealtime.ts';
import { Logo } from './components/ui/Logo.tsx';
import { Avatar } from './components/ui/Avatar.tsx';
import { PWAInstallButton } from './components/ui/PWAInstallButton.tsx';
import { ToastStack, type ToastItem } from './components/ui/Toast.tsx';
import { ReportModal, type ReportTarget } from './components/modals/ReportModal.tsx';
import { LandingView } from './components/views/LandingView.tsx';
import { AuthView } from './components/views/AuthView.tsx';
import { FeedView } from './components/views/FeedView.tsx';
import { MessagesView } from './components/views/MessagesView.tsx';
import { CommunitiesView } from './components/views/CommunitiesView.tsx';
import {
  ContactsView,
  EditProfileView,
  ProfileView,
} from './components/views/ProfileAndContactsViews.tsx';
import {
  NotificationsView,
  SearchView,
} from './components/views/NotificationsAndSearchViews.tsx';
import {
  HelpView,
  PrivacySecurityView,
  SettingsView,
} from './components/views/SettingsPrivacyHelpViews.tsx';
import { AdminView } from './components/views/AdminView.tsx';

export default function App() {
  const isOnline = useOnlineStatus();
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('vibersocial-theme');
      if (saved === 'light') return false;
      if (saved === 'dark') return true;
      return true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      window.localStorage.setItem('vibersocial-theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage failure
    }
  }, [darkMode]);

  const [page, setPage] = useState<RoutePage>('landing');
  const [me, setMe] = useState<AuthUserDTO | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [pendingVerifyCode, setPendingVerifyCode] = useState<string>('');
  const [verifyInput, setVerifyInput] = useState('');

  // Navigation parameters
  const [profileUsername, setProfileUsername] = useState<string>('');
  const [activeConvId, setActiveConvId] = useState<string>('');
  const [feedCommunityId, setFeedCommunityId] = useState<string>('');
  const [feedHashtag, setFeedHashtag] = useState<string>('');

  // Modals & Toasts
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [lastWsEvent, setLastWsEvent] = useState<RealtimeEvent | null>(null);

  const pushToast = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const handleRealtimeEvent = useCallback(
    (event: RealtimeEvent) => {
      setLastWsEvent({ ...event });
      if (event.type === 'notification:created') {
        setUnreadNotifications((n) => n + 1);
      }
    },
    []
  );

  const { connected: wsConnected, sendTyping } = useRealtime(Boolean(me), handleRealtimeEvent);

  useEffect(() => {
    if (!me) {
      setUnreadNotifications(0);
      return;
    }
    api
      .get<{ unreadCount: number }>('/api/notifications')
      .then((res) => setUnreadNotifications(res.unreadCount))
      .catch(() => {});
  }, [me]);

  const handleAuthenticated = (token: string, user: AuthUserDTO, verifyCode?: string) => {
    setAuthToken(token);
    setMe(user);
    setProfileUsername(user.username);
    if (verifyCode) {
      setPendingVerifyCode(verifyCode);
      pushToast('Conta criada! Confirme o código de verificação no topo.', 'success');
    } else {
      pushToast(`Bem-vindo, ${user.displayName}.`, 'success');
    }
    setPage('feed');
  };

  const handleDemoLogin = async () => {
    setDemoLoading(true);
    try {
      const res = await api.post<{ token: string; user: AuthUserDTO }>('/api/auth/demo');
      handleAuthenticated(res.token, res.user);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Erro ao abrir demonstração.', 'error');
    } finally {
      setDemoLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // ignore
    }
    setAuthToken(null);
    setMe(null);
    setPendingVerifyCode('');
    setPage('landing');
    pushToast('Sessão terminada com segurança.', 'info');
  };

  const handleStartMessage = async (userId: string) => {
    try {
      const res = await api.post<{ conversation: { id: string } }>('/api/conversations', {
        type: 'direct',
        participantIds: [userId],
      });
      setActiveConvId(res.conversation.id);
      setPage('messages');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Não foi possível abrir conversa.', 'error');
    }
  };

  const handleOpenNotificationTarget = (n: NotificationDTO) => {
    setUnreadNotifications((c) => Math.max(0, c - (n.isRead ? 0 : 1)));
    if (n.targetType === 'conversation' && n.targetId) {
      setActiveConvId(n.targetId);
      setPage('messages');
    } else if (n.targetType === 'user' && n.targetId) {
      setProfileUsername(n.targetId);
      setPage('profile');
    } else if (n.targetType === 'security') {
      setPage('privacy');
    } else {
      setPage('feed');
    }
  };

  const offlineBanner = !isOnline ? (
    <div
      role="status"
      className="fixed bottom-16 md:bottom-4 left-4 z-50 inline-flex items-center gap-2 rounded-lg bg-amber-600 text-white px-3.5 py-2 text-xs font-medium shadow-lg"
    >
      <WifiOff className="h-4 w-4" />
      Modo offline — apenas estrutura pública em cache
    </div>
  ) : null;

  // Separate Admin Console
  if (page === 'admin') {
    return (
      <>
        <AdminView onExit={() => setPage(me ? 'feed' : 'landing')} onToast={pushToast} />
        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((x) => x.id !== id))} />
        {offlineBanner}
      </>
    );
  }

  // Public Help when logged out
  if (page === 'help' && !me) {
    return (
      <div className="min-h-screen bg-[#F0F2FF] dark:bg-[#080720] text-[#120E3A] dark:text-[#F4F3FF] p-4 sm:p-8">
        <div className="max-w-3xl mx-auto">
          <HelpView onBack={() => setPage('landing')} />
        </div>
        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((x) => x.id !== id))} />
        {offlineBanner}
      </div>
    );
  }

  // Auth pages
  if (!me && (page === 'login' || page === 'register' || page === 'recover')) {
    return (
      <>
        <AuthView
          mode={page}
          onNavigate={setPage}
          onAuthenticated={handleAuthenticated}
          onDemoLogin={handleDemoLogin}
          demoLoading={demoLoading}
          onToast={pushToast}
        />
        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((x) => x.id !== id))} />
        {offlineBanner}
      </>
    );
  }

  // Public Landing Page
  if (!me) {
    return (
      <>
        <LandingView
          darkMode={darkMode}
          onToggleTheme={() => setDarkMode((v) => !v)}
          onNavigate={setPage}
          onDemoLogin={handleDemoLogin}
          demoLoading={demoLoading}
        />
        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((x) => x.id !== id))} />
        {offlineBanner}
      </>
    );
  }

  const navItems: { page: RoutePage; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    { page: 'feed', label: 'Feed', icon: Home },
    { page: 'messages', label: 'Mensagens', icon: MessageSquare },
    { page: 'communities', label: 'Comunidades', icon: Users },
    { page: 'contacts', label: 'Contactos', icon: UserPlus },
    { page: 'notifications', label: 'Notificações', icon: Bell, badge: unreadNotifications },
    { page: 'search', label: 'Pesquisa', icon: Search },
    { page: 'profile', label: 'Perfil', icon: User },
  ];

  const secondaryItems: { page: RoutePage; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { page: 'settings', label: 'Definições', icon: Settings },
    { page: 'privacy', label: 'Privacidade e RGPD', icon: Shield },
    { page: 'help', label: 'Centro de ajuda', icon: HelpCircle },
  ];

  const mobileTabs: { page: RoutePage; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    { page: 'feed', label: 'Feed', icon: Home },
    { page: 'messages', label: 'Mensagens', icon: MessageSquare },
    { page: 'communities', label: 'Grupos', icon: Users },
    { page: 'notifications', label: 'Avisos', icon: Bell, badge: unreadNotifications },
    { page: 'profile', label: 'Perfil', icon: User },
  ];

  const goNav = (target: RoutePage) => {
    if (target === 'profile') setProfileUsername(me.username);
    if (target === 'feed') {
      setFeedCommunityId('');
      setFeedHashtag('');
    }
    setPage(target);
  };

  return (
    <div className="min-h-screen bg-[#F0F2FF] dark:bg-[#080720] text-[#120E3A] dark:text-[#F4F3FF] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-[#D4D8F7] dark:border-[#2E2578] bg-white/95 dark:bg-[#0D0A30]/95 backdrop-blur-md px-4 py-5 overflow-hidden">
        <div className="h-[3px] w-full vs-brand-bar absolute inset-x-0 top-0" aria-hidden="true" />
        <button
          type="button"
          onClick={() => goNav('feed')}
          className="px-2 mb-6 text-left focus-visible:rounded-md"
        >
          <Logo />
        </button>

        <nav className="flex-1 space-y-1.5" aria-label="Navegação principal">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = page === item.page || (item.page === 'profile' && page === 'edit-profile');
            return (
              <button
                key={item.page}
                type="button"
                onClick={() => goNav(item.page)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-all min-h-[44px] ${
                  active
                    ? 'vs-nav-active font-semibold'
                    : 'text-[#4B4778] dark:text-[#B2AEE6] hover:bg-[#EEF0FF] dark:hover:bg-[#1C1758] hover:text-[#120E3A] dark:hover:text-white border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3">
                  <span
                    className={`h-8 w-8 rounded-full inline-flex items-center justify-center shrink-0 transition-transform ${
                      active
                        ? 'vs-icon-badge'
                        : 'bg-[#E8ECFF] dark:bg-[#1C1758] text-[#5B18F5] dark:text-[#B2AEE6]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge && item.badge > 0 ? (
                  <span className="rounded-full vs-badge-alert text-[10px] font-bold px-2 py-0.5 tabular-nums">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-[#E0E4FC] dark:border-[#241C6E] space-y-1">
            {secondaryItems.map((item) => {
              const Icon = item.icon;
              const active = page === item.page;
              return (
                <button
                  key={item.page}
                  type="button"
                  onClick={() => setPage(item.page)}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-colors min-h-[38px] ${
                    active
                      ? 'vs-nav-active font-semibold'
                      : 'text-[#4B4778] dark:text-[#686399] hover:bg-[#EEF0FF] dark:hover:bg-[#1C1758]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setPage('admin')}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-[#4B4778] dark:text-[#686399] hover:bg-[#EEF0FF] dark:hover:bg-[#1C1758] min-h-[38px]"
            >
              <Shield className="h-4 w-4 shrink-0" />
              <span>Painel administrativo</span>
            </button>
          </div>
        </nav>

        <div className="pt-4 border-t border-[#E0E4FC] dark:border-[#241C6E] space-y-3">
          <PWAInstallButton className="w-full justify-center" compact />
          <div className="flex items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={() => goNav('profile')}
              className="flex items-center gap-2.5 min-w-0 text-left"
            >
              <Avatar name={me.displayName} src={me.avatarUrl} color={me.avatarColor} size="sm" />
              <span className="min-w-0">
                <span className="block text-xs font-semibold truncate">{me.displayName}</span>
                <span className="block text-[11px] text-[#4B4778] dark:text-[#686399] truncate">@{me.username}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              aria-label="Alternar tema claro ou escuro"
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E] text-[#4B4778] dark:text-[#B2AEE6]"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64 flex flex-col min-w-0">
        {/* Compact Mobile Top Header (<= 52px for 15% sticky budget) */}
        <header className="md:hidden sticky top-0 z-30 h-13 px-4 bg-white/95 dark:bg-[#0E0B33]/95 backdrop-blur-md border-b border-[#D4D8F7] dark:border-[#241C6E] flex items-center justify-between relative">
          <div className="h-[2.5px] w-full vs-brand-bar absolute inset-x-0 top-0" aria-hidden="true" />
          <button type="button" onClick={() => goNav('feed')}>
            <Logo size="sm" />
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPage('search')}
              aria-label="Pesquisar"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              aria-label="Alternar tema"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setPage('settings')}
              aria-label="Definições"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 pb-24 md:pb-8">
          {pendingVerifyCode && !me.isVerified && (
            <div className="mb-5 rounded-xl border border-violet-200 dark:border-violet-900 bg-violet-50 dark:bg-violet-950/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
              <div>
                <p className="font-semibold text-violet-900 dark:text-violet-200">Confirme o seu contacto</p>
                <p className="text-xs text-violet-800 dark:text-violet-300">
                  Código temporário de demonstração: <strong className="font-mono">{pendingVerifyCode}</strong>
                </p>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  inputMode="numeric"
                  value={verifyInput}
                  onChange={(e) => setVerifyInput(e.target.value)}
                  placeholder="000000"
                  className="w-28 rounded-lg border border-violet-300 dark:border-violet-800 bg-white dark:bg-[#0B092A] px-3 py-1.5 text-sm font-mono"
                />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await api.post<{ user: AuthUserDTO }>('/api/auth/verify', { code: verifyInput });
                      setMe(res.user);
                      setPendingVerifyCode('');
                      pushToast('Contacto verificado com sucesso.', 'success');
                    } catch (err) {
                      pushToast(err instanceof Error ? err.message : 'Código inválido.', 'error');
                    }
                  }}
                  className="rounded-lg bg-[#5B18F5] text-white px-3.5 py-1.5 text-xs font-semibold"
                >
                  Confirmar
                </button>
              </div>
            </div>
          )}

          {page === 'feed' && (
            <FeedView
              me={me}
              onUserUpdated={setMe}
              onOpenProfile={(u) => {
                setProfileUsername(u);
                setPage('profile');
              }}
              onReport={setReportTarget}
              onToast={pushToast}
              initialCommunityId={feedCommunityId || undefined}
              initialHashtag={feedHashtag || undefined}
              onClearFilters={() => {
                setFeedCommunityId('');
                setFeedHashtag('');
              }}
            />
          )}

          {page === 'messages' && (
            <MessagesView
              me={me}
              initialConversationId={activeConvId || undefined}
              incomingEvent={lastWsEvent}
              wsConnected={wsConnected}
              onSendTyping={sendTyping}
              onReport={setReportTarget}
              onToast={pushToast}
            />
          )}

          {page === 'communities' && (
            <CommunitiesView
              onOpenCommunityFeed={(cid) => {
                setFeedCommunityId(cid);
                setFeedHashtag('');
                setPage('feed');
              }}
              onOpenConversation={(cid) => {
                setActiveConvId(cid);
                setPage('messages');
              }}
              onReport={setReportTarget}
              onToast={pushToast}
            />
          )}

          {page === 'contacts' && (
            <ContactsView
              me={me}
              onOpenProfile={(u) => {
                setProfileUsername(u);
                setPage('profile');
              }}
              onStartMessage={handleStartMessage}
              onToast={pushToast}
            />
          )}

          {page === 'notifications' && (
            <NotificationsView
              onReadAll={() => setUnreadNotifications(0)}
              onOpenTarget={handleOpenNotificationTarget}
              onToast={pushToast}
            />
          )}

          {page === 'search' && (
            <SearchView
              onOpenProfile={(u) => {
                setProfileUsername(u);
                setPage('profile');
              }}
              onOpenHashtag={(tag) => {
                setFeedHashtag(tag);
                setFeedCommunityId('');
                setPage('feed');
              }}
              onOpenCommunityFeed={(cid) => {
                setFeedCommunityId(cid);
                setFeedHashtag('');
                setPage('feed');
              }}
              onOpenConversation={(cid) => {
                setActiveConvId(cid);
                setPage('messages');
              }}
            />
          )}

          {page === 'profile' && (
            <ProfileView
              me={me}
              username={profileUsername || me.username}
              onEditProfile={() => setPage('edit-profile')}
              onStartMessage={handleStartMessage}
              onReport={setReportTarget}
              onToast={pushToast}
            />
          )}

          {page === 'edit-profile' && (
            <EditProfileView
              me={me}
              onUserUpdated={setMe}
              onDone={() => {
                setProfileUsername(me.username);
                setPage('profile');
              }}
              onToast={pushToast}
            />
          )}

          {page === 'settings' && (
            <SettingsView
              me={me}
              darkMode={darkMode}
              onToggleTheme={() => setDarkMode((v) => !v)}
              onUserUpdated={setMe}
              onOpenPrivacy={() => setPage('privacy')}
              onLogout={handleLogout}
              onToast={pushToast}
            />
          )}

          {page === 'privacy' && (
            <PrivacySecurityView
              me={me}
              onUserUpdated={setMe}
              onAccountDeleted={() => {
                setAuthToken(null);
                setMe(null);
                setPage('landing');
              }}
              onToast={pushToast}
            />
          )}

          {page === 'help' && <HelpView />}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (56px height) */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-14 pb-safe bg-white/95 dark:bg-[#0E0B33]/95 backdrop-blur-md border-t border-[#D4D8F7] dark:border-[#241C6E] grid grid-cols-5 items-center"
        aria-label="Navegação inferior móvel"
      >
        {mobileTabs.map((item) => {
          const Icon = item.icon;
          const active = page === item.page;
          return (
            <button
              key={item.page}
              type="button"
              onClick={() => goNav(item.page)}
              className={`relative flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
                active ? 'text-[#5B18F5] dark:text-[#38BDF8]' : 'text-[#4B4778] dark:text-[#686399]'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="mt-0.5 leading-none">{item.label}</span>
              {item.badge && item.badge > 0 ? (
                <span className="absolute top-1 right-[20%] h-4 min-w-[16px] px-1 rounded-full vs-badge-alert text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {item.badge > 9 ? '9+' : item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <ReportModal target={reportTarget} onClose={() => setReportTarget(null)} onToast={pushToast} />
      <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((x) => x.id !== id))} />
      {offlineBanner}
    </div>
  );
}
