import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

try {
  await prisma.story.deleteMany({
    where: {
      title: { in: ['E2E 窗边故事一', 'E2E 窗边故事二', 'E2E 待审窗', 'E2E 撤回窗'] },
    },
  });
  process.stdout.write('[literature-e2e] story window cleaned\n');
} finally {
  await prisma.$disconnect();
}
