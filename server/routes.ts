import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import { z } from 'zod';
import {
  buildOtpAuthUri,
  extractHashtags,
  extractMentions,
  generateId,
  generateNumericCode,
  generateToken,
  generateTotpSecret,
  hashPassword,
  hashToken,
  isSafeHttpUrl,
  maskIp,
  safeCompareString,
  sanitizeText,
  verifyPassword,
  verifyTotpCode,
} from './crypto.ts';
import {
  defaultNotificationSettings,
  defaultPrivacySettings,
  store,
} from './store.ts';
import type {
  AudienceType,
  CommentRecord,
  MediaAttachment,
  MessageRecord,
  PostRecord,
  SessionRecord,
  UserRecord,
} from './types.ts';
import {
  getMimeFromFilename,
  resolveSafeUploadPath,
  saveBase64Upload,
} from './uploads.ts';
import { realtimeHub } from './ws.ts';

interface AuthRequest extends Request {
  user?: UserRecord;
  session?: SessionRecord;
}

// Sliding-window in-memory rate limiter
const rateBuckets = new Map<string, number[]>();

function createRateLimiter(options: {
  windowMs: number;
  max: number;
  message: string;
  keyPrefix: string;
}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${options.keyPrefix}:${req.ip || 'unknown'}`;
    const now = Date.now();
    const bucket = (rateBuckets.get(key) || []).filter((ts) => now - ts < options.windowMs);
    if (bucket.length >= options.max) {
      res.status(429).json({ error: options.message });
      return;
    }
    bucket.push(now);
    rateBuckets.set(key, bucket);
    next();
  };
}

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  keyPrefix: 'auth',
  message: 'Demasiadas tentativas. Por favor aguarde alguns minutos antes de tentar novamente.',
});

const apiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 180,
  keyPrefix: 'api',
  message: 'Limite de pedidos atingido. Tente novamente dentro de instantes.',
});

const writeLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 35,
  keyPrefix: 'write',
  message: 'Está a publicar demasiado depressa. Aguarde alguns segundos.',
});

function parseDeviceLabel(userAgent: string): { deviceLabel: string; browser: string } {
  const ua = userAgent || '';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Navegador Web';
  const os = /iPhone|iPad/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Mac OS X/.test(ua)
        ? 'macOS'
        : /Windows/.test(ua)
          ? 'Windows'
          : 'Linux';
  return { deviceLabel: `${browser} em ${os}`, browser };
}

function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length >= 16 ? token : null;
}

function resolveSession(req: AuthRequest): boolean {
  const token = getBearerToken(req);
  if (!token) return false;
  const tokenHash = hashToken(token);
  const session = store.data.sessions.find((s) => s.tokenHash === tokenHash);
  if (!session) return false;
  const user = store.data.users.find((u) => u.id === session.userId);
  if (!user || user.isDeactivated) return false;
  session.lastSeenAt = new Date().toISOString();
  user.lastActiveAt = session.lastSeenAt;
  req.user = user;
  req.session = session;
  return true;
}

function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction): void {
  resolveSession(req);
  next();
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!resolveSession(req) || !req.user) {
    res.status(401).json({ error: 'Sessão inválida ou expirada. Inicie sessão novamente.' });
    return;
  }
  if (req.user.isSuspended) {
    res.status(403).json({
      error: `Conta temporariamente suspensa${req.user.suspendedReason ? `: ${req.user.suspendedReason}` : '.'}`,
    });
    return;
  }
  next();
}

function requireAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!resolveSession(req) || !req.user || !req.session) {
    res.status(401).json({ error: 'Autenticação administrativa necessária.' });
    return;
  }
  if (req.user.role !== 'admin' || !req.session.mfaVerified) {
    res.status(403).json({ error: 'Acesso reservado a administradores com autenticação de dois fatores.' });
    return;
  }
  next();
}

function issueSession(user: UserRecord, req: Request, mfaVerified = false): { token: string; session: SessionRecord } {
  const token = generateToken(32);
  const { deviceLabel, browser } = parseDeviceLabel(req.headers['user-agent'] || '');
  const existingSameDevice = store.data.sessions.some(
    (s) => s.userId === user.id && s.deviceLabel === deviceLabel
  );
  const isNewDevice = !existingSameDevice && store.data.sessions.some((s) => s.userId === user.id);

  const session: SessionRecord = {
    id: generateId('ses'),
    userId: user.id,
    tokenHash: hashToken(token),
    deviceLabel,
    browser,
    ipMasked: maskIp(req.ip),
    createdAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
    mfaVerified,
    isNewDevice,
  };
  store.data.sessions.push(session);
  store.save();

  if (isNewDevice) {
    const ntf = store.addNotification({
      userId: user.id,
      category: 'security',
      title: 'Novo início de sessão detetado',
      body: `A sua conta iniciou sessão em ${deviceLabel} (${session.ipMasked}). Se não foi você, termine a sessão nas definições.`,
      targetType: 'security',
    });
    if (ntf) realtimeHub.broadcastToUsers([user.id], { type: 'notification:created', notification: ntf });
  }

  return { token, session };
}

function isBlockedBetween(userA: UserRecord, userB: UserRecord): boolean {
  return userA.blockedUsers.includes(userB.id) || userB.blockedUsers.includes(userA.id);
}

function containsFilteredWord(content: string, extraFilters: string[] = []): string | null {
  const lower = content.toLowerCase();
  const list = [...store.data.adminConfig.globalWordFilters, ...extraFilters]
    .map((w) => w.trim().toLowerCase())
    .filter((w) => w.length >= 2);
  return list.find((word) => lower.includes(word)) || null;
}

function isAdminPasswordConfigured(): boolean {
  return Boolean(
    (process.env.VIBER_ADMIN_PASSWORD && process.env.VIBER_ADMIN_PASSWORD.trim().length > 0) ||
      store.data.adminConfig.claimedPasswordHash
  );
}

function ensureAdminUserRecord(email: string): UserRecord {
  const normalized = email.toLowerCase();
  let admin = store.data.users.find((u) => u.role === 'admin' && u.email.toLowerCase() === normalized);
  if (!admin) {
    admin = store.data.users.find((u) => u.role === 'admin');
  }
  if (!admin) {
    admin = {
      id: 'usr_admin',
      username: 'administracao',
      displayName: 'Administração Viber Social',
      email: normalized,
      passwordHash: store.data.adminConfig.claimedPasswordHash || hashPassword(generateToken(24)),
      role: 'admin',
      avatarUrl: '',
      avatarColor: '#0F172A',
      bio: 'Equipa de segurança e moderação do Viber Social.',
      location: 'União Europeia',
      website: '',
      customStatus: 'Revisão de segurança ativa',
      isVerified: true,
      isSuspended: false,
      isDeactivated: false,
      mfaEnabled: true,
      totpSecret: store.data.adminConfig.claimedTotpSecret,
      followers: [],
      following: [],
      connections: [],
      connectionRequestsIn: [],
      connectionRequestsOut: [],
      blockedUsers: [],
      mutedUsers: [],
      savedPostIds: [],
      privacy: defaultPrivacySettings(),
      notifications: defaultNotificationSettings(),
      feedPrefs: {
        mode: 'chronological',
        followedHashtags: [],
        hiddenPostIds: [],
        notInterestedAuthors: [],
        notInterestedHashtags: [],
      },
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
    };
    store.data.users.push(admin);
  } else {
    admin.email = normalized;
    admin.mfaEnabled = true;
    if (store.data.adminConfig.claimedTotpSecret) {
      admin.totpSecret = store.data.adminConfig.claimedTotpSecret;
    }
  }
  store.save();
  return admin;
}

function canViewPost(post: PostRecord, viewer?: UserRecord): boolean {
  if (post.isRemoved) return false;
  const author = store.data.users.find((u) => u.id === post.authorId);
  if (!author || author.isDeactivated || author.isSuspended) return false;

  if (viewer) {
    if (viewer.id === author.id) return true;
    if (isBlockedBetween(viewer, author)) return false;
    if (viewer.feedPrefs.hiddenPostIds.includes(post.id)) return false;
  }

  if (post.audience === 'public') return true;
  if (!viewer) return false;
  if (post.audience === 'followers') {
    return author.followers.includes(viewer.id) || author.connections.includes(viewer.id);
  }
  if (post.audience === 'connections') {
    return author.connections.includes(viewer.id);
  }
  if (post.audience === 'community' && post.communityId) {
    const com = store.data.communities.find((c) => c.id === post.communityId);
    if (!com) return false;
    return com.visibility === 'public' || com.memberIds.includes(viewer.id);
  }
  return false;
}

function serializePost(post: PostRecord, viewer?: UserRecord) {
  const author = store.data.users.find((u) => u.id === post.authorId);
  const community = post.communityId
    ? store.data.communities.find((c) => c.id === post.communityId)
    : undefined;
  const onlineSet = realtimeHub.getVisibleOnlineUsers();
  const commentsCount = store.data.comments.filter(
    (c) => c.postId === post.id && !c.isRemoved
  ).length;
  const sharedPost = post.sharedPostId
    ? store.data.posts.find((p) => p.id === post.sharedPostId && !p.isRemoved)
    : undefined;
  const sharedAuthor = sharedPost
    ? store.data.users.find((u) => u.id === sharedPost.authorId)
    : undefined;

  return {
    id: post.id,
    author: author ? store.toPublicUser(author, viewer, onlineSet) : null,
    content: post.content,
    media: post.media,
    linkUrl: post.linkUrl,
    linkTitle: post.linkTitle,
    hashtags: post.hashtags,
    mentions: post.mentions,
    location: post.location,
    audience: post.audience,
    community: community
      ? { id: community.id, name: community.name, slug: community.slug, visibility: community.visibility }
      : null,
    commentsRestricted: post.commentsRestricted,
    reactions: post.reactions,
    sharesCount: post.sharesCount,
    commentsCount,
    isSaved: viewer ? viewer.savedPostIds.includes(post.id) : false,
    sharedPost:
      sharedPost && sharedAuthor
        ? {
            id: sharedPost.id,
            authorName: sharedAuthor.displayName,
            authorUsername: sharedAuthor.username,
            content: sharedPost.content.slice(0, 280),
            createdAt: sharedPost.createdAt,
          }
        : null,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
  };
}

function serializeUserPrivate(user: UserRecord) {
  const { passwordHash: _pw, totpSecret: _ts, pendingTotpSecret: _pts, ...safe } = user;
  return safe;
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  router.use(apiLimiter);

  // Security headers for API responses
  router.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // ---------------------------------------------------------------------------
  // Health & Legal
  // ---------------------------------------------------------------------------
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'Viber Social' });
  });

  router.get('/legal', (_req, res) => {
    res.json(store.data.legal);
  });

  // ---------------------------------------------------------------------------
  // Public overview metrics (aggregate & anonymized)
  // ---------------------------------------------------------------------------
  router.get('/public/highlights', (_req, res) => {
    const publicPosts = store.data.posts
      .filter((p) => p.audience === 'public' && !p.isRemoved)
      .slice(0, 3)
      .map((p) => serializePost(p));
    const publicCommunities = store.data.communities
      .filter((c) => c.visibility === 'public')
      .map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        membersCount: c.memberIds.length,
        coverUrl: c.coverUrl,
      }));
    res.json({
      posts: publicPosts,
      communities: publicCommunities,
      totals: {
        members: store.data.users.filter((u) => !u.isDeactivated).length,
        communities: store.data.communities.length,
        posts: store.data.posts.filter((p) => !p.isRemoved).length,
      },
    });
  });

  // ---------------------------------------------------------------------------
  // Auth: Register / Login / Demo / Verify / Recovery / Sessions
  // ---------------------------------------------------------------------------
  const registerSchema = z.object({
    displayName: z.string().min(2).max(60),
    username: z.string().min(3).max(28).regex(/^[a-zA-Z0-9._]+$/),
    identifier: z.string().min(5).max(120), // email or phone
    password: z.string().min(8).max(128),
    acceptedTerms: z.boolean(),
  });

  router.post('/auth/register', authLimiter, (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Verifique os campos: nome (min. 2), utilizador alfanumérico (min. 3), e-mail ou telefone válido e palavra-passe (min. 8 caracteres).',
      });
      return;
    }
    if (!parsed.data.acceptedTerms) {
      res.status(400).json({ error: 'É necessário aceitar os Termos de Utilização e a Política de Privacidade.' });
      return;
    }

    const username = parsed.data.username.toLowerCase();
    const identifier = parsed.data.identifier.trim().toLowerCase();
    const isEmail = identifier.includes('@');

    if (store.data.users.some((u) => u.username === username)) {
      res.status(409).json({ error: 'Esse nome de utilizador já está registado.' });
      return;
    }
    if (
      store.data.users.some(
        (u) => (isEmail ? u.email.toLowerCase() === identifier : u.phone === identifier)
      )
    ) {
      res.status(409).json({ error: 'Já existe uma conta associada a este contacto.' });
      return;
    }

    const colors = ['#0F766E', '#155E75', '#0E7490', '#334155', '#115E59', '#475569'];
    const newUser: UserRecord = {
      id: generateId('usr'),
      username,
      displayName: sanitizeText(parsed.data.displayName, 60),
      email: isEmail ? identifier : `${username}@tel.vibersocial.example`,
      phone: isEmail ? undefined : sanitizeText(parsed.data.identifier, 32),
      passwordHash: hashPassword(parsed.data.password),
      role: 'user',
      avatarUrl: '',
      avatarColor: colors[Math.floor(Math.random() * colors.length)],
      bio: '',
      location: '',
      website: '',
      customStatus: '',
      isVerified: false,
      isSuspended: false,
      isDeactivated: false,
      mfaEnabled: false,
      followers: [],
      following: [],
      connections: [],
      connectionRequestsIn: [],
      connectionRequestsOut: [],
      blockedUsers: [],
      mutedUsers: [],
      savedPostIds: [],
      privacy: defaultPrivacySettings(),
      notifications: defaultNotificationSettings(),
      feedPrefs: {
        mode: 'chronological', // Transparent default
        followedHashtags: [],
        hiddenPostIds: [],
        notInterestedAuthors: [],
        notInterestedHashtags: [],
      },
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
    };
    store.data.users.push(newUser);

    const code = generateNumericCode(6);
    store.data.verifications.push({
      id: generateId('ver'),
      identifier,
      codeHash: hashToken(code),
      purpose: 'verify_email',
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      used: false,
      attempts: 0,
    });

    store.addAudit({
      actorId: newUser.id,
      actorLabel: `@${newUser.username}`,
      action: 'Nova conta registada',
      targetType: 'user',
      targetId: newUser.id,
      severity: 'info',
      details: 'Registo concluído com privacidade por defeito.',
      ipMasked: maskIp(req.ip),
    });

    const { token, session } = issueSession(newUser, req, false);
    res.status(201).json({
      token,
      sessionId: session.id,
      user: serializeUserPrivate(newUser),
      verificationDemoCode: code, // Visível apenas em demonstração (substituir por envio SMTP/SMS real)
    });
  });

  router.post('/auth/login', authLimiter, (req, res) => {
    const schema = z.object({
      identifier: z.string().min(3).max(120),
      password: z.string().min(1).max(128),
      totpCode: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Indique o e-mail/telefone/utilizador e a palavra-passe.' });
      return;
    }

    const idNorm = parsed.data.identifier.trim().toLowerCase();
    const user = store.data.users.find(
      (u) =>
        u.email.toLowerCase() === idNorm ||
        u.username.toLowerCase() === idNorm ||
        (u.phone && u.phone.replace(/\s+/g, '') === idNorm.replace(/\s+/g, ''))
    );

    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      store.addAudit({
        actorId: 'anonymous',
        actorLabel: 'Tentativa externa',
        action: 'Falha de autenticação',
        targetType: 'auth',
        severity: 'warning',
        details: 'Credenciais inválidas recebidas no login.',
        ipMasked: maskIp(req.ip),
      });
      res.status(401).json({ error: 'Credenciais inválidas. Verifique os seus dados.' });
      return;
    }

    if (user.isDeactivated) {
      res.status(403).json({ error: 'Esta conta foi desativada.' });
      return;
    }
    if (user.isSuspended) {
      res.status(403).json({
        error: `Conta suspensa${user.suspendedReason ? `: ${user.suspendedReason}` : '.'}`,
      });
      return;
    }

    let mfaVerified = false;
    if (user.mfaEnabled && user.totpSecret) {
      if (!parsed.data.totpCode) {
        res.status(401).json({ error: 'Código de autenticação de dois fatores necessário.', requiresMfa: true });
        return;
      }
      if (!verifyTotpCode(user.totpSecret, parsed.data.totpCode)) {
        res.status(401).json({ error: 'Código de dois fatores inválido.' });
        return;
      }
      mfaVerified = true;
    }

    const { token, session } = issueSession(user, req, mfaVerified);
    res.json({
      token,
      sessionId: session.id,
      user: serializeUserPrivate(user),
    });
  });

  // Safe 1-click non-privileged demo account session (no admin access, no hardcoded password)
  router.post('/auth/demo', authLimiter, (req, res) => {
    const demoUser = store.data.users.find((u) => u.id === 'usr_sofia');
    if (!demoUser || demoUser.isDeactivated) {
      res.status(404).json({ error: 'Conta de demonstração indisponível.' });
      return;
    }
    const { token, session } = issueSession(demoUser, req, false);
    res.json({
      token,
      sessionId: session.id,
      user: serializeUserPrivate(demoUser),
    });
  });

  router.post('/auth/verify', requireAuth, (req: AuthRequest, res) => {
    const code = sanitizeText(req.body?.code, 12);
    if (!/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'Introduza o código numérico de 6 dígitos.' });
      return;
    }
    const user = req.user!;
    const pending = store.data.verifications.find(
      (v) =>
        !v.used &&
        v.purpose === 'verify_email' &&
        (v.identifier === user.email.toLowerCase() || v.identifier === user.phone) &&
        new Date(v.expiresAt).getTime() > Date.now()
    );
    if (!pending) {
      res.status(400).json({ error: 'Não existe código de verificação ativo.' });
      return;
    }
    pending.attempts += 1;
    if (pending.attempts > 5) {
      pending.used = true;
      store.save();
      res.status(429).json({ error: 'Demasiadas tentativas falhadas. Peça novo código.' });
      return;
    }
    if (!safeCompareString(pending.codeHash, hashToken(code))) {
      store.save();
      res.status(400).json({ error: 'Código incorreto.' });
      return;
    }
    pending.used = true;
    user.isVerified = true;
    store.save();
    res.json({ verified: true, user: serializeUserPrivate(user) });
  });

  router.post('/auth/recover/request', authLimiter, (req, res) => {
    const identifier = sanitizeText(req.body?.identifier, 120).toLowerCase();
    const user = store.data.users.find(
      (u) => u.email.toLowerCase() === identifier || u.phone === identifier
    );
    if (!user) {
      // Do not reveal account existence
      res.json({
        message: 'Se existir uma conta com este contacto, foi gerado um código temporário de recuperação.',
      });
      return;
    }
    const code = generateNumericCode(6);
    store.data.verifications.push({
      id: generateId('ver'),
      identifier: user.email.toLowerCase(),
      codeHash: hashToken(code),
      purpose: 'recover_password',
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      used: false,
      attempts: 0,
    });
    store.save();
    res.json({
      message: 'Código de recuperação gerado com validade de 15 minutos.',
      recoveryDemoCode: code,
    });
  });

  router.post('/auth/recover/reset', authLimiter, (req, res) => {
    const schema = z.object({
      identifier: z.string().min(4).max(120),
      code: z.string().regex(/^\d{6}$/),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Dados inválidos. A nova palavra-passe deve ter pelo menos 8 caracteres.' });
      return;
    }
    const identifier = parsed.data.identifier.trim().toLowerCase();
    const user = store.data.users.find(
      (u) => u.email.toLowerCase() === identifier || u.phone === identifier
    );
    if (!user) {
      res.status(400).json({ error: 'Código inválido ou expirado.' });
      return;
    }
    const record = store.data.verifications.find(
      (v) =>
        !v.used &&
        v.purpose === 'recover_password' &&
        v.identifier === user.email.toLowerCase() &&
        new Date(v.expiresAt).getTime() > Date.now()
    );
    if (!record || record.attempts >= 5 || !safeCompareString(record.codeHash, hashToken(parsed.data.code))) {
      if (record) {
        record.attempts += 1;
        store.save();
      }
      res.status(400).json({ error: 'Código inválido ou expirado.' });
      return;
    }

    record.used = true;
    user.passwordHash = hashPassword(parsed.data.newPassword);
    // Revoke existing sessions after password reset
    const oldSessions = store.data.sessions.filter((s) => s.userId === user.id);
    for (const s of oldSessions) realtimeHub.disconnectSession(s.id);
    store.data.sessions = store.data.sessions.filter((s) => s.userId !== user.id);
    store.addNotification({
      userId: user.id,
      category: 'security',
      title: 'Palavra-passe atualizada',
      body: 'A sua palavra-passe foi redefinida e todas as sessões anteriores foram encerradas.',
      targetType: 'security',
    });
    store.save();
    res.json({ message: 'Palavra-passe alterada com sucesso. Pode iniciar sessão.' });
  });

  router.post('/auth/logout', requireAuth, (req: AuthRequest, res) => {
    const sid = req.session!.id;
    realtimeHub.disconnectSession(sid);
    store.data.sessions = store.data.sessions.filter((s) => s.id !== sid);
    store.save();
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth, (req: AuthRequest, res) => {
    res.json({
      user: serializeUserPrivate(req.user!),
      sessionId: req.session!.id,
      mfaVerified: req.session!.mfaVerified,
    });
  });

  router.get('/auth/sessions', requireAuth, (req: AuthRequest, res) => {
    const list = store.data.sessions
      .filter((s) => s.userId === req.user!.id)
      .map((s) => ({
        id: s.id,
        deviceLabel: s.deviceLabel,
        browser: s.browser,
        ipMasked: s.ipMasked,
        createdAt: s.createdAt,
        lastSeenAt: s.lastSeenAt,
        isCurrent: s.id === req.session!.id,
        isNewDevice: s.isNewDevice,
      }));
    res.json({ sessions: list });
  });

  router.delete('/auth/sessions/:id', requireAuth, (req: AuthRequest, res) => {
    const target = store.data.sessions.find(
      (s) => s.id === req.params.id && s.userId === req.user!.id
    );
    if (!target) {
      res.status(404).json({ error: 'Sessão não encontrada.' });
      return;
    }
    realtimeHub.disconnectSession(target.id);
    store.data.sessions = store.data.sessions.filter((s) => s.id !== target.id);
    store.save();
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Admin Setup / Claim & 2FA Authentication
  // ---------------------------------------------------------------------------
  router.get('/admin/status', (_req, res) => {
    res.json({
      configured: isAdminPasswordConfigured(),
      totpConfigured: Boolean(store.data.adminConfig.claimedTotpSecret),
      envOverride: Boolean(process.env.VIBER_ADMIN_PASSWORD?.trim()),
      adminEmail: (process.env.VIBER_ADMIN_EMAIL || store.data.adminConfig.claimedEmail).toLowerCase(),
    });
  });

  // First-run inline admin setup/claim (locks once configured or when env var is present)
  router.post('/admin/claim', authLimiter, (req, res) => {
    if (isAdminPasswordConfigured()) {
      res.status(409).json({ error: 'A conta administrativa já se encontra configurada.' });
      return;
    }
    const schema = z.object({
      email: z.string().email().max(120),
      password: z.string().min(10).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Indique um e-mail válido e uma palavra-passe forte (mín. 10 caracteres).' });
      return;
    }

    const totpSecret = generateTotpSecret();
    store.data.adminConfig.claimed = true;
    store.data.adminConfig.claimedEmail = parsed.data.email.trim().toLowerCase();
    store.data.adminConfig.claimedPasswordHash = hashPassword(parsed.data.password);
    store.data.adminConfig.claimedTotpSecret = totpSecret;
    ensureAdminUserRecord(store.data.adminConfig.claimedEmail);

    store.addAudit({
      actorId: 'usr_admin',
      actorLabel: store.data.adminConfig.claimedEmail,
      action: 'Configuração inicial de administrador concluída',
      targetType: 'security',
      severity: 'warning',
      details: 'Palavra-passe administrativa cifrada com scrypt e chave TOTP 2FA ativada.',
      ipMasked: maskIp(req.ip),
    });

    res.status(201).json({
      configured: true,
      email: store.data.adminConfig.claimedEmail,
      totpSecret,
      otpAuthUri: buildOtpAuthUri(totpSecret, store.data.adminConfig.claimedEmail),
    });
  });

  router.post('/admin/login', authLimiter, (req, res) => {
    const schema = z.object({
      email: z.string().email().max(120),
      password: z.string().min(1).max(128),
      totpCode: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Indique e-mail e palavra-passe administrativa.' });
      return;
    }

    const envPw = process.env.VIBER_ADMIN_PASSWORD?.trim();
    const envEmail = (process.env.VIBER_ADMIN_EMAIL || store.data.adminConfig.claimedEmail).toLowerCase();
    const providedEmail = parsed.data.email.trim().toLowerCase();

    if (providedEmail !== envEmail) {
      res.status(401).json({ error: 'Credenciais administrativas inválidas.' });
      return;
    }

    let passwordValid = false;
    if (envPw) {
      passwordValid = safeCompareString(parsed.data.password, envPw);
    } else if (store.data.adminConfig.claimedPasswordHash) {
      passwordValid = verifyPassword(parsed.data.password, store.data.adminConfig.claimedPasswordHash);
    } else {
      res.status(400).json({ error: 'Configure primeiro a conta administrativa.' });
      return;
    }

    if (!passwordValid) {
      store.addAudit({
        actorId: 'anonymous',
        actorLabel: 'Login Admin',
        action: 'Falha de login administrativo',
        targetType: 'security',
        severity: 'warning',
        details: 'Palavra-passe administrativa incorreta.',
        ipMasked: maskIp(req.ip),
      });
      res.status(401).json({ error: 'Credenciais administrativas inválidas.' });
      return;
    }

    // Require TOTP 2FA if configured (env override without TOTP provisions a one-time setup secret)
    const totpSecret = store.data.adminConfig.claimedTotpSecret;
    if (totpSecret) {
      if (!parsed.data.totpCode || !verifyTotpCode(totpSecret, parsed.data.totpCode)) {
        res.status(401).json({
          error: 'Código 2FA (TOTP de 6 dígitos) inválido ou em falta.',
          requiresMfa: true,
        });
        return;
      }
    } else {
      // First login under env var without TOTP yet — require setup immediately
      const newSecret = store.data.adminConfig.pendingTotpSecret || generateTotpSecret();
      store.data.adminConfig.pendingTotpSecret = newSecret;
      store.save();
      if (!parsed.data.totpCode || !verifyTotpCode(newSecret, parsed.data.totpCode)) {
        res.status(200).json({
          requiresTotpEnrollment: true,
          totpSecret: newSecret,
          otpAuthUri: buildOtpAuthUri(newSecret, envEmail),
        });
        return;
      }
      store.data.adminConfig.claimedTotpSecret = newSecret;
      delete store.data.adminConfig.pendingTotpSecret;
      store.save();
    }

    const adminUser = ensureAdminUserRecord(envEmail);
    const { token, session } = issueSession(adminUser, req, true);
    store.addAudit({
      actorId: adminUser.id,
      actorLabel: adminUser.email,
      action: 'Sessão administrativa iniciada com 2FA',
      targetType: 'security',
      severity: 'info',
      details: `Dispositivo: ${session.deviceLabel}`,
      ipMasked: maskIp(req.ip),
    });

    res.json({
      token,
      sessionId: session.id,
      user: serializeUserPrivate(adminUser),
      mfaVerified: true,
    });
  });

  // ---------------------------------------------------------------------------
  // Users, Profiles, Contacts, Privacy, GDPR Export & Deletion
  // ---------------------------------------------------------------------------
  router.get('/users', optionalAuth, (req: AuthRequest, res) => {
    const viewer = req.user;
    const onlineSet = realtimeHub.getVisibleOnlineUsers();
    const users = store.data.users
      .filter((u) => !u.isDeactivated && u.role !== 'admin')
      .filter((u) => !(viewer && isBlockedBetween(viewer, u)))
      .map((u) => store.toPublicUser(u, viewer, onlineSet));
    res.json({ users });
  });

  router.get('/users/me/export', requireAuth, (req: AuthRequest, res) => {
    const user = req.user!;
    const data = {
      exportGeneratedAt: new Date().toISOString(),
      platform: 'Viber Social',
      rgpdNote: 'Exportação integral dos seus dados pessoais nos termos do Art. 20.º do RGPD.',
      profile: serializeUserPrivate(user),
      posts: store.data.posts.filter((p) => p.authorId === user.id),
      comments: store.data.comments.filter((c) => c.authorId === user.id),
      sentMessages: store.data.messages.filter((m) => m.senderId === user.id),
      notifications: store.data.notifications.filter((n) => n.userId === user.id),
      reportsFiled: store.data.reports.filter((r) => r.reporterId === user.id),
    };
    res.setHeader('Content-Disposition', `attachment; filename="vibersocial-dados-${user.username}.json"`);
    res.json(data);
  });

  router.patch('/users/me', requireAuth, (req: AuthRequest, res) => {
    const user = req.user!;
    const schema = z.object({
      displayName: z.string().min(2).max(60).optional(),
      bio: z.string().max(400).optional(),
      location: z.string().max(80).optional(),
      website: z.string().max(180).optional(),
      customStatus: z.string().max(90).optional(),
      avatarUrl: z.string().max(300).optional(),
      coverUrl: z.string().max(300).optional(),
      privacy: z.record(z.string(), z.unknown()).optional(),
      notifications: z.record(z.string(), z.unknown()).optional(),
      feedPrefs: z.record(z.string(), z.unknown()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Dados de perfil inválidos.' });
      return;
    }

    const d = parsed.data;
    if (d.displayName !== undefined) user.displayName = sanitizeText(d.displayName, 60);
    if (d.bio !== undefined) user.bio = sanitizeText(d.bio, 400);
    if (d.location !== undefined) user.location = sanitizeText(d.location, 80);
    if (d.customStatus !== undefined) user.customStatus = sanitizeText(d.customStatus, 90);
    if (d.website !== undefined) {
      const cleaned = sanitizeText(d.website, 180);
      if (cleaned && !isSafeHttpUrl(cleaned)) {
        res.status(400).json({ error: 'O endereço do website deve começar por http:// ou https://.' });
        return;
      }
      user.website = cleaned;
    }
    if (d.avatarUrl !== undefined && isSafeHttpUrl(d.avatarUrl)) {
      user.avatarUrl = d.avatarUrl;
    }
    if (d.coverUrl !== undefined && isSafeHttpUrl(d.coverUrl)) {
      user.coverUrl = d.coverUrl;
    }

    if (d.privacy) {
      const allowedVis = ['public', 'followers', 'connections', 'private'];
      const allowedMsg = ['everyone', 'followers', 'connections'];
      const allowedAud = ['public', 'connections', 'followers', 'community', 'private'];
      if (typeof d.privacy.profileVisibility === 'string' && allowedVis.includes(d.privacy.profileVisibility)) {
        user.privacy.profileVisibility = d.privacy.profileVisibility as UserRecord['privacy']['profileVisibility'];
      }
      if (typeof d.privacy.readReceipts === 'boolean') user.privacy.readReceipts = d.privacy.readReceipts;
      if (typeof d.privacy.showOnlineStatus === 'boolean') user.privacy.showOnlineStatus = d.privacy.showOnlineStatus;
      if (typeof d.privacy.allowMessagesFrom === 'string' && allowedMsg.includes(d.privacy.allowMessagesFrom)) {
        user.privacy.allowMessagesFrom = d.privacy.allowMessagesFrom as UserRecord['privacy']['allowMessagesFrom'];
      }
      if (typeof d.privacy.defaultPostAudience === 'string' && allowedAud.includes(d.privacy.defaultPostAudience)) {
        user.privacy.defaultPostAudience = d.privacy.defaultPostAudience as AudienceType;
      }
      for (const flag of [
        'allowCameraConsent',
        'allowMicConsent',
        'allowLocationConsent',
        'allowContactsConsent',
        'gdprMarketingConsent',
        'gdprAnalyticsConsent',
      ] as const) {
        if (typeof d.privacy[flag] === 'boolean') user.privacy[flag] = d.privacy[flag] as boolean;
      }
      if (typeof d.privacy.dataRetentionDays === 'number') {
        user.privacy.dataRetentionDays = Math.max(30, Math.min(1825, Math.round(d.privacy.dataRetentionDays)));
      }
      if (Array.isArray(d.privacy.wordFilters)) {
        user.privacy.wordFilters = d.privacy.wordFilters
          .map((w) => sanitizeText(w, 40).toLowerCase())
          .filter(Boolean)
          .slice(0, 50);
      }
    }

    if (d.notifications) {
      if (typeof d.notifications.quietHoursEnabled === 'boolean') {
        user.notifications.quietHoursEnabled = d.notifications.quietHoursEnabled;
      }
      if (typeof d.notifications.quietHoursStart === 'string') {
        user.notifications.quietHoursStart = sanitizeText(d.notifications.quietHoursStart, 5);
      }
      if (typeof d.notifications.quietHoursEnd === 'string') {
        user.notifications.quietHoursEnd = sanitizeText(d.notifications.quietHoursEnd, 5);
      }
      if (typeof d.notifications.browserPush === 'boolean') {
        user.notifications.browserPush = d.notifications.browserPush;
      }
      if (typeof d.notifications.hideMessagePreview === 'boolean') {
        user.notifications.hideMessagePreview = d.notifications.hideMessagePreview;
      }
      if (d.notifications.categories && typeof d.notifications.categories === 'object') {
        const cats = d.notifications.categories as Record<string, unknown>;
        for (const key of Object.keys(user.notifications.categories) as Array<keyof typeof user.notifications.categories>) {
          if (typeof cats[key] === 'boolean') {
            user.notifications.categories[key] = cats[key] as boolean;
          }
        }
      }
    }

    if (d.feedPrefs) {
      if (d.feedPrefs.mode === 'recommended' || d.feedPrefs.mode === 'chronological') {
        user.feedPrefs.mode = d.feedPrefs.mode;
      }
      if (Array.isArray(d.feedPrefs.followedHashtags)) {
        user.feedPrefs.followedHashtags = d.feedPrefs.followedHashtags
          .map((t) => sanitizeText(t, 40).replace(/^#/, '').toLowerCase())
          .filter(Boolean)
          .slice(0, 30);
      }
      if (d.feedPrefs.reset === true) {
        user.feedPrefs.hiddenPostIds = [];
        user.feedPrefs.notInterestedAuthors = [];
        user.feedPrefs.notInterestedHashtags = [];
      }
    }

    store.save();
    res.json({ user: serializeUserPrivate(user) });
  });

  router.delete('/users/me', requireAuth, (req: AuthRequest, res) => {
    const user = req.user!;
    const mode = req.body?.mode === 'deactivate' ? 'deactivate' : 'delete';
    if (mode === 'deactivate') {
      user.isDeactivated = true;
    } else {
      user.isDeactivated = true;
      user.displayName = 'Conta Eliminada';
      user.bio = '';
      user.location = '';
      user.website = '';
      user.avatarUrl = '';
      user.customStatus = '';
      user.phone = undefined;
      user.email = `deleted_${user.id}@anonymized.invalid`;
      store.data.posts.filter((p) => p.authorId === user.id).forEach((p) => (p.isRemoved = true));
      store.data.comments.filter((c) => c.authorId === user.id).forEach((c) => {
        c.isRemoved = true;
        c.content = '[Comentário removido a pedido do utilizador]';
      });
    }
    const userSessions = store.data.sessions.filter((s) => s.userId === user.id);
    for (const s of userSessions) realtimeHub.disconnectSession(s.id);
    store.data.sessions = store.data.sessions.filter((s) => s.userId !== user.id);
    store.addAudit({
      actorId: user.id,
      actorLabel: `@${user.username}`,
      action: mode === 'deactivate' ? 'Conta desativada pelo titular' : 'Conta eliminada (RGPD)',
      targetType: 'user',
      targetId: user.id,
      severity: 'warning',
      details: 'Sessões ativas encerradas imediatamente.',
      ipMasked: maskIp(req.ip),
    });
    res.json({ ok: true, mode });
  });

  router.get('/users/:username', optionalAuth, (req: AuthRequest, res) => {
    const target = store.data.users.find(
      (u) => u.username.toLowerCase() === req.params.username.toLowerCase() && !u.isDeactivated
    );
    if (!target) {
      res.status(404).json({ error: 'Perfil não encontrado.' });
      return;
    }
    if (req.user && isBlockedBetween(req.user, target)) {
      res.status(403).json({ error: 'Este perfil não está disponível.' });
      return;
    }
    const onlineSet = realtimeHub.getVisibleOnlineUsers();
    const posts = store.data.posts
      .filter((p) => p.authorId === target.id && canViewPost(p, req.user))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((p) => serializePost(p, req.user));
    res.json({
      profile: store.toPublicUser(target, req.user, onlineSet),
      posts,
    });
  });

  router.post('/users/:id/follow', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const target = store.data.users.find((u) => u.id === req.params.id && !u.isDeactivated);
    if (!target || target.id === me.id) {
      res.status(400).json({ error: 'Utilizador inválido.' });
      return;
    }
    if (isBlockedBetween(me, target)) {
      res.status(403).json({ error: 'Operação indisponível devido a bloqueio.' });
      return;
    }
    const already = me.following.includes(target.id);
    if (already) {
      me.following = me.following.filter((id) => id !== target.id);
      target.followers = target.followers.filter((id) => id !== me.id);
    } else {
      me.following.push(target.id);
      if (!target.followers.includes(me.id)) target.followers.push(me.id);
      const ntf = store.addNotification({
        userId: target.id,
        category: 'follower',
        actorId: me.id,
        title: `${me.displayName} começou a segui-lo`,
        body: `@${me.username}`,
        targetType: 'user',
        targetId: me.username,
      });
      if (ntf) realtimeHub.broadcastToUsers([target.id], { type: 'notification:created', notification: ntf });
    }
    store.save();
    res.json({ following: !already, followersCount: target.followers.length });
  });

  router.post('/users/:id/connect', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const target = store.data.users.find((u) => u.id === req.params.id && !u.isDeactivated);
    if (!target || target.id === me.id || isBlockedBetween(me, target)) {
      res.status(400).json({ error: 'Não foi possível processar o pedido de ligação.' });
      return;
    }
    const action = req.body?.action;
    if (action === 'accept' && me.connectionRequestsIn.includes(target.id)) {
      me.connectionRequestsIn = me.connectionRequestsIn.filter((id) => id !== target.id);
      target.connectionRequestsOut = target.connectionRequestsOut.filter((id) => id !== me.id);
      if (!me.connections.includes(target.id)) me.connections.push(target.id);
      if (!target.connections.includes(me.id)) target.connections.push(me.id);
      const ntf = store.addNotification({
        userId: target.id,
        category: 'connection_request',
        actorId: me.id,
        title: `${me.displayName} aceitou o seu pedido de ligação`,
        body: 'Agora podem ver publicações partilhadas apenas com ligações.',
        targetType: 'user',
        targetId: me.username,
      });
      if (ntf) realtimeHub.broadcastToUsers([target.id], { type: 'notification:created', notification: ntf });
      store.save();
      res.json({ status: 'connected' });
      return;
    }
    if (action === 'remove') {
      me.connections = me.connections.filter((id) => id !== target.id);
      target.connections = target.connections.filter((id) => id !== me.id);
      me.connectionRequestsIn = me.connectionRequestsIn.filter((id) => id !== target.id);
      me.connectionRequestsOut = me.connectionRequestsOut.filter((id) => id !== target.id);
      target.connectionRequestsIn = target.connectionRequestsIn.filter((id) => id !== me.id);
      target.connectionRequestsOut = target.connectionRequestsOut.filter((id) => id !== me.id);
      store.save();
      res.json({ status: 'none' });
      return;
    }
    if (!me.connectionRequestsOut.includes(target.id) && !me.connections.includes(target.id)) {
      me.connectionRequestsOut.push(target.id);
      target.connectionRequestsIn.push(me.id);
      const ntf = store.addNotification({
        userId: target.id,
        category: 'connection_request',
        actorId: me.id,
        title: 'Novo pedido de ligação',
        body: `${me.displayName} enviou um pedido de ligação.`,
        targetType: 'user',
        targetId: me.username,
      });
      if (ntf) realtimeHub.broadcastToUsers([target.id], { type: 'notification:created', notification: ntf });
    }
    store.save();
    res.json({ status: 'pending' });
  });

  router.post('/users/:id/block', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const target = store.data.users.find((u) => u.id === req.params.id);
    if (!target || target.id === me.id) {
      res.status(400).json({ error: 'Utilizador inválido.' });
      return;
    }
    const already = me.blockedUsers.includes(target.id);
    if (already) {
      me.blockedUsers = me.blockedUsers.filter((id) => id !== target.id);
    } else {
      me.blockedUsers.push(target.id);
      me.following = me.following.filter((id) => id !== target.id);
      me.followers = me.followers.filter((id) => id !== target.id);
      me.connections = me.connections.filter((id) => id !== target.id);
      target.following = target.following.filter((id) => id !== me.id);
      target.followers = target.followers.filter((id) => id !== me.id);
      target.connections = target.connections.filter((id) => id !== me.id);
    }
    store.save();
    res.json({ blocked: !already });
  });

  router.post('/users/:id/mute', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const targetId = req.params.id;
    const already = me.mutedUsers.includes(targetId);
    me.mutedUsers = already
      ? me.mutedUsers.filter((id) => id !== targetId)
      : [...me.mutedUsers, targetId];
    store.save();
    res.json({ muted: !already });
  });

  // ---------------------------------------------------------------------------
  // Uploads (Validated & Safe Storage)
  // ---------------------------------------------------------------------------
  router.post('/uploads', requireAuth, writeLimiter, (req: AuthRequest, res) => {
    const schema = z.object({
      dataBase64: z.string().min(10).max(8 * 1024 * 1024),
      mimeType: z.string().min(3).max(80),
      originalName: z.string().min(1).max(120),
      durationSec: z.number().optional(),
      caption: z.string().max(240).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Ficheiro inválido ou demasiado grande (limite 5 MB).' });
      return;
    }
    try {
      const attachment = saveBase64Upload(parsed.data);
      res.status(201).json({ attachment });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erro no envio do ficheiro.' });
    }
  });

  router.get('/uploads/:filename', (req, res) => {
    const targetPath = resolveSafeUploadPath(req.params.filename);
    if (!targetPath || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Ficheiro não encontrado.' });
      return;
    }
    const mime = getMimeFromFilename(req.params.filename);
    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (mime === 'application/pdf' || mime === 'text/plain') {
      res.setHeader('Content-Disposition', `attachment; filename="${req.params.filename}"`);
    }
    res.sendFile(targetPath);
  });

  // ---------------------------------------------------------------------------
  // Social Feed & Posts
  // ---------------------------------------------------------------------------
  router.get('/feed', optionalAuth, (req: AuthRequest, res) => {
    const viewer = req.user;
    const modeParam = req.query.mode === 'recommended' || req.query.mode === 'chronological'
      ? req.query.mode
      : viewer?.feedPrefs.mode || 'chronological';
    const communityId = typeof req.query.communityId === 'string' ? req.query.communityId : undefined;
    const hashtag = typeof req.query.hashtag === 'string' ? req.query.hashtag.replace(/^#/, '').toLowerCase() : undefined;
    const savedOnly = req.query.saved === 'true';

    let items = store.data.posts.filter((post) => canViewPost(post, viewer));

    if (viewer) {
      items = items.filter((p) => {
        if (viewer.mutedUsers.includes(p.authorId)) return false;
        if (modeParam === 'recommended' && viewer.feedPrefs.notInterestedAuthors.includes(p.authorId)) return false;
        return true;
      });
    }

    if (communityId) {
      items = items.filter((p) => p.communityId === communityId);
    }
    if (hashtag) {
      items = items.filter((p) => p.hashtags.includes(hashtag));
    }
    if (savedOnly) {
      items = viewer ? items.filter((p) => viewer.savedPostIds.includes(p.id)) : [];
    }

    const scored = items.map((post) => {
      const reasons: string[] = [];
      let score = 0;
      const ageHours = Math.max(0.2, (Date.now() - new Date(post.createdAt).getTime()) / 3600_000);
      score += Math.max(0, 60 - ageHours * 1.1);

      if (viewer) {
        if (viewer.connections.includes(post.authorId)) {
          score += 35;
          reasons.push('Ligação próxima');
        } else if (viewer.following.includes(post.authorId)) {
          score += 22;
          reasons.push('Segue este autor');
        }
        const matchedTags = post.hashtags.filter((t) => viewer.feedPrefs.followedHashtags.includes(t));
        if (matchedTags.length > 0) {
          score += matchedTags.length * 14;
          reasons.push(`Etiqueta seguida: #${matchedTags[0]}`);
        }
        if (post.communityId) {
          const com = store.data.communities.find((c) => c.id === post.communityId);
          if (com && com.memberIds.includes(viewer.id)) {
            score += 18;
            reasons.push(`Comunidade: ${com.name}`);
          }
        }
      }
      const interactionTotal =
        Object.values(post.reactions).reduce((acc, arr) => acc + arr.length, 0) +
        store.data.comments.filter((c) => c.postId === post.id && !c.isRemoved).length * 2;
      score += Math.min(24, interactionTotal * 2);
      if (reasons.length === 0) {
        reasons.push(ageHours < 12 ? 'Publicação recente' : 'Atividade relevante na rede');
      }

      return {
        post,
        score,
        recommendationReason: modeParam === 'recommended' ? reasons.slice(0, 2).join(' · ') : 'Ordem cronológica',
      };
    });

    if (modeParam === 'chronological') {
      scored.sort((a, b) => b.post.createdAt.localeCompare(a.post.createdAt));
    } else {
      scored.sort((a, b) => b.score - a.score || b.post.createdAt.localeCompare(a.post.createdAt));
    }

    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const paged = scored.slice(offset, offset + limit).map((item) => ({
      ...serializePost(item.post, viewer),
      recommendationReason: item.recommendationReason,
    }));

    // Trending hashtags (respecting public visibility)
    const tagCounts = new Map<string, number>();
    store.data.posts
      .filter((p) => !p.isRemoved && p.audience === 'public')
      .forEach((p) => p.hashtags.forEach((t) => tagCounts.set(t, (tagCounts.get(t) || 0) + 1)));
    const trendingHashtags = Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([tag, count]) => ({ tag, count }));

    res.json({
      posts: paged,
      total: scored.length,
      mode: modeParam,
      trendingHashtags,
    });
  });

  router.post('/posts', requireAuth, writeLimiter, (req: AuthRequest, res) => {
    const me = req.user!;
    const schema = z.object({
      content: z.string().min(1).max(3000),
      audience: z.enum(['public', 'connections', 'followers', 'community', 'private']).default('public'),
      communityId: z.string().optional(),
      location: z.string().max(80).optional(),
      linkUrl: z.string().max(300).optional(),
      linkTitle: z.string().max(120).optional(),
      commentsRestricted: z.boolean().optional(),
      media: z.array(z.any()).max(6).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Conteúdo da publicação inválido (máx. 3000 caracteres).' });
      return;
    }

    const content = sanitizeText(parsed.data.content, 3000);
    if (!content) {
      res.status(400).json({ error: 'Escreva alguma coisa antes de publicar.' });
      return;
    }

    if (store.data.adminConfig.autoModEnabled) {
      const flagged = containsFilteredWord(content);
      if (flagged) {
        res.status(400).json({ error: 'A publicação contém um termo bloqueado pelo filtro de segurança.' });
        return;
      }
    }

    if (parsed.data.linkUrl && !isSafeHttpUrl(parsed.data.linkUrl)) {
      res.status(400).json({ error: 'A ligação indicada não é segura (apenas http/https).' });
      return;
    }

    const safeMedia: MediaAttachment[] = [];
    if (Array.isArray(parsed.data.media)) {
      for (const m of parsed.data.media.slice(0, 6)) {
        if (m && typeof m.url === 'string' && isSafeHttpUrl(m.url)) {
          safeMedia.push({
            id: sanitizeText(m.id, 40) || generateId('att'),
            url: m.url,
            type: ['image', 'video', 'document', 'voice'].includes(m.type) ? m.type : 'image',
            name: sanitizeText(m.name, 80) || 'anexo',
            mimeType: sanitizeText(m.mimeType, 60) || 'image/jpeg',
            sizeBytes: Number(m.sizeBytes) || 0,
            caption: m.caption ? sanitizeText(m.caption, 200) : undefined,
          });
        }
      }
    }

    const mentions = extractMentions(content);
    const hashtags = extractHashtags(content);
    const now = new Date().toISOString();

    const post: PostRecord = {
      id: generateId('pst'),
      authorId: me.id,
      content,
      media: safeMedia,
      linkUrl: parsed.data.linkUrl ? sanitizeText(parsed.data.linkUrl, 300) : undefined,
      linkTitle: parsed.data.linkTitle ? sanitizeText(parsed.data.linkTitle, 120) : undefined,
      hashtags,
      mentions,
      location: parsed.data.location ? sanitizeText(parsed.data.location, 80) : undefined,
      audience: parsed.data.audience,
      communityId: parsed.data.communityId || undefined,
      commentsRestricted: Boolean(parsed.data.commentsRestricted),
      reactions: {},
      sharesCount: 0,
      isRemoved: false,
      createdAt: now,
      updatedAt: now,
    };

    store.data.posts.unshift(post);
    store.save();

    // Notify mentioned users
    for (const uname of mentions) {
      const target = store.data.users.find((u) => u.username.toLowerCase() === uname);
      if (target && target.id !== me.id && !isBlockedBetween(me, target)) {
        const ntf = store.addNotification({
          userId: target.id,
          category: 'mention',
          actorId: me.id,
          title: `${me.displayName} mencionou-o numa publicação`,
          body: content.slice(0, 110),
          targetType: 'post',
          targetId: post.id,
        });
        if (ntf) realtimeHub.broadcastToUsers([target.id], { type: 'notification:created', notification: ntf });
      }
    }

    res.status(201).json({ post: serializePost(post, me) });
  });

  router.patch('/posts/:id', requireAuth, (req: AuthRequest, res) => {
    const post = store.data.posts.find((p) => p.id === req.params.id && !p.isRemoved);
    if (!post) {
      res.status(404).json({ error: 'Publicação não encontrada.' });
      return;
    }
    if (post.authorId !== req.user!.id && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'Apenas o autor pode editar esta publicação.' });
      return;
    }
    if (typeof req.body?.content === 'string') {
      const cleaned = sanitizeText(req.body.content, 3000);
      if (cleaned) {
        post.content = cleaned;
        post.hashtags = extractHashtags(cleaned);
        post.mentions = extractMentions(cleaned);
      }
    }
    if (typeof req.body?.audience === 'string' && ['public', 'connections', 'followers', 'community', 'private'].includes(req.body.audience)) {
      post.audience = req.body.audience as AudienceType;
    }
    if (typeof req.body?.commentsRestricted === 'boolean') {
      post.commentsRestricted = req.body.commentsRestricted;
    }
    post.updatedAt = new Date().toISOString();
    store.save();
    res.json({ post: serializePost(post, req.user) });
  });

  router.delete('/posts/:id', requireAuth, (req: AuthRequest, res) => {
    const post = store.data.posts.find((p) => p.id === req.params.id);
    if (!post) {
      res.status(404).json({ error: 'Publicação não encontrada.' });
      return;
    }
    if (post.authorId !== req.user!.id && req.user!.role !== 'admin' && req.user!.role !== 'moderator') {
      res.status(403).json({ error: 'Sem permissão para eliminar esta publicação.' });
      return;
    }
    post.isRemoved = true;
    store.save();
    res.json({ ok: true });
  });

  router.post('/posts/:id/react', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const post = store.data.posts.find((p) => p.id === req.params.id && !p.isRemoved);
    if (!post || !canViewPost(post, me)) {
      res.status(404).json({ error: 'Publicação não encontrada.' });
      return;
    }
    const kind = ['gosto', 'apoio', 'ideia', 'celebrar'].includes(req.body?.type)
      ? String(req.body.type)
      : 'gosto';
    const current = post.reactions[kind] || [];
    const has = current.includes(me.id);
    post.reactions[kind] = has ? current.filter((id) => id !== me.id) : [...current, me.id];

    if (!has && post.authorId !== me.id) {
      const ntf = store.addNotification({
        userId: post.authorId,
        category: 'reaction',
        actorId: me.id,
        title: `${me.displayName} reagiu à sua publicação`,
        body: post.content.slice(0, 90),
        targetType: 'post',
        targetId: post.id,
      });
      if (ntf) realtimeHub.broadcastToUsers([post.authorId], { type: 'notification:created', notification: ntf });
    }
    store.save();
    res.json({ reactions: post.reactions });
  });

  router.post('/posts/:id/bookmark', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const postId = req.params.id;
    const saved = me.savedPostIds.includes(postId);
    me.savedPostIds = saved
      ? me.savedPostIds.filter((id) => id !== postId)
      : [postId, ...me.savedPostIds];
    store.save();
    res.json({ saved: !saved });
  });

  router.post('/posts/:id/share', requireAuth, writeLimiter, (req: AuthRequest, res) => {
    const me = req.user!;
    const original = store.data.posts.find((p) => p.id === req.params.id && !p.isRemoved);
    if (!original || !canViewPost(original, me)) {
      res.status(404).json({ error: 'Publicação não encontrada.' });
      return;
    }
    original.sharesCount += 1;
    const note = sanitizeText(req.body?.note || 'Partilhada no meu perfil.', 600);
    const reshare: PostRecord = {
      id: generateId('pst'),
      authorId: me.id,
      content: note,
      media: [],
      hashtags: extractHashtags(note),
      mentions: extractMentions(note),
      audience: me.privacy.defaultPostAudience,
      commentsRestricted: false,
      reactions: {},
      sharesCount: 0,
      sharedPostId: original.id,
      isRemoved: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.data.posts.unshift(reshare);
    if (original.authorId !== me.id) {
      store.addNotification({
        userId: original.authorId,
        category: 'share',
        actorId: me.id,
        title: `${me.displayName} partilhou a sua publicação`,
        body: note.slice(0, 90),
        targetType: 'post',
        targetId: reshare.id,
      });
    }
    store.save();
    res.status(201).json({ post: serializePost(reshare, me), sharesCount: original.sharesCount });
  });

  router.post('/posts/:id/hide', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    if (!me.feedPrefs.hiddenPostIds.includes(req.params.id)) {
      me.feedPrefs.hiddenPostIds.push(req.params.id);
      store.save();
    }
    res.json({ ok: true });
  });

  router.post('/posts/:id/not-interested', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const post = store.data.posts.find((p) => p.id === req.params.id);
    if (post) {
      if (!me.feedPrefs.hiddenPostIds.includes(post.id)) me.feedPrefs.hiddenPostIds.push(post.id);
      if (!me.feedPrefs.notInterestedAuthors.includes(post.authorId)) {
        me.feedPrefs.notInterestedAuthors.push(post.authorId);
      }
      store.save();
    }
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Comments (Nested depth <= 2, word filters, edit/delete, pagination)
  // ---------------------------------------------------------------------------
  router.get('/posts/:id/comments', optionalAuth, (req: AuthRequest, res) => {
    const viewer = req.user;
    const post = store.data.posts.find((p) => p.id === req.params.id && !p.isRemoved);
    if (!post || !canViewPost(post, viewer)) {
      res.status(404).json({ error: 'Publicação não encontrada.' });
      return;
    }
    const comments = store.data.comments
      .filter((c) => c.postId === post.id && !c.isRemoved)
      .filter((c) => {
        if (!viewer) return true;
        const author = store.data.users.find((u) => u.id === c.authorId);
        if (author && isBlockedBetween(viewer, author)) return false;
        if (containsFilteredWord(c.content, viewer.privacy.wordFilters)) return false;
        return true;
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((c) => {
        const author = store.data.users.find((u) => u.id === c.authorId);
        return {
          ...c,
          author: author ? store.toPublicUser(author, viewer) : null,
        };
      });
    res.json({ comments });
  });

  router.post('/posts/:id/comments', requireAuth, writeLimiter, (req: AuthRequest, res) => {
    const me = req.user!;
    const post = store.data.posts.find((p) => p.id === req.params.id && !p.isRemoved);
    if (!post || !canViewPost(post, me)) {
      res.status(404).json({ error: 'Publicação não encontrada.' });
      return;
    }
    if (post.commentsRestricted && post.authorId !== me.id) {
      res.status(403).json({ error: 'O autor restringiu os comentários nesta publicação.' });
      return;
    }
    const content = sanitizeText(req.body?.content, 1200);
    if (!content) {
      res.status(400).json({ error: 'O comentário não pode estar vazio.' });
      return;
    }
    if (store.data.adminConfig.autoModEnabled && containsFilteredWord(content)) {
      res.status(400).json({ error: 'O comentário contém um termo não permitido pelos filtros de segurança.' });
      return;
    }

    let parentId: string | undefined;
    let depth = 0;
    if (typeof req.body?.parentId === 'string') {
      const parent = store.data.comments.find((c) => c.id === req.body.parentId && c.postId === post.id);
      if (parent) {
        parentId = parent.id;
        depth = Math.min(2, parent.depth + 1);
      }
    }

    const comment: CommentRecord = {
      id: generateId('cmt'),
      postId: post.id,
      authorId: me.id,
      parentId,
      depth,
      content,
      reactions: {},
      isRemoved: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.data.comments.push(comment);

    if (post.authorId !== me.id) {
      const ntf = store.addNotification({
        userId: post.authorId,
        category: 'comment',
        actorId: me.id,
        title: `${me.displayName} comentou a sua publicação`,
        body: content.slice(0, 100),
        targetType: 'post',
        targetId: post.id,
      });
      if (ntf) realtimeHub.broadcastToUsers([post.authorId], { type: 'notification:created', notification: ntf });
    }
    store.save();
    res.status(201).json({
      comment: {
        ...comment,
        author: store.toPublicUser(me, me),
      },
    });
  });

  router.patch('/comments/:id', requireAuth, (req: AuthRequest, res) => {
    const comment = store.data.comments.find((c) => c.id === req.params.id && !c.isRemoved);
    if (!comment) {
      res.status(404).json({ error: 'Comentário não encontrado.' });
      return;
    }
    if (comment.authorId !== req.user!.id) {
      res.status(403).json({ error: 'Apenas o autor pode editar este comentário.' });
      return;
    }
    const content = sanitizeText(req.body?.content, 1200);
    if (!content) {
      res.status(400).json({ error: 'Conteúdo vazio.' });
      return;
    }
    comment.content = content;
    comment.updatedAt = new Date().toISOString();
    store.save();
    res.json({ comment });
  });

  router.delete('/comments/:id', requireAuth, (req: AuthRequest, res) => {
    const comment = store.data.comments.find((c) => c.id === req.params.id);
    if (!comment) {
      res.status(404).json({ error: 'Comentário não encontrado.' });
      return;
    }
    if (comment.authorId !== req.user!.id && req.user!.role !== 'admin' && req.user!.role !== 'moderator') {
      res.status(403).json({ error: 'Sem permissão para eliminar.' });
      return;
    }
    comment.isRemoved = true;
    store.save();
    res.json({ ok: true });
  });

  router.post('/comments/:id/react', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const comment = store.data.comments.find((c) => c.id === req.params.id && !c.isRemoved);
    if (!comment) {
      res.status(404).json({ error: 'Comentário não encontrado.' });
      return;
    }
    const list = comment.reactions.gosto || [];
    comment.reactions.gosto = list.includes(me.id)
      ? list.filter((id) => id !== me.id)
      : [...list, me.id];
    store.save();
    res.json({ reactions: comment.reactions });
  });

  // ---------------------------------------------------------------------------
  // Real-time Messaging & Groups
  // ---------------------------------------------------------------------------
  router.get('/conversations', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const onlineSet = realtimeHub.getVisibleOnlineUsers();
    const list = store.data.conversations
      .filter((c) => c.participantIds.includes(me.id))
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
      .map((c) => {
        const msgs = store.data.messages
          .filter((m) => m.conversationId === c.id && !m.isDeleted)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const lastMsg = msgs[0];
        const lastRead = c.readBy[me.id] || '1970-01-01T00:00:00.000Z';
        const unreadCount = msgs.filter(
          (m) => m.senderId !== me.id && m.createdAt > lastRead
        ).length;
        const participants = c.participantIds
          .map((id) => store.data.users.find((u) => u.id === id))
          .filter(Boolean)
          .map((u) => store.toPublicUser(u!, me, onlineSet));
        const peer = c.type === 'direct' ? participants.find((p) => p.id !== me.id) : undefined;
        return {
          ...c,
          displayTitle: c.type === 'direct' && peer ? peer.displayName : c.name,
          displayAvatar: c.type === 'direct' && peer ? peer.avatarUrl : c.avatarUrl || '',
          displayColor: c.type === 'direct' && peer ? peer.avatarColor : '#0F766E',
          peerOnline: peer?.isOnline || false,
          participants,
          isMuted: c.mutedBy.includes(me.id),
          isArchived: c.archivedBy.includes(me.id),
          unreadCount,
          lastMessage: lastMsg
            ? {
                id: lastMsg.id,
                senderId: lastMsg.senderId,
                content: lastMsg.content.slice(0, 120),
                mediaCount: lastMsg.media.length,
                createdAt: lastMsg.createdAt,
              }
            : null,
        };
      });
    res.json({ conversations: list });
  });

  router.post('/conversations', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const schema = z.object({
      type: z.enum(['direct', 'group']),
      participantIds: z.array(z.string()).min(1).max(40),
      name: z.string().max(80).optional(),
      description: z.string().max(260).optional(),
      requireApproval: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Dados da conversa inválidos.' });
      return;
    }

    const uniqueParticipants = Array.from(new Set([me.id, ...parsed.data.participantIds]));
    if (parsed.data.type === 'direct') {
      const otherId = uniqueParticipants.find((id) => id !== me.id);
      const other = store.data.users.find((u) => u.id === otherId && !u.isDeactivated);
      if (!other || isBlockedBetween(me, other)) {
        res.status(403).json({ error: 'Não é possível iniciar conversa com este utilizador.' });
        return;
      }
      const existing = store.data.conversations.find(
        (c) =>
          c.type === 'direct' &&
          c.participantIds.length === 2 &&
          c.participantIds.includes(me.id) &&
          c.participantIds.includes(other.id)
      );
      if (existing) {
        res.json({ conversation: existing, existing: true });
        return;
      }
    }

    const now = new Date().toISOString();
    const conv = {
      id: generateId('conv'),
      type: parsed.data.type,
      name:
        parsed.data.type === 'group'
          ? sanitizeText(parsed.data.name || 'Novo Grupo', 80)
          : 'Conversa individual',
      description: sanitizeText(parsed.data.description || '', 260),
      participantIds: uniqueParticipants,
      adminIds: [me.id],
      moderatorIds: [],
      pendingMemberIds: [],
      requireApproval: Boolean(parsed.data.requireApproval),
      onlyAdminsCanPost: false,
      inviteCode: generateToken(6),
      pinnedMessageIds: [],
      mutedBy: [],
      archivedBy: [],
      readBy: { [me.id]: now },
      changeLog:
        parsed.data.type === 'group'
          ? [{ id: generateId('gcl'), actorId: me.id, action: 'Grupo criado.', createdAt: now }]
          : [],
      lastMessageAt: now,
      createdAt: now,
    };
    store.data.conversations.unshift(conv);

    if (conv.type === 'group') {
      for (const uid of uniqueParticipants.filter((id) => id !== me.id)) {
        const ntf = store.addNotification({
          userId: uid,
          category: 'group_invite',
          actorId: me.id,
          title: `Adicionado ao grupo "${conv.name}"`,
          body: `${me.displayName} criou uma conversa de grupo.`,
          targetType: 'conversation',
          targetId: conv.id,
        });
        if (ntf) realtimeHub.broadcastToUsers([uid], { type: 'notification:created', notification: ntf });
      }
    }
    store.save();
    res.status(201).json({ conversation: conv });
  });

  router.patch('/conversations/:id', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const conv = store.data.conversations.find((c) => c.id === req.params.id);
    if (!conv || !conv.adminIds.includes(me.id)) {
      res.status(403).json({ error: 'Apenas administradores do grupo podem alterar definições.' });
      return;
    }
    const changes: string[] = [];
    if (typeof req.body?.name === 'string') {
      conv.name = sanitizeText(req.body.name, 80);
      changes.push(`Nome alterado para "${conv.name}".`);
    }
    if (typeof req.body?.description === 'string') {
      conv.description = sanitizeText(req.body.description, 260);
      changes.push('Descrição atualizada.');
    }
    if (typeof req.body?.requireApproval === 'boolean') {
      conv.requireApproval = req.body.requireApproval;
      changes.push(`Aprovação de novos membros ${conv.requireApproval ? 'ativada' : 'desativada'}.`);
    }
    if (typeof req.body?.onlyAdminsCanPost === 'boolean') {
      conv.onlyAdminsCanPost = req.body.onlyAdminsCanPost;
      changes.push(`Permissão de envio restrita a admins: ${conv.onlyAdminsCanPost ? 'sim' : 'não'}.`);
    }
    for (const action of changes) {
      conv.changeLog.unshift({ id: generateId('gcl'), actorId: me.id, action, createdAt: new Date().toISOString() });
    }
    store.save();
    res.json({ conversation: conv });
  });

  router.post('/conversations/:id/mute', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const conv = store.data.conversations.find((c) => c.id === req.params.id && c.participantIds.includes(me.id));
    if (!conv) {
      res.status(404).json({ error: 'Conversa não encontrada.' });
      return;
    }
    const muted = conv.mutedBy.includes(me.id);
    conv.mutedBy = muted ? conv.mutedBy.filter((id) => id !== me.id) : [...conv.mutedBy, me.id];
    store.save();
    res.json({ muted: !muted });
  });

  router.post('/conversations/:id/archive', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const conv = store.data.conversations.find((c) => c.id === req.params.id && c.participantIds.includes(me.id));
    if (!conv) {
      res.status(404).json({ error: 'Conversa não encontrada.' });
      return;
    }
    const archived = conv.archivedBy.includes(me.id);
    conv.archivedBy = archived ? conv.archivedBy.filter((id) => id !== me.id) : [...conv.archivedBy, me.id];
    store.save();
    res.json({ archived: !archived });
  });

  router.post('/conversations/:id/leave', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const conv = store.data.conversations.find((c) => c.id === req.params.id && c.type === 'group');
    if (!conv) {
      res.status(404).json({ error: 'Grupo não encontrado.' });
      return;
    }
    conv.participantIds = conv.participantIds.filter((id) => id !== me.id);
    conv.adminIds = conv.adminIds.filter((id) => id !== me.id);
    conv.moderatorIds = conv.moderatorIds.filter((id) => id !== me.id);
    conv.changeLog.unshift({
      id: generateId('gcl'),
      actorId: me.id,
      action: `${me.displayName} saiu do grupo.`,
      createdAt: new Date().toISOString(),
    });
    store.save();
    res.json({ ok: true });
  });

  router.post('/conversations/:id/approve/:userId', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const conv = store.data.conversations.find((c) => c.id === req.params.id);
    if (!conv || (!conv.adminIds.includes(me.id) && !conv.moderatorIds.includes(me.id))) {
      res.status(403).json({ error: 'Sem permissão para aprovar membros.' });
      return;
    }
    const uid = req.params.userId;
    const approve = req.body?.approve !== false;
    conv.pendingMemberIds = conv.pendingMemberIds.filter((id) => id !== uid);
    if (approve && !conv.participantIds.includes(uid)) {
      conv.participantIds.push(uid);
      const u = store.data.users.find((x) => x.id === uid);
      conv.changeLog.unshift({
        id: generateId('gcl'),
        actorId: me.id,
        action: `${u?.displayName || 'Membro'} aprovado no grupo.`,
        createdAt: new Date().toISOString(),
      });
    }
    store.save();
    res.json({ conversation: conv });
  });

  router.get('/conversations/:id/messages', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const conv = store.data.conversations.find((c) => c.id === req.params.id);
    if (!conv || !conv.participantIds.includes(me.id)) {
      res.status(403).json({ error: 'Sem acesso a esta conversa.' });
      return;
    }
    const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const msgs = store.data.messages
      .filter((m) => m.conversationId === conv.id && (!query || m.content.toLowerCase().includes(query)))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((m) => {
        const sender = store.data.users.find((u) => u.id === m.senderId);
        return {
          ...m,
          sender: sender
            ? { id: sender.id, displayName: sender.displayName, username: sender.username, avatarUrl: sender.avatarUrl, avatarColor: sender.avatarColor }
            : null,
        };
      });
    res.json({ messages: msgs });
  });

  router.post('/conversations/:id/messages', requireAuth, writeLimiter, (req: AuthRequest, res) => {
    const me = req.user!;
    const conv = store.data.conversations.find((c) => c.id === req.params.id);
    if (!conv || !conv.participantIds.includes(me.id)) {
      res.status(403).json({ error: 'Sem acesso a esta conversa.' });
      return;
    }
    if (conv.type === 'group' && conv.onlyAdminsCanPost && !conv.adminIds.includes(me.id)) {
      res.status(403).json({ error: 'Apenas administradores podem enviar mensagens neste grupo.' });
      return;
    }
    const content = sanitizeText(req.body?.content || '', 2500);
    const rawMedia = Array.isArray(req.body?.media) ? req.body.media : [];
    const safeMedia: MediaAttachment[] = [];
    for (const m of rawMedia.slice(0, 4)) {
      if (m && typeof m.url === 'string' && isSafeHttpUrl(m.url)) {
        safeMedia.push({
          id: sanitizeText(m.id, 40) || generateId('att'),
          url: m.url,
          type: ['image', 'video', 'document', 'voice'].includes(m.type) ? m.type : 'document',
          name: sanitizeText(m.name, 80) || 'anexo',
          mimeType: sanitizeText(m.mimeType, 60) || 'application/octet-stream',
          sizeBytes: Number(m.sizeBytes) || 0,
          durationSec: typeof m.durationSec === 'number' ? m.durationSec : undefined,
        });
      }
    }
    if (!content && safeMedia.length === 0) {
      res.status(400).json({ error: 'Escreva uma mensagem ou anexe um ficheiro.' });
      return;
    }

    const now = new Date().toISOString();
    const message: MessageRecord = {
      id: generateId('msg'),
      conversationId: conv.id,
      senderId: me.id,
      content,
      media: safeMedia,
      replyToId: typeof req.body?.replyToId === 'string' ? req.body.replyToId : undefined,
      reactions: {},
      status: 'delivered',
      isPinned: false,
      isEdited: false,
      isDeleted: false,
      createdAt: now,
      updatedAt: now,
    };
    store.data.messages.push(message);
    conv.lastMessageAt = now;
    conv.readBy[me.id] = now;
    store.save();

    const payload = {
      ...message,
      sender: {
        id: me.id,
        displayName: me.displayName,
        username: me.username,
        avatarUrl: me.avatarUrl,
        avatarColor: me.avatarColor,
      },
    };

    realtimeHub.broadcastToUsers(conv.participantIds, {
      type: 'message:created',
      conversationId: conv.id,
      message: payload,
    });

    for (const uid of conv.participantIds.filter((id) => id !== me.id && !conv.mutedBy.includes(id))) {
      const ntf = store.addNotification({
        userId: uid,
        category: 'message',
        actorId: me.id,
        title: conv.type === 'group' ? `${me.displayName} em ${conv.name}` : `Nova mensagem de ${me.displayName}`,
        body: content || 'Anexo enviado',
        targetType: 'conversation',
        targetId: conv.id,
      });
      if (ntf) realtimeHub.broadcastToUsers([uid], { type: 'notification:created', notification: ntf });
    }

    res.status(201).json({ message: payload });
  });

  router.post('/conversations/:id/read', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const conv = store.data.conversations.find((c) => c.id === req.params.id && c.participantIds.includes(me.id));
    if (!conv) {
      res.status(404).json({ error: 'Conversa não encontrada.' });
      return;
    }
    const now = new Date().toISOString();
    conv.readBy[me.id] = now;
    if (me.privacy.readReceipts) {
      store.data.messages
        .filter((m) => m.conversationId === conv.id && m.senderId !== me.id && m.status !== 'read')
        .forEach((m) => (m.status = 'read'));
      realtimeHub.broadcastToUsers(conv.participantIds, {
        type: 'message:read',
        conversationId: conv.id,
        userId: me.id,
        readAt: now,
      });
    }
    store.save();
    res.json({ ok: true });
  });

  router.patch('/messages/:id', requireAuth, (req: AuthRequest, res) => {
    const msg = store.data.messages.find((m) => m.id === req.params.id && !m.isDeleted);
    if (!msg) {
      res.status(404).json({ error: 'Mensagem não encontrada.' });
      return;
    }
    if (msg.senderId !== req.user!.id) {
      res.status(403).json({ error: 'Apenas o autor pode editar esta mensagem.' });
      return;
    }
    const content = sanitizeText(req.body?.content, 2500);
    if (!content) {
      res.status(400).json({ error: 'Mensagem vazia.' });
      return;
    }
    msg.content = content;
    msg.isEdited = true;
    msg.updatedAt = new Date().toISOString();
    store.save();

    const conv = store.data.conversations.find((c) => c.id === msg.conversationId);
    if (conv) {
      realtimeHub.broadcastToUsers(conv.participantIds, {
        type: 'message:updated',
        conversationId: conv.id,
        message: msg,
      });
    }
    res.json({ message: msg });
  });

  router.delete('/messages/:id', requireAuth, (req: AuthRequest, res) => {
    const msg = store.data.messages.find((m) => m.id === req.params.id);
    if (!msg) {
      res.status(404).json({ error: 'Mensagem não encontrada.' });
      return;
    }
    const conv = store.data.conversations.find((c) => c.id === msg.conversationId);
    const canDelete =
      msg.senderId === req.user!.id ||
      (conv && conv.adminIds.includes(req.user!.id)) ||
      req.user!.role === 'admin';
    if (!canDelete) {
      res.status(403).json({ error: 'Sem permissão para eliminar.' });
      return;
    }
    msg.isDeleted = true;
    msg.content = 'Mensagem eliminada.';
    msg.media = [];
    store.save();
    if (conv) {
      realtimeHub.broadcastToUsers(conv.participantIds, {
        type: 'message:deleted',
        conversationId: conv.id,
        messageId: msg.id,
      });
    }
    res.json({ ok: true });
  });

  router.post('/messages/:id/react', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const msg = store.data.messages.find((m) => m.id === req.params.id && !m.isDeleted);
    if (!msg) {
      res.status(404).json({ error: 'Mensagem não encontrada.' });
      return;
    }
    const conv = store.data.conversations.find((c) => c.id === msg.conversationId);
    if (!conv || !conv.participantIds.includes(me.id)) {
      res.status(403).json({ error: 'Sem acesso.' });
      return;
    }
    const emoji = sanitizeText(req.body?.emoji || 'gosto', 8) || 'gosto';
    const current = msg.reactions[emoji] || [];
    msg.reactions[emoji] = current.includes(me.id)
      ? current.filter((id) => id !== me.id)
      : [...current, me.id];
    store.save();
    realtimeHub.broadcastToUsers(conv.participantIds, {
      type: 'message:reaction',
      conversationId: conv.id,
      messageId: msg.id,
      reactions: msg.reactions,
    });
    res.json({ reactions: msg.reactions });
  });

  router.post('/messages/:id/pin', requireAuth, (req: AuthRequest, res) => {
    const msg = store.data.messages.find((m) => m.id === req.params.id && !m.isDeleted);
    if (!msg) {
      res.status(404).json({ error: 'Mensagem não encontrada.' });
      return;
    }
    const conv = store.data.conversations.find((c) => c.id === msg.conversationId && c.participantIds.includes(req.user!.id));
    if (!conv) {
      res.status(403).json({ error: 'Sem acesso.' });
      return;
    }
    msg.isPinned = !msg.isPinned;
    conv.pinnedMessageIds = msg.isPinned
      ? Array.from(new Set([...conv.pinnedMessageIds, msg.id]))
      : conv.pinnedMessageIds.filter((id) => id !== msg.id);
    store.save();
    res.json({ isPinned: msg.isPinned });
  });

  router.post('/messages/:id/forward', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const msg = store.data.messages.find((m) => m.id === req.params.id && !m.isDeleted);
    const targetConv = store.data.conversations.find(
      (c) => c.id === req.body?.targetConversationId && c.participantIds.includes(me.id)
    );
    if (!msg || !targetConv) {
      res.status(404).json({ error: 'Mensagem ou conversa de destino inválida.' });
      return;
    }
    const now = new Date().toISOString();
    const copy: MessageRecord = {
      id: generateId('msg'),
      conversationId: targetConv.id,
      senderId: me.id,
      content: msg.content,
      media: msg.media,
      forwardedFromId: msg.id,
      reactions: {},
      status: 'delivered',
      isPinned: false,
      isEdited: false,
      isDeleted: false,
      createdAt: now,
      updatedAt: now,
    };
    store.data.messages.push(copy);
    targetConv.lastMessageAt = now;
    store.save();
    realtimeHub.broadcastToUsers(targetConv.participantIds, {
      type: 'message:created',
      conversationId: targetConv.id,
      message: {
        ...copy,
        sender: { id: me.id, displayName: me.displayName, username: me.username, avatarUrl: me.avatarUrl, avatarColor: me.avatarColor },
      },
    });
    res.status(201).json({ message: copy });
  });

  // ---------------------------------------------------------------------------
  // Communities
  // ---------------------------------------------------------------------------
  router.get('/communities', optionalAuth, (req: AuthRequest, res) => {
    const viewer = req.user;
    const list = store.data.communities.map((c) => {
      const isMember = viewer ? c.memberIds.includes(viewer.id) : false;
      const isPending = viewer ? c.pendingMemberIds.includes(viewer.id) : false;
      const isMod = viewer ? c.adminIds.includes(viewer.id) || c.moderatorIds.includes(viewer.id) : false;
      const postsCount = store.data.posts.filter((p) => p.communityId === c.id && !p.isRemoved).length;
      return {
        id: c.id,
        slug: c.slug,
        name: c.name,
        description: c.description,
        rules: c.rules,
        visibility: c.visibility,
        requireApproval: c.requireApproval,
        avatarColor: c.avatarColor,
        coverUrl: c.coverUrl,
        membersCount: c.memberIds.length,
        pendingCount: isMod ? c.pendingMemberIds.length : 0,
        pendingMembers: isMod
          ? c.pendingMemberIds
              .map((uid) => store.data.users.find((u) => u.id === uid))
              .filter(Boolean)
              .map((u) => store.toPublicUser(u!, viewer))
          : [],
        postsCount,
        isMember,
        isPending,
        isMod,
        conversationId: isMember ? c.conversationId : undefined,
        modLog: isMod ? c.modLog.slice(0, 12) : [],
        createdAt: c.createdAt,
      };
    });
    res.json({ communities: list });
  });

  router.post('/communities', requireAuth, writeLimiter, (req: AuthRequest, res) => {
    const me = req.user!;
    const schema = z.object({
      name: z.string().min(3).max(80),
      description: z.string().min(10).max(400),
      visibility: z.enum(['public', 'private']).default('public'),
      requireApproval: z.boolean().default(false),
      rules: z.array(z.string().max(180)).max(10).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Indique nome (mín. 3) e descrição (mín. 10 caracteres).' });
      return;
    }
    const slug = parsed.data.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || generateId('com');
    const now = new Date().toISOString();
    const community = {
      id: generateId('com'),
      slug,
      name: sanitizeText(parsed.data.name, 80),
      description: sanitizeText(parsed.data.description, 400),
      rules: (parsed.data.rules || ['Trate todos os membros com respeito.', 'Sem spam ou divulgação de dados pessoais.'])
        .map((r) => sanitizeText(r, 180))
        .filter(Boolean),
      visibility: parsed.data.visibility,
      requireApproval: parsed.data.visibility === 'private' ? true : parsed.data.requireApproval,
      avatarColor: '#0F766E',
      ownerId: me.id,
      adminIds: [me.id],
      moderatorIds: [],
      memberIds: [me.id],
      pendingMemberIds: [],
      inviteCode: generateToken(6),
      modLog: [{ id: generateId('cl'), actorId: me.id, action: 'Comunidade criada.', createdAt: now }],
      createdAt: now,
    };
    store.data.communities.unshift(community);
    store.save();
    res.status(201).json({ community });
  });

  router.post('/communities/:id/join', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const com = store.data.communities.find((c) => c.id === req.params.id);
    if (!com) {
      res.status(404).json({ error: 'Comunidade não encontrada.' });
      return;
    }
    if (com.memberIds.includes(me.id)) {
      com.memberIds = com.memberIds.filter((id) => id !== me.id);
      com.modLog.unshift({
        id: generateId('cl'),
        actorId: me.id,
        action: `${me.displayName} saiu da comunidade.`,
        createdAt: new Date().toISOString(),
      });
      store.save();
      res.json({ status: 'left' });
      return;
    }
    if (com.requireApproval || com.visibility === 'private') {
      if (!com.pendingMemberIds.includes(me.id)) com.pendingMemberIds.push(me.id);
      store.save();
      res.json({ status: 'pending' });
      return;
    }
    com.memberIds.push(me.id);
    store.save();
    res.json({ status: 'joined' });
  });

  router.post('/communities/:id/approve/:userId', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const com = store.data.communities.find((c) => c.id === req.params.id);
    if (!com || (!com.adminIds.includes(me.id) && !com.moderatorIds.includes(me.id))) {
      res.status(403).json({ error: 'Sem permissão de moderação.' });
      return;
    }
    const uid = req.params.userId;
    const approve = req.body?.approve !== false;
    com.pendingMemberIds = com.pendingMemberIds.filter((id) => id !== uid);
    if (approve && !com.memberIds.includes(uid)) {
      com.memberIds.push(uid);
      const u = store.data.users.find((x) => x.id === uid);
      com.modLog.unshift({
        id: generateId('cl'),
        actorId: me.id,
        action: `Pedido de ${u?.displayName || uid} aprovado.`,
        targetId: uid,
        createdAt: new Date().toISOString(),
      });
    }
    store.save();
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Notifications
  // ---------------------------------------------------------------------------
  router.get('/notifications', requireAuth, (req: AuthRequest, res) => {
    const me = req.user!;
    const items = store.data.notifications
      .filter((n) => n.userId === me.id)
      .slice(0, 60)
      .map((n) => {
        const actor = n.actorId ? store.data.users.find((u) => u.id === n.actorId) : undefined;
        return {
          ...n,
          actor: actor
            ? { id: actor.id, displayName: actor.displayName, username: actor.username, avatarUrl: actor.avatarUrl, avatarColor: actor.avatarColor }
            : null,
        };
      });
    const unreadCount = items.filter((n) => !n.isRead).length;
    res.json({ notifications: items, unreadCount });
  });

  router.post('/notifications/read-all', requireAuth, (req: AuthRequest, res) => {
    store.data.notifications
      .filter((n) => n.userId === req.user!.id)
      .forEach((n) => (n.isRead = true));
    store.save();
    res.json({ ok: true });
  });

  router.post('/notifications/:id/read', requireAuth, (req: AuthRequest, res) => {
    const ntf = store.data.notifications.find(
      (n) => n.id === req.params.id && n.userId === req.user!.id
    );
    if (ntf) {
      ntf.isRead = true;
      store.save();
    }
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Global Search (Privacy & Block Enforced)
  // ---------------------------------------------------------------------------
  router.get('/search', optionalAuth, (req: AuthRequest, res) => {
    const q = sanitizeText(req.query.q || '', 80).toLowerCase();
    const category = typeof req.query.category === 'string' ? req.query.category : 'all';
    const sort = req.query.sort === 'date' ? 'date' : 'relevance';
    const viewer = req.user;

    if (!q) {
      res.json({ users: [], posts: [], communities: [], hashtags: [], conversations: [] });
      return;
    }

    const users =
      category === 'all' || category === 'users'
        ? store.data.users
            .filter(
              (u) =>
                !u.isDeactivated &&
                u.role !== 'admin' &&
                !(viewer && isBlockedBetween(viewer, u)) &&
                (u.privacy.profileVisibility !== 'private' || u.id === viewer?.id) &&
                (u.displayName.toLowerCase().includes(q) ||
                  u.username.toLowerCase().includes(q) ||
                  u.bio.toLowerCase().includes(q))
            )
            .map((u) => store.toPublicUser(u, viewer))
        : [];

    let posts =
      category === 'all' || category === 'posts'
        ? store.data.posts
            .filter(
              (p) =>
                canViewPost(p, viewer) &&
                (p.content.toLowerCase().includes(q) ||
                  p.hashtags.some((t) => t.includes(q.replace(/^#/, ''))))
            )
            .map((p) => serializePost(p, viewer))
        : [];
    if (sort === 'date') {
      posts = posts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    const communities =
      category === 'all' || category === 'communities'
        ? store.data.communities
            .filter(
              (c) =>
                (c.visibility === 'public' || (viewer && c.memberIds.includes(viewer.id))) &&
                (c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q))
            )
            .map((c) => ({ id: c.id, name: c.name, description: c.description, visibility: c.visibility, membersCount: c.memberIds.length }))
        : [];

    const tagSet = new Map<string, number>();
    if (category === 'all' || category === 'hashtags') {
      store.data.posts
        .filter((p) => canViewPost(p, viewer))
        .forEach((p) => {
          p.hashtags
            .filter((t) => t.includes(q.replace(/^#/, '')))
            .forEach((t) => tagSet.set(t, (tagSet.get(t) || 0) + 1));
        });
    }
    const hashtags = Array.from(tagSet.entries()).map(([tag, count]) => ({ tag, count }));

    const conversations =
      viewer && (category === 'all' || category === 'conversations')
        ? store.data.conversations
            .filter(
              (c) =>
                c.participantIds.includes(viewer.id) &&
                c.name.toLowerCase().includes(q)
            )
            .map((c) => ({ id: c.id, name: c.name, type: c.type }))
        : [];

    res.json({ users, posts, communities, hashtags, conversations });
  });

  // ---------------------------------------------------------------------------
  // Reports & Appeals
  // ---------------------------------------------------------------------------
  router.post('/reports', requireAuth, writeLimiter, (req: AuthRequest, res) => {
    const schema = z.object({
      targetType: z.enum(['user', 'post', 'comment', 'message', 'group', 'community', 'file']),
      targetId: z.string().min(2).max(80),
      targetSummary: z.string().min(2).max(160),
      category: z.enum([
        'spam',
        'assedio',
        'discurso_odio',
        'fraude',
        'violencia',
        'dados_pessoais',
        'seguranca_menores',
        'outro',
      ]),
      description: z.string().min(6).max(600),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Descreva o motivo da denúncia (mín. 6 caracteres).' });
      return;
    }
    const now = new Date().toISOString();
    const report = {
      id: generateId('rep'),
      reporterId: req.user!.id,
      ...parsed.data,
      description: sanitizeText(parsed.data.description, 600),
      targetSummary: sanitizeText(parsed.data.targetSummary, 160),
      status: 'pending' as const,
      createdAt: now,
      updatedAt: now,
    };
    store.data.reports.unshift(report);
    store.addAudit({
      actorId: req.user!.id,
      actorLabel: `@${req.user!.username}`,
      action: 'Nova denúncia submetida',
      targetType: report.targetType,
      targetId: report.targetId,
      severity: report.category === 'seguranca_menores' || report.category === 'violencia' ? 'critical' : 'warning',
      details: `Categoria: ${report.category}`,
      ipMasked: maskIp(req.ip),
    });
    res.status(201).json({ report });
  });

  // ---------------------------------------------------------------------------
  // Admin Console (Strictly Protected by requireAdmin + 2FA)
  // ---------------------------------------------------------------------------
  router.get('/admin/overview', requireAdmin, (_req, res) => {
    const activeUsers = store.data.users.filter((u) => !u.isDeactivated && u.role !== 'admin');
    const pendingReports = store.data.reports.filter((r) => r.status === 'pending' || r.status === 'appealed');
    res.json({
      metrics: {
        usersTotal: activeUsers.length,
        suspendedUsers: activeUsers.filter((u) => u.isSuspended).length,
        postsTotal: store.data.posts.filter((p) => !p.isRemoved).length,
        commentsTotal: store.data.comments.filter((c) => !c.isRemoved).length,
        communitiesTotal: store.data.communities.length,
        pendingReports: pendingReports.length,
        activeSessions: store.data.sessions.length,
      },
      recentAudit: store.data.auditLogs.slice(0, 10),
    });
  });

  router.get('/admin/users', requireAdmin, (_req, res) => {
    const users = store.data.users
      .filter((u) => u.role !== 'admin')
      .map((u) => ({
        id: u.id,
        username: u.username,
        displayName: u.displayName,
        email: u.email,
        role: u.role,
        isVerified: u.isVerified,
        isSuspended: u.isSuspended,
        suspendedReason: u.suspendedReason,
        isDeactivated: u.isDeactivated,
        createdAt: u.createdAt,
        postsCount: store.data.posts.filter((p) => p.authorId === u.id && !p.isRemoved).length,
      }));
    res.json({ users });
  });

  router.patch('/admin/users/:id', requireAdmin, (req: AuthRequest, res) => {
    const target = store.data.users.find((u) => u.id === req.params.id && u.role !== 'admin');
    if (!target) {
      res.status(404).json({ error: 'Utilizador não encontrado.' });
      return;
    }
    const admin = req.user!;
    const actions: string[] = [];
    if (typeof req.body?.isSuspended === 'boolean') {
      target.isSuspended = req.body.isSuspended;
      target.suspendedReason = sanitizeText(req.body.suspendedReason || '', 180) || undefined;
      if (target.isSuspended) {
        const sess = store.data.sessions.filter((s) => s.userId === target.id);
        for (const s of sess) realtimeHub.disconnectSession(s.id);
        store.data.sessions = store.data.sessions.filter((s) => s.userId !== target.id);
      }
      actions.push(target.isSuspended ? 'Conta suspensa' : 'Suspensão removida');
    }
    if (req.body?.role === 'user' || req.body?.role === 'moderator') {
      target.role = req.body.role;
      actions.push(`Função alterada para ${target.role}`);
    }
    store.addAudit({
      actorId: admin.id,
      actorLabel: admin.email,
      action: actions.join(' · ') || 'Perfil revisto',
      targetType: 'user',
      targetId: target.id,
      severity: target.isSuspended ? 'critical' : 'warning',
      details: target.suspendedReason || 'Ação administrativa registada.',
      ipMasked: maskIp(req.ip),
    });
    res.json({ ok: true, user: { id: target.id, role: target.role, isSuspended: target.isSuspended } });
  });

  router.get('/admin/reports', requireAdmin, (_req, res) => {
    const reports = store.data.reports.map((r) => {
      const reporter = store.data.users.find((u) => u.id === r.reporterId);
      return {
        ...r,
        reporterName: reporter ? `@${reporter.username}` : 'Utilizador',
      };
    });
    res.json({ reports });
  });

  router.patch('/admin/reports/:id', requireAdmin, (req: AuthRequest, res) => {
    const report = store.data.reports.find((r) => r.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: 'Denúncia não encontrada.' });
      return;
    }
    const allowed = ['pending', 'reviewing', 'resolved_action', 'resolved_dismissed', 'appealed'];
    if (typeof req.body?.status === 'string' && allowed.includes(req.body.status)) {
      report.status = req.body.status as typeof report.status;
    }
    if (typeof req.body?.decisionNote === 'string') {
      report.decisionNote = sanitizeText(req.body.decisionNote, 300);
    }
    if (req.body?.removeContent === true) {
      if (report.targetType === 'post') {
        const p = store.data.posts.find((x) => x.id === report.targetId);
        if (p) p.isRemoved = true;
      } else if (report.targetType === 'comment') {
        const c = store.data.comments.find((x) => x.id === report.targetId);
        if (c) c.isRemoved = true;
      } else if (report.targetType === 'message') {
        const m = store.data.messages.find((x) => x.id === report.targetId);
        if (m) {
          m.isDeleted = true;
          m.content = '[Removida pela moderação]';
        }
      }
    }
    report.assignedAdminId = req.user!.id;
    report.updatedAt = new Date().toISOString();
    store.addAudit({
      actorId: req.user!.id,
      actorLabel: req.user!.email,
      action: `Denúncia ${report.id} atualizada (${report.status})`,
      targetType: 'report',
      targetId: report.id,
      severity: report.status === 'resolved_action' ? 'warning' : 'info',
      details: report.decisionNote || 'Decisão registada pela moderação.',
      ipMasked: maskIp(req.ip),
    });
    res.json({ report });
  });

  router.get('/admin/posts', requireAdmin, (_req, res) => {
    const posts = store.data.posts.slice(0, 80).map((p) => {
      const a = store.data.users.find((u) => u.id === p.authorId);
      return {
        id: p.id,
        authorUsername: a?.username || 'desconhecido',
        content: p.content.slice(0, 140),
        audience: p.audience,
        isRemoved: p.isRemoved,
        createdAt: p.createdAt,
      };
    });
    res.json({ posts });
  });

  router.delete('/admin/posts/:id', requireAdmin, (req: AuthRequest, res) => {
    const p = store.data.posts.find((x) => x.id === req.params.id);
    if (!p) {
      res.status(404).json({ error: 'Publicação não encontrada.' });
      return;
    }
    p.isRemoved = !p.isRemoved;
    store.addAudit({
      actorId: req.user!.id,
      actorLabel: req.user!.email,
      action: p.isRemoved ? 'Publicação ocultada' : 'Publicação restaurada',
      targetType: 'post',
      targetId: p.id,
      severity: 'warning',
      details: 'Ação de moderação direta.',
      ipMasked: maskIp(req.ip),
    });
    res.json({ isRemoved: p.isRemoved });
  });

  router.get('/admin/comments', requireAdmin, (_req, res) => {
    const comments = store.data.comments.slice(0, 80).map((c) => {
      const a = store.data.users.find((u) => u.id === c.authorId);
      return {
        id: c.id,
        postId: c.postId,
        authorUsername: a?.username || 'desconhecido',
        content: c.content.slice(0, 140),
        isRemoved: c.isRemoved,
        createdAt: c.createdAt,
      };
    });
    res.json({ comments });
  });

  router.delete('/admin/comments/:id', requireAdmin, (req: AuthRequest, res) => {
    const c = store.data.comments.find((x) => x.id === req.params.id);
    if (!c) {
      res.status(404).json({ error: 'Comentário não encontrado.' });
      return;
    }
    c.isRemoved = !c.isRemoved;
    store.save();
    res.json({ isRemoved: c.isRemoved });
  });

  router.get('/admin/communities', requireAdmin, (_req, res) => {
    const communities = store.data.communities.map((c) => ({
      id: c.id,
      name: c.name,
      visibility: c.visibility,
      membersCount: c.memberIds.length,
      pendingCount: c.pendingMemberIds.length,
      createdAt: c.createdAt,
    }));
    res.json({ communities });
  });

  router.get('/admin/filters', requireAdmin, (_req, res) => {
    res.json({
      globalWordFilters: store.data.adminConfig.globalWordFilters,
      autoModEnabled: store.data.adminConfig.autoModEnabled,
      spamRateLimitPerMinute: store.data.adminConfig.spamRateLimitPerMinute,
    });
  });

  router.put('/admin/filters', requireAdmin, (req: AuthRequest, res) => {
    if (Array.isArray(req.body?.globalWordFilters)) {
      store.data.adminConfig.globalWordFilters = req.body.globalWordFilters
        .map((w: unknown) => sanitizeText(w, 40).toLowerCase())
        .filter(Boolean)
        .slice(0, 100);
    }
    if (typeof req.body?.autoModEnabled === 'boolean') {
      store.data.adminConfig.autoModEnabled = req.body.autoModEnabled;
    }
    if (typeof req.body?.spamRateLimitPerMinute === 'number') {
      store.data.adminConfig.spamRateLimitPerMinute = Math.max(2, Math.min(60, Math.round(req.body.spamRateLimitPerMinute)));
    }
    store.addAudit({
      actorId: req.user!.id,
      actorLabel: req.user!.email,
      action: 'Filtros automáticos atualizados',
      targetType: 'config',
      severity: 'info',
      details: `${store.data.adminConfig.globalWordFilters.length} termos ativos.`,
      ipMasked: maskIp(req.ip),
    });
    res.json({
      globalWordFilters: store.data.adminConfig.globalWordFilters,
      autoModEnabled: store.data.adminConfig.autoModEnabled,
      spamRateLimitPerMinute: store.data.adminConfig.spamRateLimitPerMinute,
    });
  });

  router.get('/admin/audit', requireAdmin, (_req, res) => {
    res.json({ logs: store.data.auditLogs.slice(0, 120) });
  });

  router.put('/admin/legal', requireAdmin, (req: AuthRequest, res) => {
    if (typeof req.body?.privacyPolicy === 'string' && req.body.privacyPolicy.trim().length > 20) {
      store.data.legal.privacyPolicy = sanitizeText(req.body.privacyPolicy, 12000);
    }
    if (typeof req.body?.termsOfUse === 'string' && req.body.termsOfUse.trim().length > 20) {
      store.data.legal.termsOfUse = sanitizeText(req.body.termsOfUse, 12000);
    }
    store.data.legal.updatedAt = new Date().toISOString();
    store.data.legal.updatedBy = req.user!.email;
    store.addAudit({
      actorId: req.user!.id,
      actorLabel: req.user!.email,
      action: 'Documentos legais atualizados',
      targetType: 'legal',
      severity: 'warning',
      details: 'Política de Privacidade e/ou Termos de Utilização editados.',
      ipMasked: maskIp(req.ip),
    });
    res.json({ legal: store.data.legal });
  });

  return router;
}
