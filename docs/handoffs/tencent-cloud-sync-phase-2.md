# 腾讯云同步阶段 Agent 交接单

## 任务目标

在不破坏第一阶段本地优先和离线训练能力的前提下，为 PWA 个人训练执行器增加腾讯云账户、云端备份和多设备增量同步。

这不是“把 IndexedDB 换成云数据库”。正确结果是：本地数据库继续负责训练时的即时读写，腾讯云负责身份、同步、恢复和后续照片存储。

## 开始前必须读取

1. `docs/superpowers/specs/2026-08-07-pwa-workout-executor-design.md`
2. `一周训练计划.md`
3. 第一阶段实际代码中的数据模型、备份格式和迁移测试
4. 腾讯云 CloudBase 当时最新的官方产品、身份认证、数据库、云函数、云存储、计费和配额文档

不得仅根据本交接单直接修改生产环境。

## 当前官方资料基线

以下链接已于 2026-08-07 核对，只作为启动基线。腾讯云产品能力、配额和计费可能变化，执行 Agent 必须在创建资源前重新核验：

- [CloudBase 产品概述](https://cloud.tencent.com/document/product/876/18431)
- [CloudBase Web 应用场景](https://cloud.tencent.com/document/product/876/20232)
- [CloudBase 身份认证](https://cloud.tencent.com/document/product/876/121347)
- [CloudBase 登录策略](https://cloud.tencent.com/document/product/876/129351)
- [CloudBase 云存储与权限](https://cloud.tencent.com/document/product/876/46898)
- [TDSQL-C MySQL Serverless](https://cloud.tencent.com/document/product/1003/92652)

本基线确认 CloudBase 当前支持 Web 应用、邮箱认证、文档型数据库、云函数或云托管、HTTP 访问服务和私有云存储。它不代表已经确认了购买价格、免费额度、用户所在地域可用性或正式环境规格。

## 已确认决策

- 默认使用 CloudBase 统一承载身份认证、云函数或云托管、文档型数据库、云存储和 HTTP 入口。
- 默认使用邮箱登录，正式 API 以唯一 CloudBase UID 白名单限制为用户本人；实际邮箱和允许的 UID 在开通时配置且不得写入仓库。
- 第一阶段数据仍保存在 IndexedDB；云同步是可关闭的增强层。
- 前端不得直连 MySQL，不得携带腾讯云长期密钥或数据库密码。
- 完成记录以追加为主；草稿和设置使用 `baseRevision` 乐观并发控制。
- 增量拉取使用服务端游标，不依赖客户端时间。
- 删除和撤销使用墓碑记录。
- 体态照片不进入数据库；后续进入云存储，数据库保存元数据。
- 任何购买、扩容、付费开通或生产数据删除都需要用户明确确认。

## 推荐资源拓扑

```text
iPhone PWA
  ├── IndexedDB：本地计划、草稿、历史、Outbox、Cursor
  └── HTTPS /api
        └── CloudBase HTTP 访问服务
              ├── 身份认证
              ├── 云函数或云托管：同步和权限逻辑
              ├── 文档型数据库：结构化记录与同步元数据
              └── 云存储：第三阶段体态原图
```

若 Agent 建议改用 CloudBase MySQL 或 TDSQL-C MySQL Serverless，必须先提交书面 ADR，证明文档型数据库无法满足已确认查询和同步需求，并给出实时成本、备份、网络、API 层和迁移复杂度对比。未经用户确认不得更换。

## 云端数据模型

至少建立以下集合：

| 集合 | 主键与索引 | 说明 |
| --- | --- | --- |
| `entities` | 唯一索引 `userId + entityType + entityId`；索引 `userId + serverRevision` | 保存计划快照、草稿、训练记录和设置 |
| `syncChanges` | 唯一 `serverRevision`；索引 `userId + serverRevision` | 增量拉取日志 |
| `syncConflicts` | 索引 `userId + status + createdAt` | 保存待用户处理的冲突 |
| `userProfiles` | 唯一 `userId` | 保存 schema 版本和同步开关，不保存训练内容副本 |
| `mediaFiles` | 唯一 `userId + mediaId` | 第三阶段保存云存储对象元数据 |

每次服务端写入业务对象和增量日志必须在同一事务或具备等价原子性保证。`payload` 必须通过共享 Schema 校验，未知字段不能绕过权限检查。

## API 契约

至少实现并文档化：

- `POST /api/sync/push`
- `GET /api/sync/pull?cursor=`
- `POST /api/sync/resolve`
- `GET /api/export`
- `GET /api/health`

必须提供可机器读取的 OpenAPI 文件或同等契约，固定错误码：

- `400 INVALID_PAYLOAD`
- `401 AUTH_REQUIRED`
- `403 FORBIDDEN`
- `409 REVISION_CONFLICT`
- `413 BATCH_TOO_LARGE`
- `429 RATE_LIMITED`
- `500 INTERNAL_ERROR`

所有批量接口必须设置对象数量和请求体大小上限。重试请求使用幂等键，服务端不得因网络重试生成重复训练记录。

## 身份与权限验收

- 未登录请求不能读取、写入或导出数据。
- 已登录但不在正式 UID 白名单中的账户同样返回 403；不能把“已通过 CloudBase 登录”当成业务授权。
- 用户 A 的令牌无法通过修改 URL、请求体或对象 ID 访问用户 B 的记录。
- 客户端传入的 `userId` 被忽略或拒绝，查询条件只能使用服务端令牌身份。
- 测试环境密钥不能访问正式环境。
- 前端构建产物、Git 历史、日志和错误响应中不存在长期密钥、数据库密码或签名 URL。
- 云存储对象默认私有，访问使用短期授权。

## 本地同步实现要求

- 业务记录和 Outbox 在同一个 IndexedDB 事务中写入。
- Push 成功前不删除 Outbox 项。
- Pull 增量和新 Cursor 在同一个事务中提交。
- 断网、超时、429 和 5xx 使用有上限的指数退避；身份错误不自动无限重试。
- 冲突不做静默覆盖，进入可见队列。
- 本地完成训练成功后，即使云端不可用，下一次训练仍正确推进。

## 实施顺序

1. 核验 CloudBase 当前产品能力、价格、免费额度、地域和配额。
2. 编写 ADR、威胁模型、数据契约和 OpenAPI，不创建付费资源。
3. 获得用户确认后创建测试环境。
4. 先实现服务端权限和契约测试，再实现 API。
5. 在 PWA 中实现 Outbox、Cursor 和同步状态，不默认开启。
6. 完成双客户端、断网、重复请求、冲突和越权测试。
7. 获得用户确认后创建或切换正式环境。
8. 按规格执行首次上传、摘要比对、云端导出和空白客户端恢复。
9. 配置预算、配额和异常告警后才默认启用同步。

## 必须提交的证据

- 资源清单、地域、计费方式和预算告警截图或导出。
- 数据库 Schema、索引、迁移版本和回滚脚本。
- OpenAPI 契约及其契约测试结果。
- 跨用户越权测试、幂等测试和并发冲突测试结果。
- 飞行模式训练、恢复联网、重复重试和双客户端增量同步录像或日志。
- 首次迁移前后对象数量、UUID 集合和内容摘要对比。
- 从云端导出恢复到空白客户端的验证结果。
- 未提交密钥和个人数据的仓库扫描结果。

## 停止条件

遇到以下任一情况，Agent 必须停止并向用户报告，不能自行绕过：

- 需要购买、续费、扩容或开通新的付费服务。
- 需要读取腾讯云长期密钥、登录 Cookie 或生产数据库密码。
- 当前官方产品能力或计费与本交接单假设不一致。
- 必须清空、覆盖或批量删除本地或云端正式数据。
- 无法证明跨用户隔离、幂等性或备份恢复。
- 迁移校验发现记录数量、UUID 或内容摘要不一致。
