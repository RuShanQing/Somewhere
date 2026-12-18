# 04: 世界来信离线静态相似推荐与心境/文体筛选

**What to build:** 按 `U-10` 收敛世界来信（经典文学）阅读与关联推荐为**零线上 Embedding API 调用**方案：加强公开档案 `GET /api/v1/literature` 对心境（`mood`）与文体（`form`）标签的精准筛选，并新增 `GET /api/v1/literature/:workId/similar` 端点，仅基于随种子库预写入数据库的 `LiteraryVersion.staticEmbedding` 余弦距离（或 `mood`/`form` 标签匹配回退）返回至多 4 篇当前授权有效的相似公开作品；一旦某作品被 `A-04` 下架，立即从相似推荐与公开档案列表/详情消失。

**Blocked by:** `tasks/roles-p0/11-world-letters-declarative-seed-and-takedown.md`

**Status:** done

- [x] 规范依据：`docs/roles_dev_spec.md`（`U-10`、`A-04`、第三章 §2）
- [x] 离线静态相似推荐与零线上调用：`LiteraturePublicController` 强化 `GET /api/v1/literature` 按 `mood` / `form` 精准过滤，新增 `GET /api/v1/literature/:workId/similar`（允许匿名与登录访问，基于 `static_embedding` `<=>` 余弦距离或 `mood`/`form` 回退返回至多 4 篇公开相似作品）；严禁调用任何线上 Embedding API 或个人向量
- [x] 实时有效授权隔离：相似查询、列表与详情统一内联校验当前有效 `LiteraryPublicGrant`（未撤销且未过期）；已下架作品（`A-04`）立即在相似推荐中被过滤、访问详情返回 `404`，每日期刊周期不受影响
- [x] 前端文学档案与详情关联卡：更新 `LiteratureDetailView.vue` 底部展示「相似心境 / 关联阅读」卡片区；聚焦 `LiteratureArchiveView.vue` 心境与文体筛选交互；`VERIFY_TASK=ROLES-P1-04 E2E_TASK=ROLES-P1-04 pnpm verify` 11/11 PASS、`pnpm test:architecture` 通过且实测构建体积在预算内（`entry 139.2 / 160 KB`、`JS 911.2 / 930 KB`、`CSS 119 / 120 KB`，证据 `artifacts/verification/ROLES-P1-04/verify/2026-12-18T12-48-33-913Z`）
