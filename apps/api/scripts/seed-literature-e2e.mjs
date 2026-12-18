import { createHash } from 'node:crypto';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

function hash(value) {
  return createHash('sha256').update(Buffer.from(value, 'utf8')).digest('hex');
}

function unitVectorLiteral(weights) {
  const norm = Math.hypot(...weights);
  const vec = new Array(1536).fill(0);
  if (norm > 0) {
    for (let i = 0; i < weights.length; i += 1) {
      vec[i] = weights[i] / norm;
    }
  }
  return `[${vec.join(',')}]`;
}

function utcDate(offsetDays) {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetDays));
}

async function createPublishedWork({
  workId,
  title,
  authorName,
  form,
  mood,
  body,
  issueOffset = 0,
  createIssue = true,
  vectorWeights = null,
}) {
  const contentHash = hash(`${workId}:${body}`);
  const issueDate = utcDate(issueOffset);

  await prisma.literaryWork.create({
    data: {
      workId,
      title,
      authorName,
      originalLanguage: 'zh-Hans',
      displayLanguage: 'zh-Hans',
      form,
      mood,
      summary: 'E2E 测试作品，不是真实文学推荐。',
    },
  });

  const version = await prisma.literaryVersion.create({
    data: {
      workId,
      contentHash,
      schemaVersion: 1,
      contentBody: body,
      sourcePath: `approved/${workId}.md`,
      title,
      authorName,
      originalLanguage: 'zh-Hans',
      displayLanguage: 'zh-Hans',
      form,
      mood,
    },
  });

  if (vectorWeights !== null) {
    const literal = unitVectorLiteral(vectorWeights);
    await prisma.$executeRaw`
      UPDATE "literary_versions"
      SET "static_embedding" = ${literal}::vector
      WHERE "id" = ${version.id}::uuid
    `;
  }

  await prisma.literaryWork.update({
    where: { workId },
    data: { currentVersionId: version.id },
  });

  await prisma.literaryApproval.create({
    data: {
      versionId: version.id,
      workId,
      scope: 'ORIGINAL_TEXT',
      contentHash,
      rightsType: 'LICENSED',
      evidenceKey: `${workId}/${contentHash}/original.json`,
      approvedBy: 'E2E 维护者',
      approvedAt: issueDate,
      expiresAt: null,
    },
  });

  await prisma.literaryPublicGrant.create({
    data: {
      versionId: version.id,
      workId,
      grantedAt: issueDate,
      expiresAt: null,
    },
  });

  if (createIssue) {
    const issue = await prisma.dailyIssue.create({ data: { issueDate } });
    const revision = await prisma.dailyIssueRevision.create({
      data: {
        issueId: issue.id,
        revisionNumber: 1,
        action: 'SELECT',
        versionId: version.id,
      },
    });
    await prisma.dailyIssue.update({
      where: { id: issue.id },
      data: { currentRevisionId: revision.id },
    });
  }

  return version;
}

async function main() {
  await prisma.$executeRaw`TRUNCATE TABLE "literature_audit_records", "literature_sync_records", "literary_daily_issue_revisions", "literary_daily_issues", "literary_public_grants", "literary_approvals", "literary_versions", "literary_works" RESTART IDENTITY CASCADE`;

  await createPublishedWork({
    workId: 'e2e-today-essay',
    title: 'E2E 今日散文',
    authorName: '测试作者甲',
    form: 'ESSAY',
    mood: 'ORDINARY_DAYS',
    body: '今天的测试正文。\n\n窗边有一盏灯，风从走廊尽头吹来。',
    issueOffset: 0,
    vectorWeights: [1, 0, 0, 0],
  });

  await createPublishedWork({
    workId: 'e2e-yesterday-poem',
    title: 'E2E 昨日诗页',
    authorName: '测试作者乙',
    form: 'POEM',
    mood: 'SOLITUDE_AND_ALONENESS',
    body: '第一行\n第二行\n第三行',
    issueOffset: -1,
    vectorWeights: [0.2, 0.98, 0, 0],
  });

  await createPublishedWork({
    workId: 'e2e-before-letter',
    title: 'E2E 前日书信',
    authorName: '测试作者丙',
    form: 'LETTER',
    mood: 'CITY_AND_DISTANCE',
    body: '这是一封测试书信。\n\n城市在远处亮着。',
    issueOffset: -2,
    vectorWeights: [0.92, 0.39, 0, 0],
  });

  const longParagraph = (index) =>
    `第 ${index} 段：窗外的光慢慢移过桌面，街角传来很轻的说话声。` +
    '有人把一封写给远方的信折好，夹进书里，等到下一个晴天再寄出去。' +
    '这是一段原创测试文字，用来验证较长正文在窄屏上的换行、段落间距与末尾可达性。';
  await createPublishedWork({
    workId: 'e2e-long-reading',
    title: 'E2E 长文阅读',
    authorName: '测试作者戊',
    form: 'ESSAY',
    mood: 'TIME_AND_MEMORY',
    body: [
      ...Array.from({ length: 12 }, (_, index) => longParagraph(index + 1)),
      'The afternoon light stayed on the windowsill while the city grew quiet enough for a long paragraph to finish.',
      '长文结束：读完以后，应该还能看见清楚的正文结束标记。',
    ].join('\n\n'),
    createIssue: false,
    vectorWeights: [0.65, 0.76, 0, 0],
  });

  const withdrawnBody = '撤回正文不应显示。';
  const withdrawnHash = hash(`e2e-withdrawn:${withdrawnBody}`);
  await prisma.literaryWork.create({
    data: {
      workId: 'e2e-withdrawn',
      title: 'E2E 已撤回',
      authorName: '测试作者丁',
      originalLanguage: 'zh-Hans',
      displayLanguage: 'zh-Hans',
      form: 'ESSAY',
      mood: 'TIME_AND_MEMORY',
    },
  });
  const withdrawnVersion = await prisma.literaryVersion.create({
    data: {
      workId: 'e2e-withdrawn',
      contentHash: withdrawnHash,
      schemaVersion: 1,
      contentBody: withdrawnBody,
      sourcePath: 'approved/e2e-withdrawn.md',
      title: 'E2E 已撤回',
      authorName: '测试作者丁',
      originalLanguage: 'zh-Hans',
      displayLanguage: 'zh-Hans',
      form: 'ESSAY',
      mood: 'TIME_AND_MEMORY',
    },
  });
  const withdrawnLiteral = unitVectorLiteral([0.99, 0.14, 0, 0]);
  await prisma.$executeRaw`
    UPDATE "literary_versions"
    SET "static_embedding" = ${withdrawnLiteral}::vector
    WHERE "id" = ${withdrawnVersion.id}::uuid
  `;
  await prisma.literaryWork.update({
    where: { workId: 'e2e-withdrawn' },
    data: { currentVersionId: withdrawnVersion.id },
  });
  await prisma.literaryApproval.create({
    data: {
      versionId: withdrawnVersion.id,
      workId: 'e2e-withdrawn',
      scope: 'ORIGINAL_TEXT',
      contentHash: withdrawnHash,
      rightsType: 'LICENSED',
      evidenceKey: `e2e-withdrawn/${withdrawnHash}/original.json`,
      approvedBy: 'E2E 维护者',
      approvedAt: utcDate(-3),
      expiresAt: null,
      withdrawnAt: utcDate(-1),
    },
  });
  await prisma.literaryPublicGrant.create({
    data: {
      versionId: withdrawnVersion.id,
      workId: 'e2e-withdrawn',
      grantedAt: utcDate(-3),
      revokedAt: utcDate(-1),
    },
  });

  // “远方的一扇窗”测试用公开城市故事；只写隔离测试库，不是真实推荐。
  await prisma.story.deleteMany({
    where: {
      title: { in: ['E2E 窗边故事一', 'E2E 窗边故事二', 'E2E 待审窗', 'E2E 撤回窗'] },
    },
  });
  const city = await prisma.city.findFirst({ orderBy: { name: 'asc' } });
  if (city === null) {
    throw new Error('测试库缺少城市目录，无法创建窗边故事');
  }
  const author = await prisma.user.upsert({
    where: { emailNormalized: 'lit.window.e2e@example.test' },
    update: { nickname: '窗边作者' },
    create: {
      emailNormalized: 'lit.window.e2e@example.test',
      passwordHash: 'not-a-real-password-hash',
      nickname: '窗边作者',
      adultConfirmedAt: utcDate(-30),
    },
  });

  const storyBase = {
    authorId: author.id,
    cityId: city.id,
    body: '窗边有一盏灯，街上的雨刚停，店里的人把椅子一把把翻到桌上。',
    submittedAt: utcDate(-2),
    reviewedAt: utcDate(-2),
    reviewedById: author.id,
  };

  await prisma.story.create({
    data: {
      ...storyBase,
      title: 'E2E 窗边故事一',
      topicTags: ['城市日常', '日常'],
      inviteOptIn: true,
      reviewStatus: 'APPROVED',
      publicConsentAt: utcDate(-2),
      publishedAt: new Date(Date.now() - 60 * 60 * 1000),
    },
  });
  await prisma.story.create({
    data: {
      ...storyBase,
      title: 'E2E 窗边故事二',
      topicTags: ['城市日常'],
      inviteOptIn: false,
      reviewStatus: 'APPROVED',
      publicConsentAt: utcDate(-2),
      publishedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
    },
  });
  await prisma.story.create({
    data: {
      ...storyBase,
      title: 'E2E 待审窗',
      topicTags: ['城市日常'],
      reviewStatus: 'PENDING',
      publishedAt: null,
      publicConsentAt: null,
    },
  });
  await prisma.story.create({
    data: {
      ...storyBase,
      title: 'E2E 撤回窗',
      topicTags: ['城市日常'],
      reviewStatus: 'REMOVED',
      publicConsentAt: utcDate(-2),
      publishedAt: utcDate(-2),
      archivedAt: utcDate(-1),
      removedBy: 'AUTHOR',
    },
  });

  process.stdout.write('[literature-e2e] seeded\n');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
