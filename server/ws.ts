import type http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { hashToken } from './crypto.ts';
import { store } from './store.ts';

interface AuthenticatedClient {
  ws: WebSocket;
  userId: string;
  sessionId: string;
  isAlive: boolean;
}

class RealtimeHub {
  private wss: WebSocketServer | null = null;
  private clients = new Set<AuthenticatedClient>();

  attach(server: http.Server): void {
    this.wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });

    this.wss.on('connection', (ws, req) => {
      let client: AuthenticatedClient | null = null;

      // Authenticate via query token or first message { type: 'auth', token }
      const url = new URL(req.url || '/ws', 'http://localhost');
      const queryToken = url.searchParams.get('token');
      if (queryToken) {
        client = this.registerClient(ws, queryToken);
      }

      ws.on('pong', () => {
        if (client) client.isAlive = true;
      });

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
          if (msg.type === 'auth' && typeof msg.token === 'string') {
            if (client) return;
            client = this.registerClient(ws, msg.token);
            return;
          }
          if (!client) {
            ws.send(JSON.stringify({ type: 'error', message: 'Sessão não autenticada.' }));
            return;
          }

          if (msg.type === 'typing:update' && typeof msg.conversationId === 'string') {
            const conv = store.data.conversations.find((c) => c.id === msg.conversationId);
            if (!conv || !conv.participantIds.includes(client.userId)) return;
            const user = store.data.users.find((u) => u.id === client!.userId);
            this.broadcastToUsers(
              conv.participantIds.filter((id) => id !== client!.userId),
              {
                type: 'typing:update',
                conversationId: conv.id,
                userId: client.userId,
                displayName: user?.displayName || 'Utilizador',
                isTyping: Boolean(msg.isTyping),
              }
            );
          }

          if (msg.type === 'ping') {
            ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
          }
        } catch {
          // Ignore malformed payloads
        }
      });

      ws.on('close', () => {
        if (client) {
          this.clients.delete(client);
          this.broadcastPresence();
        }
      });

      ws.on('error', () => {
        if (client) {
          this.clients.delete(client);
        }
      });
    });

    const interval = setInterval(() => {
      for (const client of this.clients) {
        if (!client.isAlive) {
          client.ws.terminate();
          this.clients.delete(client);
          continue;
        }
        client.isAlive = false;
        client.ws.ping();
      }
    }, 30_000);

    this.wss.on('close', () => clearInterval(interval));
  }

  private registerClient(ws: WebSocket, token: string): AuthenticatedClient | null {
    const tokenHash = hashToken(token);
    const session = store.data.sessions.find((s) => s.tokenHash === tokenHash);
    if (!session) {
      ws.send(JSON.stringify({ type: 'auth:error', message: 'Token inválido ou expirado.' }));
      ws.close(4001, 'Unauthorized');
      return null;
    }

    const user = store.data.users.find((u) => u.id === session.userId);
    if (!user || user.isSuspended || user.isDeactivated) {
      ws.close(4003, 'Forbidden');
      return null;
    }

    const client: AuthenticatedClient = {
      ws,
      userId: user.id,
      sessionId: session.id,
      isAlive: true,
    };
    this.clients.add(client);

    ws.send(
      JSON.stringify({
        type: 'auth:ok',
        userId: user.id,
        onlineUserIds: Array.from(this.getVisibleOnlineUsers()),
      })
    );
    this.broadcastPresence();
    return client;
  }

  getOnlineUserIds(): Set<string> {
    const set = new Set<string>();
    for (const c of this.clients) {
      set.add(c.userId);
    }
    return set;
  }

  getVisibleOnlineUsers(): Set<string> {
    const visible = new Set<string>();
    for (const id of this.getOnlineUserIds()) {
      const user = store.data.users.find((u) => u.id === id);
      if (user && user.privacy.showOnlineStatus) {
        visible.add(id);
      }
    }
    return visible;
  }

  private broadcastPresence(): void {
    const online = Array.from(this.getVisibleOnlineUsers());
    const payload = JSON.stringify({ type: 'presence:update', onlineUserIds: online });
    for (const c of this.clients) {
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(payload);
      }
    }
  }

  broadcastToUsers(userIds: string[], event: Record<string, unknown>): void {
    const targets = new Set(userIds);
    const payload = JSON.stringify(event);
    for (const c of this.clients) {
      if (targets.has(c.userId) && c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(payload);
      }
    }
  }

  disconnectSession(sessionId: string): void {
    for (const c of this.clients) {
      if (c.sessionId === sessionId) {
        c.ws.close(4001, 'Session revoked');
        this.clients.delete(c);
      }
    }
    this.broadcastPresence();
  }
}

export const realtimeHub = new RealtimeHub();
