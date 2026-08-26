// Workspace Internal Imports
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { createContext } from '@shop/core';
import { appRouter } from '../../../../../server/router';

// Constants & Enums
const handler = (req: Request) => {
  return fetchRequestHandler({
    endpoint: '/api/trpc',
    req,
    router: appRouter,
    createContext: () => createContext({ req }),
  });
};

// Exports
export { handler as GET, handler as POST };
