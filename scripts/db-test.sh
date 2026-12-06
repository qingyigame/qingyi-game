#!/usr/bin/env bash
# 在一个空的 PostgreSQL 库上：模拟 Supabase 环境 → 按顺序跑全部迁移 → 跑全部权限测试。
# 用法：DATABASE_URL=postgres://用户:密码@主机:端口/空库 bash scripts/db-test.sh
# 注意：会往这个库里建表，只能用专门测试的空库，绝不能指向线上 Supabase。
set -euo pipefail
: "${DATABASE_URL:?请设置 DATABASE_URL，指向一个空的测试库}"
cd "$(dirname "$0")/.."
P=(psql "$DATABASE_URL" -q -X -v ON_ERROR_STOP=1)
"${P[@]}" -f supabase/tests/_local_supabase_stub.sql
for f in supabase/migrations/*.sql; do
  echo "迁移：$f"
  "${P[@]}" -f "$f"
done
for f in supabase/tests/*_test.sql; do
  echo "测试：$f"
  "${P[@]}" -t -f "$f" > /dev/null
done
echo "数据库测试全部通过"
