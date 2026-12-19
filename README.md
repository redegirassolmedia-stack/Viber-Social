# Viber Social

Aplicação web social responsiva com identidade visual original, combinando **feed social transparente**, **comunidades moderadas** e **mensagens instantâneas em tempo real via WebSockets**, construída com privacidade por defeito e preparada para conformidade RGPD (UE).

## Funcionalidades incluídas no MVP

- **Autenticação e sessões seguras**: Registo por e-mail ou telefone, palavras-passe cifradas com `scrypt` (sal aleatório único + comparação temporal constante), tokens de sessão aleatórios guardados em hash `SHA-256` no servidor e mantidos apenas em memória no cliente, recuperação por código temporário, gestão de sessões ativas e alerta de login em novo dispositivo.
- **Painel administrativo separado**: Configuração inicial única (*first-run claim*) ou override por `VIBER_ADMIN_PASSWORD`, protegido por **2FA TOTP (RFC 6238)** real, fila de denúncias, suspensão/gestão de utilizadores, moderação de publicações/comentários, filtros automáticos de palavras, registos de auditoria e edição em direto da Política de Privacidade e Termos de Utilização.
- **Feed social transparente**: Publicações com texto, imagens validadas, ligações seguras, localização opcional, hashtags, menções, audiência configurável (Pública, Seguidores, Ligações, Comunidade, Apenas eu), reações, comentários aninhados (profundidade ≤ 2), partilhas, guardados, ocultar/"não tenho interesse" e alternância entre ordem **cronológica** e **recomendada com explicação**.
- **Mensagens em tempo real (WebSockets)**: Conversas individuais e em grupo, respostas, reações, mensagens fixadas, edição/eliminação, reencaminhamento, pesquisa na conversa, indicador de escrita, recibos de leitura configuráveis, arquivo/silenciamento, anexos validados (imagens/documentos até 5 MB) e gravação de mensagens de voz com consentimento de microfone.
- **Comunidades, notificações e pesquisa**: Comunidades públicas e privadas com aprovação de membros e registo de moderação; notificações por categoria com pré-visualização oculta por defeito e horário de silêncio; pesquisa global com respeito rigoroso por contas privadas e bloqueios.
- **RGPD e PWA opcional**: Exportação integral dos dados em JSON, desativação ou eliminação com anonimização, consentimentos explícitos, manifesto Web App, ícones PNG (`192x192`, `512x512`, `maskable`, `apple-touch-icon`) e service worker que **nunca guarda mensagens privadas ou rotas `/api/` em cache público**.

> **Nota de MVP e segurança**: As chamadas de vídeo em direto, a encriptação ponta a ponta auditada (ex.: Signal/MLS) e a sincronização automática de contactos estão intencionalmente desativadas nesta primeira versão e reservadas para fases futuras.

## Instalação e execução

```bash
npm install
cp .env.example .env
# Opcional: defina VIBER_ADMIN_PASSWORD em .env antes de partilhar ou publicar.
npm run dev
```

Compilação para produção:

```bash
npm run build
npm start
```

Testes de segurança básicos:

```bash
npm test
```

## Variáveis de ambiente

- `VIBER_ADMIN_PASSWORD` — Palavra-passe administrativa opcional (se vazia no primeiro arranque, o painel disponibiliza um formulário único de configuração inicial).
- `VIBER_ADMIN_EMAIL` — E-mail da conta administrativa (predefinido: `admin@vibersocial.example`).
- `VIBER_DATA_DIR` — Diretório para persistência atómica dos dados e ficheiros enviados (predefinido: `./data`).
