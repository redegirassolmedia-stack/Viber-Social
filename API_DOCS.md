# Documentação da API — Viber Social

Todas as rotas estão montadas em `/api` com validação de entrada (`zod`), proteção contra XSS/traversal, cabeçalhos de segurança (`X-Content-Type-Options: nosniff`, `Referrer-Policy`) e limitação de taxa (*rate limiting*).

Autenticação: cabeçalho `Authorization: Bearer <token>`.

## Autenticação e Sessões
- `POST /api/auth/register` — Cria conta (`displayName`, `username`, `identifier`, `password`, `acceptedTerms`).
- `POST /api/auth/login` — Inicia sessão (suporta `totpCode` quando 2FA está ativo).
- `POST /api/auth/demo` — Abre sessão na conta fictícia não privilegiada de demonstração.
- `POST /api/auth/verify` — Confirma código de 6 dígitos.
- `POST /api/auth/recover/request` — Gera código temporário de recuperação (15 min).
- `POST /api/auth/recover/reset` — Redefine palavra-passe e revoga sessões anteriores.
- `POST /api/auth/logout` — Encerra sessão atual e desliga WebSocket.
- `GET /api/auth/me` — Devolve perfil autenticado (sem hash nem segredo TOTP).
- `GET /api/auth/sessions` — Lista sessões ativas.
- `DELETE /api/auth/sessions/:id` — Encerra uma sessão específica remotamente.

## Administração (requer `role: admin` + sessão `mfaVerified: true`)
- `GET /api/admin/status` — Estado de configuração inicial e 2FA.
- `POST /api/admin/claim` — Configuração única inicial (bloqueada após concluída ou com `VIBER_ADMIN_PASSWORD`).
- `POST /api/admin/login` — Autenticação administrativa com verificação TOTP 2FA.
- `GET /api/admin/overview` — Métricas agregadas e últimos registos de auditoria.
- `GET /api/admin/users` / `PATCH /api/admin/users/:id` — Gestão de utilizadores, funções e suspensões.
- `GET /api/admin/reports` / `PATCH /api/admin/reports/:id` — Revisão e decisão sobre denúncias.
- `GET /api/admin/posts` / `DELETE /api/admin/posts/:id` — Ocultar/restaurar publicações.
- `GET /api/admin/comments` / `DELETE /api/admin/comments/:id` — Ocultar/restaurar comentários.
- `GET /api/admin/filters` / `PUT /api/admin/filters` — Filtros automáticos e limite anti-spam.
- `GET /api/admin/audit` — Histórico de auditoria.
- `PUT /api/admin/legal` — Atualiza Política de Privacidade e Termos de Utilização.

## Feed, Comentários e Utilizadores
- `GET /api/feed?mode=chronological|recommended&communityId=&hashtag=&saved=true`
- `POST /api/posts`, `PATCH /api/posts/:id`, `DELETE /api/posts/:id`
- `POST /api/posts/:id/react`, `/bookmark`, `/share`, `/hide`, `/not-interested`
- `GET /api/posts/:id/comments`, `POST /api/posts/:id/comments`
- `PATCH /api/comments/:id`, `DELETE /api/comments/:id`, `POST /api/comments/:id/react`
- `GET /api/users`, `GET /api/users/:username`, `PATCH /api/users/me`
- `POST /api/users/:id/follow`, `/connect`, `/block`, `/mute`
- `GET /api/users/me/export` (Exportação RGPD JSON) e `DELETE /api/users/me`

## Mensagens em Tempo Real (`/api` + WebSocket `/ws`)
- `GET /api/conversations`, `POST /api/conversations`, `PATCH /api/conversations/:id`
- `GET /api/conversations/:id/messages?q=`, `POST /api/conversations/:id/messages`
- `POST /api/conversations/:id/read`, `/mute`, `/archive`, `/leave`, `/approve/:userId`
- `PATCH /api/messages/:id`, `DELETE /api/messages/:id`, `POST /api/messages/:id/react`, `/pin`, `/forward`
- **Eventos WebSocket (`/ws`)**: `auth`, `auth:ok`, `message:created`, `message:updated`, `message:deleted`, `message:reaction`, `message:read`, `typing:update`, `presence:update`, `notification:created`.

## Comunidades, Notificações, Pesquisa e Ficheiros
- `GET /api/communities`, `POST /api/communities`, `POST /api/communities/:id/join`, `/approve/:userId`
- `GET /api/notifications`, `POST /api/notifications/read-all`, `POST /api/notifications/:id/read`
- `GET /api/search?q=&category=&sort=`
- `POST /api/reports`
- `POST /api/uploads` (validação MIME + magic bytes + limite 5 MB) e `GET /api/uploads/:filename`
- `GET /api/legal` e `GET /api/health`
