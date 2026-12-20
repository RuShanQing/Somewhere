import { expect, test, type APIResponse, type Page } from '@playwright/test';
import {
  advancePostcardDelivery,
  captureViewport,
  chooseFirstCityAndSave,
  createAndLoginAdmin,
  registerViaUi,
  uniqueEmail,
} from './support';

async function assertNoHorizontalOverflow(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await expect(page.locator('main')).toBeVisible();
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
}

async function readJson(res: APIResponse): Promise<Record<string, unknown>> {
  return (await res.json()) as Record<string, unknown>;
}

test('PASS3-02 首封明信片随邀请托管锁定/退回/接受即寄出、默认回复绑定与擦肩双城日记', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const emailA = uniqueEmail('escrow.a');
  const emailB = uniqueEmail('escrow.b');
  const emailMod = uniqueEmail('escrow.mod');

  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const contextMod = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  const pageMod = await contextMod.newPage();

  const storyTitle = `海风慢信 ${Date.now()}`;

  try {
    // 1. 注册作者 A、发起方 B 与审核员 Mod（禁止审核自己的故事）
    await registerViaUi(pageA, { email: emailA, nickname: '旅人甲' });
    await pageA.goto('/settings');
    await chooseFirstCityAndSave(pageA);

    await registerViaUi(pageB, { email: emailB, nickname: '旅人乙' });
    await pageB.goto('/settings');
    await chooseFirstCityAndSave(pageB);

    await createAndLoginAdmin(pageMod, { email: emailMod, name: '审核员' });

    // 2. A 投稿公开故事（开启接受共途邀请），Mod 审核通过
    await pageA.goto('/discover/write');
    await pageA.locator('#story-title').fill(storyTitle);
    await pageA
      .locator('#story-body')
      .fill('在港口的夜风里写给远方的一段故事，希望有人带着首封明信片一起走一段路。');
    await pageA.locator('#story-tags').fill('海风');
    await pageA.locator('#story-invite-opt-in').check();
    await pageA.getByRole('button', { name: '提交审核' }).click();
    await expect(pageA.getByRole('status')).toContainText('已提交审核');

    await pageMod.goto('/admin/moderation');
    await pageMod.locator('.admin-queue-item', { hasText: storyTitle }).first().click();
    pageMod.once('dialog', (dialog) => dialog.accept());
    await pageMod.getByRole('button', { name: '通过', exact: true }).click();
    await expect(pageMod.getByText('已通过。')).toBeVisible();

    // 3. B 从发现页进入邀请页，验证空白校验、托管文案、桌面/手机零横向溢出及提交首封托管明信片
    await pageB.goto('/discover');
    await pageB.getByRole('link', { name: storyTitle }).click();
    await pageB.getByRole('link', { name: '邀请一段共途' }).click();
    await expect(pageB).toHaveURL(/\/passages\/invite\//);

    const inviteFirstLetter = pageB.locator('#invitation-first-letter');
    await expect(inviteFirstLetter).toBeVisible();
    await inviteFirstLetter.focus();
    await expect(inviteFirstLetter).toBeFocused();
    await expect(pageB.locator('.field-hint', { hasText: '退回草稿箱' })).toBeVisible();

    await inviteFirstLetter.fill('😀雨夜');
    await expect(pageB.locator('.character-count').last()).toHaveText('3 / 2000');

    await inviteFirstLetter.fill('   ');
    await pageB.getByRole('button', { name: '发出邀请' }).click();
    await expect(pageB.getByRole('alert')).toContainText('首封明信片不能全空白');

    const firstEscrowBody = '第一封随邀请托管的明信片，接受前不可改且对方不可见。';
    await pageB.locator('#invitation-topic').fill('海风暂存首信');
    await pageB.getByRole('radio', { name: /持续共途/ }).check();
    await inviteFirstLetter.fill(firstEscrowBody);

    await assertNoHorizontalOverflow(pageB, 1440, 900);
    await assertNoHorizontalOverflow(pageB, 390, 844);
    await pageB.setViewportSize({ width: 1280, height: 800 });

    await pageB.getByRole('button', { name: '发出邀请' }).click();
    await expect(pageB.getByRole('status')).toContainText('首封明信片已托管');

    // 4. B 在邮局与写信页确认托管草稿只读锁定；API PATCH/DELETE/send 均返回 409 DRAFT_ESCROWED
    await pageB.goto('/post-office');
    const lockedCard = pageB.locator('.envelope-card[data-status="DRAFT"]').first();
    await expect(lockedCard).toContainText('托管锁定');
    await expect(lockedCard).toContainText('只读');
    await expect(lockedCard).toContainText('查看');
    const draftHref = await lockedCard.getAttribute('href');
    expect(draftHref).toMatch(/^\/post-office\/compose\//);
    const escrowedDraftId = draftHref!.split('/').pop()!;

    await lockedCard.click();
    await expect(pageB.getByTestId('compose-escrowed-banner')).toContainText('托管锁定中');
    await expect(pageB.locator('#compose-body')).toBeDisabled();
    await expect(pageB.locator('#compose-recipient')).toBeDisabled();
    await expect(pageB.getByRole('button', { name: '保存草稿' })).toBeDisabled();
    await expect(pageB.getByRole('button', { name: '删除草稿' })).toBeDisabled();
    await expect(pageB.getByRole('button', { name: '寄出这张明信片' })).toBeDisabled();
    await assertNoHorizontalOverflow(pageB, 390, 844);
    await pageB.setViewportSize({ width: 1280, height: 800 });

    const origin = new URL(pageB.url()).origin;
    const patchBlocked = await pageB.request.patch(`/api/v1/postcards/drafts/${escrowedDraftId}`, {
      headers: { origin },
      data: { body: '尝试篡改托管草稿' },
    });
    expect(patchBlocked.status()).toBe(409);
    expect((await readJson(patchBlocked)).code).toBe('DRAFT_ESCROWED');

    const deleteBlocked = await pageB.request.delete(`/api/v1/postcards/drafts/${escrowedDraftId}`, {
      headers: { origin },
    });
    expect(deleteBlocked.status()).toBe(409);
    expect((await readJson(deleteBlocked)).code).toBe('DRAFT_ESCROWED');

    const sendBlocked = await pageB.request.post(`/api/v1/postcards/drafts/${escrowedDraftId}/send`, {
      headers: { origin },
      data: { idempotencyKey: `blocked-${Date.now()}` },
    });
    expect(sendBlocked.status()).toBe(409);
    expect((await readJson(sendBlocked)).code).toBe('DRAFT_ESCROWED');

    // 5. A 的邀请列表与抽屉按 U-11 隐匿托管标识（不泄露是否附带首信、正文或 draftId）
    const invResA = await pageA.request.get('/api/v1/invitations');
    expect(invResA.ok()).toBe(true);
    const invJsonA = await invResA.text();
    expect(invJsonA).toContain('"hasEscrowedLetter":false');
    expect(invJsonA).not.toContain(firstEscrowBody);
    expect(invJsonA).not.toContain(escrowedDraftId);

    await pageA.goto('/passages');
    await pageA.getByRole('button', { name: /^(查看)?邀请(\s*\d+)?$/ }).first().click();
    const drawerA = pageA.getByRole('dialog', { name: '邀请' });
    await expect(drawerA).not.toContainText('对方已附首封明信片');
    await expect(drawerA).not.toContainText(firstEscrowBody);
    await drawerA.getByRole('button', { name: '关闭' }).click();

    // 6. B 撤回邀请：托管草稿立即退回草稿箱并恢复可编辑与可删除
    await pageB.goto('/passages');
    await pageB.getByRole('button', { name: /^(查看)?邀请(\s*\d+)?$/ }).first().click();
    const drawerB = pageB.getByRole('dialog', { name: '邀请' });
    await expect(drawerB).toContainText('已附托管首封信');
    await drawerB.getByRole('button', { name: '撤回邀请' }).click();
    await expect(drawerB).toContainText('没有等待对方回应的邀请');

    await pageB.goto(`/post-office/compose/${escrowedDraftId}`);
    await expect(pageB.getByTestId('compose-escrowed-banner')).toHaveCount(0);
    await expect(pageB.locator('#compose-body')).toBeEnabled();
    await pageB.locator('#compose-body').fill('撤回后已解锁，可编辑并保存。');
    await pageB.getByRole('button', { name: '保存草稿' }).click();
    await expect(pageB.getByText('草稿已保存')).toBeVisible();
    pageB.once('dialog', (dialog) => dialog.accept());
    await pageB.getByRole('button', { name: '删除草稿' }).click();
    await expect(pageB).toHaveURL(/\/post-office$/);

    // 7. B 再次发出持续共途邀请并附带首封信（滚动 24h 第 2/2 次）；A 接受后立即进入 IN_TRANSIT 且 A 不可偷看
    await pageB.goto('/discover');
    await pageB.getByRole('link', { name: storyTitle }).click();
    await pageB.getByRole('link', { name: '邀请一段共途' }).click();

    const letterA01 = 'A01：对方接受共途邀请后立即发往城际邮路的托管首信。';
    await pageB.locator('#invitation-topic').fill('春夜托管共途');
    await pageB.getByRole('radio', { name: /持续共途/ }).check();
    await pageB.locator('#invitation-first-letter').fill(letterA01);
    await pageB.getByRole('button', { name: '发出邀请' }).click();
    await expect(pageB.getByRole('status')).toContainText('首封明信片已托管');

    await pageA.goto('/passages');
    await pageA.getByRole('button', { name: /^(查看)?邀请(\s*\d+)?$/ }).first().click();
    await pageA.getByRole('dialog', { name: '邀请' }).getByRole('button', { name: '接受并开始' }).click();
    const ongoingCardLink = pageA.locator('a[href^="/passages/"]', { hasText: '春夜托管共途' }).first();
    // PASS3-04B 在途绝对隔离：托管首信在途时，收件人邮戳保持「尚未寄出」。
    await expect(ongoingCardLink.getByLabel('对方寄出：尚未寄出')).toBeVisible();
    await ongoingCardLink.click();
    await expect(pageA).toHaveURL(/\/passages\/[a-z0-9-]+$/i);
    const ongoingPassageId = pageA.url().split('/').pop()!;

    // 寄件人 B 看到该信处于正在路上、草稿箱为空；收件人 A 尚未收到新来信且直接读接口返回 404/不可读
    const summaryResB = await pageB.request.get('/api/v1/post-office/summary');
    expect(summaryResB.ok()).toBe(true);
    const summaryB = (await summaryResB.json()) as {
      inTransit: Array<{ id: string }>;
      drafts: Array<{ id: string }>;
    };
    expect(summaryB.drafts).toHaveLength(0);
    expect(summaryB.inTransit).toHaveLength(1);
    const p1Id = summaryB.inTransit[0]!.id;

    await pageB.goto('/post-office');
    await expect(pageB.locator(`a[href="/postcards/${p1Id}"]`)).toBeVisible();

    await pageA.goto('/post-office');
    await expect(pageA.locator('.envelope-card[data-status="DELIVERED"]')).toHaveCount(0);
    const prematureReadA = await pageA.request.get(`/api/v1/postcards/${p1Id}`);
    expect(prematureReadA.status()).toBe(404);
    expect(await prematureReadA.text()).not.toContain(letterA01);

    // 8. 推进 p1 送达：A 进入写信页自动绑定回复，切到「另起一封新信」写擦肩信 p2
    await advancePostcardDelivery(p1Id);
    await pageA.goto(`/postcards/${p1Id}`);
    await expect(pageA.locator('main')).toContainText(letterA01);

    await pageA.goto(`/passages/${ongoingPassageId}`);
    await pageA.getByRole('link', { name: '写一张明信片' }).click();
    await expect(pageA).toHaveURL(new RegExp(`/post-office/compose\\?passageId=${ongoingPassageId}`));
    await expect(pageA.getByTestId('compose-reply-banner')).toContainText('正在回复 旅人乙 的明信片');

    const switchNewBtn = pageA.getByRole('button', { name: '另起一封新信' });
    await expect(switchNewBtn).toBeVisible();
    await switchNewBtn.click();
    await expect(pageA.getByTestId('compose-reply-banner')).toHaveCount(0);

    // 可逆切回与再次切出
    await pageA.getByRole('button', { name: '改回回复' }).click();
    await expect(pageA.getByTestId('compose-reply-banner')).toContainText('正在回复 旅人乙 的明信片');
    await pageA.getByRole('button', { name: '另起一封新信' }).click();

    const letterB01 = 'B01：另起一封新信寄出的擦肩明信片，应与首信配成双城日记对页。';
    await pageA.locator('#compose-body').fill(letterB01);
    await pageA.getByRole('button', { name: '寄出这张明信片' }).click();
    await pageA.getByRole('button', { name: '确认寄出' }).click();
    await expect(pageA).toHaveURL(/\/postcards\/[a-z0-9-]+$/i);
    const p2Id = pageA.url().split('/').pop()!;

    // 9. 推进 p2 送达 -> 手动完成持续共途 -> 纪念册双城日记生成且左早右晚配对
    await advancePostcardDelivery(p2Id);
    await pageA.goto(`/passages/${ongoingPassageId}`);
    await pageA.getByRole('button', { name: '完成这一程' }).click();
    await expect(pageA.locator('.passage-status-badge', { hasText: '已完成' }).first()).toBeVisible();

    await pageA.goto('/memories');
    await pageA.getByRole('link', { name: '双城日记', exact: true }).click();
    await expect(pageA).toHaveURL(/\/memories\/diaries$/);
    await pageA.locator('li', { hasText: '春夜托管共途' }).getByRole('link', { name: '打开这一页' }).first().click();
    await expect(pageA).toHaveURL(/\/memories\/diaries\//);
    const diaryMain = pageA.locator('main');
    await expect(diaryMain).toContainText(letterA01);
    await expect(diaryMain).toContainText(letterB01);
    const diaryText = await diaryMain.innerText();
    expect(diaryText.indexOf(letterA01)).toBeLessThan(diaryText.indexOf(letterB01));
    await assertNoHorizontalOverflow(pageA, 1440, 900);
    await assertNoHorizontalOverflow(pageA, 390, 844);
    await pageA.setViewportSize({ width: 1280, height: 800 });

    // 10. A 从已完成共途走「开启下一程」（ONE_OFF + 托管首信），验证 ONE_OFF 默认绑定且无切换按钮
    await pageA.goto(`/passages/${ongoingPassageId}/continue`);
    const letterOneOff = 'ONE_OFF 续程托管首信（A 寄给 B）。';
    await pageA.locator('#continuation-topic').fill('单程续程默认回信');
    await pageA.locator('#continuation-first-letter').fill(letterOneOff);
    await pageA.getByRole('button', { name: '发出下一程邀请' }).click();
    await expect(pageA.getByRole('status')).toContainText('首封明信片已托管');

    await pageB.goto('/passages');
    await pageB.getByRole('button', { name: /^(查看)?邀请(\s*\d+)?$/ }).first().click();
    await pageB.getByRole('dialog', { name: '邀请' }).getByRole('button', { name: '接受并开始' }).click();
    const oneOffCardLink = pageB.locator('a[href^="/passages/"]', { hasText: '单程续程默认回信' }).first();
    await expect(oneOffCardLink.getByLabel('对方寄出：尚未寄出')).toBeVisible();
    await oneOffCardLink.click();
    await expect(pageB).toHaveURL(/\/passages\/[a-z0-9-]+$/i);
    const oneOffPassageId = pageB.url().split('/').pop()!;

    const summaryResA2 = await pageA.request.get('/api/v1/post-office/summary');
    const summaryA2 = (await summaryResA2.json()) as { inTransit: Array<{ id: string }> };
    const p3Id = summaryA2.inTransit[0]!.id;
    await advancePostcardDelivery(p3Id);

    await pageB.goto(`/passages/${oneOffPassageId}`);
    await pageB.getByRole('link', { name: '写一张明信片' }).click();
    await expect(pageB).toHaveURL(new RegExp(`/post-office/compose\\?passageId=${oneOffPassageId}`));
    await expect(pageB.getByTestId('compose-reply-banner')).toContainText('正在回复 旅人甲 的明信片');
    await expect(pageB.getByRole('button', { name: '另起一封新信' })).toHaveCount(0);

    await captureViewport(pageB, 'pass3-02-one-off-reply-binding');

    // 11. 清理公开故事与测试共途，保持测试库干净
    await pageA.goto('/discover/mine');
    const myStory = pageA.locator('.story-card, article, li').filter({ hasText: storyTitle }).first();
    const withdrawBtn = myStory.getByRole('button', { name: '撤回' });
    if (await withdrawBtn.isVisible().catch(() => false)) {
      pageA.once('dialog', (dialog) => dialog.accept());
      await withdrawBtn.click();
    }
    await pageA.goto(`/passages/${oneOffPassageId}`);
    const endBtn = pageA.getByRole('button', { name: '提前结束这段共途' });
    if (await endBtn.isVisible().catch(() => false)) {
      await endBtn.click();
      await pageA.getByRole('button', { name: '确认提前结束' }).click();
    }
  } finally {
    await contextA.close();
    await contextB.close();
    await contextMod.close();
  }
});
