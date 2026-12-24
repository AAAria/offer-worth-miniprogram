/**
 * 背景期望年薪（方案 A：不参与 6 维评分，仅作「薪资达成率」参照）
 *
 * ⚠️ 下表为**估算默认值**，非统计数据。
 * 用户可在表单「我的背景」中手动修改期望年薪，修改后以用户值为准。
 */

const { DEGREE_OPTIONS } = require('./constants')

/** 工作年限 → 薪资倍数曲线：[年限上限, 倍数]，线性插值 */
const YEARS_CURVE = [
  [0, 1.0],
  [1, 1.35],
  [3, 1.8],
  [5, 2.3],
  [8, 2.8],
  [10, 3.2],
  [15, 3.5]
]

function clampYears(years) {
  const y = Number(years)
  if (!Number.isFinite(y) || y < 0) return 0
  return Math.min(y, 15)
}

/** 工作年限 → 薪资倍数 */
function yearsMultiplier(years) {
  const y = clampYears(years)
  for (let i = 0; i < YEARS_CURVE.length; i++) {
    const [limit, mult] = YEARS_CURVE[i]
    if (y <= limit) {
      if (i === 0) return mult
      const [prevLimit, prevMult] = YEARS_CURVE[i - 1]
      return prevMult + (mult - prevMult) * (y - prevLimit) / (limit - prevLimit)
    }
  }
  return YEARS_CURVE[YEARS_CURVE.length - 1][1]
}

/**
 * 背景期望年薪（税前，元/年）
 * @param {string} degree 学历 key
 * @param {number} workYears 工作年限
 */
function expectedGross(degree, workYears) {
  const found = DEGREE_OPTIONS.find(d => d.key === degree)
  const base = found ? found.base : 120000
  return Math.round(base * yearsMultiplier(workYears) / 1000) * 1000
}

module.exports = { YEARS_CURVE, yearsMultiplier, expectedGross }
