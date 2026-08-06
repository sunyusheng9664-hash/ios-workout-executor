import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { appendFile, copyFile, readFile, readdir, rename, stat, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseAppleHealthXml } from '../src/appleHealthData.js'

const serverDir = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(serverDir, '..')
const obsidianDataRoot = path.resolve(projectRoot, '..')
const bundledDataRoot = path.join(projectRoot, 'content')
const defaultDataRoot = existsSync(path.join(obsidianDataRoot, '一周训练计划.md')) ? obsidianDataRoot : bundledDataRoot
const dataRoot = path.resolve(process.env.HEALTH_DATA_ROOT || defaultDataRoot)
const logDir = path.join(dataRoot, '运动健康日志')
const assessmentDir = path.join(dataRoot, '运动健康评估')
const adjustmentFile = path.join(dataRoot, '运动健康调整.md')
const backupDir = path.join(logDir, '.backups')
const localLogDir = path.join(projectRoot, 'logs')
const appLogFile = path.join(localLogDir, 'health-platform.log')
const port = Number(process.env.PORT || 37831)
const execFileAsync = promisify(execFile)
const maxImportBytes = 250 * 1024 * 1024

const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  })
  res.end(JSON.stringify(body))
}

function isIsoDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
}

function readRequestBuffer(req, maxBytes = maxImportBytes) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > maxBytes) {
        reject(new Error('导入文件超过 250MB 限制'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

async function getAppleHealthXml(buffer, originalName = '') {
  const looksLikeXml = originalName.toLowerCase().endsWith('.xml') || buffer.subarray(0, 100).toString('utf8').includes('<HealthData')
  if (looksLikeXml) return buffer.toString('utf8')

  const tempFile = path.join(tmpdir(), `apple-health-${process.pid}-${Date.now()}.zip`)
  try {
    await writeFile(tempFile, buffer)
    const { stdout: files } = await execFileAsync('unzip', ['-Z1', tempFile], { maxBuffer: 4 * 1024 * 1024 })
    const xmlPath = files.split(/\r?\n/).find((file) => /(^|\/)export\.xml$/i.test(file.trim()))?.trim()
    if (!xmlPath) throw new Error('未在压缩包中找到 export.xml，请上传健康 App 导出的原始 ZIP 文件')
    const { stdout } = await execFileAsync('unzip', ['-p', tempFile, xmlPath], { maxBuffer: maxImportBytes })
    return stdout
  } finally {
    await import('node:fs/promises').then(({ unlink }) => unlink(tempFile).catch(() => {}))
  }
}

function getShanghaiDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${map.year}-${map.month}-${map.day}`
}

function getMonthFile(date) {
  return path.join(logDir, `${date.slice(0, 7)}.md`)
}

async function readText(filePath, fallback = '') {
  try {
    return await readFile(filePath, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return fallback
    // iCloud Drive can briefly return errno -11 while a file is being hydrated.
    // Read endpoints should remain available. The bundled snapshot is read-only
    // and is only used for the source documents that cannot be read right now.
    if (fallback !== null && (error.errno === -11 || error.code === 'EAGAIN')) {
      await logEvent('warn', 'temporary iCloud read failure', filePath)
      const relativePath = path.relative(dataRoot, filePath)
      const snapshotPath = path.join(bundledDataRoot, relativePath)
      if (!relativePath.startsWith('..') && snapshotPath !== filePath) {
        try {
          return await readFile(snapshotPath, 'utf8')
        } catch {
          // Logs created after the last snapshot deliberately fall back to empty.
        }
      }
      return fallback
    }
    throw error
  }
}

function timestampForFile() {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

async function logEvent(level, message, detail = '') {
  const line = `[${new Date().toISOString()}] ${level.toUpperCase()} ${message}${detail ? ` ${detail}` : ''}\n`
  try {
    await mkdir(localLogDir, { recursive: true })
    await appendFile(appLogFile, line, 'utf8')
  } catch {
    // Logging must never block recording health data.
  }
}

async function atomicWriteText(filePath, content) {
  await mkdir(path.dirname(filePath), { recursive: true })
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`
  await writeFile(tempPath, content, 'utf8')
  await rename(tempPath, filePath)
}

async function backupExistingFile(filePath) {
  try {
    await stat(filePath)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }

  await mkdir(backupDir, { recursive: true })
  const backupPath = path.join(backupDir, `${path.basename(filePath)}.${timestampForFile()}.bak`)
  await copyFile(filePath, backupPath)
  return backupPath
}

async function ensureMonthFile(date) {
  await mkdir(logDir, { recursive: true })
  const monthFile = getMonthFile(date)
  const current = await readText(monthFile, null)
  if (current !== null) return monthFile

  const [year, month] = date.split('-')
  const initial = `# 运动健康日志 ${year}-${month}

## ${year}

### ${Number(month)}月
`
  await atomicWriteText(monthFile, initial)
  await logEvent('info', 'created month log', monthFile)
  return monthFile
}

function coerceScalar(value) {
  const text = value.trim()
  if (text === 'null') return null
  if (text === 'true') return true
  if (text === 'false') return false
  if (text === '[]') return []
  if (text === '{}') return {}
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text)
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith("'") && text.endsWith("'")) ||
    (text.startsWith('[') && text.endsWith(']')) ||
    (text.startsWith('{') && text.endsWith('}'))
  ) {
    try {
      return JSON.parse(text)
    } catch {
      return text.slice(1, -1)
    }
  }
  return text
}

function formatScalar(value) {
  if (value === null || value === undefined || value === '') return 'null'
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value) || typeof value === 'object') return JSON.stringify(value)
  return JSON.stringify(String(value))
}

function parseHealthLog(yaml) {
  const entry = {}
  let section = null
  let arrayKey = null

  for (const rawLine of yaml.split('\n')) {
    if (!rawLine.trim()) continue
    const indent = rawLine.match(/^ */)[0].length
    const line = rawLine.trim()

    if (line.startsWith('- ')) {
      if (section && arrayKey) {
        entry[section][arrayKey].push(coerceScalar(line.slice(2)))
      }
      continue
    }

    const separator = line.indexOf(':')
    if (separator === -1) continue
    const key = line.slice(0, separator).trim()
    const value = line.slice(separator + 1).trim()

    if (indent === 0) {
      arrayKey = null
      if (value === '') {
        section = key
        entry[section] = entry[section] || {}
      } else {
        section = null
        entry[key] = coerceScalar(value)
      }
      continue
    }

    if (section && indent >= 2) {
      if (value === '') {
        arrayKey = key
        entry[section][key] = []
      } else {
        arrayKey = null
        entry[section][key] = coerceScalar(value)
      }
    }
  }

  return entry
}

function extractFencedEntries(markdown, fenceName, headingPattern = /^#### (\d{4}-\d{2}-\d{2})\b.*$/gm) {
  const entries = []
  const headings = []
  const blockPattern = new RegExp(headingPattern.source, headingPattern.flags)
  let match
  while ((match = blockPattern.exec(markdown))) {
    headings.push({ key: match[1], start: match.index })
  }

  for (let index = 0; index < headings.length; index += 1) {
    const current = headings[index]
    const next = headings[index + 1]
    const block = markdown.slice(current.start, next?.start || markdown.length)
    const fence = String.fromCharCode(96).repeat(3)
    const fenced = block.match(new RegExp(`${fence}${fenceName}\\n([\\s\\S]*?)\\n${fence}`))
    if (!fenced) continue
    const parsed = parseHealthLog(fenced[1])
    entries.push({ ...parsed, date: parsed.date || current.key, id: parsed.id || current.key })
  }
  return entries
}

function extractEntries(markdown) {
  return extractFencedEntries(markdown, 'health-log')
}

function parseLegacyRecords(markdown) {
  const entries = []
  const headings = []
  const blockPattern = /^#### ([^\n]+)$/gm
  let match
  while ((match = blockPattern.exec(markdown))) {
    headings.push({ heading: match[1], start: match.index })
  }

  for (let index = 0; index < headings.length; index += 1) {
    const current = headings[index]
    const next = headings[index + 1]
    const dateMatch = current.heading.match(/(\d{4}-\d{2}-\d{2})/)
    if (!dateMatch) continue

    const body = markdown.slice(current.start, next?.start || markdown.length)
    const stepsMatch = body.match(/步数：(?:日均约\s*)?(\d+)/)
    const sleepMatch = body.match(/睡眠时长：(\d+)\s*小时\s*(\d+)\s*分钟/)
    const scoreMatch = body.match(/睡眠评分：(\d+)\s*分/)
    const hasWorkout = /跳绳|训练|运动情况：/.test(body) && !/没有好好运动/.test(body)

    entries.push({
      date: dateMatch[1],
      steps: stepsMatch ? Number(stepsMatch[1]) : null,
      sleep: sleepMatch
        ? {
            durationMinutes: Number(sleepMatch[1]) * 60 + Number(sleepMatch[2]),
            score: scoreMatch ? Number(scoreMatch[1]) : null,
          }
        : null,
      workout: hasWorkout ? { plan: '历史记录', completed: true, completedExercises: [] } : null,
      source: 'legacy',
    })
  }
  return entries
}

async function readStructuredEntries() {
  await mkdir(logDir, { recursive: true })
  let files = []
  try {
    files = await readdir(logDir)
  } catch {
    files = []
  }

  const entries = []
  for (const file of files.filter((name) => /^\d{4}-\d{2}\.md$/.test(name))) {
    const markdown = await readText(path.join(logDir, file))
    entries.push(...extractEntries(markdown))
  }
  return entries
}

async function readAllEntries() {
  const structured = await readStructuredEntries()
  const legacyText = await readText(path.join(dataRoot, '运动健康记录.md'))
  const legacy = parseLegacyRecords(legacyText)
  return [...legacy, ...structured].sort((a, b) => a.date.localeCompare(b.date))
}

function dateOffset(date, days) {
  const value = new Date(`${date}T00:00:00+08:00`)
  value.setDate(value.getDate() + days)
  return value.toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' })
}

function dateDifferenceDays(fromDate, toDate) {
  const from = Date.parse(`${fromDate}T00:00:00+08:00`)
  const to = Date.parse(`${toDate}T00:00:00+08:00`)
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null
  return Math.round((to - from) / (24 * 60 * 60 * 1000))
}

function normalizeRange(value) {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number' && Number.isFinite(value)) return { min: Math.max(0, value), max: Math.max(0, value) }
  if (typeof value === 'string') {
    const matches = value.match(/\d+(?:\.\d+)?/g)?.map(Number) || []
    if (matches.length === 1) return { min: matches[0], max: matches[0] }
    if (matches.length >= 2) return { min: Math.min(matches[0], matches[1]), max: Math.max(matches[0], matches[1]) }
  }
  if (typeof value === 'object') {
    const min = Number(value.min)
    const max = Number(value.max ?? value.min)
    if (Number.isFinite(min) && Number.isFinite(max)) {
      return { min: Math.max(0, Math.min(min, max)), max: Math.max(0, Math.max(min, max)) }
    }
  }
  return null
}

function normalizeFood(food, fallbackId = null) {
  if (!food || typeof food !== 'object') return null
  const name = String(food.name || '').trim()
  if (!name) return null
  const nutrition = food.nutrition || {}
  return {
    id: String(food.id || fallbackId || `food-${Date.now()}`),
    mealType: ['breakfast', 'lunch', 'dinner', 'snack'].includes(food.mealType) ? food.mealType : 'snack',
    name,
    amount: String(food.amount || '').trim(),
    nutrition: {
      caloriesKcal: normalizeRange(nutrition.caloriesKcal),
      proteinG: normalizeRange(nutrition.proteinG),
      carbsG: normalizeRange(nutrition.carbsG),
      fatG: normalizeRange(nutrition.fatG),
    },
    micronutrients: Array.isArray(food.micronutrients)
      ? food.micronutrients.map(String).map((item) => item.trim()).filter(Boolean)
      : String(food.micronutrients || '').split(/[,，]/).map((item) => item.trim()).filter(Boolean),
    dataKind: food.dataKind === 'exact' ? 'exact' : 'estimated',
    confidence: ['high', 'medium', 'low'].includes(food.confidence) ? food.confidence : 'medium',
    source: String(food.source || 'platform'),
  }
}

function foodsFromEntry(entry) {
  if (Array.isArray(entry?.meals?.foods)) {
    return entry.meals.foods.map((food, index) => normalizeFood(food, `food-${index + 1}`)).filter(Boolean)
  }
  const legacy = []
  for (const mealType of ['lunch', 'dinner']) {
    const name = entry?.meals?.[mealType]
    if (!name) continue
    legacy.push(normalizeFood({
      id: `legacy-${mealType}`,
      mealType,
      name,
      dataKind: 'estimated',
      confidence: 'low',
      source: 'legacy',
    }))
  }
  return legacy
}

function nutritionTotals(foods) {
  const keys = ['caloriesKcal', 'proteinG', 'carbsG', 'fatG']
  const totals = Object.fromEntries(keys.map((key) => [key, { min: 0, max: 0, known: 0 }]))
  let hasEstimate = false

  for (const food of foods) {
    if (food.dataKind !== 'exact') hasEstimate = true
    for (const key of keys) {
      const range = normalizeRange(food.nutrition?.[key])
      if (!range) continue
      totals[key].min += range.min
      totals[key].max += range.max
      totals[key].known += 1
    }
  }
  return { ...totals, hasEstimate }
}

async function readAssessments() {
  let files = []
  try {
    files = await readdir(assessmentDir)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const assessments = []
  for (const file of files.filter((name) => /^\d{4}-\d{2}\.md$/.test(name))) {
    const markdown = await readText(path.join(assessmentDir, file))
    assessments.push(...extractFencedEntries(markdown, 'health-assessment'))
  }
  return assessments.sort((a, b) => String(a.date).localeCompare(String(b.date)))
}

async function readAdjustments() {
  const markdown = await readText(adjustmentFile)
  return extractFencedEntries(markdown, 'health-adjustment', /^#### ([^\n]+)$/gm)
}

function activeAdjustmentsForDate(adjustments, date) {
  return adjustments.filter((item) => {
    if (item.status && item.status !== 'active') return false
    const starts = !item.effectiveFrom || item.effectiveFrom <= date
    const ends = !item.effectiveUntil || item.effectiveUntil >= date
    return starts && ends
  })
}

function dayNameFromDate(date) {
  const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  return names[new Date(`${date}T00:00:00+08:00`).getDay()]
}

function rotatingStrengthTitle(date, dayName) {
  const anchor = Date.parse('2026-06-22T00:00:00Z')
  const current = Date.parse(`${date}T00:00:00Z`)
  const weekIndex = Math.floor((current - anchor) / (7 * 24 * 60 * 60 * 1000))
  const firstPattern = { 周一: 'A', 周三: 'B', 周五: 'A' }
  const base = firstPattern[dayName]
  if (!base) return null
  const plan = Math.abs(weekIndex) % 2 === 0 ? base : base === 'A' ? 'B' : 'A'
  return `全身力量 ${plan}`
}

function planForDate(date) {
  const dayName = dayNameFromDate(date)
  const rotatingTitle = rotatingStrengthTitle(date, dayName)
  const rotatingPlan = rotatingTitle
    ? {
        title: rotatingTitle,
        focus: rotatingTitle.endsWith('A') ? '深蹲、胸、背、臀腿后侧、核心' : '臀腿、肩、背、核心',
      }
    : null
  const plans = {
    周一: rotatingPlan,
    周二: { title: '跳绳或快走', focus: '心肺、日常消耗、力量恢复' },
    周三: rotatingPlan,
    周四: { title: '体态恢复 + 轻松步行', focus: '肩胛、胸椎、髋部' },
    周五: rotatingPlan,
    周六: { title: '游泳；或健腹轮 + 步行/慢跑', focus: '有氧、核心、恢复' },
    周日: { title: '休息或轻松散步', focus: '恢复' },
  }
  return { dayName, ...plans[dayName] }
}

async function readBodyMetrics() {
  const markdown = await readText(path.join(dataRoot, '当前身体数据.md'))
  const metrics = []
  const rows = markdown.matchAll(/^\|\s*([^|\n]+?)\s*\|\s*([^|\n]+?)\s*\|$/gm)
  for (const row of rows) {
    const label = row[1].trim()
    const value = row[2].trim()
    if (label === '指标' || label.includes('---')) continue
    metrics.push({ label, value })
  }
  return metrics
}

async function readMealsForDate(date) {
  const markdown = await readText(path.join(dataRoot, '一周健身餐计划.md'))
  const day = dayNameFromDate(date)
  const meals = {}
  const rows = markdown.matchAll(/^\|\s*(周[一二三四五六日])\s*\|\s*(午餐|晚餐)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|$/gm)
  for (const row of rows) {
    if (row[1] !== day) continue
    meals[row[2] === '午餐' ? 'lunch' : 'dinner'] = {
      meal: row[3].trim(),
      extra: row[4].trim(),
    }
  }
  return meals
}

function durationText(minutes) {
  if (!minutes && minutes !== 0) return null
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return `${hours} 小时 ${rest} 分钟`
}

function mergeDailyEntry(existing, input) {
  const has = (key) => Object.prototype.hasOwnProperty.call(input, key)
  const merged = {
    ...existing,
    ...input,
    date: input.date || existing?.date,
    sleep: has('sleep') ? { ...(existing?.sleep || {}), ...(input.sleep || {}) } : existing?.sleep,
    workout: has('workout') ? { ...(existing?.workout || {}), ...(input.workout || {}) } : existing?.workout,
    bodyMetrics: has('bodyMetrics')
      ? { ...(existing?.bodyMetrics || {}), ...(input.bodyMetrics || {}) }
      : existing?.bodyMetrics,
  }

  if (has('meals')) {
    const existingMeals = existing?.meals || {}
    merged.meals = { ...existingMeals, ...(input.meals || {}) }
    if (!Object.prototype.hasOwnProperty.call(input.meals || {}, 'foods')) {
      merged.meals.foods = foodsFromEntry(existing)
    }
  } else {
    merged.meals = { ...(existing?.meals || {}), foods: foodsFromEntry(existing) }
  }
  merged.meals.foods = (merged.meals.foods || []).map((food, index) => normalizeFood(food, `food-${index + 1}`)).filter(Boolean)
  return merged
}

function formatTotalForSummary(total, unit) {
  if (!total?.known) return null
  const min = Math.round(total.min)
  const max = Math.round(total.max)
  return min === max ? `${min}${unit}` : `${min}–${max}${unit}`
}

function buildEntryMarkdown(input) {
  const completedExercises = input.workout?.completedExercises || input.exercises || []
  const totalExercises = Number(input.workout?.totalExercises || input.totalExercises || completedExercises.length)
  const workoutPlan = input.workout?.plan || input.workout || '未记录'
  const workoutCompleted =
    typeof input.workout?.completed === 'boolean'
      ? input.workout.completed
      : totalExercises > 0 && completedExercises.length >= totalExercises
  const meals = input.meals || {}
  const foods = (meals.foods || []).map((food, index) => normalizeFood(food, `food-${index + 1}`)).filter(Boolean)
  const totals = nutritionTotals(foods)
  const notes = input.notes || ''
  const deviations = input.deviations && typeof input.deviations === 'object' ? input.deviations : null
  const source = input.source || 'platform'

  const human = []
  if (workoutPlan) {
    human.push(`- 训练：${workoutPlan}，完成 ${completedExercises.length}/${totalExercises || completedExercises.length} 个动作。`)
  }
  if (foods.length) {
    const calorieText = formatTotalForSummary(totals.caloriesKcal, 'kcal')
    const proteinText = formatTotalForSummary(totals.proteinG, 'g 蛋白质')
    human.push(`- 饮食：已记录 ${foods.length} 项${calorieText ? `，${totals.hasEstimate ? '估算 ' : ''}${calorieText}` : ''}${proteinText ? `，${proteinText}` : ''}。`)
  } else {
    human.push(`- 饮食：午餐${meals.lunch ? '已完成' : '未记录'}，晚餐${meals.dinner ? '已完成' : '未记录'}。`)
  }
  if (Number(input.steps)) human.push(`- 步数：${Number(input.steps)} 步。`)
  if (input.sleep?.durationMinutes) {
    const score = input.sleep.score ? `，评分 ${input.sleep.score}/100` : ''
    human.push(`- 睡眠：${durationText(Number(input.sleep.durationMinutes))}${score}。`)
  }
  if (notes) human.push(`- 备注：${notes}`)
  if (deviations?.missedWorkout || deviations?.indulgentMeal || deviations?.note) {
    const labels = [
      deviations.missedWorkout ? '训练未按计划完成' : null,
      deviations.indulgentMeal ? '出现计划外饮食' : null,
      deviations.note || null,
    ].filter(Boolean)
    human.push(`- 偏差：${labels.join('；')}。`)
  }

  const yaml = [
    `date: ${input.date}`,
    `steps: ${Number(input.steps) || 'null'}`,
    'sleep:',
    `  durationMinutes: ${Number(input.sleep?.durationMinutes) || 'null'}`,
    `  score: ${Number(input.sleep?.score) || 'null'}`,
    'workout:',
    `  plan: ${formatScalar(workoutPlan)}`,
    `  completed: ${workoutCompleted}`,
    `  totalExercises: ${totalExercises || 0}`,
    '  completedExercises:',
    ...completedExercises.map((name) => `    - ${formatScalar(name)}`),
    'meals:',
    `  lunch: ${formatScalar(meals.lunch)}`,
    `  dinner: ${formatScalar(meals.dinner)}`,
    `  foods: ${formatScalar(foods)}`,
    'bodyMetrics:',
    `  weight: ${formatScalar(input.bodyMetrics?.weight)}`,
    `  waist: ${formatScalar(input.bodyMetrics?.waist)}`,
    `deviations: ${formatScalar(deviations)}`,
    `notes: ${formatScalar(notes)}`,
    `source: ${formatScalar(source)}`,
  ]

  return `#### ${input.date}

${human.join('\n')}

\`\`\`health-log
${yaml.join('\n')}
\`\`\`
`
}

function upsertDayBlock(markdown, date, dayBlock) {
  const heading = `#### ${date}`
  const start = markdown.indexOf(heading)
  if (start === -1) {
    return `${markdown.trimEnd()}

${dayBlock.trimEnd()}
`
  }

  const afterHeading = start + heading.length
  const rest = markdown.slice(afterHeading)
  const next = rest.match(/\n#### \d{4}-\d{2}-\d{2}\b/)
  const end = next ? afterHeading + next.index + 1 : markdown.length
  return `${markdown.slice(0, start).trimEnd()}

${dayBlock.trimEnd()}

${markdown.slice(end).trimStart()}`.trimEnd() + '\n'
}

async function getToday(date) {
  const monthFile = getMonthFile(date)
  const markdown = await readText(monthFile)
  const entry = extractEntries(markdown).find((item) => item.date === date) || null
  const [allEntries, assessments, adjustments] = await Promise.all([
    readAllEntries(),
    readAssessments(),
    readAdjustments(),
  ])
  const latestAssessment = [...assessments].reverse().find((item) => item.date <= date) || null
  const assessmentAgeDays = latestAssessment ? dateDifferenceDays(latestAssessment.date, date) : null
  const recentStart = dateOffset(date, -7)
  const recentEntries = allEntries.filter((item) => item.date >= recentStart && item.date < date)
  const yesterdayEntry = allEntries.find((item) => item.date === dateOffset(date, -1)) || null
  return {
    date,
    entry: entry ? { ...entry, meals: { ...(entry.meals || {}), foods: foodsFromEntry(entry) } } : null,
    logPath: monthFile,
    plan: planForDate(date),
    meals: await readMealsForDate(date),
    bodyMetrics: await readBodyMetrics(),
    assessment: latestAssessment,
    assessmentAgeDays,
    assessmentStale: assessmentAgeDays === null || assessmentAgeDays > 0,
    activeAdjustments: activeAdjustmentsForDate(adjustments, date),
    yesterdayEntry,
    recentEntryCount: recentEntries.length,
  }
}

function buildProgress(entries) {
  const byDate = new Map()
  for (const entry of entries) {
    byDate.set(entry.date, { ...(byDate.get(entry.date) || {}), ...entry })
  }
  const unique = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
  const workoutDays = unique.filter((entry) => entry.workout?.completed || entry.workout?.completedExercises?.length).length
  const latestStepsEntry = [...unique].reverse().find((entry) => Number(entry.steps))
  const latestSleepEntry = [...unique].reverse().find((entry) => entry.sleep?.durationMinutes)
  const stepEntries = unique.filter((entry) => Number(entry.steps)).slice(-6)
  const stepTrend = [
    ...stepEntries.map((entry) => ({
      label: `${Number(entry.date.slice(5, 7))}/${Number(entry.date.slice(8, 10))}`,
      value: Number(entry.steps),
    })),
    { label: '目标', value: 8000 },
  ]

  const weeks = [
    { week: '第 1 周', label: '熟悉动作', done: Math.min(workoutDays, 3), total: 3 },
    { week: '第 2 周', label: '做到次数上限', done: Math.max(0, Math.min(workoutDays - 3, 3)), total: 3 },
    { week: '第 3 周', label: '放慢动作速度', done: Math.max(0, Math.min(workoutDays - 6, 3)), total: 3 },
    { week: '第 4 周', label: '增加训练容量', done: Math.max(0, Math.min(workoutDays - 9, 3)), total: 3 },
  ]

  const recentDate = unique.at(-1)?.date || getShanghaiDate()
  const recentStart = dateOffset(recentDate, -6)
  const recent = unique.filter((entry) => entry.date >= recentStart && entry.date <= recentDate)
  const nutritionDays = recent
    .map((entry) => ({ date: entry.date, foods: foodsFromEntry(entry) }))
    .filter((day) => day.foods.length)
    .map((day) => ({ ...day, totals: nutritionTotals(day.foods) }))
  const aggregateKeys = ['caloriesKcal', 'proteinG', 'carbsG', 'fatG']
  const nutritionAverage = Object.fromEntries(aggregateKeys.map((key) => {
    const knownDays = nutritionDays.filter((day) => day.totals[key].known)
    if (!knownDays.length) return [key, null]
    return [key, {
      min: Math.round(knownDays.reduce((sum, day) => sum + day.totals[key].min, 0) / knownDays.length),
      max: Math.round(knownDays.reduce((sum, day) => sum + day.totals[key].max, 0) / knownDays.length),
      days: knownDays.length,
    }]
  }))

  return {
    entries: unique,
    stepTrend,
    weeks,
    nutrition: {
      recordedDays: nutritionDays.length,
      windowDays: 7,
      average: nutritionAverage,
      days: nutritionDays,
    },
    summary: {
      workoutDays,
      phaseWorkoutTarget: 12,
      latestSteps: latestStepsEntry?.steps || null,
      latestSleep: latestSleepEntry?.sleep || null,
      structuredEntryCount: entries.filter((entry) => entry.source !== 'legacy').length,
    },
  }
}

async function getProgress() {
  const [entries, assessments, adjustments, bodyMetrics] = await Promise.all([
    readAllEntries(),
    readAssessments(),
    readAdjustments(),
    readBodyMetrics(),
  ])
  const latestAssessment = assessments.at(-1) || null
  const assessmentAgeDays = latestAssessment ? dateDifferenceDays(latestAssessment.date, getShanghaiDate()) : null
  return {
    ...buildProgress(entries),
    assessments,
    latestAssessment,
    latestAssessmentAgeDays: assessmentAgeDays,
    latestAssessmentStale: assessmentAgeDays === null || assessmentAgeDays > 1,
    adjustments,
    bodyMetrics,
    goal: {
      baselineDate: '2026-05-31',
      checkpointDate: '2026-08-31',
      waistStartCm: 85,
      waistTargetCm: [82, 84],
      weightTargetKg: [69.5, 71.5],
      proteinTargetG: [114, 142],
    },
  }
}

async function handlePostDailyEntry(req, res) {
  let raw = ''
  for await (const chunk of req) raw += chunk
  const input = JSON.parse(raw || '{}')
  const date = input.date || getShanghaiDate()
  if (!isIsoDate(date)) {
    sendJson(res, 400, { error: 'date must be YYYY-MM-DD' })
    return
  }

  const monthFile = await ensureMonthFile(date)
  const current = await readText(monthFile)
  const existing = extractEntries(current).find((entry) => entry.date === date) || { date }
  const merged = mergeDailyEntry(existing, { ...input, date })
  const nextBlock = buildEntryMarkdown(merged)
  const nextMarkdown = upsertDayBlock(current, date, nextBlock)
  const backupPath = await backupExistingFile(monthFile)
  await atomicWriteText(monthFile, nextMarkdown)
  await logEvent('info', 'upserted daily entry', `${date} ${monthFile}${backupPath ? ` backup=${backupPath}` : ''}`)
  sendJson(res, 200, { ok: true, today: await getToday(date), progress: await getProgress() })
}

async function handleMealEntry(req, res) {
  let raw = ''
  for await (const chunk of req) raw += chunk
  const input = JSON.parse(raw || '{}')
  const date = input.date || getShanghaiDate()
  if (!isIsoDate(date)) {
    sendJson(res, 400, { error: 'date must be YYYY-MM-DD' })
    return
  }

  const monthFile = await ensureMonthFile(date)
  const current = await readText(monthFile)
  const existing = extractEntries(current).find((entry) => entry.date === date) || { date }
  const foods = foodsFromEntry(existing)
  let nextFoods

  if (input.action === 'delete') {
    nextFoods = foods.filter((food) => food.id !== input.id)
  } else {
    const normalized = normalizeFood(input.food, input.food?.id || `food-${Date.now()}`)
    if (!normalized) {
      sendJson(res, 400, { error: 'food.name is required' })
      return
    }
    const index = foods.findIndex((food) => food.id === normalized.id)
    nextFoods = [...foods]
    if (index === -1) nextFoods.push(normalized)
    else nextFoods[index] = normalized
  }

  const merged = mergeDailyEntry(existing, { date, meals: { ...(existing.meals || {}), foods: nextFoods } })
  const nextMarkdown = upsertDayBlock(current, date, buildEntryMarkdown(merged))
  const backupPath = await backupExistingFile(monthFile)
  await atomicWriteText(monthFile, nextMarkdown)
  await logEvent('info', 'updated meal entry', `${date} ${monthFile}${backupPath ? ` backup=${backupPath}` : ''}`)
  sendJson(res, 200, { ok: true, today: await getToday(date), progress: await getProgress() })
}

async function handleAppleHealthPreview(req, res) {
  const buffer = await readRequestBuffer(req)
  const xml = await getAppleHealthXml(buffer, req.headers['x-upload-filename'])
  const records = parseAppleHealthXml(xml)
  if (!records.length) {
    sendJson(res, 422, { error: '没有识别到步数或睡眠记录。请确认文件来自健康 App 的“导出所有健康数据”。' })
    return
  }
  const recentRecords = records.slice(-90)
  sendJson(res, 200, {
    ok: true,
    records: recentRecords,
    totalRecords: records.length,
    omittedRecords: Math.max(0, records.length - recentRecords.length),
    dateRange: { start: records[0].date, end: records.at(-1).date },
  })
}

async function handleAppleHealthImport(req, res) {
  let raw = ''
  for await (const chunk of req) raw += chunk
  const input = JSON.parse(raw || '{}')
  const records = Array.isArray(input.records) ? input.records : []
  if (!records.length || records.length > 90) {
    sendJson(res, 400, { error: '请先预览导入数据，单次最多写入最近 90 天。' })
    return
  }

  const importedDates = []
  for (const rawRecord of records) {
    const date = rawRecord?.date
    if (!isIsoDate(date)) continue
    const steps = Number(rawRecord.steps)
    const sleepMinutes = Number(rawRecord.sleepMinutes)
    if ((!Number.isFinite(steps) || steps <= 0) && (!Number.isFinite(sleepMinutes) || sleepMinutes <= 0)) continue

    const monthFile = await ensureMonthFile(date)
    const current = await readText(monthFile)
    const existing = extractEntries(current).find((entry) => entry.date === date) || { date }
    const merged = mergeDailyEntry(existing, {
      date,
      ...(Number.isFinite(steps) && steps > 0 ? { steps: Math.round(steps) } : {}),
      ...(Number.isFinite(sleepMinutes) && sleepMinutes > 0
        ? { sleep: { ...(existing.sleep || {}), durationMinutes: Math.min(Math.round(sleepMinutes), 24 * 60) } }
        : {}),
      source: 'apple-health-import',
    })
    const nextMarkdown = upsertDayBlock(current, date, buildEntryMarkdown(merged))
    await backupExistingFile(monthFile)
    await atomicWriteText(monthFile, nextMarkdown)
    importedDates.push(date)
  }

  if (!importedDates.length) {
    sendJson(res, 400, { error: '没有可写入的有效步数或睡眠数据。' })
    return
  }
  await logEvent('info', 'imported apple health summary', `${importedDates.length} days ${importedDates[0]}..${importedDates.at(-1)}`)
  sendJson(res, 200, {
    ok: true,
    importedDays: importedDates.length,
    dateRange: { start: importedDates[0], end: importedDates.at(-1) },
    today: await getToday(getShanghaiDate()),
    progress: await getProgress(),
  })
}

async function serveStatic(req, res) {
  const distRoot = path.join(projectRoot, 'dist')
  let pathname = decodeURIComponent(new URL(req.url, `http://${req.headers.host}`).pathname)
  if (pathname === '/') pathname = '/index.html'
  const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '')
  let filePath = path.join(distRoot, safePath)

  try {
    const fileStat = await stat(filePath)
    if (fileStat.isDirectory()) filePath = path.join(filePath, 'index.html')
    const body = await readFile(filePath)
    const ext = path.extname(filePath)
    const cacheControl = ext === '.html' ? 'no-store' : 'public, max-age=31536000, immutable'
    res.writeHead(200, {
      'Content-Type': mimeTypes[ext] || 'application/octet-stream',
      'Cache-Control': cacheControl,
    })
    res.end(body)
  } catch {
    const index = await readText(path.join(distRoot, 'index.html'), null)
    if (index === null) {
      sendJson(res, 404, { error: 'Run npm run build or use the Vite dev server.' })
      return
    }
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    res.end(index)
  }
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') {
      sendJson(res, 204, {})
      return
    }

    const url = new URL(req.url, `http://${req.headers.host}`)
    if (req.method === 'GET' && url.pathname === '/api/today') {
      const date = url.searchParams.get('date') || getShanghaiDate()
      if (!isIsoDate(date)) {
        sendJson(res, 400, { error: 'date must be YYYY-MM-DD' })
        return
      }
      sendJson(res, 200, await getToday(date))
      return
    }

    if (req.method === 'GET' && url.pathname === '/api/progress') {
      sendJson(res, 200, await getProgress())
      return
    }

    if (req.method === 'POST' && url.pathname === '/api/daily-entry') {
      await handlePostDailyEntry(req, res)
      return
    }

    if (req.method === 'POST' && url.pathname === '/api/meal-entry') {
      await handleMealEntry(req, res)
      return
    }

    if (req.method === 'POST' && url.pathname === '/api/apple-health/preview') {
      await handleAppleHealthPreview(req, res)
      return
    }

    if (req.method === 'POST' && url.pathname === '/api/apple-health/import') {
      await handleAppleHealthImport(req, res)
      return
    }

    if (url.pathname.startsWith('/api/')) {
      sendJson(res, 404, { error: 'API route not found' })
      return
    }

    await serveStatic(req, res)
  } catch (error) {
    await logEvent('error', 'request failed', `${req.method} ${req.url} ${error.stack || error.message}`)
    sendJson(res, 500, { error: error.message })
  }
})

server.listen(port, '127.0.0.1', () => {
  console.log(`Health platform service: http://127.0.0.1:${port}`)
  console.log(`Data root: ${dataRoot}`)
})
