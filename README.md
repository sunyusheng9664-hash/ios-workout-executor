# Workout Executor

一款供个人使用的本地优先训练执行器。打开后可直接看到上次完成和下次主训练，按固定顺序进入动作引导，中断后从精确步骤继续，并用 JSON 备份保护本机数据。

## 当前状态

PWA 第一阶段已完成本地实现和自动化验证，当前运行计划为 `2026-08-10-v6`：

- `今日 / 计划 / 历史` 三个主页、全屏训练和完成流程已可用。
- 训练草稿、完成记录和设置仅保存在浏览器 IndexedDB。
- 已生成可安装的 manifest 和 Service Worker，首次联网初始化后可离线使用应用外壳、计划与当前 v6 引用的 28 张动作图。
- 已覆盖四套自带准备动作的主训练轮转、从界面开始恢复 / 游泳 / 慢跑、恢复和有氧不推进主序列、精确续练、双击幂等、备份恢复、离线重载和训练中延后更新。
- 云同步（可选）：配置腾讯云 CloudBase 后，邮箱验证码登录同一账号，训练记录自动保存在云端结构化集合，支持多设备同步；不配置时保持纯本地运行。详见下方「云同步」。
- 已作为纯静态站点部署到 Netlify；未启用账号、分析或其他网络写入服务。

仓库当前保留 35 个 WebP：其中 28 个由 v6 当前计划引用，另 7 个只用于兼容旧草稿和历史快照。`foam-roll-back-shoulder.webp` 是经用户授权从旧 `foam-roll-target.webp` 临时复制的占位素材；获得并人工核验与“背部与肩部泡沫轴放松”准确匹配的新图后再替换当前计划映射，旧快照继续保留其保存时的图片路径。

部署 HTTPS 地址：[CloudBase 静态托管（国内可直连）](https://sys-server-d5gkowx4t03a74d80-1302697156.tcloudbaseapp.com/workout/) · [Netlify 备份](https://workout-executor-sunyusheng9664.netlify.app)

Playwright 使用 iPhone 尺寸、触控开启的 Chromium 做自动化覆盖，不等同于真实 Mobile Safari。真机 iPhone Safari、添加到主屏幕、VoiceOver、动态字体、深色模式和减少动效仍是用户协助验收门槛。

## 环境与本地运行

需要 Node.js `>=22.12.0` 和 npm 10。建议使用仍在支持周期内的 Node 22 LTS 或 Node 24 LTS，不建议把 Node 23 用作长期环境。

本次控制端本地验证的实际版本为 Node `v23.11.0` 和 npm `10.9.2`；这是实测记录，不是推荐版本。

```bash
cd app && npm install
npm run dev
```

日常完整校验：

```bash
cd app
npm run verify
npx playwright install chromium
npm run test:e2e
```

`npm run verify` 依次执行静态检查、单元/集成测试和常规部署构建。`npm run test:e2e` 会在独占的系统临时目录中直接生成测试构建，再复制为单独的 preview 产物，用它验证真实 IndexedDB 和 Service Worker；整个 E2E 过程不会创建或修改仓库内的 `app/dist`，该目录仍只由常规 `npm run build` 生成。

## iPhone 安装与离线使用

使用正式 HTTPS 地址安装：

1. 先在 iPhone Safari 联网打开[训练执行器](https://sys-server-d5gkowx4t03a74d80-1302697156.tcloudbaseapp.com/workout/)，等待页面显示“已可离线使用”。
2. 点击 Safari 的“分享”，选择“添加到主屏幕”，确认“作为 Web App 打开”。
3. 从主屏幕图标启动，再进行断网测试。如尚未完成首次联网初始化，离线时会提示“需要先联网完成初始化”。

一次成功初始化后，应用外壳、计划和动作图可离线打开。断网期间的训练记录继续写入本机 IndexedDB，不会上传。如发现新 Service Worker，有活动训练时只显示“完成训练后更新”，不会自动重载中断训练。

## 本地数据与备份恢复

训练数据只在当前 Safari 站点/主屏幕 Web App 的 IndexedDB 中。删除 Web App、清理 Safari 站点数据、系统回收存储或换机都可能造成数据丢失；浏览器授予持久存储也不能代替备份。

备份步骤：

1. 打开“历史 → 设置”。
2. 选择“导出备份”，把 JSON 文件保存到“文件”或其他私人位置。
3. 恢复时在同一页选择 JSON，先检查“新增/更新/跳过”预览。
4. 点击“生成导入前备份”。应用只会在浏览器已成功发起下载后显示第二个确认按钮；请自行在 Safari/“文件”中确认文件已保存，再点击“我已保存备份，继续导入”。导入采用合并逻辑，不主动删除只存在于本地的记录。

浏览器网页无法可靠获知 iPhone 是否已把下载文件完整写入用户选择的位置，因此第二次点击是明确的人工安全门槛，不代表应用自动验证了操作系统落盘。

备份文件包含个人训练记录，不得提交到 Git、放入静态站点或发送到公开位置。

## 云同步（腾讯云 CloudBase，可选）

配置 `app/.env.local` 中的 `VITE_CLOUDBASE_ENV_ID`（构建时注入）后启用；不配置则应用与第一阶段完全一致，纯本地运行。

- 在「历史 → 设置 → 云同步」用邮箱验证码登录（首次使用即注册）。
- 登录同一邮箱的设备共享同一份云端数据：启动时自动拉取合并，写操作后自动推送；记录按 `updatedAt` 最新胜出，删除补记以墓碑传播。
- 云端数据按用户隔离存放（安全规则 `doc.userId == auth.uid`），集合结构：

| 集合 | 内容 |
| --- | --- |
| `records` | 每条训练记录一个文档（`_id` 为记录 ID），含 `completedAt`、`snapshot`、`performances` |
| `drafts` | 活动草稿（`_id = draft-<userId>`） |
| `settings` | 设置（`_id = settings-<userId>`） |
| `deletedRecords` | 删除墓碑（`_id` 为记录 ID） |
| `userProfiles` | 用户档案（`_id` 为 userId，含邮箱） |

- 分析侧访问：`records` 为结构化集合，连接 CloudBase 数据源后可直接查询（如按 `completedAt` 统计频率、按 `snapshot.title` 聚合训练类型），无需额外导出。
- 部署前需在 CloudBase 控制台开启「邮箱验证码登录」，创建上述集合并配置安全规则；完整步骤见 `app/.env.example`。

## 第一阶段边界

第一阶段不包含账号、登录、服务器数据库、API 路由、分析脚本、广告、AI 服务、身体照片或体态评估。静态部署中只应包含应用代码、训练计划和动作图。

云同步作为可选增强层已接入（见上节），遵循「本地优先、云端为副本」原则；未来完整版（多设备增量同步、冲突解决 UI、照片云存储等）按 [腾讯云同步交接单](docs/handoffs/tencent-cloud-sync-phase-2.md) 另行评审。

## 仓库结构

- `app/`：React/Vite/TypeScript PWA、单元测试、Playwright 验收和静态托管配置。
- `一周训练计划.md`：当前标准训练计划，运行种子版本为 `2026-08-10-v6`。
- `docs/superpowers/`：产品规格、实施计划和交付记录。
- `docs/handoffs/`：未来阶段的独立交接单。
- `legacy/health-platform-prototype/`：较早的 Web 健康平台原型，不代表当前架构或界面。
