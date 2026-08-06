const DB_NAME = 'health-platform-local-folder'
const STORE_NAME = 'handles'
const HANDLE_KEY = 'health-data-root'

function openHandleDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function storedHandle(action, value) {
  const db = await openHandleDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, action === 'get' ? 'readonly' : 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    const request = action === 'get'
      ? store.get(HANDLE_KEY)
      : action === 'set'
        ? store.put(value, HANDLE_KEY)
        : store.delete(HANDLE_KEY)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    transaction.oncomplete = () => db.close()
  })
}

export function supportsLocalFolder() {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window && 'indexedDB' in window
}

async function hasExpectedFiles(handle) {
  try {
    await handle.getFileHandle('一周训练计划.md')
    await handle.getFileHandle('一周健身餐计划.md')
    return true
  } catch {
    return false
  }
}

export async function connectHealthFolder() {
  if (!supportsLocalFolder()) throw new Error('当前浏览器不支持文件夹连接，请使用最新版 Chrome 或 Edge。')
  const handle = await window.showDirectoryPicker({ id: HANDLE_KEY, mode: 'readwrite' })
  if (!await hasExpectedFiles(handle)) throw new Error('请选择包含“一周训练计划.md”的运动健康文件夹。')
  const permission = await handle.requestPermission({ mode: 'readwrite' })
  if (permission !== 'granted') throw new Error('需要读写权限才能保存训练和饮食记录。')
  await storedHandle('set', handle)
  return handle
}

export async function restoreHealthFolder() {
  if (!supportsLocalFolder()) return null
  const handle = await storedHandle('get')
  if (!handle || !await hasExpectedFiles(handle)) return null
  const permission = await handle.queryPermission({ mode: 'readwrite' })
  return permission === 'granted' ? handle : null
}

export async function disconnectHealthFolder() {
  if (supportsLocalFolder()) await storedHandle('delete')
}

async function getDirectory(root, names, create = false) {
  let directory = root
  for (const name of names) directory = await directory.getDirectoryHandle(name, { create })
  return directory
}

async function readText(root, path, fallback = '') {
  try {
    const names = path.split('/')
    const fileName = names.pop()
    const directory = await getDirectory(root, names)
    const handle = await directory.getFileHandle(fileName)
    return await (await handle.getFile()).text()
  } catch (error) {
    if (error.name === 'NotFoundError') return fallback
    throw error
  }
}

async function readFileState(root, path, fallback = '') {
  try {
    const names = path.split('/')
    const fileName = names.pop()
    const directory = await getDirectory(root, names)
    const handle = await directory.getFileHandle(fileName)
    const file = await handle.getFile()
    return { text: await file.text(), lastModified: file.lastModified }
  } catch (error) {
    if (error.name === 'NotFoundError') return { text: fallback, lastModified: null }
    throw error
  }
}

async function writeText(root, path, content) {
  const names = path.split('/')
  const fileName = names.pop()
  const directory = await getDirectory(root, names, true)
  const handle = await directory.getFileHandle(fileName, { create: true })
  const writable = await handle.createWritable()
  await writable.write(content)
  await writable.close()
}

async function listMarkdown(root, directoryName) {
  try {
    const directory = await getDirectory(root, [directoryName])
    const names = []
    for await (const [name, handle] of directory.entries()) {
      if (handle.kind === 'file' && /^\d{4}-\d{2}\.md$/.test(name)) names.push(name)
    }
    return names.sort()
  } catch (error) {
    if (error.name === 'NotFoundError') return []
    throw error
  }
}

function coerceScalar(value) {
  const text = value.trim()
  if (text === 'null') return null
  if (text === 'true') return true
  if (text === 'false') return false
  if (text === '[]') return []
  if (text === '{}') return {}
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text)
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith('[') && text.endsWith(']')) || (text.startsWith('{') && text.endsWith('}'))) {
    try { return JSON.parse(text) } catch { return text.slice(1, -1) }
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
      if (section && arrayKey) entry[section][arrayKey].push(coerceScalar(line.slice(2)))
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
    } else if (section && indent >= 2) {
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
  let match
  const pattern = new RegExp(headingPattern.source, headingPattern.flags)
  while ((match = pattern.exec(markdown))) headings.push({ key: match[1], start: match.index })
  for (let index = 0; index < headings.length; index += 1) {
    const current = headings[index]
    const block = markdown.slice(current.start, headings[index + 1]?.start || markdown.length)
    const fenced = block.match(new RegExp(`\`\`\`${fenceName}\\n([\\s\\S]*?)\\n\`\`\``))
    if (!fenced) continue
    const parsed = parseHealthLog(fenced[1])
    entries.push({ ...parsed, date: parsed.date || current.key, id: parsed.id || current.key })
  }
  return entries
}

function parseLegacyRecords(markdown) {
  const entries = []
  const headings = []
  let match
  const pattern = /^#### ([^\n]+)$/gm
  while ((match = pattern.exec(markdown))) headings.push({ heading: match[1], start: match.index })
  for (let index = 0; index < headings.length; index += 1) {
    const current = headings[index]
    const date = current.heading.match(/(\d{4}-\d{2}-\d{2})/)?.[1]
    if (!date) continue
    const body = markdown.slice(current.start, headings[index + 1]?.start || markdown.length)
    const steps = body.match(/步数：(?:日均约\s*)?(\d+)/)
    const sleep = body.match(/睡眠时长：(\d+)\s*小时\s*(\d+)\s*分钟/)
    const score = body.match(/睡眠评分：(\d+)\s*分/)
    const hasWorkout = /跳绳|训练|运动情况：/.test(body) && !/没有好好运动/.test(body)
    entries.push({
      date,
      steps: steps ? Number(steps[1]) : null,
      sleep: sleep ? { durationMinutes: Number(sleep[1]) * 60 + Number(sleep[2]), score: score ? Number(score[1]) : null } : null,
      workout: hasWorkout ? { plan: '历史记录', completed: true, completedExercises: [] } : null,
      source: 'legacy',
    })
  }
  return entries
}

function normalizeRange(value) {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number' && Number.isFinite(value)) return { min: Math.max(0, value), max: Math.max(0, value) }
  if (typeof value === 'string') {
    const values = value.match(/\d+(?:\.\d+)?/g)?.map(Number) || []
    if (values.length === 1) return { min: values[0], max: values[0] }
    if (values.length >= 2) return { min: Math.min(values[0], values[1]), max: Math.max(values[0], values[1]) }
  }
  if (typeof value === 'object') {
    const min = Number(value.min)
    const max = Number(value.max ?? value.min)
    if (Number.isFinite(min) && Number.isFinite(max)) return { min: Math.max(0, Math.min(min, max)), max: Math.max(0, Math.max(min, max)) }
  }
  return null
}

function normalizeFood(food, fallbackId = null) {
  if (!food || typeof food !== 'object' || !String(food.name || '').trim()) return null
  const nutrition = food.nutrition || {}
  return {
    id: String(food.id || fallbackId || `food-${Date.now()}`),
    mealType: ['breakfast', 'lunch', 'dinner', 'snack'].includes(food.mealType) ? food.mealType : 'snack',
    name: String(food.name).trim(),
    amount: String(food.amount || '').trim(),
    nutrition: {
      caloriesKcal: normalizeRange(nutrition.caloriesKcal),
      proteinG: normalizeRange(nutrition.proteinG),
      carbsG: normalizeRange(nutrition.carbsG),
      fatG: normalizeRange(nutrition.fatG),
    },
    micronutrients: Array.isArray(food.micronutrients) ? food.micronutrients : String(food.micronutrients || '').split(/[,，]/).map((item) => item.trim()).filter(Boolean),
    dataKind: food.dataKind === 'exact' ? 'exact' : 'estimated',
    confidence: ['high', 'medium', 'low'].includes(food.confidence) ? food.confidence : 'medium',
    source: String(food.source || 'browser-folder'),
  }
}

function foodsFromEntry(entry) {
  if (Array.isArray(entry?.meals?.foods)) return entry.meals.foods.map((food, index) => normalizeFood(food, `food-${index + 1}`)).filter(Boolean)
  return ['lunch', 'dinner'].flatMap((mealType) => entry?.meals?.[mealType]
    ? [normalizeFood({ id: `legacy-${mealType}`, mealType, name: entry.meals[mealType], dataKind: 'estimated', confidence: 'low', source: 'legacy' })]
    : [])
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

function mergeDailyEntry(existing, input) {
  const has = (key) => Object.prototype.hasOwnProperty.call(input, key)
  const merged = {
    ...existing,
    ...input,
    date: input.date || existing?.date,
    sleep: has('sleep') ? { ...(existing?.sleep || {}), ...(input.sleep || {}) } : existing?.sleep,
    workout: has('workout') ? { ...(existing?.workout || {}), ...(input.workout || {}) } : existing?.workout,
    bodyMetrics: has('bodyMetrics') ? { ...(existing?.bodyMetrics || {}), ...(input.bodyMetrics || {}) } : existing?.bodyMetrics,
  }
  if (has('meals')) {
    merged.meals = { ...(existing?.meals || {}), ...(input.meals || {}) }
    if (!Object.prototype.hasOwnProperty.call(input.meals || {}, 'foods')) merged.meals.foods = foodsFromEntry(existing)
  } else merged.meals = { ...(existing?.meals || {}), foods: foodsFromEntry(existing) }
  merged.meals.foods = (merged.meals.foods || []).map((food, index) => normalizeFood(food, `food-${index + 1}`)).filter(Boolean)
  return merged
}

function durationText(minutes) {
  return `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分钟`
}

function formatTotal(total, unit) {
  if (!total?.known) return null
  const min = Math.round(total.min)
  const max = Math.round(total.max)
  return min === max ? `${min}${unit}` : `${min}–${max}${unit}`
}

function buildEntryMarkdown(input) {
  const completed = input.workout?.completedExercises || input.exercises || []
  const total = Number(input.workout?.totalExercises || input.totalExercises || completed.length)
  const plan = input.workout?.plan || input.workout || '未记录'
  const workoutCompleted = typeof input.workout?.completed === 'boolean' ? input.workout.completed : total > 0 && completed.length >= total
  const meals = input.meals || {}
  const foods = (meals.foods || []).map((food, index) => normalizeFood(food, `food-${index + 1}`)).filter(Boolean)
  const totals = nutritionTotals(foods)
  const deviations = input.deviations && typeof input.deviations === 'object' ? input.deviations : null
  const human = [`- 训练：${plan}，完成 ${completed.length}/${total || completed.length} 个动作。`]
  if (foods.length) {
    const calories = formatTotal(totals.caloriesKcal, 'kcal')
    const protein = formatTotal(totals.proteinG, 'g 蛋白质')
    human.push(`- 饮食：已记录 ${foods.length} 项${calories ? `，${totals.hasEstimate ? '估算 ' : ''}${calories}` : ''}${protein ? `，${protein}` : ''}。`)
  } else human.push(`- 饮食：午餐${meals.lunch ? '已完成' : '未记录'}，晚餐${meals.dinner ? '已完成' : '未记录'}。`)
  if (Number(input.steps)) human.push(`- 步数：${Number(input.steps)} 步。`)
  if (input.sleep?.durationMinutes) human.push(`- 睡眠：${durationText(Number(input.sleep.durationMinutes))}${input.sleep.score ? `，评分 ${input.sleep.score}/100` : ''}。`)
  if (input.notes) human.push(`- 备注：${input.notes}`)
  if (deviations?.missedWorkout || deviations?.indulgentMeal || deviations?.note) {
    human.push(`- 偏差：${[deviations.missedWorkout ? '训练未按计划完成' : null, deviations.indulgentMeal ? '出现计划外饮食' : null, deviations.note].filter(Boolean).join('；')}。`)
  }
  const yaml = [
    `date: ${input.date}`,
    `steps: ${Number(input.steps) || 'null'}`,
    'sleep:',
    `  durationMinutes: ${Number(input.sleep?.durationMinutes) || 'null'}`,
    `  score: ${Number(input.sleep?.score) || 'null'}`,
    'workout:',
    `  plan: ${formatScalar(plan)}`,
    `  completed: ${workoutCompleted}`,
    `  totalExercises: ${total || 0}`,
    '  completedExercises:',
    ...completed.map((name) => `    - ${formatScalar(name)}`),
    'meals:',
    `  lunch: ${formatScalar(meals.lunch)}`,
    `  dinner: ${formatScalar(meals.dinner)}`,
    `  foods: ${formatScalar(foods)}`,
    'bodyMetrics:',
    `  weight: ${formatScalar(input.bodyMetrics?.weight)}`,
    `  waist: ${formatScalar(input.bodyMetrics?.waist)}`,
    `deviations: ${formatScalar(deviations)}`,
    `notes: ${formatScalar(input.notes || '')}`,
    `source: ${formatScalar(input.source || 'browser-folder')}`,
  ]
  return `#### ${input.date}\n\n${human.join('\n')}\n\n\`\`\`health-log\n${yaml.join('\n')}\n\`\`\`\n`
}

function upsertDayBlock(markdown, date, dayBlock) {
  const heading = `#### ${date}`
  const start = markdown.indexOf(heading)
  if (start === -1) return `${markdown.trimEnd()}\n\n${dayBlock.trimEnd()}\n`
  const afterHeading = start + heading.length
  const next = markdown.slice(afterHeading).match(/\n#### \d{4}-\d{2}-\d{2}\b/)
  const end = next ? afterHeading + next.index + 1 : markdown.length
  return `${markdown.slice(0, start).trimEnd()}\n\n${dayBlock.trimEnd()}\n\n${markdown.slice(end).trimStart()}`.trimEnd() + '\n'
}

function dateOffset(date, days) {
  const value = new Date(`${date}T00:00:00+08:00`)
  value.setDate(value.getDate() + days)
  return value.toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' })
}

function dateDifferenceDays(fromDate, toDate) {
  return Math.round((Date.parse(`${toDate}T00:00:00+08:00`) - Date.parse(`${fromDate}T00:00:00+08:00`)) / 86400000)
}

async function readAllEntries(root) {
  const entries = parseLegacyRecords(await readText(root, '运动健康记录.md'))
  for (const file of await listMarkdown(root, '运动健康日志')) {
    entries.push(...extractFencedEntries(await readText(root, `运动健康日志/${file}`), 'health-log'))
  }
  return entries.sort((a, b) => a.date.localeCompare(b.date))
}

async function readFencedDirectory(root, directory, fence) {
  const entries = []
  for (const file of await listMarkdown(root, directory)) entries.push(...extractFencedEntries(await readText(root, `${directory}/${file}`), fence))
  return entries.sort((a, b) => String(a.date).localeCompare(String(b.date)))
}

async function readAdjustments(root) {
  return extractFencedEntries(await readText(root, '运动健康调整.md'), 'health-adjustment', /^#### ([^\n]+)$/gm)
}

function activeAdjustmentsForDate(adjustments, date) {
  return adjustments.filter((item) => (!item.status || item.status === 'active') && (!item.effectiveFrom || item.effectiveFrom <= date) && (!item.effectiveUntil || item.effectiveUntil >= date))
}

async function readMealsForDate(root, date) {
  const markdown = await readText(root, '一周健身餐计划.md')
  const day = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(`${date}T00:00:00+08:00`).getDay()]
  const meals = {}
  for (const row of markdown.matchAll(/^\|\s*(周[一二三四五六日])\s*\|\s*(午餐|晚餐)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|$/gm)) {
    if (row[1] === day) meals[row[2] === '午餐' ? 'lunch' : 'dinner'] = { meal: row[3].trim(), extra: row[4].trim() }
  }
  return meals
}

async function readBodyMetrics(root) {
  const metrics = []
  for (const row of (await readText(root, '当前身体数据.md')).matchAll(/^\|\s*([^|\n]+?)\s*\|\s*([^|\n]+?)\s*\|$/gm)) {
    if (row[1].trim() !== '指标' && !row[1].includes('---')) metrics.push({ label: row[1].trim(), value: row[2].trim() })
  }
  return metrics
}

function buildProgress(entries) {
  const byDate = new Map()
  for (const entry of entries) byDate.set(entry.date, { ...(byDate.get(entry.date) || {}), ...entry })
  const unique = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
  const workoutDays = unique.filter((entry) => entry.workout?.completed || entry.workout?.completedExercises?.length).length
  const latestSteps = [...unique].reverse().find((entry) => Number(entry.steps))
  const latestSleep = [...unique].reverse().find((entry) => entry.sleep?.durationMinutes)
  const stepTrend = unique.filter((entry) => Number(entry.steps)).slice(-6).map((entry) => ({ label: `${Number(entry.date.slice(5, 7))}/${Number(entry.date.slice(8, 10))}`, value: Number(entry.steps) }))
  stepTrend.push({ label: '目标', value: 8000 })
  const weeks = [
    { week: '第 1 周', label: '熟悉动作', done: Math.min(workoutDays, 3), total: 3 },
    { week: '第 2 周', label: '做到次数上限', done: Math.max(0, Math.min(workoutDays - 3, 3)), total: 3 },
    { week: '第 3 周', label: '放慢动作速度', done: Math.max(0, Math.min(workoutDays - 6, 3)), total: 3 },
    { week: '第 4 周', label: '增加训练容量', done: Math.max(0, Math.min(workoutDays - 9, 3)), total: 3 },
  ]
  const recentDate = unique.at(-1)?.date || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' })
  const recent = unique.filter((entry) => entry.date >= dateOffset(recentDate, -6) && entry.date <= recentDate)
  const nutritionDays = recent.map((entry) => ({ date: entry.date, foods: foodsFromEntry(entry) })).filter((day) => day.foods.length).map((day) => ({ ...day, totals: nutritionTotals(day.foods) }))
  const average = Object.fromEntries(['caloriesKcal', 'proteinG', 'carbsG', 'fatG'].map((key) => {
    const known = nutritionDays.filter((day) => day.totals[key].known)
    return [key, known.length ? { min: Math.round(known.reduce((sum, day) => sum + day.totals[key].min, 0) / known.length), max: Math.round(known.reduce((sum, day) => sum + day.totals[key].max, 0) / known.length), days: known.length } : null]
  }))
  return { entries: unique, stepTrend, weeks, nutrition: { recordedDays: nutritionDays.length, windowDays: 7, average, days: nutritionDays }, summary: { workoutDays, phaseWorkoutTarget: 12, latestSteps: latestSteps?.steps || null, latestSleep: latestSleep?.sleep || null, structuredEntryCount: entries.filter((entry) => entry.source !== 'legacy').length } }
}

export async function getFolderToday(root, date) {
  const [entries, assessments, adjustments] = await Promise.all([readAllEntries(root), readFencedDirectory(root, '运动健康评估', 'health-assessment'), readAdjustments(root)])
  const entry = [...entries].reverse().find((item) => item.date === date) || null
  const assessment = [...assessments].reverse().find((item) => item.date <= date) || null
  const assessmentAgeDays = assessment ? dateDifferenceDays(assessment.date, date) : null
  return {
    date,
    entry: entry ? { ...entry, meals: { ...(entry.meals || {}), foods: foodsFromEntry(entry) } } : null,
    logPath: `运动健康日志/${date.slice(0, 7)}.md`,
    meals: await readMealsForDate(root, date),
    bodyMetrics: await readBodyMetrics(root),
    assessment,
    assessmentAgeDays,
    assessmentStale: assessmentAgeDays === null || assessmentAgeDays > 0,
    activeAdjustments: activeAdjustmentsForDate(adjustments, date),
    yesterdayEntry: [...entries].reverse().find((item) => item.date === dateOffset(date, -1)) || null,
    recentEntryCount: entries.filter((item) => item.date >= dateOffset(date, -7) && item.date < date).length,
  }
}

export async function getFolderProgress(root) {
  const [entries, assessments, adjustments, bodyMetrics] = await Promise.all([readAllEntries(root), readFencedDirectory(root, '运动健康评估', 'health-assessment'), readAdjustments(root), readBodyMetrics(root)])
  const latestAssessment = assessments.at(-1) || null
  const age = latestAssessment ? dateDifferenceDays(latestAssessment.date, new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' })) : null
  return {
    ...buildProgress(entries), assessments, latestAssessment, latestAssessmentAgeDays: age, latestAssessmentStale: age === null || age > 1, adjustments, bodyMetrics,
    goal: { baselineDate: '2026-05-31', checkpointDate: '2026-08-31', waistStartCm: 85, waistTargetCm: [82, 84], weightTargetKg: [69.5, 71.5], proteinTargetG: [114, 142] },
  }
}

async function monthMarkdown(root, date) {
  const path = `运动健康日志/${date.slice(0, 7)}.md`
  const initial = `# 运动健康日志 ${date.slice(0, 7)}\n\n## ${date.slice(0, 4)}\n\n### ${Number(date.slice(5, 7))}月\n`
  const state = await readFileState(root, path, initial)
  return { path, markdown: state.text, lastModified: state.lastModified }
}

async function saveMonth(root, path, current, next, expectedLastModified) {
  const latest = await readFileState(root, path, current)
  if (expectedLastModified !== latest.lastModified) {
    throw new Error('日志刚刚在另一台设备发生变化，请等待 iCloud 同步完成后刷新页面再保存。')
  }
  if (current.trim()) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    await writeText(root, `运动健康日志/.backups/${path.split('/').at(-1)}.${stamp}.bak`, current)
  }
  await writeText(root, path, next)
}

export async function saveFolderDailyEntry(root, input) {
  const { path, markdown, lastModified } = await monthMarkdown(root, input.date)
  const existing = extractFencedEntries(markdown, 'health-log').find((entry) => entry.date === input.date) || { date: input.date }
  const merged = mergeDailyEntry(existing, { ...input, source: 'browser-folder' })
  await saveMonth(root, path, markdown, upsertDayBlock(markdown, input.date, buildEntryMarkdown(merged)), lastModified)
  return { ok: true, today: await getFolderToday(root, input.date), progress: await getFolderProgress(root) }
}

export async function saveFolderMealEntry(root, input) {
  const { path, markdown, lastModified } = await monthMarkdown(root, input.date)
  const existing = extractFencedEntries(markdown, 'health-log').find((entry) => entry.date === input.date) || { date: input.date }
  const foods = foodsFromEntry(existing)
  let nextFoods
  if (input.action === 'delete') nextFoods = foods.filter((food) => food.id !== input.id)
  else {
    const normalized = normalizeFood(input.food, input.food?.id || `food-${Date.now()}`)
    if (!normalized) throw new Error('饮食名称不能为空。')
    const index = foods.findIndex((food) => food.id === normalized.id)
    nextFoods = [...foods]
    if (index === -1) nextFoods.push(normalized)
    else nextFoods[index] = normalized
  }
  const merged = mergeDailyEntry(existing, { date: input.date, meals: { ...(existing.meals || {}), foods: nextFoods }, source: 'browser-folder' })
  await saveMonth(root, path, markdown, upsertDayBlock(markdown, input.date, buildEntryMarkdown(merged)), lastModified)
  return { ok: true, today: await getFolderToday(root, input.date), progress: await getFolderProgress(root) }
}

export async function importFolderHealthRecords(root, records, selectedDate) {
  const validRecords = records
    .filter((record) => /^\d{4}-\d{2}-\d{2}$/.test(record?.date || ''))
    .slice(-90)
  if (!validRecords.length) throw new Error('没有可写入的步数或睡眠数据。')

  const byMonth = new Map()
  for (const record of validRecords) {
    const month = record.date.slice(0, 7)
    if (!byMonth.has(month)) byMonth.set(month, [])
    byMonth.get(month).push(record)
  }

  const importedDates = []
  for (const monthRecords of byMonth.values()) {
    const { path, markdown, lastModified } = await monthMarkdown(root, monthRecords[0].date)
    let nextMarkdown = markdown
    for (const record of monthRecords) {
      const steps = Number(record.steps)
      const sleepMinutes = Number(record.sleepMinutes)
      if ((!Number.isFinite(steps) || steps <= 0) && (!Number.isFinite(sleepMinutes) || sleepMinutes <= 0)) continue
      const existing = extractFencedEntries(nextMarkdown, 'health-log').find((entry) => entry.date === record.date) || { date: record.date }
      const merged = mergeDailyEntry(existing, {
        date: record.date,
        ...(Number.isFinite(steps) && steps > 0 ? { steps: Math.round(steps) } : {}),
        ...(Number.isFinite(sleepMinutes) && sleepMinutes > 0 ? { sleep: { durationMinutes: Math.min(Math.round(sleepMinutes), 24 * 60) } } : {}),
        source: 'apple-health-import',
      })
      nextMarkdown = upsertDayBlock(nextMarkdown, record.date, buildEntryMarkdown(merged))
      importedDates.push(record.date)
    }
    if (nextMarkdown !== markdown) await saveMonth(root, path, markdown, nextMarkdown, lastModified)
  }

  if (!importedDates.length) throw new Error('没有可写入的有效步数或睡眠数据。')
  return {
    ok: true,
    importedDays: importedDates.length,
    dateRange: { start: importedDates[0], end: importedDates.at(-1) },
    today: await getFolderToday(root, selectedDate),
    progress: await getFolderProgress(root),
  }
}
