# Workout Executor

一款供个人使用的训练执行器。产品目标是让用户打开 App 后立即知道上次完成了什么、下一次该练什么，并通过清晰的动作指导、低负担记录和周期体态归档，先稳定执行已有训练计划。

## 当前状态

- 产品定位与第一版范围已确认。
- 第一阶段已调整为可安装到 iPhone 主屏幕的 PWA，不需要 App Store 或完整 Xcode。
- PWA 产品设计规格已经完成，等待书面审阅。
- 原生 iOS 设计与实施计划已暂停，保留为未来迁移参考。
- PWA 工程尚未开始实现。
- 仓库保留了一份较早的 Web 健康平台原型，作为数据处理和交互经验参考，不代表最终 iOS 架构或界面。

## 仓库结构

```text
.
├── README.md
├── 一周训练计划.md
├── docs/
│   └── superpowers/
│       ├── specs/
│       │   ├── 2026-08-06-ios-workout-executor-design.md
│       │   └── 2026-08-07-pwa-workout-executor-design.md
│       └── plans/
│           ├── 2026-08-06-ios-workout-executor-roadmap.md
│           └── 2026-08-06-core-workout-executor-mvp.md
└── legacy/
    └── health-platform-prototype/
```

- `一周训练计划.md`：当前标准训练计划。
- `docs/superpowers/specs/`：当前 PWA 产品规格与已暂停的原生 iOS 规格。
- `docs/superpowers/plans/`：当前路线图与已暂停的原生 iOS 实施计划。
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

用户审阅 PWA 产品设计规格后，为新路线编写实施计划，再建立独立的 PWA 应用目录。任何实现都应保持“打开即训练、记录低负担、本地数据可备份、原始资料不被 AI 覆盖”的产品边界。
