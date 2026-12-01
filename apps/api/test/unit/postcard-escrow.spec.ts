import { describe, expect, it, vi } from 'vitest';
import { DeliveryPolicy } from '../../src/modules/delivery/delivery-policy.service';
import { PostcardEscrowService } from '../../src/modules/postcard/escrow/postcard-escrow.service';
import type { PostcardEscrowRepository } from '../../src/modules/postcard/escrow/postcard-escrow.repository';
import type { ProfileReader } from '../../src/modules/profile/profile-reader.service';

describe('PASS3-02 · PostcardEscrowService 托管首信纯逻辑与投递策略', () => {
  const delivery = new DeliveryPolicy();

  function makeService(overrides: {
    repo?: Partial<PostcardEscrowRepository>;
    snapshots?: Map<string, { id: string; centroidLat: number; centroidLon: number } | null>;
  }) {
    const repo = {
      createEscrowedDraft: vi.fn(),
      findEscrowedByInvitationTx: vi.fn(),
      findEscrowedInvitationIds: vi.fn(),
      listEscrowedInvitationIds: vi.fn(),
      releaseForInvitationsTx: vi.fn(),
      dispatchEscrowedDraftTx: vi.fn(),
      degradeEscrowedDraftTx: vi.fn(),
      createAndDispatchDirectTx: vi.fn(),
      createUnlockedPassageDraftTx: vi.fn(),
      ...overrides.repo,
    } as unknown as PostcardEscrowRepository;

    const profiles = {
      findDeliverySnapshots: vi.fn().mockResolvedValue(overrides.snapshots ?? new Map()),
    } as unknown as ProfileReader;

    return { service: new PostcardEscrowService(repo, delivery, profiles), repo, profiles };
  }

  it('校验首信正文：去首尾空白、支持 2000 个 emoji 码点、拒绝全空白与超长', () => {
    const { service } = makeService({});
    expect(service.validateBody('  第一封慢慢寄出的信  ')).toBe('第一封慢慢寄出的信');
    expect(Array.from(service.validateBody('🌊'.repeat(2000)))).toHaveLength(2000);
    expect(() => service.validateBody('')).toThrow();
    expect(() => service.validateBody(' \n\t ')).toThrow();
    expect(() => service.validateBody('🌊'.repeat(2001))).toThrow();
  });

  it('接受邀请且双方有城市时按接受时刻 now 计算距离 ETA 并投递', async () => {
    const now = new Date('2026-12-01T10:00:00.000Z');
    const snapshots = new Map([
      ['u-sender', { id: 'city-a', centroidLat: 31.2304, centroidLon: 121.4737 }],
      ['u-receiver', { id: 'city-b', centroidLat: 31.2304, centroidLon: 121.4737 }],
    ]);
    const dispatchEscrowedDraftTx = vi.fn().mockResolvedValue('pc-1');
    const { service } = makeService({
      repo: {
        findEscrowedByInvitationTx: vi.fn().mockResolvedValue({
          id: 'draft-1',
          ownerId: 'u-sender',
          recipientId: 'u-receiver',
          passageId: null,
          replyToPostcardId: null,
          escrowedInvitationId: 'inv-1',
          body: '你好，远方。',
          sentPostcardId: null,
        }),
        dispatchEscrowedDraftTx,
      },
      snapshots,
    });

    const result = await service.dispatchOnPassageStart({} as unknown, {
      invitationId: 'inv-1',
      passageId: 'passage-1',
      senderId: 'u-sender',
      receiverId: 'u-receiver',
      now,
    });

    expect(result).toEqual({ outcome: 'DISPATCHED', postcardId: 'pc-1' });
    expect(dispatchEscrowedDraftTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        draftId: 'draft-1',
        ownerId: 'u-sender',
        receiverId: 'u-receiver',
        passageId: 'passage-1',
        invitationId: 'inv-1',
        body: '你好，远方。',
        originCityId: 'city-a',
        destinationCityId: 'city-b',
        sentAt: now,
        // 同城 D=0 => 720 分钟 (12 小时)
        deliverAt: new Date('2026-12-01T22:00:00.000Z'),
      }),
    );
  });

  it('任一方临时缺失城市时不阻塞建程，降级解绑并绑定 passageId 与 recipientId', async () => {
    const snapshots = new Map<string, { id: string; centroidLat: number; centroidLon: number } | null>([
      ['u-sender', { id: 'city-a', centroidLat: 31.2304, centroidLon: 121.4737 }],
      ['u-receiver', null],
    ]);
    const degradeEscrowedDraftTx = vi.fn().mockResolvedValue(undefined);
    const dispatchEscrowedDraftTx = vi.fn();
    const { service } = makeService({
      repo: {
        findEscrowedByInvitationTx: vi.fn().mockResolvedValue({
          id: 'draft-2',
          ownerId: 'u-sender',
          recipientId: 'u-receiver',
          passageId: null,
          replyToPostcardId: null,
          escrowedInvitationId: 'inv-2',
          body: '先存进草稿。',
          sentPostcardId: null,
        }),
        degradeEscrowedDraftTx,
        dispatchEscrowedDraftTx,
      },
      snapshots,
    });

    const result = await service.dispatchOnPassageStart({} as unknown, {
      invitationId: 'inv-2',
      passageId: 'passage-2',
      senderId: 'u-sender',
      receiverId: 'u-receiver',
      now: new Date('2026-12-01T10:00:00.000Z'),
    });

    expect(result).toEqual({ outcome: 'DEGRADED_TO_DRAFT', draftId: 'draft-2' });
    expect(dispatchEscrowedDraftTx).not.toHaveBeenCalled();
    expect(degradeEscrowedDraftTx).toHaveBeenCalledWith(expect.anything(), {
      draftId: 'draft-2',
      ownerId: 'u-sender',
      receiverId: 'u-receiver',
      passageId: 'passage-2',
      invitationId: 'inv-2',
    });
  });

  it('无托管草稿时返回 NO_LETTER', async () => {
    const { service } = makeService({
      repo: { findEscrowedByInvitationTx: vi.fn().mockResolvedValue(null) },
    });
    const result = await service.dispatchOnPassageStart({} as unknown, {
      invitationId: 'inv-none',
      passageId: 'passage-3',
      senderId: 'u-sender',
      receiverId: 'u-receiver',
      now: new Date('2026-12-01T10:00:00.000Z'),
    });
    expect(result).toEqual({ outcome: 'NO_LETTER' });
  });
});
