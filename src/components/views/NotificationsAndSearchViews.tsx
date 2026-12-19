import { useEffect, useState } from 'react';
import { Bell, CheckCheck, Search as SearchIcon } from 'lucide-react';
import { api } from '../../lib/api.ts';
import type { NotificationDTO, PostDTO, PublicUserDTO } from '../../lib/types.ts';
import { formatRelativeTime } from '../../lib/format.ts';
import { Avatar } from '../ui/Avatar.tsx';

export function NotificationsView({
  onReadAll,
  onOpenTarget,
  onToast,
}: {
  onReadAll: () => void;
  onOpenTarget: (n: NotificationDTO) => void;
  onToast: (message: string, tone: 'success' | 'error' | 'info') => void;
}) {
  const [items, setItems] = useState<NotificationDTO[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get<{ notifications: NotificationDTO[] }>('/api/notifications');
      setItems(res.notifications);
    } catch {
      onToast('Erro ao carregar notificações.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Notificações</h1>
          <p className="text-sm text-[#4B4778] dark:text-[#B2AEE6]">
            Pré-visualizações sensíveis ficam ocultas por defeito para proteger a sua privacidade.
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            await api.post('/api/notifications/read-all');
            setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
            onReadAll();
            onToast('Todas marcadas como lidas.', 'success');
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] px-3 py-2 text-xs font-medium min-h-[38px] whitespace-nowrap shrink-0"
        >
          <CheckCheck className="h-4 w-4" /> Marcar lidas
        </button>
      </div>

      {loading ? (
        <div className="h-40 rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] animate-pulse" />
      ) : items.length === 0 ? (
        <div className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-10 text-center">
          <Bell className="h-7 w-7 text-[#4B4778] mx-auto mb-2" />
          <p className="font-semibold">Sem notificações no momento</p>
        </div>
      ) : (
        <div className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] divide-y divide-[#E0E4FC] dark:divide-[#241C6E]">
          {items.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={async () => {
                await api.post(`/api/notifications/${n.id}/read`);
                setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
                onOpenTarget(n);
              }}
              className={`w-full p-4 flex items-start gap-3 text-left hover:bg-[#F0F2FF] dark:hover:bg-[#1E195E] transition-colors ${
                !n.isRead ? 'bg-violet-50/50 dark:bg-violet-950/20' : ''
              }`}
            >
              {n.actor ? (
                <Avatar name={n.actor.displayName} src={n.actor.avatarUrl} color={n.actor.avatarColor} size="sm" />
              ) : (
                <span className="h-9 w-9 rounded-full bg-[#5B18F5]/15 text-[#5B18F5] dark:text-[#38BDF8] inline-flex items-center justify-center shrink-0">
                  <Bell className="h-4 w-4" />
                </span>
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold truncate">{n.title}</p>
                  <span className="text-[11px] text-[#4B4778] dark:text-[#686399] shrink-0">
                    {formatRelativeTime(n.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-[#4B4778] dark:text-[#B2AEE6] mt-0.5">{n.body}</p>
              </div>
              {!n.isRead && <span className="text-[10px] font-semibold text-[#5B18F5] dark:text-[#38BDF8] shrink-0">Nova</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface SearchResults {
  users: PublicUserDTO[];
  posts: PostDTO[];
  communities: { id: string; name: string; description: string; visibility: string; membersCount: number }[];
  hashtags: { tag: string; count: number }[];
  conversations: { id: string; name: string; type: string }[];
}

export function SearchView({
  onOpenProfile,
  onOpenHashtag,
  onOpenCommunityFeed,
  onOpenConversation,
}: {
  onOpenProfile: (username: string) => void;
  onOpenHashtag: (tag: string) => void;
  onOpenCommunityFeed: (communityId: string) => void;
  onOpenConversation: (conversationId: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState<'relevance' | 'date'>('relevance');
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);

  const runSearch = async (q: string, cat: string, s: string) => {
    if (!q.trim()) {
      setResults(null);
      return;
    }
    setLoading(true);
    try {
      const res = await api.get<SearchResults>(
        `/api/search?q=${encodeURIComponent(q)}&category=${encodeURIComponent(cat)}&sort=${encodeURIComponent(s)}`
      );
      setResults(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = window.setTimeout(() => runSearch(query, category, sort), 250);
    return () => window.clearTimeout(t);
  }, [query, category, sort]);

  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Pesquisa global</h1>
        <p className="text-sm text-[#4B4778] dark:text-[#B2AEE6]">
          Pesquise perfis públicos, publicações, comunidades, etiquetas e as suas conversas. Contas privadas ou bloqueadas são excluídas.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <SearchIcon className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#555187]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Escreva um nome, #etiqueta, comunidade ou palavra…"
            className="w-full rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#130F42] pl-10 pr-4 py-2.5 text-sm min-h-[44px]"
          />
        </div>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as 'relevance' | 'date')}
          aria-label="Ordenação"
          className="rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#130F42] px-3 py-2.5 text-sm min-h-[44px]"
        >
          <option value="relevance">Relevância</option>
          <option value="date">Mais recentes</option>
        </select>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {[
          { k: 'all', l: 'Tudo' },
          { k: 'users', l: 'Utilizadores' },
          { k: 'posts', l: 'Publicações' },
          { k: 'communities', l: 'Comunidades' },
          { k: 'hashtags', l: 'Etiquetas' },
          { k: 'conversations', l: 'Conversas' },
        ].map((c) => (
          <button
            key={c.k}
            type="button"
            onClick={() => setCategory(c.k)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium min-h-[36px] ${
              category === c.k
                ? 'bg-[#5B18F5] text-white dark:bg-[#6A1BFF] dark:text-[#FFFFFF]'
                : 'bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875]'
            }`}
          >
            {c.l}
          </button>
        ))}
      </div>

      {loading && <p className="text-sm text-[#4B4778]">A pesquisar…</p>}

      {!loading && results && (
        <div className="space-y-6">
          {results.users.length > 0 && (
            <section className="space-y-2">
              <h2 className="font-display font-semibold text-base">Utilizadores</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {results.users.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => onOpenProfile(u.username)}
                    className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-3.5 flex items-center gap-3 text-left"
                  >
                    <Avatar name={u.displayName} src={u.avatarUrl} color={u.avatarColor} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{u.displayName}</p>
                      <p className="text-xs text-[#4B4778] dark:text-[#686399]">@{u.username}</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {results.hashtags.length > 0 && (
            <section className="space-y-2">
              <h2 className="font-display font-semibold text-base">Etiquetas</h2>
              <div className="flex flex-wrap gap-3">
                {results.hashtags.map((h) => (
                  <button
                    key={h.tag}
                    type="button"
                    onClick={() => onOpenHashtag(h.tag)}
                    className="text-sm font-medium text-[#5B18F5] dark:text-[#38BDF8] hover:underline"
                  >
                    #{h.tag} ({h.count})
                  </button>
                ))}
              </div>
            </section>
          )}

          {results.communities.length > 0 && (
            <section className="space-y-2">
              <h2 className="font-display font-semibold text-base">Comunidades</h2>
              {results.communities.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onOpenCommunityFeed(c.id)}
                  className="w-full rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-4 text-left"
                >
                  <p className="font-semibold text-sm">{c.name}</p>
                  <p className="text-xs text-[#4B4778] dark:text-[#686399] mt-1">{c.description}</p>
                </button>
              ))}
            </section>
          )}

          {results.conversations.length > 0 && (
            <section className="space-y-2">
              <h2 className="font-display font-semibold text-base">As suas conversas</h2>
              {results.conversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onOpenConversation(c.id)}
                  className="w-full rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-3.5 text-left text-sm font-medium"
                >
                  {c.name}
                </button>
              ))}
            </section>
          )}

          {results.posts.length > 0 && (
            <section className="space-y-2">
              <h2 className="font-display font-semibold text-base">Publicações</h2>
              {results.posts.map((p) => (
                <div key={p.id} className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-4">
                  <p className="text-xs text-[#4B4778] dark:text-[#686399] mb-1">
                    {p.author?.displayName} · {formatRelativeTime(p.createdAt)}
                  </p>
                  <p className="text-sm">{p.content}</p>
                </div>
              ))}
            </section>
          )}

          {results.users.length === 0 &&
            results.posts.length === 0 &&
            results.communities.length === 0 &&
            results.hashtags.length === 0 &&
            results.conversations.length === 0 && (
              <p className="text-sm text-[#4B4778] dark:text-[#686399]">
                Nenhum resultado encontrado para "{query}".
              </p>
            )}
        </div>
      )}
    </div>
  );
}
