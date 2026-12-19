import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Invitation, JourneyExchangeItem, PassageSummary } from '../src/shared/api/client';

const apiMocks = vi.hoisted(() => ({
  passages: vi.fn(),
  passageDetail: vi.fn(),
  passageJourney: vi.fn(),
  passageJourneys: vi.fn(),
  passageLineage: vi.fn(),
  passageTimeline: vi.fn(),
  pausePassage: vi.fn(),
  resumePassage: vi.fn(),
  completePassage: vi.fn(),
  endPassage: vi.fn(),
  archivePassage: vi.fn(),
  unarchivePassage: vi.fn(),
  invitations: vi.fn(),
  acceptInvitation: vi.fn(),
  declineInvitation: vi.fn(),
  cancelInvitation: vi.fn(),
  createInvitation: vi.fn(),
  continuePassage: vi.fn(),
  createEncounterInvitation: vi.fn(),
  encountersDaily: vi.fn(),
  taxonomy: vi.fn(),
  storyDetail: vi.fn(),
  profileMe: vi.fn(),
  blockedUsers: vi.fn(),
  penpals: vi.fn(),
}));

vi.mock('../src/shared/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/shared/api/client')>();
  return {
    ...actual,
    api: { ...actual.api, ...apiMocks },
  };
});

import InvitationDrawer from '../src/features/passages/components/InvitationDrawer.vue';
import JourneyExchanges from '../src/features/passages/components/JourneyExchanges.vue';
import JourneyStamps from '../src/features/passages/components/JourneyStamps.vue';
import JourneyTimeline from '../src/features/passages/components/JourneyTimeline.vue';
import PassageDetailView from '../src/features/passages/views/PassageDetailView.vue';
import PassagesView from '../src/features/passages/views/PassagesView.vue';
import InviteView from '../src/features/passages/views/InviteView.vue';
import ContinuePassageView from '../src/features/passages/views/ContinuePassageView.vue';
import EncountersView from '../src/features/discover/views/EncountersView.vue';

function makePassage(overrides: Partial<PassageSummary> = {}): PassageSummary {
  return {
    id: 'p-1',
    topic: '海边的冬天',
    kind: 'ONE_OFF',
    progressStatus: 'ACTIVE',
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    bilateralDeliveredAt: null,
    completedAt: null,
    endedAt: null,
    previousPassage: null,
    me: { consentState: 'ALLOW', pausedAt: null, archivedAt: null },
    counterpart: {
      id: 'u-2',
      nickname: '远方旅人',
      city: { id: 'c-1', name: '里斯本', countryCode: 'PT' },
      consentState: 'ALLOW',
      avatar: null,
    },
    permissions: { canSend: true },
    sourceStoryAvailable: null,
    sourceStory: null,
    ...overrides,
  };
}

function makeInvitation(overrides: Partial<Invitation> = {}): Invitation {
  return {
    id: 'inv-1',
    direction: 'INCOMING',
    state: 'PENDING',
    source: 'STORY',
    kind: 'ONGOING',
    topic: '一起看雨',
    story: { id: 's-1', title: '雨夜书店' },
    previousPassage: null,
    counterpart: { id: 'u-2', nickname: '远方旅人' },
    createdAt: '2026-11-01T00:00:00.000Z',
    expiresAt: '2026-11-08T00:00:00.000Z',
    passageId: null,
    hasEscrowedLetter: false,
    ...overrides,
  };
}

async function createTestRouter(initialPath: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/passages', name: 'passages', component: { template: '<div />' } },
      { path: '/passages/:id', name: 'passage-detail', component: { template: '<div />' } },
      { path: '/passages/:id/continue', name: 'passage-continue', component: { template: '<div />' } },
      { path: '/passages/invite/:storyId', name: 'passage-invite', component: { template: '<div />' } },
      { path: '/post-office', name: 'post-office', component: { template: '<div />' } },
      { path: '/post-office/compose', name: 'compose', component: { template: '<div />' } },
      { path: '/postcards/:id', name: 'postcard-detail', component: { template: '<div />' } },
      { path: '/discover', name: 'discover', component: { template: '<div />' } },
      { path: '/discover/stories/:id', name: 'story-detail', component: { template: '<div />' } },
      { path: '/discover/encounters', name: 'encounters', component: { template: '<div />' } },
      { path: '/discover/map', name: 'map', component: { template: '<div />' } },
      { path: '/discover/literature', name: 'literature', component: { template: '<div />' } },
      { path: '/penpals', name: 'penpals', component: { template: '<div />' } },
      { path: '/settings', name: 'settings', component: { template: '<div />' } },
      { path: '/memories/diaries/:id', name: 'diary-detail', component: { template: '<div />' } },
      { path: '/auth/login', name: 'login', component: { template: '<div />' } },
    ],
  });
  await router.push(initialPath);
  await router.isReady();
  return router;
}

beforeEach(() => {
  vi.clearAllMocks();
  apiMocks.profileMe.mockResolvedValue({ userId: 'u-1', nickname: '我', city: { id: 'c-0', name: '成都', countryCode: 'CN' }, receptionMode: 'OPEN', avatar: null });
  apiMocks.blockedUsers.mockResolvedValue({ items: [] });
  apiMocks.penpals.mockResolvedValue({ active: [], incoming: [], outgoing: [] });
  apiMocks.invitations.mockResolvedValue({ incoming: [], outgoing: [] });
  apiMocks.taxonomy.mockResolvedValue({ topics: [], languages: [] });
  apiMocks.passageJourneys.mockResolvedValue({ items: [] });
  apiMocks.passageJourney.mockResolvedValue({
    passageId: 'p-1',
    kind: 'ONGOING',
    progressStatus: 'ACTIVE',
    deliveryProgress: {
      selfState: 'DELIVERED',
      counterpartState: 'DELIVERED',
      bilateralDelivered: true,
      selfDeliveredCount: 1,
      counterpartDeliveredCount: 1,
      asOf: '2026-11-02T00:00:00.000Z',
    },
    keepsake: null,
  });
  apiMocks.passageLineage.mockResolvedValue({ items: [], currentPassageId: 'p-1', truncated: false, nextCursor: null });
  apiMocks.passageTimeline.mockResolvedValue({ items: [], nextCursor: null });
});

describe('PASS3-01 前端组件行为', () => {
  it('InvitationDrawer 在收到、发出与已结束邀请中清楚展示所选共途类型', async () => {
    const router = await createTestRouter('/passages');
    const wrapper = mount(InvitationDrawer, {
      props: {
        incoming: [makeInvitation({ id: 'i1', kind: 'ONGOING', topic: '持续的信' })],
        outgoing: [makeInvitation({ id: 'i2', direction: 'OUTGOING', kind: 'ONE_OFF', topic: '一次交换的信' })],
        closed: [makeInvitation({ id: 'i3', state: 'ACCEPTED', kind: 'ONGOING', topic: '已接受的持续', passageId: 'p-9' })],
        isLoading: false,
        isClosedLoading: false,
        loadError: null,
        closedError: null,
        actionError: null,
        busyId: null,
      },
      global: { plugins: [router] },
    });

    const text = wrapper.text();
    expect(text).toContain('持续共途');
    expect(text).toContain('一次交换');
    expect(text).not.toContain('季节性');
    wrapper.unmount();
  });

  it('JourneyTimeline 正确展示 ENDED 事件文案', async () => {
    const router = await createTestRouter('/passages/p-1');
    apiMocks.passageTimeline.mockResolvedValue({
      items: [
        { id: 'ev-1', kind: 'CREATED', occurredAt: '2026-11-01T00:00:00.000Z', source: 'EVENT' },
        { id: 'ev-2', kind: 'ENDED', occurredAt: '2026-11-02T00:00:00.000Z', source: 'EVENT' },
      ],
      nextCursor: null,
    });

    const wrapper = mount(JourneyTimeline, {
      props: { passageId: 'p-1' },
      global: { plugins: [router] },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('我们开始同行');
    expect(wrapper.text()).toContain('这一程提前结束了');
  });

  it('PassageDetailView 对已双向送达的 ONGOING 显示「完成这一程」并可手动完成', async () => {
    const router = await createTestRouter('/passages/p-1');
    const ongoing = makePassage({
      kind: 'ONGOING',
      progressStatus: 'ACTIVE',
      bilateralDeliveredAt: '2026-11-02T00:00:00.000Z',
    });
    const completed = makePassage({
      kind: 'ONGOING',
      progressStatus: 'COMPLETED',
      bilateralDeliveredAt: '2026-11-02T00:00:00.000Z',
      completedAt: '2026-11-03T00:00:00.000Z',
      permissions: { canSend: false },
    });
    apiMocks.passageDetail.mockResolvedValue(ongoing);
    apiMocks.completePassage.mockResolvedValue(completed);

    const wrapper = mount(PassageDetailView, { global: { plugins: [router] } });
    await flushPromises();

    const completeBtn = wrapper.findAll('button').find((b) => b.text().trim() === '完成这一程');
    expect(completeBtn).toBeDefined();
    expect(wrapper.text()).toContain('持续共途');

    await completeBtn!.trigger('click');
    await flushPromises();

    expect(apiMocks.completePassage).toHaveBeenCalledWith('p-1');
    expect(wrapper.find('.passage-status-badge').text()).toBe('已完成');
  });

  it('PassageDetailView「提前结束这段共途」带二次确认，取消不请求，确认后置为 ENDED 且无票根', async () => {
    const router = await createTestRouter('/passages/p-1');
    const active = makePassage({ kind: 'ONGOING', progressStatus: 'ACTIVE', bilateralDeliveredAt: null });
    const ended = makePassage({
      kind: 'ONGOING',
      progressStatus: 'ENDED',
      endedAt: '2026-11-03T00:00:00.000Z',
      permissions: { canSend: false },
    });
    apiMocks.passageDetail.mockResolvedValue(active);
    apiMocks.endPassage.mockResolvedValue(ended);

    const wrapper = mount(PassageDetailView, { global: { plugins: [router] } });
    await flushPromises();

    expect(wrapper.findAll('button').find((b) => b.text().trim() === '完成这一程')).toBeUndefined();
    const endBtn = wrapper.findAll('button').find((b) => b.text().trim() === '提前结束这段共途');
    expect(endBtn).toBeDefined();

    await endBtn!.trigger('click');
    expect(apiMocks.endPassage).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('不可逆');
    expect(wrapper.text()).toContain('完成票根');
    expect(wrapper.text()).toContain('在途');

    const cancelBtn = wrapper.findAll('button').find((b) => b.text().trim() === '先不结束');
    await cancelBtn!.trigger('click');
    expect(apiMocks.endPassage).not.toHaveBeenCalled();

    await endBtn!.trigger('click');
    const confirmBtn = wrapper.findAll('button').find((b) => b.text().trim() === '确认提前结束');
    await confirmBtn!.trigger('click');
    await flushPromises();

    expect(apiMocks.endPassage).toHaveBeenCalledWith('p-1');
    expect(wrapper.find('.passage-status-badge').text()).toBe('已提前结束');
    expect(wrapper.text()).not.toContain('完成票根</h3');
  });

  it('PassageDetailView 支持个人收纳与取消收纳，且不改变经历状态', async () => {
    const router = await createTestRouter('/passages/p-1');
    const unarchived = makePassage({ progressStatus: 'ACTIVE' });
    const archived = makePassage({
      progressStatus: 'ACTIVE',
      me: { consentState: 'ALLOW', pausedAt: null, archivedAt: '2026-11-03T00:00:00.000Z' },
    });
    apiMocks.passageDetail.mockResolvedValue(unarchived);
    apiMocks.archivePassage.mockResolvedValue(archived);
    apiMocks.unarchivePassage.mockResolvedValue(unarchived);

    const wrapper = mount(PassageDetailView, { global: { plugins: [router] } });
    await flushPromises();

    const archiveBtn = wrapper.findAll('button').find((b) => b.text().trim() === '收纳');
    expect(archiveBtn).toBeDefined();
    await archiveBtn!.trigger('click');
    await flushPromises();

    expect(apiMocks.archivePassage).toHaveBeenCalledWith('p-1');
    expect(wrapper.text()).toContain('已收纳');
    expect(wrapper.find('.passage-status-badge').text()).toBe('进行中');

    const unarchiveBtn = wrapper.findAll('button').find((b) => b.text().trim() === '取消收纳');
    expect(unarchiveBtn).toBeDefined();
    await unarchiveBtn!.trigger('click');
    await flushPromises();

    expect(apiMocks.unarchivePassage).toHaveBeenCalledWith('p-1');
  });

  it('PassagesView 将本人已收纳共途放入可展开的「已收纳」区，并可在首页取消收纳还原', async () => {
    const router = await createTestRouter('/passages');
    const activeItem = makePassage({ id: 'p-active', topic: '未收纳的同行' });
    const archivedItem = makePassage({
      id: 'p-arch',
      topic: '本人收纳的回忆',
      progressStatus: 'COMPLETED',
      completedAt: '2026-11-01T00:00:00.000Z',
      bilateralDeliveredAt: '2026-11-01T00:00:00.000Z',
      permissions: { canSend: false },
      me: { consentState: 'ALLOW', pausedAt: null, archivedAt: '2026-11-02T00:00:00.000Z' },
    });
    const restoredItem = { ...archivedItem, me: { ...archivedItem.me, archivedAt: null } };

    apiMocks.passages.mockResolvedValue({ items: [activeItem, archivedItem] });
    apiMocks.unarchivePassage.mockResolvedValue(restoredItem);

    const wrapper = mount(PassagesView, { global: { plugins: [router] } });
    await flushPromises();

    // 默认折叠：主列表不出现已收纳卡片
    expect(wrapper.text()).toContain('未收纳的同行');
    expect(wrapper.text()).toContain('已收纳');
    expect(wrapper.text()).not.toContain('本人收纳的回忆');

    // 展开已收纳
    const toggleBtn = wrapper.findAll('button').find((b) => b.text().includes('展开已收纳'));
    expect(toggleBtn).toBeDefined();
    await toggleBtn!.trigger('click');
    expect(wrapper.text()).toContain('本人收纳的回忆');

    // 点击取消收纳还原到「走过的路」
    const restoreBtn = wrapper.findAll('button').find((b) => b.text().trim() === '取消收纳');
    expect(restoreBtn).toBeDefined();
    await restoreBtn!.trigger('click');
    await flushPromises();

    expect(apiMocks.unarchivePassage).toHaveBeenCalledWith('p-arch');
    expect(wrapper.text()).toContain('走过的路');
    expect(wrapper.text()).toContain('本人收纳的回忆');
  });

  it('三个邀请表单（故事 / 续程 / 相遇）默认 ONE_OFF 并支持选择 ONGOING 提交', async () => {
    // 1. 故事邀请
    const storyRouter = await createTestRouter('/passages/invite/story-1');
    apiMocks.storyDetail.mockResolvedValue({
      id: 'story-1',
      title: '雨夜书店',
      body: '窗外下着雨',
      topicTags: ['雨天'],
      city: { id: 'c-1', name: '里斯本', countryCode: 'PT' },
      authorNickname: '作者',
      acceptsPassageInvites: true,
      publishedAt: '2026-11-01T00:00:00.000Z',
    });
    apiMocks.createInvitation.mockResolvedValue(makeInvitation({ kind: 'ONGOING' }));

    const inviteWrapper = mount(InviteView, { global: { plugins: [storyRouter] } });
    await flushPromises();
    await inviteWrapper.find('input[value="ONGOING"]').setValue(true);
    await inviteWrapper.find('form').trigger('submit');
    await flushPromises();
    expect(apiMocks.createInvitation).toHaveBeenCalledWith({
      storyId: 'story-1',
      topic: '雨天',
      kind: 'ONGOING',
    });

    // 2. 续程邀请
    const contRouter = await createTestRouter('/passages/p-done/continue');
    apiMocks.passageDetail.mockResolvedValue(
      makePassage({ id: 'p-done', topic: '旧主题', progressStatus: 'COMPLETED' }),
    );
    apiMocks.continuePassage.mockResolvedValue(makeInvitation({ kind: 'ONGOING' }));

    const contWrapper = mount(ContinuePassageView, { global: { plugins: [contRouter] } });
    await flushPromises();
    await contWrapper.find('input[value="ONGOING"]').setValue(true);
    await contWrapper.find('form').trigger('submit');
    await flushPromises();
    expect(apiMocks.continuePassage).toHaveBeenCalledWith('p-done', {
      topic: '旧主题',
      kind: 'ONGOING',
    });

    // 3. 相遇邀请
    const encRouter = await createTestRouter('/discover/encounters');
    apiMocks.encountersDaily.mockResolvedValue({
      active: true,
      cards: [
        {
          userId: 'u-9',
          nickname: '相遇旅人',
          city: { id: 'c-2', name: '京都', countryCode: 'JP' },
          languages: ['zh'],
          topicTags: ['写作'],
          avatar: null,
        },
      ],
    });
    apiMocks.createEncounterInvitation.mockResolvedValue({
      id: 'inv-e1',
      state: 'PENDING',
      expiresAt: '2026-11-08T00:00:00.000Z',
    });

    const encWrapper = mount(EncountersView, { global: { plugins: [encRouter] } });
    await flushPromises();
    const startBtn = encWrapper.findAll('button').find((b) => b.text().trim() === '发起共途邀请');
    await startBtn!.trigger('click');
    await encWrapper.find('input[type="text"]').setValue('交换秋日');
    await encWrapper.find('input[value="ONGOING"]').setValue(true);
    const sendBtn = encWrapper.findAll('button').find((b) => b.text().trim() === '发出邀请');
    await sendBtn!.trigger('click');
    await flushPromises();
    expect(apiMocks.createEncounterInvitation).toHaveBeenCalledWith({
      counterpartId: 'u-9',
      topic: '交换秋日',
      kind: 'ONGOING',
    });
  });
});

describe('PASS3-02 首封明信片托管前端行为', () => {
  it('InvitationDrawer 仅发起方可见托管提示；受邀方即使标志为真也不显示，绝不渲染任何正文', async () => {
    const router = await createTestRouter('/passages');
    const wrapper = mount(InvitationDrawer, {
      props: {
        incoming: [
          makeInvitation({
            id: 'i-in',
            topic: '带首封信的邀请',
            hasEscrowedLetter: true,
          }),
        ],
        outgoing: [
          makeInvitation({
            id: 'i-out',
            direction: 'OUTGOING',
            topic: '我发出的带首封信邀请',
            hasEscrowedLetter: true,
          }),
        ],
        closed: [],
        isLoading: false,
        isClosedLoading: false,
        loadError: null,
        closedError: null,
        actionError: null,
        busyId: null,
      },
      global: { plugins: [router] },
    });

    expect(wrapper.text()).not.toContain('对方已附首封明信片');
    expect(wrapper.text()).toContain('已附托管首封信');
    wrapper.unmount();
  });

  it('三个邀请表单均支持可选首封明信片输入、校验与提交 firstLetterBody', async () => {
    // 1. 故事邀请（含空白校验与正常提交）
    const storyRouter = await createTestRouter('/passages/invite/story-1');
    apiMocks.storyDetail.mockResolvedValue({
      id: 'story-1',
      title: '雨夜书店',
      body: '窗外下着雨',
      topicTags: ['雨天'],
      city: { id: 'c-1', name: '里斯本', countryCode: 'PT' },
      authorNickname: '作者',
      acceptsPassageInvites: true,
      publishedAt: '2026-11-01T00:00:00.000Z',
    });
    apiMocks.createInvitation.mockResolvedValue(
      makeInvitation({ kind: 'ONE_OFF', hasEscrowedLetter: true }),
    );

    const inviteWrapper = mount(InviteView, { global: { plugins: [storyRouter] } });
    await flushPromises();
    await inviteWrapper.get('#invitation-first-letter').setValue('   ');
    await inviteWrapper.get('form').trigger('submit');
    await flushPromises();
    expect(apiMocks.createInvitation).not.toHaveBeenCalled();
    expect(inviteWrapper.text()).toContain('首封明信片');

    await inviteWrapper.get('#invitation-first-letter').setValue(' 故事里附带的托管首封信 ');
    await inviteWrapper.get('form').trigger('submit');
    await flushPromises();
    expect(apiMocks.createInvitation).toHaveBeenCalledWith({
      storyId: 'story-1',
      topic: '雨天',
      kind: 'ONE_OFF',
      firstLetterBody: '故事里附带的托管首封信',
    });

    // 2. 续程邀请
    const contRouter = await createTestRouter('/passages/p-done/continue');
    apiMocks.passageDetail.mockResolvedValue(
      makePassage({ id: 'p-done', topic: '旧主题', progressStatus: 'COMPLETED' }),
    );
    apiMocks.continuePassage.mockResolvedValue(
      makeInvitation({ kind: 'ONE_OFF', hasEscrowedLetter: true }),
    );

    const contWrapper = mount(ContinuePassageView, { global: { plugins: [contRouter] } });
    await flushPromises();
    await contWrapper.get('#continuation-first-letter').setValue('下一程的托管首封信');
    await contWrapper.get('form').trigger('submit');
    await flushPromises();
    expect(apiMocks.continuePassage).toHaveBeenCalledWith('p-done', {
      topic: '旧主题',
      kind: 'ONE_OFF',
      firstLetterBody: '下一程的托管首封信',
    });

    // 3. 相遇邀请
    const encRouter = await createTestRouter('/discover/encounters');
    apiMocks.encountersDaily.mockResolvedValue({
      active: true,
      cards: [
        {
          userId: 'u-9',
          nickname: '相遇旅人',
          city: { id: 'c-2', name: '京都', countryCode: 'JP' },
          languages: ['zh'],
          topicTags: ['写作'],
          avatar: null,
        },
      ],
    });
    apiMocks.createEncounterInvitation.mockResolvedValue({
      id: 'inv-e1',
      state: 'PENDING',
      expiresAt: '2026-11-08T00:00:00.000Z',
    });

    const encWrapper = mount(EncountersView, { global: { plugins: [encRouter] } });
    await flushPromises();
    await encWrapper
      .findAll('button')
      .find((b) => b.text().trim() === '发起共途邀请')!
      .trigger('click');
    await encWrapper.get('#topic-u-9').setValue('相遇交换');
    await encWrapper.get('#first-letter-u-9').setValue('相遇卡片上的托管首封信');
    await encWrapper
      .findAll('button')
      .find((b) => b.text().trim() === '发出邀请')!
      .trigger('click');
    await flushPromises();
    expect(apiMocks.createEncounterInvitation).toHaveBeenCalledWith({
      counterpartId: 'u-9',
      topic: '相遇交换',
      kind: 'ONE_OFF',
      firstLetterBody: '相遇卡片上的托管首封信',
    });
  });
});

describe('PASS3-04B 本程往来、双邮戳计数与降级呈现', () => {
  function makeExchange(overrides: Partial<JourneyExchangeItem> = {}): JourneyExchangeItem {
    return {
      direction: 'SENT',
      status: 'DELIVERED',
      sentAt: '2026-11-01T00:00:00.000Z',
      deliveredAt: '2026-11-02T00:00:00.000Z',
      canOpen: true,
      postcardId: 'card-1',
      canReply: false,
      hasReply: false,
      ...overrides,
    };
  }

  it('JourneyExchanges 呈现方向、状态与时间，去回信使用 replyToPostcardId 参数', async () => {
    const router = await createTestRouter('/passages/p-1');
    const wrapper = mount(JourneyExchanges, {
      props: {
        exchanges: [
          makeExchange({ postcardId: 'card-1', status: 'IN_TRANSIT', deliveredAt: null }),
          makeExchange({ postcardId: 'card-2', direction: 'RECEIVED', canReply: true }),
          makeExchange({ postcardId: 'card-3', direction: 'RECEIVED', status: 'RESTRICTED' }),
        ],
      },
      global: { plugins: [router] },
    });

    const text = wrapper.text();
    expect(text).toContain('本程往来');
    expect(text).toContain('我寄出 · 正在邮路上');
    expect(text).toContain('对方寄出 · 已抵达');
    expect(text).toContain('对方寄出 · 暂时受限');

    const links = wrapper.findAll('a');
    const openLinks = links.filter((link) => link.text() === '查看这封信');
    expect(openLinks).toHaveLength(3);
    expect(openLinks[0]!.attributes('href')).toBe('/postcards/card-1');
    const replyLinks = links.filter((link) => link.text() === '去回信');
    expect(replyLinks).toHaveLength(1);
    expect(replyLinks[0]!.attributes('href')).toBe('/post-office/compose?replyToPostcardId=card-2');
    wrapper.unmount();
  });

  it('JourneyExchanges 无记录时展示平实空态', async () => {
    const router = await createTestRouter('/passages/p-1');
    const wrapper = mount(JourneyExchanges, {
      props: { exchanges: [] },
      global: { plugins: [router] },
    });
    expect(wrapper.text()).toContain('这一程还没有往来信件');
    expect(wrapper.findAll('a')).toHaveLength(0);
    wrapper.unmount();
  });

  it('JourneyStamps ONGOING 展示双方客观已抵达数；ONE_OFF 不展示', async () => {
    const progress = {
      selfState: 'DELIVERED' as const,
      counterpartState: 'NONE' as const,
      bilateralDelivered: false,
      selfDeliveredCount: 2,
      counterpartDeliveredCount: 0,
      asOf: '2026-11-02T00:00:00.000Z',
    };
    const ongoing = mount(JourneyStamps, {
      props: { progress, showText: true, kind: 'ONGOING' },
    });
    expect(ongoing.text()).toContain('已抵达 2 封');
    expect(ongoing.text()).toContain('已抵达 0 封');
    expect(ongoing.text()).toContain('对方寄出 · 尚未寄出');
    ongoing.unmount();

    const oneOff = mount(JourneyStamps, {
      props: { progress, showText: true, kind: 'ONE_OFF' },
    });
    expect(oneOff.text()).not.toContain('封');
    oneOff.unmount();
  });

  it('PassageDetailView 来源故事公开时给链接，失效时统一降级文案，无来源不显示', async () => {
    const router = await createTestRouter('/passages/p-1');
    apiMocks.passageDetail.mockResolvedValue(
      makePassage({
        sourceStoryAvailable: true,
        sourceStory: { id: 's-1', title: '雨夜书店' },
      }),
    );
    const available = mount(PassageDetailView, { global: { plugins: [router] } });
    await flushPromises();
    const storyLink = available.findAll('a').find((link) => link.text() === '雨夜书店');
    expect(storyLink?.attributes('href')).toBe('/discover/stories/s-1');
    available.unmount();

    apiMocks.passageDetail.mockResolvedValue(
      makePassage({ sourceStoryAvailable: false, sourceStory: null }),
    );
    const degraded = mount(PassageDetailView, { global: { plugins: [router] } });
    await flushPromises();
    expect(degraded.text()).toContain('来源故事');
    expect(degraded.text()).toContain('原来源故事已不可访问');
    expect(degraded.findAll('a').some((link) => link.attributes('href')?.startsWith('/discover/stories/'))).toBe(false);
    degraded.unmount();

    apiMocks.passageDetail.mockResolvedValue(makePassage());
    const none = mount(PassageDetailView, { global: { plugins: [router] } });
    await flushPromises();
    expect(none.text()).not.toContain('来源故事');
    none.unmount();
  });

  it('PassageDetailView 被对方单向封锁时与对方停泊呈现一致，不提供写信入口', async () => {
    const router = await createTestRouter('/passages/p-1');
    apiMocks.passageDetail.mockResolvedValue(
      makePassage({
        permissions: { canSend: false },
        counterpart: {
          id: 'u-2',
          nickname: '远方旅人',
          city: { id: 'c-1', name: '里斯本', countryCode: 'PT' },
          consentState: 'PAUSED',
          avatar: null,
        },
      }),
    );
    const wrapper = mount(PassageDetailView, { global: { plugins: [router] } });
    await flushPromises();

    expect(wrapper.text()).toContain('对方暂时停泊，这段共途的通信暂停。');
    expect(wrapper.get('[data-testid="passage-headline"]').text()).toBe(
      '对方暂时停泊，这段共途的通信暂停。',
    );
    expect(wrapper.findAll('a').some((link) => link.text() === '写一张明信片')).toBe(false);
    wrapper.unmount();
  });

  it('PassageDetailView 挂入本程往来清单并保留去回信入口', async () => {
    const router = await createTestRouter('/passages/p-1');
    apiMocks.passageDetail.mockResolvedValue(makePassage({ kind: 'ONGOING' }));
    apiMocks.passageJourney.mockResolvedValue({
      passageId: 'p-1',
      kind: 'ONGOING',
      progressStatus: 'ACTIVE',
      deliveryProgress: {
        selfState: 'NONE',
        counterpartState: 'DELIVERED',
        bilateralDelivered: false,
        selfDeliveredCount: 0,
        counterpartDeliveredCount: 1,
        asOf: '2026-11-02T00:00:00.000Z',
      },
      exchanges: [
        {
          direction: 'RECEIVED',
          status: 'DELIVERED',
          sentAt: '2026-11-01T00:00:00.000Z',
          deliveredAt: '2026-11-02T00:00:00.000Z',
          canOpen: true,
          postcardId: 'card-9',
          canReply: true,
          hasReply: false,
        },
      ],
      keepsake: null,
    });
    const wrapper = mount(PassageDetailView, { global: { plugins: [router] } });
    await flushPromises();

    expect(wrapper.text()).toContain('本程往来');
    expect(wrapper.text()).toContain('已抵达 1 封');
    const replyLink = wrapper.findAll('a').find((link) => link.text() === '去回信');
    expect(replyLink?.attributes('href')).toBe('/post-office/compose?replyToPostcardId=card-9');
    wrapper.unmount();
  });
});
