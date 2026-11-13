# 06: 续程与旅程序列

**What to build:** 存在真实续程关系的共途在详情页显示一串可点的旅程，可以逐段进入前后各程；参与者相同但没有关联的两段共途不会被串起来。遇到无权访问的段落就此截断，不留占位、不暗示那里还有东西。

**Blocked by:** 03, 04

**Status:** ready-for-agent

- [ ] `GET /passages/:id/lineage?cursor=&limit=` 双向返回，条目含 `passageId` / `topic` / `kind` / `progressStatus` / `completedAt` / `role`
- [ ] 每一段独立鉴权；无权段落终止该方向并返回 `truncated=true`，不透露存在性
- [ ] visited 集合与深度上限兜底，脏数据不会造成死循环
- [ ] 存在分支时展示真实分支，不伪造唯一线性顺序
- [ ] 「续程成立」出现在新一程时间轴首条，旧一程不被追加写入
- [ ] 旧共途不被重新激活，旧信件与事件不被复制
- [ ] 未接受的续程邀请不显示为已开始的旅程
