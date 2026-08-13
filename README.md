# Workout Executor

一款面向个人训练场景的本地优先 PWA。它把“今天练什么、上次练到哪、如何继续”变成一条低摩擦流程：打开应用即可进入下一次主训练，训练中断后可从上次精确步骤续练。

> 这不是原生 iOS App，而是可从 iPhone Safari 添加到主屏幕使用的 Web App。

**在线体验：** [CloudBase 静态站点](https://sys-server-d5gkowx4t03a74d80-1302697156.tcloudbaseapp.com/workout/) · [Netlify 备用地址](https://workout-executor-sunyusheng9664.netlify.app)

## 解决的问题

多数个人训练计划停在“写出来”，真正容易中断的是执行：不知道下一练该做什么、临时中断后无法接续、训练记录分散且难以备份。这个项目用完成记录驱动训练序列，不把恢复和有氧误算成主训练进度，并把记录成本控制在训练当下。

## 当前能力

- 根据最近一次完成的主训练，显示下一次训练和动作顺序。
- 支持训练草稿、精确续练、补记历史、恢复/慢跑/游泳等非主序列活动。
- 在浏览器 IndexedDB 保存训练记录、设置和草稿；支持手动导出与恢复 JSON 备份。
- 作为可安装 PWA 提供离线应用外壳、计划与当前动作图；有训练进行中时延后更新，避免中断。
- 可选接入腾讯云 CloudBase：配置后可用邮箱验证码登录并同步训练记录；未配置时保持纯本地运行。

## 产品边界

- 默认不创建账号、不上传训练数据，也不包含广告、分析服务、身体照片或医疗建议。
- 本地数据随浏览器站点数据保存；清理浏览器数据或换机前，需通过“历史 → 设置 → 导出备份”手动保存 JSON。
- Playwright 的 iPhone 尺寸模拟用于自动化覆盖，不等同于真实 Mobile Safari 验收。

## 本地运行

需要 Node.js `>=22.12.0` 与 npm。

```bash
cd app
npm install
npm run dev
```

完整验证：

```bash
cd app
npm run verify
npx playwright install chromium
npm run test:e2e
```

`npm run verify` 执行静态检查、单元/集成测试和生产构建；端到端测试在独立临时目录内验证 IndexedDB、Service Worker、备份恢复和训练续练流程。

## 仓库结构

- `app/`：React、Vite、TypeScript PWA 与自动化测试。
- `一周训练计划.md`：当前标准训练计划。
- `docs/`：产品规格、实施计划和后续云同步交接资料。
- `legacy/`：较早的健康平台原型，仅作历史参考，不代表当前架构。

## 许可证

本项目采用 [MIT License](LICENSE)。
