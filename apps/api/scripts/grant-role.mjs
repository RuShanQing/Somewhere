import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

/**
 * 非生产环境的后台角色授予脚本（TASK-020 起同时支持 MODERATOR）。
 * 只允许授予 MODERATOR / ADMIN；不提供 USER 降级入口（降级属于受审计的角色管理）。
 * TASK-021 起与 HTTP 变更一样写入 role_changes，source=SCRIPT、actor_id 为空。
 */
const ALLOWED_ROLES = ['MODERATOR', 'ADMIN'];
const DEFAULT_ROLE = 'ADMIN';

function readArg(name) {
  const index = process.argv.indexOf(`--${name}`);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  return typeof value === 'string' && !value.startsWith('--') ? value : undefined;
}

function readEmail() {
  const raw = readArg('email') ?? process.env.ADMIN_EMAIL ?? '';
  return raw.trim().toLowerCase();
}

function readRole() {
  const raw = readArg('role') ?? process.env.GRANT_ROLE ?? DEFAULT_ROLE;
  return String(raw).trim().toUpperCase();
}

if (process.env.NODE_ENV === 'production') {
  process.stderr.write('[role] 禁止在生产环境直接授予后台角色\n');
  process.exit(1);
}

const email = readEmail();
if (!email || !email.includes('@')) {
  process.stderr.write('[role] 需要 --email 或 ADMIN_EMAIL（虚构测试账号）\n');
  process.exit(1);
}

const role = readRole();
if (!ALLOWED_ROLES.includes(role)) {
  process.stderr.write(
    `[role] --role 只支持 ${ALLOWED_ROLES.join(' / ')}，收到：${role || '(空)'}\n`,
  );
  process.exit(1);
}

const prisma = new PrismaClient();
try {
  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { emailNormalized: email } });
    if (!user) {
      return { status: 'MISSING' };
    }
    if (user.role === role) {
      return { status: 'UNCHANGED', userId: user.id };
    }
    await tx.user.update({ where: { id: user.id }, data: { role } });
    await tx.roleChange.create({
      data: {
        actorId: null,
        targetUserId: user.id,
        fromRole: user.role,
        toRole: role,
        source: 'SCRIPT',
      },
    });
    return { status: 'GRANTED', userId: user.id };
  });

  if (result.status === 'MISSING') {
    process.stderr.write('[role] 未找到该账号；请先注册后再授予角色\n');
    process.exitCode = 1;
  } else if (result.status === 'UNCHANGED') {
    process.stdout.write(`[role] 已是 ${role}：userId=${result.userId}\n`);
  } else {
    process.stdout.write(`[role] 已授予 ${role}：userId=${result.userId}\n`);
  }
} finally {
  await prisma.$disconnect();
}
