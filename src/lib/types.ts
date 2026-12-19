export type RoutePage =
  | 'landing'
  | 'login'
  | 'register'
  | 'recover'
  | 'feed'
  | 'messages'
  | 'communities'
  | 'contacts'
  | 'notifications'
  | 'search'
  | 'profile'
  | 'edit-profile'
  | 'settings'
  | 'privacy'
  | 'help'
  | 'admin';

export interface PublicUserDTO {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  coverUrl?: string;
  avatarColor: string;
  bio: string;
  location: string;
  website: string;
  customStatus: string;
  role: 'user' | 'moderator' | 'admin';
  isVerified: boolean;
  isSuspended: boolean;
  followersCount: number;
  followingCount: number;
  connectionsCount: number;
  postsCount?: number;
  isFollowing?: boolean;
  isFollower?: boolean;
  isConnected?: boolean;
  hasPendingRequestOut?: boolean;
  hasPendingRequestIn?: boolean;
  isBlocked?: boolean;
  isMuted?: boolean;
  isOnline?: boolean;
  profileVisibility: 'public' | 'followers' | 'connections' | 'private';
  createdAt: string;
}

export interface AuthUserDTO {
  id: string;
  username: string;
  displayName: string;
  email: string;
  phone?: string;
  role: 'user' | 'moderator' | 'admin';
  avatarUrl: string;
  coverUrl?: string;
  avatarColor: string;
  bio: string;
  location: string;
  website: string;
  customStatus: string;
  isVerified: boolean;
  mfaEnabled: boolean;
  followers: string[];
  following: string[];
  connections: string[];
  connectionRequestsIn: string[];
  connectionRequestsOut: string[];
  blockedUsers: string[];
  mutedUsers: string[];
  savedPostIds: string[];
  privacy: {
    profileVisibility: 'public' | 'followers' | 'connections' | 'private';
    readReceipts: boolean;
    showOnlineStatus: boolean;
    allowMessagesFrom: 'everyone' | 'followers' | 'connections';
    defaultPostAudience: 'public' | 'connections' | 'followers' | 'community' | 'private';
    allowCameraConsent: boolean;
    allowMicConsent: boolean;
    allowLocationConsent: boolean;
    allowContactsConsent: boolean;
    gdprMarketingConsent: boolean;
    gdprAnalyticsConsent: boolean;
    dataRetentionDays: number;
    wordFilters: string[];
  };
  notifications: {
    categories: Record<string, boolean>;
    quietHoursEnabled: boolean;
    quietHoursStart: string;
    quietHoursEnd: string;
    browserPush: boolean;
    hideMessagePreview: boolean;
  };
  feedPrefs: {
    mode: 'recommended' | 'chronological';
    followedHashtags: string[];
    hiddenPostIds: string[];
    notInterestedAuthors: string[];
    notInterestedHashtags: string[];
  };
  createdAt: string;
}

export interface MediaAttachmentDTO {
  id: string;
  url: string;
  type: 'image' | 'video' | 'document' | 'voice';
  name: string;
  mimeType: string;
  sizeBytes: number;
  durationSec?: number;
  caption?: string;
  transcript?: string;
}

export interface PostDTO {
  id: string;
  author: PublicUserDTO | null;
  content: string;
  media: MediaAttachmentDTO[];
  linkUrl?: string;
  linkTitle?: string;
  hashtags: string[];
  mentions: string[];
  location?: string;
  audience: 'public' | 'connections' | 'followers' | 'community' | 'private';
  community?: { id: string; name: string; slug: string; visibility: string } | null;
  commentsRestricted: boolean;
  reactions: Record<string, string[]>;
  sharesCount: number;
  commentsCount: number;
  isSaved: boolean;
  recommendationReason?: string;
  sharedPost?: {
    id: string;
    authorName: string;
    authorUsername: string;
    content: string;
    createdAt: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface CommentDTO {
  id: string;
  postId: string;
  authorId: string;
  parentId?: string;
  depth: number;
  content: string;
  reactions: Record<string, string[]>;
  createdAt: string;
  updatedAt: string;
  author: PublicUserDTO | null;
}

export interface ConversationDTO {
  id: string;
  type: 'direct' | 'group';
  name: string;
  description: string;
  avatarUrl?: string;
  displayTitle: string;
  displayAvatar: string;
  displayColor: string;
  peerOnline: boolean;
  participantIds: string[];
  adminIds: string[];
  moderatorIds: string[];
  pendingMemberIds: string[];
  requireApproval: boolean;
  onlyAdminsCanPost: boolean;
  inviteCode: string;
  pinnedMessageIds: string[];
  participants: PublicUserDTO[];
  isMuted: boolean;
  isArchived: boolean;
  unreadCount: number;
  changeLog: { id: string; actorId: string; action: string; createdAt: string }[];
  lastMessage: {
    id: string;
    senderId: string;
    content: string;
    mediaCount: number;
    createdAt: string;
  } | null;
  lastMessageAt: string;
}

export interface MessageDTO {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  media: MediaAttachmentDTO[];
  replyToId?: string;
  forwardedFromId?: string;
  reactions: Record<string, string[]>;
  status: 'sent' | 'delivered' | 'read';
  isPinned: boolean;
  isEdited: boolean;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
  sender: {
    id: string;
    displayName: string;
    username: string;
    avatarUrl: string;
    avatarColor: string;
  } | null;
}

export interface CommunityDTO {
  id: string;
  slug: string;
  name: string;
  description: string;
  rules: string[];
  visibility: 'public' | 'private';
  requireApproval: boolean;
  avatarColor: string;
  coverUrl?: string;
  membersCount: number;
  pendingCount: number;
  pendingMembers: PublicUserDTO[];
  postsCount: number;
  isMember: boolean;
  isPending: boolean;
  isMod: boolean;
  conversationId?: string;
  modLog: { id: string; actorId: string; action: string; createdAt: string }[];
  createdAt: string;
}

export interface NotificationDTO {
  id: string;
  category: string;
  title: string;
  body: string;
  targetType?: 'post' | 'conversation' | 'community' | 'user' | 'security';
  targetId?: string;
  isRead: boolean;
  createdAt: string;
  actor: {
    id: string;
    displayName: string;
    username: string;
    avatarUrl: string;
    avatarColor: string;
  } | null;
}

export interface LegalDTO {
  privacyPolicy: string;
  termsOfUse: string;
  updatedAt: string;
  updatedBy: string;
}
