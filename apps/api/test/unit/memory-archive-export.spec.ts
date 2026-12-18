import { describe, expect, it } from 'vitest';
import { renderSanitizedMemoryMarkdown } from '../../src/common/memory-content';
import {
  buildPersonalMemoryExport,
  PERSONAL_MEMORY_EXPORT_ARCHIVE_TYPE,
  PERSONAL_MEMORY_EXPORT_SCHEMA_VERSION,
} from '../../src/modules/memory/domain/personal-memory-export';
import { canExportAnnualVolume } from '../../src/modules/notebook/domain/annual-volume';
import {
  buildNotebookVolumeExport,
  EXPORT_RESTRICTED_POSTCARD_PLACEHOLDER,
  EXPORT_WITHDRAWN_ENTRY_PLACEHOLDER,
  EXPORT_WITHDRAWN_ENTRY_TITLE,
  EXPORT_WITHDRAWN_SELF_NOTE,
  VOLUME_EXPORT_ARCHIVE_TYPE,
  VOLUME_EXPORT_SCHEMA_VERSION,
} from '../../src/modules/notebook/domain/volume-export';

describe('U-18 脱敏静态归档导出纯策略', () => {
  it('renderSanitizedMemoryMarkdown 只保留白名单节点，彻底剥离媒体标识与 surpriseRef', () => {
    const doc = {
      schemaVersion: 1,
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '码头记录' }] },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: '海风', marks: [{ type: 'bold' }] },
            { type: 'text', text: '吹过', marks: [{ type: 'italic' }] },
            { type: 'hardBreak' },
            { type: 'text', text: '旧船坞。' },
          ],
        },
        {
          type: 'blockquote',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '慢一点也无妨' }] }],
        },
        {
          type: 'bulletList',
          content: [
            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: '灯塔' }] }] },
          ],
        },
        {
          type: 'orderedList',
          content: [
            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: '邮票' }] }] },
          ],
        },
        {
          type: 'imageCard',
          attrs: { mediaId: '55555555-5555-4555-8555-555555555551', caption: '港口夕阳' },
          content: [],
        },
        {
          type: 'audioCard',
          attrs: { mediaId: '55555555-5555-4555-8555-555555555552' },
          content: [],
        },
        {
          type: 'surpriseRef',
          attrs: { surpriseId: '55555555-5555-4555-8555-555555555553', style: 'ENVELOPE' },
          content: [{ type: 'text', text: 'LEAK_FORBIDDEN' }],
        },
        { type: 'script', content: [{ type: 'text', text: 'alert(1)' }] },
      ],
    };

    const rendered = renderSanitizedMemoryMarkdown(doc, 'fallback');
    expect(rendered).toContain('## 码头记录');
    expect(rendered).toContain('**海风***吹过*\n旧船坞。');
    expect(rendered).toContain('> 慢一点也无妨');
    expect(rendered).toContain('- 灯塔');
    expect(rendered).toContain('1. 邮票');
    expect(rendered).toContain('[图片：港口夕阳]');
    expect(rendered).toContain('[音频]');
    expect(rendered).not.toContain('55555555-5555-4555-8555-555555555551');
    expect(rendered).not.toContain('55555555-5555-4555-8555-555555555552');
    expect(rendered).not.toContain('55555555-5555-4555-8555-555555555553');
    expect(rendered).not.toContain('LEAK_FORBIDDEN');
    expect(rendered).not.toContain('alert(1)');

    expect(renderSanitizedMemoryMarkdown(null, '  旧纯文本内容  ')).toBe('旧纯文本内容');
  });

  it('buildPersonalMemoryExport 生成脱敏 JSON 与 Markdown，绝不含敏感标识', () => {
    const exportedAt = new Date('2026-12-19T00:00:00.000Z');
    const result = buildPersonalMemoryExport(
      [
        {
          id: '11111111-1111-4111-8111-111111111111',
          title: '旧笔记本',
          body: '纯文本片段',
          contentJson: null,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-02T00:00:00.000Z'),
        },
        {
          id: '11111111-1111-4111-8111-111111111112',
          title: '海边胶片',
          body: '海风\n[图片]',
          contentJson: {
            schemaVersion: 1,
            type: 'doc',
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: '海风' }] },
              {
                type: 'imageCard',
                attrs: { mediaId: '55555555-5555-4555-8555-555555555559', caption: '码头' },
                content: [],
              },
            ],
          },
          createdAt: new Date('2026-02-01T00:00:00.000Z'),
          updatedAt: new Date('2026-02-02T00:00:00.000Z'),
        },
      ],
      exportedAt,
    );

    expect(result.schemaVersion).toBe(PERSONAL_MEMORY_EXPORT_SCHEMA_VERSION);
    expect(result.archiveType).toBe(PERSONAL_MEMORY_EXPORT_ARCHIVE_TYPE);
    expect(result.totalCount).toBe(2);
    expect(result.items[0]?.body).toBe('纯文本片段');
    expect(result.items[1]?.body).toBe('海风\n\n[图片：码头]');
    expect(result.markdown).toContain('# 私人手记脱敏归档');
    expect(result.markdown).toContain('## 1. 旧笔记本');
    expect(result.markdown).toContain('## 2. 海边胶片');
    expect(JSON.stringify(result)).not.toContain('55555555-5555-4555-8555-555555555559');

    const empty = buildPersonalMemoryExport([], exportedAt);
    expect(empty.totalCount).toBe(0);
    expect(empty.markdown).toContain('暂无私人手记记录。');
  });

  it('canExportAnnualVolume 仅放行三种合法终态（SEALED / FROZEN_UNSEALED / CLOSED_UNSEALED）', () => {
    expect(canExportAnnualVolume('SEALED')).toBe(true);
    expect(canExportAnnualVolume('FROZEN_UNSEALED')).toBe(true);
    expect(canExportAnnualVolume('CLOSED_UNSEALED')).toBe(true);
    expect(canExportAnnualVolume('OPEN')).toBe(false);
    expect(canExportAnnualVolume('GRACE')).toBe(false);
  });

  it('buildNotebookVolumeExport 严格过滤草稿、撤回页、未到期/越截止点/已撤销附页及受限珍藏', () => {
    const ch1 = '33333333-3333-4333-8333-333333333331';
    const viewerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const partnerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const now = new Date('2029-02-10T00:00:00.000Z');
    const cutoffAt = new Date('2029-01-31T00:00:00.000Z');

    const unlockedSurpriseId = '66666666-6666-4666-8666-666666666661';
    const afterCutoffSurpriseId = '66666666-6666-4666-8666-666666666662';
    const futureSurpriseId = '66666666-6666-4666-8666-666666666663';

    const archive = buildNotebookVolumeExport({
      viewerId,
      lifecycleState: 'FROZEN_UNSEALED',
      now,
      cutoffAt,
      volume: {
        id: '11111111-1111-4111-8111-111111111111',
        year: 2028,
        coverTitle: '海风年册',
        coverEpigraph: '慢行有信',
        sealedAt: null,
      },
      chapters: [{ id: ch1, quarter: 1, title: '春日' }],
      entries: [
        {
          id: '44444444-4444-4444-8444-444444444401',
          chapterId: ch1,
          authorId: partnerId,
          kind: 'DIARY',
          state: 'DRAFT',
          title: '对方草稿绝不泄露',
          contentJson: {
            schemaVersion: 1,
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'DRAFT_SECRET' }] }],
          },
          body: 'DRAFT_SECRET',
          eventDate: null,
          withdrawnAt: null,
          placedAt: null,
          placementKey: null,
        },
        {
          id: '44444444-4444-4444-8444-444444444402',
          chapterId: ch1,
          authorId: partnerId,
          kind: 'NOTE',
          state: 'PUBLISHED',
          title: '对方撤回标题_绝不泄露',
          contentJson: {
            schemaVersion: 1,
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'WITHDRAWN_SECRET' }] }],
          },
          body: 'WITHDRAWN_SECRET',
          eventDate: new Date('2028-03-01T00:00:00.000Z'),
          withdrawnAt: new Date('2028-04-01T00:00:00.000Z'),
          placedAt: new Date('2028-03-01T00:00:00.000Z'),
          placementKey: 'a',
        },
        {
          id: '44444444-4444-4444-8444-444444444403',
          chapterId: ch1,
          authorId: viewerId,
          kind: 'DIARY',
          state: 'PUBLISHED',
          title: '本人作者页含未到期与越截止点对比',
          contentJson: {
            schemaVersion: 1,
            type: 'doc',
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: '可见正文' }] },
              {
                type: 'surpriseRef',
                attrs: {
                  surpriseId: unlockedSurpriseId,
                  style: 'ENVELOPE',
                  genericLabel: '冬日来信',
                  showUnlockDate: true,
                },
                content: [],
              },
            ],
          },
          body: '可见正文',
          eventDate: new Date('2028-03-02T00:00:00.000Z'),
          withdrawnAt: null,
          placedAt: new Date('2028-03-02T00:00:00.000Z'),
          placementKey: 'b',
        },
        {
          id: '44444444-4444-4444-8444-444444444404',
          chapterId: ch1,
          authorId: viewerId,
          kind: 'NOTE',
          state: 'PUBLISHED',
          title: '越截止点附页',
          contentJson: {
            schemaVersion: 1,
            type: 'doc',
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: '第二页正文' }] },
              {
                type: 'surpriseRef',
                attrs: { surpriseId: afterCutoffSurpriseId, style: 'FOLD' },
                content: [],
              },
            ],
          },
          body: '第二页正文',
          eventDate: null,
          withdrawnAt: null,
          placedAt: new Date('2028-03-03T00:00:00.000Z'),
          placementKey: 'c',
        },
        {
          id: '44444444-4444-4444-8444-444444444405',
          chapterId: ch1,
          authorId: viewerId,
          kind: 'NOTE',
          state: 'PUBLISHED',
          title: '未到期附页对作者也不提前导出',
          contentJson: {
            schemaVersion: 1,
            type: 'doc',
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: '第三页正文' }] },
              {
                type: 'surpriseRef',
                attrs: { surpriseId: futureSurpriseId, style: 'FOLD' },
                content: [],
              },
            ],
          },
          body: '第三页正文',
          eventDate: null,
          withdrawnAt: null,
          placedAt: new Date('2028-03-04T00:00:00.000Z'),
          placementKey: 'd',
        },
      ],
      references: [
        {
          id: '77777777-7777-4777-8777-777777777701',
          chapterId: ch1,
          placedAt: '2028-03-05T00:00:00.000Z',
          placementKey: 'e',
          available: false,
          sentAt: null,
          deliveredAt: null,
          body: null,
        },
        {
          id: '77777777-7777-4777-8777-777777777702',
          chapterId: ch1,
          placedAt: '2028-03-06T00:00:00.000Z',
          placementKey: 'f',
          available: true,
          sentAt: '2028-02-01T00:00:00.000Z',
          deliveredAt: '2028-02-02T00:00:00.000Z',
          body: '合法珍藏明信片正文',
        },
      ],
      surprises: [
        {
          id: unlockedSurpriseId,
          entryId: '44444444-4444-4444-8444-444444444403',
          authorId: viewerId,
          unlockAt: new Date('2029-01-15T00:00:00.000Z'),
          revokedAt: null,
          payloadJson: {
            schemaVersion: 1,
            type: 'doc',
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: '可导出的到期附页' }] },
              {
                type: 'imageCard',
                attrs: { mediaId: '99999999-9999-4999-8999-999999999999', caption: '新年票根' },
                content: [],
              },
            ],
          },
        },
        {
          id: afterCutoffSurpriseId,
          entryId: '44444444-4444-4444-8444-444444444404',
          authorId: viewerId,
          unlockAt: new Date('2029-02-05T00:00:00.000Z'),
          revokedAt: null,
          payloadJson: {
            schemaVersion: 1,
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'AFTER_CUTOFF_SECRET' }] }],
          },
        },
        {
          id: futureSurpriseId,
          entryId: '44444444-4444-4444-8444-444444444405',
          authorId: viewerId,
          unlockAt: new Date('2029-05-01T00:00:00.000Z'),
          revokedAt: null,
          payloadJson: {
            schemaVersion: 1,
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'FUTURE_SECRET' }] }],
          },
        },
      ],
    });

    expect(archive.schemaVersion).toBe(VOLUME_EXPORT_SCHEMA_VERSION);
    expect(archive.archiveType).toBe(VOLUME_EXPORT_ARCHIVE_TYPE);
    expect(archive.volume.sealedAt).toBeNull();
    expect(archive.chapters[0]?.itemCount).toBe(6);
    expect(archive.items).toHaveLength(6);

    const withdrawnItem = archive.items[0]!;
    expect(withdrawnItem.redacted).toBe(true);
    expect(withdrawnItem.title).toBe(EXPORT_WITHDRAWN_ENTRY_TITLE);
    expect(withdrawnItem.body).toBe(EXPORT_WITHDRAWN_ENTRY_PLACEHOLDER);
    expect(withdrawnItem.eventDate).toBeNull();

    expect(archive.items[1]?.surprise?.label).toBe('冬日来信');
    expect(archive.items[1]?.surprise?.body).toContain('可导出的到期附页');
    expect(archive.items[1]?.surprise?.body).toContain('[图片：新年票根]');
    expect(archive.items[2]?.surprise).toBeNull();
    expect(archive.items[3]?.surprise).toBeNull();

    const restrictedRef = archive.items[4]!;
    expect(restrictedRef.redacted).toBe(true);
    expect(restrictedRef.available).toBe(false);
    expect(restrictedRef.body).toBe(EXPORT_RESTRICTED_POSTCARD_PLACEHOLDER);
    expect(restrictedRef.sentAt).toBeNull();
    expect(restrictedRef.deliveredAt).toBeNull();

    expect(archive.items[5]?.available).toBe(true);
    expect(archive.items[5]?.body).toBe('合法珍藏明信片正文');

    const serialized = JSON.stringify(archive);
    expect(serialized).not.toContain('DRAFT_SECRET');
    expect(serialized).not.toContain('对方撤回标题_绝不泄露');
    expect(serialized).not.toContain('WITHDRAWN_SECRET');
    expect(serialized).not.toContain('AFTER_CUTOFF_SECRET');
    expect(serialized).not.toContain('FUTURE_SECRET');
    expect(serialized).not.toContain('99999999-9999-4999-8999-999999999999');
  });

  it('清洗多行题词/标题/说明换行符、标注本人撤回且拦截异作者附页异常行', () => {
    const ch1 = '33333333-3333-4333-8333-333333333331';
    const viewerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const partnerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const now = new Date('2029-02-10T00:00:00.000Z');
    const badSurpriseId = '66666666-6666-4666-8666-666666666699';

    const archive = buildNotebookVolumeExport({
      viewerId,
      lifecycleState: 'CLOSED_UNSEALED',
      now,
      cutoffAt: now,
      volume: {
        id: '11111111-1111-4111-8111-111111111111',
        year: 2028,
        coverTitle: '海风\n# 注入书名',
        coverEpigraph: '第一行\n# 注入题词\n第三行',
        sealedAt: null,
      },
      chapters: [{ id: ch1, quarter: 1, title: '春\n## 注入章名' }],
      entries: [
        {
          id: '44444444-4444-4444-8444-444444444499',
          chapterId: ch1,
          authorId: viewerId,
          kind: 'NOTE',
          state: 'PUBLISHED',
          title: '本人撤回\n## 注入页题',
          contentJson: {
            schemaVersion: 1,
            type: 'doc',
            content: [
              {
                type: 'heading',
                attrs: { level: 2 },
                content: [{ type: 'text', text: '小节' }, { type: 'hardBreak' }, { type: 'text', text: '续行' }],
              },
              {
                type: 'imageCard',
                attrs: { mediaId: '55555555-5555-4555-8555-555555555555', caption: '图注\n# 注入' },
                content: [],
              },
              {
                type: 'surpriseRef',
                attrs: { surpriseId: badSurpriseId, style: 'FOLD', genericLabel: '标签\n# 注入' },
                content: [],
              },
            ],
          },
          body: '小节',
          eventDate: null,
          withdrawnAt: new Date('2028-05-01T00:00:00.000Z'),
          placedAt: new Date('2028-03-01T00:00:00.000Z'),
          placementKey: 'a',
        },
      ],
      references: [],
      surprises: [
        {
          id: badSurpriseId,
          entryId: '44444444-4444-4444-8444-444444444499',
          authorId: partnerId,
          unlockAt: new Date('2028-04-01T00:00:00.000Z'),
          revokedAt: null,
          payloadJson: {
            schemaVersion: 1,
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'MISMATCH_AUTHOR_SECRET' }] }],
          },
        },
      ],
    });

    expect(archive.items[0]?.withdrawn).toBe(true);
    expect(archive.items[0]?.surprise).toBeNull();
    expect(archive.markdown).toContain('# 海风 # 注入书名');
    expect(archive.markdown).toContain('- 题词：第一行\n  # 注入题词\n  第三行');
    expect(archive.markdown).toContain('## 春 ## 注入章名');
    expect(archive.markdown).toContain('### [留笺] 本人撤回 ## 注入页题');
    expect(archive.markdown).toContain(`- 状态：${EXPORT_WITHDRAWN_SELF_NOTE}`);
    expect(archive.markdown).toContain('## 小节 续行');
    expect(archive.markdown).toContain('[图片：图注 # 注入]');
    expect(archive.markdown).not.toContain('MISMATCH_AUTHOR_SECRET');
    expect(archive.markdown).not.toContain('\n\n\n');
  });
});
