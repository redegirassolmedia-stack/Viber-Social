export type UserRole = 'user' | 'moderator' | 'admin';

export type AudienceType =
  | 'public'
  | 'connections'
  | 'followers'
  | 'community'
  | 'private';

export type ProfileVisibility = 'public' | 'followers' | 'connections' | 'private';

export type NotificationCategory =
  | 'message'
  | 'connection_request'
  | 'follower'
  | 'reaction'
  | 'comment'
  | 'mention'
  | 'share'
  | 'group_invite'
  | 'security'
  | 'account';

export interface NotificationSettings {
  categories: Record<NotificationCategory, boolean>;
  quietHoursEnabled: boolean;
  quietHoursStart: string; // HH:MM
  quietHoursEnd: string;   // HH:MM
  browserPush: boolean;
  hideMessagePreview: boolean;
}

export interface PrivacySettings {
  profileVisibility: ProfileVisibility;
  readReceipts: boolean;
  showOnlineStatus: boolean;
  allowMessagesFrom: 'everyone' | 'followers' | 'connections';
  defaultPostAudience: AudienceType;
  allowCameraConsent: boolean;
  allowMicConsent: boolean;
  allowLocationConsent: boolean;
  allowContactsConsent: boolean;
  gdprMarketingConsent: boolean;
  gdprAnalyticsConsent: boolean;
  dataRetentionDays: number;
  wordFilters: string[];
}

export interface FeedPreferences {
  mode: 'recommended' | 'chronological';
  followedHashtags: string[];
  hiddenPostIds: string[];
  notInterestedAuthors: string[];
  notInterestedHashtags: string[];
}

export interface UserRecord {
  id: string;
  username: string;
  displayName: string;
  email: string;
  phone?: string;
  passwordHash: string;
  role: UserRole;
  avatarUrl: string;
  coverUrl?: string;
  avatarColor: string;
  bio: string;
  location: string;
  website: string;
  customStatus: string;
  isVerified: boolean;
  isSuspended: boolean;
  suspendedReason?: string;
  suspendedUntil?: string;
  isDeactivated: boolean;
  mfaEnabled: boolean;
  totpSecret?: string;
  pendingTotpSecret?: string;
  followers: string[];
  following: string[];
  connections: string[];
  connectionRequestsIn: string[];
  connectionRequestsOut: string[];
  blockedUsers: string[];
  mutedUsers: string[];
  savedPostIds: string[];
  privacy: PrivacySettings;
  notifications: NotificationSettings;
  feedPrefs: FeedPreferences;
  createdAt: string;
  lastActiveAt: string;
}

export interface PublicUser {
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
  role: UserRole;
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
  profileVisibility: ProfileVisibility;
  createdAt: string;
}

export interface SessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  deviceLabel: string;
  browser: string;
  ipMasked: string;
  createdAt: string;
  lastSeenAt: string;
  mfaVerified: boolean;
  isNewDevice: boolean;
}

export interface VerificationCodeRecord {
  id: string;
  identifier: string; // email or phone
  codeHash: string;
  purpose: 'verify_email' | 'recover_password';
  expiresAt: string;
  used: boolean;
  attempts: number;
}

export interface MediaAttachment {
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

export interface PostRecord {
  id: string;
  authorId: string;
  content: string;
  media: MediaAttachment[];
  linkUrl?: string;
  linkTitle?: string;
  hashtags: string[];
  mentions: string[];
  location?: string;
  audience: AudienceType;
  communityId?: string;
  commentsRestricted: boolean;
  reactions: Record<string, string[]>; // emoji/type -> userIds
  sharesCount: number;
  sharedPostId?: string;
  isRemoved: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CommentRecord {
  id: string;
  postId: string;
  authorId: string;
  parentId?: string;
  depth: number;
  content: string;
  reactions: Record<string, string[]>;
  isRemoved: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GroupChangeLog {
  id: string;
  actorId: string;
  action: string;
  createdAt: string;
}

export interface ConversationRecord {
  id: string;
  type: 'direct' | 'group';
  name: string;
  description: string;
  avatarUrl?: string;
  participantIds: string[];
  adminIds: string[];
  moderatorIds: string[];
  pendingMemberIds: string[];
  requireApproval: boolean;
  onlyAdminsCanPost: boolean;
  inviteCode: string;
  pinnedMessageIds: string[];
  mutedBy: string[];
  archivedBy: string[];
  readBy: Record<string, string>; // userId -> ISO timestamp
  changeLog: GroupChangeLog[];
  lastMessageAt: string;
  createdAt: string;
}

export interface MessageRecord {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  media: MediaAttachment[];
  replyToId?: string;
  forwardedFromId?: string;
  reactions: Record<string, string[]>;
  status: 'sent' | 'delivered' | 'read';
  isPinned: boolean;
  isEdited: boolean;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CommunityLogEntry {
  id: string;
  actorId: string;
  action: string;
  targetId?: string;
  createdAt: string;
}

export interface CommunityRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  rules: string[];
  visibility: 'public' | 'private';
  requireApproval: boolean;
  avatarColor: string;
  coverUrl?: string;
  ownerId: string;
  adminIds: string[];
  moderatorIds: string[];
  memberIds: string[];
  pendingMemberIds: string[];
  inviteCode: string;
  conversationId?: string;
  modLog: CommunityLogEntry[];
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  category: NotificationCategory;
  actorId?: string;
  title: string;
  body: string;
  targetType?: 'post' | 'conversation' | 'community' | 'user' | 'security';
  targetId?: string;
  isRead: boolean;
  createdAt: string;
}

export interface ReportRecord {
  id: string;
  reporterId: string;
  targetType: 'user' | 'post' | 'comment' | 'message' | 'group' | 'community' | 'file';
  targetId: string;
  targetSummary: string;
  category:
    | 'spam'
    | 'assedio'
    | 'discurso_odio'
    | 'fraude'
    | 'violencia'
    | 'dados_pessoais'
    | 'seguranca_menores'
    | 'outro';
  description: string;
  status: 'pending' | 'reviewing' | 'resolved_action' | 'resolved_dismissed' | 'appealed';
  assignedAdminId?: string;
  decisionNote?: string;
  appealNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorLabel: string;
  action: string;
  targetType: string;
  targetId?: string;
  severity: 'info' | 'warning' | 'critical';
  details: string;
  ipMasked: string;
  createdAt: string;
}

export interface LegalDocuments {
  privacyPolicy: string;
  termsOfUse: string;
  updatedAt: string;
  updatedBy: string;
}

export interface AdminConfig {
  claimed: boolean;
  claimedEmail: string;
  claimedPasswordHash?: string;
  claimedTotpSecret?: string;
  pendingTotpSecret?: string;
  globalWordFilters: string[];
  spamRateLimitPerMinute: number;
  autoModEnabled: boolean;
  minAccountAgeForLinksHours: number;
  pendingSensitiveApprovals: {
    id: string;
    requestedBy: string;
    action: string;
    targetId: string;
    reason: string;
    status: 'pending' | 'approved' | 'rejected';
    createdAt: string;
  }[];
}

export interface DatabaseSchema {
  version: number;
  users: UserRecord[];
  sessions: SessionRecord[];
  verifications: VerificationCodeRecord[];
  posts: PostRecord[];
  comments: CommentRecord[];
  conversations: ConversationRecord[];
  messages: MessageRecord[];
  communities: CommunityRecord[];
  notifications: NotificationRecord[];
  reports: ReportRecord[];
  auditLogs: AuditLogEntry[];
  legal: LegalDocuments;
  adminConfig: AdminConfig;
}
