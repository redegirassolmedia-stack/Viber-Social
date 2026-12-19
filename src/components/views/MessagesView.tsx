import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  BellOff,
  Check,
  CheckCheck,
  Copy,
  FileText,
  Flag,
  Forward,
  LogOut,
  Mic,
  Paperclip,
  Pin,
  Plus,
  Reply,
  Search,
  Send,
  Settings2,
  Square,
  Trash2,
  Edit3,
  Users,
  X,
} from 'lucide-react';
import { api, fileToBase64 } from '../../lib/api.ts';
import type {
  AuthUserDTO,
  ConversationDTO,
  MediaAttachmentDTO,
  MessageDTO,
  PublicUserDTO,
} from '../../lib/types.ts';
import { formatBytes, formatDuration, formatTimeClock } from '../../lib/format.ts';
import { Avatar } from '../ui/Avatar.tsx';
import { Modal } from '../ui/Modal.tsx';
import type { ReportTarget } from '../modals/ReportModal.tsx';

interface MessagesViewProps {
  me: AuthUserDTO;
  initialConversationId?: string;
  incomingEvent: (Record<string, unknown> & { type: string }) | null;
  wsConnected: boolean;
  onSendTyping: (conversationId: string, isTyping: boolean) => void;
  onReport: (target: ReportTarget) => void;
  onToast: (message: string, tone: 'success' | 'error' | 'info') => void;
}

export function MessagesView({
  me,
  initialConversationId,
  incomingEvent,
  wsConnected,
  onSendTyping,
  onReport,
  onToast,
}: MessagesViewProps) {
  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [activeId, setActiveId] = useState<string>(initialConversationId || '');
  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [users, setUsers] = useState<PublicUserDTO[]>([]);
  const [listFilter, setListFilter] = useState<'active' | 'groups' | 'archived'>('active');
  const [inChatSearch, setInChatSearch] = useState('');
  const [showSearch, setShowSearch] = useState(false);

  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<MessageDTO | null>(null);
  const [editingMsg, setEditingMsg] = useState<MessageDTO | null>(null);
  const [forwardMsg, setForwardMsg] = useState<MessageDTO | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<MediaAttachmentDTO[]>([]);
  const [typingLabel, setTypingLabel] = useState('');
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | undefined>(undefined);
  const typingTimeoutRef = useRef<number | undefined>(undefined);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Modals
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newChatType, setNewChatType] = useState<'direct' | 'group'>('direct');
  const [selectedPeers, setSelectedPeers] = useState<string[]>([]);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [groupInfoOpen, setGroupInfoOpen] = useState(false);

  const loadConversations = useCallback(async () => {
    try {
      const res = await api.get<{ conversations: ConversationDTO[] }>('/api/conversations');
      setConversations(res.conversations);
      if (!activeId && !initialConversationId && res.conversations.length > 0 && window.innerWidth >= 768) {
        setActiveId(res.conversations[0].id);
      }
    } catch {
      onToast('Erro ao carregar conversas.', 'error');
    }
  }, [activeId, initialConversationId, onToast]);

  const loadMessages = useCallback(async (convId: string, q = '') => {
    if (!convId) return;
    try {
      const url = q
        ? `/api/conversations/${convId}/messages?q=${encodeURIComponent(q)}`
        : `/api/conversations/${convId}/messages`;
      const res = await api.get<{ messages: MessageDTO[] }>(url);
      setMessages(res.messages);
      await api.post(`/api/conversations/${convId}/read`).catch(() => {});
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao carregar mensagens.', 'error');
    }
  }, [onToast]);

  useEffect(() => {
    loadConversations();
    api.get<{ users: PublicUserDTO[] }>('/api/users').then((r) => setUsers(r.users.filter((u) => u.id !== me.id))).catch(() => {});
  }, [loadConversations, me.id]);

  useEffect(() => {
    if (initialConversationId) setActiveId(initialConversationId);
  }, [initialConversationId]);

  useEffect(() => {
    if (activeId) {
      loadMessages(activeId, inChatSearch);
      setTypingLabel('');
    }
  }, [activeId, inChatSearch, loadMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeId]);

  // Handle real-time WebSocket events (idempotent!)
  useEffect(() => {
    if (!incomingEvent) return;
    const ev = incomingEvent;
    if (ev.type === 'message:created' && ev.message) {
      const incoming = ev.message as MessageDTO;
      const cid = String(ev.conversationId || incoming.conversationId);
      if (cid === activeId) {
        setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
        api.post(`/api/conversations/${cid}/read`).catch(() => {});
      }
      setConversations((prev) =>
        prev
          .map((c) =>
            c.id === cid
              ? {
                  ...c,
                  lastMessage: {
                    id: incoming.id,
                    senderId: incoming.senderId,
                    content: incoming.content,
                    mediaCount: incoming.media.length,
                    createdAt: incoming.createdAt,
                  },
                  lastMessageAt: incoming.createdAt,
                  unreadCount: cid === activeId ? 0 : c.unreadCount + (incoming.senderId === me.id ? 0 : 1),
                }
              : c
          )
          .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
      );
    } else if (ev.type === 'message:updated' && ev.message) {
      const updated = ev.message as MessageDTO;
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m)));
    } else if (ev.type === 'message:deleted' && ev.messageId) {
      const id = String(ev.messageId);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === id ? { ...m, isDeleted: true, content: 'Mensagem eliminada.', media: [] } : m
        )
      );
    } else if (ev.type === 'message:reaction' && ev.messageId && ev.reactions) {
      const id = String(ev.messageId);
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, reactions: ev.reactions as Record<string, string[]> } : m))
      );
    } else if (ev.type === 'message:read' && ev.conversationId === activeId && ev.userId !== me.id) {
      setMessages((prev) =>
        prev.map((m) => (m.senderId === me.id ? { ...m, status: 'read' } : m))
      );
    } else if (ev.type === 'typing:update' && ev.conversationId === activeId && ev.userId !== me.id) {
      setTypingLabel(ev.isTyping ? `${String(ev.displayName || 'Alguém')} está a escrever…` : '');
    }
  }, [incomingEvent, activeId, me.id]);

  const activeConv = conversations.find((c) => c.id === activeId);
  const pinnedMsgs = messages.filter((m) => m.isPinned && !m.isDeleted);

  const filteredConversations = conversations.filter((c) => {
    if (listFilter === 'archived') return c.isArchived;
    if (c.isArchived) return false;
    if (listFilter === 'groups') return c.type === 'group';
    return true;
  });

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (!activeId) return;
    onSendTyping(activeId, val.length > 0);
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => onSendTyping(activeId, false), 1800);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId) return;
    if (editingMsg) {
      try {
        await api.patch(`/api/messages/${editingMsg.id}`, { content: draft });
        setEditingMsg(null);
        setDraft('');
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Erro ao editar mensagem.', 'error');
      }
      return;
    }

    if (!draft.trim() && pendingAttachments.length === 0) return;
    try {
      const res = await api.post<{ message: MessageDTO }>(`/api/conversations/${activeId}/messages`, {
        content: draft,
        media: pendingAttachments,
        replyToId: replyTo?.id,
      });
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setDraft('');
      setPendingAttachments([]);
      setReplyTo(null);
      onSendTyping(activeId, false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao enviar mensagem.', 'error');
    }
  };

  const handleAttachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const b64 = await fileToBase64(file);
      const res = await api.post<{ attachment: MediaAttachmentDTO }>('/api/uploads', {
        dataBase64: b64,
        mimeType: file.type,
        originalName: file.name,
      });
      setPendingAttachments((prev) => [...prev, res.attachment].slice(0, 4));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ficheiro rejeitado.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const startVoiceRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      onToast('Este navegador não suporta gravação de voz.', 'info');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const file = new File([blob], `voz-${Date.now()}.webm`, { type: 'audio/webm' });
        try {
          const b64 = await fileToBase64(file);
          const res = await api.post<{ attachment: MediaAttachmentDTO }>('/api/uploads', {
            dataBase64: b64,
            mimeType: 'audio/webm',
            originalName: file.name,
            durationSec: recordSec || 1,
          });
          setPendingAttachments((prev) => [...prev, res.attachment]);
          onToast('Mensagem de voz pronta a enviar.', 'success');
        } catch (err) {
          onToast(err instanceof Error ? err.message : 'Erro ao guardar áudio.', 'error');
        }
        setRecordSec(0);
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
      setRecordSec(0);
      timerRef.current = window.setInterval(() => setRecordSec((s) => s + 1), 1000);
    } catch {
      onToast('Permissão de microfone negada. Ative-a nas definições do navegador para gravar voz.', 'info');
    }
  };

  const stopVoiceRecording = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    recorderRef.current?.stop();
    setRecording(false);
  };

  const handleCreateConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPeers.length) return;
    try {
      const res = await api.post<{ conversation: ConversationDTO }>('/api/conversations', {
        type: newChatType,
        participantIds: selectedPeers,
        name: newChatType === 'group' ? groupName : undefined,
        description: newChatType === 'group' ? groupDesc : undefined,
        requireApproval: newChatType === 'group',
      });
      setNewChatOpen(false);
      setSelectedPeers([]);
      setGroupName('');
      setGroupDesc('');
      await loadConversations();
      setActiveId(res.conversation.id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao criar conversa.', 'error');
    }
  };

  return (
    <div className="h-[calc(100vh-8.5rem)] md:h-[calc(100vh-5rem)] rounded-xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] overflow-hidden grid grid-cols-1 md:grid-cols-12">
      {/* Left Conversation List */}
      <div
        className={`md:col-span-4 border-r border-[#D4D8F7] dark:border-[#312875] flex flex-col min-h-0 ${
          activeId ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="p-4 border-b border-[#D4D8F7] dark:border-[#312875] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1 className="font-display font-bold text-lg">Mensagens</h1>
              <p className="text-[11px] text-[#4B4778] dark:text-[#686399]">
                {wsConnected ? 'Tempo real ligado' : 'A sincronizar ligação…'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setNewChatOpen(true)}
              aria-label="Nova conversa ou grupo"
              className="inline-flex items-center gap-1.5 rounded-lg vs-btn-primary px-3 py-2 text-xs font-semibold min-h-[38px]"
            >
              <Plus className="h-4 w-4" />
              Nova
            </button>
          </div>

          <div className="grid grid-cols-3 p-1 rounded-lg bg-[#E8ECFF] dark:bg-[#0B092A] text-xs font-medium">
            {(['active', 'groups', 'archived'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setListFilter(tab)}
                className={`py-1.5 rounded-md transition-colors ${
                  listFilter === tab
                    ? 'bg-white dark:bg-[#1F1A61] text-[#120E3A] dark:text-white shadow-xs'
                    : 'text-[#4B4778] dark:text-[#686399]'
                }`}
              >
                {tab === 'active' ? 'Ativas' : tab === 'groups' ? 'Grupos' : 'Arquivo'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#E0E4FC] dark:divide-[#241C6E]">
          {filteredConversations.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#4B4778] dark:text-[#686399]">
              Sem conversas nesta secção.
            </div>
          ) : (
            filteredConversations.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveId(c.id)}
                className={`w-full p-3.5 flex items-start gap-3 text-left transition-colors hover:bg-[#F0F2FF] dark:hover:bg-[#1E195E] ${
                  activeId === c.id ? 'bg-[#EAE6FF] dark:bg-[#241C6E]' : ''
                }`}
              >
                <Avatar
                  name={c.displayTitle}
                  src={c.displayAvatar}
                  color={c.displayColor}
                  online={c.peerOnline}
                  size="md"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold truncate">{c.displayTitle}</span>
                    {c.lastMessage && (
                      <span className="text-[11px] text-[#4B4778] dark:text-[#686399] tabular-nums shrink-0">
                        {formatTimeClock(c.lastMessage.createdAt)}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <span className="text-xs text-[#4B4778] dark:text-[#686399] truncate">
                      {c.lastMessage
                        ? c.lastMessage.content || `${c.lastMessage.mediaCount} anexo(s)`
                        : 'Sem mensagens ainda'}
                    </span>
                    {c.unreadCount > 0 && (
                      <span className="rounded-full vs-badge-alert text-[10px] font-bold px-2 py-0.5 tabular-nums shrink-0">
                        {c.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Right Chat Stream */}
      <div className={`md:col-span-8 flex flex-col min-h-0 ${!activeId ? 'hidden md:flex' : 'flex'}`}>
        {!activeConv ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <Users className="h-8 w-8 text-[#5B18F5] dark:text-[#38BDF8] mb-3" />
            <p className="font-display font-semibold text-lg">Selecione uma conversa</p>
            <p className="mt-1 text-sm text-[#4B4778] dark:text-[#686399] max-w-sm">
              As mensagens usam WebSockets autenticados no servidor. Nota de MVP: a encriptação ponta a ponta será adicionada numa fase futura com protocolos auditados.
            </p>
          </div>
        ) : (
          <>
            {/* Conversation Header */}
            <div className="px-4 py-3 border-b border-[#D4D8F7] dark:border-[#312875] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveId('')}
                  aria-label="Voltar às conversas"
                  className="md:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E]"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <Avatar
                  name={activeConv.displayTitle}
                  src={activeConv.displayAvatar}
                  color={activeConv.displayColor}
                  online={activeConv.peerOnline}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="font-display font-semibold text-sm truncate">{activeConv.displayTitle}</p>
                  <p className="text-xs text-[#4B4778] dark:text-[#686399] truncate">
                    {typingLabel ||
                      (activeConv.type === 'group'
                        ? `${activeConv.participants.length} participantes`
                        : activeConv.peerOnline
                          ? 'Online'
                          : 'Conversa individual')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowSearch((v) => !v)}
                  aria-label="Pesquisar na conversa"
                  className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E] text-[#4B4778] dark:text-[#B2AEE6]"
                >
                  <Search className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await api.post<{ muted: boolean }>(`/api/conversations/${activeConv.id}/mute`);
                    setConversations((prev) =>
                      prev.map((c) => (c.id === activeConv.id ? { ...c, isMuted: res.muted } : c))
                    );
                    onToast(res.muted ? 'Notificações silenciadas.' : 'Notificações reativadas.', 'info');
                  }}
                  aria-label="Silenciar conversa"
                  className={`min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E] ${
                    activeConv.isMuted ? 'text-[#5B18F5] dark:text-[#38BDF8]' : 'text-[#4B4778] dark:text-[#B2AEE6]'
                  }`}
                >
                  <BellOff className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await api.post<{ archived: boolean }>(`/api/conversations/${activeConv.id}/archive`);
                    setConversations((prev) =>
                      prev.map((c) => (c.id === activeConv.id ? { ...c, isArchived: res.archived } : c))
                    );
                    onToast(res.archived ? 'Conversa arquivada.' : 'Removida do arquivo.', 'info');
                  }}
                  aria-label="Arquivar conversa"
                  className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E] text-[#4B4778] dark:text-[#B2AEE6]"
                >
                  <Archive className="h-4 w-4" />
                </button>
                {activeConv.type === 'group' && (
                  <button
                    type="button"
                    onClick={() => setGroupInfoOpen(true)}
                    aria-label="Gerir grupo"
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E] text-[#4B4778] dark:text-[#B2AEE6]"
                  >
                    <Settings2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {showSearch && (
              <div className="px-4 py-2 border-b border-[#D4D8F7] dark:border-[#312875] flex items-center gap-2 bg-[#F0F2FF] dark:bg-[#0B092A]">
                <input
                  type="search"
                  value={inChatSearch}
                  onChange={(e) => setInChatSearch(e.target.value)}
                  placeholder="Procurar texto nesta conversa…"
                  className="flex-1 bg-transparent text-sm outline-none"
                />
                {inChatSearch && (
                  <button type="button" onClick={() => setInChatSearch('')} className="text-xs text-[#5B18F5]">
                    Limpar
                  </button>
                )}
              </div>
            )}

            {pinnedMsgs.length > 0 && (
              <div className="px-4 py-2 border-b border-[#D4D8F7] dark:border-[#312875] bg-violet-50/60 dark:bg-violet-950/30 flex items-center gap-2 text-xs text-[#5B18F5] dark:text-[#38BDF8]">
                <Pin className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Fixada: {pinnedMsgs[pinnedMsgs.length - 1].content}</span>
              </div>
            )}

            {/* Message Feed */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F0F2FF] dark:bg-[#0B092A]">
              {messages.map((m) => {
                const mine = m.senderId === me.id;
                const replyRef = m.replyToId ? messages.find((x) => x.id === m.replyToId) : undefined;
                return (
                  <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`group max-w-[85%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                        mine
                          ? 'vs-msg-bubble-out'
                          : 'bg-white dark:bg-[#1C1758] text-[#120E3A] dark:text-[#F4F3FF] border border-[#D4D8F7] dark:border-[#372C82]'
                      }`}
                    >
                      {activeConv.type === 'group' && !mine && (
                        <p className="text-[11px] font-semibold text-[#5B18F5] dark:text-[#38BDF8] mb-0.5">
                          {m.sender?.displayName || 'Membro'}
                        </p>
                      )}
                      {replyRef && (
                        <div className={`mb-1.5 rounded-lg px-2.5 py-1 text-xs ${mine ? 'bg-black/15' : 'bg-[#E8ECFF] dark:bg-[#0B092A]'}`}>
                          <span className="opacity-80 line-clamp-1">{replyRef.content}</span>
                        </div>
                      )}
                      {m.forwardedFromId && (
                        <p className="text-[10px] italic opacity-80 mb-0.5">Reencaminhada</p>
                      )}
                      <p className={`whitespace-pre-wrap break-words ${m.isDeleted ? 'italic opacity-75' : ''}`}>
                        {m.content}
                      </p>

                      {m.media.length > 0 && (
                        <div className="mt-2 space-y-2">
                          {m.media.map((att) =>
                            att.type === 'image' ? (
                              <img
                                key={att.id}
                                src={att.url}
                                alt={att.name}
                                className="rounded-lg max-h-60 object-cover"
                              />
                            ) : att.type === 'voice' ? (
                              <div key={att.id} className="rounded-lg bg-black/10 p-2 space-y-1">
                                <p className="text-[11px] font-medium">
                                  Mensagem de voz · {formatDuration(att.durationSec)}
                                </p>
                                <audio controls src={att.url} className="h-8 max-w-full" />
                              </div>
                            ) : (
                              <a
                                key={att.id}
                                href={att.url}
                                download={att.name}
                                className="flex items-center gap-2 rounded-lg bg-black/10 px-3 py-2 text-xs hover:underline"
                              >
                                <FileText className="h-4 w-4 shrink-0" />
                                <span className="truncate">{att.name}</span>
                                <span className="opacity-75 shrink-0">{formatBytes(att.sizeBytes)}</span>
                              </a>
                            )
                          )}
                        </div>
                      )}

                      <div className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] tabular-nums ${mine ? 'text-white/80' : 'text-[#4B4778] dark:text-[#686399]'}`}>
                        {m.isPinned && <Pin className="h-2.5 w-2.5" />}
                        {m.isEdited && <span>editada</span>}
                        <span>{formatTimeClock(m.createdAt)}</span>
                        {mine && me.privacy.readReceipts && (
                          m.status === 'read' ? <CheckCheck className="h-3 w-3" /> : <Check className="h-3 w-3" />
                        )}
                      </div>
                    </div>

                    {/* Message Reactions & Actions */}
                    {!m.isDeleted && (
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#4B4778] dark:text-[#686399] px-1">
                        {Object.entries(m.reactions).map(
                          ([emoji, uids]) =>
                            uids.length > 0 && (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => api.post(`/api/messages/${m.id}/react`, { emoji })}
                                className="font-medium text-[#5B18F5] dark:text-[#38BDF8] tabular-nums"
                              >
                                {emoji} · {uids.length}
                              </button>
                            )
                        )}
                        <button type="button" onClick={() => setReplyTo(m)} className="hover:text-[#120E3A] dark:hover:text-white inline-flex items-center gap-0.5">
                          <Reply className="h-3 w-3" /> Responder
                        </button>
                        <button type="button" onClick={() => api.post(`/api/messages/${m.id}/pin`)} className="hover:text-[#120E3A] dark:hover:text-white inline-flex items-center gap-0.5">
                          <Pin className="h-3 w-3" /> Fixar
                        </button>
                        <button type="button" onClick={() => setForwardMsg(m)} className="hover:text-[#120E3A] dark:hover:text-white inline-flex items-center gap-0.5">
                          <Forward className="h-3 w-3" /> Reencaminhar
                        </button>
                        <button
                          type="button"
                          onClick={() => api.post(`/api/messages/${m.id}/react`, { emoji: 'gosto' })}
                          className="hover:text-[#5B18F5]"
                        >
                          Gosto
                        </button>
                        {mine ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMsg(m);
                                setDraft(m.content);
                              }}
                              className="hover:text-[#120E3A] dark:hover:text-white inline-flex items-center gap-0.5"
                            >
                              <Edit3 className="h-3 w-3" /> Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => api.delete(`/api/messages/${m.id}`)}
                              className="hover:text-red-600 inline-flex items-center gap-0.5"
                            >
                              <Trash2 className="h-3 w-3" /> Eliminar
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onReport({
                                targetType: 'message',
                                targetId: m.id,
                                targetSummary: `Mensagem em ${activeConv.displayTitle}`,
                              })
                            }
                            className="hover:text-red-600 inline-flex items-center gap-0.5"
                          >
                            <Flag className="h-3 w-3" /> Denunciar
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={endRef} />
            </div>

            {/* Composer */}
            <form onSubmit={handleSend} className="p-3 border-t border-[#D4D8F7] dark:border-[#312875] bg-white dark:bg-[#130F42] space-y-2">
              {(replyTo || editingMsg) && (
                <div className="flex items-center justify-between rounded-lg bg-[#F0F2FF] dark:bg-[#0B092A] px-3 py-1.5 text-xs">
                  <span className="truncate">
                    {editingMsg ? `A editar: ${editingMsg.content}` : `A responder a: ${replyTo?.content}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTo(null);
                      setEditingMsg(null);
                      setDraft('');
                    }}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {pendingAttachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {pendingAttachments.map((att) => (
                    <span
                      key={att.id}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#E8ECFF] dark:bg-[#241C6E] px-2.5 py-1 text-xs"
                    >
                      {att.name}
                      <button
                        type="button"
                        onClick={() => setPendingAttachments((p) => p.filter((x) => x.id !== att.id))}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*,application/pdf,text/plain,audio/*"
                  onChange={handleAttachFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  aria-label="Anexar imagem ou documento"
                  className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-lg hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E] text-[#4B4778] dark:text-[#B2AEE6]"
                >
                  <Paperclip className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={recording ? stopVoiceRecording : startVoiceRecording}
                  aria-label={recording ? 'Terminar gravação de voz' : 'Gravar mensagem de voz'}
                  className={`min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-lg ${
                    recording
                      ? 'bg-red-600 text-white'
                      : 'hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E] text-[#4B4778] dark:text-[#B2AEE6]'
                  }`}
                >
                  {recording ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-5 w-5" />}
                </button>
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => handleDraftChange(e.target.value)}
                  placeholder={recording ? `A gravar voz… ${recordSec}s` : 'Escreva uma mensagem…'}
                  className="flex-1 rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-[#F0F2FF] dark:bg-[#0B092A] px-3.5 py-2.5 text-sm min-h-[42px] outline-none focus:border-[#5B18F5]"
                />
                <button
                  type="submit"
                  aria-label="Enviar mensagem"
                  className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-lg vs-btn-primary"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </form>
          </>
        )}
      </div>

      {/* New Chat / Group Modal */}
      <Modal open={newChatOpen} onClose={() => setNewChatOpen(false)} title="Nova conversa" maxWidth="max-w-md">
        <form onSubmit={handleCreateConversation} className="space-y-4">
          <div className="grid grid-cols-2 p-1 rounded-lg bg-[#E8ECFF] dark:bg-[#0B092A] text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setNewChatType('direct');
                setSelectedPeers((p) => p.slice(0, 1));
              }}
              className={`py-2 rounded-md ${newChatType === 'direct' ? 'bg-white dark:bg-[#1F1A61] shadow-xs' : ''}`}
            >
              Individual
            </button>
            <button
              type="button"
              onClick={() => setNewChatType('group')}
              className={`py-2 rounded-md ${newChatType === 'group' ? 'bg-white dark:bg-[#1F1A61] shadow-xs' : ''}`}
            >
              Grupo
            </button>
          </div>

          {newChatType === 'group' && (
            <>
              <input
                type="text"
                required
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Nome do grupo"
                className="w-full rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#0B092A] px-3 py-2.5 text-sm min-h-[44px]"
              />
              <input
                type="text"
                value={groupDesc}
                onChange={(e) => setGroupDesc(e.target.value)}
                placeholder="Descrição opcional do grupo"
                className="w-full rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#0B092A] px-3 py-2.5 text-sm min-h-[44px]"
              />
            </>
          )}

          <div className="max-h-52 overflow-y-auto divide-y divide-[#E0E4FC] dark:divide-[#241C6E] border border-[#D4D8F7] dark:border-[#312875] rounded-lg">
            {users.map((u) => {
              const checked = selectedPeers.includes(u.id);
              return (
                <label key={u.id} className="flex items-center gap-3 p-3 cursor-pointer hover:bg-[#F0F2FF] dark:hover:bg-[#1E195E]">
                  <input
                    type={newChatType === 'direct' ? 'radio' : 'checkbox'}
                    checked={checked}
                    onChange={() => {
                      if (newChatType === 'direct') {
                        setSelectedPeers([u.id]);
                      } else {
                        setSelectedPeers((prev) =>
                          prev.includes(u.id) ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                        );
                      }
                    }}
                    className="h-4 w-4 accent-[#5B18F5]"
                  />
                  <Avatar name={u.displayName} src={u.avatarUrl} color={u.avatarColor} size="xs" />
                  <span className="text-sm font-medium">{u.displayName}</span>
                </label>
              );
            })}
          </div>

          <button
            type="submit"
            disabled={!selectedPeers.length}
            className="w-full rounded-lg bg-[#5B18F5] hover:bg-[#4A12CC] dark:bg-[#6A1BFF] dark:text-[#FFFFFF] text-white py-2.5 text-sm font-semibold min-h-[44px] disabled:opacity-50"
          >
            Criar conversa
          </button>
        </form>
      </Modal>

      {/* Forward Message Modal */}
      <Modal open={Boolean(forwardMsg)} onClose={() => setForwardMsg(null)} title="Reencaminhar mensagem" maxWidth="max-w-sm">
        <div className="space-y-2">
          {conversations.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={async () => {
                if (!forwardMsg) return;
                await api.post(`/api/messages/${forwardMsg.id}/forward`, {
                  targetConversationId: c.id,
                });
                onToast(`Reencaminhada para ${c.displayTitle}.`, 'success');
                setForwardMsg(null);
              }}
              className="w-full flex items-center gap-3 p-3 rounded-lg hover:bg-[#F0F2FF] dark:hover:bg-[#241C6E] text-left"
            >
              <Avatar name={c.displayTitle} src={c.displayAvatar} color={c.displayColor} size="sm" />
              <span className="text-sm font-medium truncate">{c.displayTitle}</span>
            </button>
          ))}
        </div>
      </Modal>

      {/* Group Settings Modal */}
      {activeConv && activeConv.type === 'group' && (
        <Modal open={groupInfoOpen} onClose={() => setGroupInfoOpen(false)} title={`Gerir grupo: ${activeConv.name}`} maxWidth="max-w-md">
          <div className="space-y-4 text-sm">
            <p className="text-[#4B4778] dark:text-[#B2AEE6]">{activeConv.description || 'Sem descrição.'}</p>

            <div className="flex items-center justify-between rounded-lg bg-[#F0F2FF] dark:bg-[#0B092A] p-3 border border-[#D4D8F7] dark:border-[#312875]">
              <span className="text-xs">
                Código de convite: <strong className="font-mono">{activeConv.inviteCode}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(activeConv.inviteCode);
                  onToast('Código de convite copiado.', 'success');
                }}
                className="inline-flex items-center gap-1 text-xs text-[#5B18F5] dark:text-[#38BDF8] font-medium"
              >
                <Copy className="h-3.5 w-3.5" /> Copiar
              </button>
            </div>

            <div>
              <h3 className="font-semibold text-xs text-[#4B4778] dark:text-[#686399] mb-2">
                Participantes ({activeConv.participants.length})
              </h3>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {activeConv.participants.map((p) => (
                  <div key={p.id} className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Avatar name={p.displayName} src={p.avatarUrl} color={p.avatarColor} size="xs" />
                      <span>{p.displayName}</span>
                    </div>
                    <span className="text-xs text-[#4B4778] dark:text-[#686399]">
                      {activeConv.adminIds.includes(p.id)
                        ? 'Admin'
                        : activeConv.moderatorIds.includes(p.id)
                          ? 'Moderador'
                          : 'Membro'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {activeConv.pendingMemberIds.length > 0 && activeConv.adminIds.includes(me.id) && (
              <div>
                <h3 className="font-semibold text-xs text-[#4B4778] dark:text-[#686399] mb-2">
                  Pedidos pendentes ({activeConv.pendingMemberIds.length})
                </h3>
                <div className="space-y-2">
                  {activeConv.pendingMemberIds.map((pid) => (
                    <div key={pid} className="flex items-center justify-between">
                      <span className="text-xs font-mono">{pid}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.post(`/api/conversations/${activeConv.id}/approve/${pid}`, { approve: true });
                          await loadConversations();
                          onToast('Membro aprovado.', 'success');
                        }}
                        className="text-xs font-semibold text-[#5B18F5] dark:text-[#38BDF8]"
                      >
                        Aprovar
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeConv.changeLog.length > 0 && (
              <div>
                <h3 className="font-semibold text-xs text-[#4B4778] dark:text-[#686399] mb-2">
                  Histórico administrativo
                </h3>
                <ul className="space-y-1.5 text-xs text-[#4B4778] dark:text-[#686399] max-h-32 overflow-y-auto">
                  {activeConv.changeLog.slice(0, 6).map((l) => (
                    <li key={l.id}>{l.action}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="pt-3 border-t border-[#D4D8F7] dark:border-[#312875] flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setGroupInfoOpen(false);
                  onReport({
                    targetType: 'group',
                    targetId: activeConv.id,
                    targetSummary: `Grupo ${activeConv.name}`,
                  });
                }}
                className="text-xs font-medium text-red-600 hover:underline inline-flex items-center gap-1"
              >
                <Flag className="h-3.5 w-3.5" /> Denunciar grupo
              </button>
              <button
                type="button"
                onClick={async () => {
                  await api.post(`/api/conversations/${activeConv.id}/leave`);
                  setGroupInfoOpen(false);
                  setActiveId('');
                  loadConversations();
                  onToast('Saiu do grupo.', 'info');
                }}
                className="text-xs font-semibold text-red-600 hover:underline inline-flex items-center gap-1"
              >
                <LogOut className="h-3.5 w-3.5" /> Sair do grupo
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
