# 11: 隐藏附页：服务端时间锁与独立存储

**What to build:** 作者能写下指定接收人、指定时间与 IANA 时区的隐藏附页，到期后在原位解锁；未到期时，普通读接口、媒体、缩略图、缓存与通知都不泄露秘密载荷。作者撤回、封锁或源资源失权时，即使时间到了也不能解锁。

**Blocked by:** 10 退出书房、作者撤回与历史只读

**Status:** done（2026-11-16；`VERIFY_TASK=MEM2-11 E2E_TASK=MEM2-11 pnpm verify` 11/11 PASS）

- [x] 秘密载荷独立存储，普通条目 JSON 只含受控 `surpriseId` 与无害展示属性；服务端保存 UTC + 创建时时区快照
- [x] 未到期时普通读接口、媒体票据、缩略图、缓存、通知与日志都不返回秘密载荷（用固定泄漏标记做全链路扫描）
- [x] 作者可预览；指定接收人在到期且当前授权合法后可读；`SEALED` / 跨年后到期原位解锁，不篡改合册 manifest
- [x] 撤回、封锁、源失权优先于时间到达；拆封可跳过动效且键盘可操作
- [x] 到期提醒是无害提示，不含正文或媒体封面；不默认通知催促（按 P11 裁定为书内中性提示，不实现独立定时提醒服务，见归档 §7）
- [x] 不实现复杂嵌套附页；单元、集成、Playwright 黑盒、泄漏扫描、`pnpm verify` 与受影响旧回归通过

完成记录：`tasks/archive/MEM2-11.md`（2026-11-16，11/11 PASS、exit 0；证据 `artifacts/verification/MEM2-11/verify/2026-11-16T14-50-51-321Z/`）。设计见 `docs/adr/0012-hidden-surprise-pages.md`；规格见 `specs/20-memories-2.md` MEM2-AC-14。`P1=A … P16=A` 裁定见 `tasks/current.md` §0；MEM2-10 完整验收保持 PARTIAL，O-10 保持 OPEN。
