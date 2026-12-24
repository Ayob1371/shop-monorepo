// Relative Local Imports
import { router, publicProcedure, protectedProcedure, scopedProcedure, authedProcedure, tenantProcedure } from './trpc';
import { createContext } from './context';

// Exports
export { router, publicProcedure, protectedProcedure, scopedProcedure, authedProcedure, tenantProcedure };
export type { Context, ContextUser } from './context';
export { createContext };

// RBAC matrix (single source for core scopedProcedure + auth RBACService)
export { getRolePermissions, SCOPE_TO_PERMISSION } from './rbac';

// JWT infrastructure (منتقل‌شده از ماژول auth — تک منبع حقیقت)
export { signToken, verifyToken } from './token';
export type { SessionPayload } from './token';
