import { useEffect, useRef, useState } from 'react';
import {
  Flag,
  Globe,
  MapPin,
  MessageSquare,
  UserCheck,
  UserPlus,
  UserX,
  VolumeX,
  Edit3,
  Camera,
} from 'lucide-react';
import { api, fileToBase64 } from '../../lib/api.ts';
import type { AuthUserDTO, MediaAttachmentDTO, PostDTO, PublicUserDTO } from '../../lib/types.ts';
import { formatRelativeTime, isSafeLink } from '../../lib/format.ts';
import { Avatar } from '../ui/Avatar.tsx';
import type { ReportTarget } from '../modals/ReportModal.tsx';

export function ProfileView({
  me,
  username,
  onEditProfile,
  onStartMessage,
  onReport,
  onToast,
}: {
  me: AuthUserDTO;
  username: string;
  onEditProfile: () => void;
  onStartMessage: (userId: string) => void;
  onReport: (target: ReportTarget) => void;
  onToast: (message: string, tone: 'success' | 'error' | 'info') => void;
}) {
  const [profile, setProfile] = useState<PublicUserDTO | null>(null);
  const [posts, setPosts] = useState<PostDTO[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get<{ profile: PublicUserDTO; posts: PostDTO[] }>(`/api/users/${username}`);
      setProfile(res.profile);
      setPosts(res.posts);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Perfil indisponível.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username]);

  if (loading) {
    return <div className="h-64 rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] animate-pulse" />;
  }

  if (!profile) {
    return (
      <div className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-8 text-center">
        <p className="font-semibold">Perfil não encontrado ou indisponível.</p>
      </div>
    );
  }

  const isMe = profile.id === me.id;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl vs-card-cosmic overflow-hidden">
        <div className="h-36 sm:h-48 vs-hero-banner relative">
          {profile.coverUrl && (
            <img
              src={profile.coverUrl}
              alt={`Capa de ${profile.displayName}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          )}
        </div>

        <div className="px-5 pb-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-12 relative">
            <span className="vs-avatar-ring inline-flex shrink-0 self-start">
              <Avatar
                name={profile.displayName}
                src={profile.avatarUrl}
                color={profile.avatarColor}
                online={profile.isOnline}
                size="xl"
                className="rounded-full"
              />
            </span>

            <div className="flex flex-wrap items-center gap-2 pt-2 sm:pt-0">
              {isMe ? (
                <button
                  type="button"
                  onClick={onEditProfile}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] px-4 py-2 text-sm font-medium min-h-[40px] hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E]"
                >
                  <Edit3 className="h-4 w-4" /> Editar perfil
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await api.post<{ following: boolean; followersCount: number }>(`/api/users/${profile.id}/follow`);
                      setProfile((p) => (p ? { ...p, isFollowing: res.following, followersCount: res.followersCount } : p));
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold min-h-[40px] ${
                      profile.isFollowing
                        ? 'border border-[#B9C0F0] dark:border-[#4638A3]'
                        : 'vs-btn-primary'
                    }`}
                  >
                    {profile.isFollowing ? <UserCheck className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
                    {profile.isFollowing ? 'A seguir' : 'Seguir'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartMessage(profile.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] px-3.5 py-2 text-sm font-medium min-h-[40px]"
                  >
                    <MessageSquare className="h-4 w-4" /> Mensagem
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.post(`/api/users/${profile.id}/mute`);
                      onToast('Preferência de silêncio atualizada.', 'info');
                    }}
                    aria-label="Silenciar utilizador"
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-[#B9C0F0] dark:border-[#4638A3]"
                  >
                    <VolumeX className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.post(`/api/users/${profile.id}/block`);
                      onToast('Utilizador bloqueado.', 'info');
                    }}
                    aria-label="Bloquear utilizador"
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] text-red-600"
                  >
                    <UserX className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onReport({
                        targetType: 'user',
                        targetId: profile.id,
                        targetSummary: `Perfil @${profile.username}`,
                      })
                    }
                    aria-label="Denunciar perfil"
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] text-red-600"
                  >
                    <Flag className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="mt-4">
            <h1 className="font-display text-2xl font-bold">{profile.displayName}</h1>
            <p className="text-sm text-[#4B4778] dark:text-[#686399]">
              @{profile.username}
              {profile.isVerified ? ' · Verificado' : ''}
              {profile.customStatus ? ` · ${profile.customStatus}` : ''}
            </p>
            {profile.bio && (
              <p className="mt-3 text-sm leading-relaxed text-[#4638A3] dark:text-[#B9C0F0] max-w-2xl">
                {profile.bio}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-[#4B4778] dark:text-[#686399]">
              {profile.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" /> {profile.location}
                </span>
              )}
              {profile.website && isSafeLink(profile.website) && (
                <a href={profile.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#5B18F5] dark:text-[#38BDF8] hover:underline">
                  <Globe className="h-3.5 w-3.5" /> {profile.website}
                </a>
              )}
            </div>
            <div className="mt-4 flex flex-wrap gap-5 text-sm tabular-nums">
              <span><strong>{profile.followersCount}</strong> <span className="text-[#4B4778] dark:text-[#686399]">seguidores</span></span>
              <span><strong>{profile.followingCount}</strong> <span className="text-[#4B4778] dark:text-[#686399]">a seguir</span></span>
              <span><strong>{profile.connectionsCount}</strong> <span className="text-[#4B4778] dark:text-[#686399]">ligações</span></span>
            </div>
          </div>
        </div>
      </div>

      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold">Publicações ({posts.length})</h2>
        {posts.length === 0 ? (
          <div className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-8 text-center text-sm text-[#4B4778] dark:text-[#686399]">
            Sem publicações visíveis neste perfil.
          </div>
        ) : (
          posts.map((p) => (
            <article key={p.id} className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-5">
              <p className="text-xs text-[#4B4778] dark:text-[#686399] mb-2">
                {formatRelativeTime(p.createdAt)} {p.location ? `· ${p.location}` : ''}
              </p>
              <p className="text-sm leading-relaxed whitespace-pre-wrap">{p.content}</p>
              {p.media[0]?.type === 'image' && (
                <img src={p.media[0].url} alt={p.media[0].caption || p.media[0].name} className="mt-3 rounded-lg max-h-80 w-full object-cover" />
              )}
            </article>
          ))
        )}
      </section>
    </div>
  );
}

export function EditProfileView({
  me,
  onUserUpdated,
  onDone,
  onToast,
}: {
  me: AuthUserDTO;
  onUserUpdated: (user: AuthUserDTO) => void;
  onDone: () => void;
  onToast: (message: string, tone: 'success' | 'error' | 'info') => void;
}) {
  const [displayName, setDisplayName] = useState(me.displayName);
  const [bio, setBio] = useState(me.bio);
  const [location, setLocation] = useState(me.location);
  const [website, setWebsite] = useState(me.website);
  const [customStatus, setCustomStatus] = useState(me.customStatus);
  const [avatarUrl, setAvatarUrl] = useState(me.avatarUrl);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const b64 = await fileToBase64(file);
      const res = await api.post<{ attachment: MediaAttachmentDTO }>('/api/uploads', {
        dataBase64: b64,
        mimeType: file.type,
        originalName: file.name,
      });
      setAvatarUrl(res.attachment.url);
      onToast('Fotografia de perfil carregada.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro no ficheiro.', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.patch<{ user: AuthUserDTO }>('/api/users/me', {
        displayName,
        bio,
        location,
        website,
        customStatus,
        avatarUrl,
      });
      onUserUpdated(res.user);
      onToast('Perfil guardado com sucesso.', 'success');
      onDone();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao guardar perfil.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#0B092A] px-3.5 py-2.5 text-sm min-h-[44px]';

  return (
    <form
      onSubmit={handleSave}
      className="max-w-2xl rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-6 space-y-5"
    >
      <h1 className="font-display text-2xl font-bold">Editar perfil</h1>

      <div className="flex items-center gap-4">
        <Avatar name={displayName} src={avatarUrl} color={me.avatarColor} size="xl" />
        <div>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleAvatarUpload} className="hidden" />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] px-3.5 py-2 text-sm font-medium min-h-[40px]"
          >
            <Camera className="h-4 w-4" /> Alterar fotografia
          </button>
          <p className="text-xs text-[#4B4778] dark:text-[#686399] mt-1">JPG, PNG ou WebP até 5 MB.</p>
        </div>
      </div>

      <div>
        <label htmlFor="ep-name" className="block text-sm font-medium mb-1.5">Nome de apresentação</label>
        <input id="ep-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required className={inputCls} />
      </div>
      <div>
        <label htmlFor="ep-status" className="block text-sm font-medium mb-1.5">Estado personalizado</label>
        <input id="ep-status" value={customStatus} onChange={(e) => setCustomStatus(e.target.value)} maxLength={90} className={inputCls} />
      </div>
      <div>
        <label htmlFor="ep-bio" className="block text-sm font-medium mb-1.5">Biografia</label>
        <textarea id="ep-bio" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} maxLength={400} className="w-full rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#0B092A] px-3.5 py-2.5 text-sm" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="ep-loc" className="block text-sm font-medium mb-1.5">Localização opcional</label>
          <input id="ep-loc" value={location} onChange={(e) => setLocation(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="ep-web" className="block text-sm font-medium mb-1.5">Website opcional</label>
          <input id="ep-web" type="url" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://…" className={inputCls} />
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={onDone} className="px-4 py-2.5 rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] text-sm font-medium min-h-[44px]">
          Cancelar
        </button>
        <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-lg bg-[#5B18F5] hover:bg-[#4A12CC] dark:bg-[#6A1BFF] dark:text-[#FFFFFF] text-white text-sm font-semibold min-h-[44px]">
          {saving ? 'A guardar…' : 'Guardar alterações'}
        </button>
      </div>
    </form>
  );
}

export function ContactsView({
  me,
  onOpenProfile,
  onStartMessage,
  onToast,
}: {
  me: AuthUserDTO;
  onOpenProfile: (username: string) => void;
  onStartMessage: (userId: string) => void;
  onToast: (message: string, tone: 'success' | 'error' | 'info') => void;
}) {
  const [users, setUsers] = useState<PublicUserDTO[]>([]);
  const [tab, setTab] = useState<'all' | 'requests' | 'connections'>('all');

  const load = async () => {
    const res = await api.get<{ users: PublicUserDTO[] }>('/api/users');
    setUsers(res.users.filter((u) => u.id !== me.id));
  };

  useEffect(() => {
    load().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.id]);

  const filtered = users.filter((u) => {
    if (tab === 'requests') return u.hasPendingRequestIn;
    if (tab === 'connections') return u.isConnected;
    return true;
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Contactos e seguidores</h1>
        <p className="text-sm text-[#4B4778] dark:text-[#B2AEE6]">
          Gira seguidores, pedidos de ligação e conversas diretas.
        </p>
      </div>

      <div className="inline-flex p-1 rounded-lg bg-[#E0E4FC] dark:bg-[#1C1758] text-xs font-medium">
        <button type="button" onClick={() => setTab('all')} className={`px-3 py-1.5 rounded-md min-h-[36px] ${tab === 'all' ? 'bg-white dark:bg-[#080720] shadow-xs' : ''}`}>
          Descobrir ({users.length})
        </button>
        <button type="button" onClick={() => setTab('connections')} className={`px-3 py-1.5 rounded-md min-h-[36px] ${tab === 'connections' ? 'bg-white dark:bg-[#080720] shadow-xs' : ''}`}>
          Ligações ({users.filter((u) => u.isConnected).length})
        </button>
        <button type="button" onClick={() => setTab('requests')} className={`px-3 py-1.5 rounded-md min-h-[36px] ${tab === 'requests' ? 'bg-white dark:bg-[#080720] shadow-xs' : ''}`}>
          Pedidos ({users.filter((u) => u.hasPendingRequestIn).length})
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((u) => (
          <div key={u.id} className="rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] p-4 flex items-center justify-between gap-3">
            <button type="button" onClick={() => onOpenProfile(u.username)} className="flex items-center gap-3 text-left min-w-0">
              <Avatar name={u.displayName} src={u.avatarUrl} color={u.avatarColor} online={u.isOnline} size="md" />
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{u.displayName}</p>
                <p className="text-xs text-[#4B4778] dark:text-[#686399] truncate">
                  @{u.username} {u.location ? `· ${u.location}` : ''}
                </p>
              </div>
            </button>
            <div className="flex items-center gap-1.5 shrink-0">
              {u.hasPendingRequestIn ? (
                <button
                  type="button"
                  onClick={async () => {
                    await api.post(`/api/users/${u.id}/connect`, { action: 'accept' });
                    onToast(`Ligação aceite com ${u.displayName}.`, 'success');
                    load();
                  }}
                  className="rounded-lg bg-[#5B18F5] text-white px-3 py-1.5 text-xs font-semibold min-h-[36px]"
                >
                  Aceitar
                </button>
              ) : !u.isConnected ? (
                <button
                  type="button"
                  onClick={async () => {
                    await api.post(`/api/users/${u.id}/connect`);
                    onToast('Pedido de ligação enviado.', 'info');
                    load();
                  }}
                  className="rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] px-3 py-1.5 text-xs font-medium min-h-[36px]"
                >
                  {u.hasPendingRequestOut ? 'Pendente' : 'Ligar'}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => onStartMessage(u.id)}
                aria-label={`Enviar mensagem a ${u.displayName}`}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-[#B9C0F0] dark:border-[#4638A3]"
              >
                <MessageSquare className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
