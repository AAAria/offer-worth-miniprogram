/**
 * 表单校验：硬阻断（不提交）+ 软警告（可提交但提示）
 * 入参为 normalizeOffer 处理后的对象。
 */

const { EMPLOYER_TYPES, ENV_FIELDS, FUND_RATE } = require('./constants')
const { workDaysPerYear } = require('./calc')
const { isNum } = require('./format')

/** 区分「没填」和「填错了」：空值给填写提示，数值越界给范围提示 */
function requiredNumber(value, emptyMsg, rangeMsg, isValid) {
  if (!isNum(value)) return emptyMsg
  return isValid(value) ? '' : rangeMsg
}

/** 校验单份 offer */
function validateOffer(offer) {
  const errors = {}
  const warnings = []

  const set = (field, msg) => { if (msg) errors[field] = msg }

  set('company', offer.company ? '' : '请填写公司名称')
  set('grossMonthly', requiredNumber(offer.grossMonthly, '请填写税前月薪', '税前月薪需大于 0', v => v > 0))
  // 年度奖金选填：留空已在 normalizeOffer 中按 0 元处理，此处只拦非法值与负数
  if (!isNum(offer.annualBonus)) errors.annualBonus = '请填写有效的年度奖金金额，没有则留空'
  else if (offer.annualBonus < 0) errors.annualBonus = '年度奖金不能为负'
  set('fundRatePercent', requiredNumber(
    offer.fundRatePercent,
    '请填写公积金个人比例',
    `公积金比例需在 ${FUND_RATE.minPercent}–${FUND_RATE.maxPercent}% 之间`,
    v => v >= FUND_RATE.minPercent && v <= FUND_RATE.maxPercent
  ))

  set('workDaysPerWeek', requiredNumber(offer.workDaysPerWeek, '请填写每周工作天数', '每周工作天数需在 1–7 天', v => v >= 1 && v <= 7))
  set('dailyWorkHours', requiredNumber(offer.dailyWorkHours, '请填写每天常规工时', '每天常规工时需在 0–24 小时之间', v => v >= 0 && v <= 24))
  set('dailyOvertimeHours', requiredNumber(offer.dailyOvertimeHours, '请填写每天加班小时，没有则填 0', '加班小时不能为负', v => v >= 0))
  if (!errors.dailyWorkHours && !errors.dailyOvertimeHours && offer.dailyWorkHours + offer.dailyOvertimeHours > 24) {
    errors.dailyOvertimeHours = '常规工时 + 加班不能超过 24 小时'
  }
  if (offer.hasOvertimePay) {
    set('overtimeHourlyRate', requiredNumber(offer.overtimeHourlyRate, '请填写每小时加班费', '每小时加班费需大于 0', v => v > 0))
  }
  set('dailyCommuteHours', requiredNumber(offer.dailyCommuteHours, '请填写每天通勤小时', '通勤小时需在 0–24 之间', v => v >= 0 && v <= 24))
  // 一天只有 24 小时：常规工时 + 加班 + 通勤合计不得超过 24 小时
  if (!errors.dailyWorkHours && !errors.dailyOvertimeHours && !errors.dailyCommuteHours
    && offer.dailyWorkHours + offer.dailyOvertimeHours + offer.dailyCommuteHours > 24) {
    errors.dailyCommuteHours = '常规工时 + 加班 + 通勤合计不能超过 24 小时'
  }
  set('wfhDaysPerWeek', requiredNumber(offer.wfhDaysPerWeek, '请填写每周居家办公天数，没有则填 0', '居家办公天数不能为负', v => v >= 0))
  if (!errors.wfhDaysPerWeek && !errors.workDaysPerWeek && offer.wfhDaysPerWeek > offer.workDaysPerWeek) {
    errors.wfhDaysPerWeek = '居家办公天数不能超过每周工作天数'
  }

  set('annualLeave', requiredNumber(offer.annualLeave, '请填写年假天数，没有则填 0', '年假不能为负', v => v >= 0))
  set('paidSickLeave', requiredNumber(offer.paidSickLeave, '请填写带薪病假天数，没有则填 0', '病假不能为负', v => v >= 0))
  if (!errors.annualLeave && !errors.paidSickLeave) {
    if (offer.annualLeave + offer.paidSickLeave > 365) {
      errors.annualLeave = '年假 + 带薪病假不能超过 365 天'
    } else if (!errors.workDaysPerWeek && workDaysPerYear(offer) <= 0) {
      // 年工作日必须 > 0，否则工时为 0、时薪无意义
      errors.annualLeave = '假期扣减后年工作日必须大于 0'
    }
  }

  ENV_FIELDS.forEach(f => {
    set(f.key, requiredNumber(offer[f.key], '请选择环境评分', '环境评分需在 0.8–1.2 之间', v => v >= 0.8 && v <= 1.2))
  })
  if (!EMPLOYER_TYPES.some(e => e.key === offer.employerType)) errors.employerType = '请选择单位性质'

  // —— 软警告 ——
  if (isNum(offer.dailyWorkHours) && isNum(offer.dailyOvertimeHours) && offer.dailyWorkHours + offer.dailyOvertimeHours > 14) {
    warnings.push('每天工时超过 14 小时，请确认是否填错')
  }
  if (isNum(offer.grossMonthly) && (offer.grossMonthly < 1000 || offer.grossMonthly > 1000000)) {
    warnings.push('税前月薪低于 1000 元或高于 100 万元，请确认单位是「元」而不是「万元」')
  }
  if (isNum(offer.annualBonus) && isNum(offer.grossMonthly) && offer.annualBonus > offer.grossMonthly * 24) {
    warnings.push('年度奖金超过 24 个月工资，请确认是否填错')
  }
  if (isNum(offer.dailyCommuteHours) && offer.dailyCommuteHours > 6) {
    warnings.push('每天通勤超过 6 小时')
  }
  if (isNum(offer.fundRatePercent) && offer.fundRatePercent > 0 && offer.fundRatePercent < 5) {
    warnings.push('公积金比例低于常见的 5%')
  }
  if (!errors.annualLeave && !errors.workDaysPerWeek) {
    const d = workDaysPerYear(offer)
    if (d > 0 && d < 100) warnings.push('年工作日不足 100 天，假期扣减可能过多')
  }

  return { errors, warnings }
}

/** 校验权重：不能全为 0 */
function validateWeights(weights) {
  const sum = Object.keys(weights).reduce((s, k) => s + (Number(weights[k]) || 0), 0)
  return { errors: sum > 0 ? {} : { weights: '权重不能全部为 0' }, warnings: [] }
}

/** 整体校验（生成报告前调用） */
function validateAll(offers, weights) {
  const a = validateOffer(offers[0])
  const b = validateOffer(offers[1])
  const w = validateWeights(weights)

  const warnings = []
  a.warnings.forEach(s => warnings.push('Offer A：' + s))
  b.warnings.forEach(s => warnings.push('Offer B：' + s))

  const ok = Object.keys(a.errors).length === 0
    && Object.keys(b.errors).length === 0
    && Object.keys(w.errors).length === 0

  return {
    ok,
    errors: { offerA: a.errors, offerB: b.errors, weights: w.errors },
    warnings
  }
}

// validateWeights 仅被 validateAll 内部使用，不对外导出
module.exports = { validateOffer, validateAll }
