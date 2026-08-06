import { strFromU8, unzip } from 'fflate'
import { parseAppleHealthXml } from './appleHealthData.js'

const maxImportBytes = 250 * 1024 * 1024

function unzipArchive(bytes) {
  return new Promise((resolve, reject) => {
    unzip(bytes, (error, files) => error ? reject(error) : resolve(files))
  })
}

export async function readAppleHealthFile(file) {
  if (!file) throw new Error('请选择 Apple 健康导出文件。')
  if (file.size > maxImportBytes) throw new Error('导入文件超过 250MB 限制。')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const isXml = file.name.toLowerCase().endsWith('.xml') || strFromU8(bytes.subarray(0, 200)).includes('<HealthData')
  let xml

  if (isXml) {
    xml = strFromU8(bytes)
  } else {
    let files
    try {
      files = await unzipArchive(bytes)
    } catch {
      throw new Error('无法解压文件，请上传健康 App 导出的原始 ZIP 或 export.xml。')
    }
    const exportName = Object.keys(files).find((name) => /(^|\/)export\.xml$/i.test(name))
    if (!exportName) throw new Error('压缩包中没有找到 export.xml。')
    if (files[exportName].byteLength > maxImportBytes) throw new Error('export.xml 超过 250MB 限制。')
    xml = strFromU8(files[exportName])
  }

  const records = parseAppleHealthXml(xml)
  if (!records.length) throw new Error('没有识别到步数或睡眠记录，请确认文件来自健康 App 的“导出所有健康数据”。')
  const recentRecords = records.slice(-90)
  return {
    records: recentRecords,
    totalRecords: records.length,
    omittedRecords: Math.max(0, records.length - recentRecords.length),
    dateRange: { start: records[0].date, end: records.at(-1).date },
  }
}
