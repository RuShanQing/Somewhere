import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const apiRoot = resolve(root, 'apps/api');
const exporter = resolve(apiRoot, 'dist/tools/export-openapi.js');
const clientPath = resolve(root, 'packages/api-client/src/generated.ts');

interface OpenApiOperation {
  responses?: Record<
    string,
    { content?: Record<string, { schema?: { $ref?: string } }> }
  >;
  parameters?: Array<{
    name?: string;
    in?: string;
    schema?: { $ref?: string };
  }>;
}

interface OpenApiDocument {
  paths: Record<string, Record<string, unknown>>;
  components?: {
    schemas?: Record<string, unknown>;
    securitySchemes?: Record<string, unknown>;
  };
}

function responseSchemaName(
  document: OpenApiDocument,
  path: string,
  method: string,
  status: string,
): string | undefined {
  const operation = document.paths[path]?.[method] as OpenApiOperation | undefined;
  const ref = operation?.responses?.[status]?.content?.['application/json']?.schema?.$ref;
  return ref?.split('/').pop();
}

function fail(message: string): never {
  process.stderr.write(`[contract] FAIL: ${message}\n`);
  process.exit(1);
}

if (!existsSync(exporter)) {
  process.stdout.write('[contract] 未找到 API 编译产物，先构建\n');
  execFileSync('pnpm', ['--filter', '@somewhere/api', 'build'], { cwd: root, stdio: 'inherit' });
}

const workDir = mkdtempSync(join(tmpdir(), 'somewhere-contract-'));
const openapiPath = join(workDir, 'openapi.json');
const generatedPath = join(workDir, 'generated.ts');

try {
  process.env.DATABASE_URL ??= 'postgresql://contract:contract@127.0.0.1:5432/somewhere_contract_placeholder';
  execFileSync(process.execPath, [exporter, openapiPath], {
    cwd: apiRoot,
    stdio: 'inherit',
    env: process.env,
  });

  execFileSync('pnpm', ['exec', 'openapi-typescript', openapiPath, '--output', generatedPath], {
    cwd: root,
    stdio: 'inherit',
  });

  const document = JSON.parse(readFileSync(openapiPath, 'utf8')) as OpenApiDocument;
  const expectedPaths = [
    '/api/v1/auth/register',
    '/api/v1/auth/login',
    '/api/v1/auth/logout',
    '/api/v1/auth/me',
    '/api/v1/auth/password/change',
    '/api/v1/auth/password/forgot',
    '/api/v1/auth/password/reset',
    '/api/v1/auth/email/verification/send',
    '/api/v1/auth/email/verification/confirm',
    '/api/v1/cities',
    '/api/v1/taxonomy',
    '/api/v1/delivery/preview',
    '/api/v1/profile/me',
    '/api/v1/avatar/catalog',
    '/api/v1/encounters/daily',
    '/api/v1/encounters/invitations',
    '/api/v1/health',
    '/api/v1/post-office/summary',
    '/api/v1/postcards/recipients',
    '/api/v1/postcards/drafts',
    '/api/v1/postcards/drafts/{id}',
    '/api/v1/postcards/drafts/{id}/send',
    '/api/v1/postcards/transit',
    '/api/v1/postcards/inbox',
    '/api/v1/postcards/archive',
    '/api/v1/postcards/{id}',
    '/api/v1/stories',
    '/api/v1/stories/{id}',
    '/api/v1/stories/mine',
    '/api/v1/stories/mine/{id}',
    '/api/v1/stories/{id}/privacy-check',
    '/api/v1/stories/{id}/submit',
    '/api/v1/stories/{id}/withdraw',
    '/api/v1/discovery/cities',
    '/api/v1/literature',
    '/api/v1/literature/{workId}/similar',
    '/api/v1/literature/{workId}',
    '/api/v1/literature/issues/current',
    '/api/v1/literature/issues/recent',
    '/api/v1/literature/issues/calendar',
    '/api/v1/literature/issues/{date}',
    '/api/v1/passages',
    '/api/v1/passages/{id}',
    '/api/v1/passages/{id}/journey',
    '/api/v1/passages/{id}/timeline',
    '/api/v1/passages/{id}/lineage',
    '/api/v1/journeys',
    '/api/v1/passages/{id}/pause',
    '/api/v1/passages/{id}/resume',
    '/api/v1/passages/{id}/continue',
    '/api/v1/passages/{id}/complete',
    '/api/v1/passages/{id}/end',
    '/api/v1/passages/{id}/archive',
    '/api/v1/invitations',
    '/api/v1/invitations/{id}/accept',
    '/api/v1/invitations/{id}/decline',
    '/api/v1/invitations/{id}/cancel',
    '/api/v1/stories/{id}/invite-opt-in',
    '/api/v1/moderation/queue',
    '/api/v1/moderation/stories/published',
    '/api/v1/moderation/stories/{id}/decision',
    '/api/v1/moderation/reports',
    '/api/v1/moderation/reports/{id}/evidence',
    '/api/v1/moderation/reports/{id}/decision',
    '/api/v1/moderation/reports/batch-decision',
    '/api/v1/safety/reports',
    '/api/v1/safety/reports/mine',
    '/api/v1/safety/blocks',
    '/api/v1/safety/blocks/{userId}',
    '/api/v1/penpals',
    '/api/v1/penpals/consent',
    '/api/v1/penpals/{counterpartId}/consent',
    '/api/v1/penpals/{counterpartId}/passages',
    '/api/v1/memories/personal',
    '/api/v1/memories/personal/export',
    '/api/v1/memories/personal/{id}',
    '/api/v1/memories/diaries',
    '/api/v1/memories/diaries/{id}',
    '/api/v1/memories/notebooks/spaces',
    '/api/v1/memories/notebooks/candidates',
    '/api/v1/memories/notebooks/spaces/{id}',
    '/api/v1/memories/notebooks/spaces/{id}/end',
    '/api/v1/memories/notebooks/invitations',
    '/api/v1/memories/notebooks/invitations/{id}/accept',
    '/api/v1/memories/notebooks/invitations/{id}/cancel',
    '/api/v1/memories/notebooks/spaces/{spaceId}/volumes',
    '/api/v1/memories/notebooks/spaces/{spaceId}/volumes/{volumeId}',
    '/api/v1/memories/notebooks/spaces/{spaceId}/volumes/{volumeId}/export',
    '/api/v1/memories/notebooks/spaces/{spaceId}/volumes/{volumeId}/binding',
    '/api/v1/memories/notebooks/spaces/{spaceId}/volumes/{volumeId}/seal-confirmations',
    '/api/v1/memories/notebooks/spaces/{spaceId}/volumes/{volumeId}/chapters/{chapterId}',
    '/api/v1/memories/notebooks/spaces/{spaceId}/volumes/{volumeId}/entries',
    '/api/v1/memories/notebooks/spaces/{spaceId}/volumes/{volumeId}/entries/{entryId}',
    '/api/v1/memories/notebooks/spaces/{spaceId}/volumes/{volumeId}/entries/{entryId}/publish',
    '/api/v1/memories/notebooks/spaces/{spaceId}/volumes/{volumeId}/entries/{entryId}/withdraw',
    '/api/v1/memories/notebooks/spaces/{spaceId}/volumes/{volumeId}/entries/{entryId}/surprises',
    '/api/v1/memories/notebooks/spaces/{spaceId}/volumes/{volumeId}/surprises/{surpriseId}',
    '/api/v1/memories/notebooks/spaces/{spaceId}/volumes/{volumeId}/postcard-references',
    '/api/v1/memories/notebooks/spaces/{spaceId}/volumes/{volumeId}/postcard-candidates',
    '/api/v1/notifications',
    '/api/v1/notifications/unread-count',
    '/api/v1/notifications/{id}/dismiss',
    '/api/v1/admin/auth/login',
    '/api/v1/admin/auth/logout',
    '/api/v1/admin/auth/me',
    '/api/v1/admin/accounts',
    '/api/v1/admin/accounts/{id}',
    '/api/v1/admin/users',
    '/api/v1/admin/users/{id}/restrictions',
    '/api/v1/admin/restrictions/{id}/lift',
    '/api/v1/admin/literature',
    '/api/v1/admin/literature/{workId}/takedown',
    '/api/v1/admin/literature/{workId}/restore',
    '/api/v1/admin/audit/admin-accounts',
    '/api/v1/admin/audit/restrictions',
    '/api/v1/admin/audit/story-reviews',
    '/api/v1/admin/audit/evidence-access',
    '/api/v1/admin/audit/literature',
    '/api/v1/admin/audit/taxonomy',
    '/api/v1/admin/taxonomy',
    '/api/v1/admin/taxonomy/{id}',
    '/api/v1/admin/metrics/overview',
    '/api/v1/admin/metrics/delivery-distribution',
    '/api/v1/media/uploads/stream',
    '/api/v1/media/quota',
    '/api/v1/media/assets/{id}/bytes',
    '/api/v1/memories/notebooks/media/tickets',
  ];
  for (const path of expectedPaths) {
    if (!document.paths[path]) {
      fail(`OpenAPI 缺少路径 ${path}`);
    }
  }
  const expectedPathSet = new Set(expectedPaths);
  const unexpectedPaths = Object.keys(document.paths).filter((path) => !expectedPathSet.has(path));
  if (unexpectedPaths.length > 0) {
    fail(`OpenAPI 含未登记路径，请同步 check-contract.ts expectedPaths：${unexpectedPaths.join(', ')}`);
  }

  const registerSchema = responseSchemaName(document, '/api/v1/auth/register', 'post', '201');
  const loginSchema = responseSchemaName(document, '/api/v1/auth/login', 'post', '200');
  const meSchema = responseSchemaName(document, '/api/v1/auth/me', 'get', '200');

  if (registerSchema !== 'AuthSessionUserDto' || loginSchema !== 'AuthSessionUserDto') {
    fail(`注册/登录成功响应必须使用 AuthSessionUserDto，实际为 ${registerSchema} / ${loginSchema}`);
  }
  if (meSchema !== 'AuthUserDto') {
    fail(`/auth/me 成功响应必须使用 AuthUserDto，实际为 ${meSchema}`);
  }

  const changeSchema = responseSchemaName(document, '/api/v1/auth/password/change', 'post', '200');
  if (changeSchema !== 'AuthSessionUserDto') {
    fail(`修改密码成功响应必须使用 AuthSessionUserDto，实际为 ${changeSchema}`);
  }
  const forgotSchema = responseSchemaName(document, '/api/v1/auth/password/forgot', 'post', '202');
  const resetSchema = responseSchemaName(document, '/api/v1/auth/password/reset', 'post', '200');
  const verifySendSchema = responseSchemaName(
    document,
    '/api/v1/auth/email/verification/send',
    'post',
    '202',
  );
  const verifyConfirmSchema = responseSchemaName(
    document,
    '/api/v1/auth/email/verification/confirm',
    'post',
    '200',
  );
  if (
    forgotSchema !== 'AccountActionResponseDto' ||
    resetSchema !== 'AccountActionResponseDto' ||
    verifySendSchema !== 'AccountActionResponseDto'
  ) {
    fail('密码重置 / 邮箱核验发送必须使用脱敏一致的 AccountActionResponseDto');
  }
  if (verifyConfirmSchema !== 'EmailVerificationConfirmResponseDto') {
    fail('邮箱核验确认必须使用 EmailVerificationConfirmResponseDto');
  }
  const actionSchema = JSON.stringify(document.components?.schemas?.AccountActionResponseDto ?? {});
  if (!actionSchema.includes('"message"')) {
    fail('AccountActionResponseDto 必须只承载中性 message 文案');
  }
  if (/token|email|password/i.test(actionSchema)) {
    fail('AccountActionResponseDto 不能包含令牌、邮箱或密码字段');
  }

  const sessionUserSchema = JSON.stringify(document.components?.schemas?.AuthSessionUserDto ?? {});
  if (!sessionUserSchema.includes('"nickname"') || !sessionUserSchema.includes('"emailVerified"')) {
    fail('AuthSessionUserDto 响应契约缺少必要字段');
  }
  if (/"email"\s*:/.test(sessionUserSchema)) {
    fail('AuthSessionUserDto 不能包含 email');
  }
  if (/"role"\s*:/.test(sessionUserSchema)) {
    fail('C 端会话契约不能包含后台角色（四重物理隔离）');
  }

  const authUserSchema = JSON.stringify(document.components?.schemas?.AuthUserDto ?? {});
  if (!authUserSchema.includes('"nickname"') || !authUserSchema.includes('"emailVerified"')) {
    fail('AuthUserDto 响应契约缺少必要字段');
  }
  if (!/"email"\s*:/.test(authUserSchema)) {
    fail('AuthUserDto 必须包含本人 email');
  }
  if (/"role"\s*:/.test(authUserSchema)) {
    fail('AuthUserDto 不能包含后台角色（四重物理隔离）');
  }
  if (/password/i.test(`${sessionUserSchema}${authUserSchema}`)) {
    fail('认证响应契约不能包含任何密码字段');
  }

  const cookieScheme = JSON.stringify(document.components?.securitySchemes ?? {});
  if (!cookieScheme.includes('user_token') || !cookieScheme.includes('admin_token')) {
    fail('OpenAPI 必须同时声明 user_token 与 admin_token 两个互斥 Cookie 安全方案');
  }
  if (!cookieScheme.includes('"in":"cookie"')) {
    fail('OpenAPI 缺少会话 Cookie 安全方案');
  }

  // A-04 世界来信后台上下架只认 admin_token，绝不接受 C 端 user_token。
  for (const path of [
    '/api/v1/admin/literature',
    '/api/v1/admin/literature/{workId}/takedown',
    '/api/v1/admin/literature/{workId}/restore',
  ]) {
    const operations = JSON.stringify(document.paths[path] ?? {});
    if (!operations.includes('admin_token')) {
      fail(`${path} 必须声明 admin_token Cookie 安全方案`);
    }
    if (operations.includes('user_token')) {
      fail(`${path} 不得接受 C 端 user_token`);
    }
  }

  // A-05 六类只读审计检索：只认 admin_token；只有 GET，严禁任何写方法。
  for (const path of [
    '/api/v1/admin/audit/admin-accounts',
    '/api/v1/admin/audit/restrictions',
    '/api/v1/admin/audit/story-reviews',
    '/api/v1/admin/audit/evidence-access',
    '/api/v1/admin/audit/literature',
    '/api/v1/admin/audit/taxonomy',
  ]) {
    const pathItem = document.paths[path] ?? {};
    const operations = JSON.stringify(pathItem);
    if (!operations.includes('admin_token')) {
      fail(`${path} 必须声明 admin_token Cookie 安全方案`);
    }
    if (operations.includes('user_token')) {
      fail(`${path} 不得接受 C 端 user_token`);
    }
    for (const method of ['post', 'put', 'patch', 'delete']) {
      if ((pathItem as Record<string, unknown>)[method]) {
        fail(`${path} 严禁提供 ${method.toUpperCase()} 写接口`);
      }
    }
  }

  // A-05 隐私反推红线：取证查阅审计契约只允许脱敏字段。
  const evidenceAuditSchema = JSON.stringify(
    document.components?.schemas?.EvidenceAccessAuditItemDto ?? {},
  );
  for (const field of ['id', 'reportId', 'actorAdminId', 'action', 'createdAt']) {
    if (!evidenceAuditSchema.includes(`"${field}"`)) {
      fail(`EvidenceAccessAuditItemDto 缺少脱敏字段 ${field}`);
    }
  }
  if (/postcardId|reporterId|email|excerpt|metadata|evidenceId/i.test(evidenceAuditSchema)) {
    fail('EvidenceAccessAuditItemDto 绝不含 postcardId / reporterId / email / 摘要 / evidenceId');
  }
  const restrictionAuditSchema = JSON.stringify(
    document.components?.schemas?.RestrictionAuditItemDto ?? {},
  );
  if (/"email"/i.test(restrictionAuditSchema)) {
    fail('RestrictionAuditItemDto 不得包含邮箱字段');
  }
  for (const name of [
    'AdminAccountAuditItemDto',
    'StoryReviewAuditItemDto',
    'LiteratureAuditItemDto',
  ]) {
    const schema = JSON.stringify(document.components?.schemas?.[name] ?? {});
    if (/"email"|body|contentBody/i.test(schema)) {
      fail(`${name} 绝不含 email / 正文（body / contentBody）字段`);
    }
  }
  const taxonomyAuditItemSchema = JSON.stringify(
    document.components?.schemas?.TaxonomyAuditItemDto ?? {},
  );
  for (const field of ['id', 'taxonomyId', 'kind', 'code', 'label', 'actorAdminId', 'action', 'createdAt']) {
    if (!taxonomyAuditItemSchema.includes(`"${field}"`)) {
      fail(`TaxonomyAuditItemDto 缺少字段 ${field}`);
    }
  }
  if (/"email"|body|contentBody|password/i.test(taxonomyAuditItemSchema)) {
    fail('TaxonomyAuditItemDto 绝不含 email / 正文 / 密码字段');
  }
  const taxonomyAuditSnapshotSchema = JSON.stringify(
    document.components?.schemas?.TaxonomyAuditSnapshotDto ?? {},
  );
  for (const field of ['kind', 'code', 'label', 'isActive', 'sortOrder']) {
    if (!taxonomyAuditSnapshotSchema.includes(`"${field}"`)) {
      fail(`TaxonomyAuditSnapshotDto 缺少字段 ${field}`);
    }
  }
  if (/"email"|body|contentBody|password/i.test(taxonomyAuditSnapshotSchema)) {
    fail('TaxonomyAuditSnapshotDto 绝不含 email / 正文 / 密码字段');
  }
  const adminTaxonomyItemSchema = JSON.stringify(
    document.components?.schemas?.AdminTaxonomyItemDto ?? {},
  );
  for (const field of ['id', 'kind', 'code', 'label', 'isActive', 'sortOrder', 'createdAt', 'updatedAt']) {
    if (!adminTaxonomyItemSchema.includes(`"${field}"`)) {
      fail(`AdminTaxonomyItemDto 缺少字段 ${field}`);
    }
  }
  if (/"email"|body|contentBody|password/i.test(adminTaxonomyItemSchema)) {
    fail('AdminTaxonomyItemDto 绝不含 email / 正文 / 密码字段');
  }
  if (!document.components?.schemas?.DeprecatedTaxonomyDto) {
    fail('缺少 DeprecatedTaxonomyDto schema');
  }
  const profileResponseSchema = JSON.stringify(
    document.components?.schemas?.ProfileResponseDto ?? {},
  );
  if (!profileResponseSchema.includes('DeprecatedTaxonomyDto')) {
    fail('ProfileResponseDto 必须引用 DeprecatedTaxonomyDto');
  }

  // A-07 平台动态词表：公开端点匿名只读，管理端点仅认 admin_token 且严禁 DELETE。
  const publicTaxonomyPath = document.paths['/api/v1/taxonomy'] ?? {};
  for (const method of ['post', 'put', 'patch', 'delete']) {
    if (publicTaxonomyPath[method]) {
      fail(`/api/v1/taxonomy 必须只读，禁止 ${method.toUpperCase()} 方法`);
    }
  }
  const publicTaxonomyJson = JSON.stringify(publicTaxonomyPath);
  if (publicTaxonomyJson.includes('user_token') || publicTaxonomyJson.includes('admin_token')) {
    fail('/api/v1/taxonomy 必须公开可访问，不得要求 Cookie 鉴权');
  }
  if (responseSchemaName(document, '/api/v1/taxonomy', 'get', '200') !== 'PublicTaxonomyResponseDto') {
    fail('/api/v1/taxonomy GET 200 必须使用 PublicTaxonomyResponseDto');
  }
  const publicTaxonomyItemSchema = JSON.stringify(
    document.components?.schemas?.PublicTaxonomyItemDto ?? {},
  );
  if (/isActive|actorAdminId|email|password/i.test(publicTaxonomyItemSchema)) {
    fail('PublicTaxonomyItemDto 不得暴露 isActive 或后台字段');
  }
  for (const path of ['/api/v1/admin/taxonomy', '/api/v1/admin/taxonomy/{id}']) {
    const pathItem = document.paths[path] ?? {};
    const ops = JSON.stringify(pathItem);
    if (!ops.includes('admin_token')) {
      fail(`${path} 必须声明 admin_token Cookie 安全方案`);
    }
    if (ops.includes('user_token')) {
      fail(`${path} 不得接受 C 端 user_token`);
    }
    if ((pathItem as Record<string, unknown>).delete) {
      fail(`${path} 严禁提供 DELETE 物理删除接口`);
    }
  }
  if (responseSchemaName(document, '/api/v1/admin/taxonomy', 'get', '200') !== 'AdminTaxonomyListDto') {
    fail('/api/v1/admin/taxonomy GET 200 必须使用 AdminTaxonomyListDto');
  }
  if (responseSchemaName(document, '/api/v1/admin/taxonomy', 'post', '201') !== 'AdminTaxonomyItemDto') {
    fail('/api/v1/admin/taxonomy POST 201 必须使用 AdminTaxonomyItemDto');
  }
  if (responseSchemaName(document, '/api/v1/admin/taxonomy/{id}', 'patch', '200') !== 'AdminTaxonomyItemDto') {
    fail('/api/v1/admin/taxonomy/{id} PATCH 200 必须使用 AdminTaxonomyItemDto');
  }

  // A-06 离线运行态势看板：只认 admin_token，仅 GET，且响应绝不含任何私人文本/标识字段。
  for (const [path, expectedSchema] of [
    ['/api/v1/admin/metrics/overview', 'AdminMetricsOverviewDto'],
    ['/api/v1/admin/metrics/delivery-distribution', 'AdminMetricsDeliveryDistributionDto'],
  ] as const) {
    const pathItem = document.paths[path] ?? {};
    const operations = JSON.stringify(pathItem);
    if (!operations.includes('admin_token')) {
      fail(`${path} 必须声明 admin_token Cookie 安全方案`);
    }
    if (operations.includes('user_token')) {
      fail(`${path} 不得接受 C 端 user_token`);
    }
    for (const method of ['post', 'put', 'patch', 'delete']) {
      if ((pathItem as Record<string, unknown>)[method]) {
        fail(`${path} 严禁提供 ${method.toUpperCase()} 写接口`);
      }
    }
    const responseRef = responseSchemaName(document, path, 'get', '200');
    if (responseRef !== expectedSchema) {
      fail(`${path} 200 响应必须使用 ${expectedSchema}，实际为 ${responseRef}`);
    }
  }
  const metricsSensitivePattern =
    /email|password|body|title|excerpt|content|sender|receiver|author|userId|postcardId|reporterId|nickname/i;
  for (const name of [
    'DisclosedCountDto',
    'UserReceptionMetricsDto',
    'AdminUsersMetricsDto',
    'StoryMetricRatesDto',
    'AdminStoriesMetricsDto',
    'AdminPostcardsMetricsDto',
    'CityMetricItemDto',
    'MergedOtherCityDto',
    'CityMetricDistributionDto',
    'DailyOperationalTrendItemDto',
    'AdminMetricsOverviewDto',
    'DeliveryDelayBucketDto',
    'SuppressedBucketsSummaryDto',
    'DeliveryLagMetricsDto',
    'AdminMetricsDeliveryDistributionDto',
  ]) {
    const schemaObj = document.components?.schemas?.[name];
    if (!schemaObj) {
      fail(`OpenAPI 缺少看板契约 schema ${name}`);
    }
    if (metricsSensitivePattern.test(JSON.stringify(schemaObj))) {
      fail(`${name} 绝不含邮箱、正文、标题或个人标识字段`);
    }
  }

  const citySchema = JSON.stringify(document.components?.schemas?.CitySummaryDto ?? {});
  if (!citySchema.includes('"name"') || !citySchema.includes('"countryCode"')) {
    fail('CitySummaryDto 缺少城市名或国家代码');
  }
  if (/centroidLat|centroidLon|latitude|longitude/.test(citySchema)) {
    fail('公开城市契约不能包含经纬度');
  }

  const deliveryPreviewPath = document.paths['/api/v1/delivery/preview'] ?? {};
  for (const method of ['post', 'put', 'patch', 'delete']) {
    if (deliveryPreviewPath[method]) {
      fail(`慢邮试算 /delivery/preview 必须只读，禁止 ${method.toUpperCase()} 方法`);
    }
  }
  const deliveryPreviewSchema = responseSchemaName(
    document,
    '/api/v1/delivery/preview',
    'get',
    '200',
  );
  if (deliveryPreviewSchema !== 'DeliveryPreviewResponseDto') {
    fail(`慢邮试算成功响应必须使用 DeliveryPreviewResponseDto，实际为 ${deliveryPreviewSchema}`);
  }
  const previewResponseSchema = JSON.stringify(
    document.components?.schemas?.DeliveryPreviewResponseDto ?? {},
  );
  for (const field of ['distanceKm', 'delayMinutes', 'delayHours', 'estimatedSentAt', 'estimatedDeliverAt']) {
    if (!previewResponseSchema.includes(`"${field}"`)) {
      fail(`DeliveryPreviewResponseDto 缺少 ${field}`);
    }
  }
  for (const name of ['DeliveryPreviewResponseDto', 'DeliveryPreviewCityDto']) {
    const schema = JSON.stringify(document.components?.schemas?.[name] ?? {});
    if (/centroidLat|centroidLon|latitude|longitude/i.test(schema)) {
      fail(`${name} 绝不含经纬度字段`);
    }
  }

  const literatureCardSchema = JSON.stringify(
    document.components?.schemas?.LiteratureCardDto ?? {},
  );
  if (/bodyMarkdown|contentBody|approvedBy|evidenceKey|sourcePath|rightsType/.test(literatureCardSchema)) {
    fail('文学列表卡片不能包含正文或内部审批字段');
  }
  if (!literatureCardSchema.includes('"workId"') || !literatureCardSchema.includes('"versionId"')) {
    fail('文学卡片必须同时区分 workId 与 versionId');
  }

  const literatureDetailSchema = JSON.stringify(
    document.components?.schemas?.LiteratureDetailDto ?? {},
  );
  if (!literatureDetailSchema.includes('"bodyMarkdown"')) {
    fail('文学详情契约必须包含 bodyMarkdown');
  }
  if (/approvedBy|evidenceKey|sourcePath|rightsType|approvedAt/.test(literatureDetailSchema)) {
    fail('文学详情契约不能包含审批、路径或证据字段');
  }

  const literatureIssueSchema = JSON.stringify(
    document.components?.schemas?.LiteratureIssueDto ?? {},
  );
  if (/bodyMarkdown|contentBody|approvedBy|evidenceKey|sourcePath/.test(literatureIssueSchema)) {
    fail('期刊契约不能包含正文或内部审批字段');
  }

  const literatureCalendarSchema = JSON.stringify(
    document.components?.schemas?.LiteratureCalendarDto ?? {},
  );
  if (/bodyMarkdown|contentBody|approvedBy|evidenceKey|sourcePath/.test(literatureCalendarSchema)) {
    fail('日历契约不能包含正文或内部审批字段');
  }

  const literatureSimilarPath = document.paths['/api/v1/literature/{workId}/similar'] ?? {};
  const literatureSimilarGet = (literatureSimilarPath as Record<string, unknown>).get as
    | { parameters?: Array<{ name?: string; in?: string }>; security?: unknown }
    | undefined;
  if (!literatureSimilarGet) {
    fail('/api/v1/literature/{workId}/similar 必须提供 GET 操作');
  }
  if (
    responseSchemaName(document, '/api/v1/literature/{workId}/similar', 'get', '200') !==
    'LiteratureSimilarListDto'
  ) {
    fail('/api/v1/literature/{workId}/similar 200 响应必须使用 LiteratureSimilarListDto');
  }
  const similarOpJson = JSON.stringify(literatureSimilarGet);
  if (similarOpJson.includes('admin_token') || similarOpJson.includes('user_token')) {
    fail('/api/v1/literature/{workId}/similar 必须匿名可访问，不得要求 Cookie 鉴权');
  }
  if (
    !(literatureSimilarGet.parameters ?? []).some(
      (param) => param.name === 'limit' && param.in === 'query',
    )
  ) {
    fail('/api/v1/literature/{workId}/similar 必须声明 limit 查询参数');
  }
  const literatureSimilarSchema = JSON.stringify(
    document.components?.schemas?.LiteratureSimilarListDto ?? {},
  );
  if (
    !literatureSimilarSchema.includes('"items"') ||
    !literatureSimilarSchema.includes('"strategy"')
  ) {
    fail('LiteratureSimilarListDto 契约必须包含 items 与 strategy');
  }
  if (
    /bodyMarkdown|contentBody|approvedBy|evidenceKey|sourcePath|rightsType|staticEmbedding|distance|score/.test(
      literatureSimilarSchema,
    )
  ) {
    fail('相似文学契约不能包含正文、向量、距离分数或内部审批字段');
  }

  const profileSchema = JSON.stringify(document.components?.schemas?.ProfileResponseDto ?? {});
  if (!profileSchema.includes('"nickname"') || !profileSchema.includes('"receptionMode"')) {
    fail('ProfileResponseDto 缺少昵称或接信状态');
  }
  if (!profileSchema.includes('"avatar"') || !profileSchema.includes('"bio"')) {
    fail('ProfileResponseDto 缺少定制头像 avatar 或个人简介 bio 字段');
  }
  if (!profileSchema.includes('"deprecatedTaxonomy"')) {
    fail('ProfileResponseDto 缺少 deprecatedTaxonomy 字段');
  }
  if (/"email"\s*:/.test(profileSchema)) {
    fail('ProfileResponseDto 不能包含 email');
  }

  const updateProfileSchema = JSON.stringify(document.components?.schemas?.UpdateProfileDto ?? {});
  if (!updateProfileSchema.includes('"bio"')) {
    fail('UpdateProfileDto 缺少个人简介 bio 字段');
  }

  const encounterPrefsSchema = JSON.stringify({
    output: document.components?.schemas?.EncounterPreferencesDto ?? {},
    input: document.components?.schemas?.EncounterPreferencesInputDto ?? {},
  });
  if (!encounterPrefsSchema.includes('"excludedTopicTags"')) {
    fail('相遇偏好契约缺少 excludedTopicTags 字段');
  }

  const allSchemasJson = JSON.stringify(document.components?.schemas ?? {});
  if (/"(lastActiveAt|last_active_at|replyRate|replyHealth|rankScore|onlineStatus)"\s*:/.test(allSchemasJson)) {
    fail('公开与业务契约绝不能暴露 lastActiveAt / 回复率 / 排序分 / 在线状态');
  }

  const avatarCatalogSchema = JSON.stringify(document.components?.schemas?.AvatarCatalogDto ?? {});
  if (!avatarCatalogSchema.includes('"slots"') || !avatarCatalogSchema.includes('"palettes"')) {
    fail('AvatarCatalogDto 缺少 slots 或 palettes');
  }

  const encounterCardSchema = JSON.stringify(document.components?.schemas?.EncounterCardDto ?? {});
  if (!encounterCardSchema.includes('"userId"') || !encounterCardSchema.includes('"nickname"')) {
    fail('EncounterCardDto 缺少 userId 或 nickname');
  }
  if (/gender|ageBand|receptionMode|"email"|centroidLat|centroidLon|"role"/i.test(encounterCardSchema)) {
    fail('推荐卡契约不能包含性别/年龄/接信状态/邮箱/坐标/角色');
  }
  if (!profileSchema.includes('"encounterPreferences"')) {
    fail('ProfileResponseDto 缺少 encounterPreferences');
  }

  const summarySchema = JSON.stringify(
    document.components?.schemas?.PostOfficeSummaryDto ?? {},
  );
  if (!summarySchema.includes('"incoming"') || !summarySchema.includes('"inTransit"')) {
    fail('PostOfficeSummaryDto 缺少新来信或在途字段');
  }
  if (/"body"\s*:/.test(summarySchema)) {
    fail('邮局摘要契约不能包含正文 body');
  }
  const draftSummarySchema = JSON.stringify(
    document.components?.schemas?.DraftSummaryDto ?? {},
  );
  if (!draftSummarySchema.includes('"isEscrowed"')) {
    fail('DraftSummaryDto 缺少 isEscrowed 字段');
  }

  const recipientSchema = JSON.stringify(
    document.components?.schemas?.RecipientResponseDto ?? {},
  );
  if (!recipientSchema.includes('"nickname"') || !recipientSchema.includes('"city"')) {
    fail('RecipientResponseDto 缺少昵称或城市');
  }
  if (/"email"\s*:/.test(recipientSchema) || /centroidLat|centroidLon/.test(recipientSchema)) {
    fail('收件人契约不能包含邮箱或经纬度');
  }

  const detailSchema = JSON.stringify(
    document.components?.schemas?.PostcardDetailDto ?? {},
  );
  if (!detailSchema.includes('"body"') || !detailSchema.includes('DELIVERED')) {
    fail('PostcardDetailDto 缺少正文或送达状态');
  }
  if (!detailSchema.includes('"passageId"') || !detailSchema.includes('"canReply"')) {
    fail('PostcardDetailDto 必须包含可空 passageId 与服务端计算的 canReply');
  }
  if (/"email"\s*:/.test(detailSchema)) {
    fail('PostcardDetailDto 不能包含 email');
  }

  const archiveSchema = JSON.stringify({
    page: document.components?.schemas?.ArchivePageDto ?? {},
    item: document.components?.schemas?.ArchiveItemDto ?? {},
  });
  if (!archiveSchema.includes('"items"') || !archiveSchema.includes('"nextCursor"')) {
    fail('通信档案契约缺少 items 或 nextCursor');
  }
  if (
    !archiveSchema.includes('"counterpart"') ||
    !archiveSchema.includes('"direction"') ||
    !archiveSchema.includes('"deliveredAt"') ||
    !archiveSchema.includes('"originCity"') ||
    !archiveSchema.includes('"destinationCity"')
  ) {
    fail('通信档案条目缺少对方、城市或时间字段');
  }
  if (/"body"\s*:/.test(archiveSchema)) {
    fail('通信档案契约不能包含正文 body');
  }
  if (/"email"\s*:/.test(archiveSchema) || /centroidLat|centroidLon/.test(archiveSchema)) {
    fail('通信档案契约不能包含 email 或经纬度');
  }

  const archiveOperation = document.paths['/api/v1/postcards/archive']?.get as
    | OpenApiOperation
    | undefined;
  for (const name of ['direction', 'from', 'to', 'limit', 'cursor']) {
    const parameter = archiveOperation?.parameters?.find(
      (item) => item.in === 'query' && item.name === name,
    );
    if (!parameter) {
      fail(`通信档案契约缺少 ${name} 查询参数`);
    }
  }

  const draftSchema = JSON.stringify(
    document.components?.schemas?.PostcardDraftResponseDto ?? {},
  );
  if (/"email"\s*:/.test(draftSchema)) {
    fail('草稿契约不能包含 email');
  }
  if (!draftSchema.includes('"passageId"')) {
    fail('草稿契约必须包含可空 passageId，供共途上下文回显');
  }
  if (!draftSchema.includes('"replyToPostcardId"')) {
    fail('草稿契约必须包含可空 replyToPostcardId，供回信上下文回显');
  }
  if (!draftSchema.includes('"isEscrowed"')) {
    fail('草稿契约必须包含 isEscrowed，供前端识别托管锁定状态');
  }

  const createDraftSchema = JSON.stringify(
    document.components?.schemas?.CreatePostcardDraftDto ?? {},
  );
  if (!createDraftSchema.includes('"passageId"')) {
    fail('创建草稿契约必须接受可选 passageId');
  }
  if (!createDraftSchema.includes('"replyToPostcardId"')) {
    fail('创建草稿契约必须接受可选 replyToPostcardId');
  }

  const recipientsOperation = document.paths['/api/v1/postcards/recipients']?.get as
    | OpenApiOperation
    | undefined;
  const passageQuery = recipientsOperation?.parameters?.find(
    (parameter) => parameter.in === 'query' && parameter.name === 'passageId',
  );
  if (!passageQuery) {
    fail('收件人契约必须支持可选 passageId 查询参数');
  }

  const publicListSchema = JSON.stringify(
    document.components?.schemas?.PublicStoryListDto ?? {},
  );
  const publicDetailSchema = JSON.stringify(
    document.components?.schemas?.PublicStoryDetailDto ?? {},
  );
  const publicStorySchema = `${publicListSchema}${publicDetailSchema}`;
  if (!publicStorySchema.includes('"authorNickname"') || !publicStorySchema.includes('"publishedAt"')) {
    fail('公开故事契约缺少作者昵称或公开时间');
  }
  if (/"email"\s*:/.test(publicStorySchema) || /authorId|centroidLat|centroidLon/.test(publicStorySchema)) {
    fail('公开故事契约不能包含 email、作者 ID 或经纬度');
  }
  if (/reviewNote|internalNote/.test(publicStorySchema)) {
    fail('公开故事契约不能包含审核内部备注');
  }

  const cityMemorySchema = JSON.stringify({
    list: document.components?.schemas?.CityMemoryListDto ?? {},
    item: document.components?.schemas?.CityMemoryItemDto ?? {},
    city: document.components?.schemas?.DiscoveryCityDto ?? {},
  });
  if (!cityMemorySchema.includes('"publicStoryCount"') || !cityMemorySchema.includes('"latestPublishedAt"')) {
    fail('世界记忆地图城市聚合契约缺少公开数量或最近公开时间');
  }
  if (/centroidLat|centroidLon|authorId|"email"/.test(cityMemorySchema)) {
    fail('世界记忆地图契约不能包含坐标、作者 ID 或 email');
  }

  // G-04 地图与故事站多维联动：两个入口都必须声明 topic 与 mood 查询参数。
  for (const path of ['/api/v1/discovery/cities', '/api/v1/stories']) {
    const operation = document.paths[path]?.get as OpenApiOperation | undefined;
    for (const name of ['topic', 'mood']) {
      const parameter = operation?.parameters?.find(
        (item) => item.in === 'query' && item.name === name,
      );
      if (!parameter) {
        fail(`${path} 缺少 ${name} 查询参数（地图与故事站过滤契约必须对齐）`);
      }
    }
  }

  const ownStorySchema = JSON.stringify(document.components?.schemas?.OwnStoryDto ?? {});
  if (!ownStorySchema.includes('"reviewStatus"') || !ownStorySchema.includes('"body"')) {
    fail('作者故事契约缺少审核状态或正文');
  }
  if (/"email"\s*:/.test(ownStorySchema)) {
    fail('作者故事契约不能包含 email');
  }

  const moderationSchema = JSON.stringify(
    document.components?.schemas?.ModerationStoryItemDto ?? {},
  );
  if (!moderationSchema.includes('"body"') || !moderationSchema.includes('"authorNickname"')) {
    fail('审核队列契约缺少正文或作者昵称');
  }
  if (/"email"\s*:/.test(moderationSchema) || /centroidLat|centroidLon/.test(moderationSchema)) {
    fail('审核队列契约不能包含 email 或经纬度');
  }

  const createReportSchema = JSON.stringify(
    document.components?.schemas?.CreateReportDto ?? {},
  );
  if (
    !createReportSchema.includes('"targetType"') ||
    !createReportSchema.includes('"targetId"') ||
    !createReportSchema.includes('"reason"') ||
    !createReportSchema.includes('"details"')
  ) {
    fail('举报创建契约缺少目标、原因或补充说明');
  }

  const reportSchema = JSON.stringify({
    item: document.components?.schemas?.ReportDto ?? {},
    target: document.components?.schemas?.ReportTargetDto ?? {},
    story: document.components?.schemas?.ReportStoryDto ?? {},
    reporter: document.components?.schemas?.ReportReporterDto ?? {},
  });
  if (!reportSchema.includes('"status"') || !reportSchema.includes('"story"')) {
    fail('举报队列契约缺少状态或故事摘要');
  }
  if (/authorId|centroidLat|centroidLon|"email"|password|session/i.test(reportSchema)) {
    fail('举报队列表述不能包含作者 ID、邮箱、坐标或会话字段');
  }

  const reportDecisionSchema = JSON.stringify(
    document.components?.schemas?.ReportDecisionDto ?? {},
  );
  if (
    !reportDecisionSchema.includes('DISMISS') ||
    !reportDecisionSchema.includes('REMOVE_STORY') ||
    !reportDecisionSchema.includes('RESTRICT_POSTCARD')
  ) {
    fail('举报裁决契约缺少 DISMISS/REMOVE_STORY/RESTRICT_POSTCARD');
  }

  const reportTargetSchema = JSON.stringify(
    document.components?.schemas?.ReportTargetDto ?? {},
  );
  const reportPostcardSchema = JSON.stringify(
    document.components?.schemas?.ReportPostcardDto ?? {},
  );
  if (!reportTargetSchema.includes('POSTCARD')) {
    fail('举报目标契约缺少 POSTCARD');
  }
  if (!reportPostcardSchema.includes('"evidenceAvailable"')) {
    fail('明信片举报摘要缺少证据可用标记');
  }
  if (/"body"\s*:|"title"\s*:|"senderId"\s*:|"email"\s*:/i.test(reportPostcardSchema)) {
    fail('明信片举报摘要不能包含正文、标题、发件人 ID 或 email');
  }

  const reportEvidenceSchema = JSON.stringify({
    evidence: document.components?.schemas?.ReportEvidenceDto ?? {},
    metadata: document.components?.schemas?.ReportEvidenceMetadataDto ?? {},
  });
  for (const field of ['"excerpt"', '"expiresAt"', '"viewCount"', '"sentAt"', '"fromPassage"']) {
    if (!reportEvidenceSchema.includes(field)) {
      fail(`举报证据契约缺少 ${field}`);
    }
  }
  if (/"body"\s*:|"senderId"\s*:|"email"\s*:|password|session/i.test(reportEvidenceSchema)) {
    fail('举报证据契约不能包含完整正文、发件人、email 或会话字段');
  }

  // ROLES-P1-07：同目标聚合分诊与批量裁决契约。
  const reportsListOp = document.paths['/api/v1/moderation/reports']?.['get'] as
    | OpenApiOperation
    | undefined;
  const reportsListPathOps = JSON.stringify(reportsListOp ?? {});
  if (!reportsListPathOps.includes('admin_token') || reportsListPathOps.includes('user_token')) {
    fail('GET /api/v1/moderation/reports 必须只声明 admin_token 且不接受 user_token');
  }
  const reportsListParamNames = (reportsListOp?.parameters ?? []).map((param) => param.name);
  if (!reportsListParamNames.includes('grouped')) {
    fail('GET /api/v1/moderation/reports 缺少 grouped 查询参数');
  }
  const batchDecisionPathOps = JSON.stringify(
    document.paths['/api/v1/moderation/reports/batch-decision'] ?? {},
  );
  if (!batchDecisionPathOps.includes('admin_token') || batchDecisionPathOps.includes('user_token')) {
    fail('/api/v1/moderation/reports/batch-decision 必须只声明 admin_token 且不接受 user_token');
  }
  const batchDecisionResponseSchema = responseSchemaName(
    document,
    '/api/v1/moderation/reports/batch-decision',
    'post',
    '200',
  );
  if (batchDecisionResponseSchema !== 'BatchReportDecisionResponseDto') {
    fail(
      `POST /api/v1/moderation/reports/batch-decision 200 响应必须是 BatchReportDecisionResponseDto，实际为 ${batchDecisionResponseSchema}`,
    );
  }
  const reportListSchema = JSON.stringify(document.components?.schemas?.ReportListDto ?? {});
  if (!reportListSchema.includes('"grouped"') || !reportListSchema.includes('"groups"')) {
    fail('ReportListDto 缺少 grouped / groups 字段');
  }
  const reportGroupSchema = JSON.stringify({
    group: document.components?.schemas?.ReportGroupDto ?? {},
    member: document.components?.schemas?.ReportGroupMemberDto ?? {},
    reasonCount: document.components?.schemas?.ReportReasonCountDto ?? {},
  });
  for (const field of [
    '"targetType"',
    '"targetId"',
    '"openCount"',
    '"totalCount"',
    '"reasonCounts"',
    '"earliestCreatedAt"',
    '"latestCreatedAt"',
    '"reports"',
  ]) {
    if (!reportGroupSchema.includes(field)) {
      fail(`举报聚合分组契约缺少 ${field}`);
    }
  }
  if (/authorId|senderId|centroidLat|centroidLon|"email"|password|session|excerpt/i.test(reportGroupSchema)) {
    fail('举报聚合分组契约不能包含作者/发件人 ID、邮箱、坐标、会话或明信片摘要原文');
  }
  const batchDecisionSchema = JSON.stringify({
    input: document.components?.schemas?.BatchReportDecisionDto ?? {},
    output: document.components?.schemas?.BatchReportDecisionResponseDto ?? {},
  });
  for (const field of [
    '"targetType"',
    '"targetId"',
    '"action"',
    '"status"',
    '"resolution"',
    '"resolvedCount"',
    '"resolvedReportIds"',
    '"resolvedAt"',
  ]) {
    if (!batchDecisionSchema.includes(field)) {
      fail(`举报批量裁决契约缺少 ${field}`);
    }
  }
  if (
    !batchDecisionSchema.includes('DISMISS') ||
    !batchDecisionSchema.includes('REMOVE_STORY') ||
    !batchDecisionSchema.includes('RESTRICT_POSTCARD')
  ) {
    fail('举报批量裁决契约缺少 DISMISS/REMOVE_STORY/RESTRICT_POSTCARD');
  }
  if (/authorId|senderId|"email"|password|session|excerpt/i.test(batchDecisionSchema)) {
    fail('举报批量裁决契约不能包含作者/发件人 ID、邮箱、会话或摘要字段');
  }

  const passageSchema = JSON.stringify({
    summary: document.components?.schemas?.PassageSummaryDto ?? {},
    self: document.components?.schemas?.PassageSelfDto ?? {},
    counterpart: document.components?.schemas?.PassageCounterpartDto ?? {},
    permissions: document.components?.schemas?.PassagePermissionsDto ?? {},
  });
  const passageCounterpartSchema = JSON.stringify(
    document.components?.schemas?.PassageCounterpartDto ?? {},
  );
  if (!passageCounterpartSchema.includes('"id"')) {
    fail('共途对方契约必须包含 id，供封锁入口使用');
  }
  if (/"email"\s*:/.test(passageCounterpartSchema)) {
    fail('共途对方契约不能包含 email');
  }
  if (
    !passageSchema.includes('"progressStatus"') ||
    !passageSchema.includes('"consentState"') ||
    !passageSchema.includes('"canSend"') ||
    !passageSchema.includes('"previousPassage"') ||
    !passageSchema.includes('"bilateralDeliveredAt"') ||
    !passageSchema.includes('"endedAt"')
  ) {
    fail('共途契约缺少进度、意愿、许可、续程来源、双向送达或提前结束字段');
  }
  const passageSelfSchema = JSON.stringify(document.components?.schemas?.PassageSelfDto ?? {});
  if (!passageSelfSchema.includes('"archivedAt"')) {
    fail('PassageSelfDto 缺少个人收纳 archivedAt 字段');
  }
  if (passageCounterpartSchema.includes('"archivedAt"')) {
    fail('PassageCounterpartDto 不能暴露对方个人收纳状态');
  }
  if (
    /"email"\s*:/.test(passageSchema) ||
    /centroidLat|centroidLon|receptionMode|password|session/i.test(passageSchema)
  ) {
    fail('共途契约不能包含 email、坐标、接信状态、密码或会话字段');
  }
  if (!/ACTIVE/.test(passageSchema) || !/COMPLETED/.test(passageSchema) || !/ENDED/.test(passageSchema)) {
    fail('共途契约缺少 ACTIVE/COMPLETED/ENDED 进度状态');
  }
  if (/SEASONAL/.test(passageSchema)) {
    fail('共途契约不应再包含已移除的 SEASONAL 类型');
  }
  for (const [path, method] of [
    ['/api/v1/passages/{id}/complete', 'post'],
    ['/api/v1/passages/{id}/end', 'post'],
    ['/api/v1/passages/{id}/archive', 'post'],
    ['/api/v1/passages/{id}/archive', 'delete'],
  ] as const) {
    const schemaName = responseSchemaName(document, path, method, '200');
    if (schemaName !== 'PassageSummaryDto') {
      fail(`${method.toUpperCase()} ${path} 响应必须使用 PassageSummaryDto，实际为 ${schemaName}`);
    }
  }

  const passageDetailSchema = responseSchemaName(document, '/api/v1/passages/{id}', 'get', '200');
  if (passageDetailSchema !== 'PassageSummaryDto') {
    fail(`共途详情响应必须使用 PassageSummaryDto，实际为 ${passageDetailSchema}`);
  }

  // PASS3-04B：来源故事降级标记与本程往来只读清单。
  const passageSummarySchema = JSON.stringify(
    document.components?.schemas?.PassageSummaryDto ?? {},
  );
  if (
    !passageSummarySchema.includes('"sourceStoryAvailable"') ||
    !passageSummarySchema.includes('"sourceStory"')
  ) {
    fail('PassageSummaryDto 缺少 sourceStoryAvailable / sourceStory 来源故事降级字段');
  }
  const deliveryProgressSchema = JSON.stringify(
    document.components?.schemas?.DeliveryProgressDto ?? {},
  );
  if (
    !deliveryProgressSchema.includes('"selfDeliveredCount"') ||
    !deliveryProgressSchema.includes('"counterpartDeliveredCount"')
  ) {
    fail('DeliveryProgressDto 缺少客观抵达计数 selfDeliveredCount / counterpartDeliveredCount');
  }
  const exchangeItemSchema = document.components?.schemas?.JourneyExchangeItemDto;
  if (!exchangeItemSchema) {
    fail('缺少 JourneyExchangeItemDto（本程往来只读清单）');
  }
  const exchangeItemText = JSON.stringify(exchangeItemSchema);
  for (const field of ['"direction"', '"status"', '"sentAt"', '"deliveredAt"', '"canOpen"', '"postcardId"', '"canReply"', '"hasReply"']) {
    if (!exchangeItemText.includes(field)) {
      fail(`JourneyExchangeItemDto 缺少 ${field}`);
    }
  }
  if (/"body"\s*:|"nickname"\s*:|"email"\s*:|"city"\s*:/i.test(exchangeItemText)) {
    fail('JourneyExchangeItemDto 不能包含正文、昵称、email 或城市');
  }
  const journeySchema = JSON.stringify(document.components?.schemas?.PassageJourneyDto ?? {});
  if (!journeySchema.includes('"exchanges"')) {
    fail('PassageJourneyDto 缺少 exchanges 本程往来清单');
  }

  const blockListSchema = JSON.stringify(
    document.components?.schemas?.BlockListDto ?? {},
  );
  const blockedUserSchema = JSON.stringify(
    document.components?.schemas?.BlockedUserDto ?? {},
  );
  const blockInputSchema = JSON.stringify(
    document.components?.schemas?.BlockUserDto ?? {},
  );
  const blockSchema = `${blockListSchema}${blockedUserSchema}${blockInputSchema}`;
  if (
    !blockedUserSchema.includes('"userId"') ||
    !blockedUserSchema.includes('"nickname"') ||
    !blockedUserSchema.includes('"blockedAt"') ||
    !blockInputSchema.includes('"userId"')
  ) {
    fail('封锁契约缺少 userId、nickname 或 blockedAt');
  }
  if (/"email"\s*:/.test(blockSchema) || /centroidLat|centroidLon|password|session/i.test(blockSchema)) {
    fail('封锁契约不能包含 email、坐标、密码或会话字段');
  }

  const penpalOverviewSchema = JSON.stringify(
    document.components?.schemas?.PenpalOverviewDto ?? {},
  );
  const penpalCounterpartSchema = JSON.stringify(
    document.components?.schemas?.PenpalCounterpartDto ?? {},
  );
  const penpalConsentInputSchema = JSON.stringify(
    document.components?.schemas?.PenpalConsentDto ?? {},
  );
  const penpalResultSchema = JSON.stringify(
    document.components?.schemas?.PenpalConsentResultDto ?? {},
  );
  const penpalSchema = `${penpalOverviewSchema}${penpalCounterpartSchema}${penpalConsentInputSchema}${penpalResultSchema}`;

  for (const group of ['"active"', '"incoming"', '"outgoing"']) {
    if (!penpalOverviewSchema.includes(group)) {
      fail(`PenpalOverviewDto 缺少 ${group} 分组`);
    }
  }
  if (
    !penpalCounterpartSchema.includes('"id"') ||
    !penpalCounterpartSchema.includes('"nickname"') ||
    !penpalCounterpartSchema.includes('"city"')
  ) {
    fail('PenpalCounterpartDto 缺少 id、nickname 或 city');
  }
  if (!penpalConsentInputSchema.includes('"counterpartId"')) {
    fail('PenpalConsentDto 缺少 counterpartId');
  }
  if (!/ONE_SIDED/.test(penpalResultSchema) || !/ACTIVE/.test(penpalResultSchema)) {
    fail('PenpalConsentResultDto 缺少 ONE_SIDED/ACTIVE 状态');
  }
  if (
    /"email"\s*:|receptionMode|password|session|centroidLat|centroidLon|consentedAt|revokedAt/i.test(
      penpalSchema,
    )
  ) {
    fail('信友契约不能包含 email、接信状态、密码、会话、坐标或同意时间');
  }

  const penpalListSchemaName = responseSchemaName(document, '/api/v1/penpals', 'get', '200');
  if (penpalListSchemaName !== 'PenpalOverviewDto') {
    fail(`信友列表响应必须使用 PenpalOverviewDto，实际为 ${penpalListSchemaName}`);
  }
  const penpalConsentSchemaName = responseSchemaName(
    document,
    '/api/v1/penpals/consent',
    'post',
    '200',
  );
  if (penpalConsentSchemaName !== 'PenpalConsentResultDto') {
    fail(`信友同意响应必须使用 PenpalConsentResultDto，实际为 ${penpalConsentSchemaName}`);
  }

  const penpalPassageStartInputSchema = JSON.stringify(
    document.components?.schemas?.CreatePenpalPassageDto ?? {},
  );
  if (!penpalPassageStartInputSchema.includes('"topic"')) {
    fail('CreatePenpalPassageDto 缺少 topic');
  }
  for (const field of ['"kind"', '"previousPassageId"', '"firstLetterBody"']) {
    if (!penpalPassageStartInputSchema.includes(field)) {
      fail(`CreatePenpalPassageDto 缺少可选字段 ${field}`);
    }
  }
  if (/counterpartId|receiverId|storyId/i.test(penpalPassageStartInputSchema)) {
    fail('CreatePenpalPassageDto 不能接受 counterpartId/receiverId/storyId，对方由路径解析');
  }
  if (
    /"email"\s*:|"body"\s*:|centroidLat|centroidLon|password|session/i.test(
      penpalPassageStartInputSchema,
    )
  ) {
    fail('信友直开新共途入参不能包含 email、坐标、密码或会话字段');
  }
  const penpalPassageStartSchemaName = responseSchemaName(
    document,
    '/api/v1/penpals/{counterpartId}/passages',
    'post',
    '201',
  );
  if (penpalPassageStartSchemaName !== 'PassageSummaryDto') {
    fail(
      `信友直开新共途响应必须使用 PassageSummaryDto，实际为 ${penpalPassageStartSchemaName}`,
    );
  }

  const personalMemorySchema = JSON.stringify(
    document.components?.schemas?.PersonalMemoryDto ?? {},
  );
  const personalMemoryListSchema = JSON.stringify(
    document.components?.schemas?.PersonalMemoryListDto ?? {},
  );
  const createMemorySchema = JSON.stringify(
    document.components?.schemas?.CreatePersonalMemoryDto ?? {},
  );
  const updateMemorySchema = JSON.stringify(
    document.components?.schemas?.UpdatePersonalMemoryDto ?? {},
  );
  const memorySchema = `${personalMemorySchema}${personalMemoryListSchema}${createMemorySchema}${updateMemorySchema}`;

  for (const field of [
    '"id"',
    '"title"',
    '"body"',
    '"content"',
    '"createdAt"',
    '"updatedAt"',
  ]) {
    if (!personalMemorySchema.includes(field)) {
      fail(`PersonalMemoryDto 缺少 ${field}`);
    }
  }
  if (!createMemorySchema.includes('"content"') || !updateMemorySchema.includes('"content"')) {
    fail('Create/UpdatePersonalMemoryDto 缺少 content');
  }
  if (!personalMemoryListSchema.includes('"items"')) {
    fail('PersonalMemoryListDto 缺少 items');
  }
  if (
    !createMemorySchema.includes('"title"') ||
    !createMemorySchema.includes('"body"')
  ) {
    fail('CreatePersonalMemoryDto 缺少 title 或 body');
  }
  if (!updateMemorySchema.includes('"title"') || !updateMemorySchema.includes('"body"')) {
    fail('UpdatePersonalMemoryDto 缺少 title 或 body');
  }
  if (
    /"email"\s*:|ownerId|password|session|sourceType|visibility|isPublic/i.test(
      memorySchema,
    )
  ) {
    fail('个人记忆契约不能包含 email、ownerId、密码、会话、来源或公开字段');
  }

  const sharedSpaceSchema = JSON.stringify(
    document.components?.schemas?.SharedSpaceDto ?? {},
  );
  const sharedSpaceListSchema = JSON.stringify(
    document.components?.schemas?.SharedSpaceListDto ?? {},
  );
  const sharedSpaceInvitationSchema = JSON.stringify(
    document.components?.schemas?.SharedSpaceInvitationDto ?? {},
  );
  const sharedSpaceInvitationListSchema = JSON.stringify(
    document.components?.schemas?.SharedSpaceInvitationListDto ?? {},
  );
  const createSharedSpaceSchema = JSON.stringify(
    document.components?.schemas?.CreateSharedSpaceDto ?? {},
  );
  // 逐个 DTO 判定，不用拼接串：书页 DTO 的 content / body 是合法字段，不应被书房断言误伤。
  const sharedSpaceContracts = [
    ['SharedSpaceDto', sharedSpaceSchema],
    ['SharedSpaceListDto', sharedSpaceListSchema],
    ['SharedSpaceInvitationDto', sharedSpaceInvitationSchema],
    ['SharedSpaceInvitationListDto', sharedSpaceInvitationListSchema],
    ['CreateSharedSpaceDto', createSharedSpaceSchema],
  ] as const;
  const forbiddenSharedSpaceFields =
    /"email"\s*:|"body"\s*:|"content"\s*:|"token"\s*:|ownerId|password|session|isPublic|visibility/i;
  for (const field of [
    '"id"',
    '"state"',
    '"role"',
    '"memberCount"',
    '"invitation"',
    '"createdAt"',
  ]) {
    if (!sharedSpaceSchema.includes(field)) {
      fail(`SharedSpaceDto 缺少 ${field}`);
    }
  }
  if (!createSharedSpaceSchema.includes('"partnerId"')) {
    fail('CreateSharedSpaceDto 缺少 partnerId');
  }
  if (!sharedSpaceListSchema.includes('"items"')) {
    fail('SharedSpaceListDto 缺少 items');
  }
  if (
    !sharedSpaceInvitationListSchema.includes('"incoming"') ||
    !sharedSpaceInvitationListSchema.includes('"outgoing"')
  ) {
    fail('SharedSpaceInvitationListDto 缺少 incoming 或 outgoing');
  }
  if (!sharedSpaceInvitationSchema.includes('"expiresAt"')) {
    fail('SharedSpaceInvitationDto 缺少 expiresAt');
  }
  for (const [name, schema] of sharedSpaceContracts) {
    if (forbiddenSharedSpaceFields.test(schema)) {
      fail(`${name} 不能包含 email、正文、令牌、密码、会话或公开字段`);
    }
  }
  const sharedSpaceListSchemaName = responseSchemaName(
    document,
    '/api/v1/memories/notebooks/spaces',
    'get',
    '200',
  );
  if (sharedSpaceListSchemaName !== 'SharedSpaceListDto') {
    fail(`书房列表必须使用 SharedSpaceListDto，实际为 ${sharedSpaceListSchemaName}`);
  }
  const sharedSpaceCreateSchemaName = responseSchemaName(
    document,
    '/api/v1/memories/notebooks/spaces',
    'post',
    '201',
  );
  if (sharedSpaceCreateSchemaName !== 'SharedSpaceDto') {
    fail(`书房创建响应必须使用 SharedSpaceDto，实际为 ${sharedSpaceCreateSchemaName}`);
  }
  const notebookInvitationListSchemaName = responseSchemaName(
    document,
    '/api/v1/memories/notebooks/invitations',
    'get',
    '200',
  );
  if (notebookInvitationListSchemaName !== 'SharedSpaceInvitationListDto') {
    fail(
      `书房邀请列表必须使用 SharedSpaceInvitationListDto，实际为 ${notebookInvitationListSchemaName}`,
    );
  }

  const shelfDto = JSON.stringify(document.components?.schemas?.NotebookShelfDto ?? {});
  const volumeDto = JSON.stringify(document.components?.schemas?.AnnualVolumeDto ?? {});
  const volumeDetailDto = JSON.stringify(
    document.components?.schemas?.AnnualVolumeDetailDto ?? {},
  );
  const chapterDto = JSON.stringify(document.components?.schemas?.NotebookChapterDto ?? {});
  const coverDto = JSON.stringify(document.components?.schemas?.AnnualVolumeCoverDto ?? {});
  const statsDto = JSON.stringify(document.components?.schemas?.AnnualVolumeStatsDto ?? {});
  for (const field of ['"spaceId"', '"currentYear"', '"items"']) {
    if (!shelfDto.includes(field)) {
      fail(`NotebookShelfDto 缺少 ${field}`);
    }
  }
  for (const field of ['"id"', '"year"', '"stage"', '"cover"', '"stats"', '"bindingRevision"', '"createdAt"']) {
    if (!volumeDto.includes(field)) {
      fail(`AnnualVolumeDto 缺少 ${field}`);
    }
  }
  for (const field of ['"preset"', '"title"', '"epigraph"']) {
    if (!coverDto.includes(field)) {
      fail(`AnnualVolumeCoverDto 缺少 ${field}`);
    }
  }
  for (const field of ['"chapterCount"', '"publishedEntryCount"']) {
    if (!statsDto.includes(field)) {
      fail(`AnnualVolumeStatsDto 缺少 ${field}`);
    }
  }
  for (const field of ['"id"', '"volumeId"', '"quarter"', '"title"', '"entryCount"']) {
    if (!chapterDto.includes(field)) {
      fail(`NotebookChapterDto 缺少 ${field}`);
    }
  }
  if (!volumeDetailDto.includes('"chapters"')) {
    fail('AnnualVolumeDetailDto 缺少 chapters');
  }
  const sealDto = JSON.stringify(document.components?.schemas?.AnnualVolumeSealDto ?? {});
  const manifestSummaryObj = document.components?.schemas?.VolumeManifestSummaryDto as
    | { properties?: Record<string, unknown> }
    | undefined;
  const manifestQuarterObj = document.components?.schemas?.VolumeManifestQuarterSummaryDto as
    | { properties?: Record<string, unknown> }
    | undefined;
  const manifestSummaryDto = JSON.stringify(manifestSummaryObj ?? {});
  const manifestQuarterDto = JSON.stringify(manifestQuarterObj ?? {});
  for (const field of [
    '"manifestHash"',
    '"canConfirm"',
    '"confirmedByMe"',
    '"counterpartConfirmed"',
    '"sealedAt"',
    '"manifestSummary"',
  ]) {
    if (!sealDto.includes(field)) {
      fail(`AnnualVolumeSealDto 缺少 ${field}`);
    }
  }
  const expectedSummaryKeys = [
    'publishedEntryCount',
    'postcardReferenceCount',
    'unlockedSurpriseCount',
    'quarters',
  ];
  const actualSummaryKeys = Object.keys(manifestSummaryObj?.properties ?? {});
  for (const field of expectedSummaryKeys) {
    if (!actualSummaryKeys.includes(field)) {
      fail(`VolumeManifestSummaryDto 缺少 ${field}`);
    }
  }
  if (actualSummaryKeys.some((key) => !expectedSummaryKeys.includes(key))) {
    fail(
      `VolumeManifestSummaryDto 存在白名单外字段: ${actualSummaryKeys.filter((k) => !expectedSummaryKeys.includes(k)).join(', ')}`,
    );
  }
  const expectedQuarterKeys = [
    'quarter',
    'chapterId',
    'title',
    'publishedEntryCount',
    'postcardReferenceCount',
    'unlockedSurpriseCount',
  ];
  const actualQuarterKeys = Object.keys(manifestQuarterObj?.properties ?? {});
  for (const field of expectedQuarterKeys) {
    if (!actualQuarterKeys.includes(field)) {
      fail(`VolumeManifestQuarterSummaryDto 缺少 ${field}`);
    }
  }
  if (actualQuarterKeys.some((key) => !expectedQuarterKeys.includes(key))) {
    fail(
      `VolumeManifestQuarterSummaryDto 存在白名单外字段: ${actualQuarterKeys.filter((k) => !expectedQuarterKeys.includes(k)).join(', ')}`,
    );
  }
  if (/\b(pending|locked|totalSurprise|payload|filename|unlockAt)\b/i.test(`${manifestSummaryDto}${manifestQuarterDto}`)) {
    fail('合册清单契约绝不含未到期附页、载荷、附件名或解锁时间字段');
  }
  if (!volumeDetailDto.includes('"seal"')) {
    fail('AnnualVolumeDetailDto 缺少 seal');
  }
  const sealPath =
    '/api/v1/memories/notebooks/spaces/{spaceId}/volumes/{volumeId}/seal-confirmations';
  const sealResponse = responseSchemaName(document, sealPath, 'post', '200');
  if (sealResponse !== 'AnnualVolumeDetailDto') {
    fail(`合册确认响应必须使用 AnnualVolumeDetailDto，实际为 ${sealResponse}`);
  }
  const bindingPath =
    '/api/v1/memories/notebooks/spaces/{spaceId}/volumes/{volumeId}/binding';
  const bindingResponse = responseSchemaName(document, bindingPath, 'patch', '200');
  if (bindingResponse !== 'AnnualVolumeDetailDto') {
    fail(`年册装帧更新响应必须使用 AnnualVolumeDetailDto，实际为 ${bindingResponse}`);
  }
  const updateBindingDto = JSON.stringify(
    document.components?.schemas?.UpdateAnnualVolumeBindingDto ?? {},
  );
  const updateChapterTitleDto = JSON.stringify(
    document.components?.schemas?.UpdateVolumeChapterTitleDto ?? {},
  );
  for (const field of [
    '"coverPreset"',
    '"title"',
    '"epigraph"',
    '"chapters"',
    '"expectedBindingRevision"',
  ]) {
    if (!updateBindingDto.includes(field)) {
      fail(`UpdateAnnualVolumeBindingDto 缺少 ${field}`);
    }
  }
  for (const field of ['"chapterId"', '"title"']) {
    if (!updateChapterTitleDto.includes(field)) {
      fail(`UpdateVolumeChapterTitleDto 缺少 ${field}`);
    }
  }
  // 同样逐个 DTO 判定：年册 / 章节只暴露封面、阶段与统计，不含正文或草稿计数。
  const volumeContracts = [
    ['NotebookShelfDto', shelfDto],
    ['AnnualVolumeDto', volumeDto],
    ['AnnualVolumeDetailDto', volumeDetailDto],
    ['AnnualVolumeSealDto', sealDto],
    ['VolumeManifestSummaryDto', manifestSummaryDto],
    ['VolumeManifestQuarterSummaryDto', manifestQuarterDto],
    ['NotebookChapterDto', chapterDto],
    ['AnnualVolumeCoverDto', coverDto],
    ['AnnualVolumeStatsDto', statsDto],
    ['UpdateAnnualVolumeBindingDto', updateBindingDto],
    ['UpdateVolumeChapterTitleDto', updateChapterTitleDto],
  ] as const;
  const forbiddenVolumeFields =
    /draft|hidden|secret|"body"\s*:|"content"\s*:|"email"\s*:|"token"\s*:|ownerId|password|session|isPublic|visibility/i;
  for (const [name, schema] of volumeContracts) {
    if (forbiddenVolumeFields.test(schema)) {
      fail(`${name} 不能包含草稿、隐藏内容、正文、邮箱、令牌或公开字段`);
    }
  }
  const volumesPath = '/api/v1/memories/notebooks/spaces/{spaceId}/volumes';
  const shelfResponse = responseSchemaName(document, volumesPath, 'get', '200');
  if (shelfResponse !== 'NotebookShelfDto') {
    fail(`书架必须使用 NotebookShelfDto，实际为 ${shelfResponse}`);
  }
  const createVolumeResponse = responseSchemaName(document, volumesPath, 'post', '201');
  if (createVolumeResponse !== 'AnnualVolumeDto') {
    fail(`年册创建响应必须使用 AnnualVolumeDto，实际为 ${createVolumeResponse}`);
  }
  const volumeDetailResponse = responseSchemaName(
    document,
    `${volumesPath}/{volumeId}`,
    'get',
    '200',
  );
  if (volumeDetailResponse !== 'AnnualVolumeDetailDto') {
    fail(`年册详情必须使用 AnnualVolumeDetailDto，实际为 ${volumeDetailResponse}`);
  }
  const chapterResponse = responseSchemaName(
    document,
    `${volumesPath}/{volumeId}/chapters/{chapterId}`,
    'get',
    '200',
  );
  if (chapterResponse !== 'NotebookChapterDto') {
    fail(`章节框架必须使用 NotebookChapterDto，实际为 ${chapterResponse}`);
  }

  // 书页 DTO 允许 content / body（这是书内正文），但仍禁止凭据、公开字段与草稿计数。
  const entryDto = JSON.stringify(document.components?.schemas?.NotebookEntryDto ?? {});
  const entryListDto = JSON.stringify(
    document.components?.schemas?.NotebookEntryListDto ?? {},
  );
  const createEntryDto = JSON.stringify(
    document.components?.schemas?.CreateNotebookEntryDto ?? {},
  );
  const updateEntryDto = JSON.stringify(
    document.components?.schemas?.UpdateNotebookEntryDto ?? {},
  );
  for (const field of [
    '"id"',
    '"kind"',
    '"state"',
    '"title"',
    '"content"',
    '"body"',
    '"parentEntryId"',
    '"revision"',
    '"isMine"',
    '"placedAt"',
    '"placementKey"',
    '"publishedAt"',
  ]) {
    if (!entryDto.includes(field)) {
      fail(`NotebookEntryDto 缺少 ${field}`);
    }
  }
  if (!entryListDto.includes('"items"')) {
    fail('NotebookEntryListDto 缺少 items');
  }
  if (!createEntryDto.includes('"content"')) {
    fail('CreateNotebookEntryDto 缺少 content');
  }
  if (!updateEntryDto.includes('"expectedRevision"')) {
    fail('UpdateNotebookEntryDto 缺少 expectedRevision');
  }
  const entryContract = [entryDto, entryListDto, createEntryDto, updateEntryDto].join('');
  if (
    /"email"\s*:|"token"\s*:|"password"\s*:|ownerId|"session"\s*:|isPublic|visibility|draftCount|hiddenCount/i.test(
      entryContract,
    )
  ) {
    fail('书页契约不能包含邮箱、令牌、密码、会话、公开字段或草稿 / 隐藏内容计数');
  }
  const entriesPath = `${volumesPath}/{volumeId}/entries`;
  const entryListResponse = responseSchemaName(document, entriesPath, 'get', '200');
  if (entryListResponse !== 'NotebookEntryListDto') {
    fail(`书页列表必须使用 NotebookEntryListDto，实际为 ${entryListResponse}`);
  }
  const createEntryResponse = responseSchemaName(document, entriesPath, 'post', '201');
  if (createEntryResponse !== 'NotebookEntryDto') {
    fail(`书页创建响应必须使用 NotebookEntryDto，实际为 ${createEntryResponse}`);
  }
  const entryDetailResponse = responseSchemaName(
    document,
    `${entriesPath}/{entryId}`,
    'get',
    '200',
  );
  if (entryDetailResponse !== 'NotebookEntryDto') {
    fail(`书页详情必须使用 NotebookEntryDto，实际为 ${entryDetailResponse}`);
  }
  const updateEntryResponse = responseSchemaName(
    document,
    `${entriesPath}/{entryId}`,
    'patch',
    '200',
  );
  if (updateEntryResponse !== 'NotebookEntryDto') {
    fail(`书页编辑响应必须使用 NotebookEntryDto，实际为 ${updateEntryResponse}`);
  }
  const publishEntryResponse = responseSchemaName(
    document,
    `${entriesPath}/{entryId}/publish`,
    'post',
    '200',
  );
  if (publishEntryResponse !== 'NotebookEntryDto') {
    fail(`书页发布响应必须使用 NotebookEntryDto，实际为 ${publishEntryResponse}`);
  }

  // MEM2-11 隐藏附页：请求不得提交接收人 / UTC 解锁时间 / 载荷之外的授权事实；
  // 普通条目摘要必须不含秘密载荷；附页读取端点必须走独立 DTO。
  const createSurpriseDto = JSON.stringify(
    document.components?.schemas?.CreateNotebookSurpriseDto ?? {},
  );
  const updateSurpriseDto = JSON.stringify(
    document.components?.schemas?.UpdateNotebookSurpriseDto ?? {},
  );
  const surpriseRequests = [createSurpriseDto, updateSurpriseDto].join('');
  if (/"recipientId"\s*:|"unlockAt"\s*:|"payload"\s*:/.test(surpriseRequests)) {
    fail('附页请求不得提交接收人、UTC 解锁时间或秘密载荷字段');
  }
  if (!createSurpriseDto.includes('"localDateTime"') || !createSurpriseDto.includes('"timezone"')) {
    fail('附页创建必须提交本地日期时间与 IANA 时区');
  }
  const surpriseSummary = JSON.stringify(
    document.components?.schemas?.NotebookSurpriseSummaryDto ?? {},
  );
  if (!surpriseSummary.includes('"unlocked"') || /"payload"\s*:/.test(surpriseSummary)) {
    fail('书页里的附页摘要只能含 id / unlocked / 有授权的解锁时间');
  }
  if (!entryDto.includes('"surprise"')) {
    fail('NotebookEntryDto 缺少 surprise 摘要字段');
  }
  const surpriseCreatePath = `${entriesPath}/{entryId}/surprises`;
  if (
    responseSchemaName(document, surpriseCreatePath, 'post', '201') !== 'NotebookSurpriseDto'
  ) {
    fail('创建隐藏附页必须返回 NotebookSurpriseDto');
  }
  const surpriseDetailPath = `${volumesPath}/{volumeId}/surprises/{surpriseId}`;
  for (const method of ['get', 'patch'] as const) {
    if (
      responseSchemaName(document, surpriseDetailPath, method, '200') !== 'NotebookSurpriseDto'
    ) {
      fail(`隐藏附页 ${method.toUpperCase()} 必须返回 NotebookSurpriseDto`);
    }
  }

  const memoryListSchemaName = responseSchemaName(
    document,
    '/api/v1/memories/personal',
    'get',
    '200',
  );
  if (memoryListSchemaName !== 'PersonalMemoryListDto') {
    fail(`个人记忆列表响应必须使用 PersonalMemoryListDto，实际为 ${memoryListSchemaName}`);
  }
  const memoryCreateSchemaName = responseSchemaName(
    document,
    '/api/v1/memories/personal',
    'post',
    '201',
  );
  if (memoryCreateSchemaName !== 'PersonalMemoryDto') {
    fail(`个人记忆创建响应必须使用 PersonalMemoryDto，实际为 ${memoryCreateSchemaName}`);
  }
  const memoryUpdateSchemaName = responseSchemaName(
    document,
    '/api/v1/memories/personal/{id}',
    'patch',
    '200',
  );
  if (memoryUpdateSchemaName !== 'PersonalMemoryDto') {
    fail(`个人记忆更新响应必须使用 PersonalMemoryDto，实际为 ${memoryUpdateSchemaName}`);
  }

  const diarySummarySchema = JSON.stringify(
    document.components?.schemas?.DiarySummaryDto ?? {},
  );
  const diaryDetailSchema = JSON.stringify(
    document.components?.schemas?.DiaryDetailDto ?? {},
  );
  const diaryPostcardSchema = JSON.stringify(
    document.components?.schemas?.DiaryPostcardDto ?? {},
  );
  const diaryListSchema = JSON.stringify(document.components?.schemas?.DiaryListDto ?? {});
  const diarySchema = `${diarySummarySchema}${diaryDetailSchema}${diaryPostcardSchema}${diaryListSchema}`;

  for (const field of [
    '"id"',
    '"passageId"',
    '"topic"',
    '"leftCity"',
    '"rightCity"',
    '"leftSentAt"',
    '"rightSentAt"',
    '"createdAt"',
  ]) {
    if (!diarySummarySchema.includes(field)) {
      fail(`DiarySummaryDto 缺少 ${field}`);
    }
  }
  if (diarySummarySchema.includes('"body"') || diaryListSchema.includes('"body"')) {
    fail('双城日记列表不能包含正文');
  }
  for (const field of [
    '"id"',
    '"senderNickname"',
    '"body"',
    '"sentAt"',
    '"deliveredAt"',
    '"city"',
  ]) {
    if (!diaryPostcardSchema.includes(field)) {
      fail(`DiaryPostcardDto 缺少 ${field}`);
    }
  }
  if (!diaryDetailSchema.includes('"left"') || !diaryDetailSchema.includes('"right"')) {
    fail('DiaryDetailDto 必须包含 left 与 right');
  }
  if (
    /"email"\s*:|ownerId|userId|centroidLat|centroidLon|password|session/i.test(diarySchema)
  ) {
    fail('双城日记契约不能包含 email、用户 ID、坐标、密码或会话字段');
  }

  const diaryListSchemaName = responseSchemaName(
    document,
    '/api/v1/memories/diaries',
    'get',
    '200',
  );
  if (diaryListSchemaName !== 'DiaryListDto') {
    fail(`双城日记列表响应必须使用 DiaryListDto，实际为 ${diaryListSchemaName}`);
  }
  const diaryDetailSchemaName = responseSchemaName(
    document,
    '/api/v1/memories/diaries/{id}',
    'get',
    '200',
  );
  if (diaryDetailSchemaName !== 'DiaryDetailDto') {
    fail(`双城日记详情响应必须使用 DiaryDetailDto，实际为 ${diaryDetailSchemaName}`);
  }

  const invitationSchema = JSON.stringify(
    document.components?.schemas?.InvitationDto ?? {},
  );
  const invitationListSchema = JSON.stringify(
    document.components?.schemas?.InvitationListDto ?? {},
  );
  const invitationStorySchema = JSON.stringify(
    document.components?.schemas?.InvitationStoryDto ?? {},
  );
  const invitationCounterpartSchema = JSON.stringify(
    document.components?.schemas?.InvitationCounterpartDto ?? {},
  );
  const invitationPreviousSchema = JSON.stringify(
    document.components?.schemas?.InvitationPreviousPassageDto ?? {},
  );
  const invitationCreateSchema = JSON.stringify(
    document.components?.schemas?.CreateInvitationDto ?? {},
  );
  const continuationCreateSchema = JSON.stringify(
    document.components?.schemas?.CreateContinuationInvitationDto ?? {},
  );
  const invitationActionSchema = JSON.stringify(
    document.components?.schemas?.InvitationActionResponseDto ?? {},
  );
  const encounterCreateSchema = JSON.stringify(
    document.components?.schemas?.CreateEncounterInvitationDto ?? {},
  );
  const invitationAll = `${invitationSchema}${invitationListSchema}${invitationStorySchema}${invitationCounterpartSchema}${invitationPreviousSchema}${invitationCreateSchema}${continuationCreateSchema}${invitationActionSchema}`;

  for (const field of [
    '"id"',
    '"direction"',
    '"state"',
    '"kind"',
    '"topic"',
    '"story"',
    '"previousPassage"',
    '"counterpart"',
    '"passageId"',
    '"hasEscrowedLetter"',
  ]) {
    if (!invitationSchema.includes(field)) {
      fail(`InvitationDto 缺少 ${field}`);
    }
  }
  if (!invitationListSchema.includes('"incoming"') || !invitationListSchema.includes('"outgoing"')) {
    fail('InvitationListDto 缺少 incoming/outgoing');
  }
  // 已结束邀请需要能跳回由此建立的共途；passageId 必须是字符串而非空对象。
  const passageIdProp = (
    document.components?.schemas?.InvitationDto as
      | { properties?: Record<string, { type?: string }> }
      | undefined
  )?.properties?.passageId;
  if (passageIdProp?.type !== 'string') {
    fail('InvitationDto.passageId 必须是字符串类型（缺 type 会退化成空对象）');
  }
  const invitationListParams = JSON.stringify(
    document.paths?.['/api/v1/invitations']?.get?.parameters ?? [],
  );
  if (!invitationListParams.includes('"name":"state"')) {
    fail('GET /invitations 缺少 state 查询参数');
  }
  if (!invitationListParams.includes('"PENDING"') || !invitationListParams.includes('"CLOSED"')) {
    fail('GET /invitations 的 state 必须限定为 PENDING | CLOSED');
  }
  if (!invitationStorySchema.includes('"title"') || !invitationCounterpartSchema.includes('"nickname"')) {
    fail('邀请故事或对方契约缺少标题/昵称');
  }
  if (!invitationCreateSchema.includes('"storyId"') || !invitationCreateSchema.includes('"topic"')) {
    fail('CreateInvitationDto 缺少 storyId 或 topic');
  }
  if (
    !invitationCreateSchema.includes('"firstLetterBody"') ||
    !continuationCreateSchema.includes('"firstLetterBody"') ||
    !encounterCreateSchema.includes('"firstLetterBody"')
  ) {
    fail('故事/续程/相遇创建邀请契约必须支持可选 firstLetterBody');
  }
  if (invitationSchema.includes('firstLetterBody')) {
    fail('InvitationDto 响应不能暴露 firstLetterBody');
  }
  if (invitationCreateSchema.includes('"receiverId"')) {
    fail('CreateInvitationDto 不能接受 receiverId，接收者必须由故事作者解析');
  }
  if (
    !continuationCreateSchema.includes('"topic"') ||
    continuationCreateSchema.includes('"storyId"') ||
    continuationCreateSchema.includes('"previousPassageId"')
  ) {
    fail('CreateContinuationInvitationDto 只接受 topic，来源由路径解析');
  }
  if (
    /"email"\s*:|"body"\s*:|authorId|ownerId|centroidLat|centroidLon|password|session|receiverId/i.test(
      invitationAll,
    )
  ) {
    fail('邀请契约不能包含 email、正文、作者 ID、坐标、密码或会话字段');
  }

  const invitationListSchemaName = responseSchemaName(
    document,
    '/api/v1/invitations',
    'get',
    '200',
  );
  if (invitationListSchemaName !== 'InvitationListDto') {
    fail(`邀请列表响应必须使用 InvitationListDto，实际为 ${invitationListSchemaName}`);
  }
  const invitationCreateSchemaName = responseSchemaName(
    document,
    '/api/v1/invitations',
    'post',
    '201',
  );
  if (invitationCreateSchemaName !== 'InvitationDto') {
    fail(`邀请创建响应必须使用 InvitationDto，实际为 ${invitationCreateSchemaName}`);
  }
  const continuationCreateResponse = responseSchemaName(
    document,
    '/api/v1/passages/{id}/continue',
    'post',
    '201',
  );
  if (continuationCreateResponse !== 'InvitationDto') {
    fail(`续程创建响应必须使用 InvitationDto，实际为 ${continuationCreateResponse}`);
  }
  const invitationAcceptSchemaName = responseSchemaName(
    document,
    '/api/v1/invitations/{id}/accept',
    'post',
    '200',
  );
  if (invitationAcceptSchemaName !== 'PassageSummaryDto') {
    fail(`邀请接受响应必须使用 PassageSummaryDto，实际为 ${invitationAcceptSchemaName}`);
  }
  for (const action of ['decline', 'cancel']) {
    const schemaName = responseSchemaName(
      document,
      `/api/v1/invitations/{id}/${action}`,
      'post',
      '200',
    );
    if (schemaName !== 'InvitationActionResponseDto') {
      fail(`邀请 ${action} 响应必须使用 InvitationActionResponseDto，实际为 ${schemaName}`);
    }
  }

  const storyInviteOptInSchema = JSON.stringify(
    document.components?.schemas?.StoryInviteOptInDto ?? {},
  );
  const storyInviteOptInResponseSchema = JSON.stringify(
    document.components?.schemas?.StoryInviteOptInResponseDto ?? {},
  );
  if (!storyInviteOptInSchema.includes('acceptsPassageInvites')) {
    fail('StoryInviteOptInDto 缺少 acceptsPassageInvites');
  }
  if (!storyInviteOptInResponseSchema.includes('acceptsPassageInvites')) {
    fail('StoryInviteOptInResponseDto 缺少 acceptsPassageInvites');
  }
  if (!publicDetailSchema.includes('acceptsPassageInvites')) {
    fail('PublicStoryDetailDto 必须返回 acceptsPassageInvites');
  }
  if (!ownStorySchema.includes('acceptsPassageInvites')) {
    fail('OwnStoryDto 必须返回 acceptsPassageInvites');
  }

  const decisionSchema = JSON.stringify(
    document.components?.schemas?.StoryDecisionDto ?? {},
  );
  if (!decisionSchema.includes('APPROVE') || !decisionSchema.includes('REJECT') || !decisionSchema.includes('REMOVE')) {
    fail('故事决策契约缺少 APPROVE/REJECT/REMOVE');
  }

  const notificationListSchemaName = responseSchemaName(
    document,
    '/api/v1/notifications',
    'get',
    '200',
  );
  if (notificationListSchemaName !== 'NotificationListDto') {
    fail(`通知列表响应必须使用 NotificationListDto，实际为 ${notificationListSchemaName}`);
  }
  const notificationUnreadSchemaName = responseSchemaName(
    document,
    '/api/v1/notifications/unread-count',
    'get',
    '200',
  );
  if (notificationUnreadSchemaName !== 'NotificationUnreadCountDto') {
    fail(`未读数响应必须使用 NotificationUnreadCountDto，实际为 ${notificationUnreadSchemaName}`);
  }
  const notificationDismissSchemaName = responseSchemaName(
    document,
    '/api/v1/notifications/{id}/dismiss',
    'post',
    '200',
  );
  if (notificationDismissSchemaName !== 'NotificationDismissResponseDto') {
    fail(
      `标记已处理响应必须使用 NotificationDismissResponseDto，实际为 ${notificationDismissSchemaName}`,
    );
  }

  const notificationSchema = JSON.stringify(
    document.components?.schemas?.NotificationDto ?? {},
  );
  const notificationTargetSchema = JSON.stringify(
    document.components?.schemas?.NotificationTargetDto ?? {},
  );
  const notificationListSchema = JSON.stringify(
    document.components?.schemas?.NotificationListDto ?? {},
  );
  const notificationAll = `${notificationSchema}${notificationTargetSchema}${notificationListSchema}`;
  for (const field of ['"id"', '"kind"', '"target"', '"createdAt"', '"dismissedAt"']) {
    if (!notificationSchema.includes(field)) {
      fail(`NotificationDto 缺少 ${field}`);
    }
  }
  const notificationTargetObj = document.components?.schemas?.NotificationTargetDto as
    | { properties?: Record<string, unknown>; required?: string[] }
    | undefined;
  const targetPropKeys = Object.keys(notificationTargetObj?.properties ?? {});
  const expectedTargetKeys = ['type', 'id', 'spaceId', 'volumeId'];
  for (const key of expectedTargetKeys) {
    if (!targetPropKeys.includes(key)) {
      fail(`NotificationTargetDto 缺少字段 ${key}`);
    }
  }
  if (targetPropKeys.some((key) => !expectedTargetKeys.includes(key))) {
    fail(
      `NotificationTargetDto 存在白名单外字段: ${targetPropKeys.filter((k) => !expectedTargetKeys.includes(k)).join(', ')}`,
    );
  }
  const requiredTargetKeys = notificationTargetObj?.required ?? [];
  if (requiredTargetKeys.includes('spaceId') || requiredTargetKeys.includes('volumeId')) {
    fail('NotificationTargetDto.spaceId 与 volumeId 必须保持可选（仅 NOTEBOOK_ENTRY 成员通知附带）');
  }
  if (!notificationListSchema.includes('"unreadCount"') || !notificationListSchema.includes('"nextCursor"')) {
    fail('NotificationListDto 缺少 unreadCount 或 nextCursor');
  }
  const notificationListParams = (
    document.paths['/api/v1/notifications']?.get as OpenApiOperation | undefined
  )?.parameters;
  const notificationParamNames = (notificationListParams ?? []).map((param) => param.name);
  for (const name of ['cursor', 'limit']) {
    if (!notificationParamNames.includes(name)) {
      fail(`通知列表接口缺少 ${name} 查询参数`);
    }
  }
  if (!notificationSchema.includes('STORY_REVIEW_DECIDED')) {
    fail('NotificationDto 的 kind 必须包含 STORY_REVIEW_DECIDED');
  }
  if (!notificationTargetSchema.includes('STORY')) {
    fail('NotificationTargetDto 的 type 必须包含 STORY');
  }
  if (!notificationSchema.includes('ACCOUNT_SECURITY')) {
    fail('NotificationDto 的 kind 必须包含 ACCOUNT_SECURITY');
  }
  if (!notificationTargetSchema.includes('ACCOUNT')) {
    fail('NotificationTargetDto 的 type 必须包含 ACCOUNT');
  }
  if (!notificationSchema.includes('POSTCARD_RESTRICTED')) {
    fail('NotificationDto 的 kind 必须包含 POSTCARD_RESTRICTED');
  }
  // PASS3-04A + ROLES-P1-05：13 种通知类型与 12 种目标类型全部进入契约。
  for (const kind of [
    'PASSAGE_INVITATION_RECEIVED',
    'PASSAGE_INVITATION_RESPONDED',
    'INVITATION_CANCELLED_SOURCE_INVALID',
    'PENPAL_CONSENT_REQUESTED',
    'SHARED_SPACE_INVITED',
    'VOLUME_SEAL_INVALIDATED',
    'DIARY_PAGE_CREATED',
    'REPORT_RESOLVED',
    'NOTEBOOK_SURPRISE_UNLOCKED',
  ]) {
    if (!notificationSchema.includes(kind)) {
      fail(`NotificationDto 的 kind 必须包含 ${kind}`);
    }
  }
  for (const targetType of [
    'SYSTEM',
    'PASSAGE',
    'INVITATION',
    'PENPAL',
    'SHARED_SPACE',
    'ANNUAL_VOLUME',
    'DIARY',
    'REPORT',
    'NOTEBOOK_ENTRY',
  ]) {
    if (!notificationTargetSchema.includes(targetType)) {
      fail(`NotificationTargetDto 的 type 必须包含 ${targetType}`);
    }
  }
  if (notificationSchema.includes('deliverAfter') || notificationSchema.includes('eventKey')) {
    fail('NotificationDto 不得暴露 deliverAfter 或 eventKey（防侧信道与去重键仅库内使用）');
  }
  if (
    /"body"\s*:|"nickname"\s*:|"senderId"\s*:|"sender"\s*:|"email"\s*:|"city"\s*:|"payload"\s*:|"filename"\s*:|"title"\s*:|"authorId"\s*:|"surpriseId"\s*:|"mediaId"\s*:|"unlockAt"\s*:|payloadJson|centroidLat|centroidLon|password|session|token/i.test(
      notificationAll,
    )
  ) {
    fail('通知契约不能包含正文、载荷、附件名、标题、附页/媒体/作者 ID、解锁时间、昵称、寄件人、email、城市、坐标、密码或会话字段');
  }

  const adminUserSchema = JSON.stringify(document.components?.schemas?.AdminUserDto ?? {});
  const adminUserListSchema = JSON.stringify(
    document.components?.schemas?.AdminUserListDto ?? {},
  );
  const adminSessionSchema = JSON.stringify(document.components?.schemas?.AdminSessionDto ?? {});
  const adminMeSchema = JSON.stringify(document.components?.schemas?.AdminMeDto ?? {});
  const adminAccountSchema = JSON.stringify(document.components?.schemas?.AdminAccountDto ?? {});
  const adminAccountListSchema = JSON.stringify(
    document.components?.schemas?.AdminAccountListDto ?? {},
  );
  const createAdminSchema = JSON.stringify(
    document.components?.schemas?.CreateAdminAccountDto ?? {},
  );
  const updateAdminSchema = JSON.stringify(
    document.components?.schemas?.UpdateAdminAccountDto ?? {},
  );

  for (const field of ['"id"', '"nickname"', '"createdAt"']) {
    if (!adminUserSchema.includes(field)) {
      fail(`AdminUserDto 缺少 ${field}`);
    }
  }
  if (/"role"\s*:/.test(adminUserSchema)) {
    fail('后台前台用户检索契约不能包含角色（C 端已无角色）');
  }
  if (/"email"/i.test(adminUserSchema) || /"email"/i.test(adminUserListSchema)) {
    fail('后台用户列表契约不能包含 email');
  }
  if (!adminUserListSchema.includes('"nextCursor"')) {
    fail('AdminUserListDto 缺少 nextCursor');
  }

  const restrictionOrderSchema = JSON.stringify(
    document.components?.schemas?.RestrictionOrderDto ?? {},
  );
  const userRestrictionsSchema = JSON.stringify(
    document.components?.schemas?.UserRestrictionsDto ?? {},
  );
  for (const field of [
    '"id"',
    '"userId"',
    '"type"',
    '"reasonCode"',
    '"startsAt"',
    '"expiresAt"',
    '"liftedAt"',
    '"liftedReason"',
    '"actorAdminId"',
    '"actorAdminName"',
    '"liftedByAdminId"',
    '"liftedByAdminName"',
    '"createdAt"',
  ]) {
    if (!restrictionOrderSchema.includes(field)) {
      fail(`RestrictionOrderDto 缺少 ${field}`);
    }
  }
  for (const type of ['POSTING_RESTRICTED', 'INVITE_RESTRICTED', 'LOGIN_SUSPENDED']) {
    if (!restrictionOrderSchema.includes(type)) {
      fail(`RestrictionOrderDto 类型枚举缺少 ${type}`);
    }
  }
  if (/"email"/i.test(restrictionOrderSchema) || /passwordHash/i.test(restrictionOrderSchema)) {
    fail('限制单契约不能包含 email 或 passwordHash');
  }
  for (const field of ['"active"', '"history"']) {
    if (!userRestrictionsSchema.includes(field)) {
      fail(`UserRestrictionsDto 缺少 ${field}`);
    }
  }
  const liftPath = document.paths['/api/v1/admin/restrictions/{id}/lift'];
  if (!liftPath?.post) {
    fail('限制单解除必须是 POST /api/v1/admin/restrictions/{id}/lift');
  }
  const restrictionsPath = document.paths['/api/v1/admin/users/{id}/restrictions'];
  if (!restrictionsPath?.get || !restrictionsPath?.post) {
    fail('限制单读取与签发必须共用 /api/v1/admin/users/{id}/restrictions 的 GET/POST');
  }

  for (const field of ['"id"', '"displayName"', '"role"']) {
    if (!adminSessionSchema.includes(field)) {
      fail(`AdminSessionDto 缺少 ${field}`);
    }
  }
  if (/"email"\s*:/.test(adminSessionSchema)) {
    fail('AdminSessionDto 不能包含 email（只有 /admin/auth/me 返回本人邮箱）');
  }
  for (const role of ['SUPER_ADMIN', 'CONTENT_MODERATOR']) {
    if (!adminSessionSchema.includes(role) || !adminAccountSchema.includes(role)) {
      fail(`管理员契约必须包含 ${role} 角色`);
    }
  }
  if (/"enum":\s*\[[^\]]*"ADMIN"/.test(adminSessionSchema + adminAccountSchema)) {
    fail('管理员角色枚举不能再包含旧的 ADMIN');
  }
  if (!/"email"\s*:/.test(adminMeSchema)) {
    fail('AdminMeDto 必须包含本人 email');
  }
  for (const field of ['"id"', '"displayName"', '"role"', '"isActive"', '"createdAt"']) {
    if (!adminAccountSchema.includes(field)) {
      fail(`AdminAccountDto 缺少 ${field}`);
    }
  }
  if (/"email"\s*:|passwordHash/i.test(adminAccountSchema + adminAccountListSchema)) {
    fail('管理员账号池契约不能包含 email 或 passwordHash');
  }
  for (const field of ['"email"', '"password"', '"displayName"']) {
    if (!createAdminSchema.includes(field)) {
      fail(`CreateAdminAccountDto 缺少 ${field}`);
    }
  }
  for (const field of ['"role"', '"isActive"']) {
    if (!updateAdminSchema.includes(field)) {
      fail(`UpdateAdminAccountDto 缺少 ${field}`);
    }
  }
  for (const legacy of ['UpdateUserRoleDto', 'RoleChangeDto', 'RoleChangeActorDto', 'RoleChangeListDto']) {
    if (document.components?.schemas?.[legacy]) {
      fail(`旧角色契约 ${legacy} 必须随单表角色一起移除`);
    }
  }

  const adminUserParams = (
    document.paths['/api/v1/admin/users']?.get as OpenApiOperation | undefined
  )?.parameters;
  const adminUserParamNames = (adminUserParams ?? []).map((param) => param.name);
  for (const name of ['query', 'cursor', 'limit']) {
    if (!adminUserParamNames.includes(name)) {
      fail(`后台用户列表缺少 ${name} 查询参数`);
    }
  }

  // MEM2-10：结束书房与作者撤回只增加两个动作端点；不得新增阶段或条目状态枚举。
  const sharedSpaceEndedSchema = JSON.stringify(
    document.components?.schemas?.SharedSpaceDto ?? {},
  );
  if (!sharedSpaceEndedSchema.includes('"endedAt"')) {
    fail('SharedSpaceDto 缺少 endedAt（结束时间只由服务端写入）');
  }
  const entrySchemaObject = document.components?.schemas?.NotebookEntryDto as
    | { required?: string[]; properties?: Record<string, { type?: string }> }
    | undefined;
  if (
    entrySchemaObject?.properties?.withdrawn?.type !== 'boolean' ||
    !Object.keys(entrySchemaObject.properties).includes('withdrawnAt')
  ) {
    fail('NotebookEntryDto 缺少 withdraw 覆盖层字段（withdrawn / withdrawnAt）');
  }
  // 撤回占位用空串 / 空文档表达，不把原本必填字段弱化成 nullable。
  for (const field of ['title', 'body', 'content']) {
    if (!(entrySchemaObject?.required ?? []).includes(field)) {
      fail(`NotebookEntryDto 的 ${field} 必须保持必填，撤回占位不得弱化既有契约`);
    }
  }
  const entrySchemaJson = JSON.stringify(entrySchemaObject ?? {});
  if (entrySchemaJson.includes('WITHDRAWN')) {
    fail('撤回不得新增条目状态枚举；它只是 withdrawnAt 访问覆盖层');
  }

  // ROLES-P1-03：POST /api/v1/stories/{id}/privacy-check 必须声明脱敏风险预检响应字段且不暴露原文。
  const privacyCheckOp = document.paths['/api/v1/stories/{id}/privacy-check']?.post as
    | (OpenApiOperation & { responses?: Record<string, unknown> })
    | undefined;
  if (!privacyCheckOp) {
    fail('缺少 POST /api/v1/stories/{id}/privacy-check');
  }
  const privacyCheck200 = JSON.stringify(privacyCheckOp.responses?.['200'] ?? {});
  if (!privacyCheck200.includes('StoryPrivacyCheckResponseDto')) {
    fail('POST /api/v1/stories/{id}/privacy-check 的 200 响应必须引用 StoryPrivacyCheckResponseDto');
  }
  const privacyCheckSecurity = JSON.stringify(privacyCheckOp.security ?? []);
  if (privacyCheckSecurity.includes('admin_token')) {
    fail('POST /api/v1/stories/{id}/privacy-check 不得使用 admin_token 鉴权');
  }
  const privacyCheckSchema = JSON.stringify(
    document.components?.schemas?.StoryPrivacyCheckResponseDto ?? {},
  );
  for (const field of ['"hasRisk"', '"privacyFlags"', '"findings"']) {
    if (!privacyCheckSchema.includes(field)) {
      fail(`StoryPrivacyCheckResponseDto 缺少 ${field}`);
    }
  }
  const privacyFindingObject = document.components?.schemas?.StoryPrivacyFindingDto as
    | { properties?: Record<string, unknown> }
    | undefined;
  const privacyFindingKeys = Object.keys(privacyFindingObject?.properties ?? {});
  for (const field of ['category', 'flag', 'field', 'start', 'end', 'suggestion']) {
    if (!privacyFindingKeys.includes(field)) {
      fail(`StoryPrivacyFindingDto 缺少字段 ${field}`);
    }
  }
  for (const forbidden of ['raw', 'text', 'matched', 'excerpt', 'body']) {
    if (privacyFindingKeys.includes(forbidden)) {
      fail(`StoryPrivacyFindingDto 不得包含原文回显字段 ${forbidden}`);
    }
  }

  // ROLES-P1-06（U-18）：私人手记与年度书册脱敏静态归档导出只读、只认 user_token 且剥离私密标识。
  const exportEndpoints = [
    ['/api/v1/memories/personal/export', 'PersonalMemoryExportDto'],
    ['/api/v1/memories/notebooks/spaces/{spaceId}/volumes/{volumeId}/export', 'NotebookVolumeExportDto'],
  ] as const;
  for (const [exportPath, expectedSchema] of exportEndpoints) {
    const pathItem = document.paths[exportPath] as Record<string, unknown> | undefined;
    if (!pathItem?.get) {
      fail(`缺少 GET ${exportPath}`);
    }
    for (const method of ['post', 'put', 'patch', 'delete']) {
      if (pathItem[method]) {
        fail(`${exportPath} 必须只读，禁止 ${method.toUpperCase()} 方法`);
      }
    }
    if (responseSchemaName(document, exportPath, 'get', '200') !== expectedSchema) {
      fail(`GET ${exportPath} 200 响应必须使用 ${expectedSchema}`);
    }
    const opJson = JSON.stringify(pathItem.get);
    if ((!opJson.includes('"cookie"') && !opJson.includes('user_token')) || opJson.includes('admin_token')) {
      fail(`GET ${exportPath} 只允许 C 端认证 Cookie，不得接受 admin_token`);
    }
  }

  const personalExportSchema = JSON.stringify(
    document.components?.schemas?.PersonalMemoryExportDto ?? {},
  );
  const personalExportItemSchema = JSON.stringify(
    document.components?.schemas?.PersonalMemoryExportItemDto ?? {},
  );
  for (const field of ['"schemaVersion"', '"archiveType"', '"exportedAt"', '"scopeNote"', '"totalCount"', '"items"', '"markdown"']) {
    if (!personalExportSchema.includes(field)) {
      fail(`PersonalMemoryExportDto 缺少 ${field}`);
    }
  }
  for (const field of ['"id"', '"title"', '"body"', '"createdAt"', '"updatedAt"']) {
    if (!personalExportItemSchema.includes(field)) {
      fail(`PersonalMemoryExportItemDto 缺少 ${field}`);
    }
  }

  const volumeExportSchema = JSON.stringify(
    document.components?.schemas?.NotebookVolumeExportDto ?? {},
  );
  const volumeExportMetaSchema = JSON.stringify(
    document.components?.schemas?.NotebookVolumeExportMetaDto ?? {},
  );
  const volumeExportItemSchema = JSON.stringify(
    document.components?.schemas?.NotebookVolumeExportItemDto ?? {},
  );
  for (const field of ['"schemaVersion"', '"archiveType"', '"exportedAt"', '"scopeNote"', '"volume"', '"chapters"', '"items"', '"markdown"']) {
    if (!volumeExportSchema.includes(field)) {
      fail(`NotebookVolumeExportDto 缺少 ${field}`);
    }
  }
  for (const state of ['SEALED', 'FROZEN_UNSEALED', 'CLOSED_UNSEALED']) {
    if (!volumeExportMetaSchema.includes(state)) {
      fail(`NotebookVolumeExportMetaDto 缺少终态 ${state}`);
    }
  }
  if (volumeExportMetaSchema.includes('"OPEN"') || volumeExportMetaSchema.includes('"GRACE"')) {
    fail('NotebookVolumeExportMetaDto.lifecycleState 只能包含终态，不得包含 OPEN / GRACE');
  }
  for (const field of ['"itemType"', '"kind"', '"title"', '"body"', '"withdrawn"', '"available"', '"redacted"', '"surprise"']) {
    if (!volumeExportItemSchema.includes(field)) {
      fail(`NotebookVolumeExportItemDto 缺少 ${field}`);
    }
  }

  const allExportSchemas = JSON.stringify({
    personal: document.components?.schemas?.PersonalMemoryExportDto ?? {},
    personalItem: document.components?.schemas?.PersonalMemoryExportItemDto ?? {},
    volume: document.components?.schemas?.NotebookVolumeExportDto ?? {},
    volumeMeta: document.components?.schemas?.NotebookVolumeExportMetaDto ?? {},
    volumeChapter: document.components?.schemas?.NotebookVolumeExportChapterDto ?? {},
    volumeItem: document.components?.schemas?.NotebookVolumeExportItemDto ?? {},
    volumeSurprise: document.components?.schemas?.NotebookVolumeExportSurpriseDto ?? {},
  });
  if (
    /"(ownerId|userId|authorId|partnerId|counterpartId|email|mediaId|storageKey|surpriseId|postcardId|payloadJson|blocked|blockedAt|draft|password|token|session|isPublic|shareUrl)"\s*:/.test(
      allExportSchemas,
    )
  ) {
    fail('U-18 导出归档契约严禁包含用户/媒体/附页/明信片标识、封锁标记、草稿或公开分享字段');
  }

  const committed = readFileSync(clientPath, 'utf8').replace(/\r\n/g, '\n');
  const fresh = readFileSync(generatedPath, 'utf8').replace(/\r\n/g, '\n');

  if (committed !== fresh) {
    const committedLines = committed.split('\n');
    const freshLines = fresh.split('\n');
    const diffIndex = committedLines.findIndex((line, index) => line !== freshLines[index]);
    fail(
      `客户端生成产物与 OpenAPI 不一致（首个差异行 ${diffIndex + 1}）。请运行 pnpm api-client:generate 并提交结果。`,
    );
  }

  process.stdout.write(
    [
      '[contract] PASS: OpenAPI 路径齐全且不含密码字段',
      '[contract] PASS: 注册/登录响应引用 AuthSessionUserDto（无 email），/auth/me 引用 AuthUserDto',
      '[contract] PASS: 城市契约不含经纬度，资料契约不含 email',
      `[contract] PASS: ${expectedPaths.length} 条路径与 Cookie 安全方案已验证`,
      '[contract] PASS: packages/api-client/src/generated.ts 与当前 OpenAPI 完全一致',
      '',
    ].join('\n'),
  );
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
