/**
 * 计算内核：指标 → 6 维评分 → 综合分
 *
 * 约定：
 * - 金额单位一律为「元」，比例一律为「百分数」（如 fundRatePercent = 8 表示 8%）
 * - 所有除法都做了分母保护，不会产生 Infinity / NaN
 */

const { TAX_CONFIG, calcInsurance, calcTax } = require('./tax')
const { DIMS, EMPLOYER_TYPES, STABILITY_RANGE, ENV_FIELDS } = require('./constants')
const { expectedGross: estimateExpected } = require('./expect')
const { isNum, formatMoney, formatHourly, formatHours, formatDays, formatPercent, formatScore, formatScoreDiff } = require('./format')

/**
 * 评分锚点：[指标值, 得分]，按指标值升序排列，区间外截断
 * 绝对锚点而非两份 offer 互相归一化 —— 否则「两份都很差」也会显示成 100 vs 0
 */
const ANCHORS = {
  netIncome: [[0, 0], [100000, 20], [300000, 60], [600000, 90], [1000000, 100]],
  disposable: [[0, 0], [50000, 20], [150000, 60], [300000, 90], [500000, 100]],
  hourly: [[0, 0], [30, 20], [80, 60], [150, 90], [250, 100]],
  // 工作生活平衡为反向指标：年总投入时间越少分越高
  wlb: [[1700, 100], [2000, 90], [2500, 60], [3500, 20], [5000, 0]]
}

/** 法定假默认值（中国法定节假日天数） */
const DEFAULT_PUBLIC_HOLIDAYS = 11

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v))
}

/** 分段线性插值，区间外截断到端点值 */
function interpolate(x, points) {
  if (!isNum(x)) return 0
  const first = points[0]
  const last = points[points.length - 1]
  if (x <= first[0]) return first[1]
  if (x >= last[0]) return last[1]
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1]
    const [x1, y1] = points[i]
    if (x <= x1) return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
  }
  return last[1]
}

function toNumber(v) {
  if (v === '' || v === null || v === undefined) return NaN
  const n = Number(v)
  return Number.isFinite(n) ? n : NaN
}

/** 空值保持为 null（用于可选的生活成本字段） */
function toOptionalNumber(v) {
  if (v === '' || v === null || v === undefined) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : NaN
}

/** 默认单份 offer（表单初始值） */
function defaultOffer() {
  return {
    company: '',
    role: '',
    city: '',
    grossAnnual: '',
    socialBase: '',
    fundBase: '',
    fundRatePercent: TAX_CONFIG.fundRateDefaultPercent,
    specialDeduction: 0,
    workDaysPerWeek: 5,
    dailyWorkHours: 8,
    dailyOvertimeHours: 0,
    hasOvertimePay: false,
    overtimeHourlyRate: '',
    dailyCommuteHours: 1,
    wfhDaysPerWeek: 0,
    annualLeave: 5,
    publicHolidays: DEFAULT_PUBLIC_HOLIDAYS,
    paidSickLeave: 0,
    workEnvironment: 1.0,
    leadership: 1.0,
    teamwork: 1.0,
    canteen: 1.0,
    employerType: 'private',
    monthlyRent: '',
    monthlyTransport: '',
    monthlyFood: '',
    monthlyOther: ''
  }
}

function defaultProfile() {
  return { degree: 'bachelor', workYears: 3, expectedGross: '', expectedTouched: false }
}

function defaultWeights() {
  return { netIncome: 100, disposable: 100, hourly: 100, wlb: 100, environment: 100, stability: 100 }
}

/** 表单原始值 → 计算用对象 */
function normalizeOffer(raw) {
  return {
    company: String(raw.company || '').trim(),
    role: String(raw.role || '').trim(),
    city: String(raw.city || '').trim(),
    grossAnnual: toNumber(raw.grossAnnual),
    socialBase: toNumber(raw.socialBase),
    fundBase: toNumber(raw.fundBase),
    fundRatePercent: toNumber(raw.fundRatePercent),
    specialDeduction: toNumber(raw.specialDeduction),
    workDaysPerWeek: toNumber(raw.workDaysPerWeek),
    dailyWorkHours: toNumber(raw.dailyWorkHours),
    dailyOvertimeHours: toNumber(raw.dailyOvertimeHours),
    hasOvertimePay: !!raw.hasOvertimePay,
    overtimeHourlyRate: raw.hasOvertimePay ? toNumber(raw.overtimeHourlyRate) : 0,
    dailyCommuteHours: toNumber(raw.dailyCommuteHours),
    wfhDaysPerWeek: toNumber(raw.wfhDaysPerWeek),
    annualLeave: toNumber(raw.annualLeave),
    publicHolidays: toNumber(raw.publicHolidays),
    paidSickLeave: toNumber(raw.paidSickLeave),
    workEnvironment: toNumber(raw.workEnvironment),
    leadership: toNumber(raw.leadership),
    teamwork: toNumber(raw.teamwork),
    canteen: toNumber(raw.canteen),
    employerType: raw.employerType,
    monthlyRent: toOptionalNumber(raw.monthlyRent),
    monthlyTransport: toOptionalNumber(raw.monthlyTransport),
    monthlyFood: toOptionalNumber(raw.monthlyFood),
    monthlyOther: toOptionalNumber(raw.monthlyOther)
  }
}

/** 年工作日：52 周 × 每周天数 − 年假 − 法定假 − 病假 × 0.6 */
function workDaysPerYear(offer) {
  const d = 52 * offer.workDaysPerWeek - offer.annualLeave - offer.publicHolidays - offer.paidSickLeave * 0.6
  return Math.max(d, 0)
}

/** 生活成本（年）：四项全填才计入，否则返回 null */
function livingCostPerYear(offer) {
  const keys = ['monthlyRent', 'monthlyTransport', 'monthlyFood', 'monthlyOther']
  for (let i = 0; i < keys.length; i++) {
    if (offer[keys[i]] === null || offer[keys[i]] === undefined) return null
  }
  const monthly = keys.reduce((sum, k) => sum + offer[k], 0)
  return monthly * 12
}

/** 单份 offer 的全部指标 */
function computeMetrics(offer) {
  const workDays = workDaysPerYear(offer)
  const regularHours = offer.dailyWorkHours * workDays
  const overtimeHours = offer.dailyOvertimeHours * workDays
  // 加班费并入税前总收入；无加班费时加班工时仍进分母（真实稀释时薪）
  const overtimePay = offer.hasOvertimePay ? offer.overtimeHourlyRate * overtimeHours : 0
  const grossTotal = offer.grossAnnual + overtimePay

  const officeRatio = offer.workDaysPerWeek > 0
    ? clamp(1 - offer.wfhDaysPerWeek / offer.workDaysPerWeek, 0, 1)
    : 0
  const officeDays = workDays * officeRatio
  const commuteHours = offer.dailyCommuteHours * officeDays

  const ins = calcInsurance(offer.socialBase, offer.fundBase, offer.fundRatePercent)
  const taxable = Math.max(0, grossTotal - ins.total - TAX_CONFIG.basicDeduction - offer.specialDeduction * 12)
  const tax = calcTax(taxable)
  const netAnnual = grossTotal - ins.total - tax

  const workHoursTotal = regularHours + overtimeHours
  const annualInput = workHoursTotal + commuteHours
  // 分母保护：分母为 0 时返回 0，由校验层拦截这种输入
  const pureHourly = workHoursTotal > 0 ? netAnnual / workHoursTotal : 0
  const effectiveHourly = annualInput > 0 ? netAnnual / annualInput : 0

  const livingCost = livingCostPerYear(offer)
  const disposable = livingCost === null ? null : netAnnual - livingCost

  return {
    workDays,
    regularHours,
    overtimeHours,
    overtimePay,
    grossTotal,
    officeDays,
    commuteHours,
    socialInsurance: ins.social,
    fund: ins.fund,
    insurance: ins.total,
    taxable,
    tax,
    netAnnual,
    workHoursTotal,
    annualInput,
    pureHourly,
    effectiveHourly,
    livingCost,
    disposable
  }
}

/** 6 维得分（0–100）；可支配未填时该维为 null */
function scoreOffer(metrics, offer) {
  let envFactor = 1
  for (let i = 0; i < ENV_FIELDS.length; i++) {
    envFactor *= offer[ENV_FIELDS[i].key]
  }
  const employer = EMPLOYER_TYPES.find(e => e.key === offer.employerType)
  const coef = employer ? employer.coef : 1.0

  return {
    netIncome: clamp(interpolate(metrics.netAnnual, ANCHORS.netIncome), 0, 100),
    disposable: metrics.disposable === null ? null : clamp(interpolate(metrics.disposable, ANCHORS.disposable), 0, 100),
    hourly: clamp(interpolate(metrics.effectiveHourly, ANCHORS.hourly), 0, 100),
    wlb: clamp(interpolate(metrics.annualInput, ANCHORS.wlb), 0, 100),
    environment: clamp(50 + (envFactor - 1) * 80, 0, 100),
    stability: clamp((coef - STABILITY_RANGE.min) / (STABILITY_RANGE.max - STABILITY_RANGE.min) * 100, 0, 100)
  }
}

function betterOf(a, b, higherIsBetter) {
  if (!isNum(a) || !isNum(b)) return null
  if (Math.abs(a - b) < 1e-9) return 'tie'
  const aBetter = higherIsBetter ? a > b : a < b
  return aBetter ? 'A' : 'B'
}

/**
 * 核心对比
 * @param {object} profile 我的背景
 * @param {object[]} offers [offerA, offerB]（已 normalize）
 * @param {object} rawWeights 原始权重 0–100
 */
function compare(profile, offers, rawWeights) {
  const offerA = offers[0]
  const offerB = offers[1]
  const metricsA = computeMetrics(offerA)
  const metricsB = computeMetrics(offerB)
  const scoresA = scoreOffer(metricsA, offerA)
  const scoresB = scoreOffer(metricsB, offerB)

  const dims = DIMS.map(d => {
    const scoreA = scoresA[d.key]
    const scoreB = scoresB[d.key]
    return {
      key: d.key,
      label: d.label,
      scoreA,
      scoreB,
      raw: toNumber(rawWeights[d.key]) || 0,
      available: scoreA !== null && scoreB !== null,
      weight: 0,
      gap: scoreA !== null && scoreB !== null ? scoreA - scoreB : null
    }
  })

  // 可支配未填 → 该维度剔除，剩余维度按比例重新归一化
  const active = dims.filter(d => d.available && d.raw > 0)
  const rawSum = active.reduce((s, d) => s + d.raw, 0)
  dims.forEach(d => {
    d.weight = d.available && rawSum > 0 ? d.raw / rawSum : 0
  })

  const totalA = active.reduce((s, d) => s + d.weight * d.scoreA, 0)
  const totalB = active.reduce((s, d) => s + d.weight * d.scoreB, 0)
  const winner = Math.abs(totalA - totalB) < 1e-9 ? 'tie' : (totalA > totalB ? 'A' : 'B')

  // 背景期望年薪（方案 A：仅作薪资达成率参照，不参与评分）
  const expected = isNum(Number(profile.expectedGross)) && Number(profile.expectedGross) > 0
    ? Number(profile.expectedGross)
    : estimateExpected(profile.degree, profile.workYears)

  return {
    nameA: offerA.company || 'Offer A',
    nameB: offerB.company || 'Offer B',
    metricsA,
    metricsB,
    scoresA,
    scoresB,
    dims,
    totalA,
    totalB,
    gap: totalA - totalB,
    winner,
    expected,
    attainmentA: expected > 0 ? metricsA.grossTotal / expected : null,
    attainmentB: expected > 0 ? metricsB.grossTotal / expected : null,
    disposableAvailable: dims.find(d => d.key === 'disposable').available
  }
}

/** 明细表行：{ key, group, label, a, b, diff, better }；better 为 null 表示不判胜负 */
function buildRows(r) {
  const A = r.metricsA
  const B = r.metricsB
  const rows = []

  const add = (group, label, a, b, fmt, higherIsBetter, key) => {
    const better = higherIsBetter === null ? null : betterOf(a, b, higherIsBetter)
    let diff = '—'
    if (isNum(a) && isNum(b)) {
      const d = a - b
      diff = (d > 0 ? '+' : '') + fmt(d)
    }
    rows.push({ key: key || group + ':' + label, group, label, a: fmt(a), b: fmt(b), diff, better })
  }

  add('收入', '税前年总收入', A.grossTotal, B.grossTotal, formatMoney, null)
  add('收入', '其中加班费', A.overtimePay, B.overtimePay, formatMoney, null)
  add('收入', '五险一金（个人）', A.insurance, B.insurance, formatMoney, null)
  add('收入', '个人所得税', A.tax, B.tax, formatMoney, null)
  add('收入', '税后年收入', A.netAnnual, B.netAnnual, formatMoney, true)
  add('收入', '薪资达成率', r.attainmentA, r.attainmentB, formatPercent, true)

  add('时间', '年工作日', A.workDays, B.workDays, formatDays, true)
  add('时间', '年工时', A.workHoursTotal, B.workHoursTotal, formatHours, false)
  add('时间', '年通勤时间', A.commuteHours, B.commuteHours, formatHours, false)

  add('时薪', '纯工时时薪', A.pureHourly, B.pureHourly, formatHourly, true)
  add('时薪', '有效时薪', A.effectiveHourly, B.effectiveHourly, formatHourly, true)

  add('可支配', '生活成本（年）', A.livingCost, B.livingCost, formatMoney, null)
  add('可支配', '可支配收入', A.disposable, B.disposable, formatMoney, true)

  // 维度得分行加「（得分）」后缀，避免与上方金额行同名导致 wx:key 重复
  r.dims.forEach(d => {
    add('维度得分', d.label + '（得分）', d.scoreA, d.scoreB, formatScore, true, 'score:' + d.key)
  })

  add('维度得分', '综合分', r.totalA, r.totalB, formatScore, true, 'score:total')
  return rows
}

module.exports = {
  ANCHORS,
  DEFAULT_PUBLIC_HOLIDAYS,
  clamp,
  interpolate,
  defaultOffer,
  defaultProfile,
  defaultWeights,
  normalizeOffer,
  workDaysPerYear,
  computeMetrics,
  scoreOffer,
  compare,
  buildRows
}
