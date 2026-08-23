// ==========================================================
// DOMAIN: Auth & RBAC - Custom Error Classes & Mapper
// ==========================================================

import { TRPCError } from '@trpc/server';

export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthError';
    Object.setPrototypeOf(this, AuthError.prototype);
  }
}

export class UnauthorizedError extends AuthError {
  constructor(message = 'احراز هویت الزامی است') {
    super(message);
    this.name = 'UnauthorizedError';
    Object.setPrototypeOf(this, UnauthorizedError.prototype);
  }
}

export class ForbiddenError extends AuthError {
  constructor(message = 'دسترسی کافی ندارید') {
    super(message);
    this.name = 'ForbiddenError';
    Object.setPrototypeOf(this, ForbiddenError.prototype);
  }
}

/**
 * Maps domain AuthErrors to tRPC errors to prevent 500 Internal Server Errors.
 */
export function mapAuthErrorToTRPC(error: unknown): TRPCError {
  if (error instanceof UnauthorizedError) {
    return new TRPCError({ code: 'UNAUTHORIZED', message: error.message });
  }
  if (error instanceof ForbiddenError) {
    return new TRPCError({ code: 'FORBIDDEN', message: error.message });
  }
  return new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'خطای داخلی سرور' });
}
