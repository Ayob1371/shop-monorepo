#!/bin/bash

echo "1. Stopping old servers..."
kill -9 $(pgrep -f "next dev") 2>/dev/null
kill -9 $(pgrep -f "tsx watch") 2>/dev/null
sleep 2

echo "2. Fixing postcss.config.mjs..."
cat > postcss.config.mjs << 'EOF'
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};
export default config;
EOF

echo "3. Clearing .next cache..."
rm -rf .next

echo "4. Starting server in background..."
nohup npm run dev > server.log 2>&1 &

echo "5. Waiting 15 seconds for server to start..."
sleep 15

echo "6. Sending login request..."
curl -s -X POST http://localhost:3000/api/trpc/auth.login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@shop.com","password":"password123"}'

echo -e "\n\nDone! Check the output above."
