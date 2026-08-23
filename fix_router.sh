#!/bin/bash

echo "1. Fixing server/router.ts to use t.router properly..."
cat > server/router.ts << 'EOF'
// ==========================================================
// ROOT ROUTER: Application Entry Point
// ==========================================================
import { router } from './trpc';
import { authRouter } from '../modules/auth';
import { inventoryRouter } from '../modules/inventory/router';

export const appRouter = router({
  auth: authRouter,
  inventory: inventoryRouter,
});

export type AppRouter = typeof appRouter;
EOF

echo "2. Replacing app/page.tsx with a clean test page..."
cat > app/page.tsx << 'EOF'
"use client";

import { trpc } from "@/app/_trpc/client";

export default function Home() {
  // Example of calling the auth login route
  const login = trpc.auth.login.useMutation({
    onSuccess: (data) => {
      console.log("Login successful:", data);
    },
  });

  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-24">
      <h1 className="text-2xl font-bold">Shop Management System</h1>
      <p className="mt-4 text-gray-500">Auth Module Integrated Successfully.</p>
      
      <button 
        className="mt-8 px-4 py-2 bg-blue-600 text-white rounded"
        onClick={() => login.mutate({ email: "admin@shop.com", password: "password123" })}
      >
        Test Login
      </button>
    </main>
  );
}
EOF

echo "3. Running final TypeScript check..."
npx tsc --noEmit
echo "Done! If you see no errors above, everything is fixed."
