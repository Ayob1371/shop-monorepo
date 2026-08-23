const fs = require('fs');
let s = fs.readFileSync('prisma/schema.prisma', 'utf8');

// Replace User model entirely
s = s.replace(/model User {[\s\S]*?}\n/, `model User {
  id            String      @id @default(cuid())
  email         String      @unique
  name          String?
  passwordHash  String
  role          SystemRole  @default(CUSTOMER)
  warehouseIds  String[]  
  tokenVersion  Int         @default(1)
  sessions      Session[]
  auditLogs     AuditLog[]
  createdAt     DateTime    @default(now())
  updatedAt     DateTime    @updatedAt
  @@index([role])
}
`);

// Replace Session model entirely
s = s.replace(/model Session {[\s\S]*?}\n/, `model Session {
  id             String    @id @default(cuid())
  userId         String
  user           User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  token          String    @unique
  expiresAt      DateTime
  revokedAt      DateTime?
  actorId        String?   
  createdAt      DateTime  @default(now())
  @@index([userId])
  @@index([expiresAt])
}
`);

// Replace AuditLog model entirely
s = s.replace(/model AuditLog {[\s\S]*?}\n/, `model AuditLog {
  id        String    @id @default(cuid())
  actorId   String?   
  userId    String?
  user      User?     @relation(fields: [userId], references: [id], onDelete: SetNull)
  action    String
  entity    String?
  entityId  String?
  metadata  String?
  ipAddress String?
  createdAt DateTime  @default(now())
  @@index([userId])
  @@index([actorId])
  @@index([createdAt])
}
`);

fs.writeFileSync('prisma/schema.prisma', s);
console.log('Schema patched successfully!');
