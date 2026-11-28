#!/bin/sh
# make-migrations.sh — تولید SQL کامل اسکیما برای نخستین نصب دسکتاپ
# خروجی: resources/prisma-migrations/<تاریخ>_full_desktop_schema.sql
# هر تغییر آیندهٔ اسکیما: با `prisma migrate diff --from-migrations ... --to-schema-datamodel`
# به‌صورت افتراقی اضافه شود تا دادهٔ مشتریان حفظ بماند.
set -e
cd "$(dirname "$0")/../.."
OUT="desktop/resources/prisma-migrations"
mkdir -p "$OUT"
npx prisma migrate diff --from-empty --to-schema-datamodel packages/database/prisma/schema.prisma --script > "$OUT/$(date +%Y%m%d)000000_full_desktop_schema.sql"
for d in packages/database/prisma/migrations/*/; do
  n=$(basename "$d")
  case "$n" in *reservation_overlap_constraint*) cat "$d/migration.sql" >> "$OUT/$(date +%Y%m%d)000000_full_desktop_schema.sql";; esac
done
echo "مگر دسکتاپ ساخته شد: $OUT"
