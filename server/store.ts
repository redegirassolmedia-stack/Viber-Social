import fs from 'node:fs';
import path from 'node:path';
import type {
  AuditLogEntry,
  CommentRecord,
  ConversationRecord,
  DatabaseSchema,
  MessageRecord,
  NotificationCategory,
  NotificationRecord,
  NotificationSettings,
  PostRecord,
  PrivacySettings,
  PublicUser,
  UserRecord,
} from './types.ts';
import { generateId, hashPassword } from './crypto.ts';

const DATA_DIR = path.resolve(process.env.VIBER_DATA_DIR || './data');
const DB_FILE = path.join(DATA_DIR, 'viber-db.json');

// Generated asset URLs (served as static files, never imported in server code)
const ASSETS = {
  heroCourtyard: '/src/assets/images/hero_community_gathering_1797706552318.jpg',
  lisbonArchitecture: '/src/assets/images/post_lisbon_architecture_1797706553323.jpg',
  coastalTrail: '/src/assets/images/post_coastal_trail_1797706553478.jpg',
  avatarSofia: '/src/assets/images/avatar_sofia_1797706553457.jpg',
  avatarTiago: '/src/assets/images/avatar_tiago_1797706553474.jpg',
  avatarInes: '/src/assets/images/avatar_ines_1797706555277.jpg',
};

export function defaultNotificationSettings(): NotificationSettings {
  return {
    categories: {
      message: true,
      connection_request: true,
      follower: true,
      reaction: true,
      comment: true,
      mention: true,
      share: true,
      group_invite: true,
      security: true,
      account: true,
    },
    quietHoursEnabled: false,
    quietHoursStart: '22:30',
    quietHoursEnd: '07:30',
    browserPush: false,
    hideMessagePreview: true, // Privacidade por defeito
  };
}

export function defaultPrivacySettings(): PrivacySettings {
  return {
    profileVisibility: 'followers',
    readReceipts: true,
    showOnlineStatus: false, // Privacidade por defeito
    allowMessagesFrom: 'followers',
    defaultPostAudience: 'followers',
    allowCameraConsent: false,
    allowMicConsent: false,
    allowLocationConsent: false,
    allowContactsConsent: false,
    gdprMarketingConsent: false,
    gdprAnalyticsConsent: false,
    dataRetentionDays: 365,
    wordFilters: [],
  };
}

function isoHoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600_000).toISOString();
}

function createInitialSeed(): DatabaseSchema {
  const placeholderHash = hashPassword(generateId('demo_lock'));

  const users: UserRecord[] = [
    {
      id: 'usr_sofia',
      username: 'sofia.mendes',
      displayName: 'Sofia Mendes',
      email: 'sofia.mendes@vibersocial.example',
      phone: '+351 910 000 101',
      passwordHash: placeholderHash,
      role: 'user',
      avatarUrl: ASSETS.avatarSofia,
      coverUrl: ASSETS.lisbonArchitecture,
      avatarColor: '#0F766E',
      bio: 'Designer de produto em Lisboa. Interessada em interfaces calmas, privacidade digital e arquitetura urbana.',
      location: 'Lisboa, Portugal',
      website: 'https://sofiamendes.example',
      customStatus: 'A rever o novo protótipo de acessibilidade',
      isVerified: true,
      isSuspended: false,
      isDeactivated: false,
      mfaEnabled: false,
      followers: ['usr_tiago', 'usr_ines', 'usr_rui', 'usr_marta'],
      following: ['usr_tiago', 'usr_ines', 'usr_rui', 'usr_marta', 'usr_diogo'],
      connections: ['usr_tiago', 'usr_ines', 'usr_rui'],
      connectionRequestsIn: ['usr_diogo'],
      connectionRequestsOut: [],
      blockedUsers: [],
      mutedUsers: [],
      savedPostIds: ['pst_2'],
      privacy: {
        ...defaultPrivacySettings(),
        profileVisibility: 'public',
        showOnlineStatus: true,
      },
      notifications: defaultNotificationSettings(),
      feedPrefs: {
        mode: 'recommended',
        followedHashtags: ['arquitetura', 'privacidade', 'design', 'fotografia'],
        hiddenPostIds: [],
        notInterestedAuthors: [],
        notInterestedHashtags: [],
      },
      createdAt: isoHoursAgo(2400),
      lastActiveAt: isoHoursAgo(0.1),
    },
    {
      id: 'usr_tiago',
      username: 'tiago.ferreira',
      displayName: 'Tiago Ferreira',
      email: 'tiago.ferreira@vibersocial.example',
      passwordHash: placeholderHash,
      role: 'moderator',
      avatarUrl: ASSETS.avatarTiago,
      coverUrl: ASSETS.heroCourtyard,
      avatarColor: '#155E75',
      bio: 'Arquiteto e urbanista no Porto. Partilho projetos de espaço público, mobilidade suave e fotografia de fachada.',
      location: 'Porto, Portugal',
      website: 'https://tiagoferreira.example',
      customStatus: 'No terreno em Matosinhos',
      isVerified: true,
      isSuspended: false,
      isDeactivated: false,
      mfaEnabled: false,
      followers: ['usr_sofia', 'usr_ines', 'usr_marta', 'usr_diogo'],
      following: ['usr_sofia', 'usr_ines'],
      connections: ['usr_sofia', 'usr_ines'],
      connectionRequestsIn: [],
      connectionRequestsOut: [],
      blockedUsers: [],
      mutedUsers: [],
      savedPostIds: [],
      privacy: { ...defaultPrivacySettings(), profileVisibility: 'public', showOnlineStatus: true },
      notifications: defaultNotificationSettings(),
      feedPrefs: {
        mode: 'chronological',
        followedHashtags: ['arquitetura', 'lisboa'],
        hiddenPostIds: [],
        notInterestedAuthors: [],
        notInterestedHashtags: [],
      },
      createdAt: isoHoursAgo(2200),
      lastActiveAt: isoHoursAgo(0.4),
    },
    {
      id: 'usr_ines',
      username: 'ines.carvalho',
      displayName: 'Inês Carvalho',
      email: 'ines.carvalho@vibersocial.example',
      passwordHash: placeholderHash,
      role: 'user',
      avatarUrl: ASSETS.avatarInes,
      coverUrl: ASSETS.coastalTrail,
      avatarColor: '#334155',
      bio: 'Fotógrafa documental entre Coimbra e a Costa Vicentina. Luz natural, território e comunidades locais.',
      location: 'Coimbra, Portugal',
      website: 'https://inescarvalho.example',
      customStatus: 'Nova série do Atlântico quase concluída',
      isVerified: true,
      isSuspended: false,
      isDeactivated: false,
      mfaEnabled: false,
      followers: ['usr_sofia', 'usr_tiago', 'usr_marta', 'usr_rui'],
      following: ['usr_sofia', 'usr_tiago', 'usr_marta'],
      connections: ['usr_sofia', 'usr_tiago'],
      connectionRequestsIn: [],
      connectionRequestsOut: [],
      blockedUsers: [],
      mutedUsers: [],
      savedPostIds: [],
      privacy: { ...defaultPrivacySettings(), profileVisibility: 'public', showOnlineStatus: true },
      notifications: defaultNotificationSettings(),
      feedPrefs: {
        mode: 'recommended',
        followedHashtags: ['fotografia', 'atlantico', 'natureza'],
        hiddenPostIds: [],
        notInterestedAuthors: [],
        notInterestedHashtags: [],
      },
      createdAt: isoHoursAgo(2100),
      lastActiveAt: isoHoursAgo(1.2),
    },
    {
      id: 'usr_rui',
      username: 'rui.almeida',
      displayName: 'Rui Almeida',
      email: 'rui.almeida@vibersocial.example',
      passwordHash: placeholderHash,
      role: 'user',
      avatarUrl: '',
      avatarColor: '#0E7490',
      bio: 'Engenheiro de software focado em segurança aplicacional, normas europeias RGPD e código aberto.',
      location: 'Braga, Portugal',
      website: 'https://ruialmeida.example',
      customStatus: 'A testar WebSockets em rede móvel lenta',
      isVerified: false,
      isSuspended: false,
      isDeactivated: false,
      mfaEnabled: false,
      followers: ['usr_sofia', 'usr_diogo'],
      following: ['usr_sofia', 'usr_ines'],
      connections: ['usr_sofia'],
      connectionRequestsIn: [],
      connectionRequestsOut: [],
      blockedUsers: [],
      mutedUsers: [],
      savedPostIds: [],
      privacy: { ...defaultPrivacySettings(), profileVisibility: 'public' },
      notifications: defaultNotificationSettings(),
      feedPrefs: {
        mode: 'chronological',
        followedHashtags: ['privacidade', 'rgpd', 'tecnologia'],
        hiddenPostIds: [],
        notInterestedAuthors: [],
        notInterestedHashtags: [],
      },
      createdAt: isoHoursAgo(1900),
      lastActiveAt: isoHoursAgo(5),
    },
    {
      id: 'usr_marta',
      username: 'marta.sousa',
      displayName: 'Marta Sousa',
      email: 'marta.sousa@vibersocial.example',
      passwordHash: placeholderHash,
      role: 'user',
      avatarUrl: '',
      avatarColor: '#115E59',
      bio: 'Bióloga marinha em Faro. Conservação costeira, ciência cidadã e educação ambiental.',
      location: 'Faro, Portugal',
      website: '',
      customStatus: 'Trabalho de campo na Ria Formosa',
      isVerified: false,
      isSuspended: false,
      isDeactivated: false,
      mfaEnabled: false,
      followers: ['usr_sofia', 'usr_ines'],
      following: ['usr_sofia', 'usr_tiago', 'usr_ines'],
      connections: [],
      connectionRequestsIn: [],
      connectionRequestsOut: [],
      blockedUsers: [],
      mutedUsers: [],
      savedPostIds: [],
      privacy: { ...defaultPrivacySettings(), profileVisibility: 'public' },
      notifications: defaultNotificationSettings(),
      feedPrefs: {
        mode: 'recommended',
        followedHashtags: ['natureza', 'atlantico'],
        hiddenPostIds: [],
        notInterestedAuthors: [],
        notInterestedHashtags: [],
      },
      createdAt: isoHoursAgo(1700),
      lastActiveAt: isoHoursAgo(9),
    },
    {
      id: 'usr_diogo',
      username: 'diogo.costa',
      displayName: 'Diogo Costa',
      email: 'diogo.costa@vibersocial.example',
      passwordHash: placeholderHash,
      role: 'user',
      avatarUrl: '',
      avatarColor: '#475569',
      bio: 'Jornalista independente em Aveiro. Escrevo sobre tecnologia cívica, direito digital e cidades médias.',
      location: 'Aveiro, Portugal',
      website: 'https://diogocosta.example',
      customStatus: 'A preparar reportagem sobre redes sociais abertas',
      isVerified: false,
      isSuspended: false,
      isDeactivated: false,
      mfaEnabled: false,
      followers: ['usr_sofia'],
      following: ['usr_tiago', 'usr_rui'],
      connections: [],
      connectionRequestsIn: [],
      connectionRequestsOut: ['usr_sofia'],
      blockedUsers: [],
      mutedUsers: [],
      savedPostIds: [],
      privacy: { ...defaultPrivacySettings(), profileVisibility: 'public' },
      notifications: defaultNotificationSettings(),
      feedPrefs: {
        mode: 'chronological',
        followedHashtags: ['privacidade', 'design'],
        hiddenPostIds: [],
        notInterestedAuthors: [],
        notInterestedHashtags: [],
      },
      createdAt: isoHoursAgo(1500),
      lastActiveAt: isoHoursAgo(14),
    },
  ];

  const communities = [
    {
      id: 'com_arq',
      slug: 'arquitetura-contemporanea-pt',
      name: 'Arquitetura Contemporânea PT',
      description: 'Espaço para partilhar obra construída, regeneração urbana e debates sobre espaço público em Portugal.',
      rules: [
        'Indique sempre o autor do projeto ou a localização da fotografia.',
        'Críticas técnicas são bem-vindas; ataques pessoais não são tolerados.',
        'Evite autopromoção comercial repetitiva.',
      ],
      visibility: 'public' as const,
      requireApproval: false,
      avatarColor: '#0F766E',
      coverUrl: ASSETS.lisbonArchitecture,
      ownerId: 'usr_tiago',
      adminIds: ['usr_tiago'],
      moderatorIds: ['usr_sofia'],
      memberIds: ['usr_tiago', 'usr_sofia', 'usr_ines', 'usr_diogo'],
      pendingMemberIds: [],
      inviteCode: 'arq-pt-2026',
      conversationId: 'conv_grupo_design',
      modLog: [
        { id: 'cl_1', actorId: 'usr_tiago', action: 'Comunidade criada com regras iniciais de partilha responsável.', createdAt: isoHoursAgo(720) },
        { id: 'cl_2', actorId: 'usr_tiago', action: 'Sofia Mendes adicionada como moderadora.', createdAt: isoHoursAgo(480) },
      ],
      createdAt: isoHoursAgo(720),
    },
    {
      id: 'com_foto',
      slug: 'fotografia-do-atlantico',
      name: 'Fotografia do Atlântico',
      description: 'Registos documentais da costa portuguesa, trilhos, luz natural e histórias das comunidades costeiras.',
      rules: [
        'Partilhe apenas fotografias originais ou com autorização expressa.',
        'Inclua texto alternativo (legenda descritiva) para acessibilidade.',
        'Respeite áreas protegidas e não publique coordenadas de ninhos.',
      ],
      visibility: 'public' as const,
      requireApproval: false,
      avatarColor: '#155E75',
      coverUrl: ASSETS.coastalTrail,
      ownerId: 'usr_ines',
      adminIds: ['usr_ines'],
      moderatorIds: ['usr_marta'],
      memberIds: ['usr_ines', 'usr_sofia', 'usr_marta', 'usr_tiago'],
      pendingMemberIds: [],
      inviteCode: 'atlantico-foto',
      modLog: [
        { id: 'cl_3', actorId: 'usr_ines', action: 'Diretriz de acessibilidade (legendas descritivas) publicada.', createdAt: isoHoursAgo(360) },
      ],
      createdAt: isoHoursAgo(600),
    },
    {
      id: 'com_priv',
      slug: 'circulo-privacidade-digital',
      name: 'Círculo de Privacidade Digital',
      description: 'Grupo privado dedicado à segurança aplicacional, boas práticas RGPD e design ético sem vigilância.',
      rules: [
        'Acesso sujeito a aprovação pela moderação.',
        'Não partilhe dados pessoais reais nem capturas de conversas privadas.',
        'Respeite a confidencialidade dos debates internos.',
      ],
      visibility: 'private' as const,
      requireApproval: true,
      avatarColor: '#334155',
      coverUrl: ASSETS.heroCourtyard,
      ownerId: 'usr_rui',
      adminIds: ['usr_rui'],
      moderatorIds: ['usr_sofia'],
      memberIds: ['usr_rui', 'usr_sofia'],
      pendingMemberIds: ['usr_diogo'],
      inviteCode: 'privacidade-ue',
      modLog: [
        { id: 'cl_4', actorId: 'usr_rui', action: 'Aprovação manual de novos membros ativada por defeito.', createdAt: isoHoursAgo(240) },
      ],
      createdAt: isoHoursAgo(240),
    },
  ];

  const posts: PostRecord[] = [
    {
      id: 'pst_1',
      authorId: 'usr_tiago',
      content: 'Passeio de fim de tarde na frente ribeirinha em Lisboa. A forma como a pedra clara reflete a luz antes do pôr do sol mostra bem porque vale a pena desenhar zonas de estadia generosas junto à água, sem carros a cortar a relação visual. #arquitetura #lisboa #urbanismo',
      media: [
        {
          id: 'att_p1',
          url: ASSETS.lisbonArchitecture,
          type: 'image' as const,
          name: 'frente-ribeirinha-lisboa.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 342000,
          caption: 'Terraço ribeirinho em pedra clara com reflexo da ponte ao fundo ao entardecer.',
        },
      ],
      hashtags: ['arquitetura', 'lisboa', 'urbanismo'],
      mentions: [],
      location: 'Lisboa, Portugal',
      audience: 'public' as const,
      communityId: 'com_arq',
      commentsRestricted: false,
      reactions: {
        gosto: ['usr_sofia', 'usr_ines', 'usr_marta', 'usr_diogo'],
        apoio: ['usr_rui'],
        ideia: ['usr_sofia'],
      },
      sharesCount: 4,
      isRemoved: false,
      createdAt: isoHoursAgo(3),
      updatedAt: isoHoursAgo(3),
    },
    {
      id: 'pst_2',
      authorId: 'usr_ines',
      content: 'Registo da caminhada matinal pelos passadiços da falésia atlântica. Quando reduzimos o ritmo e tiramos os avisos automáticos do telemóvel, reparamos melhor nos detalhes da vegetação costeira e no nevoeiro que sobe devagar sobre as rochas. #fotografia #atlantico #natureza',
      media: [
        {
          id: 'att_p2',
          url: ASSETS.coastalTrail,
          type: 'image' as const,
          name: 'passadico-atlantico.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 298000,
          caption: 'Passadiço de madeira sobre falésias costeiras atlânticas com flora silvestre e mar azul-petróleo.',
        },
      ],
      hashtags: ['fotografia', 'atlantico', 'natureza'],
      mentions: [],
      location: 'Costa Vicentina, Portugal',
      audience: 'public' as const,
      communityId: 'com_foto',
      commentsRestricted: false,
      reactions: {
        gosto: ['usr_sofia', 'usr_tiago', 'usr_marta'],
        apoio: ['usr_marta', 'usr_sofia'],
      },
      sharesCount: 6,
      isRemoved: false,
      createdAt: isoHoursAgo(8),
      updatedAt: isoHoursAgo(8),
    },
    {
      id: 'pst_3',
      authorId: 'usr_rui',
      content: 'Porque é que uma rede social deve vir com privacidade por defeito? Quando o utilizador começa com pré-visualização de mensagens oculta, controlo claro de recibos de leitura e um feed cronológico transparente, a confiança constrói-se desde o primeiro dia. Deixo um resumo dos princípios que debatemos com @sofia.mendes no círculo desta semana. #privacidade #rgpd #design',
      media: [],
      linkUrl: 'https://eur-lex.europa.eu/eli/reg/2016/679/oj',
      linkTitle: 'Regulamento Geral sobre a Proteção de Dados (RGPD) — União Europeia',
      hashtags: ['privacidade', 'rgpd', 'design'],
      mentions: ['sofia.mendes'],
      location: 'Braga, Portugal',
      audience: 'public' as const,
      communityId: 'com_priv',
      commentsRestricted: false,
      reactions: {
        gosto: ['usr_sofia', 'usr_diogo', 'usr_tiago'],
        ideia: ['usr_sofia', 'usr_ines'],
      },
      sharesCount: 9,
      isRemoved: false,
      createdAt: isoHoursAgo(16),
      updatedAt: isoHoursAgo(16),
    },
    {
      id: 'pst_4',
      authorId: 'usr_sofia',
      content: 'Encontro informal esta manhã num pátio comunitário para testar o contraste em modo claro e escuro no telemóvel sob luz solar direta. Tipografia limpa, alvos de toque de 44px e zero ruído visual fazem toda a diferença numa utilização prolongada. #design #acessibilidade #ux',
      media: [
        {
          id: 'att_p4',
          url: ASSETS.heroCourtyard,
          type: 'image' as const,
          name: 'encontro-patio-design.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 380000,
          caption: 'Grupo de pessoas a conversar em mesas de madeira sob arcos de pedra num café de pátio.',
        },
      ],
      hashtags: ['design', 'acessibilidade', 'ux'],
      mentions: [],
      location: 'Lisboa, Portugal',
      audience: 'public' as const,
      commentsRestricted: false,
      reactions: {
        gosto: ['usr_tiago', 'usr_ines', 'usr_rui', 'usr_marta'],
        apoio: ['usr_diogo'],
      },
      sharesCount: 5,
      isRemoved: false,
      createdAt: isoHoursAgo(26),
      updatedAt: isoHoursAgo(26),
    },
    {
      id: 'pst_5',
      authorId: 'usr_marta',
      content: 'Dica rápida para quem visita áreas protegidas neste inverno: mantenham-se sempre nos passadiços sinalizados e recolham qualquer resíduo plástico. Pequenos gestos repetidos preservam a nidificação de várias espécies costeiras. #natureza #atlantico',
      media: [],
      hashtags: ['natureza', 'atlantico'],
      mentions: [],
      location: 'Faro, Portugal',
      audience: 'followers' as const,
      commentsRestricted: false,
      reactions: {
        gosto: ['usr_sofia', 'usr_ines'],
        apoio: ['usr_tiago', 'usr_ines'],
      },
      sharesCount: 3,
      isRemoved: false,
      createdAt: isoHoursAgo(40),
      updatedAt: isoHoursAgo(40),
    },
  ];

  const comments: CommentRecord[] = [
    {
      id: 'cmt_1',
      postId: 'pst_1',
      authorId: 'usr_sofia',
      depth: 0,
      content: 'O ritmo das varandas e a ausência de barreiras visuais resultam mesmo bem. Conseguiste confirmar se a iluminação noturna também evita encadeamento?',
      reactions: { gosto: ['usr_tiago'] },
      isRemoved: false,
      createdAt: isoHoursAgo(2.4),
      updatedAt: isoHoursAgo(2.4),
    },
    {
      id: 'cmt_2',
      postId: 'pst_1',
      authorId: 'usr_tiago',
      parentId: 'cmt_1',
      depth: 1,
      content: 'Sim! Usaram luminárias baixas embutidas no lancil com temperatura quente de 2700K. Fica muito confortável para quem caminha ao fim do dia.',
      reactions: { gosto: ['usr_sofia', 'usr_ines'] },
      isRemoved: false,
      createdAt: isoHoursAgo(1.9),
      updatedAt: isoHoursAgo(1.9),
    },
    {
      id: 'cmt_3',
      postId: 'pst_1',
      authorId: 'usr_ines',
      depth: 0,
      content: 'Excelente enquadramento com a ponte ao fundo. Tenho de ir lá numa manhã de nevoeiro!',
      reactions: { gosto: ['usr_tiago'] },
      isRemoved: false,
      createdAt: isoHoursAgo(1.2),
      updatedAt: isoHoursAgo(1.2),
    },
    {
      id: 'cmt_4',
      postId: 'pst_2',
      authorId: 'usr_marta',
      depth: 0,
      content: 'Obrigada por incluíres a descrição da imagem. Aquela flora junto ao corrimão é típica da falésia protegida.',
      reactions: { gosto: ['usr_ines', 'usr_sofia'] },
      isRemoved: false,
      createdAt: isoHoursAgo(6.5),
      updatedAt: isoHoursAgo(6.5),
    },
    {
      id: 'cmt_5',
      postId: 'pst_3',
      authorId: 'usr_diogo',
      depth: 0,
      content: 'Muito pertinente a explicação transparente de porque cada publicação aparece no feed. Faz falta na maioria das plataformas atuais.',
      reactions: { gosto: ['usr_rui', 'usr_sofia'] },
      isRemoved: false,
      createdAt: isoHoursAgo(12),
      updatedAt: isoHoursAgo(12),
    },
  ];

  const conversations: ConversationRecord[] = [
    {
      id: 'conv_sofia_tiago',
      type: 'direct' as const,
      name: 'Tiago Ferreira',
      description: 'Conversa individual',
      participantIds: ['usr_sofia', 'usr_tiago'],
      adminIds: ['usr_sofia', 'usr_tiago'],
      moderatorIds: [],
      pendingMemberIds: [],
      requireApproval: false,
      onlyAdminsCanPost: false,
      inviteCode: 'dm-st',
      pinnedMessageIds: ['msg_2'],
      mutedBy: [],
      archivedBy: [],
      readBy: { usr_sofia: isoHoursAgo(0.5), usr_tiago: isoHoursAgo(0.4) },
      changeLog: [],
      lastMessageAt: isoHoursAgo(0.35),
      createdAt: isoHoursAgo(480),
    },
    {
      id: 'conv_sofia_ines',
      type: 'direct' as const,
      name: 'Inês Carvalho',
      description: 'Conversa individual',
      participantIds: ['usr_sofia', 'usr_ines'],
      adminIds: ['usr_sofia', 'usr_ines'],
      moderatorIds: [],
      pendingMemberIds: [],
      requireApproval: false,
      onlyAdminsCanPost: false,
      inviteCode: 'dm-si',
      pinnedMessageIds: [],
      mutedBy: [],
      archivedBy: [],
      readBy: { usr_sofia: isoHoursAgo(4), usr_ines: isoHoursAgo(2.2) },
      changeLog: [],
      lastMessageAt: isoHoursAgo(2.1),
      createdAt: isoHoursAgo(360),
    },
    {
      id: 'conv_grupo_design',
      type: 'group' as const,
      name: 'Design & Arquitetura PT',
      description: 'Grupo da comunidade para partilha de referências, revisões de acessibilidade e encontros mensais.',
      avatarUrl: ASSETS.lisbonArchitecture,
      participantIds: ['usr_sofia', 'usr_tiago', 'usr_ines', 'usr_rui'],
      adminIds: ['usr_sofia', 'usr_tiago'],
      moderatorIds: ['usr_ines'],
      pendingMemberIds: ['usr_marta'],
      requireApproval: true,
      onlyAdminsCanPost: false,
      inviteCode: 'design-arq-2026',
      pinnedMessageIds: ['msg_g1'],
      mutedBy: [],
      archivedBy: [],
      readBy: { usr_sofia: isoHoursAgo(1.2), usr_tiago: isoHoursAgo(0.9) },
      changeLog: [
        { id: 'gcl_1', actorId: 'usr_tiago', action: 'Grupo criado e associado à comunidade Arquitetura Contemporânea PT.', createdAt: isoHoursAgo(300) },
        { id: 'gcl_2', actorId: 'usr_sofia', action: 'Aprovação de novos membros ativada.', createdAt: isoHoursAgo(120) },
      ],
      lastMessageAt: isoHoursAgo(0.8),
      createdAt: isoHoursAgo(300),
    },
  ];

  const messages: MessageRecord[] = [
    {
      id: 'msg_1',
      conversationId: 'conv_sofia_tiago',
      senderId: 'usr_tiago',
      content: 'Olá Sofia! Consegues rever as notas sobre a largura dos passeios antes do encontro de quinta?',
      media: [],
      reactions: { gosto: ['usr_sofia'] },
      status: 'read' as const,
      isPinned: false,
      isEdited: false,
      isDeleted: false,
      createdAt: isoHoursAgo(2.5),
      updatedAt: isoHoursAgo(2.5),
    },
    {
      id: 'msg_2',
      conversationId: 'conv_sofia_tiago',
      senderId: 'usr_sofia',
      content: 'Claro! Já guardei o resumo no documento partilhado. Vamos dar prioridade às zonas com sombra e contraste tátil.',
      media: [],
      replyToId: 'msg_1',
      reactions: { apoio: ['usr_tiago'] },
      status: 'read' as const,
      isPinned: true,
      isEdited: false,
      isDeleted: false,
      createdAt: isoHoursAgo(1.8),
      updatedAt: isoHoursAgo(1.8),
    },
    {
      id: 'msg_3',
      conversationId: 'conv_sofia_tiago',
      senderId: 'usr_tiago',
      content: 'Perfeito, envio-te também a fotografia da frente ribeirinha que publiquei há pouco.',
      media: [
        {
          id: 'att_m3',
          url: ASSETS.lisbonArchitecture,
          type: 'image' as const,
          name: 'frente-ribeirinha-ref.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 342000,
          caption: 'Referência de iluminação baixa junto ao rio.',
        },
      ],
      reactions: {},
      status: 'delivered' as const,
      isPinned: false,
      isEdited: false,
      isDeleted: false,
      createdAt: isoHoursAgo(0.35),
      updatedAt: isoHoursAgo(0.35),
    },
    {
      id: 'msg_i1',
      conversationId: 'conv_sofia_ines',
      senderId: 'usr_ines',
      content: 'Enviei-te a seleção inicial das fotografias da Costa Vicentina. Preferes formato 4:3 ou 16:9 para a capa da comunidade?',
      media: [],
      reactions: {},
      status: 'delivered' as const,
      isPinned: false,
      isEdited: false,
      isDeleted: false,
      createdAt: isoHoursAgo(2.1),
      updatedAt: isoHoursAgo(2.1),
    },
    {
      id: 'msg_g1',
      conversationId: 'conv_grupo_design',
      senderId: 'usr_sofia',
      content: 'Encontro mensal confirmado para sábado às 10:30 no pátio da biblioteca. Tragam cadernos ou referências para partilhar!',
      media: [],
      reactions: { gosto: ['usr_tiago', 'usr_ines', 'usr_rui'] },
      status: 'read' as const,
      isPinned: true,
      isEdited: false,
      isDeleted: false,
      createdAt: isoHoursAgo(14),
      updatedAt: isoHoursAgo(14),
    },
    {
      id: 'msg_g2',
      conversationId: 'conv_grupo_design',
      senderId: 'usr_rui',
      content: 'Ótimo! Levo também a lista de verificação de acessibilidade WCAG e contraste para ecrãs móveis.',
      media: [],
      reactions: { apoio: ['usr_sofia'] },
      status: 'read' as const,
      isPinned: false,
      isEdited: false,
      isDeleted: false,
      createdAt: isoHoursAgo(0.8),
      updatedAt: isoHoursAgo(0.8),
    },
  ];

  const notifications: NotificationRecord[] = [
    {
      id: 'ntf_1',
      userId: 'usr_sofia',
      category: 'message',
      actorId: 'usr_tiago',
      title: 'Nova mensagem de Tiago Ferreira',
      body: 'Conteúdo oculto por privacidade. Abra a conversa para ler.',
      targetType: 'conversation',
      targetId: 'conv_sofia_tiago',
      isRead: false,
      createdAt: isoHoursAgo(0.35),
    },
    {
      id: 'ntf_2',
      userId: 'usr_sofia',
      category: 'comment',
      actorId: 'usr_tiago',
      title: 'Tiago Ferreira respondeu ao seu comentário',
      body: 'Na publicação "Frente ribeirinha em Lisboa".',
      targetType: 'post',
      targetId: 'pst_1',
      isRead: false,
      createdAt: isoHoursAgo(1.9),
    },
    {
      id: 'ntf_3',
      userId: 'usr_sofia',
      category: 'connection_request',
      actorId: 'usr_diogo',
      title: 'Novo pedido de ligação',
      body: 'Diogo Costa enviou um pedido para estabelecer ligação.',
      targetType: 'user',
      targetId: 'usr_diogo',
      isRead: false,
      createdAt: isoHoursAgo(5),
    },
    {
      id: 'ntf_4',
      userId: 'usr_sofia',
      category: 'mention',
      actorId: 'usr_rui',
      title: 'Rui Almeida mencionou-a numa publicação',
      body: 'Sobre privacidade por defeito e princípios RGPD.',
      targetType: 'post',
      targetId: 'pst_3',
      isRead: true,
      createdAt: isoHoursAgo(16),
    },
    {
      id: 'ntf_5',
      userId: 'usr_sofia',
      category: 'security',
      title: 'Aviso de segurança da conta',
      body: 'Rever periodicamente as sessões ativas ajuda a manter a sua conta protegida.',
      targetType: 'security',
      isRead: true,
      createdAt: isoHoursAgo(36),
    },
  ];

  const reports = [
    {
      id: 'rep_1',
      reporterId: 'usr_ines',
      targetType: 'comment' as const,
      targetId: 'cmt_5',
      targetSummary: 'Comentário de @diogo.costa na publicação de @rui.almeida',
      category: 'spam' as const,
      description: 'Exemplo de denúncia na fila de moderação para revisão manual pela equipa administrativa.',
      status: 'pending' as const,
      createdAt: isoHoursAgo(7),
      updatedAt: isoHoursAgo(7),
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud_1',
      actorId: 'system',
      actorLabel: 'Sistema',
      action: 'Base de dados inicializada com dados fictícios de demonstração.',
      targetType: 'system',
      severity: 'info',
      details: '6 utilizadores fictícios, 5 publicações, 3 comunidades e 3 conversas criadas.',
      ipMasked: '127.0.0.x',
      createdAt: isoHoursAgo(48),
    },
  ];

  const legal = {
    privacyPolicy: `Política de Privacidade do Viber Social (Versão de Demonstração — RGPD UE)

1. Responsável pelo tratamento e minimização de dados
O Viber Social recolhe apenas os dados estritamente necessários para criar e manter a conta (nome de apresentação, nome de utilizador, e-mail ou telefone, palavra-passe cifrada com scrypt e preferências definidas pelo próprio utilizador).

2. Finalidade da recolha
Os dados destinam-se exclusivamente a autenticar a conta, entregar publicações e mensagens solicitadas pelo utilizador, enviar notificações autorizadas e proteger a segurança da plataforma contra abuso e acesso não autorizado.

3. Privacidade por defeito
Novas contas iniciam com pré-visualização de mensagens oculta nas notificações, estado online desativado e consentimentos de câmara, microfone, localização e contactos desligados.

4. Segurança das comunicações e ficheiros
As palavras-passe nunca são guardadas em texto simples. As sessões usam identificadores aleatórios cujo resumo criptográfico (SHA-256) é guardado no servidor. Os ficheiros enviados são validados por tipo e dimensão máxima. Nota de MVP: a encriptação ponta a ponta de mensagens e as chamadas de vídeo ficam reservadas para uma fase posterior com protocolos auditados.

5. Direitos RGPD do utilizador
Pode consultar, corrigir, exportar em formato JSON e eliminar ou desativar a sua conta diretamente nas Definições > Privacidade e Segurança. Não vendemos dados pessoais a terceiros e não utilizamos categorias sensíveis para recomendações no feed.

6. Retenção de dados
Os utilizadores podem ajustar o período de retenção desejado nas definições. Registos de segurança não guardam palavras-passe, tokens ou conteúdo privado de mensagens.`,
    termsOfUse: `Termos de Utilização do Viber Social (Versão de Demonstração)

1. Utilização responsável
O Viber Social é uma plataforma comunitária destinada a conversas, partilha cultural e colaboração construtiva. Ao utilizar a plataforma, compromete-se a respeitar os restantes membros e a legislação europeia aplicável.

2. Conteúdos proibidos
São estritamente proibidos: fraude, ameaças, violência, exploração sexual, proteção comprometida de menores, assédio, spam automatizado e divulgação não autorizada de dados pessoais de terceiros.

3. Moderação e direito de recurso
Qualquer utilizador pode denunciar conteúdos, mensagens, comentários, perfis ou comunidades. As decisões de moderação ficam registadas em histórico de auditoria e admitem pedido de recurso para revisão humana.

4. Propriedade intelectual
Cada utilizador mantém os direitos sobre o conteúdo que publica, concedendo apenas a licença técnica necessária para o apresentar conforme a audiência selecionada.

5. Dados fictícios na demonstração
Esta versão inicial contém apenas perfis, publicações e mensagens fictícias para demonstração funcional. Não introduza dados pessoais sensíveis num ambiente de demonstração partilhado.`,
    updatedAt: new Date().toISOString(),
    updatedBy: 'Equipa Viber Social',
  };

  return {
    version: 1,
    users,
    sessions: [],
    verifications: [],
    posts,
    comments,
    conversations,
    messages,
    communities,
    notifications,
    reports,
    auditLogs,
    legal,
    adminConfig: {
      claimed: false,
      claimedEmail: (process.env.VIBER_ADMIN_EMAIL || 'admin@vibersocial.example').toLowerCase(),
      globalWordFilters: ['phishing', 'esquema-rapido', 'transferencia-urgente'],
      spamRateLimitPerMinute: 12,
      autoModEnabled: true,
      minAccountAgeForLinksHours: 0,
      pendingSensitiveApprovals: [],
    },
  };
}

class ViberStore {
  private db: DatabaseSchema;

  constructor() {
    this.db = this.load();
  }

  private load(): DatabaseSchema {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as DatabaseSchema;
        if (parsed && Array.isArray(parsed.users) && parsed.adminConfig) {
          return parsed;
        }
      }
    } catch {
      // Fallback to fresh seed if corrupted
    }
    const seed = createInitialSeed();
    this.persist(seed);
    return seed;
  }

  private persist(data: DatabaseSchema): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmp = `${DB_FILE}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
      fs.renameSync(tmp, DB_FILE);
    } catch (err) {
      console.error('Erro ao persistir base de dados:', err);
    }
  }

  get data(): DatabaseSchema {
    return this.db;
  }

  save(): void {
    this.persist(this.db);
  }

  addAudit(entry: Omit<AuditLogEntry, 'id' | 'createdAt'>): AuditLogEntry {
    const full: AuditLogEntry = {
      ...entry,
      id: generateId('aud'),
      createdAt: new Date().toISOString(),
    };
    this.db.auditLogs.unshift(full);
    if (this.db.auditLogs.length > 500) {
      this.db.auditLogs = this.db.auditLogs.slice(0, 500);
    }
    this.save();
    return full;
  }

  addNotification(params: {
    userId: string;
    category: NotificationCategory;
    actorId?: string;
    title: string;
    body: string;
    targetType?: NotificationRecord['targetType'];
    targetId?: string;
  }): NotificationRecord | null {
    const recipient = this.db.users.find((u) => u.id === params.userId);
    if (!recipient) return null;
    if (!recipient.notifications.categories[params.category]) {
      return null;
    }

    const safeBody =
      params.category === 'message' && recipient.notifications.hideMessagePreview
        ? 'Conteúdo oculto por privacidade. Abra a conversa para ler.'
        : params.body.slice(0, 220);

    const record: NotificationRecord = {
      id: generateId('ntf'),
      userId: params.userId,
      category: params.category,
      actorId: params.actorId,
      title: params.title.slice(0, 120),
      body: safeBody,
      targetType: params.targetType,
      targetId: params.targetId,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    this.db.notifications.unshift(record);
    if (this.db.notifications.length > 1000) {
      this.db.notifications = this.db.notifications.slice(0, 1000);
    }
    this.save();
    return record;
  }

  toPublicUser(
    user: UserRecord,
    viewer?: UserRecord,
    onlineUserIds?: Set<string>
  ): PublicUser {
    const postsCount = this.db.posts.filter((p) => p.authorId === user.id && !p.isRemoved).length;
    const canShowOnline = user.privacy.showOnlineStatus && onlineUserIds?.has(user.id);
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      coverUrl: user.coverUrl,
      avatarColor: user.avatarColor,
      bio: user.bio,
      location: user.location,
      website: user.website,
      customStatus: user.customStatus,
      role: user.role,
      isVerified: user.isVerified,
      isSuspended: user.isSuspended,
      followersCount: user.followers.length,
      followingCount: user.following.length,
      connectionsCount: user.connections.length,
      postsCount,
      isFollowing: viewer ? viewer.following.includes(user.id) : false,
      isFollower: viewer ? viewer.followers.includes(user.id) : false,
      isConnected: viewer ? viewer.connections.includes(user.id) : false,
      hasPendingRequestOut: viewer ? viewer.connectionRequestsOut.includes(user.id) : false,
      hasPendingRequestIn: viewer ? viewer.connectionRequestsIn.includes(user.id) : false,
      isBlocked: viewer ? viewer.blockedUsers.includes(user.id) : false,
      isMuted: viewer ? viewer.mutedUsers.includes(user.id) : false,
      isOnline: Boolean(canShowOnline),
      profileVisibility: user.privacy.profileVisibility,
      createdAt: user.createdAt,
    };
  }
}

export const store = new ViberStore();
