import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Lock,
  MessageSquare,
  Moon,
  ShieldCheck,
  Sun,
  Users,
  Compass,
} from 'lucide-react';
import { api } from '../../lib/api.ts';
import type { PostDTO, RoutePage } from '../../lib/types.ts';
import { formatRelativeTime } from '../../lib/format.ts';
import { Logo } from '../ui/Logo.tsx';
import { Avatar } from '../ui/Avatar.tsx';
import { PWAInstallButton } from '../ui/PWAInstallButton.tsx';

interface LandingViewProps {
  darkMode: boolean;
  onToggleTheme: () => void;
  onNavigate: (page: RoutePage) => void;
  onDemoLogin: () => Promise<void>;
  demoLoading: boolean;
}

interface HighlightResponse {
  posts: PostDTO[];
  communities: {
    id: string;
    name: string;
    description: string;
    membersCount: number;
    coverUrl?: string;
  }[];
  totals: {
    members: number;
    communities: number;
    posts: number;
  };
}

export function LandingView({
  darkMode,
  onToggleTheme,
  onNavigate,
  onDemoLogin,
  demoLoading,
}: LandingViewProps) {
  const [highlights, setHighlights] = useState<HighlightResponse | null>(null);
  const [heroImgError, setHeroImgError] = useState(false);

  useEffect(() => {
    api
      .get<HighlightResponse>('/api/public/highlights')
      .then(setHighlights)
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-[#F0F2FF] dark:bg-[#080720] text-[#120E3A] dark:text-[#F4F3FF] flex flex-col">
      {/* 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#F0F2FF]/90 dark:bg-[#080720]/90 backdrop-blur-md border-b border-[#D4D8F7] dark:border-[#241C6E]">
        <div className="h-[3px] w-full vs-brand-bar" aria-hidden="true" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="focus-visible:rounded-md whitespace-nowrap shrink-0"
          >
            <Logo />
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#4B4778] dark:text-[#B2AEE6]" aria-label="Navegação principal">
            <a href="#feed-preview" className="hover:text-[#120E3A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Feed público
            </a>
            <a href="#comunidades" className="hover:text-[#120E3A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Comunidades
            </a>
            <a href="#privacidade" className="hover:text-[#120E3A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Privacidade
            </a>
            <button
              type="button"
              onClick={() => onNavigate('help')}
              className="hover:text-[#120E3A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Ajuda
            </button>
          </nav>

          <button
            type="button"
            onClick={() => onNavigate('login')}
            className="inline-flex items-center gap-2 rounded-lg vs-btn-primary px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0 min-h-[40px]"
          >
            Entrar
          </button>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-12 lg:pt-16 lg:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-semibold text-[#5B18F5] dark:text-[#38BDF8] mb-3 tracking-wide">
                Conecte · Partilhe · Interaja
              </p>
              <h1 className="font-display text-[clamp(2.25rem,4.4vw,3.75rem)] font-bold leading-[1.08] tracking-tight text-balance text-[#120E3A] dark:text-[#F4F3FF]">
                Mais que uma rede, <span className="vs-brand-text">uma comunidade!</span>
              </h1>
              <p className="mt-5 text-base sm:text-lg text-[#4B4778] dark:text-[#B2AEE6] leading-relaxed max-w-xl">
                O Viber Social junta um feed transparente, comunidades com moderação clara e mensagens individuais ou em grupo no navegador — sem anúncios, sem venda de dados pessoais e com controlo total sobre a sua privacidade.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('register')}
                  className="inline-flex items-center gap-2 rounded-lg vs-btn-primary px-6 py-3 text-sm font-semibold min-h-[44px] whitespace-nowrap shrink-0"
                >
                  Criar conta gratuita
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onDemoLogin}
                  disabled={demoLoading}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#130F42] hover:bg-[#E8ECFF] dark:hover:bg-[#221C66] text-[#120E3A] dark:text-[#F4F3FF] px-5 py-3 text-sm font-semibold transition-colors min-h-[44px] whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {demoLoading ? 'A abrir demonstração…' : 'Explorar demonstração'}
                </button>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <PWAInstallButton compact />
                <button
                  type="button"
                  onClick={onToggleTheme}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] px-3 py-2 text-xs font-medium text-[#4B4778] dark:text-[#B2AEE6] hover:text-[#120E3A] dark:hover:text-white transition-colors min-h-[40px]"
                  aria-label="Alternar tema claro ou escuro"
                >
                  {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  {darkMode ? 'Modo claro' : 'Modo escuro'}
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative rounded-2xl overflow-hidden vs-card-cosmic h-full min-h-[280px] sm:min-h-[360px]">
                {!heroImgError ? (
                  <img
                    src="/src/assets/images/hero_community_gathering_1797706552318.jpg"
                    alt="Pessoas a conversar e partilhar ideias num pátio comunitário luminoso"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#EC1F8C]/20 via-[#7C1FF2]/20 to-[#00A6FF]/20 flex items-center justify-center p-8 text-center">
                    <span className="font-display text-2xl font-semibold">Comunidades Viber Social</span>
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#120E3A]/85 via-[#120E3A]/40 to-transparent p-6">
                  <p className="text-white text-sm font-medium">
                    Ambiente de demonstração com dados fictícios em português europeu
                  </p>
                  <p className="text-white/80 text-xs mt-1">
                    {highlights
                      ? `${highlights.totals.members} perfis · ${highlights.totals.communities} comunidades · ${highlights.totals.posts} publicações`
                      : 'Feed transparente · Mensagens em tempo real · Moderação auditável'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 4-column feature strip with circular glossy icons from identity kit */}
          <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 border-t border-[#D4D8F7] dark:border-[#241C6E] pt-10">
            <div>
              <span className="h-11 w-11 rounded-full vs-icon-badge inline-flex items-center justify-center mb-3.5">
                <MessageSquare className="h-5 w-5" />
              </span>
              <h2 className="font-display font-semibold text-base">Mensagens em tempo real</h2>
              <p className="mt-1.5 text-sm text-[#4B4778] dark:text-[#B2AEE6] leading-relaxed">
                Conversas individuais e em grupo com WebSockets, respostas, reações, mensagens fixadas e recibos de leitura configuráveis.
              </p>
            </div>
            <div>
              <span className="h-11 w-11 rounded-full vs-btn-magenta inline-flex items-center justify-center mb-3.5">
                <Compass className="h-5 w-5" />
              </span>
              <h2 className="font-display font-semibold text-base">Feed transparente</h2>
              <p className="mt-1.5 text-sm text-[#4B4778] dark:text-[#B2AEE6] leading-relaxed">
                Alterne a qualquer momento entre ordem cronológica e sugestões explicadas com base apenas nas suas escolhas.
              </p>
            </div>
            <div>
              <span className="h-11 w-11 rounded-full vs-btn-blue inline-flex items-center justify-center mb-3.5">
                <Users className="h-5 w-5" />
              </span>
              <h2 className="font-display font-semibold text-base">Comunidades moderadas</h2>
              <p className="mt-1.5 text-sm text-[#4B4778] dark:text-[#B2AEE6] leading-relaxed">
                Espaços públicos ou privados com aprovação de membros, regras visíveis e registo transparente de moderação.
              </p>
            </div>
            <div>
              <span className="h-11 w-11 rounded-full vs-btn-violet inline-flex items-center justify-center mb-3.5">
                <Lock className="h-5 w-5" />
              </span>
              <h2 className="font-display font-semibold text-base">Privacidade e RGPD</h2>
              <p className="mt-1.5 text-sm text-[#4B4778] dark:text-[#B2AEE6] leading-relaxed">
                Exportação integral em JSON, eliminação de conta, gestão de sessões ativas e pré-visualização oculta por defeito.
              </p>
            </div>
          </div>

          {/* Cosmic brand banner */}
          <div className="mt-12 rounded-2xl vs-hero-banner p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-6 text-white">
            <div className="flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
              <Logo size="lg" className="drop-shadow-[0_6px_18px_rgba(12,6,48,0.55)]" />
              <div>
                <p className="font-display text-xl sm:text-2xl font-bold tracking-tight">
                  Conecte · Partilhe · Interaja
                </p>
                <p className="text-sm text-white/90 mt-1">
                  Mais que uma rede, uma comunidade construída consigo.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('register')}
              className="inline-flex items-center gap-2 rounded-xl bg-white text-[#3F11B8] hover:bg-white/95 px-5 py-2.5 text-sm font-bold shadow-lg whitespace-nowrap shrink-0 min-h-[44px]"
            >
              Começar agora
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>

        {/* Public Feed Preview */}
        <section id="feed-preview" className="border-t border-[#D4D8F7] dark:border-[#241C6E] bg-white dark:bg-[#0E0B33]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                  Publicações públicas recentes
                </h2>
                <p className="mt-2 text-sm text-[#4B4778] dark:text-[#B2AEE6]">
                  Conteúdos fictícios de demonstração partilhados abertamente pela comunidade.
                </p>
              </div>
              <button
                type="button"
                onClick={onDemoLogin}
                className="text-sm font-semibold text-[#5B18F5] dark:text-[#38BDF8] hover:underline self-start sm:self-auto whitespace-nowrap shrink-0"
              >
                Abrir feed completo
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {(highlights?.posts || []).map((post) => (
                <article
                  key={post.id}
                  className="rounded-xl border border-[#D4D8F7] dark:border-[#312875] bg-[#F0F2FF] dark:bg-[#130F42] p-5 flex flex-col"
                >
                  <div className="flex items-center gap-3 mb-3">
                    <Avatar
                      name={post.author?.displayName || 'Utilizador'}
                      src={post.author?.avatarUrl}
                      color={post.author?.avatarColor}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{post.author?.displayName}</p>
                      <p className="text-xs text-[#4B4778] dark:text-[#686399] truncate">
                        @{post.author?.username} · {formatRelativeTime(post.createdAt)}
                      </p>
                    </div>
                  </div>
                  <p className="text-sm text-[#4638A3] dark:text-[#B9C0F0] leading-relaxed line-clamp-4 flex-1">
                    {post.content}
                  </p>
                  {post.media[0]?.type === 'image' && (
                    <img
                      src={post.media[0].url}
                      alt={post.media[0].caption || post.media[0].name}
                      referrerPolicy="no-referrer"
                      className="mt-4 rounded-lg w-full h-40 object-cover bg-[#E0E4FC] dark:bg-[#241C6E]"
                    />
                  )}
                  <div className="mt-4 pt-3 border-t border-[#D4D8F7] dark:border-[#312875] text-xs text-[#4B4778] dark:text-[#686399] flex items-center justify-between">
                    <span className="tabular-nums">
                      {Object.values(post.reactions).reduce((a, b) => a + b.length, 0)} reações · {post.commentsCount} comentários
                    </span>
                    {post.location && <span className="truncate ml-2">{post.location}</span>}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Communities Preview */}
        <section id="comunidades" className="border-t border-[#D4D8F7] dark:border-[#241C6E]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Comunidades em destaque
            </h2>
            <p className="mt-2 text-sm text-[#4B4778] dark:text-[#B2AEE6] mb-8">
              Participe em grupos temáticos públicos ou solicite acesso a espaços privados moderados.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {(highlights?.communities || []).map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-[#D4D8F7] dark:border-[#312875] bg-white dark:bg-[#130F42] overflow-hidden flex flex-col sm:flex-row"
                >
                  {c.coverUrl && (
                    <img
                      src={c.coverUrl}
                      alt={c.name}
                      referrerPolicy="no-referrer"
                      className="w-full sm:w-44 h-40 sm:h-auto object-cover shrink-0 bg-[#E0E4FC] dark:bg-[#241C6E]"
                    />
                  )}
                  <div className="p-5 flex flex-col justify-between">
                    <div>
                      <h3 className="font-display font-semibold text-lg">{c.name}</h3>
                      <p className="mt-1.5 text-sm text-[#4B4778] dark:text-[#B2AEE6] leading-relaxed">
                        {c.description}
                      </p>
                    </div>
                    <p className="mt-4 text-xs text-[#4B4778] dark:text-[#686399] tabular-nums">
                      Comunidade pública · {c.membersCount} membros
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Privacy & MVP Transparency Section */}
        <section id="privacidade" className="border-t border-[#D4D8F7] dark:border-[#241C6E] bg-white dark:bg-[#0E0B33]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5">
              <ShieldCheck className="h-6 w-6 text-[#5B18F5] dark:text-[#38BDF8] mb-3" />
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                Transparência sobre o que está ativo nesta versão
              </h2>
            </div>
            <div className="lg:col-span-7 space-y-4 text-sm text-[#4B4778] dark:text-[#B2AEE6] leading-relaxed">
              <p>
                Esta primeira versão inclui contas seguras (palavras-passe com <span className="font-mono text-xs text-[#120E3A] dark:text-[#F4F3FF]">scrypt</span> e sal aleatório), gestão de sessões ativas, autenticação 2FA (TOTP) no painel administrativo, feed social, comentários aninhados, mensagens em tempo real via WebSockets, notificações, pesquisa com filtros de privacidade, bloqueios, denúncias e conformidade RGPD.
              </p>
              <p>
                Em linha com o princípio de transparência e segurança, as funcionalidades de chamadas de vídeo em direto, encriptação ponta a ponta auditada e sincronização automática de contactos permanecem desativadas nesta primeira versão e reservadas para uma fase posterior.
              </p>
              <div className="pt-2 flex flex-wrap gap-5 text-sm font-medium">
                <button
                  type="button"
                  onClick={() => onNavigate('help')}
                  className="text-[#5B18F5] dark:text-[#38BDF8] hover:underline"
                >
                  Ler Política de Privacidade e Termos
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="text-[#120E3A] dark:text-[#F4F3FF] hover:underline"
                >
                  Acesso ao Painel Administrativo
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#D4D8F7] dark:border-[#241C6E] py-8 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#4B4778] dark:text-[#686399]">
          <p>© {new Date().getFullYear()} Viber Social · Identidade original com dados fictícios de demonstração.</p>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => onNavigate('help')} className="hover:text-[#120E3A] dark:hover:text-white">
              Centro de ajuda
            </button>
            <button type="button" onClick={() => onNavigate('help')} className="hover:text-[#120E3A] dark:hover:text-white">
              Privacidade e RGPD
            </button>
            <button type="button" onClick={() => onNavigate('admin')} className="hover:text-[#120E3A] dark:hover:text-white">
              Administração
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
