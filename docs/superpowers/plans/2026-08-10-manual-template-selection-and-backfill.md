# 手动选计划与补记训练 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让用户在开始前手动选择四套主训练，并能将漏记的已完成训练按真实时间补入历史和轮转。

**Architecture:** 保持 `WorkoutSnapshot` 为唯一的历史事实来源。今日页只在内存中覆盖默认建议；仓储以原子事务保存补记和删除补记。轮转解析继续只看已完成主训练，但对相同完成时间使用 `updatedAt` 稳定排序。历史页在既有页面内提供轻量表单，不新增路由。

**Tech Stack:** React 19、TypeScript、React Router、Vitest + Testing Library、IndexedDB (`idb`)、Playwright。

## Global Constraints

- 当前四套主训练顺序保持 `plan-3 → plan-2 → plan-4 → plan-1`；它是默认建议，不是强制限制。
- 手动开始和补记都必须通过 `composeWorkout` 保存不可变动作快照。
- 补记可选当前计划的所有模板；仅 `main` 类别影响下一次主训练建议。
- 旧 schema v1 备份和已存在 IndexedDB 记录缺少 `entryMethod` 时必须默认成为 `live`。
- 不升级 IndexedDB 数据库版本，不引入新依赖，不改变恢复/有氧的既有计划页启动入口。
- 每项实现先有可观察失败的测试，再写生产代码；每项完成后单独提交。

---

## 文件边界

| 文件 | 职责 |
|---|---|
| `app/src/domain/types.ts` | 记录来源和补记仓储接口的唯一类型定义。 |
| `app/src/domain/resolveNextWorkout.ts` | 根据 `completedAt` 与 `updatedAt` 选择轮转基准。 |
| `app/src/data/workoutRepository.ts` | 原子保存、读取归一化和删除补记。 |
| `app/src/data/backupService.ts` | 兼容旧备份并保留新来源字段。 |
| `app/src/features/today/TodayPage.tsx` | 在没有活动草稿时切换本次主训练预览与开始快照。 |
| `app/src/features/history/HistoryPage.tsx` | 补记表单、补记标记和删除确认。 |
| `app/src/styles/global.css` | 移动端选择器、表单和历史来源标记的样式。 |
| `app/tests/*.test.*` | 对领域、持久化、备份和用户界面做行为验证。 |

## Task 1: 记录来源、补记仓储与轮转排序

**Files:**
- Modify: `app/src/domain/types.ts:74-125`
- Modify: `app/src/domain/resolveNextWorkout.ts:27-39`
- Modify: `app/src/data/workoutRepository.ts:25-178`
- Test: `app/tests/repository.test.ts`
- Test: `app/tests/resolver.test.ts`

**Interfaces:**
- Consumes: `WorkoutSnapshot`、现有 IndexedDB 的 `records` 与 `drafts` stores。
- Produces: `WorkoutRecord.entryMethod: 'live' | 'backfill'`；`WorkoutRepository.createBackfill(snapshot, completedAt, now, note)`；`WorkoutRepository.deleteBackfill(id)`。

- [ ] **Step 1: 写出失败的领域和持久化测试**

在 `repository.test.ts` 增加以下断言：`createBackfill` 写入 `status: 'completed'`、`entryMethod: 'backfill'`、空 `performances`、传入的完成时间和备注；活动草稿存在时拒绝 `ACTIVE_DRAFT_EXISTS`；未来完成时间拒绝 `BACKFILL_IN_FUTURE`；`deleteBackfill` 只能删除补记且拒绝正常完成记录。测试普通 `completeDraft` 产生 `entryMethod: 'live'`，并且由 v1 fixture 读出的缺省来源为 `live`。

在 `resolver.test.ts` 增加相同 `completedAt` 但不同 `updatedAt` 的两条主训练记录：较晚 `updatedAt` 的模板决定下一次建议。再增加一条较早完成的补记，断言不会覆盖较晚的正常主训练。

```ts
await expect(repository.createBackfill(snapshot, '2026-08-08T12:00:00.000Z', '2026-08-10T08:00:00.000Z', null))
  .resolves.toMatchObject({ entryMethod: 'backfill', performances: [] });

expect(resolveNextWorkout(workoutPlanV6, sameTimeRecords, null).template.id).toBe('plan-1');
```

- [ ] **Step 2: 运行聚焦测试，确认因接口/行为缺失而失败**

Run: `cd app && npm test -- tests/repository.test.ts tests/resolver.test.ts`

Expected: FAIL，错误指向缺少 `createBackfill` / `entryMethod` 或解析器未按 `updatedAt` 处理平局，而不是测试环境配置错误。

- [ ] **Step 3: 实现最小数据层**

在 `types.ts` 定义：

```ts
export type RecordEntryMethod = 'live' | 'backfill';

export interface WorkoutRecord {
  // existing fields
  entryMethod: RecordEntryMethod;
}

createBackfill(snapshot: WorkoutSnapshot, completedAt: string, now: string, note: string | null): Promise<WorkoutRecord>;
deleteBackfill(id: string): Promise<void>;
```

在仓储中用 `normalizeRecord(record)` 为缺少来源的旧记录补入 `live`。`completeDraft` 写入 `live`。`createBackfill` 在一个 `['drafts', 'records']` 读写事务中：先读取活动草稿、验证两个 ISO 时间且 `completedAt <= now`，再用新 UUID 写入 `{ startedAt: completedAt, completedAt, updatedAt: now, status: 'completed', performances: [], entryMethod: 'backfill' }`。`deleteBackfill` 读取 id，只有记录存在且来源为 `backfill` 才删除，否则分别抛出 `RECORD_NOT_FOUND` 或 `BACKFILL_DELETE_NOT_ALLOWED`。

在解析器排序中使用：

```ts
.sort((left, right) =>
  Date.parse(right.completedAt) - Date.parse(left.completedAt) ||
  Date.parse(right.updatedAt) - Date.parse(left.updatedAt)
)[0]
```

- [ ] **Step 4: 运行聚焦测试，确认通过**

Run: `cd app && npm test -- tests/repository.test.ts tests/resolver.test.ts`

Expected: PASS，且既有草稿、撤销、历史倒序测试仍通过。

- [ ] **Step 5: 提交数据层**

```bash
git add app/src/domain/types.ts app/src/domain/resolveNextWorkout.ts app/src/data/workoutRepository.ts app/tests/repository.test.ts app/tests/resolver.test.ts
git commit -m "feat: support backfilled workout records"
```

## Task 2: 备份兼容补记来源

**Files:**
- Modify: `app/src/data/backupService.ts:126-140`
- Test: `app/tests/backup.test.ts`

**Interfaces:**
- Consumes: Task 1 的必填 `WorkoutRecord.entryMethod`。
- Produces: 老备份缺失来源时返回 `live`，新备份读写 `backfill`，无效来源被拒绝。

- [ ] **Step 1: 写出失败的备份测试**

在 `backup.test.ts` 复制一条现有合法记录，验证删去 `entryMethod` 后 `parseBackup` 仍返回 `live`；验证传入 `entryMethod: 'backfill'` 能 round-trip；验证 `entryMethod: 'manual'` 抛出 `INVALID_BACKUP`。

```ts
expect(parseBackup(JSON.stringify(legacyEnvelope)).records[0].entryMethod).toBe('live');
expect(parseBackup(JSON.stringify(backfillEnvelope)).records[0].entryMethod).toBe('backfill');
```

- [ ] **Step 2: 运行测试，确认失败原因正确**

Run: `cd app && npm test -- tests/backup.test.ts`

Expected: FAIL，因为解析器尚未接受缺失字段或返回新来源字段。

- [ ] **Step 3: 实现兼容解析**

在 `parseRecord` 中读取 `source.entryMethod`：当值为 `undefined` 返回 `live`；仅接受字符串 `live` 和 `backfill`；其他值调用既有 `invalidBackup()`。返回对象包含 `entryMethod`。由于 `createBackup` 使用已归一化的 `getRecords()`，无需升级 backup schema 或更改导出结构。

- [ ] **Step 4: 运行备份与数据层回归**

Run: `cd app && npm test -- tests/backup.test.ts tests/repository.test.ts`

Expected: PASS，旧备份和新补记备份均可用。

- [ ] **Step 5: 提交备份兼容**

```bash
git add app/src/data/backupService.ts app/tests/backup.test.ts
git commit -m "feat: preserve backfill source in backups"
```

## Task 3: 今日页手动切换本次主训练

**Files:**
- Modify: `app/src/features/today/TodayPage.tsx:1-221`
- Modify: `app/src/styles/global.css`
- Test: `app/tests/today-page.test.tsx`
- Test: `app/tests/session-flow.test.tsx`

**Interfaces:**
- Consumes: `workoutPlanV6.mainSequence`、`composeWorkout`、既有 `startDraft`。
- Produces: 不持久化的 `selectedTemplateId`，开始时为所选模板创建草稿。

- [ ] **Step 1: 写出失败的今日页与会话测试**

在 `today-page.test.tsx` 验证点击「切换本次计划」后可选择「计划 1：肩部稳定 + 手臂基础」，预览改为绳索直立划船，并显示「已手动选择」；点击「开始本次训练」后保存的草稿 `templateId` 为 `plan-1`。再验证存在草稿时没有「切换本次计划」。

在 `session-flow.test.tsx` 从首页选择计划 1 后开始，断言第一个会话动作是「背部与肩部泡沫轴放松」。

- [ ] **Step 2: 运行聚焦界面测试，确认失败**

Run: `cd app && npm test -- tests/today-page.test.tsx tests/session-flow.test.tsx`

Expected: FAIL，因为当前首页没有切换入口，默认快照仍为 `plan-3`。

- [ ] **Step 3: 实现选择器与受保护开始逻辑**

在 `TodayPage` 添加 `selectedTemplateId: string | null` 和 `selectorOpen`。只有 `resolution.mode === 'start'` 时显示按钮与展开区域。所选模板从 `workoutPlanV6.mainSequence` 查找，找不到时使用 `resolution.template`；`preview` 和 `begin` 均使用该有效模板的 `composeWorkout`。选择器提供「使用建议计划」以重置选择。活动草稿时维持原有不可切换的快照继续逻辑。

在 `global.css` 增加可折叠模板按钮组：不低于既有 44px 点击高度，选中态有文本和颜色双重区分，窄屏单列展示，使用现有 token，不引入图标依赖。

- [ ] **Step 4: 运行聚焦界面测试，确认通过**

Run: `cd app && npm test -- tests/today-page.test.tsx tests/session-flow.test.tsx`

Expected: PASS，现有默认开始、继续草稿、写入后导航和动作会话回归全部通过。

- [ ] **Step 5: 提交今日页能力**

```bash
git add app/src/features/today/TodayPage.tsx app/src/styles/global.css app/tests/today-page.test.tsx app/tests/session-flow.test.tsx
git commit -m "feat: let users choose the next main workout"
```

## Task 4: 历史页补记与删除补记

**Files:**
- Modify: `app/src/features/history/HistoryPage.tsx:1-126`
- Modify: `app/src/styles/global.css`
- Test: `app/tests/history-page.test.tsx`

**Interfaces:**
- Consumes: Task 1 的 `createBackfill` / `deleteBackfill` 和 `workoutPlanV6`。
- Produces: 同页轻量补记表单、来源标签、只针对补记的删除确认。

- [ ] **Step 1: 写出失败的历史界面测试**

在 `history-page.test.tsx` 验证打开「补记训练」，选择计划 2、日期 `2026-08-05`、时间 `18:30` 并提交后，列表显示计划 2 和「补记」，仓储记录具有所选模板、`backfill`、空表现、日期时间。添加活动草稿时断言入口禁用并有「请先继续或完成当前训练」说明。再验证普通记录没有删除按钮，补记记录必须二次确认后才被删除。

- [ ] **Step 2: 运行聚焦测试，确认失败**

Run: `cd app && npm test -- tests/history-page.test.tsx`

Expected: FAIL，因为当前历史页没有补记控件、来源标记或删除补记能力。

- [ ] **Step 3: 实现轻量补记表单**

在 `HistoryPage` 使用 `workoutPlanV6.mainSequence` 与 `auxiliary` 生成模板 select。默认日期为本地今天、默认时间为 `12:00`，日期 input 的 `max` 是本地今天。提交时把日期与时间用 `new Date(year, month - 1, day, hour, minute).toISOString()` 转成 ISO，调用 `createBackfill(composeWorkout(template, workoutPlanV6), occurredAt, now().toISOString(), trimmedNote || null)`；成功后关闭/清空表单并调用 `load()`。

表单进行中、加载失败、活动草稿时禁用可能造成重复写入的控件；保留输入和错误文本。每条 `entryMethod === 'backfill'` 的记录显示「补记」和「删除补记」；点击删除先显示「确认删除这条补记？」再调用 `deleteBackfill`，成功后重新读取历史。

在 `global.css` 为日期/时间/备注表单、来源标签、删除确认添加移动端单列样式，复用 `surface-card`、`inline-error` 与按钮颜色 token。

- [ ] **Step 4: 运行历史、备份和轮转回归**

Run: `cd app && npm test -- tests/history-page.test.tsx tests/backup.test.ts tests/resolver.test.ts`

Expected: PASS，补记创建/删除、旧备份兼容和轮转规则均通过。

- [ ] **Step 5: 提交历史页能力**

```bash
git add app/src/features/history/HistoryPage.tsx app/src/styles/global.css app/tests/history-page.test.tsx
git commit -m "feat: add lightweight workout backfill"
```

## Task 5: 发布前核验与部署

**Files:**
- Modify if needed: `app/e2e/*.spec.ts`
- Test: `app/tests/*.test.*`
- Test: `app/e2e/*.spec.ts`

**Interfaces:**
- Consumes: Tasks 1–4 的已提交代码和现有 Netlify production configuration。
- Produces: 通过全量验证的生产构建、已推送的 GitHub 分支与已验证的 Netlify 正式部署。

- [ ] **Step 1: 写出或更新端到端回归场景**

在最贴近首页/历史流程的现有 Playwright spec 中增加真实用户路径：从首页选择计划 1 并开始，确认执行页首动作；回到历史页补记一条过去的计划 3，并确认其可见的「补记」标签。只在现有回归因旧文案失效时更新对应断言。

- [ ] **Step 2: 运行新增端到端场景，确认通过**

Run: `cd app && npm run test:e2e -- --grep "手动选择|补记"`

Expected: PASS，证明从真实浏览器操作到本地持久化记录的完整路径可用。

- [ ] **Step 3: 修正端到端环境/断言，不增加未指定功能**

保持数据隔离和现有 PWA 离线校验。端到端断言应观察用户可见文本与持久化后的页面结果，不断言内部 React state。

- [ ] **Step 4: 运行完整质量门禁并检查产物**

Run: `cd app && npm run verify:full`

Expected: lint、全部 Vitest、TypeScript、Vite/PWA 生产构建和全部 Playwright 通过。

Run: `git diff --check && git status --short --branch`

Expected: 无空白错误；除本任务的已提交文件外无未提交改动。

- [ ] **Step 5: 提交、推送并部署正式环境**

```bash
git add app/e2e
git commit -m "test: cover manual workout selection and backfill"
git push origin feat/pwa-core
```

随后创建或更新 GitHub PR，合入 `main` 后执行 Netlify production deploy。使用线上根页面验证：默认建议仍存在、切换后可开始计划 1、历史页可补记并显示来源；再确认新构建引用的主 JS、manifest、service worker 和 exercise 图片均可加载。
