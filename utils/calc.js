/**
 * 计算内核：指标 → 5 维评分 → 综合分 → 时薪表
 *
 * 约定：
 * - 全部采用**税前口径**：不计算个税与社保，公积金按个人与单位等额缴存双边计入税前年收入
 * - 金额单位一律为「元」，比例一律为「百分数」（如 fundRatePercent = 8 表示 8%）
 * - 法定假按固定天数计入年工作日，不作为可填字段
 * - 所有除法都做了分母保护，不会产生 Infinity / NaN
 */

const { DIMS, EMPLOYER_TYPES, STABILITY_RANGE, ENV_FIELDS, FUND_RATE } = require('./constants')
const { isNum, formatMoney, formatHourly, formatHours, formatDays } = require('./format')

/**
 * 评分锚点：[指标值, 得分]，按指标值升序排列，区间外截断
 * 绝对锚点而非两份 offer 互相归一化 —— 否则「两份都很差」也会显示成 100 vs 0
 */
const ANCHORS = {
  income: [[0, 0], [100000, 20], [300000, 60], [600000, 90], [1000000, 100]],
  hourly: [[0, 0], [30, 20], [80, 60], [150, 90], [250, 100]],
  // 工作生活平衡为反向指标：年总投入时间越少分越高
  wlb: [[1700, 100], [2000, 90], [2500, 60], [3500, 20], [5000, 0]]
}

/** 法定假天数（中国法定节假日），固定值，不作为可填字段 */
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

function isBlank(v) {
  return v === '' || v === null || v === undefined
}

/** 默认单份 offer（表单初始值） */
function defaultOffer() {
  return {
    company: '',
    role: '',
    city: '',
    grossMonthly: '',
    // 年度奖金选填：填具体金额（元），留空表示 0
    annualBonus: '',
    fundRatePercent: FUND_RATE.defaultPercent,
    workDaysPerWeek: 5,
    dailyWorkHours: 8,
    dailyOvertimeHours: 0,
    hasOvertimePay: false,
    overtimeHourlyRate: '',
    dailyCommuteHours: 1,
    wfhDaysPerWeek: 0,
    annualLeave: 5,
    paidSickLeave: 0,
    workEnvironment: 1.0,
    leadership: 1.0,
    teamwork: 1.0,
    canteen: 1.0,
    employerType: 'private'
  }
}

function defaultWeights() {
  return { income: 100, hourly: 100, wlb: 100, environment: 100, stability: 100 }
}

/**
 * 年度奖金（元）：选填，留空按 0 处理。
 * 兼容旧草稿 / 历史里的「倍数」写法：倍数 × 月薪换算成金额，与旧口径完全等价。
 */
function normalizeBonus(raw) {
  if (!isBlank(raw.annualBonus)) return toNumber(raw.annualBonus)
  if (!isBlank(raw.bonusMonths)) {
    const months = toNumber(raw.bonusMonths)
    const monthly = toNumber(raw.grossMonthly)
    if (Number.isFinite(months) && Number.isFinite(monthly)) return months * monthly
  }
  return 0
}

/** 表单原始值 → 计算用对象 */
function normalizeOffer(raw) {
  return {
    company: String(raw.company || '').trim(),
    role: String(raw.role || '').trim(),
    city: String(raw.city || '').trim(),
    grossMonthly: toNumber(raw.grossMonthly),
    // 年度奖金可选：填具体金额（元），留空按 0 元处理
    annualBonus: normalizeBonus(raw),
    fundRatePercent: toNumber(raw.fundRatePercent),
    workDaysPerWeek: toNumber(raw.workDaysPerWeek),
    dailyWorkHours: toNumber(raw.dailyWorkHours),
    dailyOvertimeHours: toNumber(raw.dailyOvertimeHours),
    hasOvertimePay: !!raw.hasOvertimePay,
    overtimeHourlyRate: raw.hasOvertimePay ? toNumber(raw.overtimeHourlyRate) : 0,
    dailyCommuteHours: toNumber(raw.dailyCommuteHours),
    wfhDaysPerWeek: toNumber(raw.wfhDaysPerWeek),
    annualLeave: toNumber(raw.annualLeave),
    paidSickLeave: toNumber(raw.paidSickLeave),
    workEnvironment: toNumber(raw.workEnvironment),
    leadership: toNumber(raw.leadership),
    teamwork: toNumber(raw.teamwork),
    canteen: toNumber(raw.canteen),
    employerType: raw.employerType
  }
}

/** 年工作日：52 周 × 每周天数 − 年假 − 法定假（固定） − 病假 × 0.6 */
function workDaysPerYear(offer) {
  const d = 52 * offer.workDaysPerWeek - offer.annualLeave - DEFAULT_PUBLIC_HOLIDAYS - offer.paidSickLeave * 0.6
  return Math.max(d, 0)
}

/** 单份 offer 的全部指标 */
function computeMetrics(offer) {
  const workDays = workDaysPerYear(offer)
  const regularHours = offer.dailyWorkHours * workDays
  const overtimeHours = offer.dailyOvertimeHours * workDays
  // 加班费并入税前年收入；无加班费时加班工时仍进分母（真实稀释时薪）
  const overtimePay = offer.hasOvertimePay ? offer.overtimeHourlyRate * overtimeHours : 0

  const baseAnnual = offer.grossMonthly * 12
  // 年度奖金按填写的具体金额直接并入税前年收入
  const bonusPay = offer.annualBonus
  // 公积金按个人与单位等额缴存计（双边），视为税前收入的一部分
  const annualFund = offer.grossMonthly * (offer.fundRatePercent / 100) * 12
  const grossIncome = baseAnnual + bonusPay + overtimePay + annualFund

  const officeRatio = offer.workDaysPerWeek > 0
    ? clamp(1 - offer.wfhDaysPerWeek / offer.workDaysPerWeek, 0, 1)
    : 0
  const officeDays = workDays * officeRatio
  const commuteHours = offer.dailyCommuteHours * officeDays

  const workHoursTotal = regularHours + overtimeHours
  const annualInput = workHoursTotal + commuteHours
  // 分母保护：分母为 0 时返回 0，由校验层拦截这种输入
  const pureHourly = workHoursTotal > 0 ? grossIncome / workHoursTotal : 0
  const effectiveHourly = annualInput > 0 ? grossIncome / annualInput : 0

  return {
    workDays,
    regularHours,
    overtimeHours,
    overtimePay,
    baseAnnual,
    bonusPay,
    annualFund,
    grossIncome,
    officeDays,
    commuteHours,
    workHoursTotal,
    annualInput,
    pureHourly,
    effectiveHourly
  }
}

/** 5 维得分（0–100） */
function scoreOffer(metrics, offer) {
  let envFactor = 1
  for (let i = 0; i < ENV_FIELDS.length; i++) {
    envFactor *= offer[ENV_FIELDS[i].key]
  }
  const employer = EMPLOYER_TYPES.find(e => e.key === offer.employerType)
  const coef = employer ? employer.coef : 1.0

  return {
    income: clamp(interpolate(metrics.grossIncome, ANCHORS.income), 0, 100),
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
 * @param {object[]} offers [offerA, offerB]（已 normalize）
 * @param {object} rawWeights 原始权重 0–100
 */
function compare(offers, rawWeights) {
  const offerA = offers[0]
  const offerB = offers[1]
  const metricsA = computeMetrics(offerA)
  const metricsB = computeMetrics(offerB)
  const scoresA = scoreOffer(metricsA, offerA)
  const scoresB = scoreOffer(metricsB, offerB)

  const dims = DIMS.map(d => ({
    key: d.key,
    label: d.label,
    scoreA: scoresA[d.key],
    scoreB: scoresB[d.key],
    raw: toNumber(rawWeights[d.key]) || 0,
    weight: 0,
    gap: scoresA[d.key] - scoresB[d.key]
  }))

  // 自动归一化：原始权重为 0 的维度不参与综合分
  const active = dims.filter(d => d.raw > 0)
  const rawSum = active.reduce((s, d) => s + d.raw, 0)
  dims.forEach(d => {
    d.weight = rawSum > 0 ? d.raw / rawSum : 0
  })

  const totalA = active.reduce((s, d) => s + d.weight * d.scoreA, 0)
  const totalB = active.reduce((s, d) => s + d.weight * d.scoreB, 0)
  const winner = Math.abs(totalA - totalB) < 1e-9 ? 'tie' : (totalA > totalB ? 'A' : 'B')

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
    winner
  }
}

/**
 * 时薪表行：{ key, label, a, b, diff, better }；better 为 null 表示不判胜负
 * 只保留推导时薪所需的 5 行：税前年薪 → 年工作日 → 年工时 → 时薪 → 有效时薪
 */
function buildRows(r) {
  const A = r.metricsA
  const B = r.metricsB
  const rows = []

  const add = (key, label, a, b, fmt, higherIsBetter) => {
    const better = higherIsBetter === null ? null : betterOf(a, b, higherIsBetter)
    let diff = '—'
    if (isNum(a) && isNum(b)) {
      const d = a - b
      diff = (d > 0 ? '+' : '') + fmt(d)
    }
    rows.push({ key, label, a: fmt(a), b: fmt(b), diff, better })
  }

  add('grossIncome', '税前年薪', A.grossIncome, B.grossIncome, formatMoney, true)
  add('workDays', '年工作日', A.workDays, B.workDays, formatDays, null)
  add('workHours', '年工时', A.workHoursTotal, B.workHoursTotal, formatHours, false)
  add('pureHourly', '时薪', A.pureHourly, B.pureHourly, formatHourly, true)
  add('effectiveHourly', '有效时薪', A.effectiveHourly, B.effectiveHourly, formatHourly, true)

  return rows
}

// 仅导出页面 / 校验层实际引用的部分；ANCHORS、clamp、interpolate、
// computeMetrics、scoreOffer 等均为模块内部实现，不对外暴露
module.exports = {
  defaultOffer,
  defaultWeights,
  normalizeOffer,
  workDaysPerYear,
  compare,
  buildRows
}
