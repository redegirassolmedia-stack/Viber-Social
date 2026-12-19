import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Flag,
  Heart,
  ImagePlus,
  Link2,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Repeat2,
  RotateCcw,
  Send,
  Trash2,
  Edit3,
  EyeOff,
  ThumbsDown,
  UserX,
  VolumeX,
  X,
} from 'lucide-react';
import { api, fileToBase64 } from '../../lib/api.ts';
import type {
  AuthUserDTO,
  CommentDTO,
  CommunityDTO,
  MediaAttachmentDTO,
  PostDTO,
  PublicUserDTO,
} from '../../lib/types.ts';
import { audienceLabel, formatRelativeTime, isSafeLink } from '../../lib/format.ts';
import { Avatar } from '../ui/Avatar.tsx';
import type { ReportTarget } from '../modals/ReportModal.tsx';

interface FeedViewProps {
  me: AuthUserDTO;
  onUserUpdated: (user: AuthUserDTO) => void;
  onOpenProfile: (username: string) => void;
  onReport: (target: ReportTarget) => void;
  onToast: (message: string, tone: 'success' | 'error' | 'info') => void;
  initialCommunityId?: string;
  initialHashtag?: string;
  onClearFilters?: () => void;
}

const REACTION_OPTIONS = [
  { key: 'gosto', label: 'Gosto' },
  { key: 'apoio', label: 'Apoio' },
  { key: 'ideia', label: 'Ideia' },
  { key: 'celebrar', label: 'Celebrar' },
] as const;

export function FeedView({
  me,
  onUserUpdated,
  onOpenProfile,
  onReport,
  onToast,
  initialCommunityId,
  initialHashtag,
  onClearFilters,
}: FeedViewProps) {
  const [posts, setPosts] = useState<PostDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'recommended' | 'chronological'>(me.feedPrefs.mode || 'chronological');
  const [savedOnly, setSavedOnly] = useState(false);
  const [activeHashtag, setActiveHashtag] = useState<string>(initialHashtag || '');
  const [trending, setTrending] = useState<{ tag: string; count: number }[]>([]);
  const [suggestions, setSuggestions] = useState<PublicUserDTO[]>([]);
  const [communities, setCommunities] = useState<CommunityDTO[]>([]);

  // Composer state
  const [content, setContent] = useState('');
  const [audience, setAudience] = useState<PostDTO['audience']>(me.privacy.defaultPostAudience || 'public');
  const [communityId, setCommunityId] = useState(initialCommunityId || '');
  const [location, setLocation] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [commentsRestricted, setCommentsRestricted] = useState(false);
  const [showExtras, setShowExtras] = useState(false);
  const [uploadedMedia, setUploadedMedia] = useState<MediaAttachmentDTO[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Per-post interactive states
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [openCommentsId, setOpenCommentsId] = useState<string | null>(null);
  const [commentsMap, setCommentsMap] = useState<Record<string, CommentDTO[]>>({});
  const [commentDraft, setCommentDraft] = useState('');
  const [replyTo, setReplyTo] = useState<CommentDTO | null>(null);
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editingPostContent, setEditingPostContent] = useState('');

  useEffect(() => {
    setActiveHashtag(initialHashtag || '');
  }, [initialHashtag]);

  useEffect(() => {
    setCommunityId(initialCommunityId || '');
  }, [initialCommunityId]);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ mode });
      if (savedOnly) params.set('saved', 'true');
      if (activeHashtag) params.set('hashtag', activeHashtag);
      if (initialCommunityId) params.set('communityId', initialCommunityId);
      const res = await api.get<{
        posts: PostDTO[];
        trendingHashtags: { tag: string; count: number }[];
      }>(`/api/feed?${params.toString()}`);
      setPosts(res.posts);
      setTrending(res.trendingHashtags || []);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao carregar o feed.', 'error');
    } finally {
      setLoading(false);
    }
  }, [mode, savedOnly, activeHashtag, initialCommunityId, onToast]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  useEffect(() => {
    api
      .get<{ users: PublicUserDTO[] }>('/api/users')
      .then((res) => setSuggestions(res.users.filter((u) => u.id !== me.id).slice(0, 4)))
      .catch(() => {});
    api
      .get<{ communities: CommunityDTO[] }>('/api/communities')
      .then((res) => setCommunities(res.communities))
      .catch(() => {});
  }, [me.id]);

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const b64 = await fileToBase64(file);
      const res = await api.post<{ attachment: MediaAttachmentDTO }>('/api/uploads', {
        dataBase64: b64,
        mimeType: file.type,
        originalName: file.name,
      });
      setUploadedMedia((prev) => [...prev, res.attachment].slice(0, 4));
      onToast('Imagem carregada com segurança.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao carregar imagem.', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    setPublishing(true);
    try {
      const res = await api.post<{ post: PostDTO }>('/api/posts', {
        content,
        audience: communityId ? 'community' : audience,
        communityId: communityId || undefined,
        location: location || undefined,
        linkUrl: linkUrl || undefined,
        commentsRestricted,
        media: uploadedMedia,
      });
      setPosts((prev) => [res.post, ...prev]);
      setContent('');
      setLocation('');
      setLinkUrl('');
      setUploadedMedia([]);
      setCommentsRestricted(false);
      setShowExtras(false);
      onToast('Publicação partilhada.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao publicar.', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handleModeChange = async (newMode: 'recommended' | 'chronological') => {
    setMode(newMode);
    try {
      const res = await api.patch<{ user: AuthUserDTO }>('/api/users/me', {
        feedPrefs: { mode: newMode },
      });
      onUserUpdated(res.user);
    } catch {
      // keep local view mode
    }
  };

  const handleResetFeedPrefs = async () => {
    try {
      const res = await api.patch<{ user: AuthUserDTO }>('/api/users/me', {
        feedPrefs: { reset: true },
      });
      onUserUpdated(res.user);
      onToast('Preferências do feed repostas.', 'success');
      loadFeed();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao repor preferências.', 'error');
    }
  };

  const handleReact = async (postId: string, type: string) => {
    try {
      const res = await api.post<{ reactions: Record<string, string[]> }>(
        `/api/posts/${postId}/react`,
        { type }
      );
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, reactions: res.reactions } : p))
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao reagir.', 'error');
    }
  };

  const handleBookmark = async (postId: string) => {
    try {
      const res = await api.post<{ saved: boolean }>(`/api/posts/${postId}/bookmark`);
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, isSaved: res.saved } : p))
      );
      onToast(res.saved ? 'Publicação guardada.' : 'Removida dos guardados.', 'info');
    } catch {
      onToast('Não foi possível atualizar guardados.', 'error');
    }
  };

  const handleShare = async (post: PostDTO) => {
    try {
      const res = await api.post<{ post: PostDTO; sharesCount: number }>(
        `/api/posts/${post.id}/share`,
        { note: `Partilhada de @${post.author?.username || 'utilizador'}.` }
      );
      setPosts((prev) => [
        res.post,
        ...prev.map((p) => (p.id === post.id ? { ...p, sharesCount: res.sharesCount } : p)),
      ]);
      onToast('Publicação partilhada no seu perfil.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao partilhar.', 'error');
    }
  };

  const handleHide = async (postId: string) => {
    await api.post(`/api/posts/${postId}/hide`);
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    setOpenMenuId(null);
    onToast('Publicação ocultada do seu feed.', 'info');
  };

  const handleNotInterested = async (postId: string) => {
    await api.post(`/api/posts/${postId}/not-interested`);
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    setOpenMenuId(null);
    onToast('Vamos mostrar menos deste conteúdo.', 'info');
  };

  const handleDeletePost = async (postId: string) => {
    try {
      await api.delete(`/api/posts/${postId}`);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      setOpenMenuId(null);
      onToast('Publicação eliminada.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao eliminar.', 'error');
    }
  };

  const handleSaveEditPost = async (postId: string) => {
    try {
      const res = await api.patch<{ post: PostDTO }>(`/api/posts/${postId}`, {
        content: editingPostContent,
      });
      setPosts((prev) => prev.map((p) => (p.id === postId ? res.post : p)));
      setEditingPostId(null);
      onToast('Publicação atualizada.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao editar.', 'error');
    }
  };

  const handleMuteUser = async (userId: string) => {
    await api.post(`/api/users/${userId}/mute`);
    setOpenMenuId(null);
    onToast('Utilizador silenciado.', 'info');
    loadFeed();
  };

  const handleBlockUser = async (userId: string) => {
    await api.post(`/api/users/${userId}/block`);
    setOpenMenuId(null);
    onToast('Utilizador bloqueado.', 'info');
    loadFeed();
  };

  const toggleComments = async (postId: string) => {
    if (openCommentsId === postId) {
      setOpenCommentsId(null);
      return;
    }
    setOpenCommentsId(postId);
    setReplyTo(null);
    try {
      const res = await api.get<{ comments: CommentDTO[] }>(`/api/posts/${postId}/comments`);
      setCommentsMap((prev) => ({ ...prev, [postId]: res.comments }));
    } catch {
      onToast('Erro ao carregar comentários.', 'error');
    }
  };

  const submitComment = async (postId: string) => {
    if (!commentDraft.trim()) return;
    try {
      const res = await api.post<{ comment: CommentDTO }>(`/api/posts/${postId}/comments`, {
        content: commentDraft,
        parentId: replyTo?.id,
      });
      setCommentsMap((prev) => ({
        ...prev,
        [postId]: [...(prev[postId] || []), res.comment],
      }));
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, commentsCount: p.commentsCount + 1 } : p))
      );
      setCommentDraft('');
      setReplyTo(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao comentar.', 'error');
    }
  };

  const deleteComment = async (postId: string, commentId: string) => {
    try {
      await api.delete(`/api/comments/${commentId}`);
      setCommentsMap((prev) => ({
        ...prev,
        [postId]: (prev[postId] || []).filter((c) => c.id !== commentId),
      }));
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, commentsCount: Math.max(0, p.commentsCount - 1) } : p
        )
      );
    } catch {
      onToast('Erro ao eliminar comentário.', 'error');
    }
  };

  const handleFollowSuggestion = async (userId: string) => {
    try {
      const res = await api.post<{ following: boolean }>(`/api/users/${userId}/follow`);
      setSuggestions((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, isFollowing: res.following } : u))
      );
    } catch {
      onToast('Erro ao atualizar seguimento.', 'error');
    }
  };

  const renderCommentTree = (postId: string, parentId?: string) => {
    const all = commentsMap[postId] || [];
    const items = all.filter((c) => (parentId ? c.parentId === parentId : !c.parentId));
    return items.map((c) => (
      <div
        key={c.id}
        className={`${c.depth > 0 ? 'ml-6 sm:ml-8 mt-2.5 pt-2.5 border-t border-[#E0E4FC] dark:border-[#241C6E]' : 'mt-3 pt-3 border-t border-[#E0E4FC] dark:border-[#241C6E]'}`}
      >
        <div className="flex items-start gap-2.5">
          <Avatar
            name={c.author?.displayName || 'Utilizador'}
            src={c.author?.avatarUrl}
            color={c.author?.avatarColor}
            size="xs"
          />
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 text-xs">
              <span className="font-semibold">{c.author?.displayName}</span>
              <span className="text-[#4B4778] dark:text-[#686399]">
                @{c.author?.username} · {formatRelativeTime(c.createdAt)}
              </span>
            </div>
            <p className="mt-1 text-sm text-[#4638A3] dark:text-[#B9C0F0] leading-relaxed whitespace-pre-wrap break-words">
              {c.content}
            </p>
            <div className="mt-1.5 flex items-center gap-4 text-xs text-[#4B4778] dark:text-[#686399]">
              <button
                type="button"
                onClick={async () => {
                  const res = await api.post<{ reactions: Record<string, string[]> }>(`/api/comments/${c.id}/react`);
                  setCommentsMap((prev) => ({
                    ...prev,
                    [postId]: (prev[postId] || []).map((x) =>
                      x.id === c.id ? { ...x, reactions: res.reactions } : x
                    ),
                  }));
                }}
                className="hover:text-[#5B18F5] dark:hover:text-[#38BDF8] tabular-nums"
              >
                Gosto ({(c.reactions.gosto || []).length})
              </button>
              {c.depth < 2 && (
                <button
                  type="button"
                  onClick={() => setReplyTo(c)}
                  className="hover:text-[#5B18F5] dark:hover:text-[#38BDF8]"
                >
                  Responder
                </button>
              )}
              {c.authorId === me.id && (
                <button
                  type="button"
                  onClick={() => deleteComment(postId, c.id)}
                  className="hover:text-red-600"
                >
                  Eliminar
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  onReport({
                    targetType: 'comment',
                    targetId: c.id,
                    targetSummary: `Comentário de @${c.author?.username || 'utilizador'}`,
                  })
                }
                className="hover:text-red-600"
              >
                Denunciar
              </button>
            </div>
            {renderCommentTree(postId, c.id)}
          </div>
        </div>
      </div>
    ));
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Main Feed Column */}
      <div className="xl:col-span-8 space-y-5">
        {/* Composer */}
        <form
          onSubmit={handlePublish}
          className="rounded-2xl vs-card-cosmic p-4 sm:p-5"
        >
          <div className="flex gap-3">
            <Avatar name={me.displayName} src={me.avatarUrl} color={me.avatarColor} size="md" />
            <div className="flex-1 min-w-0">
              <textarea
                rows={3}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                maxLength={3000}
                placeholder="Partilhe uma ideia, fotografia, ligação ou #etiqueta…"
                aria-label="Criar nova publicação"
                className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#120E3A] dark:text-[#F4F3FF] placeholder:text-[#686399] outline-none"
              />

              {uploadedMedia.length > 0 && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {uploadedMedia.map((m) => (
                    <div key={m.id} className="relative rounded-lg overflow-hidden border border-[#D4D8F7] dark:border-[#312875]">
                      <img src={m.url} alt={m.name} className="w-full h-32 object-cover" />
                      <button
                        type="button"
                        onClick={() => setUploadedMedia((prev) => prev.filter((x) => x.id !== m.id))}
                        aria-label="Remover imagem"
                        className="absolute top-1.5 right-1.5 rounded-full bg-black/70 text-white p-1"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {showExtras && (
                <div className="mt-3 pt-3 border-t border-[#E0E4FC] dark:border-[#241C6E] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Localização opcional (ex.: Porto)"
                    className="rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-[#F0F2FF] dark:bg-[#0B092A] px-3 py-2 text-sm"
                  />
                  <input
                    type="url"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="Ligação opcional (https://…)"
                    className="rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-[#F0F2FF] dark:bg-[#0B092A] px-3 py-2 text-sm"
                  />
                  <select
                    value={communityId}
                    onChange={(e) => setCommunityId(e.target.value)}
                    aria-label="Associar a uma comunidade"
                    className="rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-[#F0F2FF] dark:bg-[#0B092A] px-3 py-2 text-sm"
                  >
                    <option value="">Sem comunidade específica</option>
                    {communities.map((c) => (
                      <option key={c.id} value={c.id}>
                        Comunidade: {c.name}
                      </option>
                    ))}
                  </select>
                  <label className="inline-flex items-center gap-2 text-sm text-[#4B4778] dark:text-[#B2AEE6] px-1">
                    <input
                      type="checkbox"
                      checked={commentsRestricted}
                      onChange={(e) => setCommentsRestricted(e.target.checked)}
                      className="h-4 w-4 accent-[#5B18F5]"
                    />
                    Restringir comentários
                  </label>
                </div>
              )}

              <div className="mt-3 pt-3 border-t border-[#E0E4FC] dark:border-[#241C6E] flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={handleUploadImage}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#4B4778] dark:text-[#B2AEE6] hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E] min-h-[38px]"
                  >
                    <ImagePlus className="h-4 w-4 text-[#5B18F5] dark:text-[#38BDF8]" />
                    {uploading ? 'A carregar…' : 'Foto'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowExtras((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#4B4778] dark:text-[#B2AEE6] hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E] min-h-[38px]"
                  >
                    <Link2 className="h-4 w-4" />
                    Opções
                  </button>
                  <select
                    value={audience}
                    onChange={(e) => setAudience(e.target.value as PostDTO['audience'])}
                    aria-label="Audiência da publicação"
                    className="rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#0B092A] px-2.5 py-1.5 text-xs min-h-[38px]"
                  >
                    <option value="public">Pública</option>
                    <option value="followers">Apenas seguidores</option>
                    <option value="connections">Apenas ligações</option>
                    <option value="private">Apenas eu</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={publishing || !content.trim()}
                  className="inline-flex items-center gap-2 rounded-lg vs-btn-primary px-4 py-2 text-sm font-semibold min-h-[40px]"
                >
                  <Send className="h-4 w-4" />
                  {publishing ? 'A publicar…' : 'Publicar'}
                </button>
              </div>
            </div>
          </div>
        </form>

        {/* Feed Mode Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center p-1 rounded-lg bg-[#E0E4FC] dark:bg-[#1C1758]" role="tablist" aria-label="Ordenação do feed">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'chronological' && !savedOnly}
              onClick={() => {
                setSavedOnly(false);
                handleModeChange('chronological');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                mode === 'chronological' && !savedOnly
                  ? 'bg-white dark:bg-[#080720] text-[#120E3A] dark:text-white shadow-xs'
                  : 'text-[#4B4778] dark:text-[#B2AEE6]'
              }`}
            >
              Cronológico
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'recommended' && !savedOnly}
              onClick={() => {
                setSavedOnly(false);
                handleModeChange('recommended');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                mode === 'recommended' && !savedOnly
                  ? 'bg-white dark:bg-[#080720] text-[#120E3A] dark:text-white shadow-xs'
                  : 'text-[#4B4778] dark:text-[#B2AEE6]'
              }`}
            >
              Recomendado
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={savedOnly}
              onClick={() => setSavedOnly(true)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                savedOnly
                  ? 'bg-white dark:bg-[#080720] text-[#120E3A] dark:text-white shadow-xs'
                  : 'text-[#4B4778] dark:text-[#B2AEE6]'
              }`}
            >
              Guardados
            </button>
          </div>

          <button
            type="button"
            onClick={handleResetFeedPrefs}
            className="inline-flex items-center gap-1.5 text-xs text-[#4B4778] dark:text-[#686399] hover:text-[#120E3A] dark:hover:text-white min-h-[36px]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Repor preferências
          </button>
        </div>

        {(activeHashtag || initialCommunityId) && (
          <div className="flex items-center justify-between rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#130F42] px-4 py-2.5 text-xs">
            <span>
              Filtro ativo:{' '}
              <strong>
                {activeHashtag ? `#${activeHashtag}` : communities.find((c) => c.id === initialCommunityId)?.name || 'Comunidade'}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveHashtag('');
                onClearFilters?.();
              }}
              className="text-[#5B18F5] dark:text-[#38BDF8] font-medium hover:underline"
            >
              Limpar filtro
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="rounded-2xl vs-card-cosmic p-5 animate-pulse space-y-3">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-[#E0E4FC] dark:bg-[#241C6E]" />
                  <div className="space-y-1.5 flex-1">
                    <div className="h-3.5 w-32 rounded bg-[#E0E4FC] dark:bg-[#241C6E]" />
                    <div className="h-3 w-48 rounded bg-[#E8ECFF] dark:bg-[#1E195E]" />
                  </div>
                </div>
                <div className="h-4 w-full rounded bg-[#E8ECFF] dark:bg-[#1E195E]" />
                <div className="h-4 w-4/5 rounded bg-[#E8ECFF] dark:bg-[#1E195E]" />
              </div>
            ))}
          </div>
        )}

        {/* Empty State */}
        {!loading && posts.length === 0 && (
          <div className="rounded-2xl vs-card-cosmic p-10 text-center">
            <p className="font-display font-semibold text-base">Ainda não há publicações neste filtro</p>
            <p className="mt-1.5 text-sm text-[#4B4778] dark:text-[#686399]">
              {savedOnly
                ? 'Guarde publicações no feed para as voltar a consultar rapidamente aqui.'
                : 'Experimente limpar o filtro ou partilhar a primeira publicação.'}
            </p>
          </div>
        )}

        {/* Post List */}
        {!loading &&
          posts.map((post) => {
            const totalReactions = Object.values(post.reactions).reduce((a, b) => a + b.length, 0);
            const myReaction = REACTION_OPTIONS.find((r) => (post.reactions[r.key] || []).includes(me.id))?.key;
            const isOwner = post.author?.id === me.id;

            return (
              <article
                key={post.id}
                className="rounded-2xl vs-card-cosmic p-4 sm:p-5"
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => post.author && onOpenProfile(post.author.username)}
                    className="flex items-center gap-3 text-left min-w-0"
                  >
                    <Avatar
                      name={post.author?.displayName || 'Utilizador'}
                      src={post.author?.avatarUrl}
                      color={post.author?.avatarColor}
                      online={post.author?.isOnline}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate text-[#120E3A] dark:text-[#F4F3FF]">
                        {post.author?.displayName}
                      </p>
                      <p className="text-xs text-[#4B4778] dark:text-[#686399] truncate">
                        @{post.author?.username} · {formatRelativeTime(post.createdAt)} · {audienceLabel(post.audience)}
                        {post.location ? ` · ${post.location}` : ''}
                      </p>
                    </div>
                  </button>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setOpenMenuId(openMenuId === post.id ? null : post.id)}
                      aria-label="Mais opções da publicação"
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-[#4B4778] dark:text-[#686399] hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E]"
                    >
                      <MoreHorizontal className="h-5 w-5" />
                    </button>

                    {openMenuId === post.id && (
                      <div className="absolute right-0 mt-1 w-52 rounded-xl bg-white dark:bg-[#1C1758] border border-[#CBD0F5] dark:border-[#42349A] shadow-lg py-1.5 z-20 text-sm">
                        {isOwner ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPostId(post.id);
                                setEditingPostContent(post.content);
                                setOpenMenuId(null);
                              }}
                              className="w-full px-3.5 py-2 text-left flex items-center gap-2 hover:bg-[#E8ECFF] dark:hover:bg-[#312875]"
                            >
                              <Edit3 className="h-4 w-4" /> Editar publicação
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePost(post.id)}
                              className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                            >
                              <Trash2 className="h-4 w-4" /> Eliminar
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleHide(post.id)}
                              className="w-full px-3.5 py-2 text-left flex items-center gap-2 hover:bg-[#E8ECFF] dark:hover:bg-[#312875]"
                            >
                              <EyeOff className="h-4 w-4" /> Ocultar publicação
                            </button>
                            <button
                              type="button"
                              onClick={() => handleNotInterested(post.id)}
                              className="w-full px-3.5 py-2 text-left flex items-center gap-2 hover:bg-[#E8ECFF] dark:hover:bg-[#312875]"
                            >
                              <ThumbsDown className="h-4 w-4" /> Não tenho interesse
                            </button>
                            {post.author && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleMuteUser(post.author!.id)}
                                  className="w-full px-3.5 py-2 text-left flex items-center gap-2 hover:bg-[#E8ECFF] dark:hover:bg-[#312875]"
                                >
                                  <VolumeX className="h-4 w-4" /> Silenciar autor
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleBlockUser(post.author!.id)}
                                  className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                                >
                                  <UserX className="h-4 w-4" /> Bloquear autor
                                </button>
                              </>
                            )}
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null);
                            onReport({
                              targetType: 'post',
                              targetId: post.id,
                              targetSummary: `Publicação de @${post.author?.username || 'utilizador'}`,
                            });
                          }}
                          className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Flag className="h-4 w-4" /> Denunciar
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Transparent recommendation reason */}
                {mode === 'recommended' && post.recommendationReason && (
                  <p className="mt-2 text-xs text-[#5B18F5] dark:text-[#38BDF8]">
                    Mostrada porque: {post.recommendationReason}
                  </p>
                )}

                {/* Content or Editor */}
                {editingPostId === post.id ? (
                  <div className="mt-3 space-y-2">
                    <textarea
                      rows={3}
                      value={editingPostContent}
                      onChange={(e) => setEditingPostContent(e.target.value)}
                      className="w-full rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-[#F0F2FF] dark:bg-[#0B092A] p-3 text-sm"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingPostId(null)}
                        className="px-3 py-1.5 rounded-lg text-xs border border-[#B9C0F0] dark:border-[#4638A3]"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEditPost(post.id)}
                        className="px-3 py-1.5 rounded-lg text-xs bg-[#5B18F5] text-white font-semibold"
                      >
                        Guardar alteração
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 text-[15px] text-[#2A2178] dark:text-[#C2C8F2] leading-relaxed whitespace-pre-wrap break-words">
                    {post.content}
                  </p>
                )}

                {post.community && (
                  <p className="mt-2 text-xs text-[#4B4778] dark:text-[#686399]">
                    Comunidade: {post.community.name}
                  </p>
                )}

                {post.hashtags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#5B18F5] dark:text-[#38BDF8]">
                    {post.hashtags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setActiveHashtag(tag)}
                        className="hover:underline"
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                )}

                {post.sharedPost && (
                  <div className="mt-3 rounded-lg border border-[#D4D8F7] dark:border-[#312875] bg-[#F0F2FF] dark:bg-[#0B092A] p-3.5 text-sm">
                    <p className="text-xs font-semibold text-[#4B4778] dark:text-[#686399]">
                      Partilhada de {post.sharedPost.authorName} · @{post.sharedPost.authorUsername}
                    </p>
                    <p className="mt-1 text-[#4638A3] dark:text-[#B9C0F0]">{post.sharedPost.content}</p>
                  </div>
                )}

                {post.linkUrl && isSafeLink(post.linkUrl) && (
                  <a
                    href={post.linkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 block rounded-lg border border-[#D4D8F7] dark:border-[#312875] bg-[#F0F2FF] dark:bg-[#0B092A] p-3.5 hover:border-[#5B18F5] transition-colors"
                  >
                    <p className="text-sm font-medium text-[#120E3A] dark:text-[#F4F3FF]">
                      {post.linkTitle || post.linkUrl}
                    </p>
                    <p className="text-xs text-[#4B4778] dark:text-[#686399] truncate mt-0.5">{post.linkUrl}</p>
                  </a>
                )}

                {post.media.length > 0 && (
                  <div className={`mt-3 grid gap-2 ${post.media.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                    {post.media.map((m) => (
                      <img
                        key={m.id}
                        src={m.url}
                        alt={m.caption || m.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full max-h-[420px] object-cover rounded-lg bg-[#E0E4FC] dark:bg-[#241C6E]"
                      />
                    ))}
                  </div>
                )}

                {/* Action Bar */}
                <div className="mt-4 pt-3 border-t border-[#E0E4FC] dark:border-[#241C6E] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleReact(post.id, myReaction || 'gosto')}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold min-h-[38px] transition-all ${
                        myReaction
                          ? 'vs-btn-blue'
                          : 'text-[#4B4778] dark:text-[#B2AEE6] hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E]'
                      }`}
                    >
                      <Heart className={`h-4 w-4 ${myReaction ? 'fill-current' : ''}`} />
                      <span className="tabular-nums">{totalReactions > 0 ? totalReactions : 'Curtir'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleComments(post.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-[#4B4778] dark:text-[#B2AEE6] hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E] hover:text-[#5B18F5] dark:hover:text-white min-h-[38px] transition-colors"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span className="tabular-nums">{post.commentsCount}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleShare(post)}
                      className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-[#4B4778] dark:text-[#B2AEE6] hover:bg-[#FCE7F3] dark:hover:bg-[#4A1259]/50 hover:text-[#C01980] dark:hover:text-[#F9A8D4] min-h-[38px] transition-colors"
                    >
                      <Repeat2 className="h-4 w-4" />
                      <span className="tabular-nums">{post.sharesCount}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleBookmark(post.id)}
                    aria-label={post.isSaved ? 'Remover dos guardados' : 'Guardar publicação'}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold min-h-[38px] transition-colors ${
                      post.isSaved
                        ? 'vs-btn-magenta'
                        : 'text-[#4B4778] dark:text-[#B2AEE6] hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E]'
                    }`}
                  >
                    <Bookmark className={`h-4 w-4 ${post.isSaved ? 'fill-current' : ''}`} />
                    {post.isSaved ? 'Guardada' : 'Guardar'}
                  </button>
                </div>

                {/* Expanded Nested Comments */}
                {openCommentsId === post.id && (
                  <div className="mt-3 pt-3 border-t border-[#E0E4FC] dark:border-[#241C6E]">
                    {post.commentsRestricted && !isOwner ? (
                      <p className="text-xs text-[#4B4778] dark:text-[#686399]">
                        O autor restringiu novos comentários nesta publicação.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {replyTo && (
                          <div className="flex items-center justify-between text-xs text-[#4B4778] dark:text-[#686399] bg-[#F0F2FF] dark:bg-[#0B092A] px-3 py-1.5 rounded-lg">
                            <span>A responder a @{replyTo.author?.username}</span>
                            <button type="button" onClick={() => setReplyTo(null)} className="underline">
                              Cancelar
                            </button>
                          </div>
                        )}
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={commentDraft}
                            onChange={(e) => setCommentDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                submitComment(post.id);
                              }
                            }}
                            placeholder="Escreva um comentário respeitoso…"
                            className="flex-1 rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-[#F0F2FF] dark:bg-[#0B092A] px-3 py-2 text-sm min-h-[40px]"
                          />
                          <button
                            type="button"
                            onClick={() => submitComment(post.id)}
                            className="rounded-lg bg-[#5B18F5] hover:bg-[#4A12CC] dark:bg-[#6A1BFF] dark:text-[#FFFFFF] text-white px-4 py-2 text-xs font-semibold min-h-[40px]"
                          >
                            Enviar
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="mt-2">{renderCommentTree(post.id)}</div>
                  </div>
                )}
              </article>
            );
          })}
      </div>

      {/* Desktop Right Rail: Trends & Suggestions */}
      <aside className="hidden xl:block xl:col-span-4 space-y-5 sticky top-6">
        <section className="rounded-2xl vs-card-cosmic p-5">
          <h2 className="font-display font-semibold text-base">Etiquetas em destaque</h2>
          <div className="mt-3 divide-y divide-[#E0E4FC] dark:divide-[#241C6E]">
            {trending.map((item) => (
              <button
                key={item.tag}
                type="button"
                onClick={() => setActiveHashtag(item.tag)}
                className="w-full py-2.5 flex items-center justify-between text-left hover:text-[#5B18F5] dark:hover:text-[#38BDF8] transition-colors"
              >
                <span className="text-sm font-medium">#{item.tag}</span>
                <span className="text-xs text-[#4B4778] dark:text-[#686399] tabular-nums">
                  {item.count} {item.count === 1 ? 'publicação' : 'publicações'}
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-2xl vs-card-cosmic p-5">
          <h2 className="font-display font-semibold text-base">Pessoas sugeridas</h2>
          <div className="mt-3 space-y-3.5">
            {suggestions.map((u) => (
              <div key={u.id} className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpenProfile(u.username)}
                  className="flex items-center gap-2.5 min-w-0 text-left"
                >
                  <Avatar name={u.displayName} src={u.avatarUrl} color={u.avatarColor} size="sm" online={u.isOnline} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{u.displayName}</p>
                    <p className="text-xs text-[#4B4778] dark:text-[#686399] truncate">
                      {u.location ? (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" /> {u.location}
                        </span>
                      ) : (
                        `@${u.username}`
                      )}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleFollowSuggestion(u.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold shrink-0 min-h-[34px] transition-colors ${
                    u.isFollowing
                      ? 'border border-[#B9C0F0] dark:border-[#4638A3] text-[#4B4778] dark:text-[#B2AEE6]'
                      : 'vs-btn-primary'
                  }`}
                >
                  {u.isFollowing ? 'A seguir' : 'Seguir'}
                </button>
              </div>
            ))}
          </div>
        </section>
      </aside>
    </div>
  );
}
