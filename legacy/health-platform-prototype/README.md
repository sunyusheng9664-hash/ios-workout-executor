# Personal Health Platform

A local-first personal workout and health logging platform built with React, Vite, and a small Node.js read/write service.

The app is designed for one-person local use. It reads training, meal, body-metric, and log files from a local Obsidian folder, then writes daily records back to monthly Markdown files.

The published Sites version can also connect directly to the local `运动健康` folder through the browser's directory permission. This keeps Markdown as the source of truth while allowing the same hosted interface to run on macOS and Windows.

The repository contains a sanitized content snapshot under `content/`. Personal body metrics, posture photos, assessments, and historical health logs are excluded from Git. When a connected health folder is unavailable, the server falls back to the non-sensitive bundled content.

## What It Does

- Shows today's workout, meal tasks, completion progress, and quick logging entry.
- Keeps exercise posture images in the interface so movement names are understandable.
- Reads progress from Markdown records, including legacy logs.
- Writes daily records into `运动健康日志/YYYY-MM.md`.
- Records any number of foods with exact values or estimated nutrition ranges.
- Displays Codex-generated seven-day assessments and temporary plan overlays without changing the baseline plans.
- Uses a human-readable summary plus a fenced `health-log` YAML block for machine parsing.
- Runs as a single local production service on `127.0.0.1:37831`.

## Local Commands

Install dependencies:

```bash
npm install
```

Development mode:

```bash
npm run dev
```

Development URL (with live reload):

```text
http://127.0.0.1:37831/
```

## Connect iCloud Data From The Published Site

Use a current Chrome or Edge browser on each computer:

1. Make sure the `运动健康` folder is fully downloaded in iCloud Drive.
2. Open the published site and select `连接数据文件夹`.
3. Choose the folder that directly contains `一周训练计划.md` and `一周健身餐计划.md`.
4. Allow read and write access.

The browser remembers the selected folder when permission remains available. macOS and Windows grant access independently. Before each save, the app rereads the current monthly log and writes a backup under `运动健康日志/.backups/`.

After connecting the folder, the Apple Health panel can import the original Health app ZIP export or its `export.xml`. The browser processes the file locally, previews up to the latest 90 days, and merges only steps and sleep into the monthly logs. Existing workouts, meals, notes, and sleep scores are preserved.

Production build:

```bash
npm run build
```

Run the local production service:

```bash
npm run local:start
```

Default production URL:

```text
http://127.0.0.1:37831/
```

## Data Model

By default, the Node service treats the parent folder of this project as the data root. You can override that with:

```bash
HEALTH_DATA_ROOT=/path/to/obsidian/health/folder npm run local:start
```

Daily entries are written to:

```text
运动健康日志/YYYY-MM.md
```

Codex assessments and temporary adjustments are read from:

```text
运动健康评估/YYYY-MM.md
运动健康调整.md
```

Before updating an existing monthly log, the service creates a backup under:

```text
运动健康日志/.backups/
```

Writes use a temporary file and then replace the target file, reducing the chance of partial Markdown writes.

## API

- `GET /api/today?date=YYYY-MM-DD`
- `GET /api/progress`
- `POST /api/daily-entry`
- `POST /api/meal-entry`

`POST /api/daily-entry` upserts one daily block. Updating the same date replaces that date block instead of appending a duplicate.
`POST /api/meal-entry` adds, updates, or deletes one food entry without overwriting workout, sleep, steps, or other meals.

## Notes

This legacy prototype is intentionally local-first. It does not include account login, cloud sync, or real Apple HealthKit integration. Apple Health export files are parsed locally through the browser import flow. The future iOS app is specified separately in the repository product design document.
