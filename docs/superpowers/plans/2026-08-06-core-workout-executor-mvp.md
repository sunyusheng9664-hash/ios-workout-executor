# Core Workout Executor MVP Implementation Plan

> **Status: Paused.** On 2026-08-07 the user chose an installable PWA for the personal first release. Do not execute this native SwiftUI plan unless the native migration criteria in `docs/superpowers/specs/2026-08-07-pwa-workout-executor-design.md` are later met and the user explicitly reactivates it.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a native iOS app that opens directly to the next required workout, guides the user through the standardized version-five plan, saves interrupted sessions locally, completes the whole workout with one confirmation, and advances the main-workout sequence.

**Architecture:** Use a small SwiftUI app with pure domain types, a deterministic next-workout resolver, and a SwiftData-backed repository. Keep the version-five workout plan and exercise guidance in bundled JSON so it is testable and independent from UI code. Phase one is offline-only; iCloud, progress dashboards, posture archives, Markdown export, and AI analysis remain in later phases.

**Tech Stack:** Swift 6, SwiftUI, SwiftData, XCTest, XCUITest, XcodeGen, iOS 18.0 minimum deployment target.

## Global Constraints

- The app is private and single-user; do not add login, analytics, ads, community, or network requests.
- The app must work without network access.
- The first screen answers “上次练了什么” and “下一次练什么” within 10 seconds.
- Main workouts advance only after confirmed completion; calendar changes never skip a missed workout.
- Recovery and cardio sessions never advance the four-workout main sequence.
- A confirmed workout defaults to the standard plan; only deviations and explicit performance values are stored.
- Never infer that the current load equals the previous load when the user leaves the field empty.
- Every displayed exercise needs a real reviewed illustration, exact prescription, at most three primary cues, and explicit common mistakes.
- The runtime seed is plan version `2026-08-06-v5` and must match the repository root `一周训练计划.md`.
- Personal posture photos, health logs, body metrics, signing credentials, and developer-team identifiers must not enter Git.
- Phase one exposes only `今日` and `计划`; it must not ship empty placeholder tabs for later phases.
- Use bundle identifier `com.ethon.workoutexecutor`; do not commit an Apple development-team identifier or signing credential.
- The current Mac has no full Xcode installation. Do not claim iOS build or simulator validation until Task 1 preflight passes.
- Appendix A is the initial action-guidance draft. The user or their trainer must review it before the private-device acceptance run; failed content review blocks release even when tests pass.

---

## Planned File Structure

```text
ios/
├── project.yml
├── WorkoutExecutor/
│   ├── App/
│   │   ├── WorkoutExecutorApp.swift
│   │   ├── AppContainer.swift
│   │   └── RootTabView.swift
│   ├── Domain/
│   │   ├── WorkoutModels.swift
│   │   ├── WorkoutPlanLoader.swift
│   │   ├── WorkoutPlanComposer.swift
│   │   ├── NextWorkoutResolver.swift
│   │   └── SessionStateMachine.swift
│   ├── Data/
│   │   ├── Seed/WorkoutPlan.v5.json
│   │   └── Persistence/
│   │       ├── WorkoutSessionEntity.swift
│   │       ├── ExercisePerformanceEntity.swift
│   │       ├── WorkoutSessionRepository.swift
│   │       ├── StoreLocation.swift
│   │       └── SwiftDataWorkoutSessionRepository.swift
│   ├── Features/
│   │   ├── Today/TodayView.swift
│   │   ├── Today/TodayViewModel.swift
│   │   ├── Plan/PlanView.swift
│   │   ├── Plan/ExerciseDetailView.swift
│   │   ├── Session/WorkoutSessionView.swift
│   │   ├── Session/WorkoutSessionViewModel.swift
│   │   ├── Completion/WorkoutCompletionView.swift
│   │   └── Completion/WorkoutCompletionViewModel.swift
│   └── Resources/
│       ├── Assets.xcassets
│       └── Localizable.xcstrings
├── WorkoutExecutorTests/
│   ├── WorkoutPlanLoaderTests.swift
│   ├── WorkoutPlanComposerTests.swift
│   ├── NextWorkoutResolverTests.swift
│   ├── SessionStateMachineTests.swift
│   ├── WorkoutSessionViewModelTests.swift
│   ├── SwiftDataWorkoutSessionRepositoryTests.swift
│   ├── TestWorkoutSessionRepository.swift
│   ├── TodayViewModelTests.swift
│   └── WorkoutCompletionViewModelTests.swift
├── WorkoutExecutorUITests/
│   └── CoreWorkoutFlowUITests.swift
└── scripts/
    └── verify-ios.sh
```

## Stable Interfaces

All tasks use these names and signatures. Do not rename them in individual tasks.

```swift
enum WorkoutCategory: String, Codable, Sendable {
    case main, recovery, cardio
}

struct ExerciseDefinition: Identifiable, Codable, Equatable, Sendable {
    let id: String
    let name: String
    let imageName: String
    let cues: [String]
    let commonMistakes: [String]
    let alternativeExerciseID: String?
}

struct ExercisePrescription: Codable, Equatable, Sendable {
    let sets: Int
    let target: String
}

struct WorkoutStep: Identifiable, Codable, Equatable, Sendable {
    let id: String
    let exerciseID: String
    let prescription: ExercisePrescription
}

struct WorkoutTemplate: Identifiable, Codable, Equatable, Sendable {
    let id: String
    let title: String
    let category: WorkoutCategory
    let estimatedMinutes: Int?
    let steps: [WorkoutStep]
}

struct WorkoutPlan: Codable, Equatable, Sendable {
    let id: String
    let version: String
    let warmup: [WorkoutStep]
    let exercises: [ExerciseDefinition]
    let mainSequence: [WorkoutTemplate]
    let auxiliary: [WorkoutTemplate]
}

struct ResolvedWorkout: Equatable, Sendable {
    let template: WorkoutTemplate
    let steps: [WorkoutStep]
}

struct WorkoutHistoryItem: Equatable, Sendable {
    let id: UUID
    let templateID: String
    let category: WorkoutCategory
    let completedAt: Date
    let isUndone: Bool
}

struct WorkoutDraft: Equatable, Sendable {
    let sessionID: UUID
    let templateID: String
    let currentStepIndex: Int
    let startedAt: Date
}

struct WorkoutStepSnapshot: Codable, Equatable, Sendable {
    let stepID: String
    let exerciseID: String
    let exerciseName: String
    let imageName: String
    let prescription: ExercisePrescription
    let cues: [String]
    let commonMistakes: [String]
}

struct WorkoutSessionSnapshot: Codable, Equatable, Sendable {
    let templateID: String
    let title: String
    let category: WorkoutCategory
    let planVersion: String
    let steps: [WorkoutStepSnapshot]
}

struct WorkoutSessionLaunch: Identifiable, Equatable, Sendable {
    let id: UUID
    let snapshot: WorkoutSessionSnapshot
    let initialStepIndex: Int
    let startedAt: Date
}

struct ExercisePerformanceInput: Equatable, Sendable {
    let exerciseID: String
    let orderIndex: Int
    let load: Double?
    let loadUnit: String?
    let actualTarget: String?
    let deviationNote: String?
}

enum WorkoutSessionRepositoryError: Error, Equatable {
    case activeDraftExists
    case sessionNotFound
    case alreadyCompleted
    case noSameDayCompletion
}

@MainActor
protocol WorkoutSessionRepository {
    func activeDraft() throws -> WorkoutDraft?
    func snapshot(sessionID: UUID) throws -> WorkoutSessionSnapshot
    func latestPerformance(exerciseID: String) throws -> ExercisePerformanceInput?
    func completedHistory() throws -> [WorkoutHistoryItem]
    func start(snapshot: WorkoutSessionSnapshot, at date: Date) throws -> UUID
    func updateDraft(sessionID: UUID, currentStepIndex: Int) throws
    func complete(sessionID: UUID, performances: [ExercisePerformanceInput], note: String?, at date: Date) throws
    func undoLatestCompletion(on date: Date, calendar: Calendar) throws
}
```

---

### Task 1: Install the iOS Toolchain and Scaffold the Native App

**Files:**
- Create: `ios/project.yml`
- Create: `ios/WorkoutExecutor/App/WorkoutExecutorApp.swift`
- Create: `ios/WorkoutExecutor/App/AppContainer.swift`
- Create: `ios/WorkoutExecutor/App/RootTabView.swift`
- Create: `ios/WorkoutExecutorTests/SmokeTests.swift`

**Interfaces:**
- Consumes: none.
- Produces: generated `ios/WorkoutExecutor.xcodeproj`, scheme `WorkoutExecutor`, and app entry point `WorkoutExecutorApp`.

- [ ] **Step 1: Complete the user-assisted Xcode prerequisite**

Install the current stable Xcode from the Mac App Store. After installation, run:

```bash
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
sudo xcodebuild -license accept
xcodebuild -version
xcodebuild -showsdks
xcrun simctl list devices available
```

Expected: `xcodebuild` reports a full Xcode version, at least one iOS SDK is listed, and at least one available iPhone simulator appears. Stop implementation if any check fails.

- [ ] **Step 2: Install and verify XcodeGen**

```bash
brew install xcodegen
xcodegen --version
```

Expected: `xcodegen --version` exits 0. XcodeGen is a build-time tool only and must not become an app runtime dependency.

- [ ] **Step 3: Write the project specification**

Create `ios/project.yml`:

```yaml
name: WorkoutExecutor
options:
  minimumXcodeGenVersion: 2.41.0
settings:
  base:
    SWIFT_VERSION: 6.0
    IPHONEOS_DEPLOYMENT_TARGET: 18.0
targets:
  WorkoutExecutor:
    type: application
    platform: iOS
    sources:
      - WorkoutExecutor
    settings:
      base:
        PRODUCT_BUNDLE_IDENTIFIER: com.ethon.workoutexecutor
        GENERATE_INFOPLIST_FILE: YES
        TARGETED_DEVICE_FAMILY: 1
    scheme:
      testTargets:
        - WorkoutExecutorTests
        - WorkoutExecutorUITests
  WorkoutExecutorTests:
    type: bundle.unit-test
    platform: iOS
    sources:
      - WorkoutExecutorTests
    dependencies:
      - target: WorkoutExecutor
  WorkoutExecutorUITests:
    type: bundle.ui-testing
    platform: iOS
    sources:
      - WorkoutExecutorUITests
    dependencies:
      - target: WorkoutExecutor
```

- [ ] **Step 4: Write the failing smoke test**

Create `ios/WorkoutExecutorTests/SmokeTests.swift`:

```swift
import XCTest
@testable import WorkoutExecutor

final class SmokeTests: XCTestCase {
    func testAppContainerLoads() throws {
        XCTAssertNotNil(AppContainer.preview)
    }
}
```

- [ ] **Step 5: Generate the project and verify the test fails**

```bash
cd ios
xcodegen generate
xcodebuild test \
  -project WorkoutExecutor.xcodeproj \
  -scheme WorkoutExecutor \
  -destination 'platform=iOS Simulator,OS=latest,name=iPhone 16 Pro' \
  -only-testing:WorkoutExecutorTests/SmokeTests
```

Expected: FAIL because `AppContainer` is not defined. If the installed simulator uses a different iPhone name, replace only the destination name with an available iPhone reported by `xcrun simctl list devices available` and record that name in the execution notes.

- [ ] **Step 6: Add the minimal app shell**

```swift
import SwiftUI

@main
struct WorkoutExecutorApp: App {
    private let container = AppContainer.live

    var body: some Scene {
        WindowGroup {
            RootTabView(container: container)
        }
    }
}
```

```swift
import Foundation

struct AppContainer {
    static let live = AppContainer()
    static let preview = AppContainer()
}
```

```swift
import SwiftUI

struct RootTabView: View {
    let container: AppContainer

    var body: some View {
        Text("训练执行器")
            .accessibilityIdentifier("app.root")
    }
}
```

- [ ] **Step 7: Run the smoke test and simulator build**

```bash
cd ios
xcodebuild test -project WorkoutExecutor.xcodeproj -scheme WorkoutExecutor -destination 'platform=iOS Simulator,OS=latest,name=iPhone 16 Pro' -only-testing:WorkoutExecutorTests/SmokeTests
xcodebuild build -project WorkoutExecutor.xcodeproj -scheme WorkoutExecutor -sdk iphonesimulator -destination 'generic/platform=iOS Simulator'
```

Expected: both commands exit 0.

- [ ] **Step 8: Commit the scaffold**

```bash
git add ios/project.yml ios/WorkoutExecutor ios/WorkoutExecutorTests/SmokeTests.swift
git commit -m "feat: scaffold native workout app"
```

---

### Task 2: Encode and Validate the Version-Five Workout Plan

**Files:**
- Create: `ios/WorkoutExecutor/Domain/WorkoutModels.swift`
- Create: `ios/WorkoutExecutor/Domain/WorkoutPlanLoader.swift`
- Create: `ios/WorkoutExecutor/Domain/WorkoutPlanComposer.swift`
- Create: `ios/WorkoutExecutor/Data/Seed/WorkoutPlan.v5.json`
- Create: `ios/WorkoutExecutorTests/WorkoutPlanLoaderTests.swift`
- Create: `ios/WorkoutExecutorTests/WorkoutPlanComposerTests.swift`

**Interfaces:**
- Consumes: the stable domain interfaces defined at the top of this plan.
- Produces: `WorkoutPlanLoader.loadBundledPlan() throws -> WorkoutPlan` and `WorkoutPlanComposer.resolve(template:in:) throws -> ResolvedWorkout`.

- [ ] **Step 1: Write failing plan-loader tests**

```swift
import XCTest
@testable import WorkoutExecutor

final class WorkoutPlanLoaderTests: XCTestCase {
    func testBundledPlanMatchesVersionFiveStructure() throws {
        let plan = try WorkoutPlanLoader.loadBundledPlan()
        XCTAssertEqual(plan.version, "2026-08-06-v5")
        XCTAssertEqual(plan.warmup.map(\.exerciseID), [
            "foam-roll-target", "band-overhead-pass-through", "inchworm"
        ])
        XCTAssertEqual(plan.mainSequence.map(\.id), [
            "legs-core", "push", "pull-posture", "full-body"
        ])
        XCTAssertEqual(plan.auxiliary.map(\.id), ["recovery", "swimming", "easy-run"])
    }

    func testPrimaryStepsContainNoAmbiguousActionNames() throws {
        let plan = try WorkoutPlanLoader.loadBundledPlan()
        let names = Dictionary(uniqueKeysWithValues: plan.exercises.map { ($0.id, $0.name) })
        let primaryNames = plan.mainSequence.flatMap(\.steps).compactMap { names[$0.exerciseID] }
        XCTAssertFalse(primaryNames.contains { $0.contains("或") || $0 == "拉伸" || $0 == "核心训练" })
        XCTAssertTrue(primaryNames.contains("徒手深蹲"))
        XCTAssertTrue(primaryNames.contains("绳索反向飞鸟"))
        XCTAssertTrue(primaryNames.contains("平板支撑"))
    }

    func testEveryExerciseHasReviewableGuidance() throws {
        let exercises = try WorkoutPlanLoader.loadBundledPlan().exercises
        XCTAssertTrue(exercises.allSatisfy { !$0.imageName.isEmpty })
        XCTAssertTrue(exercises.allSatisfy { (1...3).contains($0.cues.count) })
        XCTAssertTrue(exercises.allSatisfy { !$0.commonMistakes.isEmpty })
    }

    func testPrescriptionsMatchVersionFiveSource() throws {
        let plan = try WorkoutPlanLoader.loadBundledPlan()
        func values(_ steps: [WorkoutStep]) -> [String] {
            steps.map { "\($0.exerciseID)|\($0.prescription.sets)|\($0.prescription.target)" }
        }
        XCTAssertEqual(values(plan.warmup), [
            "foam-roll-target|1|3–5 分钟", "band-overhead-pass-through|2|10–15 次", "inchworm|2|8–10 次"
        ])
        XCTAssertEqual(values(plan.mainSequence[0].steps), [
            "bodyweight-squat|4|10–12 次", "seated-leg-extension|3|12–15 次", "lunge|3|每侧 10 次",
            "medicine-ball-overhead-slam|3|10–12 次", "plank|3|30 秒"
        ])
        XCTAssertEqual(values(plan.mainSequence[1].steps), [
            "machine-chest-press|3|8–12 次", "incline-machine-chest-press|3|10–12 次",
            "seated-barbell-shoulder-press|3|8–10 次", "cable-triceps-pushdown|3|12–15 次"
        ])
        XCTAssertEqual(values(plan.mainSequence[2].steps), [
            "seated-cable-row|4|10–12 次", "prone-alternating-superman|3|每侧 12 次",
            "band-face-pull|3|15 次", "barbell-curl|3|10–12 次", "cable-reverse-fly|3|12–15 次"
        ])
        XCTAssertEqual(values(plan.mainSequence[3].steps), [
            "machine-chest-press|3|12 次", "seated-cable-row|3|12 次", "seated-leg-extension|3|15 次",
            "cable-triceps-pushdown|3|12–15 次", "barbell-curl|3|12 次", "plank|3|30 秒"
        ])
        XCTAssertEqual(values(plan.auxiliary[0].steps), [
            "prone-alternating-superman|3|每侧 12 次", "doorway-chest-stretch|2|每侧 30 秒",
            "lat-stretch|2|每侧 30 秒", "thoracic-rotation|2|每侧 8–10 次"
        ])
        XCTAssertEqual(values(plan.auxiliary[1].steps), ["swimming|1|30–45 分钟，中低强度"])
        XCTAssertEqual(values(plan.auxiliary[2].steps), ["easy-run|1|约 30 分钟，能说完整句子但略喘"])
    }
}
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
cd ios
xcodebuild test -project WorkoutExecutor.xcodeproj -scheme WorkoutExecutor -destination 'platform=iOS Simulator,OS=latest,name=iPhone 16 Pro' -only-testing:WorkoutExecutorTests/WorkoutPlanLoaderTests
```

Expected: FAIL because the loader and domain types do not exist.

- [ ] **Step 3: Implement the domain models and bundle loader**

Use the exact stable interfaces above. Implement:

```swift
enum WorkoutPlanLoader {
    static func loadBundledPlan(bundle: Bundle = .main) throws -> WorkoutPlan {
        guard let url = bundle.url(forResource: "WorkoutPlan.v5", withExtension: "json") else {
            throw CocoaError(.fileNoSuchFile)
        }
        return try JSONDecoder().decode(WorkoutPlan.self, from: Data(contentsOf: url))
    }
}
```

The JSON must encode the exact guidance in Appendix A and prescriptions in Appendix B. Use `alternativeExerciseID: "dumbbell-reverse-fly"` only on `cable-reverse-fly`; alternatives are never mixed into the primary action name.

Add the snapshot factory to `WorkoutModels.swift`:

```swift
extension WorkoutSessionSnapshot {
    static func make(resolved: ResolvedWorkout, plan: WorkoutPlan) throws -> WorkoutSessionSnapshot {
        let catalog = Dictionary(uniqueKeysWithValues: plan.exercises.map { ($0.id, $0) })
        let snapshots = try resolved.steps.map { step in
            guard let exercise = catalog[step.exerciseID] else { throw CocoaError(.coderInvalidValue) }
            return WorkoutStepSnapshot(
                stepID: step.id, exerciseID: exercise.id, exerciseName: exercise.name,
                imageName: exercise.imageName, prescription: step.prescription,
                cues: exercise.cues, commonMistakes: exercise.commonMistakes
            )
        }
        return WorkoutSessionSnapshot(
            templateID: resolved.template.id, title: resolved.template.title,
            category: resolved.template.category, planVersion: plan.version, steps: snapshots
        )
    }
}
```

- [ ] **Step 4: Write failing composition tests**

```swift
final class WorkoutPlanComposerTests: XCTestCase {
    func testWarmupIsPrependedOnceToEveryWorkout() throws {
        let plan = try WorkoutPlanLoader.loadBundledPlan()
        let composer = WorkoutPlanComposer()
        for template in plan.mainSequence + plan.auxiliary {
            let resolved = try composer.resolve(template: template, in: plan)
            XCTAssertEqual(Array(resolved.steps.prefix(3)), plan.warmup)
            XCTAssertEqual(resolved.steps.count, plan.warmup.count + template.steps.count)
        }
    }
}
```

- [ ] **Step 5: Implement plan composition**

```swift
struct WorkoutPlanComposer {
    func resolve(template: WorkoutTemplate, in plan: WorkoutPlan) throws -> ResolvedWorkout {
        ResolvedWorkout(template: template, steps: plan.warmup + template.steps)
    }
}
```

- [ ] **Step 6: Run plan tests**

```bash
cd ios
xcodebuild test -project WorkoutExecutor.xcodeproj -scheme WorkoutExecutor -destination 'platform=iOS Simulator,OS=latest,name=iPhone 16 Pro' -only-testing:WorkoutExecutorTests/WorkoutPlanLoaderTests -only-testing:WorkoutExecutorTests/WorkoutPlanComposerTests
```

Expected: all plan tests pass.

- [ ] **Step 7: Commit the plan seed**

```bash
git add ios/WorkoutExecutor/Domain ios/WorkoutExecutor/Data/Seed ios/WorkoutExecutorTests/WorkoutPlanLoaderTests.swift ios/WorkoutExecutorTests/WorkoutPlanComposerTests.swift
git commit -m "feat: add version five workout plan"
```

---

### Task 3: Produce the Reviewed Exercise Illustration Set

**Files:**
- Create: `ios/WorkoutExecutor/Resources/Assets.xcassets/ExerciseImages/` with 23 named image sets: `foam-roll-target`, `band-overhead-pass-through`, `inchworm`, `bodyweight-squat`, `seated-leg-extension`, `lunge`, `medicine-ball-overhead-slam`, `plank`, `machine-chest-press`, `incline-machine-chest-press`, `seated-barbell-shoulder-press`, `cable-triceps-pushdown`, `prone-alternating-superman`, `doorway-chest-stretch`, `lat-stretch`, `thoracic-rotation`, `seated-cable-row`, `band-face-pull`, `barbell-curl`, `cable-reverse-fly`, `dumbbell-reverse-fly`, `swimming`, and `easy-run`. Each image set contains `Contents.json` and one same-named 1024×1024 PNG.
- Create: `ios/WorkoutExecutorTests/ExerciseAssetTests.swift`

**Interfaces:**
- Consumes: `ExerciseDefinition.imageName` from the bundled plan.
- Produces: loadable asset-catalog images for every exercise definition.

- [ ] **Step 1: Write the failing asset coverage test**

```swift
import XCTest
import UIKit
@testable import WorkoutExecutor

final class ExerciseAssetTests: XCTestCase {
    func testEveryExerciseImageLoadsFromAssetCatalog() throws {
        let plan = try WorkoutPlanLoader.loadBundledPlan()
        for exercise in plan.exercises {
            XCTAssertNotNil(UIImage(named: exercise.imageName), "Missing image: \(exercise.imageName)")
        }
    }
}
```

- [ ] **Step 2: Run the test to verify missing assets fail**

```bash
cd ios
xcodebuild test -project WorkoutExecutor.xcodeproj -scheme WorkoutExecutor -destination 'platform=iOS Simulator,OS=latest,name=iPhone 16 Pro' -only-testing:WorkoutExecutorTests/ExerciseAssetTests
```

Expected: FAIL and list the missing image names.

- [ ] **Step 3: Generate the consistent image set**

Use the image generation workflow once per Appendix A image name with this locked art direction:

```text
Create a square 1024×1024 instructional fitness illustration for an iOS workout app. Show one adult male with neutral proportions performing [EXERCISE] using the correct equipment. Restrained professional flat line illustration, clean off-white background, charcoal outlines, one muted teal accent, no text, no logos, no gradients, no decorative gym scene. The body pose, joint alignment, direction of force, and equipment relationship must be unmistakable at phone size. Full body and equipment must fit safely inside the frame with generous margins.
```

For unilateral movements, show the starting and end positions as two figures within the same image. Do not use the legacy Web illustrations when they depict a different movement or equipment.

- [ ] **Step 4: Review every image before adding it**

Check each generated image at full resolution for cropped limbs, extra fingers, impossible joints, incorrect cable direction, incorrect equipment geometry, and mismatch with the written cues. Reject and regenerate any failed image. Do not insert blank boxes or SF Symbols as substitutes.

- [ ] **Step 5: Add images to the asset catalog and rerun the test**

```bash
cd ios
xcodebuild test -project WorkoutExecutor.xcodeproj -scheme WorkoutExecutor -destination 'platform=iOS Simulator,OS=latest,name=iPhone 16 Pro' -only-testing:WorkoutExecutorTests/ExerciseAssetTests
```

Expected: PASS for every exercise in the catalog.

- [ ] **Step 6: Commit reviewed assets**

```bash
git add ios/WorkoutExecutor/Resources/Assets.xcassets ios/WorkoutExecutorTests/ExerciseAssetTests.swift
git commit -m "feat: add reviewed exercise illustrations"
```

---

### Task 4: Implement the Main-Workout Sequence Resolver

**Files:**
- Create: `ios/WorkoutExecutor/Domain/NextWorkoutResolver.swift`
- Create: `ios/WorkoutExecutorTests/NextWorkoutResolverTests.swift`

**Interfaces:**
- Consumes: `WorkoutPlan.mainSequence`, `[WorkoutHistoryItem]`, and `WorkoutDraft?`.
- Produces: `NextWorkoutResolution` with either `.resume(WorkoutDraft)` or `.start(WorkoutTemplate)`.

- [ ] **Step 1: Write the failing sequence tests**

```swift
import XCTest
@testable import WorkoutExecutor

final class NextWorkoutResolverTests: XCTestCase {
    private let resolver = NextWorkoutResolver()
    private var plan: WorkoutPlan!

    override func setUpWithError() throws {
        plan = try WorkoutPlanLoader.loadBundledPlan()
    }

    private func historyItem(
        templateID: String,
        category: WorkoutCategory,
        completedAt: Date = Date(timeIntervalSince1970: 1_700_000_000)
    ) -> WorkoutHistoryItem {
        WorkoutHistoryItem(
            id: UUID(), templateID: templateID, category: category,
            completedAt: completedAt, isUndone: false
        )
    }

    func testNoHistoryStartsWithLegs() throws {
        XCTAssertEqual(try resolver.resolve(plan: plan, history: [], draft: nil), .start(plan.mainSequence[0]))
    }

    func testLastCompletedMainAdvancesExactlyOnce() throws {
        let history = [historyItem(templateID: "legs-core", category: .main)]
        XCTAssertEqual(try resolver.resolve(plan: plan, history: history, draft: nil), .start(plan.mainSequence[1]))
    }

    func testRecoveryDoesNotAdvanceMainSequence() throws {
        let history = [
            historyItem(templateID: "legs-core", category: .main),
            historyItem(templateID: "recovery", category: .recovery)
        ]
        XCTAssertEqual(try resolver.resolve(plan: plan, history: history, draft: nil), .start(plan.mainSequence[1]))
    }

    func testDraftAlwaysWinsOverNewWorkout() throws {
        let draft = WorkoutDraft(sessionID: UUID(), templateID: "push", currentStepIndex: 3, startedAt: .now)
        XCTAssertEqual(try resolver.resolve(plan: plan, history: [], draft: draft), .resume(draft))
    }

    func testFullBodyWrapsBackToLegs() throws {
        let history = [historyItem(templateID: "full-body", category: .main)]
        XCTAssertEqual(try resolver.resolve(plan: plan, history: history, draft: nil), .start(plan.mainSequence[0]))
    }
}
```

- [ ] **Step 2: Run tests and confirm failure**

```bash
cd ios
xcodebuild test -project WorkoutExecutor.xcodeproj -scheme WorkoutExecutor -destination 'platform=iOS Simulator,OS=latest,name=iPhone 16 Pro' -only-testing:WorkoutExecutorTests/NextWorkoutResolverTests
```

Expected: FAIL because `NextWorkoutResolver` does not exist.

- [ ] **Step 3: Implement deterministic resolution**

```swift
enum NextWorkoutResolution: Equatable {
    case resume(WorkoutDraft)
    case start(WorkoutTemplate)
}

struct NextWorkoutResolver {
    func resolve(plan: WorkoutPlan, history: [WorkoutHistoryItem], draft: WorkoutDraft?) throws -> NextWorkoutResolution {
        if let draft { return .resume(draft) }
        let completedMain = history.filter { $0.category == .main && !$0.isUndone }
        guard let last = completedMain.max(by: { $0.completedAt < $1.completedAt }),
              let index = plan.mainSequence.firstIndex(where: { $0.id == last.templateID })
        else { return .start(plan.mainSequence[0]) }
        return .start(plan.mainSequence[(index + 1) % plan.mainSequence.count])
    }
}
```

- [ ] **Step 4: Run the full resolver test suite**

```bash
cd ios
xcodebuild test -project WorkoutExecutor.xcodeproj -scheme WorkoutExecutor -destination 'platform=iOS Simulator,OS=latest,name=iPhone 16 Pro' -only-testing:WorkoutExecutorTests/NextWorkoutResolverTests
```

Expected: all resolver cases pass, including wraparound from `full-body` to `legs-core`.

- [ ] **Step 5: Commit**

```bash
git add ios/WorkoutExecutor/Domain/NextWorkoutResolver.swift ios/WorkoutExecutorTests/NextWorkoutResolverTests.swift
git commit -m "feat: resolve next required workout"
```

---

### Task 5: Persist Drafts, Completed Sessions, and Explicit Performance Values

**Files:**
- Create: `ios/WorkoutExecutor/Data/Persistence/WorkoutSessionEntity.swift`
- Create: `ios/WorkoutExecutor/Data/Persistence/ExercisePerformanceEntity.swift`
- Create: `ios/WorkoutExecutor/Data/Persistence/WorkoutSessionRepository.swift`
- Create: `ios/WorkoutExecutor/Data/Persistence/SwiftDataWorkoutSessionRepository.swift`
- Create: `ios/WorkoutExecutorTests/SwiftDataWorkoutSessionRepositoryTests.swift`

**Interfaces:**
- Consumes: `WorkoutSessionSnapshot`, `ExercisePerformanceInput`, and the stable repository protocol.
- Produces: a SwiftData-backed repository that is idempotent and testable with an in-memory store.

- [ ] **Step 1: Write failing in-memory repository tests**

```swift
import SwiftData
import XCTest
@testable import WorkoutExecutor

@MainActor
final class SwiftDataWorkoutSessionRepositoryTests: XCTestCase {
    private var container: ModelContainer!
    private var context: ModelContext!
    private var repository: SwiftDataWorkoutSessionRepository!
    private let startedAt = Date(timeIntervalSince1970: 1_700_000_000)

    override func setUpWithError() throws {
        let configuration = ModelConfiguration(isStoredInMemoryOnly: true)
        container = try ModelContainer(
            for: WorkoutSessionEntity.self, ExercisePerformanceEntity.self,
            configurations: configuration
        )
        context = ModelContext(container)
        repository = SwiftDataWorkoutSessionRepository(context: context)
    }

    func testStartedSessionBecomesTheOnlyActiveDraft() throws {
        let id = try repository.start(snapshot: snapshot(), at: startedAt)
        XCTAssertEqual(try repository.activeDraft()?.sessionID, id)
        XCTAssertThrowsError(try repository.start(snapshot: snapshot(templateID: "push"), at: startedAt.addingTimeInterval(60))) {
            XCTAssertEqual($0 as? WorkoutSessionRepositoryError, .activeDraftExists)
        }
    }

    func testDraftIndexPersistsAcrossRepositoryRecreation() throws {
        let id = try repository.start(snapshot: snapshot(), at: startedAt)
        try repository.updateDraft(sessionID: id, currentStepIndex: 4)
        let recreated = SwiftDataWorkoutSessionRepository(context: ModelContext(container))
        XCTAssertEqual(try recreated.activeDraft()?.currentStepIndex, 4)
    }

    func testCompleteChangesStateOnceAndClearsActiveDraft() throws {
        let id = try repository.start(snapshot: snapshot(), at: startedAt)
        try repository.complete(sessionID: id, performances: [], note: nil, at: startedAt.addingTimeInterval(900))
        XCTAssertNil(try repository.activeDraft())
        XCTAssertEqual(try repository.completedHistory().map(\.id), [id])
    }

    func testCompletingSameSessionTwiceThrowsAlreadyCompleted() throws {
        let id = try repository.start(snapshot: snapshot(), at: startedAt)
        try repository.complete(sessionID: id, performances: [], note: nil, at: startedAt.addingTimeInterval(900))
        XCTAssertThrowsError(try repository.complete(sessionID: id, performances: [], note: nil, at: startedAt.addingTimeInterval(901))) {
            XCTAssertEqual($0 as? WorkoutSessionRepositoryError, .alreadyCompleted)
        }
    }

    func testEmptyLoadIsStoredAsNilNotPreviousValue() throws {
        let id = try repository.start(snapshot: snapshot(), at: startedAt)
        try repository.complete(
            sessionID: id,
            performances: [.init(exerciseID: "bodyweight-squat", orderIndex: 0, load: nil, loadUnit: nil, actualTarget: nil, deviationNote: nil)],
            note: nil,
            at: startedAt.addingTimeInterval(900)
        )
        let records = try context.fetch(FetchDescriptor<ExercisePerformanceEntity>())
        XCTAssertEqual(records.count, 1)
        XCTAssertNil(records[0].load)
        XCTAssertNil(records[0].loadUnit)
    }

    func testLatestExplicitPerformanceCanBeReadAsReference() throws {
        let id = try repository.start(snapshot: snapshot(), at: startedAt)
        let input = ExercisePerformanceInput(
            exerciseID: "bodyweight-squat", orderIndex: 0, load: 12.5,
            loadUnit: "kg", actualTarget: "10 次", deviationNote: nil
        )
        try repository.complete(sessionID: id, performances: [input], note: nil, at: startedAt.addingTimeInterval(900))
        XCTAssertEqual(try repository.latestPerformance(exerciseID: "bodyweight-squat"), input)
        XCTAssertNil(try repository.latestPerformance(exerciseID: "plank"))
    }

    func testPlanSnapshotDoesNotChangeWhenLivePlanChanges() throws {
        let original = snapshot(title: "腿 + 核心")
        _ = try repository.start(snapshot: original, at: startedAt)
        let entity = try XCTUnwrap(context.fetch(FetchDescriptor<WorkoutSessionEntity>()).first)
        let decoded = try JSONDecoder().decode(WorkoutSessionSnapshot.self, from: entity.snapshotData)
        XCTAssertEqual(decoded, original)
        XCTAssertNotEqual(decoded.title, "已修改的新标题")
    }

    func testUndoLatestCompletionMarksRecordUndoneAndRestoresSequenceInput() throws {
        let id = try repository.start(snapshot: snapshot(), at: startedAt)
        let completedAt = startedAt.addingTimeInterval(900)
        try repository.complete(sessionID: id, performances: [], note: nil, at: completedAt)
        try repository.undoLatestCompletion(on: completedAt, calendar: Calendar(identifier: .gregorian))
        XCTAssertTrue(try repository.completedHistory().isEmpty)
        let entity = try XCTUnwrap(context.fetch(FetchDescriptor<WorkoutSessionEntity>()).first)
        XCTAssertEqual(entity.stateRaw, "undone")
    }

    private func snapshot(templateID: String = "legs-core", title: String = "腿 + 核心") -> WorkoutSessionSnapshot {
        WorkoutSessionSnapshot(
            templateID: templateID, title: title, category: .main,
            planVersion: "2026-08-06-v5",
            steps: [WorkoutStepSnapshot(
                stepID: "legs-core-bodyweight-squat", exerciseID: "bodyweight-squat",
                exerciseName: "徒手深蹲", imageName: "bodyweight-squat",
                prescription: .init(sets: 4, target: "10–12 次"),
                cues: ["膝盖朝脚尖方向"], commonMistakes: ["膝盖内扣"]
            )]
        )
    }
}
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd ios
xcodebuild test -project WorkoutExecutor.xcodeproj -scheme WorkoutExecutor -destination 'platform=iOS Simulator,OS=latest,name=iPhone 16 Pro' -only-testing:WorkoutExecutorTests/SwiftDataWorkoutSessionRepositoryTests
```

Expected: compile failure because entities and repository do not exist.

- [ ] **Step 3: Implement SwiftData entities**

```swift
@Model
final class WorkoutSessionEntity {
    @Attribute(.unique) var id: UUID
    var templateID: String
    var categoryRaw: String
    var title: String
    var planVersion: String
    var snapshotData: Data
    var startedAt: Date
    var completedAt: Date?
    var stateRaw: String
    var currentStepIndex: Int
    var note: String?
    @Relationship(deleteRule: .cascade) var performances: [ExercisePerformanceEntity]

    init(id: UUID, snapshot: WorkoutSessionSnapshot, snapshotData: Data, startedAt: Date) {
        self.id = id
        self.templateID = snapshot.templateID
        self.categoryRaw = snapshot.category.rawValue
        self.title = snapshot.title
        self.planVersion = snapshot.planVersion
        self.snapshotData = snapshotData
        self.startedAt = startedAt
        self.completedAt = nil
        self.stateRaw = "draft"
        self.currentStepIndex = 0
        self.note = nil
        self.performances = []
    }
}

@Model
final class ExercisePerformanceEntity {
    @Attribute(.unique) var id: UUID
    var exerciseID: String
    var orderIndex: Int
    var load: Double?
    var loadUnit: String?
    var actualTarget: String?
    var deviationNote: String?

    init(id: UUID = UUID(), input: ExercisePerformanceInput) {
        self.id = id
        self.exerciseID = input.exerciseID
        self.orderIndex = input.orderIndex
        self.load = input.load
        self.loadUnit = input.loadUnit
        self.actualTarget = input.actualTarget
        self.deviationNote = input.deviationNote
    }
}
```

Use raw states `draft`, `completed`, and `undone`. Completion must happen in one `ModelContext.save()` call after validating that the current state is `draft`.

- [ ] **Step 4: Implement the repository protocol**

```swift
import Foundation
import SwiftData

@MainActor
final class SwiftDataWorkoutSessionRepository: WorkoutSessionRepository {
    private let context: ModelContext

    init(context: ModelContext) {
        self.context = context
    }

    func activeDraft() throws -> WorkoutDraft? {
        var descriptor = FetchDescriptor<WorkoutSessionEntity>(
            predicate: #Predicate { $0.stateRaw == "draft" },
            sortBy: [SortDescriptor(\.startedAt, order: .reverse)]
        )
        descriptor.fetchLimit = 1
        return try context.fetch(descriptor).first.map {
            WorkoutDraft(sessionID: $0.id, templateID: $0.templateID, currentStepIndex: $0.currentStepIndex, startedAt: $0.startedAt)
        }
    }

    func snapshot(sessionID: UUID) throws -> WorkoutSessionSnapshot {
        let entity = try session(id: sessionID)
        return try JSONDecoder().decode(WorkoutSessionSnapshot.self, from: entity.snapshotData)
    }

    func latestPerformance(exerciseID: String) throws -> ExercisePerformanceInput? {
        let descriptor = FetchDescriptor<WorkoutSessionEntity>(
            predicate: #Predicate { $0.stateRaw == "completed" },
            sortBy: [SortDescriptor(\.completedAt, order: .reverse)]
        )
        for session in try context.fetch(descriptor) {
            if let value = session.performances.first(where: { $0.exerciseID == exerciseID }) {
                return ExercisePerformanceInput(
                    exerciseID: value.exerciseID, orderIndex: value.orderIndex,
                    load: value.load, loadUnit: value.loadUnit,
                    actualTarget: value.actualTarget, deviationNote: value.deviationNote
                )
            }
        }
        return nil
    }

    func completedHistory() throws -> [WorkoutHistoryItem] {
        let descriptor = FetchDescriptor<WorkoutSessionEntity>(
            predicate: #Predicate { $0.stateRaw == "completed" },
            sortBy: [SortDescriptor(\.completedAt, order: .reverse)]
        )
        return try context.fetch(descriptor).compactMap { entity in
            guard let category = WorkoutCategory(rawValue: entity.categoryRaw),
                  let completedAt = entity.completedAt else { return nil }
            return WorkoutHistoryItem(
                id: entity.id, templateID: entity.templateID, category: category,
                completedAt: completedAt, isUndone: false
            )
        }
    }

    func start(snapshot: WorkoutSessionSnapshot, at date: Date) throws -> UUID {
        guard try activeDraft() == nil else { throw WorkoutSessionRepositoryError.activeDraftExists }
        let id = UUID()
        let data = try JSONEncoder().encode(snapshot)
        context.insert(WorkoutSessionEntity(id: id, snapshot: snapshot, snapshotData: data, startedAt: date))
        try context.save()
        return id
    }

    func updateDraft(sessionID: UUID, currentStepIndex: Int) throws {
        let entity = try session(id: sessionID)
        guard entity.stateRaw == "draft" else { throw WorkoutSessionRepositoryError.alreadyCompleted }
        entity.currentStepIndex = currentStepIndex
        try context.save()
    }

    func complete(sessionID: UUID, performances: [ExercisePerformanceInput], note: String?, at date: Date) throws {
        let entity = try session(id: sessionID)
        guard entity.stateRaw == "draft" else { throw WorkoutSessionRepositoryError.alreadyCompleted }
        entity.performances = performances.map { ExercisePerformanceEntity(input: $0) }
        entity.note = note
        entity.completedAt = date
        entity.stateRaw = "completed"
        try context.save()
    }

    func undoLatestCompletion(on date: Date, calendar: Calendar) throws {
        let descriptor = FetchDescriptor<WorkoutSessionEntity>(
            predicate: #Predicate { $0.stateRaw == "completed" },
            sortBy: [SortDescriptor(\.completedAt, order: .reverse)]
        )
        guard let entity = try context.fetch(descriptor).first(where: {
            guard let completedAt = $0.completedAt else { return false }
            return calendar.isDate(completedAt, inSameDayAs: date)
        }) else { throw WorkoutSessionRepositoryError.noSameDayCompletion }
        entity.stateRaw = "undone"
        try context.save()
    }

    private func session(id: UUID) throws -> WorkoutSessionEntity {
        let descriptor = FetchDescriptor<WorkoutSessionEntity>(predicate: #Predicate { $0.id == id })
        guard let entity = try context.fetch(descriptor).first else {
            throw WorkoutSessionRepositoryError.sessionNotFound
        }
        return entity
    }
}
```

The test target imports the entities with `@testable`; no production-only inspection API is added. `completedHistory()` excludes `undone` records, and undo changes state without deleting the historical snapshot.

- [ ] **Step 5: Run repository tests**

```bash
cd ios
xcodebuild test -project WorkoutExecutor.xcodeproj -scheme WorkoutExecutor -destination 'platform=iOS Simulator,OS=latest,name=iPhone 16 Pro' -only-testing:WorkoutExecutorTests/SwiftDataWorkoutSessionRepositoryTests
```

Expected: all eight repository tests pass.

- [ ] **Step 6: Commit**

```bash
git add ios/WorkoutExecutor/Data/Persistence ios/WorkoutExecutorTests/SwiftDataWorkoutSessionRepositoryTests.swift
git commit -m "feat: persist workout sessions"
```

---

### Task 6: Build the Today and Plan Screens

**Files:**
- Modify: `ios/WorkoutExecutor/App/AppContainer.swift`
- Modify: `ios/WorkoutExecutor/App/RootTabView.swift`
- Create: `ios/WorkoutExecutor/Features/Today/TodayView.swift`
- Create: `ios/WorkoutExecutor/Features/Today/TodayViewModel.swift`
- Create: `ios/WorkoutExecutor/Features/Plan/PlanView.swift`
- Create: `ios/WorkoutExecutor/Features/Plan/ExerciseDetailView.swift`
- Create: `ios/WorkoutExecutorTests/TestWorkoutSessionRepository.swift`
- Create: `ios/WorkoutExecutorTests/TodayViewModelTests.swift`

**Interfaces:**
- Consumes: plan loader, composer, resolver, and `WorkoutSessionRepository`.
- Produces: `TodayViewModel.load()` and `TodayViewModel.primaryAction()`; visible `今日` and `计划` tabs.

- [ ] **Step 1: Write failing Today view-model tests**

```swift
@MainActor
final class TodayViewModelTests: XCTestCase {
    func testLoadShowsLastCompletedAndNextWorkout() throws {
        let repository = TestWorkoutSessionRepository()
        repository.history = [WorkoutHistoryItem(
            id: UUID(), templateID: "legs-core", category: .main,
            completedAt: Date(timeIntervalSince1970: 1_700_000_000), isUndone: false
        )]
        let viewModel = try makeViewModel(repository)
        try viewModel.load()
        XCTAssertEqual(viewModel.lastWorkout?.templateID, "legs-core")
        XCTAssertEqual(viewModel.resolvedWorkout?.template.id, "push")
    }

    func testLoadShowsContinueWhenDraftExists() throws {
        let repository = TestWorkoutSessionRepository()
        let draft = WorkoutDraft(
            sessionID: UUID(), templateID: "push", currentStepIndex: 4,
            startedAt: Date(timeIntervalSince1970: 1_700_000_100)
        )
        repository.draft = draft
        let viewModel = try makeViewModel(repository)
        try viewModel.load()
        XCTAssertEqual(viewModel.primaryAction, .resume(draft))
    }

    func testPreviewIncludesWarmupBeforeFormalExercises() throws {
        let viewModel = try makeViewModel(TestWorkoutSessionRepository())
        try viewModel.load()
        XCTAssertEqual(viewModel.resolvedWorkout?.steps.prefix(3).map(\.exerciseID), [
            "foam-roll-target", "band-overhead-pass-through", "inchworm"
        ])
    }

    func testEstimatedMinutesIsHiddenWhenTemplateHasNoEstimate() throws {
        let viewModel = try makeViewModel(TestWorkoutSessionRepository())
        try viewModel.load()
        XCTAssertNil(viewModel.resolvedWorkout?.template.estimatedMinutes)
    }

    func testPrimaryActionCreatesDraftAndLaunchesFirstStep() throws {
        let repository = TestWorkoutSessionRepository()
        let viewModel = try makeViewModel(repository)
        try viewModel.load()
        try viewModel.performPrimaryAction(at: Date(timeIntervalSince1970: 1_700_000_000))
        XCTAssertEqual(repository.draft?.templateID, "legs-core")
        XCTAssertEqual(viewModel.sessionLaunch?.initialStepIndex, 0)
    }

    private func makeViewModel(_ repository: TestWorkoutSessionRepository) throws -> TodayViewModel {
        TodayViewModel(plan: try WorkoutPlanLoader.loadBundledPlan(), repository: repository)
    }
}
```

Create `ios/WorkoutExecutorTests/TestWorkoutSessionRepository.swift`:

```swift
import Foundation
@testable import WorkoutExecutor

@MainActor
final class TestWorkoutSessionRepository: WorkoutSessionRepository {
    struct CompletionCall: Equatable {
        let sessionID: UUID
        let performances: [ExercisePerformanceInput]
        let note: String?
        let date: Date
    }

    var history: [WorkoutHistoryItem] = []
    var draft: WorkoutDraft?
    var snapshots: [UUID: WorkoutSessionSnapshot] = [:]
    var latestPerformances: [String: ExercisePerformanceInput] = [:]
    var completedCalls: [CompletionCall] = []
    var undoCalls: [(Date, Calendar)] = []

    func activeDraft() throws -> WorkoutDraft? { draft }
    func snapshot(sessionID: UUID) throws -> WorkoutSessionSnapshot {
        guard let snapshot = snapshots[sessionID] else { throw WorkoutSessionRepositoryError.sessionNotFound }
        return snapshot
    }
    func latestPerformance(exerciseID: String) throws -> ExercisePerformanceInput? {
        latestPerformances[exerciseID]
    }
    func completedHistory() throws -> [WorkoutHistoryItem] { history }

    func start(snapshot: WorkoutSessionSnapshot, at date: Date) throws -> UUID {
        guard draft == nil else { throw WorkoutSessionRepositoryError.activeDraftExists }
        let id = UUID()
        snapshots[id] = snapshot
        draft = WorkoutDraft(sessionID: id, templateID: snapshot.templateID, currentStepIndex: 0, startedAt: date)
        return id
    }

    func updateDraft(sessionID: UUID, currentStepIndex: Int) throws {
        guard let current = draft, current.sessionID == sessionID else {
            throw WorkoutSessionRepositoryError.sessionNotFound
        }
        draft = WorkoutDraft(
            sessionID: current.sessionID, templateID: current.templateID,
            currentStepIndex: currentStepIndex, startedAt: current.startedAt
        )
    }

    func complete(sessionID: UUID, performances: [ExercisePerformanceInput], note: String?, at date: Date) throws {
        guard let current = draft, current.sessionID == sessionID else {
            throw WorkoutSessionRepositoryError.alreadyCompleted
        }
        completedCalls.append(.init(sessionID: sessionID, performances: performances, note: note, date: date))
        for performance in performances { latestPerformances[performance.exerciseID] = performance }
        if let snapshot = snapshots[sessionID] {
            history.append(.init(
                id: sessionID, templateID: snapshot.templateID, category: snapshot.category,
                completedAt: date, isUndone: false
            ))
        }
        draft = nil
    }

    func undoLatestCompletion(on date: Date, calendar: Calendar) throws {
        undoCalls.append((date, calendar))
        guard let index = history.lastIndex(where: { calendar.isDate($0.completedAt, inSameDayAs: date) }) else {
            throw WorkoutSessionRepositoryError.noSameDayCompletion
        }
        history.remove(at: index)
    }
}
```

- [ ] **Step 2: Run tests and confirm failure**

```bash
cd ios
xcodebuild test -project WorkoutExecutor.xcodeproj -scheme WorkoutExecutor -destination 'platform=iOS Simulator,OS=latest,name=iPhone 16 Pro' -only-testing:WorkoutExecutorTests/TodayViewModelTests
```

Expected: compile failure because `TodayViewModel` does not exist.

- [ ] **Step 3: Implement Today view model state**

```swift
@MainActor
final class TodayViewModel: ObservableObject {
    enum PrimaryAction: Equatable { case start(WorkoutTemplate), resume(WorkoutDraft) }

    @Published private(set) var lastWorkout: WorkoutHistoryItem?
    @Published private(set) var resolvedWorkout: ResolvedWorkout?
    @Published private(set) var primaryAction: PrimaryAction?
    @Published var sessionLaunch: WorkoutSessionLaunch?
    @Published private(set) var completedCount = 0
    @Published private(set) var weeklyMainCount = 0

    private let plan: WorkoutPlan
    private let repository: WorkoutSessionRepository
    private let resolver = NextWorkoutResolver()
    private let composer = WorkoutPlanComposer()

    init(plan: WorkoutPlan, repository: WorkoutSessionRepository) {
        self.plan = plan
        self.repository = repository
    }

    func load(at date: Date = Date(), calendar: Calendar = .current) throws {
        let history = try repository.completedHistory()
        let draft = try repository.activeDraft()
        completedCount = history.count
        let week = calendar.dateInterval(of: .weekOfYear, for: date)
        weeklyMainCount = history.filter {
            $0.category == .main && week?.contains($0.completedAt) == true
        }.count
        lastWorkout = history.max(by: { $0.completedAt < $1.completedAt })
        switch try resolver.resolve(plan: plan, history: history, draft: draft) {
        case .resume(let draft):
            guard let template = (plan.mainSequence + plan.auxiliary).first(where: { $0.id == draft.templateID }) else {
                throw CocoaError(.coderInvalidValue)
            }
            resolvedWorkout = try composer.resolve(template: template, in: plan)
            primaryAction = .resume(draft)
        case .start(let template):
            resolvedWorkout = try composer.resolve(template: template, in: plan)
            primaryAction = .start(template)
        }
    }

    func performPrimaryAction(at date: Date = Date()) throws {
        guard let action = primaryAction, let workout = resolvedWorkout else { return }
        switch action {
        case .resume(let draft):
            sessionLaunch = WorkoutSessionLaunch(
                id: draft.sessionID, snapshot: try repository.snapshot(sessionID: draft.sessionID),
                initialStepIndex: draft.currentStepIndex, startedAt: draft.startedAt
            )
        case .start:
            let snapshot = try WorkoutSessionSnapshot.make(resolved: workout, plan: plan)
            let id = try repository.start(snapshot: snapshot, at: date)
            sessionLaunch = WorkoutSessionLaunch(id: id, snapshot: snapshot, initialStepIndex: 0, startedAt: date)
        }
    }
}
```

Replace the Task 1 placeholder `AppContainer` with the SwiftData-backed dependency container:

```swift
import SwiftData

@MainActor
struct AppContainer {
    let plan: WorkoutPlan
    let modelContainer: ModelContainer
    let repository: SwiftDataWorkoutSessionRepository

    static func make(inMemory: Bool = false) throws -> AppContainer {
        let configuration = ModelConfiguration(isStoredInMemoryOnly: inMemory)
        let modelContainer = try ModelContainer(
            for: WorkoutSessionEntity.self, ExercisePerformanceEntity.self,
            configurations: configuration
        )
        return AppContainer(
            plan: try WorkoutPlanLoader.loadBundledPlan(),
            modelContainer: modelContainer,
            repository: SwiftDataWorkoutSessionRepository(context: modelContainer.mainContext)
        )
    }

    static var live: AppContainer { try! make() }
    static var preview: AppContainer { try! make(inMemory: true) }
}
```

- [ ] **Step 4: Implement the two-tab shell and Today screen**

`RootTabView` must contain only:

```swift
TabView {
    TodayView(container: container)
        .tabItem { Label("今日", systemImage: "figure.strengthtraining.traditional") }
    PlanView(container: container)
        .tabItem { Label("计划", systemImage: "list.bullet.rectangle") }
}
```

Create `TodayView.swift` with this state and presentation flow; extract `ExercisePreviewRow` only if the body exceeds roughly 100 lines:

```swift
import SwiftUI

struct TodayView: View {
    let container: AppContainer
    @StateObject private var viewModel: TodayViewModel
    @State private var errorMessage: String?

    init(container: AppContainer) {
        self.container = container
        _viewModel = StateObject(wrappedValue: TodayViewModel(plan: container.plan, repository: container.repository))
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if let workout = viewModel.resolvedWorkout {
                        Text(workout.template.title)
                            .font(.largeTitle.bold())
                            .accessibilityIdentifier("today.nextWorkout")
                        if let last = viewModel.lastWorkout {
                            let title = (container.plan.mainSequence + container.plan.auxiliary)
                                .first(where: { $0.id == last.templateID })?.title ?? last.templateID
                            Text("上次训练：\(title) · \(last.completedAt.formatted(date: .abbreviated, time: .omitted))")
                                .foregroundStyle(.secondary)
                        } else {
                            Text("还没有完成记录，从腿 + 核心开始")
                                .foregroundStyle(.secondary)
                        }
                        ForEach(workout.steps) { step in
                            if let exercise = container.plan.exercises.first(where: { $0.id == step.exerciseID }) {
                                NavigationLink {
                                    ExerciseDetailView(exercise: exercise, prescription: step.prescription)
                                } label: {
                                    HStack {
                                        Image(exercise.imageName).resizable().scaledToFit().frame(width: 72, height: 72)
                                        VStack(alignment: .leading) {
                                            Text(exercise.name)
                                            Text("\(step.prescription.sets) 组 · \(step.prescription.target)").foregroundStyle(.secondary)
                                        }
                                        Spacer()
                                    }
                                }
                            }
                        }
                        Button(primaryTitle) { run { try viewModel.performPrimaryAction() } }
                            .buttonStyle(.borderedProminent)
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .accessibilityIdentifier(primaryIdentifier)
                        if viewModel.completedCount > 0 {
                            Text("本周已完成 \(viewModel.weeklyMainCount)/4 次主训练")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
                .padding()
            }
            .navigationTitle("今日")
            .task { run { try viewModel.load() } }
            .fullScreenCover(item: $viewModel.sessionLaunch) { launch in
                WorkoutSessionView(launch: launch, repository: container.repository) {
                    run { try viewModel.load() }
                }
            }
            .alert("无法完成操作", isPresented: Binding(
                get: { errorMessage != nil },
                set: { if !$0 { errorMessage = nil } }
            )) {
                Button("好", role: .cancel) { errorMessage = nil }
            } message: {
                Text(errorMessage ?? "未知错误")
            }
        }
    }

    private var primaryTitle: String {
        if case .resume = viewModel.primaryAction { return "继续训练" }
        return "开始本次训练"
    }

    private var primaryIdentifier: String {
        if case .resume = viewModel.primaryAction { return "today.resume" }
        return "today.start"
    }

    private func run(_ operation: () throws -> Void) {
        do { try operation() }
        catch { errorMessage = error.localizedDescription }
    }
}
```

Today layout order is fixed: next workout header, last workout line, ordered exercise preview, primary start/resume button, then a compact weekly count only if the repository already has records.

- [ ] **Step 5: Implement Plan and Exercise Detail screens**

```swift
import SwiftUI

struct PlanView: View {
    let container: AppContainer

    var body: some View {
        NavigationStack {
            List {
                Section("统一热身") { rows(for: container.plan.warmup) }
                Section("主训练") {
                    ForEach(container.plan.mainSequence) { template in
                        DisclosureGroup(template.title) { rows(for: template.steps) }
                    }
                }
                Section("恢复与有氧") {
                    ForEach(container.plan.auxiliary) { template in
                        DisclosureGroup(template.title) { rows(for: template.steps) }
                    }
                }
            }
            .navigationTitle("计划")
        }
    }

    @ViewBuilder
    private func rows(for steps: [WorkoutStep]) -> some View {
        ForEach(steps) { step in
            if let exercise = container.plan.exercises.first(where: { $0.id == step.exerciseID }) {
                NavigationLink(exercise.name) {
                    ExerciseDetailView(exercise: exercise, prescription: step.prescription)
                }
            }
        }
    }
}

struct ExerciseDetailView: View {
    let exercise: ExerciseDefinition
    let prescription: ExercisePrescription

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Image(exercise.imageName).resizable().scaledToFit()
                    .accessibilityLabel("\(exercise.name)动作示意图")
                Text("\(prescription.sets) 组 · \(prescription.target)").font(.headline)
                Text("动作要点").font(.headline)
                ForEach(exercise.cues, id: \.self) { Text("• \($0)") }
                DisclosureGroup("常见错误") {
                    ForEach(exercise.commonMistakes, id: \.self) { Text("• \($0)") }
                }
                if let alternativeID = exercise.alternativeExerciseID {
                    Text("替代动作：\(alternativeID == "dumbbell-reverse-fly" ? "哑铃俯身反向飞鸟" : alternativeID)")
                }
            }
            .padding()
        }
        .navigationTitle(exercise.name)
    }
}
```

Plan screen is read-only in this core phase. Low-frequency editing and plan-version authoring belong to the later progress/history phase so that the first private build can start training without adding an editor and migration surface.

- [ ] **Step 6: Run unit tests and a simulator build**

```bash
cd ios
xcodebuild test -project WorkoutExecutor.xcodeproj -scheme WorkoutExecutor -destination 'platform=iOS Simulator,OS=latest,name=iPhone 16 Pro' -only-testing:WorkoutExecutorTests/TodayViewModelTests
xcodebuild build -project WorkoutExecutor.xcodeproj -scheme WorkoutExecutor -sdk iphonesimulator -destination 'generic/platform=iOS Simulator'
```

Expected: Today view-model tests pass and the app builds for the generic iOS simulator.

- [ ] **Step 7: Commit**

```bash
git add ios/WorkoutExecutor/App ios/WorkoutExecutor/Features/Today ios/WorkoutExecutor/Features/Plan ios/WorkoutExecutorTests/TestWorkoutSessionRepository.swift ios/WorkoutExecutorTests/TodayViewModelTests.swift
git commit -m "feat: add today and plan screens"
```

---

### Task 7: Build the Guided Workout and Resume Flow

**Files:**
- Create: `ios/WorkoutExecutor/Domain/SessionStateMachine.swift`
- Create: `ios/WorkoutExecutor/Features/Session/WorkoutSessionView.swift`
- Create: `ios/WorkoutExecutor/Features/Session/WorkoutSessionViewModel.swift`
- Create: `ios/WorkoutExecutorTests/SessionStateMachineTests.swift`
- Create: `ios/WorkoutExecutorTests/WorkoutSessionViewModelTests.swift`

**Interfaces:**
- Consumes: `ResolvedWorkout`, session repository, and exercise catalog.
- Produces: full-screen guided workout with persisted `currentStepIndex`.

- [ ] **Step 1: Write failing state-machine tests**

```swift
final class SessionStateMachineTests: XCTestCase {
    func testStartsAtFirstWarmupStep() {
        XCTAssertEqual(SessionStateMachine(currentIndex: 0, stepCount: 8).currentIndex, 0)
    }

    func testNextStopsAtLastStepAndRequestsCompletion() {
        var machine = SessionStateMachine(currentIndex: 1, stepCount: 2)
        XCTAssertFalse(machine.moveNext())
        XCTAssertEqual(machine.currentIndex, 1)
    }

    func testPreviousNeverMovesBelowZero() {
        var machine = SessionStateMachine(currentIndex: 0, stepCount: 8)
        machine.movePrevious()
        XCTAssertEqual(machine.currentIndex, 0)
    }

    func testRestoreUsesPersistedIndex() {
        XCTAssertEqual(SessionStateMachine(currentIndex: 4, stepCount: 8).currentIndex, 4)
    }
}

@MainActor
final class WorkoutSessionViewModelTests: XCTestCase {
    func testSuccessfulIndexChangeIsPersisted() throws {
        let repository = TestWorkoutSessionRepository()
        let sessionID = UUID()
        repository.draft = WorkoutDraft(
            sessionID: sessionID, templateID: "legs-core", currentStepIndex: 0,
            startedAt: Date(timeIntervalSince1970: 1_700_000_000)
        )
        let viewModel = WorkoutSessionViewModel(
            sessionID: sessionID, stepCount: 8, initialIndex: 0, repository: repository
        )
        XCTAssertTrue(try viewModel.moveNext())
        XCTAssertEqual(repository.draft?.currentStepIndex, 1)
    }

    func testDismissPersistsCurrentIndex() throws {
        let repository = TestWorkoutSessionRepository()
        let sessionID = UUID()
        repository.draft = WorkoutDraft(
            sessionID: sessionID, templateID: "legs-core", currentStepIndex: 3,
            startedAt: Date(timeIntervalSince1970: 1_700_000_000)
        )
        let viewModel = WorkoutSessionViewModel(
            sessionID: sessionID, stepCount: 8, initialIndex: 3, repository: repository
        )
        try viewModel.persistBeforeDismiss()
        XCTAssertEqual(repository.draft?.currentStepIndex, 3)
    }
}
```

- [ ] **Step 2: Run tests and confirm failure**

```bash
cd ios
xcodebuild test -project WorkoutExecutor.xcodeproj -scheme WorkoutExecutor -destination 'platform=iOS Simulator,OS=latest,name=iPhone 16 Pro' -only-testing:WorkoutExecutorTests/SessionStateMachineTests -only-testing:WorkoutExecutorTests/WorkoutSessionViewModelTests
```

Expected: compile failure because `SessionStateMachine` does not exist.

- [ ] **Step 3: Implement the state machine**

```swift
struct SessionStateMachine: Equatable {
    private(set) var currentIndex: Int
    let stepCount: Int

    mutating func moveNext() -> Bool {
        guard currentIndex + 1 < stepCount else { return false }
        currentIndex += 1
        return true
    }

    mutating func movePrevious() {
        currentIndex = max(0, currentIndex - 1)
    }
}

@MainActor
final class WorkoutSessionViewModel: ObservableObject {
    @Published private(set) var currentIndex: Int
    let sessionID: UUID
    let stepCount: Int

    private var machine: SessionStateMachine
    private let repository: WorkoutSessionRepository

    init(
        sessionID: UUID,
        stepCount: Int,
        initialIndex: Int,
        repository: WorkoutSessionRepository
    ) {
        self.sessionID = sessionID
        self.stepCount = stepCount
        self.currentIndex = initialIndex
        self.machine = SessionStateMachine(currentIndex: initialIndex, stepCount: stepCount)
        self.repository = repository
    }

    @discardableResult
    func moveNext() throws -> Bool {
        guard machine.moveNext() else { return false }
        currentIndex = machine.currentIndex
        try repository.updateDraft(sessionID: sessionID, currentStepIndex: currentIndex)
        return true
    }

    func movePrevious() throws {
        machine.movePrevious()
        currentIndex = machine.currentIndex
        try repository.updateDraft(sessionID: sessionID, currentStepIndex: currentIndex)
    }

    func persistBeforeDismiss() throws {
        try repository.updateDraft(sessionID: sessionID, currentStepIndex: currentIndex)
    }
}
```

- [ ] **Step 4: Implement the full-screen guided view**

```swift
import SwiftUI

struct WorkoutSessionView: View {
    let launch: WorkoutSessionLaunch
    let repository: WorkoutSessionRepository
    let onFinished: () -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var viewModel: WorkoutSessionViewModel
    @State private var showCompletion = false
    @State private var didComplete = false
    @State private var errorMessage: String?
    @State private var previousPerformance: ExercisePerformanceInput?

    init(
        launch: WorkoutSessionLaunch,
        repository: WorkoutSessionRepository,
        onFinished: @escaping () -> Void
    ) {
        self.launch = launch
        self.repository = repository
        self.onFinished = onFinished
        _viewModel = StateObject(wrappedValue: WorkoutSessionViewModel(
            sessionID: launch.id, stepCount: launch.snapshot.steps.count,
            initialIndex: launch.initialStepIndex, repository: repository
        ))
    }

    var body: some View {
        let step = launch.snapshot.steps[viewModel.currentIndex]
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text("\(viewModel.currentIndex + 1) / \(launch.snapshot.steps.count)")
                        .foregroundStyle(.secondary)
                    Image(step.imageName).resizable().scaledToFit()
                        .accessibilityLabel("\(step.exerciseName)动作示意图")
                    Text(step.exerciseName).font(.largeTitle.bold())
                        .accessibilityIdentifier("session.exerciseName")
                    Text("\(step.prescription.sets) 组 · \(step.prescription.target)").font(.headline)
                    ForEach(step.cues, id: \.self) { Text("• \($0)") }
                    DisclosureGroup("常见错误") {
                        ForEach(step.commonMistakes, id: \.self) { Text("• \($0)") }
                    }
                    if let previousPerformance {
                        Text(previousText(previousPerformance))
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    Text("如出现明显头晕、恶心、视野发黑、接近晕厥、胸痛、心悸或异常气短，请立即停止训练并根据情况寻求医疗评估。")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                    HStack {
                        Button("上一个动作") { run { try viewModel.movePrevious() } }
                            .disabled(viewModel.currentIndex == 0)
                        Spacer()
                        Button(viewModel.currentIndex + 1 == launch.snapshot.steps.count ? "完成训练" : "下一个动作") {
                            run {
                                if try viewModel.moveNext() == false { showCompletion = true }
                            }
                        }
                        .buttonStyle(.borderedProminent)
                        .accessibilityIdentifier("session.next")
                    }
                }
                .padding()
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("退出训练") {
                        run { try viewModel.persistBeforeDismiss() }
                        if errorMessage == nil { dismiss() }
                    }
                }
            }
            .task(id: step.exerciseID) {
                do { previousPerformance = try repository.latestPerformance(exerciseID: step.exerciseID) }
                catch { errorMessage = error.localizedDescription }
            }
            .sheet(isPresented: $showCompletion, onDismiss: {
                if didComplete { onFinished(); dismiss() }
            }) {
                WorkoutCompletionView(
                    sessionID: launch.id, workoutTitle: launch.snapshot.title,
                    startedAt: launch.startedAt, snapshot: launch.snapshot,
                    repository: repository
                ) {
                    didComplete = true
                }
            }
            .alert("无法保存训练进度", isPresented: Binding(
                get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } }
            )) {
                Button("好", role: .cancel) { errorMessage = nil }
            } message: { Text(errorMessage ?? "未知错误") }
        }
    }

    private func run(_ operation: () throws -> Void) {
        do { try operation() }
        catch { errorMessage = error.localizedDescription }
    }

    private func previousText(_ value: ExercisePerformanceInput) -> String {
        let load = value.load.map { "\($0) \(value.loadUnit ?? "")" }
        let target = value.actualTarget
        let deviation = value.deviationNote.map { "偏差：\($0)" }
        return "上次明确记录：" + [load, target, deviation].compactMap { $0 }.joined(separator: " · ")
    }
}
```

The screen intentionally has no set-by-set checkboxes. Historical performance is display-only and is omitted until a real explicit record exists; phase one never synthesizes an “上次重量” or prefill. Dismissing the view preserves the draft and changes Today primary copy to `继续训练`.

- [ ] **Step 5: Run state tests and manually interrupt the simulator app**

```bash
cd ios
xcodebuild test -project WorkoutExecutor.xcodeproj -scheme WorkoutExecutor -destination 'platform=iOS Simulator,OS=latest,name=iPhone 16 Pro' -only-testing:WorkoutExecutorTests/SessionStateMachineTests -only-testing:WorkoutExecutorTests/WorkoutSessionViewModelTests
```

Then launch the app, move to the third workout step, terminate it from the app switcher, and relaunch it.

Expected: after terminating and relaunching the app, Today shows `继续训练` and opens the exact persisted step.

- [ ] **Step 6: Commit**

```bash
git add ios/WorkoutExecutor/Domain/SessionStateMachine.swift ios/WorkoutExecutor/Features/Session ios/WorkoutExecutorTests/SessionStateMachineTests.swift ios/WorkoutExecutorTests/WorkoutSessionViewModelTests.swift
git commit -m "feat: guide and resume workouts"
```

---

### Task 8: Complete Workouts, Record Explicit Changes, and Undo Safely

**Files:**
- Create: `ios/WorkoutExecutor/Features/Completion/WorkoutCompletionView.swift`
- Create: `ios/WorkoutExecutor/Features/Completion/WorkoutCompletionViewModel.swift`
- Create: `ios/WorkoutExecutorTests/WorkoutCompletionViewModelTests.swift`
- Modify: `ios/WorkoutExecutor/Features/Today/TodayView.swift`

**Interfaces:**
- Consumes: draft session ID and explicit user input.
- Produces: one confirmed record, real completion feedback, and same-day undo.

- [ ] **Step 1: Write failing completion tests**

```swift
import XCTest
@testable import WorkoutExecutor

@MainActor
final class WorkoutCompletionViewModelTests: XCTestCase {
    private let completedAt = Date(timeIntervalSince1970: 1_700_000_900)

    func testConfirmWithoutPerformanceStillCompletesWorkout() throws {
        let (viewModel, repository, _) = try makeSUT()
        try viewModel.confirm()
        XCTAssertEqual(repository.completedCalls.count, 1)
        XCTAssertEqual(repository.completedCalls[0].performances, [])
        XCTAssertEqual(viewModel.completionMessage, "累计完成 1 次主训练")
    }

    func testEmptyLoadDoesNotCopyPreviousLoad() throws {
        let (viewModel, repository, _) = try makeSUT()
        viewModel.performanceDrafts = [
            .init(exerciseID: "bodyweight-squat", orderIndex: 0, loadText: "", loadUnit: "kg", actualTarget: "", deviationNote: "")
        ]
        try viewModel.confirm()
        XCTAssertEqual(repository.completedCalls[0].performances, [])
    }

    func testExplicitLoadAndDeviationAreStored() throws {
        let (viewModel, repository, _) = try makeSUT()
        viewModel.performanceDrafts = [
            .init(exerciseID: "bodyweight-squat", orderIndex: 0, loadText: "12.5", loadUnit: "kg", actualTarget: "8 次", deviationNote: "最后一组少做 2 次")
        ]
        try viewModel.confirm()
        XCTAssertEqual(repository.completedCalls[0].performances, [
            .init(exerciseID: "bodyweight-squat", orderIndex: 0, load: 12.5, loadUnit: "kg", actualTarget: "8 次", deviationNote: "最后一组少做 2 次")
        ])
    }

    func testConfirmAdvancesNextMainWorkout() throws {
        let (viewModel, repository, plan) = try makeSUT(templateID: "legs-core", category: .main)
        try viewModel.confirm()
        let resolution = try NextWorkoutResolver().resolve(plan: plan, history: repository.history, draft: repository.draft)
        XCTAssertEqual(resolution, .start(plan.mainSequence[1]))
    }

    func testAuxiliaryCompletionDoesNotAdvanceNextMainWorkout() throws {
        let (viewModel, repository, plan) = try makeSUT(templateID: "recovery", category: .recovery)
        try viewModel.confirm()
        let resolution = try NextWorkoutResolver().resolve(plan: plan, history: repository.history, draft: repository.draft)
        XCTAssertEqual(resolution, .start(plan.mainSequence[0]))
    }

    func testSameDayUndoRestoresPriorNextWorkout() throws {
        let (viewModel, repository, plan) = try makeSUT(templateID: "legs-core", category: .main)
        try viewModel.confirm()
        try repository.undoLatestCompletion(on: completedAt, calendar: Calendar(identifier: .gregorian))
        let resolution = try NextWorkoutResolver().resolve(plan: plan, history: repository.history, draft: nil)
        XCTAssertEqual(resolution, .start(plan.mainSequence[0]))
    }

    func testSecondConfirmationDoesNotCreateDuplicateRecord() throws {
        let (viewModel, repository, _) = try makeSUT()
        try viewModel.confirm()
        XCTAssertThrowsError(try viewModel.confirm()) {
            XCTAssertEqual($0 as? WorkoutSessionRepositoryError, .alreadyCompleted)
        }
        XCTAssertEqual(repository.completedCalls.count, 1)
    }

    private func makeSUT(
        templateID: String = "legs-core",
        category: WorkoutCategory = .main
    ) throws -> (WorkoutCompletionViewModel, TestWorkoutSessionRepository, WorkoutPlan) {
        let plan = try WorkoutPlanLoader.loadBundledPlan()
        let template = try XCTUnwrap((plan.mainSequence + plan.auxiliary).first { $0.id == templateID })
        let repository = TestWorkoutSessionRepository()
        let sessionID = UUID()
        repository.draft = WorkoutDraft(sessionID: sessionID, templateID: templateID, currentStepIndex: 0, startedAt: completedAt.addingTimeInterval(-900))
        repository.snapshots[sessionID] = WorkoutSessionSnapshot(
            templateID: templateID, title: template.title, category: category,
            planVersion: plan.version, steps: []
        )
        let viewModel = WorkoutCompletionViewModel(
            sessionID: sessionID, repository: repository, now: { self.completedAt }
        )
        return (viewModel, repository, plan)
    }
}
```

- [ ] **Step 2: Run tests and confirm failure**

```bash
cd ios
xcodebuild test -project WorkoutExecutor.xcodeproj -scheme WorkoutExecutor -destination 'platform=iOS Simulator,OS=latest,name=iPhone 16 Pro' -only-testing:WorkoutExecutorTests/WorkoutCompletionViewModelTests
```

Expected: compile failure because completion view model does not exist.

- [ ] **Step 3: Implement completion input and validation**

```swift
struct ExercisePerformanceDraft: Equatable {
    let exerciseID: String
    var exerciseName: String = ""
    let orderIndex: Int
    var loadText: String
    var loadUnit: String
    var actualTarget: String
    var deviationNote: String

    func explicitInput() -> ExercisePerformanceInput? {
        func value(_ text: String) -> String? {
            let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
            return trimmed.isEmpty ? nil : trimmed
        }
        let load = value(loadText).flatMap(Double.init)
        let target = value(actualTarget)
        let deviation = value(deviationNote)
        guard load != nil || target != nil || deviation != nil else { return nil }
        return ExercisePerformanceInput(
            exerciseID: exerciseID, orderIndex: orderIndex, load: load,
            loadUnit: load == nil ? nil : value(loadUnit),
            actualTarget: target, deviationNote: deviation
        )
    }
}

@MainActor
final class WorkoutCompletionViewModel: ObservableObject {
    @Published var performanceDrafts: [ExercisePerformanceDraft] = []
    @Published var note = ""
    @Published private(set) var isSaving = false
    @Published private(set) var completionMessage: String?

    private let sessionID: UUID
    private let repository: WorkoutSessionRepository
    private let now: () -> Date

    init(
        sessionID: UUID,
        steps: [WorkoutStepSnapshot] = [],
        repository: WorkoutSessionRepository,
        now: @escaping () -> Date = Date.init
    ) {
        self.sessionID = sessionID
        self.repository = repository
        self.now = now
        self.performanceDrafts = steps.enumerated().map { index, step in
            ExercisePerformanceDraft(
                exerciseID: step.exerciseID, exerciseName: step.exerciseName, orderIndex: index,
                loadText: "", loadUnit: "kg", actualTarget: "", deviationNote: ""
            )
        }
    }

    func confirm() throws {
        guard !isSaving else { return }
        guard try repository.activeDraft()?.sessionID == sessionID else {
            throw WorkoutSessionRepositoryError.alreadyCompleted
        }
        isSaving = true
        defer { isSaving = false }
        let inputs = performanceDrafts.compactMap { $0.explicitInput() }
        let cleanNote = note.trimmingCharacters(in: .whitespacesAndNewlines)
        try repository.complete(
            sessionID: sessionID, performances: inputs,
            note: cleanNote.isEmpty ? nil : cleanNote, at: now()
        )
        let completedMainCount = try repository.completedHistory().filter { $0.category == .main }.count
        completionMessage = "累计完成 \(completedMainCount) 次主训练"
    }
}
```

The completion button binds `.disabled(viewModel.isSaving)`. No previous-load value is copied into `ExercisePerformanceDraft`; historical values are display-only reference text.

- [ ] **Step 4: Implement the completion screen**

```swift
import SwiftUI

struct WorkoutCompletionView: View {
    let workoutTitle: String
    let startedAt: Date
    let onCompleted: () -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var viewModel: WorkoutCompletionViewModel
    @State private var errorMessage: String?

    init(
        sessionID: UUID,
        workoutTitle: String,
        startedAt: Date,
        snapshot: WorkoutSessionSnapshot,
        repository: WorkoutSessionRepository,
        onCompleted: @escaping () -> Void
    ) {
        self.workoutTitle = workoutTitle
        self.startedAt = startedAt
        self.onCompleted = onCompleted
        _viewModel = StateObject(wrappedValue: WorkoutCompletionViewModel(
            sessionID: sessionID, steps: snapshot.steps, repository: repository
        ))
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text(workoutTitle).font(.title2.bold())
                    Text("用时约 \(max(1, Int(Date().timeIntervalSince(startedAt) / 60))) 分钟")
                }
                DisclosureGroup("记录变化（可选）") {
                    ForEach($viewModel.performanceDrafts, id: \.exerciseID) { $draft in
                        VStack(alignment: .leading) {
                            Text(draft.exerciseName)
                            TextField("重量", text: $draft.loadText).keyboardType(.decimalPad)
                            TextField("实际次数或时长", text: $draft.actualTarget)
                            TextField("少做、换动作或不适", text: $draft.deviationNote)
                        }
                    }
                }
                TextField("本次训练备注（可选）", text: $viewModel.note, axis: .vertical)
                if let message = viewModel.completionMessage {
                    Section {
                        Text(message).font(.headline)
                        Button("返回今日") { onCompleted(); dismiss() }
                            .accessibilityIdentifier("completion.done")
                    }
                } else {
                    Button("完成本次训练") { confirm() }
                        .disabled(viewModel.isSaving)
                        .accessibilityIdentifier("completion.confirm")
                }
            }
            .navigationTitle("完成训练")
            .alert("无法完成训练", isPresented: Binding(
                get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } }
            )) {
                Button("好", role: .cancel) { errorMessage = nil }
            } message: { Text(errorMessage ?? "未知错误") }
        }
    }

    private func confirm() {
        do { try viewModel.confirm() }
        catch { errorMessage = error.localizedDescription }
    }
}
```

The completion message is calculated from saved main-workout history after the repository save. Do not show coins, streaks, or unsupported strength claims.

- [ ] **Step 5: Add same-day undo to Today**

Add these methods to `TodayViewModel`:

```swift
func canUndoLatestCompletion(at date: Date = Date(), calendar: Calendar = .current) -> Bool {
    guard let lastWorkout else { return false }
    return calendar.isDate(lastWorkout.completedAt, inSameDayAs: date)
}

func undoLatestCompletion(at date: Date = Date(), calendar: Calendar = .current) throws {
    guard canUndoLatestCompletion(at: date, calendar: calendar) else {
        throw WorkoutSessionRepositoryError.noSameDayCompletion
    }
    try repository.undoLatestCompletion(on: date, calendar: calendar)
    try load()
}
```

Add `@State private var showUndoConfirmation = false` to `TodayView`. Immediately below the primary action button, add:

```swift
Group {
    if viewModel.canUndoLatestCompletion() {
        Button("撤销刚才完成", role: .destructive) { showUndoConfirmation = true }
    }
}
.confirmationDialog("撤销今天最新完成的训练？", isPresented: $showUndoConfirmation) {
    Button("确认撤销", role: .destructive) { run { try viewModel.undoLatestCompletion() } }
    Button("取消", role: .cancel) { }
}
```

Undo marks the latest same-day entity `undone`, reloads Today, and makes the prior required workout next again. It never deletes the snapshot.

- [ ] **Step 6: Run completion tests and repository tests together**

```bash
cd ios
xcodebuild test -project WorkoutExecutor.xcodeproj -scheme WorkoutExecutor -destination 'platform=iOS Simulator,OS=latest,name=iPhone 16 Pro' -only-testing:WorkoutExecutorTests/WorkoutCompletionViewModelTests -only-testing:WorkoutExecutorTests/SwiftDataWorkoutSessionRepositoryTests -only-testing:WorkoutExecutorTests/NextWorkoutResolverTests
```

Expected: all completion and persistence cases pass with no duplicate completed records.

- [ ] **Step 7: Commit**

```bash
git add ios/WorkoutExecutor/Features/Completion ios/WorkoutExecutor/Features/Today/TodayView.swift ios/WorkoutExecutorTests/WorkoutCompletionViewModelTests.swift
git commit -m "feat: complete and undo workouts"
```

---

### Task 9: Add Accessibility and End-to-End Verification

**Files:**
- Create: `ios/WorkoutExecutorUITests/CoreWorkoutFlowUITests.swift`
- Create: `ios/scripts/verify-ios.sh`
- Create: `ios/WorkoutExecutor/Data/Persistence/StoreLocation.swift`
- Modify: `ios/WorkoutExecutor/App/AppContainer.swift`
- Modify: `README.md`
- Modify: `ios/WorkoutExecutor/Features/Today/TodayView.swift`
- Modify: `ios/WorkoutExecutor/Features/Plan/ExerciseDetailView.swift`
- Modify: `ios/WorkoutExecutor/Features/Session/WorkoutSessionView.swift`
- Modify: `ios/WorkoutExecutor/Features/Completion/WorkoutCompletionView.swift`

**Interfaces:**
- Consumes: the complete phase-one app.
- Produces: repeatable validation script and documented private-device run instructions.

- [ ] **Step 1: Write failing UI tests**

```swift
import XCTest

final class CoreWorkoutFlowUITests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    func testFirstLaunchShowsLegsAndStartsWorkout() {
        let app = launch(reset: true)
        XCTAssertEqual(app.staticTexts["today.nextWorkout"].label, "腿 + 核心")
        app.buttons["today.start"].tap()
        XCTAssertEqual(app.staticTexts["session.exerciseName"].label, "泡沫轴放松目标区域")
    }

    func testInterruptedWorkoutResumesAtSameExercise() {
        let app = launch(reset: true)
        app.buttons["today.start"].tap()
        app.buttons["session.next"].tap()
        let interruptedName = app.staticTexts["session.exerciseName"].label
        app.terminate()
        app.launchArguments = ["-uitest"]
        app.launch()
        app.buttons["today.resume"].tap()
        XCTAssertEqual(app.staticTexts["session.exerciseName"].label, interruptedName)
    }

    func testCompletionAdvancesFromLegsToPush() {
        let app = launch(reset: true)
        app.buttons["today.start"].tap()
        for _ in 0..<8 { app.buttons["session.next"].tap() }
        app.buttons["completion.confirm"].tap()
        app.buttons["completion.done"].tap()
        XCTAssertEqual(app.staticTexts["today.nextWorkout"].label, "胸 + 肩 + 三头")
    }

    func testPlanScreenShowsWarmupAndConcreteRecoveryExercises() {
        let app = launch(reset: true)
        app.tabBars.buttons["计划"].tap()
        XCTAssertTrue(app.staticTexts["统一热身"].exists)
        app.buttons["恢复训练"].tap()
        XCTAssertTrue(app.staticTexts["门框胸肌拉伸"].exists)
        XCTAssertTrue(app.staticTexts["背阔肌拉伸"].exists)
        XCTAssertTrue(app.staticTexts["胸椎旋转"].exists)
    }

    private func launch(reset: Bool) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = reset ? ["-uitest", "-uitest-reset-store"] : ["-uitest"]
        app.launch()
        return app
    }
}
```

The first workout has eight total steps: three warmups plus five formal exercises. The `-uitest-reset-store` argument erases only `WorkoutExecutor-UITests.store`; it must never touch the normal app store.

- [ ] **Step 2: Run the UI tests and verify the new assertions fail**

```bash
cd ios
xcodebuild test -project WorkoutExecutor.xcodeproj -scheme WorkoutExecutor -destination 'platform=iOS Simulator,OS=latest,name=iPhone 16 Pro' -only-testing:WorkoutExecutorUITests/CoreWorkoutFlowUITests
```

Expected: FAIL because reset handling and the required accessibility identifiers are not complete.

- [ ] **Step 3: Add accessibility requirements before making tests pass**

Add the identifiers exercised above and apply this shared image treatment:

```swift
Image(exercise.imageName)
    .resizable()
    .scaledToFit()
    .accessibilityLabel("\(exercise.name)动作示意图")
```

Primary buttons use `.frame(maxWidth: .infinity, minHeight: 44)`. Place exercise name and prescription in a `VStack(alignment: .leading)` without fixed heights so Dynamic Type can wrap. Keep source order equal to VoiceOver order. Read `@Environment(\.accessibilityReduceMotion)` in the completion view and skip the completion animation when it is true. Verify both light and dark appearances in the simulator; exercise artwork keeps its own off-white background for contrast.

Before `AppContainer` creates SwiftData, select and optionally reset the isolated UI-test store:

```swift
enum StoreLocation {
    static func url(arguments: [String], fileManager: FileManager = .default) throws -> URL {
        let directory = try fileManager.url(
            for: .applicationSupportDirectory, in: .userDomainMask,
            appropriateFor: nil, create: true
        )
        let name = arguments.contains("-uitest") ? "WorkoutExecutor-UITests.store" : "WorkoutExecutor.store"
        return directory.appendingPathComponent(name)
    }

    static func resetUITestStoreIfRequested(arguments: [String], fileManager: FileManager = .default) throws {
        guard arguments.contains("-uitest"), arguments.contains("-uitest-reset-store") else { return }
        let storeURL = try url(arguments: arguments, fileManager: fileManager)
        for suffix in ["", "-shm", "-wal"] {
            let candidate = URL(fileURLWithPath: storeURL.path + suffix)
            if fileManager.fileExists(atPath: candidate.path) { try fileManager.removeItem(at: candidate) }
        }
    }
}
```

Replace `AppContainer.make`, `live`, and `preview` with:

```swift
static func make(
    arguments: [String] = ProcessInfo.processInfo.arguments,
    inMemory: Bool = false
) throws -> AppContainer {
    let configuration: ModelConfiguration
    if inMemory {
        configuration = ModelConfiguration(isStoredInMemoryOnly: true)
    } else {
        try StoreLocation.resetUITestStoreIfRequested(arguments: arguments)
        configuration = ModelConfiguration(url: try StoreLocation.url(arguments: arguments))
    }
    let modelContainer = try ModelContainer(
        for: WorkoutSessionEntity.self, ExercisePerformanceEntity.self,
        configurations: configuration
    )
    return AppContainer(
        plan: try WorkoutPlanLoader.loadBundledPlan(),
        modelContainer: modelContainer,
        repository: SwiftDataWorkoutSessionRepository(context: modelContainer.mainContext)
    )
}

static var live: AppContainer { try! make(arguments: ProcessInfo.processInfo.arguments) }
static var preview: AppContainer { try! make(inMemory: true) }
```

The normal store name is never selected while `-uitest` is present.

- [ ] **Step 4: Implement the verification script**

Create `ios/scripts/verify-ios.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
xcodegen generate
xcodebuild test \
  -project WorkoutExecutor.xcodeproj \
  -scheme WorkoutExecutor \
  -destination "${IOS_TEST_DESTINATION:-platform=iOS Simulator,OS=latest,name=iPhone 16 Pro}"
xcodebuild build \
  -project WorkoutExecutor.xcodeproj \
  -scheme WorkoutExecutor \
  -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator'
```

- [ ] **Step 5: Run the full verification**

```bash
chmod +x ios/scripts/verify-ios.sh
IOS_TEST_DESTINATION='platform=iOS Simulator,OS=latest,name=iPhone 16 Pro' ios/scripts/verify-ios.sh
git diff --check
```

Expected: all unit and UI tests pass, simulator build exits 0, and `git diff --check` prints nothing.

- [ ] **Step 6: Run on the user’s iPhone**

Open the generated project in Xcode, enable automatic signing locally, select the user’s Apple development team without committing its identifier, connect the iPhone, and run the app. Complete one test workout without entering weights, force-close during a second workout, and verify exact resume after relaunch.

- [ ] **Step 7: Update the root README**

Run `xcodebuild -version`, copy its exact two-line output into a fenced block titled `验证使用的 Xcode`, then append this section:

```markdown
## 原生 iOS App（阶段一）

- 最低系统：iOS 18.0
- 工程生成：`cd ios && xcodegen generate`
- 完整验证：`ios/scripts/verify-ios.sh`

当前阶段包含：下一次训练、标准计划第五版、动作预览与详情、逐动作训练、中断恢复、轻量记录、完成推进和当天撤销。

当前阶段不包含：进展页、体态归档、iCloud、Markdown 导出、联网 AI、账号、分析埋点或社区功能。

真机运行时，在 Xcode 中选择本人的 Apple Development Team 并启用自动签名。团队标识和签名凭据只保留在本机，不提交到仓库。

仓库禁止加入个人体态照片、身体指标、健康日志和私有配置。
```

- [ ] **Step 8: Commit final phase-one validation**

```bash
git add ios README.md
git commit -m "test: verify core workout flow"
```

---

## Scope Boundary and Spec Coverage

- Product specification sections 5.1, 6, 8.1–8.4, 9, 10, the training-related parts of 15–18, and the first three success criteria in section 19 are implemented by Tasks 2–9.
- The Plan screen is read-only in this core phase. Low-frequency plan editing, authored versions, full history, calendar, and trend metrics move together to roadmap phase two because they share versioning and historical-query requirements.
- The four-angle posture archive, measurements, manual assessment, and 28-day reminder are roadmap phase three; no photo or body-metric schema is added in this phase.
- iCloud, Markdown/photo export, network AI disclosure and assessment are roadmap phase four; phase one contains no network client and no photo upload path.
- The final “four weeks of use” success criteria can only be measured after phases two and three have real data. They are product acceptance criteria, not claims made by the phase-one build.

---

## Appendix A: Exact Version-Five Exercise Content

The seed must include the following exercise IDs, names, images, primary cues, and mistakes. Chinese copy is user-facing and must not be silently rewritten during implementation.

| ID | 名称 | 主要要点（最多三条） | 常见错误 |
| --- | --- | --- | --- |
| `foam-roll-target` | 泡沫轴放松目标区域 | 缓慢滚动目标肌群；避开骨点和关节；明显酸痛处减轻压力 | 快速来回滚动、直接压关节、忍痛强压 |
| `band-overhead-pass-through` | 弹力带过顶绕环 | 握距足够宽；肋骨保持下沉；在无痛范围平稳绕过头顶 | 耸肩、挺腰代偿、握距过窄硬拉 |
| `inchworm` | 毛毛虫爬 | 膝盖可微屈；双手逐步向前；核心收紧避免塌腰 | 手脚跳动、腰部下沉、动作过快 |
| `bodyweight-squat` | 徒手深蹲 | 双脚约与肩同宽；膝盖朝脚尖方向；下蹲与起身保持躯干稳定 | 膝盖内扣、脚跟离地、含胸塌腰 |
| `seated-leg-extension` | 坐姿腿屈伸 | 膝关节对齐器械轴心；伸膝过程可控；顶端不过度锁死 | 借惯性甩动、座椅位置不合适、快速下落 |
| `lunge` | 箭步蹲 | 前膝朝脚尖方向；躯干保持稳定；后膝垂直下降 | 前膝内扣、步幅过小、身体左右晃动 |
| `medicine-ball-overhead-slam` | 药球过顶下放 | 举球时核心收紧；髋膝协同发力；下放时保持脊柱中立 | 只用手臂、过度反弓腰、膝盖僵直 |
| `plank` | 平板支撑 | 头肩髋脚跟成直线；腹部和臀部收紧；保持自然呼吸 | 塌腰、抬臀过高、长时间憋气 |
| `machine-chest-press` | 器械推胸 | 肩胛稳定贴靠；手腕保持中立；推回过程可控 | 肩膀前顶、手腕折叠、重量过大缩短幅度 |
| `incline-machine-chest-press` | 上斜器械推胸 | 座椅调整到上胸发力位置；肩胛稳定；肘部不过度外展 | 耸肩、肩膀前顶、腰部过度拱起 |
| `seated-barbell-shoulder-press` | 坐姿杠铃推举 | 臀部和核心稳定；肋骨保持下沉；杠铃沿身体上方平稳移动 | 挺腰借力、手腕后折、杠铃偏离身体过远 |
| `cable-triceps-pushdown` | 绳索下压 | 上臂贴近身体；肘部位置固定；底部完全伸展但不锁死 | 身体摇摆、肘部前后移动、手腕弯曲 |
| `prone-alternating-superman` | 俯卧交替抬手抬腿 | 抬起幅度保持小而可控；颈部保持中立；对侧手脚同步抬起 | 过度抬头、腰部猛发力、动作失去节奏 |
| `doorway-chest-stretch` | 门框胸肌拉伸 | 前臂稳定贴门框；肩膀保持下沉；身体缓慢前移至轻度拉伸 | 肩膀耸起、强行压痛、身体旋转代偿 |
| `lat-stretch` | 背阔肌拉伸 | 髋部向后坐；肋骨保持下沉；保持均匀呼吸 | 塌腰、耸肩、追求过大幅度 |
| `thoracic-rotation` | 胸椎旋转 | 髋部尽量稳定；视线跟随手部；在可控范围旋转 | 用腰部硬扭、髋部随动、动作过快 |
| `seated-cable-row` | 坐姿绳索划船 | 脊柱保持中立；肩膀远离耳朵；把手拉向腹部 | 身体大幅后仰、耸肩、手臂先于肩胛猛拉 |
| `band-face-pull` | 弹力带面拉 | 拉向眼睛高度；肘部向外打开；肩胛稳定后收 | 拉向胸口、耸肩、腰部后仰 |
| `barbell-curl` | 杠铃弯举 | 肘部靠近身体；手腕保持中立；上举和下放都可控 | 身体摆动、肘部前移、快速下落 |
| `cable-reverse-fly` | 绳索反向飞鸟 | 使用轻到中等重量；手肘保持微屈；肩胛控制打开与回位 | 耸肩、直臂硬拉、身体旋转借力 |
| `dumbbell-reverse-fly` | 哑铃俯身反向飞鸟 | 髋部后移保持背部中立；手肘微屈；使用可控重量 | 弓背、甩动哑铃、抬手超过可控范围 |
| `swimming` | 游泳 | 保持中低强度；以稳定完成为准；疲劳时降低速度 | 一开始速度过快、憋气紧张、疲劳后动作失控 |
| `easy-run` | 慢跑 | 保持能说完整句子的强度；步幅自然；出现不适及时减速 | 追求速度、步幅过大、明显不适仍继续 |

## Appendix B: Exact Version-Five Prescriptions

```text
统一热身：
- 泡沫轴放松目标区域：1 组，3–5 分钟
- 弹力带过顶绕环：2 组，10–15 次
- 毛毛虫爬：2 组，8–10 次

腿 + 核心：
- 徒手深蹲：4 组，10–12 次
- 坐姿腿屈伸：3 组，12–15 次
- 箭步蹲：3 组，每侧 10 次
- 药球过顶下放：3 组，10–12 次
- 平板支撑：3 组，30 秒

胸 + 肩 + 三头：
- 器械推胸：3 组，8–12 次
- 上斜器械推胸：3 组，10–12 次
- 坐姿杠铃推举：3 组，8–10 次
- 绳索下压：3 组，12–15 次

恢复训练：
- 俯卧交替抬手抬腿：3 组，每侧 12 次
- 门框胸肌拉伸：2 组，每侧 30 秒
- 背阔肌拉伸：2 组，每侧 30 秒
- 胸椎旋转：2 组，每侧 8–10 次

背 + 二头 + 体态改善：
- 坐姿绳索划船：4 组，10–12 次
- 俯卧交替抬手抬腿：3 组，每侧 12 次
- 弹力带面拉：3 组，15 次
- 杠铃弯举：3 组，10–12 次
- 绳索反向飞鸟：3 组，12–15 次
- 替代动作：哑铃俯身反向飞鸟，3 组，12–15 次

全身综合训练：
- 器械推胸：3 组，12 次
- 坐姿绳索划船：3 组，12 次
- 坐姿腿屈伸：3 组，15 次
- 绳索下压：3 组，12–15 次
- 杠铃弯举：3 组，12 次
- 平板支撑：3 组，30 秒

辅助有氧：
- 游泳：30–45 分钟，中低强度
- 慢跑：约 30 分钟，能说完整句子但略喘
```
