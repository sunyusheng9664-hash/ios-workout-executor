function decodeXmlAttribute(value) {
  return String(value || '')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

function parseXmlAttributes(raw) {
  return Object.fromEntries(
    [...raw.matchAll(/([A-Za-z][\w:-]*)="([^"]*)"/g)].map((match) => [match[1], decodeXmlAttribute(match[2])]),
  )
}

function healthDate(value) {
  return String(value || '').match(/^(\d{4}-\d{2}-\d{2})/)?.[1] || null
}

function minutesBetween(start, end) {
  const startTime = Date.parse(start)
  const endTime = Date.parse(end)
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime <= startTime) return 0
  return Math.round((endTime - startTime) / 60_000)
}

export function parseAppleHealthXml(xml) {
  const rows = new Map()
  const ensure = (date) => {
    if (!rows.has(date)) rows.set(date, { date, steps: 0, sleepMinutes: 0, stepRecords: 0, sleepRecords: 0 })
    return rows.get(date)
  }
  const recordPattern = /<Record\s+([^>]*?)\/?>(?:<\/Record>)?/g
  let match
  while ((match = recordPattern.exec(xml))) {
    const attributes = parseXmlAttributes(match[1])
    const date = healthDate(attributes.startDate || attributes.endDate)
    if (!date) continue
    const row = ensure(date)
    if (attributes.type === 'HKQuantityTypeIdentifierStepCount') {
      const value = Number(attributes.value)
      if (Number.isFinite(value) && value > 0) {
        row.steps += Math.round(value)
        row.stepRecords += 1
      }
    }
    if (attributes.type === 'HKCategoryTypeIdentifierSleepAnalysis') {
      const isAsleep = /Asleep|SleepAnalysisAsleep|HKCategoryValueSleepAnalysisAsleep/i.test(attributes.value || '')
      if (isAsleep) {
        const minutes = minutesBetween(attributes.startDate, attributes.endDate)
        if (minutes > 0 && minutes <= 24 * 60) {
          row.sleepMinutes += minutes
          row.sleepRecords += 1
        }
      }
    }
  }
  return [...rows.values()]
    .filter((row) => row.steps > 0 || row.sleepMinutes > 0)
    .map((row) => ({ ...row, sleepMinutes: Math.min(row.sleepMinutes, 24 * 60) }))
    .sort((a, b) => a.date.localeCompare(b.date))
}
