import { prisma } from '@shop/database';
import { UnauthorizedError } from '../domain/errors';
import { hash, verify } from '@node-rs/argon2';
import { ARGON2_CONFIG } from '../domain/constants';

export class AuthService {
  static async hashPassword(password: string): Promise<string> {
    return hash(password, ARGON2_CONFIG);
  }

  static async verifyPassword(hashedPassword: string, password: string): Promise<boolean> {
    return verify(hashedPassword, password, ARGON2_CONFIG);
  }

  /** ورود با شماره موبایل — یوزرنیم کاربران همان شماره است (نه ایمیل). */
  static async validateUser(mobile: string, password: string) {
    const user = await prisma.user.findUnique({ where: { mobile } });
    if (!user) throw new UnauthorizedError('Invalid credentials');
    if (user.active === false) throw new UnauthorizedError('حساب شما توسط مدیریت قفل شده است');

    const valid = await this.verifyPassword(user.passwordHash, password);
    if (!valid) throw new UnauthorizedError('Invalid credentials');

    return user;
  }
}
