import { useCallback, useEffect, useState } from 'react';
import { Flag, Lock, MessageSquare, Plus, ShieldCheck, Users } from 'lucide-react';
import { api } from '../../lib/api.ts';
import type { CommunityDTO } from '../../lib/types.ts';
import { Modal } from '../ui/Modal.tsx';
import type { ReportTarget } from '../modals/ReportModal.tsx';

interface CommunitiesViewProps {
  onOpenCommunityFeed: (communityId: string) => void;
  onOpenConversation: (conversationId: string) => void;
  onReport: (target: ReportTarget) => void;
  onToast: (message: string, tone: 'success' | 'error' | 'info') => void;
}

export function CommunitiesView({
  onOpenCommunityFeed,
  onOpenConversation,
  onReport,
  onToast,
}: CommunitiesViewProps) {
  const [communities, setCommunities] = useState<CommunityDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<CommunityDTO | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [requireApproval, setRequireApproval] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ communities: CommunityDTO[] }>('/api/communities');
      setCommunities(res.communities);
    } catch {
      onToast('Erro ao carregar comunidades.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleJoin = async (com: CommunityDTO) => {
    try {
      const res = await api.post<{ status: string }>(`/api/communities/${com.id}/join`);
      if (res.status === 'pending') onToast('Pedido enviado para aprovação da moderação.', 'info');
      else if (res.status === 'joined') onToast(`Juntou-se a ${com.name}.`, 'success');
      else onToast(`Saiu de ${com.name}.`, 'info');
      load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro na operação.', 'error');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/communities', { name, description, visibility, requireApproval });
      setCreateOpen(false);
      setName('');
      setDescription('');
      onToast('Comunidade criada.', 'success');
      load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao criar comunidade.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Comunidades</h1>
          <p className="text-sm text-[#4B4778] dark:text-[#B2AEE6]">
            Espaços temáticos públicos e privados com regras claras e moderação registada.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg vs-btn-primary px-4 py-2.5 text-sm font-semibold self-start min-h-[42px]"
        >
          <Plus className="h-4 w-4" />
          Criar comunidade
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[1, 2].map((i) => (
            <div key={i} className="h-48 rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {communities.map((com) => (
            <article
              key={com.id}
              className="rounded-2xl vs-card-cosmic overflow-hidden flex flex-col"
            >
              {com.coverUrl && (
                <img
                  src={com.coverUrl}
                  alt={com.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-36 object-cover bg-[#E0E4FC] dark:bg-[#241C6E]"
                />
              )}
              <div className="p-5 flex-1 flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display font-semibold text-lg">{com.name}</h2>
                    <p className="text-xs text-[#4B4778] dark:text-[#686399] mt-0.5 tabular-nums inline-flex items-center gap-1.5">
                      {com.visibility === 'private' ? <Lock className="h-3 w-3" /> : <Users className="h-3 w-3" />}
                      {com.visibility === 'private' ? 'Privada' : 'Pública'} · {com.membersCount} membros · {com.postsCount} publicações
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onReport({
                        targetType: 'community',
                        targetId: com.id,
                        targetSummary: `Comunidade ${com.name}`,
                      })
                    }
                    aria-label="Denunciar comunidade"
                    className="p-2 rounded-lg text-[#4B4778] hover:text-red-600 hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E]"
                  >
                    <Flag className="h-4 w-4" />
                  </button>
                </div>

                <p className="mt-3 text-sm text-[#4638A3] dark:text-[#B9C0F0] leading-relaxed flex-1">
                  {com.description}
                </p>

                <div className="mt-4 pt-4 border-t border-[#E0E4FC] dark:border-[#241C6E] flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleJoin(com)}
                    className={`rounded-lg px-4 py-2 text-xs font-semibold min-h-[38px] ${
                      com.isMember
                        ? 'border border-[#B9C0F0] dark:border-[#4638A3] text-[#4B4778] dark:text-[#B2AEE6]'
                        : com.isPending
                          ? 'border border-amber-400 text-amber-700 dark:text-amber-300'
                          : 'bg-[#5B18F5] text-white dark:bg-[#6A1BFF] dark:text-[#FFFFFF]'
                    }`}
                  >
                    {com.isMember ? 'Sair' : com.isPending ? 'Pendente' : com.visibility === 'private' ? 'Pedir acesso' : 'Entrar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenCommunityFeed(com.id)}
                    className="rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] px-3 py-2 text-xs font-medium min-h-[38px] hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E]"
                  >
                    Ver publicações
                  </button>
                  {com.conversationId && (
                    <button
                      type="button"
                      onClick={() => onOpenConversation(com.conversationId!)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] px-3 py-2 text-xs font-medium min-h-[38px] hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E]"
                    >
                      <MessageSquare className="h-3.5 w-3.5" /> Conversa
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelected(com)}
                    className="text-xs font-medium text-[#5B18F5] dark:text-[#38BDF8] hover:underline ml-auto"
                  >
                    Regras {com.isMod && com.pendingCount > 0 ? `(${com.pendingCount})` : ''}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Community Rules & Mod Drawer */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.name || 'Comunidade'}
        maxWidth="max-w-md"
      >
        {selected && (
          <div className="space-y-4 text-sm">
            <div>
              <h3 className="font-semibold mb-2">Regras da comunidade</h3>
              <ol className="list-decimal list-inside space-y-1.5 text-[#4B4778] dark:text-[#B2AEE6]">
                {selected.rules.map((rule, idx) => (
                  <li key={idx}>{rule}</li>
                ))}
              </ol>
            </div>

            {selected.isMod && selected.pendingMembers.length > 0 && (
              <div className="pt-3 border-t border-[#D4D8F7] dark:border-[#312875]">
                <h3 className="font-semibold mb-2 inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-[#5B18F5]" /> Aprovar membros
                </h3>
                <div className="space-y-2">
                  {selected.pendingMembers.map((pm) => (
                    <div key={pm.id} className="flex items-center justify-between">
                      <span>{pm.displayName} (@{pm.username})</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await api.post(`/api/communities/${selected.id}/approve/${pm.id}`, { approve: true });
                            onToast('Membro aprovado.', 'success');
                            setSelected(null);
                            load();
                          }}
                          className="text-xs font-semibold text-[#5B18F5]"
                        >
                          Aprovar
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.post(`/api/communities/${selected.id}/approve/${pm.id}`, { approve: false });
                            onToast('Pedido recusado.', 'info');
                            setSelected(null);
                            load();
                          }}
                          className="text-xs text-red-600"
                        >
                          Recusar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selected.isMod && selected.modLog.length > 0 && (
              <div className="pt-3 border-t border-[#D4D8F7] dark:border-[#312875]">
                <h3 className="font-semibold mb-2">Registo de moderação</h3>
                <ul className="space-y-1 text-xs text-[#4B4778] dark:text-[#686399]">
                  {selected.modLog.map((entry) => (
                    <li key={entry.id}>{entry.action}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Create Community Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Criar nova comunidade" maxWidth="max-w-md">
        <form onSubmit={handleCreate} className="space-y-4">
          <input
            type="text"
            required
            minLength={3}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nome da comunidade"
            className="w-full rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#0B092A] px-3 py-2.5 text-sm min-h-[44px]"
          />
          <textarea
            rows={3}
            required
            minLength={10}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Descreva o tema e objetivo do espaço…"
            className="w-full rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#0B092A] px-3 py-2.5 text-sm"
          />
          <select
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as 'public' | 'private')}
            className="w-full rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#0B092A] px-3 py-2.5 text-sm min-h-[44px]"
          >
            <option value="public">Pública</option>
            <option value="private">Privada (requer aprovação)</option>
          </select>
          <label className="flex items-center gap-2 text-sm text-[#4B4778] dark:text-[#B2AEE6]">
            <input
              type="checkbox"
              checked={requireApproval || visibility === 'private'}
              onChange={(e) => setRequireApproval(e.target.checked)}
              className="h-4 w-4 accent-[#5B18F5]"
            />
            Exigir aprovação manual de novos membros
          </label>
          <button
            type="submit"
            className="w-full rounded-lg bg-[#5B18F5] hover:bg-[#4A12CC] dark:bg-[#6A1BFF] dark:text-[#FFFFFF] text-white py-2.5 text-sm font-semibold min-h-[44px]"
          >
            Criar comunidade
          </button>
        </form>
      </Modal>
    </div>
  );
}
