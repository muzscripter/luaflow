import {
  AppError,
  type MembershipProfileDto,
  type UpdateMembershipProfileRequest,
  type UpdateProfileRequest,
} from '@luaflow/contracts';
import { Prisma, type DatabaseClient, type User } from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import type { LibraryAuthorizer } from './library.service.js';

const USERNAME_TAKEN = 'That username is taken. Try another one.';

/** The member's own name, username, and title in a studio. Nobody can edit someone else's. */
export class ProfileService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: LibraryAuthorizer,
  ) {}

  async updateProfile(userId: string, input: UpdateProfileRequest): Promise<User> {
    try {
      return await this.db.user.update({
        where: { id: userId },
        data: {
          ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
          ...(input.username !== undefined ? { username: input.username } : {}),
          ...(input.jobRole !== undefined ? { jobRole: input.jobRole } : {}),
          ...(input.startWith !== undefined ? { startWith: input.startWith } : {}),
          ...(input.productNews !== undefined ? { productNews: input.productNews } : {}),
          ...(input.onboarded ? { onboardedAt: new Date() } : {}),
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError('conflict', USERNAME_TAKEN, [
          { path: 'username', message: USERNAME_TAKEN },
        ]);
      }
      throw error;
    }
  }

  async membershipProfile(ctx: MembershipContext): Promise<MembershipProfileDto> {
    await this.authorizer.assertAllowed(ctx, 'org.read');
    const row = await this.db.membership.findUnique({
      where: { id: ctx.membership.id },
      select: { title: true },
    });
    return { title: row?.title ?? null };
  }

  async updateMembershipProfile(
    ctx: MembershipContext,
    input: UpdateMembershipProfileRequest,
  ): Promise<MembershipProfileDto> {
    await this.authorizer.assertAllowed(ctx, 'org.read');
    const row = await this.db.membership.update({
      where: { id: ctx.membership.id },
      data: { title: input.title },
      select: { title: true },
    });
    return { title: row.title };
  }
}
