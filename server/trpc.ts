import { initTRPC, TRPCError } from '@trpc/server';
import superjson from 'superjson';
import { ZodError } from 'zod';

export interface Context {
  user: {
    id: string;
    scopes: string[];
    shopId: string;
  };
}

export const createContext = async (): Promise<Context> => {
  return {
    user: {
      id: 'mock-user-id',
      scopes: ['catalog:read', 'catalog:write'],
      shopId: 'mock-shop-id',
    },
  };
};

const t = initTRPC.context<Context>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    const isProd = process.env.NODE_ENV === 'production';
    const isZod = error.cause instanceof ZodError;
    return {
      ...shape,
      message: isZod ? 'Invalid input.' : shape.message,
      data: {
        ...shape.data,
        stack: isProd ? undefined : shape.data.stack,
        zodError: isZod ? (isProd ? null : (error.cause as ZodError).flatten()) : null,
      },
    };
  },
});

export const router = t.router;
export const publicProcedure = t.procedure;

export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user) throw new TRPCError({ code: 'UNAUTHORIZED' });
  return next({ ctx: { ...ctx, user: ctx.user } });
});

export const scopedProcedure = (requiredScope: string) =>
  protectedProcedure.use(({ ctx, next }) => {
    if (!ctx.user.scopes.includes(requiredScope)) {
      throw new TRPCError({ code: 'FORBIDDEN', message: `Missing scope: ${requiredScope}` });
    }
    return next();
  });
