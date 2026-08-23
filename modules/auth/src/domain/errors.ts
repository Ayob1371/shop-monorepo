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
 * IMPORTANT: If the error is already a TRPCError (e.g. NOT_FOUND thrown
 * manually inside a route handler), it must be passed through unchanged —
 * otherwise it gets swallowed here and silently downgraded to a generic
 * INTERNAL_SERVER_ERROR (500), hiding the real, more useful error code.
 *
 * NOTE: This exact check was removed in a later rewrite of this file and
 * had to be re-added. If you regenerate this file from scratch again,
 * make sure this check survives.
 */
export function mapAuthErrorToTRPC(error: unknown): TRPCError {
  if (error instanceof TRPCError) {
    return error;
  }
  if (error instanceof UnauthorizedError) {
    return new TRPCError({ code: 'UNAUTHORIZED', message: error.message });
  }
  if (error instanceof ForbiddenError) {
    return new TRPCError({ code: 'FORBIDDEN', message: error.message });
  }
  return new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'خطای داخلی سرور' });
}
