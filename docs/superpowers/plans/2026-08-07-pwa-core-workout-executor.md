# PWA Core Workout Executor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an installable, offline-capable iPhone Home Screen Web App that shows the next required workout, guides the user through version-five exercises, saves interrupted sessions locally, records completion with minimal input, shows simple evidence-based history, and exports/restores a complete local backup.

**Architecture:** Create a new `app/` React/Vite/TypeScript application instead of extending the legacy health dashboard. Keep workout rules in pure domain modules, persist all personal data in IndexedDB through a repository boundary, and cache the app shell plus reviewed exercise images through a generated Service Worker. The deployed site is a static public shell; it contains no account, backend API, Tencent Cloud resource, analytics, or personal data.

**Tech Stack:** Node.js 22.12 or newer; npm 10; React 19.2.8; React Router 7.18.2; TypeScript 7.0.2; Vite 8.2.1; Vitest 4.1.10; idb 8.0.3; vite-plugin-pwa 1.3.0; Testing Library; Playwright 1.62.1; IndexedDB; Service Worker; Netlify static hosting.

## Global Constraints

- The app is private-use and single-user, but the static application URL may be opened by anyone who knows it; no personal data may be bundled or uploaded.
- Phase one has no login, server database, Tencent Cloud resource, API route, analytics, ad script, AI service, or network write.
- Personal workout data lives only in the installed Home Screen Web App's IndexedDB and user-exported JSON backups.
- The app must remain usable offline after one successful online initialization.
- The first screen answers “上次练了什么” and “下一次练什么” within 10 seconds.
- Main workouts advance only after confirmed completion; calendar changes never skip a missed workout.
- Recovery and cardio sessions never advance the four-workout main sequence.
- A confirmed workout defaults to the standard plan; only deviations and explicit performance values are stored.
- An empty load remains `null`; never copy a previous load into the current record.
- Every displayed exercise needs a reviewed illustration, exact prescription, one to three primary cues, and explicit common mistakes.
- The runtime seed is plan version `2026-08-06-v5` and must match the repository root `一周训练计划.md`.
- The three common warmups appear exactly once before every main, recovery, swimming, or easy-run session.
- Phase one exposes only `今日`, `计划`, and `历史`; training uses a full-screen route.
- Body photos, posture assessments, health logs, exported backups, cloud credentials, and real personal records must not enter Git.
- The app requests persistent browser storage but still treats JSON export as mandatory protection.
- A waiting Service Worker update must never reload an active workout without user confirmation.
- Target iOS 17 or newer for the Storage API and current Home Screen Web App behavior; verify on the user's actual iPhone before acceptance.
- Tencent Cloud is phase two. Do not execute `docs/handoffs/tencent-cloud-sync-phase-2.md` during this plan.

---

## Planned File Structure

```text
app/
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
├── playwright.config.ts
├── netlify.toml
├── index.html
├── public/
│   ├── icons/app-icon-192.png
│   ├── icons/app-icon-512.png
│   └── exercises/<23 reviewed WebP files>
├── src/
│   ├── app/App.tsx
│   ├── app/AppShell.tsx
│   ├── app/ErrorBoundary.tsx
│   ├── app/routes.tsx
│   ├── domain/types.ts
│   ├── domain/workoutPlanV5.ts
│   ├── domain/composeWorkout.ts
│   ├── domain/resolveNextWorkout.ts
│   ├── domain/sessionMachine.ts
│   ├── data/db.ts
│   ├── data/workoutRepository.ts
│   ├── data/backupService.ts
│   ├── data/storageProtection.ts
│   ├── features/today/TodayPage.tsx
│   ├── features/plan/PlanPage.tsx
│   ├── features/plan/ExerciseDetailPage.tsx
│   ├── features/history/HistoryPage.tsx
│   ├── features/history/SettingsSheet.tsx
│   ├── features/session/WorkoutSessionPage.tsx
│   ├── features/session/CompletionPage.tsx
│   ├── pwa/registerServiceWorker.ts
│   ├── pwa/InstallHelp.tsx
│   ├── styles/tokens.css
│   ├── styles/global.css
│   ├── main.tsx
│   └── test/setup.ts
├── tests/
│   ├── plan.test.ts
│   ├── resolver.test.ts
│   ├── session-machine.test.ts
│   ├── repository.test.ts
│   ├── backup.test.ts
│   ├── storage-protection.test.ts
│   ├── today-page.test.tsx
│   ├── plan-page.test.tsx
│   ├── history-page.test.tsx
│   ├── session-flow.test.tsx
│   ├── assets.test.ts
│   └── pwa-behavior.test.tsx
└── e2e/
    ├── core-workout.spec.ts
    ├── backup-restore.spec.ts
    └── offline-update.spec.ts
```

## Stable Interfaces

Use these exact names across tasks:

```ts
export type WorkoutCategory = 'main' | 'recovery' | 'cardio';
export type RecordStatus = 'completed' | 'undone';

export interface Prescription {
  sets: number;
  target: string;
}

export interface ExerciseDefinition {
  id: string;
  name: string;
  imagePath: string;
  cues: string[];
  commonMistakes: string[];
  alternativeExerciseId: string | null;
}

export interface WorkoutStep {
  id: string;
  exerciseId: string;
  prescription: Prescription;
}

export interface WorkoutTemplate {
  id: string;
  title: string;
  category: WorkoutCategory;
  steps: WorkoutStep[];
}

export interface WorkoutPlan {
  id: 'personal-standard-plan';
  version: '2026-08-06-v5';
  warmup: WorkoutStep[];
  exercises: ExerciseDefinition[];
  mainSequence: WorkoutTemplate[];
  auxiliary: WorkoutTemplate[];
}

export interface WorkoutStepSnapshot {
  stepId: string;
  exerciseId: string;
  exerciseName: string;
  imagePath: string;
  prescription: Prescription;
  cues: string[];
  commonMistakes: string[];
}

export interface WorkoutSnapshot {
  templateId: string;
  title: string;
  category: WorkoutCategory;
  planVersion: string;
  steps: WorkoutStepSnapshot[];
}

export interface WorkoutDraft {
  id: string;
  snapshot: WorkoutSnapshot;
  startedAt: string;
  currentStepIndex: number;
  updatedAt: string;
}

export interface ExercisePerformance {
  exerciseId: string;
  orderIndex: number;
  load: number | null;
  loadUnit: string | null;
  actualTarget: string | null;
  deviationNote: string | null;
}

export interface WorkoutRecord {
  id: string;
  snapshot: WorkoutSnapshot;
  startedAt: string;
  completedAt: string;
  updatedAt: string;
  status: RecordStatus;
  performances: ExercisePerformance[];
  note: string | null;
}

export interface UserSettings {
  id: 'singleton';
  installHelpDismissed: boolean;
  lastBackupAt: string | null;
  storagePersisted: boolean | null;
}

export interface AppMeta {
  id: 'singleton';
  schemaVersion: 1;
  planVersion: '2026-08-06-v5';
  installedAt: string;
}

export interface BackupEnvelope {
  format: 'workout-executor-backup';
  schemaVersion: 1;
  exportedAt: string;
  planVersion: string;
  drafts: WorkoutDraft[];
  records: WorkoutRecord[];
  settings: UserSettings;
}

export interface ImportPreview {
  add: number;
  update: number;
  skip: number;
}

export interface WorkoutRepository {
  getMeta(): Promise<AppMeta>;
  getSettings(): Promise<UserSettings>;
  saveSettings(settings: UserSettings): Promise<void>;
  getActiveDraft(): Promise<WorkoutDraft | null>;
  getRecords(): Promise<WorkoutRecord[]>;
  startDraft(snapshot: WorkoutSnapshot, now: string): Promise<WorkoutDraft>;
  updateDraftIndex(id: string, index: number, now: string): Promise<void>;
  completeDraft(id: string, performances: ExercisePerformance[], note: string | null, now: string): Promise<WorkoutRecord>;
  undoLatestCompletion(now: string): Promise<void>;
  replaceAll(envelope: BackupEnvelope): Promise<void>;
}
```

---

### Task 1: Scaffold the Isolated PWA and Test Harness

**Files:**
- Create: `app/package.json`
- Create: `app/tsconfig.json`
- Create: `app/vite.config.ts`
- Create: `app/index.html`
- Create: `app/src/test/setup.ts`
- Create: `app/src/app/App.tsx`
- Create: `app/src/main.tsx`
- Create: `app/src/styles/tokens.css`
- Create: `app/src/styles/global.css`
- Create: `app/tests/app-smoke.test.tsx`

**Interfaces:**
- Consumes: no production interface.
- Produces: `npm run test`, `npm run build`, `npm run lint`, and a minimal `App` root.

- [ ] **Step 1: Create the exact package manifest and install dependencies**

```json
{
  "name": "workout-executor-pwa",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "engines": {
    "node": ">=22.12.0"
  },
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview --host 0.0.0.0",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:e2e": "playwright test",
    "lint": "oxlint src tests e2e",
    "verify": "npm run lint && npm run test && npm run build",
    "verify:full": "npm run verify && npm run test:e2e"
  },
  "dependencies": {
    "idb": "8.0.3",
    "react": "19.2.8",
    "react-dom": "19.2.8",
    "react-router-dom": "7.18.2"
  },
  "devDependencies": {
    "@playwright/test": "1.62.1",
    "@testing-library/dom": "10.4.1",
    "@testing-library/jest-dom": "7.0.0",
    "@testing-library/react": "16.3.2",
    "@testing-library/user-event": "14.6.3",
    "@types/react": "19.2.18",
    "@types/react-dom": "19.2.4",
    "@vitejs/plugin-react": "6.0.5",
    "fake-indexeddb": "6.2.5",
    "jsdom": "30.0.1",
    "oxlint": "1.77.0",
    "typescript": "7.0.2",
    "vite": "8.2.1",
    "vite-plugin-pwa": "1.3.0",
    "vitest": "4.1.10"
  }
}
```

Run `cd app && npm install`. Commit the generated `package-lock.json`; never hand-edit it.

- [ ] **Step 2: Configure TypeScript, Vite, jsdom, and the initial manifest**

`vite.config.ts` must use React, `VitePWA({ registerType: 'prompt' })`, a manifest named `训练执行器`, `display: 'standalone'`, `start_url: '/'`, `theme_color: '#173F3A'`, and 192/512 PNG icons. Configure Vitest with `environment: 'jsdom'`, `setupFiles: './src/test/setup.ts'`, and `restoreMocks: true`.

`setup.ts` imports `fake-indexeddb/auto` and `@testing-library/jest-dom/vitest`.

- [ ] **Step 3: Write the failing smoke test**

```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../src/app/App';

describe('App', () => {
  it('renders the personal workout executor shell', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: '训练执行器' })).toBeInTheDocument();
  });
});
```

- [ ] **Step 4: Run RED**

Run `cd app && npm test -- tests/app-smoke.test.tsx`.

Expected: FAIL because `src/app/App.tsx` does not exist or exports no `App`.

- [ ] **Step 5: Add the minimal root and visual tokens**

`App.tsx` renders one `<main>` with the heading `训练执行器`. Define CSS variables for `--color-accent: #2F756B`, `--color-accent-dark: #173F3A`, `--color-background: #F6F4EF`, `--color-surface: #FFFFFF`, `--color-text: #18201F`, `--color-muted: #64706E`, `--radius-card: 18px`, and a system font stack. No dashboard cards or product features are added in this task.

- [ ] **Step 6: Run GREEN and build**

Run `cd app && npm run test -- tests/app-smoke.test.tsx && npm run build`.

Expected: one passing test and a successful `dist/` build.

- [ ] **Step 7: Commit**

```bash
git add app
git commit -m "feat: scaffold workout executor PWA"
```

---

### Task 2: Encode the Standard Plan and Deterministic Workout Rules

**Files:**
- Create: `app/src/domain/types.ts`
- Create: `app/src/domain/workoutPlanV5.ts`
- Create: `app/src/domain/composeWorkout.ts`
- Create: `app/src/domain/resolveNextWorkout.ts`
- Create: `app/src/domain/sessionMachine.ts`
- Create: `app/tests/plan.test.ts`
- Create: `app/tests/resolver.test.ts`
- Create: `app/tests/session-machine.test.ts`

**Interfaces:**
- Consumes: stable domain interfaces above and root `一周训练计划.md`.
- Produces: `workoutPlanV5`, `composeWorkout(template, plan)`, `resolveNextWorkout(plan, records, draft)`, and `SessionMachine`.

- [ ] **Step 1: Write failing plan tests**

Test exact version, the three warmups, four main IDs in order (`legs-core`, `push`, `pull-posture`, `full-body`), auxiliary IDs (`recovery`, `swimming`, `easy-run`), Monday's `bodyweight-squat`, Wednesday's three concrete mobility actions, Thursday's cable reverse fly with dumbbell alternative, and Friday plank `3 × 30 秒`. Assert every exercise has an image path, one to three cues, and at least one common mistake.

Use string projections such as `exerciseId|sets|target` so the expected prescriptions are explicit in the test and match `一周训练计划.md` verbatim.

- [ ] **Step 2: Run plan tests to verify RED**

Run `cd app && npm test -- tests/plan.test.ts`.

Expected: FAIL because `workoutPlanV5` does not exist.

- [ ] **Step 3: Implement the exact seed**

Create all 23 exercise definitions using Appendix A of `docs/superpowers/plans/2026-08-06-core-workout-executor-mvp.md` as the initial cues/mistakes draft and root `一周训练计划.md` as the prescription authority. Use `/exercises/<exercise-id>.webp` for image paths. `cable-reverse-fly.alternativeExerciseId` is `dumbbell-reverse-fly`; every other alternative is `null`.

- [ ] **Step 4: Write failing resolver and session-machine tests**

```ts
it('starts with legs when history is empty', () => {
  expect(resolveNextWorkout(workoutPlanV5, [], null).template.id).toBe('legs-core');
});

it('recovery does not advance the main sequence', () => {
  const records = [record('legs-core', 'main', '2026-08-01T10:00:00.000Z'), record('recovery', 'recovery', '2026-08-02T10:00:00.000Z')];
  expect(resolveNextWorkout(workoutPlanV5, records, null).template.id).toBe('push');
});

it('an active draft wins over a new workout', () => {
  expect(resolveNextWorkout(workoutPlanV5, [], draftAt(3)).mode).toBe('resume');
});

it('stops at the last step and requests completion', () => {
  const machine = new SessionMachine(1, 2);
  expect(machine.next()).toBe('complete');
  expect(machine.currentIndex).toBe(1);
});
```

- [ ] **Step 5: Run resolver tests to verify RED**

Run `cd app && npm test -- tests/resolver.test.ts tests/session-machine.test.ts`.

Expected: FAIL because resolver and state machine do not exist.

- [ ] **Step 6: Implement minimal pure rules**

`composeWorkout` returns `plan.warmup` followed by `template.steps` exactly once and produces immutable snapshots by joining exercise definitions. `resolveNextWorkout` ignores `undone`, recovery, and cardio records and wraps `full-body` back to `legs-core`. `SessionMachine` clamps the initial index to `0...stepCount-1`, returns `'moved'` or `'complete'` from `next()`, and never moves below zero from `previous()`.

- [ ] **Step 7: Run GREEN and commit**

Run `cd app && npm test -- tests/plan.test.ts tests/resolver.test.ts tests/session-machine.test.ts`.

Expected: all domain tests pass.

```bash
git add app/src/domain app/tests/plan.test.ts app/tests/resolver.test.ts app/tests/session-machine.test.ts
git commit -m "feat: encode standard workout rules"
```

---

### Task 3: Persist Drafts and Records in IndexedDB

**Files:**
- Create: `app/src/data/db.ts`
- Create: `app/src/data/workoutRepository.ts`
- Create: `app/tests/repository.test.ts`

**Interfaces:**
- Consumes: stable persistence types and `WorkoutSnapshot`.
- Produces: `createWorkoutRepository(dbName?: string): Promise<WorkoutRepository>` and schema version 1.

- [ ] **Step 1: Write failing repository tests**

Tests use a unique database name per case and prove: initial meta/settings exist; only one draft can exist; index persists after reopening; completing is atomic and idempotent; blank performance values stay `null`; the snapshot is unchanged when live plan changes; completed history sorts newest first; same-day undo changes status to `undone`; and an undone record remains queryable but no longer advances the resolver.

```ts
await expect(repository.completeDraft(draft.id, [], null, completedAt)).resolves.toMatchObject({ status: 'completed' });
await expect(repository.completeDraft(draft.id, [], null, completedAt)).rejects.toThrow('ALREADY_COMPLETED');
expect((await repository.getRecords())[0].snapshot.title).toBe('腿 + 核心');
```

- [ ] **Step 2: Run RED**

Run `cd app && npm test -- tests/repository.test.ts`.

Expected: FAIL because `createWorkoutRepository` does not exist.

- [ ] **Step 3: Create schema version 1**

Use `openDB` from `idb` with stores `meta`, `settings`, `drafts`, and `records`. `records` has indexes `by-completedAt` and `by-status`; `drafts` contains at most key `active`. Initialize singleton meta/settings in the upgrade transaction.

- [ ] **Step 4: Implement transactional lifecycle**

`startDraft` rejects with `ACTIVE_DRAFT_EXISTS`; `updateDraftIndex` changes only index and `updatedAt`; `completeDraft` reads draft, writes one record with the same UUID, and deletes the draft within one read-write transaction; a repeated completion rejects with `ALREADY_COMPLETED`. `undoLatestCompletion` uses local calendar date comparison and never deletes the record.

- [ ] **Step 5: Run GREEN and commit**

Run `cd app && npm test -- tests/repository.test.ts tests/resolver.test.ts`.

Expected: repository and resolver tests pass.

```bash
git add app/src/data/db.ts app/src/data/workoutRepository.ts app/tests/repository.test.ts
git commit -m "feat: persist local workout history"
```

---

### Task 4: Export, Validate, Merge, and Restore Backups

**Files:**
- Create: `app/src/data/backupService.ts`
- Create: `app/src/data/storageProtection.ts`
- Create: `app/tests/backup.test.ts`
- Create: `app/tests/storage-protection.test.ts`

**Interfaces:**
- Consumes: `WorkoutRepository`, `BackupEnvelope`, and browser Storage API.
- Produces: `createBackup`, `parseBackup`, `previewImport`, `mergeBackup`, `backupFilename`, and `requestPersistentStorage`.

- [ ] **Step 1: Write failing backup tests**

```ts
expect(backupFilename(new Date('2026-08-07T09:05:00+08:00')))
  .toBe('workout-executor-backup-2026-08-07-0905.json');
expect(() => parseBackup('{"schemaVersion":99}')).toThrow('UNSUPPORTED_SCHEMA_VERSION');
expect(previewImport(localEnvelope, incomingEnvelope)).toEqual({ add: 1, update: 1, skip: 1 });
```

Also test that malformed input makes no writes, duplicate UUID plus identical content is skipped, different content keeps the newer `updatedAt`, local-only records remain, and import either commits all stores or leaves them unchanged.

- [ ] **Step 2: Run backup tests to verify RED**

Run `cd app && npm test -- tests/backup.test.ts tests/storage-protection.test.ts`.

Expected: FAIL because backup functions do not exist.

- [ ] **Step 3: Implement exact envelope validation and merge**

Validate `format`, schema version 1, ISO dates, UUID strings, enum values, and required snapshot fields before opening a write transaction. Before import, generate a downloadable pre-import envelope. Merge records by ID; identical values skip, newer `updatedAt` updates, and import never deletes local-only records. Treat the active draft as a singleton: if local and incoming drafts differ, keep only the one with the newer `updatedAt`; never persist two active drafts.

- [ ] **Step 4: Implement storage persistence state**

`requestPersistentStorage` calls `navigator.storage.persisted()` first, then `navigator.storage.persist()` when available, returns `true`, `false`, or `null` when unsupported, and saves the result in settings. A false result displays a warning but does not block training.

- [ ] **Step 5: Run GREEN and commit**

Run `cd app && npm test -- tests/backup.test.ts tests/storage-protection.test.ts tests/repository.test.ts`.

Expected: all backup, storage, and repository tests pass.

```bash
git add app/src/data/backupService.ts app/src/data/storageProtection.ts app/tests/backup.test.ts app/tests/storage-protection.test.ts
git commit -m "feat: export and restore local backups"
```

---

### Task 5: Produce and Review the Exercise Illustration Set

**Files:**
- Create: 23 same-named WebP files under `app/public/exercises/` for every exercise ID in `workoutPlanV5`.
- Create: `app/public/icons/app-icon-192.png`
- Create: `app/public/icons/app-icon-512.png`
- Create: `app/tests/assets.test.ts`

**Interfaces:**
- Consumes: `ExerciseDefinition.imagePath`.
- Produces: loadable, reviewed instructional images and application icons.

- [ ] **Step 1: Write the failing asset coverage test**

The test reads each file from `public`, verifies it exists, has nonzero size, uses `.webp`, and asserts the plan contains exactly 23 unique paths. Run it and confirm all 23 missing paths are reported.

- [ ] **Step 2: Reuse only exact legacy matches**

The only legacy candidates are `plank`, `lunge`, and `thoracic-rotation`. Inspect each at full resolution; reuse only when the depicted movement and equipment match the current name and cues. A different squat, row, press, stretch, or equipment is rejected even if visually attractive.

- [ ] **Step 3: Generate missing images with locked art direction**

Use the image generation skill once per missing exercise with this prompt:

```text
Create a square 1024×1024 instructional fitness illustration for an iPhone workout web app. Show one adult male with neutral proportions performing [EXERCISE] using the correct equipment. Restrained professional flat line illustration, clean off-white background, charcoal outlines, one muted teal accent, no text, no logos, no gradients, no decorative gym scene. The body pose, joint alignment, direction of force, and equipment relationship must be unmistakable at phone size. Full body and equipment must fit safely inside the frame with generous margins.
```

For unilateral movements, show start and end positions within one image. Convert accepted output to same-named WebP without cropping or altering the pose.

- [ ] **Step 4: Perform content review**

Check every image for cropped limbs, impossible joints, wrong cable direction, incorrect equipment, and mismatch with cues. The user or trainer reviews all 23 before release. Failed images are regenerated; blank boxes, stock icons, and decorative substitutes are forbidden.

- [ ] **Step 5: Run GREEN and commit**

Run `cd app && npm test -- tests/assets.test.ts && npm run build`.

Expected: all 23 assets and both icons exist and the production build includes them.

```bash
git add app/public app/tests/assets.test.ts
git commit -m "feat: add reviewed exercise illustrations"
```

---

### Task 6: Build Today, Plan, History, and Settings Surfaces

**Files:**
- Create: `app/src/app/AppShell.tsx`
- Create: `app/src/app/ErrorBoundary.tsx`
- Create: `app/src/app/routes.tsx`
- Create: `app/src/features/today/TodayPage.tsx`
- Create: `app/src/features/plan/PlanPage.tsx`
- Create: `app/src/features/plan/ExerciseDetailPage.tsx`
- Create: `app/src/features/history/HistoryPage.tsx`
- Create: `app/src/features/history/SettingsSheet.tsx`
- Create: `app/tests/today-page.test.tsx`
- Create: `app/tests/plan-page.test.tsx`
- Create: `app/tests/history-page.test.tsx`

**Interfaces:**
- Consumes: repository, plan, resolver, composer, backup functions.
- Produces: three-tab app shell and user-visible backup/import actions.

- [ ] **Step 1: Write failing page tests**

Today tests assert first launch shows `腿 + 核心`, `还没有完成记录`, warmups before formal actions, and `开始本次训练`; a draft changes the button to `继续训练`; a completed legs record shows last workout and next `胸 + 肩 + 三头`.

Plan tests assert four main sections plus recovery/swimming/run and the three specific Wednesday actions. Exercise detail asserts image alt text `徒手深蹲动作示意图`, prescription, cues, mistakes, and cable reverse fly alternative.

History tests assert main-only weekly count, cumulative main count, newest-first records, undone label, no unsupported weight trend, storage status, last backup date, export, and import preview.

- [ ] **Step 2: Run page tests to verify RED**

Run `cd app && npm test -- tests/today-page.test.tsx tests/plan-page.test.tsx tests/history-page.test.tsx`.

Expected: FAIL because pages do not exist.

- [ ] **Step 3: Implement the shell and Today page**

Use `BrowserRouter` with only `今日`, `计划`, and `历史` tabs plus the full-screen training and exercise-detail routes. Add an error boundary that offers a safe reload and backup entry without clearing IndexedDB. All controls have 44px minimum targets. Today order is fixed: next workout, last workout, ordered preview, primary action, compact weekly count. Do not show greetings, calories, nutrition, generic tips, or empty future features.

- [ ] **Step 4: Implement Plan and Exercise Detail**

Plan is read-only in phase one. Show common warmup once as its own section, four main templates in order, then auxiliary templates. Exercise details show the real image, exact prescription, up to three cues, collapsed mistakes, and named alternative when present.

- [ ] **Step 5: Implement History and Settings**

History shows current local week `x/4`, cumulative main count, and records with status. Settings requests persistent storage, downloads a backup, picks a JSON file, shows add/update/skip preview, requires confirmation, creates pre-import backup, and only then merges.

- [ ] **Step 6: Run GREEN, accessibility assertions, and commit**

Run `cd app && npm test -- tests/today-page.test.tsx tests/plan-page.test.tsx tests/history-page.test.tsx && npm run build`.

Expected: page tests pass with no missing accessible names.

```bash
git add app/src/app app/src/features app/tests/today-page.test.tsx app/tests/plan-page.test.tsx app/tests/history-page.test.tsx
git commit -m "feat: add workout planning surfaces"
```

---

### Task 7: Build Guided Training, Completion, and Same-Day Undo

**Files:**
- Create: `app/src/features/session/WorkoutSessionPage.tsx`
- Create: `app/src/features/session/CompletionPage.tsx`
- Create: `app/tests/session-flow.test.tsx`
- Modify: `app/src/features/today/TodayPage.tsx`

**Interfaces:**
- Consumes: `SessionMachine`, repository, snapshots, performance types.
- Produces: full-screen start/resume/complete flow and same-day undo.

- [ ] **Step 1: Write failing session-flow tests**

Tests prove start creates a draft at first warmup; next/previous persists exact index; remount resumes the same exercise; final next opens completion; no performance input still completes; blank load remains null; explicit load/deviation is stored; rapid double confirmation yields one record; completing recovery does not advance main sequence; same-day undo restores the prior next workout.

- [ ] **Step 2: Run RED**

Run `cd app && npm test -- tests/session-flow.test.tsx`.

Expected: FAIL because session pages do not exist.

- [ ] **Step 3: Implement guided workout**

Display in order: progress, image, action name, prescription, one to three cues, collapsed mistakes, read-only last explicit performance if one exists, previous button, and next/completion button. No set-by-set checkboxes. Exit persists position and returns to Today.

Include this fixed safety copy: `如出现明显头晕、恶心、视野发黑、接近晕厥、胸痛、心悸或异常气短，请立即停止训练并根据情况寻求医疗评估。`

- [ ] **Step 4: Implement completion and undo**

Completion maps trimmed empty strings to null, disables confirmation while saving, uses the repository transaction, then shows exactly one evidence-backed message such as `累计完成 1 次主训练`. Today shows `撤销刚才完成` only for the newest completion on the current local date and requires confirmation.

- [ ] **Step 5: Run GREEN and commit**

Run `cd app && npm test -- tests/session-flow.test.tsx tests/repository.test.ts tests/resolver.test.ts`.

Expected: all session, persistence, and sequence tests pass.

```bash
git add app/src/features/session app/src/features/today/TodayPage.tsx app/tests/session-flow.test.tsx
git commit -m "feat: guide and complete workouts"
```

---

### Task 8: Add Install, Offline, and Safe Update Behavior

**Files:**
- Create: `app/src/pwa/registerServiceWorker.ts`
- Create: `app/src/pwa/InstallHelp.tsx`
- Create: `app/tests/pwa-behavior.test.tsx`
- Modify: `app/src/main.tsx`
- Modify: `app/src/app/AppShell.tsx`
- Modify: `app/vite.config.ts`

**Interfaces:**
- Consumes: Vite PWA registration callbacks and active-draft state.
- Produces: installation guidance, offline-ready status, and user-controlled updates.

- [ ] **Step 1: Write failing PWA behavior tests**

Test that normal Safari mode shows Chinese Add-to-Home-Screen instructions; standalone mode hides them; `onOfflineReady` shows `已可离线使用`; `onNeedRefresh` shows `发现新版本`; active workout disables immediate refresh and uses `完成训练后更新` copy.

- [ ] **Step 2: Run RED**

Run `cd app && npm test -- tests/pwa-behavior.test.tsx`.

Expected: FAIL because registration and install components do not exist.

- [ ] **Step 3: Implement prompt-based registration and caching**

Use `registerSW({ immediate: true, onOfflineReady, onNeedRefresh })`. Cache all build assets and `/exercises/*.webp`; use navigation fallback to `/index.html`. Do not cache any external API because phase one has none. The refresh action calls the returned `updateSW(true)` only when no active workout exists or after the user confirms leaving it.

- [ ] **Step 4: Implement install and initialization states**

Detect standalone with `window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true`. Before Service Worker activation, offline mode shows `需要先联网完成初始化`. Installation help uses Safari steps and can be dismissed without blocking training.

- [ ] **Step 5: Run unit and production build checks**

Run `cd app && npm test -- tests/pwa-behavior.test.tsx && npm run build`.

Expected: tests pass; `dist/manifest.webmanifest` and generated Service Worker files exist.

- [ ] **Step 6: Commit**

```bash
git add app/src/pwa app/src/main.tsx app/src/app/AppShell.tsx app/vite.config.ts app/tests/pwa-behavior.test.tsx
git commit -m "feat: install and run workouts offline"
```

---

### Task 9: Verify End to End, Deploy the Static Shell, and Install on iPhone

**Files:**
- Create: `app/playwright.config.ts`
- Create: `app/e2e/core-workout.spec.ts`
- Create: `app/e2e/backup-restore.spec.ts`
- Create: `app/e2e/offline-update.spec.ts`
- Create: `app/netlify.toml`
- Modify: `README.md`

**Interfaces:**
- Consumes: complete phase-one app.
- Produces: repeatable verification, HTTPS deployment, and user-installed Home Screen Web App.

- [x] **Step 1: Write failing end-to-end tests**

Use an iPhone-sized Playwright project. Cover fresh legs start, exact resume after page close, complete-to-push advance, recovery non-advance, double-confirm idempotency, backup export/import restore, corrupted backup rejection, offline reload after initial visit, and update banner that does not interrupt a draft.

- [x] **Step 2: Run E2E to verify RED**

Run `cd app && npx playwright install chromium && npm run test:e2e`.

Expected: at least the offline/update and restore assertions fail before final wiring.

- [x] **Step 3: Add static hosting configuration**

`netlify.toml` sets `command = "npm run build"`, `publish = "dist"`, SPA fallback `/* /index.html 200`, `Cache-Control: no-cache` for the Service Worker and manifest, and immutable one-year caching only for hashed assets. No environment variable or function is configured.

- [x] **Step 4: Run the full local verification**

```bash
cd app
npm run lint
npm run test
npm run build
npm run test:e2e
cd ..
git diff --check
```

Expected: all unit and E2E tests pass, production build succeeds, and `git diff --check` prints nothing.

- [x] **Step 5: Deploy to Netlify without adding personal data**

Use the Netlify deployment workflow on `app/dist`. Confirm the resulting HTTPS site contains only static code, plan content, and exercise assets. Do not configure a database, identity provider, analytics, environment secret, or Tencent Cloud integration.

- [ ] **Step 6: Perform user-assisted iPhone acceptance**

On the user's iPhone: open the HTTPS URL in Safari, Share → Add to Home Screen → enable `作为 Web App 打开`, launch from the icon, complete offline initialization, enable Airplane Mode, start and complete a test workout, force-close during a second workout, verify exact resume, export backup to Files, clear only test data, import backup, and verify sequence/history restoration.

Also verify Dynamic Type, VoiceOver labels, dark mode, reduced motion, 44px targets, no image crop, and no personal data in network requests.

- [x] **Step 7: Update README with exact run and recovery instructions**

Document Node/npm versions actually used, `cd app && npm install`, `npm run dev`, `npm run verify`, `npm run test:e2e`, deployed HTTPS URL, iPhone install steps, local-data warning, backup/restore steps, phase-one exclusions, and the pointer to `docs/handoffs/tencent-cloud-sync-phase-2.md`.

- [x] **Step 8: Commit final verification**

```bash
git add app README.md
git commit -m "test: verify installable workout PWA"
```

---

## Scope Boundary and Spec Coverage

- Tasks 1–2 cover the standard plan, deterministic ordering, and isolated maintainable PWA structure.
- Tasks 3–4 cover local-first persistence, unknown-value handling, storage protection, and complete backup recovery.
- Task 5 covers the required reviewed action illustrations.
- Tasks 6–7 cover Today, Plan, History, guided execution, interruption recovery, light logging, true completion feedback, and same-day undo.
- Tasks 8–9 cover Home Screen installation, offline behavior, controlled updates, accessibility, HTTPS deployment, and iPhone acceptance.
- Body photos and posture analysis are not represented in the phase-one schema.
- CloudBase, login, server sync, cloud storage, and Tencent Cloud purchasing are excluded. Their future contract is `docs/handoffs/tencent-cloud-sync-phase-2.md`.
