import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  Apple,
  ArrowRight,
  Award,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Dumbbell,
  Edit3,
  Flame,
  FolderOpen,
  HeartPulse,
  Info,
  Leaf,
  LineChart,
  NotebookPen,
  Plus,
  Trash2,
  TrendingUp,
  Upload,
  Utensils,
  X,
} from 'lucide-react'
import './App.css'
import { readAppleHealthFile } from './appleHealthFile.js'
import {
  connectHealthFolder,
  disconnectHealthFolder,
  getFolderProgress,
  getFolderToday,
  importFolderHealthRecords,
  restoreHealthFolder,
  saveFolderDailyEntry,
  saveFolderMealEntry,
  supportsLocalFolder,
} from './localFolderData.js'
import bentRowImg from './assets/exercises/bent-row.jpg'
import catCowImg from './assets/exercises/cat-cow.jpg'
import deadbugImg from './assets/exercises/deadbug.jpg'
import floorPressImg from './assets/exercises/floor-press.jpg'
import gluteBridgeImg from './assets/exercises/glute-bridge.jpg'
import gobletSquatImg from './assets/exercises/goblet-squat.jpg'
import hipFlexorImg from './assets/exercises/hip-flexor.jpg'
import lungeImg from './assets/exercises/lunge.jpg'
import overheadPressImg from './assets/exercises/overhead-press.jpg'
import plankImg from './assets/exercises/plank.jpg'
import romanianDeadliftImg from './assets/exercises/romanian-deadlift.jpg'
import singleArmRowImg from './assets/exercises/single-arm-row.jpg'
import thoracicRotationImg from './assets/exercises/thoracic-rotation.jpg'
import wallAngelImg from './assets/exercises/wall-angel.jpg'
import ytwImg from './assets/exercises/ytw.jpg'

const exerciseImages = {
  'bent-row': bentRowImg,
  'cat-cow': catCowImg,
  'floor-press': floorPressImg,
  'glute-bridge': gluteBridgeImg,
  'goblet-squat': gobletSquatImg,
  'hip-flexor': hipFlexorImg,
  'lunge': lungeImg,
  'overhead-press': overheadPressImg,
  plank: plankImg,
  'romanian-deadlift': romanianDeadliftImg,
  'single-arm-row': singleArmRowImg,
  'thoracic-rotation': thoracicRotationImg,
  'wall-angel': wallAngelImg,
  'wheel-deadbug': deadbugImg,
  ytw: ytwImg,
}

const bodyMetrics = [
  { label: '体重', value: '71kg', note: '正常范围，优先看体成分' },
  { label: '腰围', value: '85cm', note: '阶段关键指标' },
  { label: '放松臂围', value: '25cm', note: '减脂时不要下降' },
  { label: '屈臂围', value: '29cm', note: '先稳住再慢慢涨' },
]

const workoutA = [
  {
    id: 'goblet-squat',
    name: '哑铃杯式深蹲',
    sets: '3 组',
    reps: '12 到 15 次',
    weight: '单只 5kg 或双手抱 5kg',
    target: '腿、臀',
    kind: 'squat',
    cue: '身体保持直立，下放 3 秒，底部停 1 秒。',
    mistake: '不要弓背，也不要膝盖内扣。',
  },
  {
    id: 'floor-press',
    name: '哑铃地板卧推',
    sets: '3 组',
    reps: '10 到 15 次',
    weight: '单只 3 到 5kg，一手一个',
    target: '胸、肩前侧、肱三头肌',
    kind: 'press',
    cue: '上臂触地后稳定推起，手腕保持中立。',
    mistake: '不要耸肩，也不要让哑铃乱晃。',
  },
  {
    id: 'single-arm-row',
    name: '单臂哑铃划船',
    sets: '3 组',
    reps: '每侧 12 到 15 次',
    weight: '单只 5kg',
    target: '背部',
    kind: 'oneRow',
    cue: '拉到顶部停 1 秒，感受背发力。',
    mistake: '不要用转腰甩重量。',
  },
  {
    id: 'romanian-deadlift',
    name: '哑铃罗马尼亚硬拉',
    sets: '3 组',
    reps: '12 到 15 次',
    weight: '一手一个 5kg',
    target: '臀腿后侧',
    kind: 'hinge',
    cue: '髋部向后折叠，背保持平直。',
    mistake: '不要弓背，也不要把动作做成深蹲。',
  },
  {
    id: 'plank',
    name: '平板支撑',
    sets: '3 组',
    reps: '30 到 45 秒',
    weight: '徒手',
    target: '核心',
    kind: 'plank',
    cue: '收紧腹部和臀部，身体成一条线。',
    mistake: '不要塌腰或抬臀过高。',
  },
]

const workoutB = [
  {
    id: 'lunge',
    name: '哑铃弓步蹲',
    sets: '3 组',
    reps: '每侧 10 到 12 次',
    weight: '单只 3 到 5kg，或一手一个 3kg',
    target: '单侧腿部、臀',
    kind: 'lunge',
    cue: '前脚踩稳，身体垂直下沉。',
    mistake: '不要身体前扑或后脚乱借力。',
  },
  {
    id: 'overhead-press',
    name: '哑铃向上推举',
    sets: '3 组',
    reps: '10 到 15 次',
    weight: '单只 3 到 5kg，一手一个',
    target: '肩',
    kind: 'overhead',
    cue: '从肩膀高度向头顶上方推起。',
    mistake: '不要用腰后仰代偿。',
  },
  {
    id: 'bent-row',
    name: '俯身哑铃划船',
    sets: '3 组',
    reps: '12 到 15 次',
    weight: '一手一个 5kg',
    target: '背部厚度',
    kind: 'bentRow',
    cue: '上身稳定，肘部向后拉。',
    mistake: '不要耸肩，也不要站太直。',
  },
  {
    id: 'glute-bridge',
    name: '臀桥或单腿臀桥',
    sets: '3 组',
    reps: '15 到 20 次',
    weight: '可把 5kg 哑铃放髋部',
    target: '臀、骨盆稳定',
    kind: 'bridge',
    cue: '顶峰夹臀 1 秒，肋骨不要外翻。',
    mistake: '不要用腰顶起身体。',
  },
  {
    id: 'wheel-deadbug',
    name: '健腹轮或死虫',
    sets: '3 组',
    reps: '按能力',
    weight: '徒手或健腹轮',
    target: '核心控制',
    kind: 'deadbug',
    cue: '腹部收紧，先稳定再增加幅度。',
    mistake: '腰酸就改死虫，不要硬推健腹轮距离。',
  },
]

const weekendOptions = [
  {
    id: 'weekend-swim',
    name: '方案 A：游泳',
    sets: '二选一',
    reps: '30 到 45 分钟',
    weight: '轻到中等强度',
    target: '有氧、全身协调',
    kind: 'rotation',
    alternativeGroup: 'weekend-main',
    cue: '保持能够稳定完成的节奏，不追求游到力竭。',
    mistake: '不要同时把两个周末方案都当成必须完成。',
  },
  {
    id: 'weekend-core-cardio',
    name: '方案 B：健腹轮 + 步行/慢跑',
    sets: '二选一',
    reps: '健腹轮 3 组 + 有氧 20 到 30 分钟',
    weight: '徒手',
    target: '核心、有氧',
    kind: 'deadbug',
    alternativeGroup: 'weekend-main',
    cue: '健腹轮每组保留 2 到 3 次余量，再完成轻松步行或慢跑。',
    mistake: '腰部下沉或明显腰酸时，健腹轮立即改为死虫式。',
  },
]

const postureModule = [
  {
    id: 'wall-angel',
    name: '靠墙天使',
    sets: '2 组',
    reps: '每组 10 次',
    weight: '徒手',
    target: '肩胛、胸椎',
    kind: 'wallAngel',
    cue: '背靠墙，手臂沿墙缓慢上滑。',
    mistake: '不要为了贴墙而过度挺腰。',
  },
  {
    id: 'ytw',
    name: '俯身 Y-T-W',
    sets: '2 组',
    reps: '每个姿势 8 次',
    weight: '徒手',
    target: '中下斜方肌',
    kind: 'ytw',
    cue: '动作小而稳，肩胛向后下方控制。',
    mistake: '不要耸肩，也不要甩手臂。',
  },
  {
    id: 'hip-flexor',
    name: '髋屈肌拉伸',
    sets: '每侧',
    reps: '45 秒',
    weight: '徒手',
    target: '髋前侧',
    kind: 'hipStretch',
    cue: '骨盆微微后收，前侧有拉伸感即可。',
    mistake: '不要塌腰去追求更大幅度。',
  },
  {
    id: 'thoracic-rotation',
    name: '胸椎旋转',
    sets: '每侧',
    reps: '8 到 10 次',
    weight: '徒手',
    target: '胸椎活动度',
    kind: 'rotation',
    cue: '视线跟随手臂，慢慢打开胸椎。',
    mistake: '不要用腰部硬扭。',
  },
  {
    id: 'cat-cow',
    name: '猫牛式',
    sets: '1 到 2 分钟',
    reps: '持续活动',
    weight: '徒手',
    target: '脊柱活动',
    kind: 'catCow',
    cue: '一节一节活动脊柱，配合呼吸。',
    mistake: '不要憋气或快速乱晃。',
  },
]

const meals = [
  {
    id: 'lunch',
    title: '午餐',
    meal: '香菇鸡胸肉 + 花椰菜 + 糙米饭',
    extra: '半根黄瓜',
  },
  {
    id: 'dinner',
    title: '晚餐',
    meal: '胡萝卜香菇鸡胸肉 + 花椰菜或菠菜 + 糙米饭',
    extra: '作为最后一盒或备用',
  },
]

const weeklySchedule = [
  ['周一', '全身力量 A/B 轮换'],
  ['周二', '跳绳或快走'],
  ['周三', '全身力量 B/A 轮换'],
  ['周四', '体态恢复 + 轻松步行'],
  ['周五', '全身力量 A/B 轮换'],
  ['周六', '游泳；或健腹轮 + 步行/慢跑'],
  ['周日', '休息或轻松散步'],
]

const progressWeeks = [
  { week: '第 1 周', label: '熟悉动作', done: 3, total: 3 },
  { week: '第 2 周', label: '做到次数上限', done: 1, total: 3 },
  { week: '第 3 周', label: '放慢动作速度', done: 0, total: 3 },
  { week: '第 4 周', label: '增加 1 组或减少休息', done: 0, total: 3 },
]

const stepTrend = [
  { label: '6/9', value: 3560 },
  { label: '6/10', value: 6713 },
  { label: '6/11-14 日均', value: 4000 },
  { label: '周二', value: 5600 },
  { label: '周四', value: 6800 },
  { label: '目标', value: 8000 },
]

const demoFoods = [
  {
    id: 'demo-lunch',
    mealType: 'lunch',
    name: '香菇鸡胸肉 + 花椰菜 + 糙米饭',
    amount: '一盒，按饭盒计划',
    dataKind: 'estimated',
    confidence: 'medium',
    nutrition: {
      caloriesKcal: { min: 480, max: 560 },
      proteinG: { min: 38, max: 46 },
      carbsG: { min: 48, max: 62 },
      fatG: { min: 9, max: 15 },
    },
    micronutrients: ['膳食纤维', '维生素 C', '钾'],
    source: 'published-demo',
  },
]

function makeDemoToday(date) {
  const plan = getTrainingPlan(date)
  const completedExercises = plan.exercises.slice(0, Math.min(2, plan.exercises.length)).map((exercise) => exercise.name)
  return {
    date,
    meals: Object.fromEntries(meals.map((meal) => [meal.id, meal])),
    entry: {
      date,
      steps: 6713,
      sleep: { durationMinutes: 484, score: 82 },
      workout: {
        plan: plan.title,
        completed: false,
        totalExercises: plan.exercises.length,
        completedExercises,
      },
      meals: {
        lunch: meals[0].meal,
        dinner: null,
        foods: demoFoods,
      },
      notes: '发布版展示数据；真实记录请使用本机版。',
      source: 'published-demo',
    },
    assessment: {
      date,
      source: 'published-demo',
      windowStart: dateOffset(date, -7),
      windowEnd: dateOffset(date, -1),
      evidence: ['最近 7 天示例记录 4 天', '训练完成 4/12 次', '营养数据包含估算区间'],
      verdict: 'continue',
      goalDirection: 'stable',
      summary: '发布版展示最近记录、执行摘要和动态目标反馈的呈现方式。真实判断以本机 Markdown 记录和 Codex 评估为准。',
      yesterdaySummary: '昨日记录完整度一般，今天优先完成计划训练和饮食记录。',
      expectedWindow: {
        start: '2026-08-15',
        end: '2026-08-31',
        shiftText: '示例窗口：连续记录后可由 Codex 更新为真实判断。',
      },
      actions: ['完成今天计划训练', '记录实际摄入和大致营养', '补齐步数与睡眠'],
      nutrientCoverage: [
        { key: 'protein', label: '蛋白质', status: 'covered', reason: '饭盒计划覆盖较好，继续记录实际份量。' },
        { key: 'fiber', label: '膳食纤维', status: 'low', reason: '蔬菜和全谷物记录偏少，晚餐优先加蔬菜。' },
        { key: 'omega3', label: 'Omega-3', status: 'unknown', reason: '近期鱼类、坚果记录不足，暂不判断。' },
      ],
    },
    assessmentStale: false,
    yesterdayEntry: { workout: { completed: false } },
    activeAdjustments: [],
    recentEntryCount: 4,
  }
}

const demoProgress = {
  weeks: [
    { week: '第 1 周', label: '熟悉动作', done: 3, total: 3 },
    { week: '第 2 周', label: '做到次数上限', done: 1, total: 3 },
    { week: '第 3 周', label: '放慢动作速度', done: 0, total: 3 },
    { week: '第 4 周', label: '增加 1 组或减少休息', done: 0, total: 3 },
  ],
  stepTrend,
  summary: {
    workoutDays: 4,
    phaseWorkoutTarget: 12,
    latestSteps: 6713,
    latestSleep: { durationMinutes: 484, score: 82 },
  },
  goal: {
    baselineDate: '2026-05-31',
    checkpointDate: '2026-08-31',
  },
  nutrition: {
    recordedDays: 4,
    average: {
      caloriesKcal: { min: 1750, max: 2050, known: 4 },
      proteinG: { min: 92, max: 118, known: 4 },
      carbsG: { min: 165, max: 220, known: 4 },
      fatG: { min: 48, max: 66, known: 4 },
    },
  },
  latestAssessment: {
    date: getShanghaiDate(),
    source: 'published-demo',
    evidence: ['最近 7 天示例记录 4 天', '当前为公开演示数据'],
    expectedWindow: {
      start: '2026-08-15',
      end: '2026-08-31',
      shiftText: '示例判断：当前仍在阶段检查点前后，需更多真实记录确认。',
    },
    nutrientCoverage: [
      { key: 'protein', label: '蛋白质', status: 'covered', suggestion: '继续保持鸡胸肉、蛋、鱼虾或豆制品。' },
      { key: 'fiber', label: '膳食纤维', status: 'low', suggestion: '每天补一份深色蔬菜或燕麦、豆类。' },
      { key: 'vitaminD', label: '维生素 D', status: 'unknown', suggestion: '饮食记录不足，不做缺乏判断。' },
    ],
  },
  latestAssessmentStale: false,
  latestAssessmentAgeDays: 0,
  adjustments: [],
}

const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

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

function getWeekday(date) {
  return dayNames[new Date(`${date}T00:00:00+08:00`).getDay()]
}

function dateOffset(date, days) {
  const value = new Date(`${date}T00:00:00+08:00`)
  value.setDate(value.getDate() + days)
  return value.toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' })
}

function dateDifferenceDays(fromDate, toDate) {
  const from = Date.parse(`${fromDate}T00:00:00+08:00`)
  const to = Date.parse(`${toDate}T00:00:00+08:00`)
  return Math.round((to - from) / (24 * 60 * 60 * 1000))
}

function getPhaseStatus(date, goal = {}) {
  const baselineDate = goal.baselineDate || '2026-05-31'
  const checkpointDate = goal.checkpointDate || '2026-08-31'
  const firstPhaseEnd = dateOffset(baselineDate, 28)
  const daysToCheckpoint = dateDifferenceDays(date, checkpointDate)
  if (date <= firstPhaseEnd) {
    const day = Math.max(1, dateDifferenceDays(baselineDate, date) + 1)
    return {
      title: '第一阶段：稳定执行 4 周',
      detail: `第 ${Math.min(day, 28)} / 28 天`,
      reviewDate: firstPhaseEnd,
      reviewLabel: `距离首次追踪还有 ${Math.max(0, dateDifferenceDays(date, firstPhaseEnd))} 天`,
    }
  }
  if (daysToCheckpoint >= 0) {
    return {
      title: '第二阶段：持续推进与动态调整',
      detail: `距离阶段检查点 ${daysToCheckpoint} 天`,
      reviewDate: firstPhaseEnd,
      reviewLabel: '已到复拍与围度追踪时间',
    }
  }
  return {
    title: '阶段检查：等待复盘与新计划',
    detail: `检查点已过去 ${Math.abs(daysToCheckpoint)} 天`,
    reviewDate: checkpointDate,
    reviewLabel: '需要完成阶段复盘',
  }
}

function getRotatingStrengthPlan(date, weekday) {
  const anchor = Date.parse('2026-06-22T00:00:00Z')
  const current = Date.parse(`${date}T00:00:00Z`)
  const weekIndex = Math.floor((current - anchor) / (7 * 24 * 60 * 60 * 1000))
  const firstPattern = { 周一: 'A', 周三: 'B', 周五: 'A' }
  const base = firstPattern[weekday]
  if (!base) return null
  return Math.abs(weekIndex) % 2 === 0 ? base : base === 'A' ? 'B' : 'A'
}

function getTrainingPlan(date) {
  const weekday = getWeekday(date)
  const rotatingPlan = getRotatingStrengthPlan(date, weekday)
  const strengthPlan = rotatingPlan === 'B'
    ? {
        title: '全身力量 B',
        focus: '臀腿、肩、背、核心',
        note: '每组保留 2 到 3 次规范动作余量，不为赶时间牺牲动作。',
        exercises: workoutB,
      }
    : {
        title: '全身力量 A',
        focus: '深蹲、胸、背、臀腿后侧、核心',
        note: '每组保留 2 到 3 次规范动作余量，不为赶时间牺牲动作。',
        exercises: workoutA,
      }
  const plans = {
    周一: strengthPlan,
    周二: {
      title: '跳绳或快走',
      focus: '心肺、日常消耗、力量恢复',
      note: '跳绳做 6 到 10 轮间歇；小腿、膝盖或跟腱不适就改快走。',
      exercises: [],
    },
    周三: strengthPlan,
    周四: {
      title: '体态恢复 + 轻松步行',
      focus: '肩胛、胸椎、髋部',
      note: '今天目的不是练累，而是让肩背和髋部更舒服。',
      exercises: postureModule,
    },
    周五: strengthPlan,
    周六: {
      title: '游泳；或健腹轮 + 步行/慢跑',
      focus: '有氧、核心、恢复',
      note: '周末没有哑铃，不安排力量 A/B。游泳 30 到 45 分钟；不游泳时做健腹轮和轻松步行或慢跑。',
      exercises: weekendOptions,
    },
    周日: {
      title: '休息或轻松散步',
      focus: '恢复',
      note: '身体状态不错就轻松散步，疲劳就直接休息。',
      exercises: [],
    },
  }
  return { weekday, ...plans[weekday] }
}

function formatSteps(value) {
  if (!value && value !== 0) return '--'
  return new Intl.NumberFormat('en-US').format(Number(value))
}

function formatSleep(minutes) {
  if (!minutes && minutes !== 0) return '--'
  const hours = Math.floor(Number(minutes) / 60)
  const rest = Number(minutes) % 60
  return `${hours}h ${String(rest).padStart(2, '0')}m`
}

const mealTypeLabels = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
  snack: '加餐',
}

const nutrientStatusLabels = {
  low: '可能不足',
  covered: '基本覆盖',
  unknown: '证据不足',
}

function rangeFromValue(value) {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') return { min: value, max: value }
  if (typeof value === 'string') {
    const values = value.match(/\d+(?:\.\d+)?/g)?.map(Number) || []
    if (values.length === 1) return { min: values[0], max: values[0] }
    if (values.length >= 2) return { min: Math.min(values[0], values[1]), max: Math.max(values[0], values[1]) }
  }
  if (typeof value === 'object' && Number.isFinite(Number(value.min))) {
    const min = Number(value.min)
    const max = Number(value.max ?? value.min)
    return { min: Math.min(min, max), max: Math.max(min, max) }
  }
  return null
}

function nutritionTotals(foods) {
  const keys = ['caloriesKcal', 'proteinG', 'carbsG', 'fatG']
  const totals = Object.fromEntries(keys.map((key) => [key, { min: 0, max: 0, known: 0 }]))
  let hasEstimate = false
  foods.forEach((food) => {
    if (food.dataKind !== 'exact') hasEstimate = true
    keys.forEach((key) => {
      const range = rangeFromValue(food.nutrition?.[key])
      if (!range) return
      totals[key].min += range.min
      totals[key].max += range.max
      totals[key].known += 1
    })
  })
  return { ...totals, hasEstimate }
}

function formatNutritionRange(value, unit = '') {
  if (!value || value.known === 0 || !Number.isFinite(value.min)) return '--'
  const min = Math.round(value.min)
  const max = Math.round(value.max)
  return `${min === max ? min : `${min}–${max}`}${unit}`
}

function plannedMealsFromApi(apiMeals) {
  return ['lunch', 'dinner'].map((id) => ({
    id,
    title: mealTypeLabels[id],
    meal: apiMeals?.[id]?.meal || meals.find((item) => item.id === id)?.meal || '自由安排，注意记录实际摄入',
    extra: apiMeals?.[id]?.extra || meals.find((item) => item.id === id)?.extra || '',
  }))
}

function entryToChecks(entry, exercises) {
  const completed = new Set(entry?.workout?.completedExercises || [])
  return Object.fromEntries(exercises.map((exercise) => [exercise.id, completed.has(exercise.name)]))
}

function getExerciseProgress(exercises, checks) {
  const alternativeGroups = new Map()
  let done = 0
  let total = 0

  exercises.forEach((exercise) => {
    if (!exercise.alternativeGroup) {
      total += 1
      if (checks[exercise.id]) done += 1
      return
    }

    const groupDone = alternativeGroups.get(exercise.alternativeGroup) || false
    alternativeGroups.set(exercise.alternativeGroup, groupDone || Boolean(checks[exercise.id]))
  })

  alternativeGroups.forEach((groupDone) => {
    total += 1
    if (groupDone) done += 1
  })

  return { done, total }
}

function ExerciseIllustration({ kind }) {
  const line = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 6,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  }

  const thin = { ...line, strokeWidth: 4 }
  const body = { ...line, strokeWidth: 9 }
  const skin = { fill: '#ffffff', stroke: 'currentColor', strokeWidth: 5 }
  const floor = <path d="M28 132 H132" {...thin} opacity="0.28" />

  const dumbbell = (x1, y1, x2, y2) => (
    <g {...thin}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} />
      <line x1={x1 - 4} y1={y1 - 7} x2={x1 - 4} y2={y1 + 7} />
      <line x1={x2 + 4} y1={y2 - 7} x2={x2 + 4} y2={y2 + 7} />
    </g>
  )

  const poses = {
    squat: (
      <>
        {floor}
        <circle cx="82" cy="35" r="11" {...skin} />
        <path d="M81 49 C79 63 75 75 70 86" {...body} />
        <path d="M70 86 L51 112 L72 130 M70 86 L105 103 L118 128" {...body} />
        <path d="M66 62 H98" {...line} />
        {dumbbell(55, 62, 109, 62)}
      </>
    ),
    press: (
      <>
        {floor}
        <path d="M35 116 H126" {...thin} opacity="0.42" />
        <circle cx="80" cy="84" r="10" {...skin} />
        <path d="M58 111 L101 111" {...body} />
        <path d="M77 94 L77 114" {...body} />
        <path d="M58 96 L42 105 M97 96 L113 105" {...line} />
        {dumbbell(35, 105, 52, 105)}
        {dumbbell(108, 105, 125, 105)}
      </>
    ),
    oneRow: (
      <>
        {floor}
        <path d="M38 94 H82" {...thin} opacity="0.38" />
        <circle cx="58" cy="47" r="10" {...skin} />
        <path d="M69 57 L101 77" {...body} />
        <path d="M100 78 L91 116 M100 78 L126 119" {...body} />
        <path d="M72 68 L48 94 M101 75 L125 61" {...line} />
        {dumbbell(122, 61, 143, 53)}
      </>
    ),
    hinge: (
      <>
        {floor}
        <circle cx="63" cy="43" r="10" {...skin} />
        <path d="M73 54 L105 80" {...body} />
        <path d="M103 80 L91 128 M104 80 L126 128" {...body} />
        <path d="M76 63 L54 93 M99 79 L110 105" {...line} />
        {dumbbell(44, 96, 65, 96)}
        {dumbbell(101, 109, 122, 109)}
      </>
    ),
    plank: (
      <>
        {floor}
        <circle cx="46" cy="76" r="9" {...skin} />
        <path d="M57 82 L116 90" {...body} />
        <path d="M64 84 L47 108 L40 128 M115 90 L137 109 L144 128" {...body} />
        <path d="M71 86 L88 116" {...line} />
      </>
    ),
    lunge: (
      <>
        {floor}
        <circle cx="79" cy="35" r="10" {...skin} />
        <path d="M79 49 L82 80" {...body} />
        <path d="M82 80 L55 107 L43 130 M82 80 L122 97 L139 129" {...body} />
        <path d="M61 62 L44 88 M98 62 L115 88" {...line} />
        {dumbbell(38, 91, 55, 91)}
        {dumbbell(110, 91, 127, 91)}
      </>
    ),
    overhead: (
      <>
        {floor}
        <circle cx="80" cy="45" r="10" {...skin} />
        <path d="M80 59 L80 95" {...body} />
        <path d="M80 67 L58 31 M80 67 L102 31" {...line} />
        <path d="M80 95 L58 130 M80 95 L103 130" {...body} />
        {dumbbell(49, 26, 67, 26)}
        {dumbbell(93, 26, 111, 26)}
      </>
    ),
    bentRow: (
      <>
        {floor}
        <circle cx="57" cy="45" r="10" {...skin} />
        <path d="M68 57 L104 78" {...body} />
        <path d="M103 78 L91 128 M104 78 L127 128" {...body} />
        <path d="M72 66 L50 94 M101 78 L126 64" {...line} />
        {dumbbell(41, 97, 61, 97)}
        {dumbbell(122, 64, 143, 58)}
      </>
    ),
    bridge: (
      <>
        {floor}
        <circle cx="41" cy="95" r="9" {...skin} />
        <path d="M53 94 L91 75 L124 93" {...body} />
        <path d="M53 94 L35 128 M124 93 L143 128" {...body} />
        <path d="M82 74 H108" {...line} />
        {dumbbell(75, 66, 113, 66)}
      </>
    ),
    deadbug: (
      <>
        <path d="M34 126 H128" {...thin} opacity="0.34" />
        <circle cx="76" cy="89" r="9" {...skin} />
        <path d="M76 100 L76 119" {...body} />
        <path d="M76 105 L50 78 M76 106 L110 80" {...line} />
        <path d="M76 119 L49 137 M76 119 L114 140" {...line} />
        <circle cx="128" cy="52" r="14" {...thin} />
        <line x1="128" y1="38" x2="128" y2="66" {...thin} />
      </>
    ),
    wallAngel: (
      <>
        <path d="M42 24 V132" {...thin} opacity="0.45" />
        {floor}
        <circle cx="78" cy="43" r="10" {...skin} />
        <path d="M78 57 L78 96" {...body} />
        <path d="M78 67 L51 45 M78 67 L105 45" {...line} />
        <path d="M78 96 L60 129 M78 96 L100 129" {...body} />
      </>
    ),
    ytw: (
      <>
        {floor}
        <circle cx="77" cy="43" r="9" {...skin} />
        <path d="M77 55 L80 88" {...body} />
        <path d="M80 64 L46 35 M80 64 L112 35" {...line} />
        <path d="M80 88 L62 128 M80 88 L100 128" {...body} />
        <path d="M39 35 H48 M110 35 H120" {...thin} />
      </>
    ),
    hipStretch: (
      <>
        {floor}
        <circle cx="72" cy="42" r="10" {...skin} />
        <path d="M72 56 L79 86" {...body} />
        <path d="M79 86 L52 111 L34 130 M79 86 L120 93 L142 130" {...body} />
        <path d="M55 108 H91" {...thin} opacity="0.32" />
      </>
    ),
    rotation: (
      <>
        {floor}
        <circle cx="75" cy="53" r="10" {...skin} />
        <path d="M75 66 L76 96" {...body} />
        <path d="M76 74 L45 101 M76 74 L118 55" {...line} />
        <path d="M76 96 L56 129 M76 96 L100 129" {...body} />
        <path d="M121 42 C137 46 144 56 144 70" {...thin} />
      </>
    ),
    catCow: (
      <>
        {floor}
        <circle cx="48" cy="71" r="9" {...skin} />
        <path d="M60 78 C86 56 113 57 138 79" {...body} />
        <path d="M70 82 L61 124 M102 69 L96 124 M128 81 L139 124" {...line} />
        <path d="M81 48 C96 38 113 40 126 51" {...thin} />
      </>
    ),
  }

  return (
    <svg className="exercise-illustration" viewBox="0 0 160 160" role="img" aria-label="动作示意图">
      <rect x="12" y="12" width="136" height="136" rx="8" />
      <g>{poses[kind] ?? poses.squat}</g>
    </svg>
  )
}

function ProgressBar({ value, tone = 'green' }) {
  return (
    <div className={`progress progress-${tone}`} aria-label={`完成进度 ${value}%`}>
      <span style={{ width: `${value}%` }} />
    </div>
  )
}

function MetricCard({ item }) {
  return (
    <article className="metric-card">
      <span>{item.label}</span>
      <strong>{item.value}</strong>
      <p>{item.note}</p>
    </article>
  )
}

function HealthCard({ item }) {
  return (
    <article className={`sync-card sync-${item.tone}`}>
      <span>{item.label}</span>
      <strong>{item.value}</strong>
      <p>{item.detail}</p>
    </article>
  )
}

function ExerciseCard({ exercise, checked, onToggle }) {
  const [open, setOpen] = useState(false)
  const exerciseImage = exerciseImages[exercise.id]

  return (
    <article className={`exercise-card ${checked ? 'is-done' : ''}`}>
      <button className="check-button" type="button" onClick={onToggle} aria-label={`标记 ${exercise.name}`} aria-pressed={checked}>
        {checked && <Check size={16} strokeWidth={3} />}
      </button>
      {exerciseImage ? (
        <img className="exercise-photo" src={exerciseImage} alt={`${exercise.name}正确姿势示意`} />
      ) : (
        <ExerciseIllustration kind={exercise.kind} />
      )}
      <div className="exercise-main">
        <div className="exercise-title-row">
          <div>
            <h3>{exercise.name}</h3>
            <p>{exercise.target}</p>
          </div>
          <button className="ghost-button small" type="button" onClick={() => setOpen((value) => !value)}>
            要点
            <ChevronDown size={15} className={open ? 'rotate' : ''} />
          </button>
        </div>
        <div className="exercise-meta">
          <span>{exercise.sets}</span>
          <span>{exercise.reps}</span>
          <span>{exercise.weight}</span>
        </div>
        {open && (
          <div className="detail-note">
            <p>
              <strong>姿势：</strong>
              {exercise.cue}
            </p>
            <p>
              <strong>别犯：</strong>
              {exercise.mistake}
            </p>
          </div>
        )}
      </div>
    </article>
  )
}

function MealRow({ meal, done, onToggle }) {
  return (
    <button className={`meal-row ${done ? 'is-done' : ''}`} type="button" onClick={onToggle} aria-pressed={done}>
      <span className="meal-check">{done && <Check size={14} />}</span>
      <span>
        <strong>{meal.title}</strong>
        <em>{meal.meal}</em>
      </span>
      <small>{meal.extra}</small>
    </button>
  )
}

function ExecutionBrief({
  assessment,
  assessmentStale,
  assessmentAgeDays,
  yesterdayEntry,
  activeAdjustments,
  recentEntryCount,
  todayPlan,
  readOnlyMode,
  onOpenYesterday,
  onRecordDeviation,
}) {
  const actions = Array.isArray(assessment?.actions) && assessment.actions.length
    ? assessment.actions.slice(0, 3)
    : [`完成${todayPlan.title}`, '记录今天的实际饮食', '补齐当天步数与睡眠']
  const goalWindow = assessmentStale ? null : assessment?.expectedWindow
  const windowText = goalWindow?.start && goalWindow?.end
    ? `${goalWindow.start} 至 ${goalWindow.end}`
    : '暂不能判断预计达成时间'
  const yesterdayText = assessment?.yesterdaySummary || (
    yesterdayEntry
      ? `昨日${yesterdayEntry.workout?.completed ? '已完成训练' : '已有记录，但训练未标记完成'}`
      : '昨日没有完整记录'
  )
  const direction = assessment?.goalDirection || 'insufficient'
  const directionText = {
    closer: '正在靠近目标',
    stable: '整体保持原轨道',
    farther: '近期偏离目标',
    insufficient: '数据不足，先稳定记录',
  }[direction] || '等待评估'

  const assessmentDate = assessment?.date
  const evidence = Array.isArray(assessment?.evidence) ? assessment.evidence.slice(0, 3) : []
  const windowStart = assessment?.windowStart || assessment?.window?.start
  const windowEnd = assessment?.windowEnd || assessment?.window?.end
  const isYesterdayMissing = !yesterdayEntry
  const yesterdayNeedsAttention = isYesterdayMissing || !yesterdayEntry?.workout?.completed

  return (
    <section className={`panel execution-brief direction-${direction}`}>
      <div className="brief-status">
        <span className="section-label">今日执行摘要</span>
        <div className="brief-title-row">
          <TrendingUp size={21} />
          <h2>{assessment?.verdict === 'adjust' || activeAdjustments.length ? '按当前调整执行' : '继续执行原计划'}</h2>
        </div>
        <p>{assessmentStale ? `最近一次评估${assessmentAgeDays ? `已过去 ${assessmentAgeDays} 天` : '尚未生成'}，暂不沿用旧的目标日期判断。` : assessment?.summary || `截至昨天最近 7 天共有 ${recentEntryCount} 天有效记录，当前先按既定计划推进。`}</p>
        <div className="brief-meta">
          <span>{yesterdayText}</span>
          {assessmentDate && <span>评估于 {assessmentDate}</span>}
          {assessmentStale && <span className="stale-note">等待更新评估</span>}
        </div>
        {!readOnlyMode && yesterdayNeedsAttention && (
          <div className="brief-actions-row">
            <button className="ghost-button small" type="button" onClick={onOpenYesterday}><CalendarDays size={14} />补记昨日</button>
            <button className="ghost-button small" type="button" onClick={onRecordDeviation}><AlertTriangle size={14} />记录偏差</button>
          </div>
        )}
      </div>
      <div className="brief-goal">
        <span className="section-label">目标状态</span>
        <strong>{directionText}</strong>
        <p><Clock3 size={14} /> {windowText}</p>
        {!assessmentStale && assessment?.expectedWindow?.shiftText && <small>{assessment.expectedWindow.shiftText}</small>}
      </div>
      <div className="brief-actions">
        <span className="section-label">今天需要做到</span>
        {actions.map((action) => (
          <div key={action}><Check size={14} /> <span>{action}</span></div>
        ))}
      </div>
      <details className="brief-evidence">
        <summary>查看评估依据</summary>
        <div>
          <p>{windowStart && windowEnd ? `统计周期：${windowStart} 至 ${windowEnd}` : `统计范围：截至昨天最近 7 个自然日`}</p>
          <p>有效记录：{recentEntryCount} 天 · 来源：{assessment?.source === 'external-ai' ? '外部 AI 反馈' : assessment?.source === 'published-demo' ? '公开示例' : 'Codex 评估'}</p>
          {evidence.map((item) => <p key={item}>{item}</p>)}
          {!evidence.length && <p>当前没有更详细的评估依据，结论仅供执行参考。</p>}
        </div>
      </details>
    </section>
  )
}

function FoodRow({ food, onEdit, onDelete, readOnlyMode }) {
  const calories = rangeFromValue(food.nutrition?.caloriesKcal)
  const protein = rangeFromValue(food.nutrition?.proteinG)
  return (
    <article className="food-row">
      <div className="food-time"><span>{mealTypeLabels[food.mealType] || '加餐'}</span></div>
      <div className="food-copy">
        <strong>{food.name}</strong>
        <p>{food.amount || '未记录份量'}</p>
        <div className="food-tags">
          <span>{food.dataKind === 'exact' ? '精确数据' : `估算 · ${food.confidence === 'high' ? '高' : food.confidence === 'low' ? '低' : '中'}置信度`}</span>
          {food.micronutrients?.slice(0, 3).map((item) => <span key={item}>{item}</span>)}
        </div>
      </div>
      <div className="food-numbers">
        <strong>{calories ? formatNutritionRange({ ...calories, known: 1 }, ' kcal') : '--'}</strong>
        <span>{protein ? `${formatNutritionRange({ ...protein, known: 1 })}g 蛋白质` : '营养待补充'}</span>
      </div>
      {!readOnlyMode && <div className="food-actions">
        <button className="icon-button" type="button" onClick={() => onEdit(food)} aria-label={`编辑 ${food.name}`}><Edit3 size={15} /></button>
        <button className="icon-button danger" type="button" onClick={() => onDelete(food.id)} aria-label={`删除 ${food.name}`}><Trash2 size={15} /></button>
      </div>}
    </article>
  )
}

function NutritionPanel({
  plannedMeals,
  checkedMeals,
  foods,
  assessment,
  onMealToggle,
  onAddFood,
  onQuickFood,
  onEditFood,
  onDeleteFood,
  readOnlyMode,
  collapsed,
  onToggleCollapsed,
}) {
  const totals = useMemo(() => nutritionTotals(foods), [foods])
  const coverage = Array.isArray(assessment?.nutrientCoverage) ? assessment.nutrientCoverage : []
  const [quickFood, setQuickFood] = useState('')
  const [quickSaving, setQuickSaving] = useState(false)
  const handleQuickFood = async () => {
    if (!quickFood.trim()) return
    setQuickSaving(true)
    try {
      await onQuickFood(quickFood.trim())
      setQuickFood('')
    } finally {
      setQuickSaving(false)
    }
  }
  return (
    <section className="panel nutrition-panel">
      <div className="section-head compact">
        <div>
          <span className="section-label">饮食</span>
          <h2>计划餐食与实际摄入</h2>
        </div>
        <div className="section-controls">
          {!readOnlyMode && <button className="ghost-button small" type="button" onClick={() => onAddFood()}><Edit3 size={15} />补充营养详情</button>}
          <button className="icon-button" type="button" onClick={onToggleCollapsed} aria-label={collapsed ? '展开饮食详情' : '收起饮食详情'} aria-expanded={!collapsed}><ChevronDown size={17} className={collapsed ? '' : 'rotate'} /></button>
        </div>
      </div>

      {collapsed ? <div className="collapsed-summary"><span>计划餐食 {plannedMeals.filter((meal) => checkedMeals[meal.id]).length}/{plannedMeals.length}</span><span>实际记录 {foods.length} 项</span></div> : <>
      {!readOnlyMode && <div className="quick-food-entry">
        <div><strong>直接记吃了什么</strong><span>热量和营养可以之后由 Codex 估算</span></div>
        <input value={quickFood} onChange={(event) => setQuickFood(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && handleQuickFood()} placeholder="例如：中午吃了牛肉面和一个鸡蛋" />
        <button className="primary-button" type="button" onClick={handleQuickFood} disabled={quickSaving || !quickFood.trim()}>{quickSaving ? '记录中' : '记录'}</button>
      </div>}

      <div className="nutrition-summary">
        <article><Flame size={16} /><span>热量</span><strong>{formatNutritionRange(totals.caloriesKcal, ' kcal')}</strong></article>
        <article><Utensils size={16} /><span>蛋白质</span><strong>{formatNutritionRange(totals.proteinG, 'g')}</strong></article>
        <article><Leaf size={16} /><span>碳水</span><strong>{formatNutritionRange(totals.carbsG, 'g')}</strong></article>
        <article><Activity size={16} /><span>脂肪</span><strong>{formatNutritionRange(totals.fatG, 'g')}</strong></article>
      </div>
      {totals.hasEstimate && foods.length > 0 && <p className="estimate-note"><Info size={14} /> 合计包含估算条目，因此以区间显示。</p>}

      <div className="nutrition-columns">
        <div>
          <div className="subsection-title"><strong>今日计划</strong><span>完成状态</span></div>
          <div className="meal-list compact-list">
            {plannedMeals.map((meal) => <MealRow key={meal.id} meal={meal} done={checkedMeals[meal.id]} onToggle={() => onMealToggle(meal.id)} />)}
          </div>
        </div>
        <div>
          <div className="subsection-title"><strong>实际摄入</strong><span>{foods.length} 项</span></div>
          <div className="food-list">
            {foods.length ? foods.map((food) => <FoodRow key={food.id} food={food} onEdit={onEditFood} onDelete={onDeleteFood} readOnlyMode={readOnlyMode} />) : (
              <div className="inline-empty"><Utensils size={18} /><span>还没有记录实际饮食</span></div>
            )}
          </div>
        </div>
      </div>

      <div className="nutrient-coverage">
        <div className="subsection-title"><strong>最近 7 天营养覆盖</strong><span>来自最新 Codex 评估</span></div>
        {coverage.length ? (
          <div className="coverage-grid">
            {coverage.map((item) => (
              <article key={item.key || item.label} className={`coverage-${item.status || 'unknown'}`}>
                <span>{item.label}</span><strong>{nutrientStatusLabels[item.status] || '证据不足'}</strong>
                <p>{item.reason || item.suggestion || '暂无充分记录'}</p>
              </article>
            ))}
          </div>
        ) : <div className="inline-empty"><Info size={18} /><span>需要 Codex 根据连续饮食记录生成覆盖评估</span></div>}
      </div>
      </>}
    </section>
  )
}

function TodayPage({
  todayDate,
  currentDate,
  weekday,
  todayPlan,
  healthCards,
  checkedExercises,
  checkedMeals,
  onExerciseToggle,
  onMealToggle,
  onOpenLog,
  onSave,
  planCompletion,
  recordCompleteness,
  trainingProgress,
  recordStatus,
  recordError,
  todayData,
  plannedMeals,
  foods,
  onAddFood,
  onQuickFood,
  onEditFood,
  onDeleteFood,
  onOpenHealthImport,
  onMarkTrainingComplete,
  onOpenYesterday,
  onRecordDeviation,
  onChangeDate,
  phaseStatus,
  readOnlyMode,
  healthImportAvailable,
}) {
  const [trainingOpen, setTrainingOpen] = useState(true)
  const [nutritionCollapsed, setNutritionCollapsed] = useState(false)
  const viewingToday = todayDate === currentDate

  useEffect(() => {
    if (trainingProgress.total > 0 && trainingProgress.done === trainingProgress.total) setTrainingOpen(false)
  }, [trainingProgress.done, trainingProgress.total])

  useEffect(() => {
    const mealDone = plannedMeals.every((meal) => checkedMeals[meal.id])
    if (mealDone && foods.length) setNutritionCollapsed(true)
  }, [checkedMeals, foods.length, plannedMeals])

  return (
    <main className="page-grid enter">
      <section className="main-column">
        <div className="page-heading">
          <div>
            <div className="date-nav">
              <button className="icon-button" type="button" onClick={() => onChangeDate(dateOffset(todayDate, -1))} aria-label="前一天"><ChevronLeft size={17} /></button>
              <span>{viewingToday ? '今天' : todayDate}</span>
              <button className="icon-button" type="button" onClick={() => onChangeDate(dateOffset(todayDate, 1))} aria-label="后一天" disabled={viewingToday}><ChevronRight size={17} /></button>
              {!viewingToday && <button className="ghost-button small" type="button" onClick={() => onChangeDate(currentDate)}>回到今天</button>}
            </div>
            <h1>{viewingToday ? '今天要完成的事' : `${weekday}的执行记录`}</h1>
            <p>
              {todayDate} {weekday}，按计划做{todayPlan.title}，{todayPlan.note}
            </p>
          </div>
          {!readOnlyMode && <div className="button-row">
            <button className="ghost-button action" type="button" onClick={onSave}>
              <Check size={17} />
              保存当前记录
            </button>
            <button className="primary-button" type="button" onClick={onOpenLog}>
              <Plus size={18} />
              快速补记
            </button>
          </div>}
        </div>

        <ExecutionBrief
          assessment={todayData?.assessment}
          assessmentStale={todayData?.assessmentStale}
          assessmentAgeDays={todayData?.assessmentAgeDays}
          yesterdayEntry={todayData?.yesterdayEntry}
          activeAdjustments={todayData?.activeAdjustments || []}
          recentEntryCount={todayData?.recentEntryCount || 0}
          todayPlan={todayPlan}
          readOnlyMode={readOnlyMode}
          onOpenYesterday={onOpenYesterday}
          onRecordDeviation={onRecordDeviation}
        />

        <section className="panel completion-overview">
          <div className="completion-metric">
            <span className="section-label">计划完成度</span>
            <strong>{planCompletion}%</strong>
            <p>
              只计算训练和计划餐食。
              {recordStatus === 'saved' && <span className="save-state"> 已保存到 Markdown。</span>}
              {recordStatus === 'saving' && <span className="save-state"> 正在保存。</span>}
              {recordStatus === 'error' && <span className="save-state error"> {recordError || '保存失败，请重试。'}</span>}
              {recordStatus === 'readonly' && <span className="save-state"> 连接 iCloud 数据文件夹后即可保存。</span>}
            </p>
            <ProgressBar value={planCompletion} />
          </div>
          <div className="completion-metric record-metric">
            <span className="section-label">记录完整度</span>
            <strong>{recordCompleteness}%</strong>
            <p>训练结果、实际饮食、步数和睡眠分别计入。</p>
            <ProgressBar value={recordCompleteness} tone="blue" />
          </div>
        </section>

        <section className="panel">
          <div className="section-head">
            <div>
              <span className="section-label">训练</span>
              <h2>{todayPlan.title}</h2>
            </div>
            <div className="section-controls">
              {todayPlan.exercises.length > 0 && !readOnlyMode && trainingProgress.done < trainingProgress.total && <button className="primary-button compact-button" type="button" onClick={onMarkTrainingComplete}><Check size={16} />完成今天训练</button>}
              <button className="icon-button" type="button" onClick={() => setTrainingOpen((value) => !value)} aria-label={trainingOpen ? '收起训练详情' : '展开训练详情'} aria-expanded={trainingOpen}><ChevronDown size={17} className={trainingOpen ? 'rotate' : ''} /></button>
            </div>
          </div>
          {!trainingOpen ? <div className="collapsed-summary"><span>{todayPlan.focus}</span><span>完成 {trainingProgress.done}/{trainingProgress.total}</span></div> : todayPlan.exercises.length ? (
            <div className="exercise-list">
              {todayPlan.exercises.map((exercise) => (
                <ExerciseCard
                  key={exercise.id}
                  exercise={exercise}
                  checked={checkedExercises[exercise.id]}
                  onToggle={() => onExerciseToggle(exercise.id)}
                />
              ))}
            </div>
          ) : (
            <div className="empty-panel">
              <strong>今天不安排哑铃力量动作</strong>
              <p>{todayPlan.note}</p>
            </div>
          )}
        </section>

        <NutritionPanel
          plannedMeals={plannedMeals}
          checkedMeals={checkedMeals}
          foods={foods}
          assessment={todayData?.assessment}
          onMealToggle={onMealToggle}
          onAddFood={onAddFood}
          onQuickFood={onQuickFood}
          onEditFood={onEditFood}
          onDeleteFood={onDeleteFood}
          readOnlyMode={readOnlyMode}
          collapsed={nutritionCollapsed}
          onToggleCollapsed={() => setNutritionCollapsed((value) => !value)}
        />
      </section>

      <aside className="side-column">
        <section className="panel">
          <div className="section-head compact">
            <span className="section-label icon-label">
              <Apple size={14} />
              Apple 健康
            </span>
            {healthImportAvailable && <button className="ghost-button small" type="button" onClick={onOpenHealthImport}>
              <Upload size={14} />
              导入数据
            </button>}
          </div>
          <div className="sync-grid">
            {healthCards.map((item) => (
              <HealthCard key={item.label} item={item} />
            ))}
          </div>
          <p className="health-import-note">{readOnlyMode ? '连接数据文件夹后显示真实记录。' : '导入健康 App 导出的 ZIP/XML，仅合并步数与睡眠。'}</p>
        </section>

        <section className="panel next-panel">
          <span className="section-label">下一步</span>
          <h2>{phaseStatus.reviewLabel}</h2>
          <p>建议追踪日期：{phaseStatus.reviewDate}。记录腰围、体重、臂围和四个固定角度体态照，再由 Codex 更新下一阶段判断。</p>
        </section>
      </aside>
    </main>
  )
}

function ProgressPage({ progressData }) {
  const weeks = progressData?.weeks?.length ? progressData.weeks : progressWeeks
  const trend = progressData?.stepTrend?.length ? progressData.stepTrend : stepTrend
  const workoutDays = progressData?.summary?.workoutDays || 0
  const phaseTarget = progressData?.summary?.phaseWorkoutTarget || 12
  const phaseProgress = Math.min(100, Math.round((workoutDays / phaseTarget) * 100))
  const assessment = progressData?.latestAssessment
  const goal = progressData?.goal
  const nutrition = progressData?.nutrition
  const adjustments = progressData?.adjustments || []
  const goalWindow = assessment?.expectedWindow
  const assessmentStale = progressData?.latestAssessmentStale
  const goalWindowText = !assessmentStale && goalWindow?.start && goalWindow?.end ? `${goalWindow.start} 至 ${goalWindow.end}` : '数据不足或评估已过期'
  const phaseStatus = getPhaseStatus(getShanghaiDate(), goal)
  const metricNotes = Object.fromEntries(bodyMetrics.map((item) => [item.label, item.note]))
  const displayedBodyMetrics = progressData?.bodyMetrics?.length
    ? progressData.bodyMetrics.map((item) => ({ ...item, note: metricNotes[item.label] || '来自当前身体数据' }))
    : bodyMetrics

  return (
    <main className="page-grid enter">
      <section className="main-column">
        <div className="page-heading">
          <div>
            <h1>四周有没有推进</h1>
            <p>{phaseStatus.title}。优先看训练次数、腰围、照片和臂围变化，已累计锻炼 {workoutDays} 天。</p>
          </div>
        </div>

        <section className="panel goal-overview">
          <div className="goal-copy">
            <span className="section-label">完整计划进展</span>
            <h2>腰围 85cm <ArrowRight size={18} /> 82–84cm</h2>
            <p>基准 {goal?.baselineDate || '2026-05-31'}，阶段检查点 {goal?.checkpointDate || '2026-08-31'}。体重目标保持在 69.5–71.5kg。</p>
          </div>
          <div className="goal-forecast">
            <span>当前预计窗口</span>
            <strong>{goalWindowText}</strong>
            <p>{assessmentStale ? `最近评估已过去 ${progressData?.latestAssessmentAgeDays ?? '--'} 天，需要更新后再判断。` : assessment?.expectedWindow?.shiftText || '需要连续记录和下一次围度数据后再判断提前或延迟。'}</p>
          </div>
          <div className="goal-track" aria-label="目标时间线">
            <span className="goal-track-line" />
            <div className="goal-marker is-start"><i />基准</div>
            <div className="goal-marker is-current"><i />当前</div>
            <div className="goal-marker is-end"><i />检查点</div>
          </div>
        </section>

        <section className="panel">
          <div className="section-head">
            <div>
              <span className="section-label">4 周周期</span>
              <h2>第一阶段执行进度</h2>
            </div>
            <strong className="big-number">{phaseProgress}%</strong>
          </div>
          <div className="week-grid">
            {weeks.map((week) => {
              const value = Math.round((week.done / week.total) * 100)
              return (
                <article className="week-card" key={week.week}>
                  <span>{week.week}</span>
                  <strong>{week.label}</strong>
                  <p>
                    {week.done}/{week.total} 次力量训练
                  </p>
                  <ProgressBar value={value} />
                </article>
              )
            })}
          </div>
        </section>

        <section className="panel nutrition-progress">
          <div className="section-head">
            <div>
              <span className="section-label">最近 7 天饮食</span>
              <h2>营养记录是否足够支持判断</h2>
            </div>
            <p>已记录 {nutrition?.recordedDays || 0} / 7 天</p>
          </div>
          <div className="nutrition-average-grid">
            <article><span>日均热量</span><strong>{formatNutritionRange(nutrition?.average?.caloriesKcal, ' kcal')}</strong></article>
            <article><span>日均蛋白质</span><strong>{formatNutritionRange(nutrition?.average?.proteinG, 'g')}</strong><small>目标 114–142g</small></article>
            <article><span>日均碳水</span><strong>{formatNutritionRange(nutrition?.average?.carbsG, 'g')}</strong></article>
            <article><span>日均脂肪</span><strong>{formatNutritionRange(nutrition?.average?.fatG, 'g')}</strong></article>
          </div>
          {assessment?.nutrientCoverage?.length ? (
            <div className="coverage-grid progress-coverage">
              {assessment.nutrientCoverage.map((item) => (
                <article key={item.key || item.label} className={`coverage-${item.status || 'unknown'}`}>
                  <span>{item.label}</span><strong>{nutrientStatusLabels[item.status] || '证据不足'}</strong>
                  <p>{item.suggestion || item.reason}</p>
                </article>
              ))}
            </div>
          ) : <div className="inline-empty"><Info size={18} /><span>还没有最近 7 天的 Codex 营养评估</span></div>}
        </section>

        <section className="panel">
          <div className="section-head">
            <div>
              <span className="section-label">步数趋势</span>
              <h2>从低步数到稳定消耗</h2>
            </div>
            <p>目标 8000 到 10000 步</p>
          </div>
          <div className="bar-chart">
            {trend.map((item) => (
              <div className="bar-item" key={item.label}>
                <span style={{ height: `${Math.max(18, (item.value / 10000) * 100)}%` }} />
                <small>{item.label}</small>
              </div>
            ))}
          </div>
        </section>
      </section>

      <aside className="side-column">
        <section className="panel">
          <span className="section-label">身体基准</span>
          <div className="metric-grid">
            {displayedBodyMetrics.map((item) => (
              <MetricCard key={item.label} item={item} />
            ))}
          </div>
        </section>

        <section className="panel target-panel">
          <span className="section-label">阶段目标</span>
          <h2>腰围 85cm {'->'} 83cm</h2>
          <ProgressBar value={28} tone="blue" />
          <p>体重保持在 69.5 到 71.5kg；放松臂围 25cm 不要下降，屈臂围 29cm 先稳住。</p>
        </section>

        <section className="panel adjustment-panel">
          <span className="section-label">动态调整记录</span>
          <h2>{adjustments.length ? `${adjustments.length} 条调整` : '目前沿用原计划'}</h2>
          {adjustments.length ? (
            <div className="adjustment-list">
              {[...adjustments].reverse().slice(0, 4).map((item) => (
                <article key={item.id}>
                  <div><strong>{item.title || item.summary || '计划调整'}</strong><span>{item.effectiveFrom || item.date}</span></div>
                  <p>{item.reason || item.expectedImpact || '查看调整记录了解原因与影响。'}</p>
                </article>
              ))}
            </div>
          ) : <p>原训练与饮食计划保持不变。Codex 产生的临时调整会在这里保留原因、期限和影响。</p>}
        </section>

        <section className="panel photo-panel">
          <span className="section-label">体态照片</span>
          <h2>{phaseStatus.reviewLabel}</h2>
          <p>正面、左侧、右侧、背面四个角度，用来和后续照片对比。建议追踪日期：{phaseStatus.reviewDate}。</p>
        </section>
      </aside>
    </main>
  )
}

function GuidePage({ todayPlan, plannedMeals }) {
  const allExercises = [...workoutA, ...workoutB, ...postureModule, ...weekendOptions]
  const currentWeekday = getWeekday(getShanghaiDate())

  return (
    <main className="guide-page enter">
      <div className="page-heading">
        <div>
            <h1>指导与动作库</h1>
            <p>今日建议与动作资料共用同一份计划数据，避免和今日页出现不同答案。</p>
        </div>
      </div>

      <section className="panel guide-summary">
        <article>
          <Dumbbell size={21} />
          <strong>今日训练：{todayPlan.title}</strong>
          <p>{todayPlan.note}</p>
        </article>
        <article>
          <Utensils size={21} />
          <strong>今日饮食</strong>
          <p>{plannedMeals.map((meal) => `${meal.title}：${meal.meal}`).join('；')}</p>
        </article>
        <article>
          <NotebookPen size={21} />
          <strong>记录原则</strong>
          <p>默认只确认完成；重量、次数或身体反应有变化时，再记录偏差。</p>
        </article>
      </section>

      <section className="panel">
        <div className="section-head">
          <div>
            <span className="section-label">一周安排</span>
            <h2>当前训练节奏</h2>
          </div>
          <p>第一阶段先执行 4 周</p>
        </div>
        <div className="schedule-strip">
          {weeklySchedule.map(([day, plan]) => (
            <article className={day === currentWeekday ? 'current' : ''} key={day}>
              <span>{day}</span>
              <strong>{plan}</strong>
            </article>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="section-head">
          <div>
            <span className="section-label">动作库</span>
            <h2>计划内全部动作</h2>
          </div>
          <p>{allExercises.length} 个动作，统一示意图</p>
        </div>
        <div className="guide-exercise-grid">
          {allExercises.map((exercise) => (
            <ExerciseCard key={exercise.id} exercise={exercise} checked={false} onToggle={() => {}} />
          ))}
        </div>
      </section>
    </main>
  )
}

function FoodLogModal({ initialFood, onClose, onSave }) {
  const [mealType, setMealType] = useState(initialFood?.mealType || 'lunch')
  const [name, setName] = useState(initialFood?.name || '')
  const [amount, setAmount] = useState(initialFood?.amount || '')
  const [dataKind, setDataKind] = useState(initialFood?.dataKind || 'estimated')
  const [confidence, setConfidence] = useState(initialFood?.confidence || 'medium')
  const displayValue = (value) => {
    const range = rangeFromValue(value)
    if (!range) return ''
    return range.min === range.max ? String(range.min) : `${range.min}-${range.max}`
  }
  const [calories, setCalories] = useState(displayValue(initialFood?.nutrition?.caloriesKcal))
  const [protein, setProtein] = useState(displayValue(initialFood?.nutrition?.proteinG))
  const [carbs, setCarbs] = useState(displayValue(initialFood?.nutrition?.carbsG))
  const [fat, setFat] = useState(displayValue(initialFood?.nutrition?.fatG))
  const [micronutrients, setMicronutrients] = useState((initialFood?.micronutrients || []).join('、'))
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    if (!name.trim()) return
    try {
      setSaving(true)
      await onSave({
        id: initialFood?.id,
        mealType,
        name: name.trim(),
        amount: amount.trim(),
        dataKind,
        confidence: dataKind === 'exact' ? 'high' : confidence,
        nutrition: { caloriesKcal: calories, proteinG: protein, carbsG: carbs, fatG: fat },
        micronutrients: micronutrients.split(/[,，、]/).map((item) => item.trim()).filter(Boolean),
        source: 'platform',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="modal food-modal enter" role="dialog" aria-modal="true" aria-label="记录饮食" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <div><span className="section-label">饮食记录</span><h2>{initialFood ? '编辑实际摄入' : '记录实际吃了什么'}</h2></div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭"><X size={18} /></button>
        </div>
        <div className="form-grid">
          <label>餐次<select value={mealType} onChange={(event) => setMealType(event.target.value)}>
            {Object.entries(mealTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>数据类型<select value={dataKind} onChange={(event) => setDataKind(event.target.value)}>
            <option value="estimated">估算或范围</option><option value="exact">包装或称重数据</option>
          </select></label>
          <label className="wide">食物或餐食<input value={name} onChange={(event) => setName(event.target.value)} placeholder="例如：鸡胸肉、菠菜和糙米饭" autoFocus /></label>
          <label className="wide">份量<input value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="例如：一盒；或鸡胸肉 120g、糙米饭 150g" /></label>
          <label>热量（kcal）<input inputMode="decimal" value={calories} onChange={(event) => setCalories(event.target.value)} placeholder={dataKind === 'exact' ? '520' : '450-550'} /></label>
          <label>蛋白质（g）<input inputMode="decimal" value={protein} onChange={(event) => setProtein(event.target.value)} placeholder={dataKind === 'exact' ? '42' : '35-45'} /></label>
          <label>碳水（g）<input inputMode="decimal" value={carbs} onChange={(event) => setCarbs(event.target.value)} placeholder={dataKind === 'exact' ? '55' : '45-60'} /></label>
          <label>脂肪（g）<input inputMode="decimal" value={fat} onChange={(event) => setFat(event.target.value)} placeholder={dataKind === 'exact' ? '14' : '10-18'} /></label>
          {dataKind === 'estimated' && <label>估算置信度<select value={confidence} onChange={(event) => setConfidence(event.target.value)}><option value="high">高</option><option value="medium">中</option><option value="low">低</option></select></label>}
          <label className={dataKind === 'estimated' ? '' : 'wide'}>营养线索<input value={micronutrients} onChange={(event) => setMicronutrients(event.target.value)} placeholder="维生素 C、镁、钾" /></label>
        </div>
        <p className="form-help">没有可靠数值可以留空。估算数据支持输入区间，不会被显示成精确值。</p>
        <button className="primary-button full" type="button" onClick={handleSave} disabled={saving || !name.trim()}><Check size={18} />{saving ? '正在保存' : '保存饮食记录'}</button>
      </section>
    </div>
  )
}

function QuickLogModal({ initialFacts, todayPlan, onClose, onSave }) {
  const [steps, setSteps] = useState(initialFacts.steps || '')
  const [sleepMinutes, setSleepMinutes] = useState(initialFacts.sleepMinutes || '')
  const [sleepScore, setSleepScore] = useState(initialFacts.sleepScore || '')
  const [notes, setNotes] = useState(initialFacts.notes || '')
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    try {
      setSaving(true)
      await onSave({
        steps,
        sleepMinutes,
        sleepScore,
        notes,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="modal enter" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <div>
            <span className="section-label">快速补记</span>
            <h2>记录今天的关键事实</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </div>
        <div className="form-grid">
          <label>
            步数
            <input inputMode="numeric" value={steps} onChange={(event) => setSteps(event.target.value)} />
          </label>
          <label>
            睡眠时长（分钟）
            <input inputMode="numeric" value={sleepMinutes} onChange={(event) => setSleepMinutes(event.target.value)} />
          </label>
          <label>
            睡眠评分
            <input inputMode="numeric" value={sleepScore} onChange={(event) => setSleepScore(event.target.value)} />
          </label>
          <label>
            今日训练
            <input value={todayPlan.title} readOnly />
          </label>
          <label className="wide">
            备注
            <textarea value={notes} onChange={(event) => setNotes(event.target.value)} />
          </label>
        </div>
        <button className="primary-button full" type="button" onClick={handleSave} disabled={saving}>
          <Check size={18} />
          {saving ? '正在保存' : '保存到 Obsidian'}
        </button>
      </section>
    </div>
  )
}

function DeviationModal({ initialDeviation, date, onClose, onSave }) {
  const [missedWorkout, setMissedWorkout] = useState(Boolean(initialDeviation?.missedWorkout))
  const [indulgentMeal, setIndulgentMeal] = useState(Boolean(initialDeviation?.indulgentMeal))
  const [note, setNote] = useState(initialDeviation?.note || '')
  const [saving, setSaving] = useState(false)
  const canSave = missedWorkout || indulgentMeal || note.trim()

  const handleSave = async () => {
    if (!canSave) return
    setSaving(true)
    try {
      await onSave({ missedWorkout, indulgentMeal, note: note.trim() })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="modal deviation-modal enter" role="dialog" aria-modal="true" aria-label="记录计划偏差" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <div><span className="section-label">计划偏差</span><h2>记录 {date} 的变化</h2></div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭"><X size={18} /></button>
        </div>
        <div className="deviation-options">
          <label><input type="checkbox" checked={missedWorkout} onChange={(event) => setMissedWorkout(event.target.checked)} /><span><strong>训练未按计划完成</strong><small>漏练、少做或临时改成其他训练</small></span></label>
          <label><input type="checkbox" checked={indulgentMeal} onChange={(event) => setIndulgentMeal(event.target.checked)} /><span><strong>出现计划外饮食</strong><small>放纵餐、聚餐或明显超出原计划</small></span></label>
        </div>
        <label className="standalone-field">具体情况<textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="例如：加班没有训练；晚餐聚餐吃了火锅" /></label>
        <p className="form-help"><Info size={14} />这里只记录事实。影响判断会在下一次 Codex 评估后更新，不会自动编造结论。</p>
        <button className="primary-button full" type="button" onClick={handleSave} disabled={saving || !canSave}><Check size={18} />{saving ? '正在保存' : '保存偏差记录'}</button>
      </section>
    </div>
  )
}

function AppleHealthImportModal({ readOnlyMode, dataMode, folderHandle, todayDate, onClose, onImported }) {
  const [preview, setPreview] = useState(null)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')

  const handleFile = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    setStatus('previewing')
    setError('')
    try {
      if (dataMode === 'folder') {
        setPreview(await readAppleHealthFile(file))
        setStatus('ready')
        return
      }
      const response = await fetch('/api/apple-health/preview', {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'X-Upload-Filename': encodeURIComponent(file.name),
        },
        body: file,
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || '无法读取健康数据')
      setPreview(payload)
      setStatus('ready')
    } catch (caught) {
      setError(caught.message || '导入预览失败')
      setStatus('idle')
    }
  }

  const confirmImport = async () => {
    if (!preview?.records?.length) return
    setStatus('importing')
    setError('')
    try {
      if (dataMode === 'folder') {
        onImported(await importFolderHealthRecords(folderHandle, preview.records, todayDate))
        return
      }
      const response = await fetch('/api/apple-health/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: preview.records }),
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || '写入健康数据失败')
      onImported(payload)
    } catch (caught) {
      setError(caught.message || '导入失败')
      setStatus('ready')
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="modal health-import-modal enter" role="dialog" aria-modal="true" aria-label="导入 Apple 健康数据" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <div><span className="section-label icon-label"><Apple size={14} />Apple 健康</span><h2>导入步数与睡眠</h2></div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭"><X size={18} /></button>
        </div>
        {readOnlyMode ? (
          <div className="inline-empty import-readonly"><Info size={18} /><span>公开展示版不能读取或写入你的本机健康数据。请使用本机地址导入。</span></div>
        ) : (
          <>
            {!preview && (
              <label className="upload-dropzone">
                <Upload size={22} />
                <strong>{status === 'previewing' ? '正在读取健康数据' : '选择 Apple 健康导出文件'}</strong>
                <span>支持健康 App 导出的 ZIP，或其中的 export.xml</span>
                <input type="file" accept=".zip,.xml,application/zip,text/xml,application/xml" onChange={handleFile} disabled={status === 'previewing'} />
              </label>
            )}
            {preview && (
              <div className="import-preview">
                <div className="import-summary"><strong>识别到 {preview.records.length} 天记录</strong><span>{preview.dateRange.start} 至 {preview.dateRange.end}</span></div>
                <div className="import-list">
                  {preview.records.slice(-7).reverse().map((record) => (
                    <div key={record.date}><strong>{record.date}</strong><span>{record.steps ? `${formatSteps(record.steps)} 步` : '无步数'} · {record.sleepMinutes ? formatSleep(record.sleepMinutes) : '无睡眠'}</span></div>
                  ))}
                </div>
                {preview.omittedRecords > 0 && <p className="form-help"><Info size={14} />为避免一次写入过多数据，只会导入最近 90 天。</p>}
              </div>
            )}
            {error && <p className="import-error">{error}</p>}
            <p className="form-help"><Info size={14} />原始导出文件只在当前浏览器临时读取，不会上传或保存；仅合并步数与睡眠，不覆盖训练、饮食和备注。</p>
            {preview ? <button className="primary-button full" type="button" onClick={confirmImport} disabled={status === 'importing'}><Check size={18} />{status === 'importing' ? '正在写入' : `确认导入 ${preview.records.length} 天数据`}</button> : null}
          </>
        )}
      </section>
    </div>
  )
}

function EnvironmentBanner({ mode, folderName, error, onConnect, onDisconnect }) {
  const content = {
    loading: { title: '正在确认数据模式', detail: '页面加载完成后再进行记录。' },
    local: { title: '本机数据模式', detail: '修改会保存到你的 Obsidian 运动健康日志。' },
    folder: { title: 'iCloud 数据已连接', detail: `${folderName || '运动健康'}中的修改会直接保存到 Markdown。` },
    demo: { title: '尚未连接个人数据', detail: error || '当前显示示例数据，连接 iCloud 文件夹后即可读取和保存。' },
  }[mode]
  return <div className={`environment-banner mode-${mode}`}>
    <Info size={15} />
    <strong>{content.title}</strong>
    <span>{content.detail}</span>
    {mode === 'folder' ? (
      <button className="banner-action" type="button" onClick={onDisconnect}>断开</button>
    ) : mode === 'demo' && supportsLocalFolder() ? (
      <button className="banner-action primary" type="button" onClick={onConnect}><FolderOpen size={14} />连接数据文件夹</button>
    ) : null}
  </div>
}

function App() {
  const [activePage, setActivePage] = useState('today')
  const [currentDate, setCurrentDate] = useState(() => getShanghaiDate())
  const [todayDate, setTodayDate] = useState(() => getShanghaiDate())
  const [todayData, setTodayData] = useState(null)
  const [progressData, setProgressData] = useState(null)
  const [checkedExercises, setCheckedExercises] = useState({})
  const [checkedMeals, setCheckedMeals] = useState({})
  const [foods, setFoods] = useState([])
  const [dailyFacts, setDailyFacts] = useState({ steps: '', sleepMinutes: '', sleepScore: '', notes: '', deviations: null })
  const [recordStatus, setRecordStatus] = useState('idle')
  const [recordError, setRecordError] = useState('')
  const [dataMode, setDataMode] = useState('loading')
  const [folderHandle, setFolderHandle] = useState(undefined)
  const [folderError, setFolderError] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [foodModal, setFoodModal] = useState(null)
  const [healthImportOpen, setHealthImportOpen] = useState(false)
  const [deviationOpen, setDeviationOpen] = useState(false)
  const [celebrate, setCelebrate] = useState(false)

  const todayPlan = useMemo(() => getTrainingPlan(todayDate), [todayDate])
  const plannedMeals = useMemo(() => plannedMealsFromApi(todayData?.meals), [todayData])
  const readOnlyMode = !['local', 'folder'].includes(dataMode)
  const phaseStatus = useMemo(() => getPhaseStatus(currentDate, progressData?.goal), [currentDate, progressData])

  useEffect(() => {
    const refreshDate = () => {
      const nextCurrentDate = getShanghaiDate()
      setCurrentDate((previousCurrentDate) => {
        setTodayDate((selectedDate) => (selectedDate === previousCurrentDate ? nextCurrentDate : selectedDate))
        return nextCurrentDate
      })
    }
    const timer = window.setInterval(refreshDate, 60_000)
    window.addEventListener('focus', refreshDate)
    document.addEventListener('visibilitychange', refreshDate)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshDate)
      document.removeEventListener('visibilitychange', refreshDate)
    }
  }, [])

  useEffect(() => {
    let alive = true
    restoreHealthFolder()
      .then((handle) => { if (alive) setFolderHandle(handle) })
      .catch(() => { if (alive) setFolderHandle(null) })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    let alive = true

    async function loadData() {
      const applyData = (today, progress, isReadOnly = false) => {
        const plan = getTrainingPlan(todayDate)
        const entry = today.entry
        const entryFoods = entry?.meals?.foods || []
        setTodayData(today)
        setProgressData(progress)
        setFoods(entryFoods)
        setDataMode(isReadOnly ? 'demo' : 'local')
        setCheckedExercises(entryToChecks(entry, plan.exercises))
        setCheckedMeals({
          lunch: Boolean(entry?.meals?.lunch || entryFoods.some((food) => food.mealType === 'lunch')),
          dinner: Boolean(entry?.meals?.dinner || entryFoods.some((food) => food.mealType === 'dinner')),
        })
        setDailyFacts({
          steps: entry?.steps ? String(entry.steps) : '',
          sleepMinutes: entry?.sleep?.durationMinutes ? String(entry.sleep.durationMinutes) : '',
          sleepScore: entry?.sleep?.score ? String(entry.sleep.score) : '',
          notes: entry?.notes || '',
          deviations: entry?.deviations || null,
        })
      }

      try {
        if (folderHandle) {
          const [today, progress] = await Promise.all([
            getFolderToday(folderHandle, todayDate),
            getFolderProgress(folderHandle),
          ])
          if (!alive) return
          applyData(today, progress, false)
          setDataMode('folder')
          setFolderError('')
          return
        }

        const [todayResponse, progressResponse] = await Promise.all([
          fetch(`/api/today?date=${todayDate}`),
          fetch('/api/progress'),
        ])
        if (!todayResponse.ok || !progressResponse.ok) throw new Error('local api unavailable')
        const today = await todayResponse.json()
        const progress = await progressResponse.json()
        if (!alive) return

        applyData(today, progress, false)
      } catch (error) {
        if (!alive) return
        applyData(makeDemoToday(todayDate), demoProgress, true)
        if (folderHandle) setFolderError(error?.message || '读取文件夹失败，请重新连接。')
        setRecordStatus('readonly')
      }
    }

    if (folderHandle !== undefined) loadData()
    return () => {
      alive = false
    }
  }, [folderHandle, todayDate])

  const connectFolder = async () => {
    try {
      setFolderError('')
      const handle = await connectHealthFolder()
      setDataMode('loading')
      setFolderHandle(handle)
      setRecordStatus('idle')
    } catch (error) {
      if (error?.name !== 'AbortError') setFolderError(error?.message || '连接文件夹失败。')
    }
  }

  const disconnectFolder = async () => {
    await disconnectHealthFolder()
    setFolderHandle(null)
    setFolderError('')
    setDataMode('loading')
  }

  const trainingProgress = useMemo(() => getExerciseProgress(todayPlan.exercises, checkedExercises), [todayPlan.exercises, checkedExercises])

  const planCompletion = useMemo(() => {
    const exerciseProgress = trainingProgress
    const mealDone = plannedMeals.filter((meal) => checkedMeals[meal.id]).length
    const taskCount = exerciseProgress.total + plannedMeals.length
    return taskCount ? Math.round(((exerciseProgress.done + mealDone) / taskCount) * 100) : 0
  }, [checkedMeals, plannedMeals, trainingProgress])

  const recordCompleteness = useMemo(() => {
    const workoutRecorded = todayPlan.exercises.length === 0 || trainingProgress.done > 0 || Boolean(todayData?.entry?.workout)
    const checks = [workoutRecorded, foods.length > 0, Boolean(dailyFacts.steps), Boolean(dailyFacts.sleepMinutes)]
    return Math.round((checks.filter(Boolean).length / checks.length) * 100)
  }, [dailyFacts.sleepMinutes, dailyFacts.steps, foods.length, todayData, todayPlan.exercises.length, trainingProgress.done])

  const healthCards = useMemo(() => {
    const latestSleep = progressData?.summary?.latestSleep
    const steps = dailyFacts.steps || progressData?.summary?.latestSteps
    const sleepMinutes = dailyFacts.sleepMinutes || latestSleep?.durationMinutes
    const sleepScore = dailyFacts.sleepScore || latestSleep?.score

    return [
      {
        label: '步数',
        value: formatSteps(steps),
        detail: dailyFacts.steps ? '今日已记录' : '来自最近记录',
        tone: 'blue',
      },
      {
        label: '睡眠',
        value: formatSleep(sleepMinutes),
        detail: sleepScore ? `评分 ${sleepScore} / 100` : '等待记录',
        tone: 'green',
      },
    ]
  }, [dailyFacts, progressData])

  const persistEntry = async (facts = dailyFacts, closeModal = false) => {
    try {
      setRecordStatus('saving')
      setRecordError('')
      const nextFacts = { ...dailyFacts, ...facts }
      setDailyFacts(nextFacts)

      const completedExercises = todayPlan.exercises
        .filter((exercise) => checkedExercises[exercise.id])
        .map((exercise) => exercise.name)
      const exerciseProgress = getExerciseProgress(todayPlan.exercises, checkedExercises)
      const numberOrNull = (value) => {
        if (value === '' || value === null || value === undefined) return null
        const number = Number(value)
        return Number.isFinite(number) ? number : null
      }

      if (readOnlyMode) {
        setTodayData((current) => ({
          ...(current || makeDemoToday(todayDate)),
          entry: {
            ...((current || makeDemoToday(todayDate)).entry || {}),
            steps: numberOrNull(nextFacts.steps),
            sleep: {
              durationMinutes: numberOrNull(nextFacts.sleepMinutes),
              score: numberOrNull(nextFacts.sleepScore),
            },
            workout: {
              plan: todayPlan.title,
              completed: exerciseProgress.total > 0 && exerciseProgress.done === exerciseProgress.total,
              totalExercises: exerciseProgress.total,
              completedExercises,
            },
            meals: {
              ...Object.fromEntries(plannedMeals.map((meal) => [meal.id, checkedMeals[meal.id] ? meal.meal : null])),
              foods,
            },
            deviations: nextFacts.deviations,
            notes: nextFacts.notes,
            source: 'published-demo',
          },
        }))
        setRecordStatus('readonly')
        if (closeModal) setModalOpen(false)
        return
      }

      const payload = {
        date: todayDate,
        steps: numberOrNull(nextFacts.steps),
        sleep: {
          durationMinutes: numberOrNull(nextFacts.sleepMinutes),
          score: numberOrNull(nextFacts.sleepScore),
        },
        workout: {
          plan: todayPlan.title,
          completed: exerciseProgress.total > 0 && exerciseProgress.done === exerciseProgress.total,
          totalExercises: exerciseProgress.total,
          completedExercises,
        },
        meals: {
          ...Object.fromEntries(plannedMeals.map((meal) => [meal.id, checkedMeals[meal.id] ? meal.meal : null])),
          foods,
        },
        deviations: nextFacts.deviations,
        notes: nextFacts.notes,
        source: dataMode === 'folder' ? 'browser-folder' : 'platform',
      }
      const data = dataMode === 'folder'
        ? await saveFolderDailyEntry(folderHandle, payload)
        : await fetch('/api/daily-entry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }).then(async (response) => {
          if (!response.ok) throw new Error('daily save failed')
          return response.json()
        })
      setTodayData(data.today)
      setProgressData(data.progress)
      setFoods(data.today?.entry?.meals?.foods || [])
      setRecordStatus('saved')
      if (closeModal) setModalOpen(false)
      window.setTimeout(() => setRecordStatus('idle'), 1800)
    } catch (error) {
      setRecordError(error?.message || '保存失败，请重试。')
      setRecordStatus('error')
    }
  }

  const saveFood = async (food) => {
    setRecordStatus('saving')
    setRecordError('')
    try {
      if (readOnlyMode) {
        const nextFood = {
          ...food,
          id: food.id || `demo-food-${Date.now()}`,
          source: 'published-demo',
        }
        const nextFoods = food.id
          ? foods.map((item) => (item.id === food.id ? nextFood : item))
          : [...foods, nextFood]
        setFoods(nextFoods)
        setFoodModal(null)
        setRecordStatus('readonly')
        return
      }

      const data = dataMode === 'folder'
        ? await saveFolderMealEntry(folderHandle, { date: todayDate, food })
        : await fetch('/api/meal-entry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ date: todayDate, food }),
        }).then(async (response) => {
          if (!response.ok) throw new Error('meal save failed')
          return response.json()
        })
      const nextFoods = data.today?.entry?.meals?.foods || []
      setTodayData(data.today)
      setProgressData(data.progress)
      setFoods(nextFoods)
      setCheckedMeals((current) => ({
        ...current,
        lunch: current.lunch || nextFoods.some((item) => item.mealType === 'lunch'),
        dinner: current.dinner || nextFoods.some((item) => item.mealType === 'dinner'),
      }))
      setFoodModal(null)
      setRecordStatus('saved')
      window.setTimeout(() => setRecordStatus('idle'), 1800)
    } catch (error) {
      setRecordError(error?.message || '饮食记录保存失败，请重试。')
      setRecordStatus('error')
    }
  }

  const quickAddFood = async (text) => {
    const hour = new Date().getHours()
    const mealType = hour < 11 ? 'breakfast' : hour < 16 ? 'lunch' : hour < 21 ? 'dinner' : 'snack'
    await saveFood({
      mealType,
      name: text,
      amount: '',
      dataKind: 'estimated',
      confidence: 'low',
      nutrition: {},
      micronutrients: [],
      source: 'platform-quick-entry',
    })
  }

  const deleteFood = async (id) => {
    setRecordStatus('saving')
    setRecordError('')
    try {
      if (readOnlyMode) {
        setFoods((current) => current.filter((food) => food.id !== id))
        setRecordStatus('readonly')
        return
      }

      const data = dataMode === 'folder'
        ? await saveFolderMealEntry(folderHandle, { date: todayDate, action: 'delete', id })
        : await fetch('/api/meal-entry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ date: todayDate, action: 'delete', id }),
        }).then(async (response) => {
          if (!response.ok) throw new Error('meal delete failed')
          return response.json()
        })
      setTodayData(data.today)
      setProgressData(data.progress)
      setFoods(data.today?.entry?.meals?.foods || [])
      setRecordStatus('saved')
      window.setTimeout(() => setRecordStatus('idle'), 1800)
    } catch (error) {
      setRecordError(error?.message || '删除失败，请重试。')
      setRecordStatus('error')
    }
  }

  const toggleExercise = (id) => {
    setCheckedExercises((current) => {
      const exercise = todayPlan.exercises.find((item) => item.id === id)
      const shouldCheck = !current[id]
      const next = { ...current }

      if (exercise?.alternativeGroup && shouldCheck) {
        todayPlan.exercises
          .filter((item) => item.alternativeGroup === exercise.alternativeGroup)
          .forEach((item) => {
            next[item.id] = false
          })
      }
      next[id] = shouldCheck

      const progress = getExerciseProgress(todayPlan.exercises, next)
      if (progress.total > 0 && progress.done === progress.total) {
        setCelebrate(true)
        window.setTimeout(() => setCelebrate(false), 1500)
      }
      return next
    })
  }

  const markTrainingComplete = () => {
    const seenAlternatives = new Set()
    const next = {}
    todayPlan.exercises.forEach((exercise) => {
      if (!exercise.alternativeGroup) {
        next[exercise.id] = true
        return
      }
      const choose = !seenAlternatives.has(exercise.alternativeGroup)
      next[exercise.id] = choose
      seenAlternatives.add(exercise.alternativeGroup)
    })
    setCheckedExercises(next)
    setCelebrate(true)
    window.setTimeout(() => setCelebrate(false), 1500)
  }

  const nav = [
    { id: 'today', label: '今日', icon: CalendarDays },
    { id: 'progress', label: '进展', icon: LineChart },
    { id: 'guide', label: '指导', icon: NotebookPen },
  ]

  return (
    <div className="app-shell" data-live-reload="enabled">
      <aside className="sidebar">
        <div className="brand">
          <span>
            <HeartPulse size={22} />
          </span>
          <strong>训练日志</strong>
        </div>
        <nav>
          {nav.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                className={activePage === item.id ? 'active' : ''}
                type="button"
                onClick={() => setActivePage(item.id)}
                aria-current={activePage === item.id ? 'page' : undefined}
              >
                <Icon size={18} />
                {item.label}
              </button>
            )
          })}
        </nav>
        <div className="sidebar-status">
          <Apple size={18} />
          <div>
            <strong>Apple 健康</strong>
            <p>{dataMode === 'folder' ? 'Markdown 已连接' : readOnlyMode ? '当前为示例数据' : '步数与睡眠可导入'}</p>
          </div>
        </div>
      </aside>

      <div className="content-shell">
        <header className="topbar">
          <div>
            <span>个人运动健康平台</span>
            <strong>{phaseStatus.title}</strong>
          </div>
          <div className="topbar-actions">
            <span>
              <Activity size={16} />
              {phaseStatus.detail}
            </span>
            <span>
              <Award size={16} />
              已累计锻炼 {progressData?.summary?.workoutDays || 0} 天
            </span>
          </div>
        </header>
        <EnvironmentBanner
          mode={dataMode}
          folderName={folderHandle?.name}
          error={folderError}
          onConnect={connectFolder}
          onDisconnect={disconnectFolder}
        />

        {activePage === 'today' && (
          <TodayPage
            todayDate={todayDate}
            currentDate={currentDate}
            weekday={todayPlan.weekday}
            todayPlan={todayPlan}
            healthCards={healthCards}
            checkedExercises={checkedExercises}
            checkedMeals={checkedMeals}
            onExerciseToggle={toggleExercise}
            onMealToggle={(id) => setCheckedMeals((current) => ({ ...current, [id]: !current[id] }))}
            onOpenLog={() => setModalOpen(true)}
            onSave={() => persistEntry()}
            planCompletion={planCompletion}
            recordCompleteness={recordCompleteness}
            trainingProgress={trainingProgress}
            recordStatus={recordStatus}
            recordError={recordError}
            todayData={todayData}
            plannedMeals={plannedMeals}
            foods={foods}
            onAddFood={() => setFoodModal({ mode: 'create' })}
            onQuickFood={quickAddFood}
            onEditFood={(food) => setFoodModal({ mode: 'edit', food })}
            onDeleteFood={deleteFood}
            onOpenHealthImport={() => setHealthImportOpen(true)}
            onMarkTrainingComplete={markTrainingComplete}
            onOpenYesterday={() => setTodayDate(dateOffset(todayDate, -1))}
            onRecordDeviation={() => setDeviationOpen(true)}
            onChangeDate={setTodayDate}
            phaseStatus={phaseStatus}
            readOnlyMode={readOnlyMode}
            healthImportAvailable={!readOnlyMode}
          />
        )}
        {activePage === 'progress' && <ProgressPage progressData={progressData} />}
        {activePage === 'guide' && <GuidePage todayPlan={getTrainingPlan(currentDate)} plannedMeals={todayDate === currentDate ? plannedMeals : plannedMealsFromApi(null)} />}
      </div>

      {modalOpen && (
        <QuickLogModal
          initialFacts={dailyFacts}
          todayPlan={todayPlan}
          onClose={() => setModalOpen(false)}
          onSave={(facts) => persistEntry(facts, true)}
        />
      )}
      {foodModal && (
        <FoodLogModal
          initialFood={foodModal.food}
          onClose={() => setFoodModal(null)}
          onSave={saveFood}
        />
      )}
      {deviationOpen && (
        <DeviationModal
          date={todayDate}
          initialDeviation={dailyFacts.deviations}
          onClose={() => setDeviationOpen(false)}
          onSave={async (deviations) => {
            await persistEntry({ deviations })
            setDeviationOpen(false)
          }}
        />
      )}
      {healthImportOpen && (
        <AppleHealthImportModal
          readOnlyMode={readOnlyMode}
          dataMode={dataMode}
          folderHandle={folderHandle}
          todayDate={todayDate}
          onClose={() => setHealthImportOpen(false)}
          onImported={(data) => {
            setTodayData(data.today)
            setProgressData(data.progress)
            const entry = data.today?.entry
            setDailyFacts((current) => ({
              ...current,
              steps: entry?.steps ? String(entry.steps) : current.steps,
              sleepMinutes: entry?.sleep?.durationMinutes ? String(entry.sleep.durationMinutes) : current.sleepMinutes,
              sleepScore: entry?.sleep?.score ? String(entry.sleep.score) : current.sleepScore,
            }))
            setRecordStatus('saved')
            setHealthImportOpen(false)
            window.setTimeout(() => setRecordStatus('idle'), 2200)
          }}
        />
      )}
      {celebrate && <div className="completion-toast">今日训练完成</div>}
    </div>
  )
}

export default App
