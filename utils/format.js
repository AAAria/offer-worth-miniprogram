/** 展示格式化 */

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v)
}

/** 金额：≥1 万显示「x.x 万」，否则显示「x 元」 */
function formatMoney(yuan) {
  if (!isNum(yuan)) return '—'
  const sign = yuan < 0 ? '-' : ''
  const abs = Math.abs(yuan)
  if (abs >= 10000) return sign + (abs / 10000).toFixed(1) + ' 万'
  return sign + Math.round(abs) + ' 元'
}

/** 时薪 */
function formatHourly(v) {
  if (!isNum(v)) return '—'
  return v.toFixed(1) + ' 元/时'
}

/** 小时数 */
function formatHours(h) {
  if (!isNum(h)) return '—'
  return Math.round(h) + ' 小时'
}

/** 天数 */
function formatDays(d) {
  if (!isNum(d)) return '—'
  return Math.round(d) + ' 天'
}

/** 百分比（入参为 0–1） */
function formatPercent(v) {
  if (!isNum(v)) return '—'
  return (v * 100).toFixed(0) + '%'
}

/** 得分 */
function formatScore(v) {
  if (!isNum(v)) return '—'
  return v.toFixed(1)
}

/** 得分差，带正负号 */
function formatScoreDiff(v) {
  if (!isNum(v)) return '—'
  return (v > 0 ? '+' : '') + v.toFixed(1)
}

/** 环境档位 → 中文标签 */
function envLabel(v, levels, labels) {
  const idx = Math.round((v - levels[0]) / (levels[1] - levels[0]))
  return labels[Math.max(0, Math.min(labels.length - 1, idx))]
}

module.exports = {
  isNum,
  formatMoney,
  formatHourly,
  formatHours,
  formatDays,
  formatPercent,
  formatScore,
  formatScoreDiff,
  envLabel
}
