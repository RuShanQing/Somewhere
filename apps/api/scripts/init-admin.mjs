import 'dotenv/config';
import argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';

/**
 * 非生产环境的管理员账号初始化脚本（ADR 0015 / roles-p0-02）。
 * 写入独立 admins 账号池；与 HTTP 创建一样同事务写 admin_account_audit_logs，
 * source=SCRIPT、actor_admin_id 为空。不触碰 C 端 users 表。
 */
const ALLOWED_ROLES = ['SUPER_ADMIN', 'CONTENT_MODERATOR'];
const DEFAULT_ROLE = 'SUPER_ADMIN';

function readArg(name) {
  const prefix = `--${name}=`;
  const inline = process.argv.find((arg) => arg.startsWith(prefix));
  if (inline) {
    return inline.slice(prefix.length);
  }
  const index = process.argv.indexOf(`--${name}`);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  return typeof value === 'string' && !value.startsWith('--') ? value : undefined;
}

if (process.env.NODE_ENV === 'production') {
  process.stderr.write('[admin] 禁止在生产环境用脚本直接创建管理员\n');
  process.exit(1);
}

const email = (readArg('email') ?? process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
const password = readArg('password') ?? process.env.ADMIN_PASSWORD ?? '';
const displayName = (readArg('name') ?? process.env.ADMIN_DISPLAY_NAME ?? '初始管理员').trim();
const role = String(readArg('role') ?? process.env.ADMIN_ROLE ?? DEFAULT_ROLE)
  .trim()
  .toUpperCase();

if (!email || !email.includes('@')) {
  process.stderr.write('[admin] 需要 --email 或 ADMIN_EMAIL（虚构测试账号）\n');
  process.exit(1);
}
if (Array.from(password).length < 12 || password.length > 256) {
  process.stderr.write('[admin] 需要 --password 或 ADMIN_PASSWORD（12–256 字符）\n');
  process.exit(1);
}
if (!displayName || Array.from(displayName).length > 32) {
  process.stderr.write('[admin] --name 须为 1–32 字符\n');
  process.exit(1);
}
if (!ALLOWED_ROLES.includes(role)) {
  process.stderr.write(`[admin] --role 只支持 ${ALLOWED_ROLES.join(' / ')}\n`);
  process.exit(1);
}

const passwordHash = await argon2.hash(password, {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
});

const prisma = new PrismaClient();
try {
  const existing = await prisma.admin.findUnique({ where: { emailNormalized: email } });
  if (existing) {
    process.stderr.write('[admin] 该邮箱已在管理员账号池中；不重复创建\n');
    process.exitCode = 1;
  } else {
    const admin = await prisma.$transaction(async (tx) => {
      const created = await tx.admin.create({
        data: { emailNormalized: email, displayName, passwordHash, role },
      });
      await tx.adminAccountAuditLog.create({
        data: {
          actorAdminId: null,
          targetAdminId: created.id,
          action: 'CREATE',
          toRole: role,
          toActive: true,
          source: 'SCRIPT',
        },
      });
      return created;
    });
    process.stdout.write(`[admin] 已创建 ${role}：adminId=${admin.id}\n`);
  }
} finally {
  await prisma.$disconnect();
}