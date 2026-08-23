// External Imports
// (None)

// Interfaces & Types Definition
export interface Context {
  user: {
    id: string;
    scopes: string[];
    shopId: string;
  };
}

// Main Logic Implementation
export const createContext = async (): Promise<Context> => {
  return {
    user: {
      id: 'mock-user-id',
      scopes: ['catalog:read', 'catalog:write'],
      shopId: 'mock-shop-id',
    },
  };
};
