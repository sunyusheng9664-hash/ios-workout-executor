# Four Self-Contained Workout Templates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the global-warmup workout plan with the user's four self-contained strength templates, their accurate action images, and a migration that preserves old workout snapshots.

**Architecture:** Replace the version-five plan module with a version-six module whose templates each own their complete action sequence. `composeWorkout` copies only the chosen template, while the resolver and Today page use a persisted draft snapshot when resuming so a v5 draft remains usable after the release. Increment the IndexedDB metadata version without changing existing draft or record objects.

**Tech Stack:** React 19, TypeScript 7, Vite PWA, IndexedDB (`idb`), Vitest, Testing Library, Playwright, WebP static assets.

## Global Constraints

- Use plan version `2026-08-10-v6`; do not retain a plan-level `warmup` field.
- Strength rotation is exactly `plan-3 → plan-2 → plan-4 → plan-1 → plan-3` and advances only after a completed `main` record.
- Every new strength session begins with that template's first step; no shared warmup is prepended.
- Preserve persisted v5 draft and record `WorkoutSnapshot` steps and image paths unchanged.
- Use the supplied matching images for `cable-triceps-pushdown` and `incline-machine-chest-press`; never substitute a generic machine chest press.
- Keep recovery, swimming, and easy-run auxiliary records non-advancing.
- Update root `一周训练计划.md` and `legacy/health-platform-prototype/content/一周训练计划.md` identically, then verify with `cmp -s`.
- Do not add cloud services, account data, analytics, medical claims, or a plan editor.

---

## File structure

| File | Responsibility |
| --- | --- |
| `app/src/domain/types.ts` | Permits versioned plan metadata and removes the obsolete global-warmup shape. |
| `app/src/domain/workoutPlanV6.ts` | Owns the exact v6 exercise definitions, templates, cues, image paths, and rotation order. |
| `app/src/domain/composeWorkout.ts` | Creates immutable snapshots from only a template's own steps. |
| `app/src/domain/resolveNextWorkout.ts` | Chooses new v6 templates and safely resumes any persisted snapshot. |
| `app/src/data/db.ts` | Raises IndexedDB to v2 and stamps the current metadata version without rewriting snapshots. |
| `app/src/features/today/TodayPage.tsx` | Displays a draft snapshot on resume and removes global-warmup presentation. |
| `app/src/features/plan/PlanPage.tsx` | Shows each full template, without a standalone common-warmup section. |
| `app/src/features/plan/ExerciseDetailPage.tsx` | Resolves action context only from a template, never a removed common-warmup route. |
| `app/public/exercises/*.webp` | Holds the exact reviewed exercise illustrations used by v6. |
| `app/tests/*.test.*`, `app/e2e/core-workout.spec.ts` | Proves data, migration, page, asset, and real execution behavior. |
| `一周训练计划.md`, `legacy/health-platform-prototype/content/一周训练计划.md` | Holds the identical, human-readable standard plan. |

### Task 1: Lock the v6 plan, snapshot behavior, and resolver migration with failing tests

**Files:**
- Create: `app/src/domain/workoutPlanV6.ts`
- Delete: `app/src/domain/workoutPlanV5.ts`
- Modify: `app/src/domain/types.ts`, `app/src/domain/composeWorkout.ts`, `app/src/domain/resolveNextWorkout.ts`, `app/src/data/db.ts`, `app/src/data/backupService.ts`, `app/src/features/today/TodayPage.tsx`, `app/src/features/plan/PlanPage.tsx`, `app/src/features/plan/ExerciseDetailPage.tsx`, `app/src/styles/global.css`
- Modify: `app/tests/plan.test.ts`, `app/tests/resolver.test.ts`, `app/tests/repository.test.ts`, `app/tests/history-page.test.tsx`, `app/tests/app-shell.test.tsx`, `app/tests/pwa-behavior.test.tsx`, `app/tests/backup.test.ts`, `app/tests/session-flow.test.tsx`, `app/tests/today-page.test.tsx`, `app/tests/plan-page.test.tsx`, `app/tests/assets.test.ts`, `app/e2e/core-workout.spec.ts`

**Interfaces:**
- Consumes: `WorkoutTemplate`, `WorkoutSnapshot`, persisted `WorkoutDraft` and `WorkoutRecord` types.
- Produces: `workoutPlanV6: WorkoutPlan`; `composeWorkout(template, plan): WorkoutSnapshot`; `resolveNextWorkout(plan, records, draft): NextWorkoutResolution`.

- [ ] **Step 1: Replace the v5 expectations with failing v6 plan tests.**

  Assert the version, order, and exact prescriptions below in `app/tests/plan.test.ts`:

  ```ts
  expect(workoutPlanV6.version).toBe('2026-08-10-v6');
  expect(workoutPlanV6.mainSequence.map(({ id }) => id)).toEqual([
    'plan-3', 'plan-2', 'plan-4', 'plan-1'
  ]);
  expect(workoutPlanV6.mainSequence[0].steps.map(({ exerciseId }) => exerciseId)).toEqual([
    'foam-roll-legs', 'supine-knee-bent-medicine-ball-overhead-lower', 'inchworm',
    'seated-leg-extension', 'incline-machine-chest-press', 'cable-front-raise',
    'cable-triceps-pushdown'
  ]);
  expect(workoutPlanV6.mainSequence[1].steps.map(({ exerciseId }) => exerciseId)).toEqual([
    'foam-roll-lats', 'prone-alternating-superman', 'band-overhead-pass-through',
    'machine-chest-press', 'seated-cable-row', 'seated-barbell-shoulder-press',
    'cable-triceps-pushdown'
  ]);
  ```

  Add these exact ID assertions for the two remaining main templates, plus exact set / target assertions for all four templates:

  ```ts
  expect(workoutPlanV6.mainSequence[2].steps.map(({ exerciseId }) => exerciseId)).toEqual([
    'band-face-pull', 'lat-pulldown', 'seated-cable-row', 'romanian-deadlift',
    'hip-thrust', 'dead-bug', 'calf-raise'
  ]);
  expect(workoutPlanV6.mainSequence[3].steps.map(({ exerciseId }) => exerciseId)).toEqual([
    'foam-roll-back-shoulder', 'band-overhead-pass-through', 'prone-alternating-superman',
    'cable-upright-row', 'dumbbell-lying-triceps-extension', 'barbell-curl'
  ]);
  ```

  Assert `composeWorkout(workoutPlanV6.mainSequence[0], workoutPlanV6)` contains exactly seven steps and its first step is `foam-roll-legs`; do not reference `plan.warmup`.

- [ ] **Step 2: Add failing resolver tests for v6 rotation and a persisted v5 draft.**

  ```ts
  expect(resolveNextWorkout(workoutPlanV6, [], null).template.id).toBe('plan-3');
  expect(resolveNextWorkout(workoutPlanV6, [record('plan-4', 'main', at)], null).template.id)
    .toBe('plan-1');

  const legacyDraft = {
    ...draftAt(2),
    snapshot: { templateId: 'legs-core', title: '腿 + 核心', category: 'main',
      planVersion: '2026-08-06-v5', steps: [legacySnapshotStep] }
  };
  expect(resolveNextWorkout(workoutPlanV6, [], legacyDraft)).toMatchObject({
    mode: 'resume', draft: legacyDraft, template: { id: 'legs-core', title: '腿 + 核心' }
  });
  ```

  Update repository metadata tests to expect the new version for a freshly opened database. Add a database-v1 fixture with a v5 `AppMeta`, one draft, and one record; opening through the v2 database must update only `meta.planVersion` while draft and record snapshots remain deep-equal.

- [ ] **Step 3: Run focused tests and confirm they fail for missing v6 data and obsolete warmup assumptions.**

  Run: `npm test -- --run tests/plan.test.ts tests/resolver.test.ts tests/repository.test.ts`

  Expected: failure because `workoutPlanV6` does not exist and existing types/compose behavior still require `warmup`.

- [ ] **Step 4: Implement the versioned plan and migration boundaries.**

  1. Change `WorkoutPlan.version` and `AppMeta.planVersion` from v5 string literals to `string`; remove `WorkoutPlan.warmup`. Define `Prescription.sets` as `number | '3–4'`, so only the source plan's one variable set count is representable.
  2. Create `workoutPlanV6.ts`, with `imagePath: /exercises/<id>.webp`, one to three cues, and at least one common mistake per definition. Use these exact main-template titles: `计划 3：腿 + 核心 + 胸肩手臂`, `计划 2：胸 + 背 + 肩`, `计划 4：背部强化 + 后链补足`, `计划 1：肩部稳定 + 手臂基础`.
  3. Encode exact prescriptions: plan 3 `1×3–5 分钟`, `3×10–12 次`, `2×8 次`, `3×12–15 次`, `3×10–12 次`, `3×12–15 次`, `3×12–15 次`; plan 2 `1×3–5 分钟`, `2×每侧 12 次`, `2×10–15 次`, `3–4×8–12 次`, `4×10–12 次`, `3×8–10 次`, `3×12–15 次`; plan 4 `3×12–15 次`, `4×10–12 次`, `3×10–12 次`, `4×8–10 次`, `3×12–15 次`, `3×每侧 10 次`, `3×15–20 次`; plan 1 `1×3–5 分钟`, `2×10–15 次`, `3×每侧 12 次`, `3×10–12 次`, `3×10–12 次`, `3×10–12 次`.
  4. Make `composeWorkout` map `template.steps` only. Keep its frozen-copy behavior. Update `parseStepSnapshot` in `backupService.ts` to accept either a positive integer or the exact string `'3–4'` for `prescription.sets`, and reject every other string; add backup round-trip and invalid-string tests.
  5. For a draft, return a display template reconstructed from `draft.snapshot` (`id`, `title`, `category`, empty `steps`) rather than looking up the ID in the current plan. In Today, use `draft.snapshot` as the resume preview and only call `composeWorkout` for a new start.
  6. Move every active-plan import, including the three production pages, from `workoutPlanV5` to `workoutPlanV6`; then delete `workoutPlanV5.ts`. Tests that simulate a v5 draft or record must use a literal immutable snapshot object rather than importing the retired plan module.
  7. In Today, use `resolution.draft.snapshot` for the `resume` preview and only use `composeWorkout` for a new start. Remove `warmup-row` selection and the `热身开始` badge. In PlanPage, remove the common-warmup card and use the copy `每套计划都包含自己的准备动作和正式训练动作。`. In ExerciseDetailPage, remove the `common-warmup` branch. Delete the unused `.warmup-row` CSS rule.

- [ ] **Step 5: Raise the database metadata migration.**

  Set `WORKOUT_DATABASE_VERSION` to `2`, make fresh `initialMeta()` return `2026-08-10-v6`, and add an `oldVersion < 2` upgrade branch that reads the singleton metadata and writes `{ ...meta, planVersion: '2026-08-10-v6' }`. It must not access `drafts` or `records` in that branch.

- [ ] **Step 6: Run the focused tests and commit the data layer.**

  Run: `npm test -- --run tests/plan.test.ts tests/resolver.test.ts tests/repository.test.ts`

  Expected: PASS.

  ```bash
  git add -u app/src/domain app/src/features app/src/styles/global.css
  git add app/src/domain/types.ts app/src/domain/composeWorkout.ts app/src/domain/resolveNextWorkout.ts app/src/data/db.ts app/src/data/backupService.ts
  git add app/src/domain/workoutPlanV6.ts app/tests/plan.test.ts app/tests/resolver.test.ts app/tests/repository.test.ts app/tests/history-page.test.tsx app/tests/app-shell.test.tsx app/tests/pwa-behavior.test.tsx app/tests/backup.test.ts app/tests/session-flow.test.tsx app/tests/today-page.test.tsx app/tests/plan-page.test.tsx app/tests/assets.test.ts app/e2e/core-workout.spec.ts
  git commit -m "feat: add self-contained workout templates"
  ```

### Task 2: Replace action illustrations and prove the two newly supplied mappings

**Files:**
- Modify: `app/public/exercises/cable-triceps-pushdown.webp`, `app/public/exercises/incline-machine-chest-press.webp`
- Create: `app/public/exercises/foam-roll-legs.webp`, `app/public/exercises/supine-knee-bent-medicine-ball-overhead-lower.webp`, `app/public/exercises/cable-front-raise.webp`, `app/public/exercises/foam-roll-lats.webp`, `app/public/exercises/lat-pulldown.webp`, `app/public/exercises/romanian-deadlift.webp`, `app/public/exercises/hip-thrust.webp`, `app/public/exercises/dead-bug.webp`, `app/public/exercises/calf-raise.webp`, `app/public/exercises/foam-roll-back-shoulder.webp`, `app/public/exercises/cable-upright-row.webp`, `app/public/exercises/dumbbell-lying-triceps-extension.webp`
- Modify: `app/tests/assets.test.ts`, `app/tests/plan-page.test.tsx`

**Interfaces:**
- Consumes: `workoutPlanV6.exercises[].imagePath` and user-supplied PNG source images.
- Produces: non-empty WebP assets at every unique current plan image path.

- [ ] **Step 1: Add failing assertions for the new plan asset count and exact image paths.**

  Replace the v5 count assertion with the unique v6 exercise-path count. Add:

  ```ts
  expect(workoutPlanV6.exercises.find(({ id }) => id === 'cable-triceps-pushdown')?.imagePath)
    .toBe('/exercises/cable-triceps-pushdown.webp');
  expect(workoutPlanV6.exercises.find(({ id }) => id === 'incline-machine-chest-press')?.imagePath)
    .toBe('/exercises/incline-machine-chest-press.webp');
  ```

  In the detail-page tests, route to plan 3's incline press and plan 2's triceps pushdown and assert the matching `img` `src` values and Chinese alt text.

- [ ] **Step 2: Run the asset and page tests to verify missing v6 asset failures.**

  Run: `npm test -- --run tests/assets.test.ts tests/plan-page.test.tsx`

  Expected: FAIL listing the new WebP paths that have not yet been created.

- [ ] **Step 3: Convert the reviewed source assets to deterministic WebP names.**

  Convert from an external exercise-assets directory for every existing matching v6 action. Convert the supplied clipboard PNGs as follows:

  ```text
  codex-clipboard-a01a1bd5-c9be-4647-bd6d-9b352cb634b3.png
    -> app/public/exercises/cable-triceps-pushdown.webp
  codex-clipboard-6d0b4118-64dc-40b7-b153-348d3da4230b.png
    -> app/public/exercises/incline-machine-chest-press.webp
  ```

  Retain the existing source-library WebPs only for unchanged recovery/cardio actions that have no new matching source illustration. Before conversion, visually verify every new filename against the action title shown on the source image. After conversion, verify `file` reports WebP and files are non-empty.

- [ ] **Step 4: Run asset and page tests, then commit the approved static assets.**

  Run: `npm test -- --run tests/assets.test.ts tests/plan-page.test.tsx`

  Expected: PASS.

  ```bash
  git add app/public/exercises app/tests/assets.test.ts app/tests/plan-page.test.tsx
  git commit -m "feat: add approved workout action illustrations"
  ```

### Task 3: Update the Today, Plan, and action-detail UI to remove global warmup behavior

**Files:**
- Delete: `app/src/domain/workoutPlanV5.ts`
- Modify: `app/src/features/today/TodayPage.tsx`, `app/src/features/plan/PlanPage.tsx`, `app/src/features/plan/ExerciseDetailPage.tsx`, `app/src/styles/global.css`
- Modify: `app/tests/today-page.test.tsx`, `app/tests/plan-page.test.tsx`, `app/tests/session-flow.test.tsx`, `app/e2e/core-workout.spec.ts`

**Interfaces:**
- Consumes: `workoutPlanV6`, the resolver's resume template, and `WorkoutDraft.snapshot`.
- Produces: full-template previews and step-by-step sessions that match one immutable snapshot.

**Dependency note:** Task 1's review-fix round may complete part or all of these source changes because they are required for TypeScript validity after removing the global `warmup` field. Preserve those changes; this task then verifies the exact UI behavior and implements only any remaining requirements.

- [ ] **Step 1: Write failing UI and browser tests for the self-contained first template.**

  Change Today expectations to:

  ```ts
  await screen.findByRole('heading', { name: '计划 3：腿 + 核心 + 胸肩手臂' });
  expect(within(preview).getByText('泡沫轴腿部放松')).toBeInTheDocument();
  expect(within(preview).getByText('绳索下压')).toBeInTheDocument();
  expect(screen.queryByText('热身开始')).not.toBeInTheDocument();
  ```

  Assert PlanPage has all four new headings and has no heading named `通用热身`. Update the first Playwright flow to land on `泡沫轴腿部放松`, then after two Next presses land on `毛毛虫爬` at `动作 3 / 7`; after completion it must show plan 2. Add a seeded legacy v5 draft page test that renders the saved legacy title and its saved first step instead of throwing `UNKNOWN_WORKOUT_TEMPLATE`.

- [ ] **Step 2: Run the relevant UI tests and confirm failures reflect obsolete copy or sequence lengths.**

  Run: `npm test -- --run tests/today-page.test.tsx tests/plan-page.test.tsx tests/session-flow.test.tsx && npm run test:e2e -- core-workout.spec.ts`

  Expected: failures until the pages stop accessing `plan.warmup` and v5 titles.

- [ ] **Step 3: Implement minimal UI changes.**

  1. In Today, remove `warmup-row` selection and the `热身开始` badge. Render the preview steps unchanged, using the resume snapshot when `resolution.mode === 'resume'`.
  2. In PlanPage, replace introductory copy with `每套计划都包含自己的准备动作和正式训练动作。`; remove the common-warmup card; render current main templates in their defined order, then auxiliary templates.
  3. In ExerciseDetailPage, remove the `common-warmup` branch from `templateSteps`; lookup context only across active templates.
  4. Remove the unused `.warmup-row` CSS rule if no component retains that class.
  5. Update the three UI source imports to `workoutPlanV6`, delete `workoutPlanV5.ts` after every production import is migrated, and keep literal old snapshot data only in migration tests.

- [ ] **Step 4: Run focused UI tests and commit.**

  Run: `npm test -- --run tests/today-page.test.tsx tests/plan-page.test.tsx tests/session-flow.test.tsx && npm run test:e2e -- core-workout.spec.ts`

  Expected: PASS.

  ```bash
  git add app/src/features app/src/styles/global.css app/tests/today-page.test.tsx app/tests/plan-page.test.tsx app/tests/session-flow.test.tsx app/e2e/core-workout.spec.ts
  git commit -m "feat: show self-contained workout sessions"
  ```

### Task 4: Synchronize the human-readable standard plan

**Files:**
- Modify: `一周训练计划.md`, `legacy/health-platform-prototype/content/一周训练计划.md`
- Test: both files with `cmp -s`

**Interfaces:**
- Consumes: the exact v6 template data and the user's `四次力量训练计划_表格版.md` source.
- Produces: two byte-identical documents that express the same execution plan as the app.

- [ ] **Step 1: Write the new standard-plan content.**

  Replace the v5/global-warmup schedule with a v6 document that has this weekly order: Monday plan 3, Tuesday plan 2, Wednesday recovery with foam rolling and stretching, Thursday plan 4, Friday plan 1, and weekend slow run / swim / rest. Include the four full tables in exact action order and prescriptions from Task 1. State plainly: `每套训练包含自己的准备动作，不再使用统一热身。`

- [ ] **Step 2: Copy the finalized document to the embedded prototype copy and verify equality.**

  Run: `cmp -s 一周训练计划.md legacy/health-platform-prototype/content/一周训练计划.md`

  Expected: exit code `0`.

- [ ] **Step 3: Check no stale source-of-truth headings remain.**

  Run: `rg -n "^## 每次训练前的统一热身$|^## 周一：腿 \+ 核心$|^## 周二：胸 \+ 肩 \+ 三头$|^## 周四：背 \+ 二头 \+ 体态改善$|^## 周五：全身综合训练$" 一周训练计划.md legacy/health-platform-prototype/content/一周训练计划.md`

  Expected: no matches. The required sentence `每套训练包含自己的准备动作，不再使用统一热身。` is current v6 copy and must remain.

- [ ] **Step 4: Commit the paired plan documents.**

  ```bash
  git add 一周训练计划.md legacy/health-platform-prototype/content/一周训练计划.md
  git commit -m "docs: update standard four-workout plan"
  ```

### Task 5: Execute the full regression and deployment verification

**Files:**
- Modify only if a concrete test exposes a defect in Tasks 1–4.

**Interfaces:**
- Consumes: completed v6 plan, asset library, PWA build, and all existing data integrity tests.
- Produces: a verified local build ready to push to the existing draft pull request.

- [ ] **Step 1: Run all local verification.**

  Run: `npm run verify:full`

  Expected: lint, TypeScript build, all Vitest suites, and all Playwright suites PASS.

- [ ] **Step 2: Inspect the production build artifact for every plan image.**

  Run: `npm run build && find dist/exercises -type f -name '*.webp' | sort && rg -n "2026-08-10-v6|通用热身|热身开始" dist -g '!dist/assets/**'`

  Expected: v6 referenced in bundled output; no user-visible global-warmup copy; all current plan WebPs present.

- [ ] **Step 3: Push the verified branch.**

  ```bash
  git status --short
  git push
  ```

  Expected: the existing `feat/pwa-core` draft pull request receives the commits; no new repository or pull request is created. If verification revealed a defect, fix it in its owning task and repeat that task's focused test before this push.
