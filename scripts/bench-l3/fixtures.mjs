import { randomUUID } from 'node:crypto';
import { elapsedMs } from './config.mjs';

export function buildRichEntryContent(index, surpriseRef) {
  const chapterHint = (index % 4) + 1;
  const content = [
    {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: `虚构书页第 ${index + 1} 节（季度 ${chapterHint}）` }],
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: '这是一段仅用于隔离测试库延迟评估的结构化富文本内容，不包含任何真实用户记录或私人通信。',
        },
        {
          type: 'text',
          marks: [{ type: 'bold' }],
          text: '加粗摘要片段用来模拟真实书页中的多节点文本结构与序列化开销。',
        },
        {
          type: 'text',
          marks: [{ type: 'italic' }],
          text: '斜体注记补充了季度归章、放置排序与编辑器节点白名单校验的典型载荷规模。',
        },
        {
          type: 'text',
          text: '在没有分页的条目列表接口里，每增加一百条这样的已发布记录，响应字节数与 JSON 序列化时间都会线性上升。'.repeat(2),
        },
      ],
    },
    {
      type: 'blockquote',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: '引用段落用于还原纪念册年册阅读器中的多层嵌套结构，帮助观测后端读取、DTO 映射与网络传输的真实耗时。',
            },
          ],
        },
      ],
    },
    {
      type: 'bulletList',
      content: [1, 2, 3].map((itemNo) => ({
        type: 'listItem',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: `清单条目 ${itemNo}：虚构城市往来记录与时间轴节点占位文本，用于保持与常规长篇共同手帐条目相近的 JSON 体积。`,
              },
            ],
          },
        ],
      })),
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: '末尾段落汇总本页的虚构占位记录，确保单条正文保持在一千字符左右，便于在多次运行之间做可比对的延迟基线复测。'.repeat(2),
        },
      ],
    },
  ];
  if (surpriseRef) {
    content.push({
      type: 'surpriseRef',
      attrs: surpriseRef,
      content: [],
    });
  }
  return { schemaVersion: 1, type: 'doc', content };
}

export function extractPlainText(node) {
  if (!node || typeof node !== 'object') {
    return '';
  }
  if (typeof node.text === 'string') {
    return node.text;
  }
  if (!Array.isArray(node.content)) {
    return '';
  }
  return node.content.map(extractPlainText).filter(Boolean).join('\n');
}

export async function seedFixture({ prisma, userAId, userBId, cities, config }) {
  const seedStartedAt = process.hrtime.bigint();
  const now = new Date();
  const year = now.getUTCFullYear();

  const space = await prisma.sharedSpace.create({
    data: {
      ownerId: userAId,
      partnerId: userBId,
      state: 'ACTIVE',
      createdAt: new Date(Date.UTC(year, 0, 1, 0, 0, 0)),
      acceptedAt: new Date(Date.UTC(year, 0, 1, 0, 5, 0)),
    },
  });
  await prisma.sharedSpaceMembership.createMany({
    data: [
      { spaceId: space.id, userId: userAId, role: 'OWNER', acceptedAt: space.acceptedAt },
      { spaceId: space.id, userId: userBId, role: 'PARTNER', acceptedAt: space.acceptedAt },
    ],
  });

  const volume = await prisma.annualVolume.create({
    data: {
      spaceId: space.id,
      year,
      coverPreset: 'ivory',
      coverTitle: '虚构基准年册',
      createdAt: space.acceptedAt,
    },
  });
  const chapterByQuarter = new Map();
  for (const quarter of [1, 2, 3, 4]) {
    const chapter = await prisma.volumeChapter.create({
      data: { volumeId: volume.id, quarter },
    });
    chapterByQuarter.set(quarter, chapter.id);
  }

  const yearStartMs = Date.UTC(year, 0, 2, 0, 0, 0);
  const yearLatestMs = Math.max(yearStartMs + 60_000, now.getTime() - 60 * 60 * 1000);
  const spanMs = Math.max(1, yearLatestMs - yearStartMs);
  const diaryCutoff = Math.floor(config.entryCount * 0.4);
  const noteCutoff = Math.floor(config.entryCount * 0.8);

  const entryIds = [];
  const surpriseCandidates = [];
  const entryRows = [];

  for (let i = 0; i < config.entryCount; i += 1) {
    const entryId = randomUUID();
    entryIds.push(entryId);
    const authorId = i % 2 === 0 ? userAId : userBId;
    const recipientId = authorId === userAId ? userBId : userAId;
    const kind = i < diaryCutoff ? 'DIARY' : i < noteCutoff ? 'NOTE' : 'ECHO';
    const parentEntryId = kind === 'ECHO' && diaryCutoff > 0 ? entryIds[i % diaryCutoff] : null;
    const placedAt = new Date(yearStartMs + Math.floor((spanMs * i) / Math.max(1, config.entryCount)));
    const quarter = Math.floor(placedAt.getUTCMonth() / 3) + 1;
    const chapterId = chapterByQuarter.get(quarter) ?? null;

    let surpriseRef = null;
    if (i < config.surpriseCount) {
      const surpriseId = randomUUID();
      surpriseRef = {
        surpriseId,
        style: i % 2 === 0 ? 'ENVELOPE' : 'FOLD',
        genericLabel: '留给未来的小折页',
        showUnlockDate: i % 2 === 0,
      };
      surpriseCandidates.push({
        id: surpriseId,
        entryId,
        authorId,
        recipientId,
        index: i,
      });
    }

    const contentJson = buildRichEntryContent(i, surpriseRef);
    const body = extractPlainText(contentJson);
    entryRows.push({
      id: entryId,
      spaceId: space.id,
      volumeId: volume.id,
      chapterId,
      authorId,
      kind,
      state: 'PUBLISHED',
      title: `虚构基准书页 #${String(i + 1).padStart(3, '0')}`,
      contentJson,
      body,
      parentEntryId,
      revision: 1,
      placedAt,
      placementKey: randomUUID(),
      createdAt: placedAt,
      updatedAt: placedAt,
      publishedAt: placedAt,
    });
  }

  const baseEntryRows = entryRows.filter((row) => row.kind !== 'ECHO');
  const echoEntryRows = entryRows.filter((row) => row.kind === 'ECHO');
  await prisma.notebookEntry.createMany({ data: baseEntryRows });
  if (echoEntryRows.length > 0) {
    await prisma.notebookEntry.createMany({ data: echoEntryRows });
  }

  if (surpriseCandidates.length > 0) {
    const surpriseRows = surpriseCandidates.map((item) => {
      const unlockedUnnotified = item.index < 2;
      const unlockedNotified = item.index >= 2 && item.index < 4;
      const unlockAt = unlockedUnnotified
        ? new Date(now.getTime() - 60 * 60 * 1000)
        : unlockedNotified
          ? new Date(now.getTime() - 48 * 60 * 60 * 1000)
          : new Date(now.getTime() + (item.index + 5) * 24 * 60 * 60 * 1000);
      return {
        id: item.id,
        spaceId: space.id,
        volumeId: volume.id,
        entryId: item.entryId,
        authorId: item.authorId,
        recipientId: item.recipientId,
        unlockAt,
        timezone: 'Asia/Shanghai',
        payloadJson: {
          schemaVersion: 1,
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: '仅用于隔离测试基准的虚构附页载荷。' }],
            },
          ],
        },
        payloadVersion: 1,
        notifiedAt: unlockedNotified ? new Date(now.getTime() - 47 * 60 * 60 * 1000) : null,
      };
    });
    await prisma.notebookSurprise.createMany({ data: surpriseRows });
  }

  const dueCount = Math.min(config.duePostcardCount, config.postcardCount);
  const futureCount = Math.floor((config.postcardCount - dueCount) * 0.12);
  const deliveredCount = config.postcardCount - dueCount - futureCount;
  const postcardRows = [];
  const usedCityIds = new Set();
  const baseBody =
    '这是一封仅用于隔离测试库延迟基准评估的虚构明信片正文，不包含任何真实用户地址、邮箱或私人经历。';

  for (let i = 0; i < config.postcardCount; i += 1) {
    const originCity = cities[i % cities.length];
    let destIndex = (i * 7 + 3) % cities.length;
    if (cities.length > 1 && destIndex === i % cities.length) {
      destIndex = (destIndex + 1) % cities.length;
    }
    const destinationCity = cities[destIndex];
    usedCityIds.add(originCity.id);
    usedCityIds.add(destinationCity.id);

    const aToB = i % 2 === 0;
    const senderId = aToB ? userAId : userBId;
    const receiverId = aToB ? userBId : userAId;

    if (i < dueCount) {
      const deliverAt = new Date(now.getTime() - (120 + (i % 60)) * 60 * 1000);
      const sentAt = new Date(deliverAt.getTime() - (12 + (i % 24)) * 60 * 60 * 1000);
      postcardRows.push({
        id: randomUUID(),
        senderId,
        receiverId,
        body: baseBody,
        status: 'IN_TRANSIT',
        originCityId: originCity.id,
        destinationCityId: destinationCity.id,
        sentAt,
        deliverAt,
        deliveredAt: null,
        createdAt: sentAt,
        updatedAt: sentAt,
      });
    } else if (i < dueCount + futureCount) {
      const idx = i - dueCount;
      const deliverAt = new Date(now.getTime() + (18 + (idx % 78)) * 60 * 60 * 1000);
      const sentAt = new Date(now.getTime() - (1 + (idx % 6)) * 60 * 60 * 1000);
      postcardRows.push({
        id: randomUUID(),
        senderId,
        receiverId,
        body: baseBody,
        status: 'IN_TRANSIT',
        originCityId: originCity.id,
        destinationCityId: destinationCity.id,
        sentAt,
        deliverAt,
        deliveredAt: null,
        createdAt: sentAt,
        updatedAt: sentAt,
      });
    } else {
      const idx = i - dueCount - futureCount;
      const minutesBack = 120 + Math.floor((idx * 27 * 24 * 60) / Math.max(1, deliveredCount));
      const deliveredAt = new Date(now.getTime() - minutesBack * 60 * 1000);
      const transitHours = 12 + (idx % 60);
      const deliverAt = new Date(deliveredAt.getTime() - 15 * 60 * 1000);
      const sentAt = new Date(deliverAt.getTime() - transitHours * 60 * 60 * 1000);
      postcardRows.push({
        id: randomUUID(),
        senderId,
        receiverId,
        body: baseBody,
        status: 'DELIVERED',
        originCityId: originCity.id,
        destinationCityId: destinationCity.id,
        sentAt,
        deliverAt,
        deliveredAt,
        createdAt: sentAt,
        updatedAt: deliveredAt,
      });
    }
  }

  const batchSize = 500;
  for (let offset = 0; offset < postcardRows.length; offset += batchSize) {
    await prisma.postcard.createMany({ data: postcardRows.slice(offset, offset + batchSize) });
  }

  const firstQuarterChapterId =
    entryRows.find((row) => row.chapterId !== null)?.chapterId ?? chapterByQuarter.get(1);

  return {
    spaceId: space.id,
    volumeId: volume.id,
    chapterId: firstQuarterChapterId,
    fixtureSummary: {
      users: 2,
      spaces: 1,
      volumes: 1,
      chapters: 4,
      entriesPublished: entryRows.length,
      entriesWithRichText: entryRows.length,
      entriesWithSurpriseRef: surpriseCandidates.length,
      surprises: surpriseCandidates.length,
      postcardsTotal: postcardRows.length,
      postcardsDueInTransit: dueCount,
      postcardsFutureInTransit: futureCount,
      postcardsDelivered: deliveredCount,
      citiesUsed: usedCityIds.size,
      seedDurationMs: elapsedMs(seedStartedAt),
    },
  };
}
