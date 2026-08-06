import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { strToU8, zipSync } from 'fflate'
import { readAppleHealthFile } from '../src/appleHealthFile.js'
import { getFolderProgress, getFolderToday, importFolderHealthRecords, saveFolderDailyEntry, saveFolderMealEntry } from '../src/localFolderData.js'

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

class TestFileHandle {
  kind = 'file'
  constructor(filePath) { this.filePath = filePath }
  async getFile() {
    const info = await stat(this.filePath)
    return { text: () => readFile(this.filePath, 'utf8'), lastModified: info.mtimeMs }
  }
  async createWritable() {
    let content = ''
    return {
      write(value) { content = String(value) },
      close: () => writeFile(this.filePath, content, 'utf8'),
    }
  }
}

class TestDirectoryHandle {
  kind = 'directory'
  constructor(directoryPath, name = path.basename(directoryPath)) {
    this.directoryPath = directoryPath
    this.name = name
  }
  async getDirectoryHandle(name, options = {}) {
    const next = path.join(this.directoryPath, name)
    if (options.create) await mkdir(next, { recursive: true })
    try {
      if (!(await stat(next)).isDirectory()) throw new Error('Not a directory')
      return new TestDirectoryHandle(next, name)
    } catch (error) {
      error.name = 'NotFoundError'
      throw error
    }
  }
  async getFileHandle(name, options = {}) {
    const next = path.join(this.directoryPath, name)
    if (options.create) await writeFile(next, await readFile(next, 'utf8').catch(() => ''), 'utf8')
    try {
      if (!(await stat(next)).isFile()) throw new Error('Not a file')
      return new TestFileHandle(next)
    } catch (error) {
      error.name = 'NotFoundError'
      throw error
    }
  }
  async *entries() {
    for (const entry of await readdir(this.directoryPath, { withFileTypes: true })) {
      yield [entry.name, entry.isDirectory()
        ? new TestDirectoryHandle(path.join(this.directoryPath, entry.name), entry.name)
        : new TestFileHandle(path.join(this.directoryPath, entry.name))]
    }
  }
}

const testRoot = await mkdtemp(path.join(tmpdir(), 'health-folder-test-'))
try {
  await cp(path.join(projectRoot, 'content'), testRoot, { recursive: true })
  const handle = new TestDirectoryHandle(testRoot, '运动健康测试')
  const date = '2026-07-10'

  const initial = await getFolderToday(handle, date)
  assert.equal(initial.date, date)
  assert.ok(initial.meals.lunch)

  await saveFolderDailyEntry(handle, {
    date,
    steps: 8123,
    sleep: { durationMinutes: 470, score: 86 },
    workout: { plan: '休息或轻松散步', completed: true, totalExercises: 0, completedExercises: [] },
    meals: { foods: [] },
    notes: '浏览器文件夹模式测试',
  })
  await saveFolderMealEntry(handle, {
    date,
    food: { mealType: 'dinner', name: '鸡胸肉和糙米饭', amount: '一份', dataKind: 'estimated', confidence: 'medium', nutrition: { caloriesKcal: { min: 450, max: 550 }, proteinG: { min: 35, max: 45 } } },
  })

  const refreshed = await getFolderToday(handle, date)
  assert.equal(refreshed.entry.steps, 8123)
  assert.equal(refreshed.entry.notes, '浏览器文件夹模式测试')
  assert.equal(refreshed.entry.meals.foods.length, 1)

  const appleXml = `<?xml version="1.0" encoding="UTF-8"?>
<HealthData>
  <Record type="HKQuantityTypeIdentifierStepCount" value="1200" startDate="2026-07-10 08:00:00 +0800" endDate="2026-07-10 09:00:00 +0800"/>
  <Record type="HKQuantityTypeIdentifierStepCount" value="2010" startDate="2026-07-10 12:00:00 +0800" endDate="2026-07-10 13:00:00 +0800"/>
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" value="HKCategoryValueSleepAnalysisAsleepCore" startDate="2026-07-10 00:00:00 +0800" endDate="2026-07-10 07:30:00 +0800"/>
</HealthData>`
  const zipBytes = zipSync({ 'apple_health_export/export.xml': strToU8(appleXml) })
  const appleFile = {
    name: 'export.zip',
    size: zipBytes.byteLength,
    arrayBuffer: async () => zipBytes.buffer.slice(zipBytes.byteOffset, zipBytes.byteOffset + zipBytes.byteLength),
  }
  const applePreview = await readAppleHealthFile(appleFile)
  assert.equal(applePreview.records[0].steps, 3210)
  assert.equal(applePreview.records[0].sleepMinutes, 450)
  await importFolderHealthRecords(handle, applePreview.records, date)

  const afterAppleImport = await getFolderToday(handle, date)
  assert.equal(afterAppleImport.entry.steps, 3210)
  assert.equal(afterAppleImport.entry.sleep.durationMinutes, 450)
  assert.equal(afterAppleImport.entry.notes, '浏览器文件夹模式测试')
  assert.equal(afterAppleImport.entry.meals.foods.length, 1)

  const monthText = await readFile(path.join(testRoot, '运动健康日志', '2026-07.md'), 'utf8')
  assert.equal(monthText.match(/^#### 2026-07-10$/gm)?.length, 1)
  const backups = await readdir(path.join(testRoot, '运动健康日志', '.backups'))
  assert.ok(backups.length >= 1)

  const progress = await getFolderProgress(handle)
  assert.equal(progress.summary.latestSteps, 3210)
  console.log('Local folder data round-trip passed.')
} finally {
  await rm(testRoot, { recursive: true, force: true })
}
