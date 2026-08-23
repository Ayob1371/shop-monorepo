#!/bin/bash

echo "1. Adding superjson transformer to tRPC instance..."
cat > modules/auth/routers/trpc.ts << 'EOF'
// ==========================================================
// ROUTERS: Unified tRPC Context & Protected Procedure
// ==========================================================
import { initTRPC, TRPCError } from '@trpc/server';
import { Prisma } from '@prisma/client';
import superjson from 'superjson';
import { verifyToken, SessionPayload } from '../infrastructure/token';
import { Permission } from '../domain/permissions';
import { RBACService } from '../services/RBACService';
import { mapAuthErrorToTRPC } from '../domain/errors';
import { prisma } from '../../../lib/prisma';

export type SafeUser = Omit<Prisma.UserGetPayload<{}>, 'passwordHash'>;
export interface Context { user: SafeUser | null; session: SessionPayload | null; }

export const createContext = async (opts: any): Promise<Context> => {
  const req = opts.req;
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return { user: null, session: null };
  const token = authHeader.substring(7);
  try {
    const sessionPayload = await verifyToken(token);
    const dbSession = await prisma.session.findUnique({ where: { id: sessionPayload.sessionId } });
    if (!dbSession || dbSession.expiresAt < new Date() || dbSession.revokedAt !== null) return { user: null, session: null };
    const user = await prisma.user.findUnique({
      where: { id: sessionPayload.userId },
      select: { id: true, email: true, name: true, role: true, warehouseId: true, createdAt: true, updatedAt: true }
    });
    if (!user) return { user: null, session: null };
    return { user, session: sessionPayload };
  } catch (e) { return { user: null, session: null }; }
};

const t = initTRPC.context<Context>().create({
  transformer: superjson,
});

export const router = t.router;
export const publicProcedure = t.procedure;

type ScopeGetter<TInput> = (input: TInput, ctx: Context) => { warehouseId?: string };
export function protectedProcedure<TInput = undefined>(requiredPermission: Permission, scopeGetter?: ScopeGetter<TInput>) {
  return t.procedure.use(async ({ ctx, next, input }) => {
    if (!ctx.user || !ctx.session) throw new TRPCError({ code: 'UNAUTHORIZED', message: 'احراز هویت الزامی است' });
    try {
      RBACService.enforcePermission(ctx.user.role, requiredPermission);
      if (scopeGetter) {
        const resourceScope = scopeGetter(input as TInput, ctx);
        RBACService.enforceScope(ctx.user.warehouseId, resourceScope);
      }
    } catch (e) { throw mapAuthErrorToTRPC(e); }
    return next({ ctx: { ...ctx, user: ctx.user, session: ctx.session } });
  });
}
EOF

echo "2. Fixing Next.js API route handler..."
cat > app/api/trpc/\[trpc\]/route.ts << 'EOF'
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { appRouter } from '@/server/router';
import { createContext } from '@/server/trpc';

const handler = (req: Request) =>
  fetchRequestHandler({
    router: appRouter,
    req,
    endpoint: '/api/trpc',
    createContext,
  });

export { handler as GET, handler as POST };
EOF

echo "3. Fixing frontend tRPC calls (inventory prefix)..."
node -e "
const fs = require('fs');
let f = 'app/page.tsx';
if (fs.existsSync(f)) {
  let s = fs.readFileSync(f, 'utf8');
  s = s.replace(/trpc\.getProducts/g, 'trpc.inventory.getProducts');
  s = s.replace(/trpc\.createProduct/g, 'trpc.inventory.createProduct');
  s = s.replace(/utils\.getProducts/g, 'utils.inventory.getProducts');
  fs.writeFileSync(f, s);
  console.log('Frontend fixed!');
}
"

echo "4. Running TypeScript check..."
npx tsc --noEmit
echo "Done!"
