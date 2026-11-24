# RELEASE-01 · 生产上传硬闸门与媒体目录安全配置

状态：**DONE**（2026-11-18）。`VERIFY_TASK=RELEASE-01 E2E_TASK=RELEASE-01 pnpm verify` **11/11 PASS、每步 exit 0**（`artifacts/verification/RELEASE-01/verify/2026-11-18T00-13-58-154Z/`）。

来源：用户 2026-11-18 批准的 RELEASE-01 票据（发布阻塞项 Q4/Q5 的工程前置）。上游：`tasks/release-gate/2026-11-18-discover.md`（B-17 / B-11-S3）、`docs/adr/0008-media-upload-implementation.md`。

## 1. 授权范围

- 服务端 fail-closed 上传开关，生产默认关闭，测试 / 开发显式开启；覆盖所有上传与创建资产入口。
- 关闭上传后，已授权历史媒体仍可读取。
- 媒体目录显式化：生产未配置 `MEDIA_STORAGE_DIR` 时拒绝启动，不得回落系统临时目录。
- 不混入对象存储、病毒扫描、账号注销、历史修订、举报数据模型。

## 2. 现状核查（改动前）

| 检查 | 事实 |
|---|---|
| 上传入口 | 全仓只有一个 `POST /api/v1/media/uploads/stream`（`media.controller.ts:59`）；`MediaService.upload` 是唯一创建资产的路径 |
| 现有开关 | `MediaReadinessConfig.uploadEnabled` 是**字面量 `false`**，只用于披露；没有任何端点或服务读取它 |
| 证明 | RED 用例在未配置开关时真实上传返回 **201**，资产落库、配额 +1 |
| 读取路径 | `GET /media/assets/:id/bytes` 与 `POST .../media/tickets` 不经过上传入口 |
| 目录回落 | `media.service.storageDir()` 与 `media-lifecycle.privateStorageDir()` 在未配置时回落到 `tmpdir()/somewhere-media-local`，生产同样如此 |

## 3. RED（真实行为红灯）

实现前先加用例，失败原因是「开关不存在」，不是语法错误：

```text
pnpm exec vitest run --config vitest.unit.config.ts test/unit/media-upload-switch.spec.ts
→ 5 failed | 1 passed：loadConfig(...).mediaUploadEnabled 为 undefined；生产未配置目录不抛错；
  AppError.mediaUploadDisabled is not a function

pnpm exec vitest run --config vitest.integration.config.ts <upload-switch 用例>
→ 3 failed：
  AC-1 缺省期望 403，实际 201（开关无效的直接证据）
  AC-1 显式 false 期望 403，实际 201
  AC-2 关闭后读取历史媒体期望 200（当时因读取 id 字段写错先暴露 404，已修正为 mediaId）
```

**过程插曲（如实记录）**：首轮 RED 的集成用例被临时写到 `media-upload-gate.spec.ts`，而该文件是 2026-11-16 已有的「在途上传闸门」用例（3 条，覆盖并发 429 与同步阻塞）。本轮发现后已用编辑历史快照**逐字节还原**（6405 字节，`diff` 为空），并把 RELEASE-01 用例迁到独立文件 `release-01-upload-switch.spec.ts`；原 3 条用例复跑通过。这是本轮唯一的文件误覆盖，已修复并保留说明。

## 4. 实现

1. **配置**：`MediaReadinessConfig.uploadEnabled` 改为 `boolean`，由 `MEDIA_UPLOAD_ENABLED` 读取；只接受大小写不敏感的 `true`，`1` / `yes` / `on` / 空值一律 false。`AppConfig.mediaUploadEnabled` 暴露同一事实。
2. **HTTP 守卫**：新增 `MediaUploadGuard`，只挂在上传端点；在读取请求体之前拒绝，避免关闭时仍缓冲整文件。未开启返回 `403 MEDIA_UPLOAD_DISABLED`。
3. **服务端第二道闸门**：`MediaService.upload()` 首先检查同一开关，任何未来调用方（脚本 / 内部服务 / 新控制器）都失败关闭。
4. **目录强校验**：`loadConfig` 在 `NODE_ENV=production` 且 `MEDIA_STORAGE_DIR` 为空时抛错，进程拒绝启动；开发 / 测试仍可回落临时目录。
5. **披露同步**：`auditSummary()` 不再永远打印 `uploadEnabled: false`，改为读取当前环境（未配置仍是 false）。
6. **测试环境显式开启**：`apps/api/test/integration/setup-env.ts`、`tests/e2e/playwright.config.ts` webServer、本机 `apps/api/.env`（未跟踪）各加 `MEDIA_UPLOAD_ENABLED=true`；`.env.example` 只给注释与 `false` 默认。

## 5. 配置行为矩阵（实测）

| NODE_ENV | `MEDIA_UPLOAD_ENABLED` | `MEDIA_STORAGE_DIR` | 启动 | 上传 | 读取历史媒体 |
|---|---|---|---|---|---|
| production | 未设置 | 未设置 | **拒绝启动**（抛错） | — | — |
| production | 未设置 / `false` | 已设置 | 正常 | **403 MEDIA_UPLOAD_DISABLED** | 200 |
| production | `true` | 已设置 | 正常 | 201 | 200 |
| test | 未设置 | 可空 | 正常 | 403 | 200 |
| test | `true` | 可空 | 正常 | 201 | 200 |
| development | 未设置 | 可空（临时目录） | 正常 | 403 | 200 |

对应证据：`media-upload-switch.spec.ts`（配置与错误码，6 条）、`release-01-upload-switch.spec.ts`（真实 HTTP，3 条：缺省 403 且不产资产、true→201 / false→403、关闭后读取历史媒体 200 且 `no-store`）。

## 6. 变更文件

**业务 / 配置**

- `apps/api/src/common/media-readiness.ts`：`uploadEnabled: boolean` + 严格布尔读取；`auditSummary(env)` 反映真实开关。
- `apps/api/src/config/app-config.ts`：新增 `mediaUploadEnabled`；生产环境媒体目录强校验。
- `apps/api/src/common/errors/app-error.ts`：新增 `MEDIA_UPLOAD_DISABLED`（403）。
- `apps/api/src/modules/media/media-upload.guard.ts`（新增）。
- `apps/api/src/modules/media/media.controller.ts`、`media.service.ts`、`media.module.ts`：守卫 + 服务端闸门 + provider。

**测试**

- 新增 `apps/api/test/unit/media-upload-switch.spec.ts`（6 条）。
- 新增 `apps/api/test/integration/release-01-upload-switch.spec.ts`（3 条）。
- `apps/api/test/integration/setup-env.ts`、`tests/e2e/playwright.config.ts`：显式开启。
- 夹具补字段：`auth-cookie.spec.ts`、`auth-rate-limiter.spec.ts`、`media-upload-consistency.spec.ts`（`mediaUploadEnabled`）。
- 还原 `apps/api/test/integration/media-upload-gate.spec.ts`（原 3 条，逐字节恢复）。

**文档 / 环境**

- `apps/api/.env.example`（注释与默认 false）、本机 `apps/api/.env`（未跟踪，`true`）。
- `docs/architecture.md`、`docs/testing.md`、`docs/adr/0008-media-upload-implementation.md`、`tasks/current.md`、本归档。

## 7. 实际命令与结果

```text
pnpm lint / typecheck / build → exit 0
API 单元：69 文件 / 463 用例 PASS（原 68 / 457，+1 文件 +6 用例）
集成：56 文件 / 465 用例 PASS（原 55 / 462，+1 文件 +3 用例）
定向 E2E：media-upload / media-readiness / notebook-surprises → 4 passed
VERIFY_TASK=RELEASE-01 E2E_TASK=RELEASE-01 pnpm verify
  lint 4.2s | typecheck 4.0s | build 8.1s | bundle 0.1s | css 0.1s
  unit 8.1s（69/463 + 38/252）| integration 88.4s（56/465）
  contract 1.0s（91 路径）| architecture 0.2s（6 项）
  e2e 135.5s（78 passed）| smoke 4.2s（32 项）→ 11/11 PASS，exit 0
体积：entry 129.4/160、JS 719.8/720、CSS 78.8/80 KB（零前端改动，未放宽）
```

## 8. 残余风险与未执行项

1. **前端提示**：上传关闭时前端只会落到通用失败文案，没有「当前未开放」的专门提示（本票不改 UI，避免新增前端能力撞 0.2 KB 预算）。
2. **直接落库路径**：闸门覆盖 HTTP 与服务层；若未来有人绕过 `MediaService` 直接写 repository，需要另行治理（当前无此入口）。
3. **`.env` 本机配置**：`MEDIA_UPLOAD_ENABLED=true` 只存在于未跟踪的 `apps/api/.env`，不得提交；生产部署必须保持缺省关闭。
4. **未执行**：对象存储、病毒扫描、保留期、账号注销、历史修订、举报模型（均不在本票范围）；`pnpm test:visual` 未跑（无样式改动）。
5. **契约**：未新增 OpenAPI 响应声明，`91` 条路径与 `generated.ts` 保持不变；403 复用统一错误契约。

## 9. 回滚

1. 删除 `MediaUploadGuard` 与控制器 / 服务中的两处检查，删除 `mediaUploadEnabled` 配置与错误码。
2. 还原 `media-readiness.ts` 的 `uploadEnabled: false` 字面量与 `auditSummary`。
3. 撤掉测试环境与 `.env.example` 的 `MEDIA_UPLOAD_ENABLED` 行（本机 `.env` 单独处理）。
4. 移除生产目录强校验（恢复到回落临时目录，**不建议**）。

## 10. 文档同步

- `docs/adr/0008`：新增 RELEASE-01 附注（运行时闸门、目录强校验、关闭不影响读取）。
- `docs/architecture.md`：media 模块职责补充硬闸门；最近门禁追加 RELEASE-01。
- `docs/testing.md`：说明测试环境必须显式开启上传闸门及其原因。
- `tasks/current.md`：任务状态、基线计数与已知遗留同步。

## 11. 后续安全边界复核（2026-11-18，只读）

用户要求在不扩大本票范围的前提下复核双重检查的覆盖面与失败路径。本轮未改代码。

### 11.1 覆盖矩阵

| 检查 | 结论 | 证据 |
|---|---|---|
| 所有创建资产入口 | 全仓仍只有 `POST /api/v1/media/uploads/stream` → `MediaService.upload()` | `grep -rn "uploads/stream\|media.upload(" apps/api/src` 仅 2 处命中（路由 + 控制器调用） |
| HTTP 守卫挂载 | 类级 `@UseGuards(SessionGuard)` + 路由级 `@UseGuards(MediaUploadGuard)` | `media.controller.ts:53,61` |
| 认证顺序 | 全局 `OriginGuard`（APP_GUARD）→ `SessionGuard` → `MediaUploadGuard`；**未登录先 401，不会被 403 掩盖** | 运行时实测：匿名上传 → `401 AUTH_REQUIRED`，耗时 2.4 ms（说明未读取请求体）；`/health` 200 |
| 服务层兜底 | `MediaService.upload()` 首行再次检查同一开关 | `media.service.ts`（RELEASE-01 注释处） |
| 失败不落资产 | 403 用例断言 `usedBytes = 0`；同一路径在 413 / 422 用例中另有 `assetCount = 0` 与 `readdirSync(storage) = []` 断言 | `release-01-upload-switch.spec.ts`、`media-upload-limit.spec.ts:135-140` |
| 临时文件残留 | 守卫在 `readBinaryBody` 与 `gate.tryAcquire()` 之前抛错，不存在写盘路径 | 代码顺序 + 匿名请求 2.4 ms |
| 读取不受影响 | 关闭后 `GET /media/assets/:id/bytes` 仍 200 且 `no-store` | `release-01-upload-switch.spec.ts` 第 3 条 |

### 11.2 如实记录的测试缺口

1. 「关闭上传」的 403 用例只断言了配额 `usedBytes = 0`，**没有**单独断言 `assetCount = 0` 与存储目录为空（其他失败模式 413 / 422 已断言）。行为上由同一早退路径保证，但缺少独立断言。
2. 匿名上传的 401 只有本轮的一次性运行时实测，**没有进入常规集成套件**；建议后续补一条 401 用例（属测试增强，非本票范围）。
3. `MEDIA_UPLOAD_ENABLED` 仍为生产缺省关闭；本轮未做任何「生产开启」的配置或验证。
