# Workout Executor

一款供个人使用的训练执行器。产品目标是让用户打开 App 后立即知道上次完成了什么、下一次该练什么，并通过清晰的动作指导、低负担记录和周期体态归档，先稳定执行已有训练计划。

## 当前状态

- 产品定位与第一版范围已确认。
- 第一阶段已调整为可安装到 iPhone 主屏幕的 PWA，不需要 App Store 或完整 Xcode。
- PWA 产品设计规格和第一阶段实施计划已经确认，等待进入开发。
- 第二阶段腾讯云同步方向和 Agent 交接单已经写明，不在第一阶段提前接入。
- 原生 iOS 设计与实施计划已暂停，保留为未来迁移参考。
- PWA 工程尚未开始实现。
- 仓库保留了一份较早的 Web 健康平台原型，作为数据处理和交互经验参考，不代表最终产品架构或界面。

## 仓库结构

```text
.
├── README.md
├── 一周训练计划.md
├── docs/
│   ├── handoffs/
│   │   └── tencent-cloud-sync-phase-2.md
│   └── superpowers/
│       ├── specs/
│       │   ├── 2026-08-06-ios-workout-executor-design.md
│       │   └── 2026-08-07-pwa-workout-executor-design.md
│       └── plans/
│           ├── 2026-08-06-ios-workout-executor-roadmap.md
│           ├── 2026-08-06-core-workout-executor-mvp.md
│           └── 2026-08-07-pwa-core-workout-executor.md
└── legacy/
    └── health-platform-prototype/
```

- `一周训练计划.md`：当前标准训练计划。
- `docs/superpowers/specs/`：当前 PWA 产品规格与已暂停的原生 iOS 规格。
- `docs/superpowers/plans/`：当前路线图与已暂停的原生 iOS 实施计划。
- `docs/handoffs/`：可交给其他 Agent 独立执行的后续阶段交接单。
- `legacy/health-platform-prototype/`：现有 React/Vite Web 原型及其动作图片、文件解析和本地数据处理代码。

## 隐私边界

仓库不保存个人运行数据，包括：

- 原始体态照片。
- 个人身体指标与体态评测原文。
- 日常运动、饮食、睡眠和健康日志。
- AI 生成的个人健康评估。
- 本机 iCloud 路径、后台服务配置和运行日志。

这些资料仍保存在用户本机和私人 iCloud 中。PWA 第一阶段的训练数据只保存在主屏幕 Web App 的本地存储和用户主动导出的备份文件中，不应把运行数据提交到 Git 或静态托管服务。

## 下一步

下一步按照 [PWA 第一阶段实施计划](docs/superpowers/plans/2026-08-07-pwa-core-workout-executor.md) 建立独立的 `app/` 应用目录并开始开发。任何实现都应保持“打开即训练、记录低负担、本地数据可备份、原始资料不被 AI 覆盖”的产品边界。腾讯云同步应等第一阶段真实使用和备份恢复通过后，再按照 [第二阶段 Agent 交接单](docs/handoffs/tencent-cloud-sync-phase-2.md) 单独实施。
