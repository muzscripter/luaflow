import type { SessionSummary, UserDto } from '@luaflow/contracts';
import type { Session, User } from '@luaflow/db';

export function toUserDto(user: User): UserDto {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    username: user.username,
    emailVerified: user.emailVerifiedAt !== null,
    createdAt: user.createdAt.toISOString(),
    jobRole: user.jobRole,
    startWith: user.startWith,
    productNews: user.productNews,
    onboarded: user.onboardedAt !== null,
    aiImprovementOptIn: user.aiImprovementOptIn,
  };
}

export function toSessionSummary(session: Session, currentSessionId: string): SessionSummary {
  return {
    id: session.id,
    current: session.id === currentSessionId,
    createdAt: session.createdAt.toISOString(),
    lastSeenAt: session.lastSeenAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    ipAddress: session.ipAddress,
    userAgent: session.userAgent,
  };
}
