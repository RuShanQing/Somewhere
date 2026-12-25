import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const apiRoot = join(root, 'apps/api');
const webDist = join(root, 'apps/web/dist');

loadDotenv({ path: join(apiRoot, '.env') });

const testDatabaseUrl = process.env.TEST_DATABASE_URL ?? '';
const demoRecipientEmail = `smoke.recipient.${Date.now()}@example.test`;
const API_PORT = 4302;
const WEB_PORT = 4273;
const apiBase = `http://127.0.0.1:${API_PORT}`;
const results = [];

function fail(message) {
  process.stderr.write(`[smoke] FAIL: ${message}\n`);
  process.exitCode = 1;
}

function pass(message) {
  results.push(message);
  process.stdout.write(`[smoke] PASS: ${message}\n`);
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

if (!existsSync(join(apiRoot, 'dist/main.js'))) {
  fail('缺少 apps/api/dist/main.js，请先运行 pnpm build');
  process.exit(1);
}
if (!existsSync(join(webDist, 'index.html'))) {
  fail('缺少 apps/web/dist/index.html，请先运行 pnpm build');
  process.exit(1);
}
if (!testDatabaseUrl.toLowerCase().includes('test')) {
  fail('TEST_DATABASE_URL 必须指向隔离测试库');
  process.exit(1);
}

const env = {
  ...process.env,
  NODE_ENV: 'test',
  PORT: String(API_PORT),
  DATABASE_URL: testDatabaseUrl,
  TEST_DATABASE_URL: testDatabaseUrl,
  WEB_ORIGINS: `http://127.0.0.1:${WEB_PORT}`,
  AUTH_REGISTER_MAX_PER_IP: '1000',
  AUTH_LOGIN_MAX_PER_IP: '1000',
  AUTH_LOGIN_MAX_PER_IDENTITY: '1000',
  POSTCARD_DEMO_RECIPIENT_EMAILS: demoRecipientEmail,
  POSTCARD_MAX_SENDS_PER_DAY: '10',
  // PASS3-04A：smoke 把受限通知延迟窗口设为 0/0（立即释放）；随机延迟由集成测试验证。
  POSTCARD_RESTRICTED_NOTICE_MIN_DELAY_MS: '0',
  POSTCARD_RESTRICTED_NOTICE_MAX_DELAY_MS: '0',
};

const prepare = spawnSync('node', ['scripts/prepare-test-db.mjs'], { cwd: apiRoot, env, stdio: 'inherit' });
const reset = spawnSync('node', ['scripts/reset-test-db.mjs'], { cwd: apiRoot, env, stdio: 'inherit' });
if (prepare.status !== 0 || reset.status !== 0) {
  fail('测试数据库准备失败');
  process.exit(1);
}

const apiProcess = spawn('node', ['dist/main.js'], { cwd: apiRoot, env, stdio: 'inherit' });

async function waitForHealth(attempts = 60) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(`${apiBase}/api/v1/health`);
      if (response.ok) {
        return response;
      }
    } catch {
      // 继续等待
    }
    await new Promise((item) => setTimeout(item, 500));
  }
  throw new Error('API 未在 30 秒内就绪');
}

function sessionCookieFrom(response) {
  const cookies = response.headers.getSetCookie?.() ?? [];
  const sessionCookie = cookies.find((cookie) => cookie.startsWith('user_token='));
  assert(sessionCookie, '响应缺少用户会话 Cookie');
  return { pair: sessionCookie.split(';')[0], raw: sessionCookie };
}

function adminCookieFrom(response) {
  const cookies = response.headers.getSetCookie?.() ?? [];
  const adminCookie = cookies.find((cookie) => cookie.startsWith('admin_token='));
  assert(adminCookie, '响应缺少管理员会话 Cookie');
  return { pair: adminCookie.split(';')[0], raw: adminCookie };
}

function startWebServer() {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
    '.map': 'application/json; charset=utf-8',
  };

  return new Promise((resolveServer) => {
    const server = createServer((request, response) => {
      const urlPath = decodeURIComponent((request.url ?? '/').split('?')[0] ?? '/');
      const candidate = normalize(join(webDist, urlPath));
      const filePath = candidate.startsWith(webDist) && existsSync(candidate) && !candidate.endsWith('/')
        ? candidate
        : join(webDist, 'index.html');
      const body = readFileSync(filePath);
      response.writeHead(200, { 'content-type': mime[extname(filePath)] ?? 'application/octet-stream' });
      response.end(body);
    });
    server.listen(WEB_PORT, '127.0.0.1', () => resolveServer(server));
  });
}

async function runHttpChecks() {
  const health = await fetch(`${apiBase}/api/v1/health`);
  assert(health.status === 200, `健康检查返回 ${health.status}`);
  const healthBody = await health.json();
  assert(healthBody.status === 'ok' && healthBody.database === 'up', '健康检查未确认数据库连通');
  pass('健康检查 200 且 PostgreSQL 连通');

  const email = `smoke.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@example.test`;
  const password = 'fictional-smoke-passphrase';
  const origin = { 'content-type': 'application/json', origin: `http://127.0.0.1:${WEB_PORT}` };

  const registration = await fetch(`${apiBase}/api/v1/auth/register`, {
    method: 'POST',
    headers: origin,
    body: JSON.stringify({ email, password, nickname: '冒烟检查', adultConfirmed: true }),
  });
  assert(registration.status === 201, `注册返回 ${registration.status}`);
  const registrationBody = await registration.json();
  assert(!('email' in registrationBody), '注册响应不应包含 email');
  assert(!('passwordHash' in registrationBody), '注册响应泄露密码哈希');
  const session = sessionCookieFrom(registration);
  assert(/HttpOnly/i.test(session.raw), '会话 Cookie 缺少 HttpOnly');
  assert(/SameSite=Lax/i.test(session.raw), '会话 Cookie 缺少 SameSite=Lax');
  pass('注册 201，响应无 email / 密码字段，Cookie 为 HttpOnly + SameSite=Lax');

  const duplicate = await fetch(`${apiBase}/api/v1/auth/register`, {
    method: 'POST',
    headers: origin,
    body: JSON.stringify({ email: ` ${email.toUpperCase()} `, password, nickname: '重复注册', adultConfirmed: true }),
  });
  assert(duplicate.status === 409, `重复注册返回 ${duplicate.status}`);
  const duplicateBody = await duplicate.json();
  assert(duplicateBody.code === 'REGISTRATION_CONFLICT', '重复注册错误码不正确');
  pass('大小写/空格相同的重复注册返回 409 REGISTRATION_CONFLICT');

  const me = await fetch(`${apiBase}/api/v1/auth/me`, { headers: { cookie: session.pair } });
  assert(me.status === 200, `会话读取返回 ${me.status}`);
  const meBody = await me.json();
  assert(meBody.email === email, '会话返回了错误的用户');
  pass('会话 Cookie 可读取 /auth/me 且返回本人 email');

  const citiesResponse = await fetch(`${apiBase}/api/v1/cities`);
  assert(citiesResponse.status === 200, `城市目录返回 ${citiesResponse.status}`);
  const citiesBody = await citiesResponse.json();
  assert(Array.isArray(citiesBody) && citiesBody.length >= 30 && citiesBody.length <= 50, '城市数量不在 30–50 条');
  assert(
    citiesBody.every(
      (city) =>
        typeof city.id === 'string' &&
        typeof city.name === 'string' &&
        typeof city.countryCode === 'string' &&
        !('centroidLat' in city) &&
        !('centroidLon' in city),
    ),
    '城市目录字段不合法或暴露了经纬度',
  );
  pass('城市目录公开可读（30–50 条，无经纬度）');

  const unauthProfile = await fetch(`${apiBase}/api/v1/profile/me`);
  assert(unauthProfile.status === 401, `未登录资料接口返回 ${unauthProfile.status}`);

  const profile = await fetch(`${apiBase}/api/v1/profile/me`, {
    headers: { cookie: session.pair },
  });
  assert(profile.status === 200, `资料接口返回 ${profile.status}`);
  const profileBody = await profile.json();
  assert(profileBody.nickname === '冒烟检查', '资料昵称与注册时不一致');
  assert(profileBody.city === null, '新用户城市应为空');
  assert(profileBody.receptionMode === 'OPEN', '新用户接信状态应为 OPEN');
  assert(!('email' in profileBody), '资料响应不应包含 email');

  const cityId = citiesBody[0].id;
  const updatedProfile = await fetch(`${apiBase}/api/v1/profile/me`, {
    method: 'PATCH',
    headers: { ...origin, cookie: session.pair },
    body: JSON.stringify({ nickname: '冒烟旅人', cityId, receptionMode: 'RESTING' }),
  });
  assert(updatedProfile.status === 200, `修改资料返回 ${updatedProfile.status}`);
  const updatedProfileBody = await updatedProfile.json();
  assert(updatedProfileBody.city?.id === cityId, '城市修改未生效');
  assert(updatedProfileBody.receptionMode === 'RESTING', '接信状态修改未生效');

  const reloadedProfile = await fetch(`${apiBase}/api/v1/profile/me`, {
    headers: { cookie: session.pair },
  });
  assert(reloadedProfile.status === 200, '资料刷新失败');
  const reloadedProfileBody = await reloadedProfile.json();
  assert(reloadedProfileBody.nickname === '冒烟旅人', '昵称修改未持久化');
  assert(reloadedProfileBody.receptionMode === 'RESTING', '接信状态未持久化');

  const meAfterProfile = await fetch(`${apiBase}/api/v1/auth/me`, {
    headers: { cookie: session.pair },
  });
  assert(((await meAfterProfile.json()).nickname) === '冒烟旅人', '/auth/me 昵称未同步');

  const invalidCity = await fetch(`${apiBase}/api/v1/profile/me`, {
    method: 'PATCH',
    headers: { ...origin, cookie: session.pair },
    body: JSON.stringify({ cityId: '00000000-0000-4000-8000-000000000000' }),
  });
  assert(invalidCity.status === 422, `非法城市返回 ${invalidCity.status}`);
  pass('资料读取/修改/持久化与非法城市校验通过');

  const login = await fetch(`${apiBase}/api/v1/auth/login`, {
    method: 'POST',
    headers: origin,
    body: JSON.stringify({ email, password }),
  });
  assert(login.status === 200, `登录返回 ${login.status}`);
  const loginBody = await login.json();
  assert(!('email' in loginBody), '登录响应不应包含 email');
  const loginSession = sessionCookieFrom(login);
  assert(loginSession.pair !== session.pair, '登录没有轮换会话 Token');

  const oldSessionReplay = await fetch(`${apiBase}/api/v1/auth/me`, {
    headers: { cookie: session.pair },
  });
  assert(oldSessionReplay.status === 401, `登录后旧会话仍有效（${oldSessionReplay.status}）`);
  const newSessionMe = await fetch(`${apiBase}/api/v1/auth/me`, {
    headers: { cookie: loginSession.pair },
  });
  assert(newSessionMe.status === 200, `新会话不可用（${newSessionMe.status}）`);
  pass('登录 200 且响应无 email；新会话生效，旧会话立即 401');

  // ---- 账号安全通知：登录顶替旧会话，事件驱动一次 ----
  const securityNoticeResponse = await fetch(`${apiBase}/api/v1/notifications?limit=20`, {
    headers: { cookie: loginSession.pair },
  });
  assert(securityNoticeResponse.status === 200, `账号安全通知返回 ${securityNoticeResponse.status}`);
  const securityNoticeText = await securityNoticeResponse.text();
  const securityNoticeBody = JSON.parse(securityNoticeText);
  const replacedSessions = securityNoticeBody.items.filter((item) => item.kind === 'ACCOUNT_SECURITY');
  assert(replacedSessions.length === 1, `登录顶替旧会话应产生一条账号安全通知，实际 ${replacedSessions.length}`);
  assert(replacedSessions[0].target.type === 'ACCOUNT', '账号安全通知目标类型不正确');
  assert(
    !/"email"\s*:|"session"\s*:|sw_session|user_token|admin_token/i.test(securityNoticeText),
    '账号安全通知泄露邮箱或会话字段',
  );
  pass('账号安全：登录顶替旧会话后产生一条 ACCOUNT_SECURITY，且不含邮箱/会话字段');

  // ---- 邮局：草稿、距离延迟、在途保密与 Worker ----
  const reopenedProfile = await fetch(`${apiBase}/api/v1/profile/me`, {
    method: 'PATCH',
    headers: { ...origin, cookie: loginSession.pair },
    body: JSON.stringify({ cityId, receptionMode: 'OPEN' }),
  });
  assert(reopenedProfile.status === 200, `恢复接信状态返回 ${reopenedProfile.status}`);

  const recipientRegistration = await fetch(`${apiBase}/api/v1/auth/register`, {
    method: 'POST',
    headers: origin,
    body: JSON.stringify({
      email: demoRecipientEmail,
      password,
      nickname: '演示收件人',
      adultConfirmed: true,
    }),
  });
  assert(recipientRegistration.status === 201, `收件人注册返回 ${recipientRegistration.status}`);
  const recipientBody = await recipientRegistration.json();
  const recipientSession = sessionCookieFrom(recipientRegistration);
  const recipientCityId = citiesBody[1]?.id;
  assert(recipientCityId, '城市目录不足两条');
  const recipientProfile = await fetch(`${apiBase}/api/v1/profile/me`, {
    method: 'PATCH',
    headers: { ...origin, cookie: recipientSession.pair },
    body: JSON.stringify({ cityId: recipientCityId, receptionMode: 'OPEN' }),
  });
  assert(recipientProfile.status === 200, `收件人资料更新返回 ${recipientProfile.status}`);

  const recipientList = await fetch(`${apiBase}/api/v1/postcards/recipients`, {
    headers: { cookie: loginSession.pair },
  });
  assert(recipientList.status === 200, `收件人列表返回 ${recipientList.status}`);
  const recipients = await recipientList.json();
  assert(
    recipients.some((recipient) => recipient.id === recipientBody.id && !('email' in recipient)),
    '白名单收件人列表不正确或泄露 email',
  );

  const draftResponse = await fetch(`${apiBase}/api/v1/postcards/drafts`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
    body: JSON.stringify({ recipientId: recipientBody.id, body: '这是一封冒烟测试明信片。' }),
  });
  assert(draftResponse.status === 201, `创建草稿返回 ${draftResponse.status}`);
  const draftBody = await draftResponse.json();

  const sendResponse = await fetch(
    `${apiBase}/api/v1/postcards/drafts/${draftBody.id}/send`,
    {
      method: 'POST',
      headers: {
        ...origin,
        cookie: loginSession.pair,
        'Idempotency-Key': 'smoke-send-once',
      },
    },
  );
  assert(sendResponse.status === 201, `寄出明信片返回 ${sendResponse.status}`);
  const sendBody = await sendResponse.json();
  assert(sendBody.status === 'IN_TRANSIT' && sendBody.deliverAt, '寄出响应缺少在途状态或 ETA');
  const postcardId = sendBody.postcardId;

  const senderDetail = await fetch(`${apiBase}/api/v1/postcards/${postcardId}`, {
    headers: { cookie: loginSession.pair },
  });
  assert(senderDetail.status === 200, `寄件人详情返回 ${senderDetail.status}`);
  assert((await senderDetail.json()).body === '这是一封冒烟测试明信片。', '寄件人看不到自己的正文');

  const receiverEarly = await fetch(`${apiBase}/api/v1/postcards/${postcardId}`, {
    headers: { cookie: recipientSession.pair },
  });
  assert(receiverEarly.status === 404, `在途收件人提前读取返回 ${receiverEarly.status}`);
  const receiverEarlyBody = await receiverEarly.json();
  assert(receiverEarlyBody.code === 'RESOURCE_NOT_ACCESSIBLE', '在途读取错误码不正确');

  const senderSummary = await fetch(`${apiBase}/api/v1/post-office/summary`, {
    headers: { cookie: loginSession.pair },
  });
  const senderSummaryText = await senderSummary.text();
  assert(senderSummary.status === 200, `邮局摘要返回 ${senderSummary.status}`);
  assert(!senderSummaryText.includes('"body"'), '邮局摘要泄露了正文');

  const advance = spawnSync('node', ['scripts/test-advance-postcard.mjs', postcardId], {
    cwd: apiRoot,
    env,
    stdio: 'inherit',
  });
  assert(advance.status === 0, '测试时间推进或 Worker 执行失败');

  const secondScan = spawnSync('node', ['dist/tools/run-delivery-once.js'], {
    cwd: apiRoot,
    env,
    stdio: 'inherit',
  });
  assert(secondScan.status === 0, '第二次 Worker 扫描失败');

  const inbox = await fetch(`${apiBase}/api/v1/postcards/inbox`, {
    headers: { cookie: recipientSession.pair },
  });
  assert(inbox.status === 200, `收件箱返回 ${inbox.status}`);
  const inboxItems = await inbox.json();
  assert(inboxItems.length === 1, `收件箱应恰好一封，实际 ${inboxItems.length}`);
  const deliveredDetail = await fetch(`${apiBase}/api/v1/postcards/${postcardId}`, {
    headers: { cookie: recipientSession.pair },
  });
  assert(deliveredDetail.status === 200, `送达后收件人详情返回 ${deliveredDetail.status}`);
  assert((await deliveredDetail.json()).body === '这是一封冒烟测试明信片。', '送达后收件人读不到正文');
  pass('邮局：草稿→寄出→在途保密→Worker 只投递一次→收件人可读');

  // ---- 送达通知：一条、幂等、未读红点与标记已处理 ----
  const anonymousNotifications = await fetch(`${apiBase}/api/v1/notifications`);
  assert(
    anonymousNotifications.status === 401,
    `匿名读取通知返回 ${anonymousNotifications.status}`,
  );

  const notificationResponse = await fetch(`${apiBase}/api/v1/notifications`, {
    headers: { cookie: recipientSession.pair },
  });
  assert(notificationResponse.status === 200, `通知列表返回 ${notificationResponse.status}`);
  const notificationText = await notificationResponse.text();
  const notificationBody = JSON.parse(notificationText);
  assert(
    notificationBody.items.length === 1,
    `送达后通知应恰好一条，实际 ${notificationBody.items.length}`,
  );
  assert(notificationBody.unreadCount === 1, `未读数应为 1，实际 ${notificationBody.unreadCount}`);
  assert(
    notificationBody.items[0].target.id === postcardId,
    '通知目标不是刚送达的明信片',
  );
  for (const forbidden of [
    '"body"',
    '"nickname"',
    '"senderId"',
    '"email"',
    '这是一封冒烟测试明信片',
  ]) {
    assert(!notificationText.includes(forbidden), `通知响应出现敏感字段 ${forbidden}`);
  }

  const senderNotifications = await fetch(`${apiBase}/api/v1/notifications`, {
    headers: { cookie: loginSession.pair },
  });
  const senderNotificationBody = await senderNotifications.json();
  assert(senderNotifications.status === 200, `寄件人通知列表返回 ${senderNotifications.status}`);
  assert(
    senderNotificationBody.items.every((item) => item.kind !== 'POSTCARD_DELIVERED'),
    '寄件人不应看到送达通知',
  );

  const unreadBefore = await fetch(`${apiBase}/api/v1/notifications/unread-count`, {
    headers: { cookie: recipientSession.pair },
  });
  assert((await unreadBefore.json()).unreadCount === 1, '未读接口数量不正确');

  const notificationId = notificationBody.items[0].id;
  const dismiss = await fetch(`${apiBase}/api/v1/notifications/${notificationId}/dismiss`, {
    method: 'POST',
    headers: { ...origin, cookie: recipientSession.pair },
  });
  assert(dismiss.status === 200, `标记已处理返回 ${dismiss.status}`);
  const dismissBody = await dismiss.json();
  assert(dismissBody.dismissedAt, '标记已处理缺少时间');

  const dismissAgain = await fetch(`${apiBase}/api/v1/notifications/${notificationId}/dismiss`, {
    method: 'POST',
    headers: { ...origin, cookie: recipientSession.pair },
  });
  assert(dismissAgain.status === 200, `重复标记返回 ${dismissAgain.status}`);
  assert(
    (await dismissAgain.json()).dismissedAt === dismissBody.dismissedAt,
    '重复标记改变了处理时间',
  );

  const unreadAfter = await fetch(`${apiBase}/api/v1/notifications/unread-count`, {
    headers: { cookie: recipientSession.pair },
  });
  assert((await unreadAfter.json()).unreadCount === 0, '标记后未读数未归零');

  const otherDismiss = await fetch(`${apiBase}/api/v1/notifications/${notificationId}/dismiss`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
  });
  assert(otherDismiss.status === 404, `他人标记通知返回 ${otherDismiss.status}`);

  pass('通知：匿名 401→送达一条→寄件人零条→标记幂等→未读归零→无正文/昵称');

  // ---- 最小封锁：收件人、发送与解除 ----
  const blockResponse = await fetch(`${apiBase}/api/v1/safety/blocks`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
    body: JSON.stringify({ userId: recipientBody.id }),
  });
  assert(blockResponse.status === 200, `封锁返回 ${blockResponse.status}`);
  assert((await blockResponse.json()).userId === recipientBody.id, '封锁响应用户不正确');

  const blockedList = await fetch(`${apiBase}/api/v1/safety/blocks`, {
    headers: { cookie: loginSession.pair },
  });
  const blockedListText = await blockedList.text();
  assert(blockedList.status === 200, `封锁列表返回 ${blockedList.status}`);
  assert(blockedListText.includes(recipientBody.id), '封锁列表缺少目标用户');
  assert(!/"email"\s*:/.test(blockedListText), '封锁列表泄露 email');

  const recipientsAfterBlock = await fetch(`${apiBase}/api/v1/postcards/recipients`, {
    headers: { cookie: loginSession.pair },
  });
  const recipientsAfterBlockBody = await recipientsAfterBlock.json();
  assert(
    !recipientsAfterBlockBody.some((item) => item.id === recipientBody.id),
    '封锁后收件人仍出现在列表中',
  );

  const blockedDraftResponse = await fetch(`${apiBase}/api/v1/postcards/drafts`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
    body: JSON.stringify({ recipientId: recipientBody.id, body: '封锁后不该建立。' }),
  });
  // ROLES-P0-06 抗探测：封锁与休息/拒收统一返回 409 RECIPIENT_UNAVAILABLE。
  assert(blockedDraftResponse.status === 409, `封锁后建草稿返回 ${blockedDraftResponse.status}`);
  assert(
    (await blockedDraftResponse.json()).code === 'RECIPIENT_UNAVAILABLE',
    '封锁后建草稿错误码不正确',
  );

  const unblockResponse = await fetch(
    `${apiBase}/api/v1/safety/blocks/${recipientBody.id}`,
    { method: 'DELETE', headers: { ...origin, cookie: loginSession.pair } },
  );
  assert(unblockResponse.status === 204, `解除封锁返回 ${unblockResponse.status}`);
  const recipientsAfterUnblock = await fetch(`${apiBase}/api/v1/postcards/recipients`, {
    headers: { cookie: loginSession.pair },
  });
  const recipientsAfterUnblockBody = await recipientsAfterUnblock.json();
  assert(
    recipientsAfterUnblockBody.some((item) => item.id === recipientBody.id),
    '解除封锁后收件人未恢复',
  );
  pass('最小封锁：列表/收件人/草稿拦截与解除恢复，响应无 email');

  // ---- 城市故事：草稿、审核、公开与撤回 ----
  const storyTitle = `冒烟城市故事 ${Date.now()}`;
  const storyBody = '雨落在旧书店的玻璃上，店里的人都没有说话，只有翻页的声音。';
  const storyCreate = await fetch(`${apiBase}/api/v1/stories`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
    body: JSON.stringify({
      cityId,
      title: storyTitle,
      body: storyBody,
      topicTags: ['雨天', '书店'],
    }),
  });
  assert(storyCreate.status === 201, `创建故事草稿返回 ${storyCreate.status}`);
  const storyDraft = await storyCreate.json();
  assert(storyDraft.reviewStatus === 'DRAFT', '故事草稿状态不正确');

  const storySubmit = await fetch(`${apiBase}/api/v1/stories/${storyDraft.id}/submit`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
  });
  assert(storySubmit.status === 200, `提交故事返回 ${storySubmit.status}`);
  assert((await storySubmit.json()).reviewStatus === 'PENDING', '故事提交后不是 PENDING');

  const publicBefore = await fetch(`${apiBase}/api/v1/stories`);
  const publicBeforeBody = await publicBefore.json();
  assert(
    !publicBeforeBody.items.some((item) => item.id === storyDraft.id),
    '待审核故事出现在公开列表',
  );

  const mapBefore = await fetch(`${apiBase}/api/v1/discovery/cities`);
  assert(mapBefore.status === 200, `地图城市入口返回 ${mapBefore.status}`);
  const mapBeforeBody = await mapBefore.json();
  assert(
    !mapBeforeBody.items.some((item) => item.city.id === cityId),
    '待审核故事的城市出现在地图入口',
  );

  const normalQueue = await fetch(`${apiBase}/api/v1/moderation/queue`, {
    headers: { cookie: loginSession.pair },
  });
  assert(normalQueue.status === 401, `普通用户凭据访问审核队列应返回 401，实际 ${normalQueue.status}`);

  const adminEmail = `smoke.admin.${Date.now()}@example.test`;
  const initSuperAdmin = spawnSync(
    'node',
    [
      'scripts/init-admin.mjs',
      '--email',
      adminEmail,
      '--password',
      password,
      '--name',
      '冒烟超管',
      '--role',
      'SUPER_ADMIN',
    ],
    { cwd: apiRoot, env, stdio: 'inherit' },
  );
  assert(initSuperAdmin.status === 0, '管理员初始化脚本失败');

  const rejectedLegacyRole = spawnSync(
    'node',
    [
      'scripts/init-admin.mjs',
      '--email',
      `smoke.invalid.mod.${Date.now()}@example.test`,
      '--password',
      password,
      '--role',
      'MODERATOR',
    ],
    { cwd: apiRoot, env, stdio: 'pipe' },
  );
  assert(rejectedLegacyRole.status !== 0, '已移除的 MODERATOR 角色必须被初始化脚本拒绝');

  const invalidRole = spawnSync(
    'node',
    [
      'scripts/init-admin.mjs',
      '--email',
      `smoke.invalid.role.${Date.now()}@example.test`,
      '--password',
      password,
      '--role',
      'SUPERUSER',
    ],
    { cwd: apiRoot, env, stdio: 'pipe' },
  );
  assert(invalidRole.status !== 0, '非法角色必须被初始化脚本拒绝');

  const adminLogin = await fetch(`${apiBase}/api/v1/admin/auth/login`, {
    method: 'POST',
    headers: origin,
    body: JSON.stringify({ email: adminEmail, password }),
  });
  assert(adminLogin.status === 200, `管理员登录返回 ${adminLogin.status}`);
  const adminSession = adminCookieFrom(adminLogin);
  const adminBody = await adminLogin.json();
  assert(adminBody.role === 'SUPER_ADMIN', '管理员登录返回角色不正确');

  const adminAsClientMe = await fetch(`${apiBase}/api/v1/auth/me`, {
    headers: { cookie: adminSession.pair },
  });
  assert(adminAsClientMe.status === 401, `管理员凭据访问 C 端 /auth/me 应返回 401，实际 ${adminAsClientMe.status}`);

  const adminMe = await fetch(`${apiBase}/api/v1/admin/auth/me`, {
    headers: { cookie: adminSession.pair },
  });
  assert(adminMe.status === 200 && (await adminMe.json()).role === 'SUPER_ADMIN', '管理员 /admin/auth/me 校验失败');

  const queue = await fetch(`${apiBase}/api/v1/moderation/queue`, {
    headers: { cookie: adminSession.pair },
  });
  assert(queue.status === 200, `管理员审核队列返回 ${queue.status}`);
  const queueBody = await queue.json();
  assert(queueBody.items.some((item) => item.id === storyDraft.id), '审核队列缺少待审核故事');

  const adminReports = await fetch(`${apiBase}/api/v1/moderation/reports`, {
    headers: { cookie: adminSession.pair },
  });
  assert(adminReports.status === 200, `ADMIN 举报队列返回 ${adminReports.status}`);

  // ---- 四重隔离与管理员账号池：脱敏用户检索 + SUPER_ADMIN 账号池管理 ----
  const roleTargetEmail = `smoke.role.target.${Date.now()}@example.test`;
  const roleTargetRegistration = await fetch(`${apiBase}/api/v1/auth/register`, {
    method: 'POST',
    headers: origin,
    body: JSON.stringify({
      email: roleTargetEmail,
      password,
      nickname: '冒烟角色目标',
      adultConfirmed: true,
    }),
  });
  assert(
    roleTargetRegistration.status === 201,
    `角色目标注册返回 ${roleTargetRegistration.status}`,
  );
  const roleTargetBody = await roleTargetRegistration.json();
  const roleTargetSession = sessionCookieFrom(roleTargetRegistration);

  const userAdminUsers = await fetch(`${apiBase}/api/v1/admin/users`, {
    headers: { cookie: loginSession.pair },
  });
  assert(
    userAdminUsers.status === 401,
    `USER 凭据访问后台用户列表应返回 401，实际 ${userAdminUsers.status}`,
  );

  const adminUsers = await fetch(
    `${apiBase}/api/v1/admin/users?query=${encodeURIComponent(roleTargetBody.id)}`,
    { headers: { cookie: adminSession.pair } },
  );
  assert(adminUsers.status === 200, `ADMIN 用户列表返回 ${adminUsers.status}`);
  const adminUsersText = await adminUsers.text();
  assert(adminUsersText.includes(roleTargetBody.id), '用户列表没有找到目标用户');
  assert(!/"email"\s*:/.test(adminUsersText), '后台用户列表泄露 email');

  const removedRoleEndpoint = await fetch(`${apiBase}/api/v1/admin/users/${roleTargetBody.id}/role`, {
    method: 'PATCH',
    headers: { ...origin, cookie: adminSession.pair },
    body: JSON.stringify({ role: 'ADMIN' }),
  });
  assert(
    removedRoleEndpoint.status === 404,
    `已移除的前后台角色互转端点应返回 404，实际 ${removedRoleEndpoint.status}`,
  );

  const subAdminEmail = `smoke.mod.${Date.now()}@example.test`;
  const createSubAdmin = await fetch(`${apiBase}/api/v1/admin/accounts`, {
    method: 'POST',
    headers: { ...origin, cookie: adminSession.pair },
    body: JSON.stringify({
      email: subAdminEmail,
      password,
      displayName: '冒烟内容审核员',
    }),
  });
  assert(createSubAdmin.status === 201, `创建内容审核员返回 ${createSubAdmin.status}`);
  const subAdminBody = await createSubAdmin.json();
  assert(subAdminBody.role === 'CONTENT_MODERATOR', '新管理员默认角色应为 CONTENT_MODERATOR');

  const subAdminLogin = await fetch(`${apiBase}/api/v1/admin/auth/login`, {
    method: 'POST',
    headers: origin,
    body: JSON.stringify({ email: subAdminEmail, password }),
  });
  assert(subAdminLogin.status === 200, `内容审核员登录返回 ${subAdminLogin.status}`);
  const subAdminSession = adminCookieFrom(subAdminLogin);

  const modAccountsForbidden = await fetch(`${apiBase}/api/v1/admin/accounts`, {
    headers: { cookie: subAdminSession.pair },
  });
  assert(modAccountsForbidden.status === 403, `内容审核员访问管理员账号池应返回 403，实际 ${modAccountsForbidden.status}`);

  const selfDemote = await fetch(`${apiBase}/api/v1/admin/accounts/${adminBody.id}`, {
    method: 'PATCH',
    headers: { ...origin, cookie: adminSession.pair },
    body: JSON.stringify({ role: 'CONTENT_MODERATOR' }),
  });
  assert(selfDemote.status === 403, `自降级应返回 403，实际 ${selfDemote.status}`);

  const deactivateSubAdmin = await fetch(`${apiBase}/api/v1/admin/accounts/${subAdminBody.id}`, {
    method: 'PATCH',
    headers: { ...origin, cookie: adminSession.pair },
    body: JSON.stringify({ isActive: false }),
  });
  assert(deactivateSubAdmin.status === 200, `停用管理员返回 ${deactivateSubAdmin.status}`);
  assert((await deactivateSubAdmin.json()).isActive === false, '停用管理员状态未生效');

  pass('四重隔离与账号池：跨端凭据 401、脱敏用户检索、账号池权限与自降级 403 均通过');

  const decision = await fetch(
    `${apiBase}/api/v1/moderation/stories/${storyDraft.id}/decision`,
    {
      method: 'POST',
      headers: { ...origin, cookie: adminSession.pair },
      body: JSON.stringify({ action: 'APPROVE' }),
    },
  );
  assert(decision.status === 200, `审核通过返回 ${decision.status}`);
  assert((await decision.json()).reviewStatus === 'APPROVED', '审核通过状态不正确');

  // ---- 审核结论通知：即时写入 + 补发不重复 ----
  const reviewNoticeResponse = await fetch(`${apiBase}/api/v1/notifications?limit=20`, {
    headers: { cookie: loginSession.pair },
  });
  assert(reviewNoticeResponse.status === 200, `审核结论通知返回 ${reviewNoticeResponse.status}`);
  const reviewNoticeText = await reviewNoticeResponse.text();
  const reviewNoticeBody = JSON.parse(reviewNoticeText);
  const reviewNotice = reviewNoticeBody.items.find(
    (item) => item.kind === 'STORY_REVIEW_DECIDED' && item.target.id === storyDraft.id,
  );
  assert(reviewNotice, '作者没有收到审核结论通知');
  assert(!/"body"\s*:|"title"\s*:|reasonCode|moderatorId|"email"\s*:/.test(reviewNoticeText), '审核结论通知泄露额外字段');

  const reviewSync = spawnSync('node', ['dist/tools/run-delivery-once.js'], {
    cwd: apiRoot,
    env,
    stdio: 'pipe',
  });
  assert(reviewSync.status === 0, '审核结论通知补发扫描失败');
  const afterReviewSync = await fetch(`${apiBase}/api/v1/notifications?limit=20`, {
    headers: { cookie: loginSession.pair },
  });
  const afterReviewSyncBody = await afterReviewSync.json();
  assert(
    afterReviewSyncBody.items.filter((item) => item.kind === 'STORY_REVIEW_DECIDED').length === 1,
    '审核结论通知在补发后重复',
  );
  pass('审核结论：审核通过后即时通知作者，补发扫描不重复，且不含标题/正文/原因');

  const publicAfter = await fetch(`${apiBase}/api/v1/stories`);
  const publicAfterText = await publicAfter.text();
  assert(publicAfter.status === 200, `公开故事列表返回 ${publicAfter.status}`);
  const publicAfterBody = JSON.parse(publicAfterText);
  assert(
    publicAfterBody.items.some((item) => item.id === storyDraft.id),
    '审核通过的故事没有出现在公开列表',
  );
  assert(!/"email"\s*:/.test(publicAfterText), '公开故事列表泄露 email');
  assert(!/centroidLat|centroidLon/.test(publicAfterText), '公开故事列表泄露经纬度');

  const publicDetail = await fetch(`${apiBase}/api/v1/stories/${storyDraft.id}`);
  assert(publicDetail.status === 200, `公开故事详情返回 ${publicDetail.status}`);
  assert((await publicDetail.json()).body === storyBody, '公开故事详情正文不正确');

  // ---- 共途邀请：作者开关 → 读者邀请 → 作者接受 → 唯一共途 ----
  const optInResponse = await fetch(
    `${apiBase}/api/v1/stories/${storyDraft.id}/invite-opt-in`,
    {
      method: 'PATCH',
      headers: { ...origin, cookie: loginSession.pair },
      body: JSON.stringify({ acceptsPassageInvites: true }),
    },
  );
  assert(optInResponse.status === 200, `开启邀请开关返回 ${optInResponse.status}`);
  assert(
    (await optInResponse.json()).acceptsPassageInvites === true,
    '开启后故事开关不是 true',
  );

  const adminInviteBlocked = await fetch(`${apiBase}/api/v1/invitations`, {
    method: 'POST',
    headers: { ...origin, cookie: adminSession.pair },
    body: JSON.stringify({ storyId: storyDraft.id, topic: '管理员不得发起共途' }),
  });
  assert(
    adminInviteBlocked.status === 401,
    `管理员凭据发起共途邀请应返回 401，实际 ${adminInviteBlocked.status}`,
  );

  const invitationResponse = await fetch(`${apiBase}/api/v1/invitations`, {
    method: 'POST',
    headers: { ...origin, cookie: roleTargetSession.pair },
    body: JSON.stringify({ storyId: storyDraft.id, topic: '冒烟共途邀请' }),
  });
  const invitationText = await invitationResponse.text();
  assert(invitationResponse.status === 201, `创建邀请返回 ${invitationResponse.status}`);
  assert(!/"email"\s*:/.test(invitationText), '邀请响应泄露 email');
  assert(!/"body"\s*:/.test(invitationText), '邀请响应泄露正文');
  assert(!/authorId|centroidLat|centroidLon/.test(invitationText), '邀请响应泄露作者 ID 或坐标');
  const invitation = JSON.parse(invitationText);
  assert(invitation.state === 'PENDING', '邀请创建后不是 PENDING');

  const authorInvitationList = await fetch(`${apiBase}/api/v1/invitations`, {
    headers: { cookie: loginSession.pair },
  });
  const authorInvitationListBody = await authorInvitationList.json();
  assert(
    authorInvitationListBody.incoming.some((item) => item.id === invitation.id),
    '作者看不到收到的邀请',
  );

  const acceptedInvitation = await fetch(
    `${apiBase}/api/v1/invitations/${invitation.id}/accept`,
    { method: 'POST', headers: { ...origin, cookie: loginSession.pair } },
  );
  const acceptedInvitationText = await acceptedInvitation.text();
  assert(acceptedInvitation.status === 200, `接受邀请返回 ${acceptedInvitation.status}`);
  assert(!/"email"\s*:/.test(acceptedInvitationText), '接受邀请响应泄露 email');
  const acceptedPassage = JSON.parse(acceptedInvitationText);
  assert(acceptedPassage.topic === '冒烟共途邀请', '接受邀请后共途主题不正确');
  assert(acceptedPassage.progressStatus === 'ACTIVE', '接受邀请后共途不是 ACTIVE');

  const repeatAccept = await fetch(
    `${apiBase}/api/v1/invitations/${invitation.id}/accept`,
    { method: 'POST', headers: { ...origin, cookie: loginSession.pair } },
  );
  assert(repeatAccept.status === 200, `重复接受返回 ${repeatAccept.status}`);
  assert(
    (await repeatAccept.json()).id === acceptedPassage.id,
    '重复接受没有返回同一段共途',
  );
  pass('共途邀请：作者开关、读者邀请、接受创建唯一共途、重复接受幂等，响应无 email/正文/作者 ID');

  const mapAfter = await fetch(`${apiBase}/api/v1/discovery/cities`);
  const mapAfterText = await mapAfter.text();
  assert(mapAfter.status === 200, `地图城市入口返回 ${mapAfter.status}`);
  const mapAfterBody = JSON.parse(mapAfterText);
  const mapEntry = mapAfterBody.items.find((item) => item.city.id === cityId);
  assert(mapEntry, '审核通过的故事没有让城市出现在地图入口');
  assert(
    mapEntry.publicStoryCount === publicAfterBody.items.length,
    `地图数量 ${mapEntry.publicStoryCount} 与故事站 ${publicAfterBody.items.length} 不一致`,
  );
  assert(!/"email"\s*:/.test(mapAfterText), '地图入口泄露 email');
  assert(!/centroidLat|centroidLon/.test(mapAfterText), '地图入口泄露经纬度');
  assert(!/authorId/.test(mapAfterText), '地图入口泄露作者 ID');
  pass('世界记忆地图：城市入口与故事站同一数据源，响应无邮箱/坐标/作者 ID');

  const withdraw = await fetch(`${apiBase}/api/v1/stories/${storyDraft.id}/withdraw`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
  });
  assert(withdraw.status === 200, `撤回故事返回 ${withdraw.status}`);
  const publicGone = await fetch(`${apiBase}/api/v1/stories/${storyDraft.id}`);
  assert(publicGone.status === 404, `撤回后公开详情仍可读（${publicGone.status}）`);

  const mapGone = await fetch(`${apiBase}/api/v1/discovery/cities`);
  const mapGoneBody = await mapGone.json();
  assert(
    !mapGoneBody.items.some((item) => item.city.id === cityId),
    '撤回后城市仍出现在地图入口',
  );
  pass('城市故事：草稿→审核→公开→撤回，地图与故事站同时消失');

  // ---- 公开故事举报：驳回/下架、权限与响应字段 ----
  const reportStoryTitle = `冒烟举报故事 ${Date.now()}`;
  const reportStoryCreate = await fetch(`${apiBase}/api/v1/stories`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
    body: JSON.stringify({
      cityId,
      title: reportStoryTitle,
      body: storyBody,
      topicTags: ['举报'],
    }),
  });
  assert(reportStoryCreate.status === 201, `创建举报故事返回 ${reportStoryCreate.status}`);
  const reportStory = await reportStoryCreate.json();
  await fetch(`${apiBase}/api/v1/stories/${reportStory.id}/submit`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
  });
  const reportStoryApprove = await fetch(
    `${apiBase}/api/v1/moderation/stories/${reportStory.id}/decision`,
    {
      method: 'POST',
      headers: { ...origin, cookie: adminSession.pair },
      body: JSON.stringify({ action: 'APPROVE' }),
    },
  );
  assert(reportStoryApprove.status === 200, `举报故事审核返回 ${reportStoryApprove.status}`);

  const anonymousReport = await fetch(`${apiBase}/api/v1/safety/reports`, {
    method: 'POST',
    headers: origin,
    body: JSON.stringify({
      targetType: 'STORY',
      targetId: reportStory.id,
      reason: 'HARASSMENT',
    }),
  });
  assert(anonymousReport.status === 401, `匿名举报返回 ${anonymousReport.status}`);

  const firstReport = await fetch(`${apiBase}/api/v1/safety/reports`, {
    method: 'POST',
    headers: { ...origin, cookie: recipientSession.pair },
    body: JSON.stringify({
      targetType: 'STORY',
      targetId: reportStory.id,
      reason: 'HARASSMENT',
      details: '冒烟举报说明',
    }),
  });
  const firstReportText = await firstReport.text();
  assert(firstReport.status === 201, `创建举报返回 ${firstReport.status}`);
  assert(!/"email"\s*:/.test(firstReportText), '举报创建响应泄露 email');
  const firstReportBody = JSON.parse(firstReportText);
  assert(firstReportBody.status === 'OPEN', '举报创建后不是 OPEN');

  const duplicateReport = await fetch(`${apiBase}/api/v1/safety/reports`, {
    method: 'POST',
    headers: { ...origin, cookie: recipientSession.pair },
    body: JSON.stringify({
      targetType: 'STORY',
      targetId: reportStory.id,
      reason: 'HARASSMENT',
    }),
  });
  assert(duplicateReport.status === 409, `重复举报返回 ${duplicateReport.status}`);

  const normalReportQueue = await fetch(`${apiBase}/api/v1/moderation/reports`, {
    headers: { cookie: loginSession.pair },
  });
  assert(normalReportQueue.status === 401, `普通用户凭据访问举报队列应返回 401，实际 ${normalReportQueue.status}`);

  const reportQueue = await fetch(`${apiBase}/api/v1/moderation/reports`, {
    headers: { cookie: adminSession.pair },
  });
  const reportQueueText = await reportQueue.text();
  assert(reportQueue.status === 200, `管理员举报队列返回 ${reportQueue.status}`);
  assert(
    !/"email"\s*:|authorId|centroidLat|centroidLon|password|session/i.test(reportQueueText),
    '举报队列泄露隐私字段',
  );
  const reportQueueBody = JSON.parse(reportQueueText);
  const reportItem = reportQueueBody.items.find((item) => item.id === firstReportBody.id);
  assert(reportItem, '举报队列缺少新建举报');
  assert(reportItem.target.story?.body === storyBody, '举报队列缺少公开故事正文');

  const dismissReport = await fetch(
    `${apiBase}/api/v1/moderation/reports/${firstReportBody.id}/decision`,
    {
      method: 'POST',
      headers: { ...origin, cookie: adminSession.pair },
      body: JSON.stringify({ action: 'DISMISS' }),
    },
  );
  assert(dismissReport.status === 200, `驳回举报返回 ${dismissReport.status}`);
  assert((await dismissReport.json()).status === 'DISMISSED', '驳回后举报状态不正确');
  const storyAfterDismiss = await fetch(`${apiBase}/api/v1/stories/${reportStory.id}`);
  assert(storyAfterDismiss.status === 200, '驳回举报后故事不应被下架');

  const secondReport = await fetch(`${apiBase}/api/v1/safety/reports`, {
    method: 'POST',
    headers: { ...origin, cookie: recipientSession.pair },
    body: JSON.stringify({
      targetType: 'STORY',
      targetId: reportStory.id,
      reason: 'PRIVACY',
    }),
  });
  assert(secondReport.status === 201, `再次举报返回 ${secondReport.status}`);
  const secondReportBody = await secondReport.json();

  const removeReport = await fetch(
    `${apiBase}/api/v1/moderation/reports/${secondReportBody.id}/decision`,
    {
      method: 'POST',
      headers: { ...origin, cookie: adminSession.pair },
      body: JSON.stringify({ action: 'REMOVE_STORY' }),
    },
  );
  assert(removeReport.status === 200, `下架举报返回 ${removeReport.status}`);
  assert((await removeReport.json()).status === 'ACTIONED', '下架后举报状态不正确');

  const reportStoryGone = await fetch(`${apiBase}/api/v1/stories/${reportStory.id}`);
  assert(reportStoryGone.status === 404, '举报下架后故事仍公开');
  const mapAfterReport = await fetch(`${apiBase}/api/v1/discovery/cities`);
  const mapAfterReportBody = await mapAfterReport.json();
  assert(
    !mapAfterReportBody.items.some((item) => item.city.id === cityId),
    '举报下架后城市仍出现在地图入口',
  );

  const repeatReportDecision = await fetch(
    `${apiBase}/api/v1/moderation/reports/${secondReportBody.id}/decision`,
    {
      method: 'POST',
      headers: { ...origin, cookie: adminSession.pair },
      body: JSON.stringify({ action: 'DISMISS' }),
    },
  );
  assert(repeatReportDecision.status === 409, `重复裁决返回 ${repeatReportDecision.status}`);
  pass('公开故事举报：401/409/403、队列无隐私字段、驳回与下架同步生效');

  // ---- 私人明信片举报：收件人 → 证据 300 字 → RESTRICT → 通知被举报人 ----
  const senderSelfReport = await fetch(`${apiBase}/api/v1/safety/reports`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
    body: JSON.stringify({ targetType: 'POSTCARD', targetId: postcardId, reason: 'OTHER' }),
  });
  assert(senderSelfReport.status === 404, `发件人举报自己的信返回 ${senderSelfReport.status}`);

  const privateReport = await fetch(`${apiBase}/api/v1/safety/reports`, {
    method: 'POST',
    headers: { ...origin, cookie: recipientSession.pair },
    body: JSON.stringify({
      targetType: 'POSTCARD',
      targetId: postcardId,
      reason: 'HARASSMENT',
    }),
  });
  assert(privateReport.status === 201, `私人明信片举报返回 ${privateReport.status}`);
  const privateReportBody = await privateReport.json();

  const privateQueue = await fetch(`${apiBase}/api/v1/moderation/reports?status=OPEN`, {
    headers: { cookie: adminSession.pair },
  });
  const privateQueueText = await privateQueue.text();
  assert(privateQueue.status === 200, `ADMIN 举报队列返回 ${privateQueue.status}`);
  assert(
    !privateQueueText.includes('这是一封冒烟测试明信片'),
    '私人举报队列泄露正文',
  );
  assert(!/"email"\s*:|@example\.test/.test(privateQueueText), '私人举报队列泄露 email');
  const privateItem = JSON.parse(privateQueueText).items.find(
    (item) => item.id === privateReportBody.id,
  );
  assert(privateItem, '私人举报没有进入队列');
  assert(privateItem.target.type === 'POSTCARD', '私人举报目标类型不正确');
  assert(privateItem.target.postcard?.status === 'DELIVERED', '私人举报目标状态不正确');

  const evidenceResponse = await fetch(
    `${apiBase}/api/v1/moderation/reports/${privateReportBody.id}/evidence`,
    { headers: { cookie: adminSession.pair } },
  );
  const evidenceText = await evidenceResponse.text();
  assert(evidenceResponse.status === 200, `读取证据返回 ${evidenceResponse.status}`);
  const evidenceBody = JSON.parse(evidenceText);
  assert(
    evidenceBody.excerpt.includes('冒烟测试明信片'),
    '证据缺少正文片段',
  );
  assert(
    Array.from(evidenceBody.excerpt).length <= 300,
    '证据片段超过 300 字',
  );
  assert(evidenceBody.viewCount === 1, `证据查看次数不正确：${evidenceBody.viewCount}`);
  assert(!/@example\.test|"senderId"\s*:/.test(evidenceText), '证据响应泄露 email 或发件人 ID');

  const restrictPostcard = await fetch(
    `${apiBase}/api/v1/moderation/reports/${privateReportBody.id}/decision`,
    {
      method: 'POST',
      headers: { ...origin, cookie: adminSession.pair },
      body: JSON.stringify({ action: 'RESTRICT_POSTCARD' }),
    },
  );
  assert(restrictPostcard.status === 200, `限制明信片返回 ${restrictPostcard.status}`);
  const restrictBody = await restrictPostcard.json();
  assert(restrictBody.status === 'ACTIONED', '限制后举报状态不正确');
  assert(restrictBody.resolution === 'RESTRICT_POSTCARD', '限制后裁决动作不正确');

  const senderReadRestricted = await fetch(`${apiBase}/api/v1/postcards/${postcardId}`, {
    headers: { cookie: loginSession.pair },
  });
  const senderReadBody = await senderReadRestricted.json();
  assert(senderReadBody.status === 'RESTRICTED', '处置后发件人仍看到原状态');
  assert(senderReadBody.body === null, '处置后发件人仍能读到正文');

  const receiverReadRestricted = await fetch(`${apiBase}/api/v1/postcards/${postcardId}`, {
    headers: { cookie: recipientSession.pair },
  });
  assert((await receiverReadRestricted.json()).body === null, '处置后收件人仍能读到正文');

  const restrictedNotice = await fetch(`${apiBase}/api/v1/notifications?limit=20`, {
    headers: { cookie: loginSession.pair },
  });
  const restrictedNoticeText = await restrictedNotice.text();
  assert(
    restrictedNoticeText.includes('POSTCARD_RESTRICTED'),
    '被举报人没有收到安全处置通知',
  );
  // PASS3-04A 防侧信道：受限通知脱敏（SYSTEM + 随机 UUID），不含明信片 ID。
  const restrictedNoticeBody = JSON.parse(restrictedNoticeText);
  const restrictedItem = restrictedNoticeBody.items.find(
    (item) => item.kind === 'POSTCARD_RESTRICTED',
  );
  assert(restrictedItem, '受限通知缺失');
  assert(restrictedItem.target.type === 'SYSTEM', '受限通知目标类型必须是 SYSTEM');
  assert(restrictedItem.target.id !== postcardId, '受限通知泄露明信片 ID');
  assert(!restrictedNoticeText.includes(postcardId), '受限通知响应泄露明信片 ID');
  assert(
    !/"email"\s*:|"senderId"\s*:|@example\.test/.test(restrictedNoticeText),
    '安全处置通知泄露隐私字段',
  );
  const reporterNotice = await fetch(`${apiBase}/api/v1/notifications?limit=20`, {
    headers: { cookie: recipientSession.pair },
  });
  const reporterNoticeText = await reporterNotice.text();
  assert(
    !reporterNoticeText.includes('POSTCARD_RESTRICTED'),
    '举报人不应收到处置通知',
  );
  assert(
    reporterNoticeText.includes('REPORT_RESOLVED'),
    '举报人应收到裁决结果通知',
  );
  pass('私人举报：仅收件人可举报、证据 300 字、处置后正文不可读、脱敏通知发件人并回传举报人');

  // ---- 共途：停泊、归档与进行中列表 ----
  const passageTopic = `冒烟共途 ${Date.now()}`;
  const passageSeed = spawnSync(
    'node',
    [
      'scripts/seed-passage.mjs',
      '--email-a',
      email,
      '--email-b',
      demoRecipientEmail,
      '--topic',
      passageTopic,
    ],
    { cwd: apiRoot, env, stdio: 'inherit' },
  );
  assert(passageSeed.status === 0, '共途 seed 脚本失败');

  const anonymousPassages = await fetch(`${apiBase}/api/v1/passages`);
  assert(anonymousPassages.status === 401, `匿名共途列表返回 ${anonymousPassages.status}`);

  const passageList = await fetch(`${apiBase}/api/v1/passages`, {
    headers: { cookie: loginSession.pair },
  });
  assert(passageList.status === 200, `共途列表返回 ${passageList.status}`);
  const passageListText = await passageList.text();
  const passageListBody = JSON.parse(passageListText);
  const seededPassage = passageListBody.items.find((item) => item.topic === passageTopic);
  assert(seededPassage, '共途列表缺少 seed 数据');
  assert(seededPassage.permissions.canSend === true, '双方 ALLOW 时 canSend 应为 true');
  assert(!/"email"\s*:/.test(passageListText), '共途列表泄露 email');
  assert(!/centroidLat|centroidLon|receptionMode/.test(passageListText), '共途列表泄露坐标或接信状态');

  // 回信用独立的 ONE_OFF 共途，避免自动完成后影响前面的停泊/归档检查。
  const replyPassageTopic = `冒烟回信共途 ${Date.now()}`;
  const replyPassageSeed = spawnSync(
    'node',
    [
      'scripts/seed-passage.mjs',
      '--email-a',
      email,
      '--email-b',
      demoRecipientEmail,
      '--topic',
      replyPassageTopic,
    ],
    { cwd: apiRoot, env, stdio: 'inherit' },
  );
  assert(replyPassageSeed.status === 0, '回信共途 seed 脚本失败');
  const replyPassageList = await fetch(`${apiBase}/api/v1/passages`, {
    headers: { cookie: loginSession.pair },
  });
  const replyPassage = (await replyPassageList.json()).items.find(
    (item) => item.topic === replyPassageTopic,
  );
  assert(replyPassage, '回信共途未出现在列表');

  // ---- 回信：共途引用、收件人解析、送达与重复回信 ----
  const replyOriginalDraftResponse = await fetch(`${apiBase}/api/v1/postcards/drafts`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
    body: JSON.stringify({ body: '冒烟回信的原信。', passageId: replyPassage.id }),
  });
  assert(
    replyOriginalDraftResponse.status === 201,
    `回信原信草稿返回 ${replyOriginalDraftResponse.status}`,
  );
  const replyOriginalDraft = await replyOriginalDraftResponse.json();

  const replyOriginalSendResponse = await fetch(
    `${apiBase}/api/v1/postcards/drafts/${replyOriginalDraft.id}/send`,
    {
      method: 'POST',
      headers: {
        ...origin,
        cookie: loginSession.pair,
        'Idempotency-Key': `smoke-reply-original-${Date.now()}`,
      },
    },
  );
  assert(
    replyOriginalSendResponse.status === 201,
    `回信原信寄出返回 ${replyOriginalSendResponse.status}`,
  );
  const replyOriginal = await replyOriginalSendResponse.json();

  const advanceReplyOriginal = spawnSync(
    'node',
    ['scripts/test-advance-postcard.mjs', replyOriginal.postcardId],
    { cwd: apiRoot, env, stdio: 'inherit' },
  );
  assert(advanceReplyOriginal.status === 0, '回信原信推进送达失败');

  const originalDetailForReceiver = await fetch(
    `${apiBase}/api/v1/postcards/${replyOriginal.postcardId}`,
    { headers: { cookie: recipientSession.pair } },
  );
  const originalDetailForReceiverBody = await originalDetailForReceiver.json();
  assert(
    originalDetailForReceiver.status === 200,
    `原信收件人详情返回 ${originalDetailForReceiver.status}`,
  );
  assert(originalDetailForReceiverBody.canReply === true, '收件人看不到回信资格');

  const replyDraftResponse = await fetch(`${apiBase}/api/v1/postcards/drafts`, {
    method: 'POST',
    headers: { ...origin, cookie: recipientSession.pair },
    body: JSON.stringify({
      body: '冒烟回信正文。',
      replyToPostcardId: replyOriginal.postcardId,
    }),
  });
  assert(replyDraftResponse.status === 201, `回信草稿返回 ${replyDraftResponse.status}`);
  const replyDraft = await replyDraftResponse.json();
  assert(replyDraft.replyToPostcardId === replyOriginal.postcardId, '回信草稿未保存引用');
  assert(replyDraft.recipient?.id === loginBody.id, '回信收件人没有解析为原信寄件人');
  assert(!/"email"\s*:/.test(JSON.stringify(replyDraft)), '回信草稿泄露 email');

  const replySendResponse = await fetch(
    `${apiBase}/api/v1/postcards/drafts/${replyDraft.id}/send`,
    {
      method: 'POST',
      headers: {
        ...origin,
        cookie: recipientSession.pair,
        'Idempotency-Key': `smoke-reply-${Date.now()}`,
      },
    },
  );
  assert(replySendResponse.status === 201, `回信寄出返回 ${replySendResponse.status}`);
  const replySend = await replySendResponse.json();

  const duplicateReply = await fetch(`${apiBase}/api/v1/postcards/drafts`, {
    method: 'POST',
    headers: { ...origin, cookie: recipientSession.pair },
    body: JSON.stringify({ body: '第二次回信。', replyToPostcardId: replyOriginal.postcardId }),
  });
  assert(duplicateReply.status === 409, `重复回信返回 ${duplicateReply.status}`);
  assert(
    (await duplicateReply.json()).code === 'POSTCARD_ALREADY_REPLIED',
    '重复回信错误码不正确',
  );

  const advanceReply = spawnSync(
    'node',
    ['scripts/test-advance-postcard.mjs', replySend.postcardId],
    { cwd: apiRoot, env, stdio: 'inherit' },
  );
  assert(advanceReply.status === 0, '回信推进送达失败');

  const replyDetailForSender = await fetch(
    `${apiBase}/api/v1/postcards/${replySend.postcardId}`,
    { headers: { cookie: loginSession.pair } },
  );
  const replyDetailForSenderBody = await replyDetailForSender.json();
  assert(
    replyDetailForSender.status === 200,
    `回信送达后原寄件人详情返回 ${replyDetailForSender.status}`,
  );
  assert(replyDetailForSenderBody.body === '冒烟回信正文。', '回信送达后原寄件人读不到正文');
  pass('回信：共途引用、收件人解析、送达、重复回信 409 与响应无 email');

  // ---- 双城日记：自动生成、列表无正文、详情双页 ----
  const diaryListResponse = await fetch(`${apiBase}/api/v1/memories/diaries`, {
    headers: { cookie: loginSession.pair },
  });
  const diaryListText = await diaryListResponse.text();
  assert(diaryListResponse.status === 200, `双城日记列表返回 ${diaryListResponse.status}`);
  assert(!diaryListText.includes('"body"'), '双城日记列表泄露正文');
  assert(!/"email"\s*:/.test(diaryListText), '双城日记列表泄露 email');
  const diaryItems = JSON.parse(diaryListText).items;
  assert(diaryItems.length === 1, `双城日记应恰好一页，实际 ${diaryItems.length}`);
  const diaryId = diaryItems[0].id;

  const diaryDetailResponse = await fetch(`${apiBase}/api/v1/memories/diaries/${diaryId}`, {
    headers: { cookie: loginSession.pair },
  });
  const diaryDetail = await diaryDetailResponse.json();
  assert(diaryDetailResponse.status === 200, `双城日记详情返回 ${diaryDetailResponse.status}`);
  assert(diaryDetail.left.body === '冒烟回信的原信。', '双城日记左页正文不正确');
  assert(diaryDetail.right.body === '冒烟回信正文。', '双城日记右页正文不正确');

  const diaryForReplySender = await fetch(
    `${apiBase}/api/v1/memories/diaries/${diaryId}`,
    { headers: { cookie: recipientSession.pair } },
  );
  assert(
    diaryForReplySender.status === 200,
    `回信方读取双城日记返回 ${diaryForReplySender.status}`,
  );
  pass('双城日记：自动生成、列表无正文、详情双页与双方可读');

  const pauseResponse = await fetch(`${apiBase}/api/v1/passages/${seededPassage.id}/pause`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
  });
  assert(pauseResponse.status === 200, `停泊返回 ${pauseResponse.status}`);
  const pausedBody = await pauseResponse.json();
  assert(pausedBody.me.consentState === 'PAUSED', '停泊后本人意愿不是 PAUSED');
  assert(pausedBody.permissions.canSend === false, '停泊后 canSend 仍为 true');

  const passageDraftResponse = await fetch(`${apiBase}/api/v1/postcards/drafts`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
    body: JSON.stringify({ body: '停泊后不该寄出。', passageId: seededPassage.id }),
  });
  assert(passageDraftResponse.status === 201, `共途草稿返回 ${passageDraftResponse.status}`);
  const passageDraft = await passageDraftResponse.json();
  assert(passageDraft.passageId === seededPassage.id, '草稿未保存 passageId');

  const blockedPassageSend = await fetch(
    `${apiBase}/api/v1/postcards/drafts/${passageDraft.id}/send`,
    {
      method: 'POST',
      headers: {
        ...origin,
        cookie: loginSession.pair,
        'Idempotency-Key': `smoke-passage-${Date.now()}`,
      },
    },
  );
  assert(blockedPassageSend.status === 409, `停泊后共途发信返回 ${blockedPassageSend.status}`);
  assert(
    (await blockedPassageSend.json()).code === 'PASSAGE_STATE_CONFLICT',
    '停泊后共途发信错误码不正确',
  );

  const archiveResponse = await fetch(`${apiBase}/api/v1/passages/${seededPassage.id}/archive`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
  });
  assert(archiveResponse.status === 200, `个人收纳返回 ${archiveResponse.status}`);
  const archivedBody = await archiveResponse.json();
  assert(archivedBody.progressStatus === 'ACTIVE', '个人收纳不应改变经历进度');
  assert(archivedBody.me?.archivedAt !== null, '个人收纳未写入 me.archivedAt');

  const unarchiveResponse = await fetch(`${apiBase}/api/v1/passages/${seededPassage.id}/archive`, {
    method: 'DELETE',
    headers: { ...origin, cookie: loginSession.pair },
  });
  assert(unarchiveResponse.status === 200, `取消收纳返回 ${unarchiveResponse.status}`);
  assert((await unarchiveResponse.json()).me?.archivedAt === null, '取消收纳未清空 me.archivedAt');

  const endResponse = await fetch(`${apiBase}/api/v1/passages/${seededPassage.id}/end`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
  });
  assert(endResponse.status === 200, `提前结束返回 ${endResponse.status}`);
  const endedBody = await endResponse.json();
  assert(endedBody.progressStatus === 'ENDED', '提前结束后进度不是 ENDED');
  assert(endedBody.endedAt !== null && endedBody.completedAt === null, '提前结束时间或完成时间不合法');

  const activePassages = await fetch(`${apiBase}/api/v1/passages?status=ACTIVE`, {
    headers: { cookie: loginSession.pair },
  });
  const activeBody = await activePassages.json();
  assert(
    !activeBody.items.some((item) => item.id === seededPassage.id),
    '提前结束后的共途仍出现在进行中列表',
  );
  pass('共途：停泊阻断 canSend，个人收纳可逆且不改进度，提前结束退出进行中列表，响应无邮箱/坐标');

  // ---- 信友：完成共途后的双向同意、邮局收件人与撤销 ----
  // 使用不在演示白名单中的第三个账号，才能区分“信友来源”与“白名单来源”。
  const penpalEmail = `smoke.penpal.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@example.test`;
  const penpalRegistration = await fetch(`${apiBase}/api/v1/auth/register`, {
    method: 'POST',
    headers: origin,
    body: JSON.stringify({
      email: penpalEmail,
      password,
      nickname: '信友冒烟',
      adultConfirmed: true,
    }),
  });
  assert(penpalRegistration.status === 201, `信友账号注册返回 ${penpalRegistration.status}`);
  const penpalAccount = await penpalRegistration.json();
  const penpalSession = sessionCookieFrom(penpalRegistration);
  const penpalProfile = await fetch(`${apiBase}/api/v1/profile/me`, {
    method: 'PATCH',
    headers: { ...origin, cookie: penpalSession.pair },
    body: JSON.stringify({ cityId: recipientCityId, receptionMode: 'OPEN' }),
  });
  assert(penpalProfile.status === 200, `信友资料更新返回 ${penpalProfile.status}`);

  const penpalTopic = `冒烟信友 ${Date.now()}`;
  const penpalSeed = spawnSync(
    'node',
    [
      'scripts/seed-passage.mjs',
      '--email-a',
      email,
      '--email-b',
      penpalEmail,
      '--topic',
      penpalTopic,
      '--completed',
    ],
    { cwd: apiRoot, env, stdio: 'inherit' },
  );
  assert(penpalSeed.status === 0, '信友共途 seed 脚本失败');

  const penpalPassageList = await fetch(`${apiBase}/api/v1/passages`, {
    headers: { cookie: loginSession.pair },
  });
  const penpalPassage = (await penpalPassageList.json()).items.find(
    (item) => item.topic === penpalTopic,
  );
  assert(penpalPassage, '信友共途未出现在列表');
  assert(penpalPassage.progressStatus === 'COMPLETED', '信友共途不是 COMPLETED');

  const oneOffCompleteEndpoint = await fetch(
    `${apiBase}/api/v1/passages/${penpalPassage.id}/complete`,
    { method: 'POST', headers: { ...origin, cookie: loginSession.pair } },
  );
  assert(
    oneOffCompleteEndpoint.status === 409,
    `ONE_OFF 手动完成应返回 409（实际 ${oneOffCompleteEndpoint.status}）`,
  );

  const anonymousPenpals = await fetch(`${apiBase}/api/v1/penpals`);
  assert(anonymousPenpals.status === 401, `匿名信友列表返回 ${anonymousPenpals.status}`);

  const aConsent = await fetch(`${apiBase}/api/v1/penpals/consent`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
    body: JSON.stringify({ counterpartId: penpalAccount.id }),
  });
  assert(aConsent.status === 200, `A 同意信友返回 ${aConsent.status}`);
  assert((await aConsent.json()).state === 'ONE_SIDED', '单方同意不应成为 ACTIVE');

  const bConsent = await fetch(`${apiBase}/api/v1/penpals/consent`, {
    method: 'POST',
    headers: { ...origin, cookie: penpalSession.pair },
    body: JSON.stringify({ counterpartId: loginBody.id }),
  });
  assert(bConsent.status === 200, `B 同意信友返回 ${bConsent.status}`);
  assert((await bConsent.json()).state === 'ACTIVE', '双方同意后未成为 ACTIVE');

  const penpalList = await fetch(`${apiBase}/api/v1/penpals`, {
    headers: { cookie: loginSession.pair },
  });
  const penpalListText = await penpalList.text();
  const penpalListBody = JSON.parse(penpalListText);
  assert(
    penpalListBody.active.some((item) => item.counterpart.id === penpalAccount.id),
    '双方同意后信友未出现在 active 列表',
  );
  assert(
    !/"email"\s*:|receptionMode|consentedAt|revokedAt/.test(penpalListText),
    '信友列表泄露 email、接信状态或同意时间',
  );

  const penpalRecipients = await fetch(`${apiBase}/api/v1/postcards/recipients`, {
    headers: { cookie: loginSession.pair },
  });
  const penpalRecipientsBody = await penpalRecipients.json();
  assert(
    penpalRecipientsBody.some((item) => item.id === penpalAccount.id),
    '有效信友未进入收件人列表',
  );
  assert(
    penpalRecipientsBody.some((item) => item.id === recipientBody.id),
    '信友接入后演示白名单收件人丢失',
  );

  const revokePenpal = await fetch(
    `${apiBase}/api/v1/penpals/${penpalAccount.id}/consent`,
    { method: 'DELETE', headers: { ...origin, cookie: loginSession.pair } },
  );
  assert(revokePenpal.status === 204, `撤销信友返回 ${revokePenpal.status}`);

  const penpalAfterRevoke = await fetch(`${apiBase}/api/v1/penpals`, {
    headers: { cookie: loginSession.pair },
  });
  assert((await penpalAfterRevoke.json()).active.length === 0, '撤销后信友仍为 ACTIVE');

  const recipientsAfterPenpalRevoke = await fetch(
    `${apiBase}/api/v1/postcards/recipients`,
    { headers: { cookie: loginSession.pair } },
  );
  assert(
    !(await recipientsAfterPenpalRevoke.json()).some(
      (item) => item.id === penpalAccount.id,
    ),
    '撤销后信友仍出现在收件人列表',
  );
  pass('信友：双向同意→ACTIVE→收件人→撤销，响应无邮箱/接信状态/时间');

  // ---- 续程：已完成 → 新邀请 → 接受 → 新 Passage ID，旧共途不变 ----
  const continuationResponse = await fetch(
    `${apiBase}/api/v1/passages/${penpalPassage.id}/continue`,
    {
      method: 'POST',
      headers: { ...origin, cookie: loginSession.pair },
      body: JSON.stringify({ topic: '冒烟续程' }),
    },
  );
  const continuationText = await continuationResponse.text();
  assert(
    continuationResponse.status === 201,
    `创建续程邀请返回 ${continuationResponse.status}`,
  );
  assert(!/"email"\s*:/.test(continuationText), '续程邀请响应泄露 email');
  const continuation = JSON.parse(continuationText);
  assert(continuation.state === 'PENDING', '续程邀请创建后不是 PENDING');
  assert(continuation.story === null, '续程邀请不应带故事来源');
  assert(
    continuation.previousPassage?.id === penpalPassage.id,
    '续程邀请未指向上一程',
  );

  const acceptedContinuation = await fetch(
    `${apiBase}/api/v1/invitations/${continuation.id}/accept`,
    { method: 'POST', headers: { ...origin, cookie: penpalSession.pair } },
  );
  assert(
    acceptedContinuation.status === 200,
    `接受续程邀请返回 ${acceptedContinuation.status}`,
  );
  const nextPassage = await acceptedContinuation.json();
  assert(nextPassage.id !== penpalPassage.id, '续程没有创建新的 Passage ID');
  assert(nextPassage.topic === '冒烟续程', '续程主题不正确');
  assert(nextPassage.progressStatus === 'ACTIVE', '续程后新共途不是 ACTIVE');
  assert(
    nextPassage.previousPassage?.id === penpalPassage.id,
    '新共途未保存上一程引用',
  );
  assert(nextPassage.permissions.canSend === true, '续程后新共途不能发信');

  const oldPassageAfterContinuation = await fetch(
    `${apiBase}/api/v1/passages/${penpalPassage.id}`,
    { headers: { cookie: loginSession.pair } },
  );
  const oldPassageBody = await oldPassageAfterContinuation.json();
  assert(
    oldPassageBody.progressStatus === 'COMPLETED',
    '续程后旧共途状态被改写',
  );
  assert(oldPassageBody.previousPassage === null, '旧共途不应反向指向新共途');

  await fetch(`${apiBase}/api/v1/passages/${nextPassage.id}/end`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
  });
  pass('续程：已完成→新邀请→接受→新 Passage ID，旧共途状态与主题不变');

  // ---- PASS3-03A：有效信友直开新共途，可选承接已结束共途 ----
  const restorePenpal = await fetch(`${apiBase}/api/v1/penpals/consent`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
    body: JSON.stringify({ counterpartId: penpalAccount.id }),
  });
  assert(restorePenpal.status === 200, `恢复信友返回 ${restorePenpal.status}`);
  assert((await restorePenpal.json()).state === 'ACTIVE', '恢复后信友未回到 ACTIVE');

  const outsiderPenpalPassage = await fetch(
    `${apiBase}/api/v1/penpals/${penpalAccount.id}/passages`,
    {
      method: 'POST',
      headers: { ...origin, cookie: recipientSession.pair },
      body: JSON.stringify({ topic: '局外人不应成功' }),
    },
  );
  assert(
    outsiderPenpalPassage.status === 404,
    `非信友直开新共途返回 ${outsiderPenpalPassage.status}`,
  );

  const penpalPassageStart = await fetch(
    `${apiBase}/api/v1/penpals/${penpalAccount.id}/passages`,
    {
      method: 'POST',
      headers: { ...origin, cookie: loginSession.pair },
      body: JSON.stringify({ topic: '冒烟信友新共途', previousPassageId: nextPassage.id }),
    },
  );
  const penpalPassageStartText = await penpalPassageStart.text();
  assert(
    penpalPassageStart.status === 201,
    `信友直开新共途返回 ${penpalPassageStart.status}`,
  );
  assert(
    !/"email"\s*:|centroidLat|centroidLon|password|session/i.test(
      penpalPassageStartText,
    ),
    '信友直开新共途响应泄露隐私字段',
  );
  const penpalNewPassage = JSON.parse(penpalPassageStartText);
  assert(
    penpalNewPassage.id !== penpalPassage.id,
    '信友直开新共途没有创建新的 Passage ID',
  );
  assert(penpalNewPassage.progressStatus === 'ACTIVE', '信友新共途不是 ACTIVE');
  assert(
    penpalNewPassage.previousPassage?.id === nextPassage.id,
    '信友新共途未指向承接的已结束共途',
  );
  assert(penpalNewPassage.permissions.canSend === true, '信友新共途不能发信');

  await fetch(`${apiBase}/api/v1/passages/${penpalNewPassage.id}/end`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
  });
  pass('信友直开新共途：ACTIVE 信友→201 新 Passage ID，承接已结束共途，响应无隐私字段');

  // ---- 个人记忆：本人 CRUD、越权 404 与隐私字段 ----
  const anonymousMemories = await fetch(`${apiBase}/api/v1/memories/personal`);
  assert(anonymousMemories.status === 401, `匿名个人记忆列表返回 ${anonymousMemories.status}`);

  const memoryTitle = `冒烟记忆 ${Date.now()}`;
  const memoryCreate = await fetch(`${apiBase}/api/v1/memories/personal`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
    body: JSON.stringify({
      title: memoryTitle,
      body: '这是一段只属于本人的冒烟记忆。',
    }),
  });
  assert(memoryCreate.status === 201, `创建个人记忆返回 ${memoryCreate.status}`);
  const memoryBody = await memoryCreate.json();
  assert(memoryBody.title === memoryTitle, '个人记忆标题不正确');
  assert(!('ownerId' in memoryBody) && !('email' in memoryBody), '个人记忆响应泄露 ownerId/email');

  const memoryList = await fetch(`${apiBase}/api/v1/memories/personal`, {
    headers: { cookie: loginSession.pair },
  });
  const memoryListText = await memoryList.text();
  const memoryListBody = JSON.parse(memoryListText);
  assert(memoryList.status === 200, `个人记忆列表返回 ${memoryList.status}`);
  assert(
    memoryListBody.items.some((item) => item.id === memoryBody.id),
    '个人记忆列表缺少本人记录',
  );
  assert(!/"email"\s*:|ownerId/.test(memoryListText), '个人记忆列表泄露 email/ownerId');

  const memoryUpdate = await fetch(
    `${apiBase}/api/v1/memories/personal/${memoryBody.id}`,
    {
      method: 'PATCH',
      headers: { ...origin, cookie: loginSession.pair },
      body: JSON.stringify({ title: `${memoryTitle}（改）` }),
    },
  );
  assert(memoryUpdate.status === 200, `编辑个人记忆返回 ${memoryUpdate.status}`);
  assert((await memoryUpdate.json()).title.endsWith('（改）'), '个人记忆标题未更新');

  const memoryIntruder = await fetch(
    `${apiBase}/api/v1/memories/personal/${memoryBody.id}`,
    {
      method: 'PATCH',
      headers: { ...origin, cookie: recipientSession.pair },
      body: JSON.stringify({ title: '越权修改' }),
    },
  );
  assert(memoryIntruder.status === 404, `他人编辑个人记忆返回 ${memoryIntruder.status}`);

  const recipientMemories = await fetch(`${apiBase}/api/v1/memories/personal`, {
    headers: { cookie: recipientSession.pair },
  });
  assert(
    !(await recipientMemories.json()).items.some((item) => item.id === memoryBody.id),
    '他人列表出现本人的个人记忆',
  );

  const memoryDelete = await fetch(
    `${apiBase}/api/v1/memories/personal/${memoryBody.id}`,
    { method: 'DELETE', headers: { ...origin, cookie: loginSession.pair } },
  );
  assert(memoryDelete.status === 204, `删除个人记忆返回 ${memoryDelete.status}`);

  const memoryAfterDelete = await fetch(`${apiBase}/api/v1/memories/personal`, {
    headers: { cookie: loginSession.pair },
  });
  assert((await memoryAfterDelete.json()).items.length === 0, '删除后个人记忆仍存在');

  const memoryDeleteAgain = await fetch(
    `${apiBase}/api/v1/memories/personal/${memoryBody.id}`,
    { method: 'DELETE', headers: { ...origin, cookie: loginSession.pair } },
  );
  assert(memoryDeleteAgain.status === 404, `重复删除个人记忆返回 ${memoryDeleteAgain.status}`);
  pass('个人记忆：本人 CRUD、越权 404、响应无 email/ownerId');

  const wrongPassword = await fetch(`${apiBase}/api/v1/auth/login`, {
    method: 'POST',
    headers: origin,
    body: JSON.stringify({ email, password: 'wrong-fictional-passphrase' }),
  });
  const unknownAccount = await fetch(`${apiBase}/api/v1/auth/login`, {
    method: 'POST',
    headers: origin,
    body: JSON.stringify({ email: 'nobody@example.test', password: 'wrong-fictional-passphrase' }),
  });
  assert(wrongPassword.status === 401 && unknownAccount.status === 401, '错误凭据应返回 401');
  const wrongBody = await wrongPassword.json();
  const unknownBody = await unknownAccount.json();
  assert(wrongBody.code === 'AUTH_INVALID_CREDENTIALS', '错误凭据错误码不正确');
  assert(wrongBody.message === unknownBody.message, '错误密码与不存在账号的提示不一致');
  pass('错误密码与不存在账号返回一致的 401，不泄露账号存在性');

  const logout = await fetch(`${apiBase}/api/v1/auth/logout`, {
    method: 'POST',
    headers: { ...origin, cookie: loginSession.pair },
  });
  assert(logout.status === 204, `退出返回 ${logout.status}`);
  const replay = await fetch(`${apiBase}/api/v1/auth/me`, { headers: { cookie: loginSession.pair } });
  assert(replay.status === 401, `退出后旧 Cookie 仍可访问（${replay.status}）`);
  pass('退出 204，当前会话 Cookie 再访问 /auth/me 返回 401');

  const blockedOrigin = await fetch(`${apiBase}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
    body: JSON.stringify({ email, password }),
  });
  assert(blockedOrigin.status === 403, `跨站来源未被拒绝（${blockedOrigin.status}）`);
  pass('未知 Origin 的写请求返回 403');

  const missing = await fetch(`${apiBase}/api/v1/not-a-route`);
  assert(missing.status === 404, '未知路由未返回 404');
  const missingBody = await missing.json();
  assert(missingBody.code === 'NOT_FOUND' && missingBody.requestId, '未知路由错误体不符合契约');
  pass('未知路由返回统一 JSON 错误与 requestId');
}

let webServer;
try {
  await waitForHealth();
  pass('API 进程在 30 秒内就绪');

  await runHttpChecks();

  webServer = await startWebServer();
  const home = await fetch(`http://127.0.0.1:${WEB_PORT}/`);
  const homeHtml = await home.text();
  assert(home.status === 200 && homeHtml.includes('id="app"'), 'Web 产物首页不可用');
  const loginPage = await fetch(`http://127.0.0.1:${WEB_PORT}/auth/login`);
  assert(loginPage.status === 200, 'SPA 路由 /auth/login 不可用');
  const assetMatch = homeHtml.match(/src="(\/assets\/[^"]+\.js)"/);
  if (assetMatch?.[1]) {
    const asset = await fetch(`http://127.0.0.1:${WEB_PORT}${assetMatch[1]}`);
    assert(asset.status === 200, 'Web 主资源不可访问');
  }
  pass('Web 构建产物可访问，SPA 路由回退正常');
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
} finally {
  if (webServer) {
    await new Promise((done) => webServer.close(done));
  }
  apiProcess.kill('SIGTERM');
}

if (process.exitCode === 1) {
  process.stderr.write('[smoke] 冒烟失败\n');
} else {
  process.stdout.write(`[smoke] 全部通过（${results.length} 项）\n`);
}
