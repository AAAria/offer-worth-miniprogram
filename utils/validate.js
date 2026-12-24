/**
 * 表单校验：硬阻断（不提交）+ 软警告（可提交但提示）
 * 入参为 normalizeOffer / normalizeProfile 处理后的对象。
 */

const { TAX_CONFIG } = require('./tax')
const { EMPLOYER_TYPES, ENV_FIELDS, DEGREE_OPTIONS } = require('./constants')
const { workDaysPerYear } = require('./calc')

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v)
}

const LIVING_KEYS = ['monthlyRent', 'monthlyTransport', 'monthlyFood', 'monthlyOther']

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
  set('grossAnnual', requiredNumber(offer.grossAnnual, '请填写税前基本年薪', '税前基本年薪需大于 0', v => v > 0))
  set('socialBase', requiredNumber(offer.socialBase, '请填写社保基数', '社保基数需大于 0', v => v > 0))
  set('fundBase', requiredNumber(offer.fundBase, '请填写公积金基数', '公积金基数需大于 0', v => v > 0))
  set('fundRatePercent', requiredNumber(
    offer.fundRatePercent,
    '请填写公积金个人比例',
    `公积金比例需在 ${TAX_CONFIG.fundRateMinPercent}–${TAX_CONFIG.fundRateMaxPercent}% 之间`,
    v => v >= TAX_CONFIG.fundRateMinPercent && v <= TAX_CONFIG.fundRateMaxPercent
  ))
  set('specialDeduction', requiredNumber(offer.specialDeduction, '请填写专项附加扣除，没有则填 0', '专项附加扣除不能为负', v => v >= 0))

  set('workDaysPerWeek', requiredNumber(offer.workDaysPerWeek, '请填写每周工作天数', '每周工作天数需在 1–7 天', v => v >= 1 && v <= 7))
  set('dailyWorkHours', requiredNumber(offer.dailyWorkHours, '请填写每天常规工时', '每天常规工时不能为负', v => v >= 0))
  set('dailyOvertimeHours', requiredNumber(offer.dailyOvertimeHours, '请填写每天加班小时，没有则填 0', '加班小时不能为负', v => v >= 0))
  if (!errors.dailyWorkHours && !errors.dailyOvertimeHours && offer.dailyWorkHours + offer.dailyOvertimeHours > 24) {
    errors.dailyOvertimeHours = '常规工时 + 加班不能超过 24 小时'
  }
  if (offer.hasOvertimePay) {
    set('overtimeHourlyRate', requiredNumber(offer.overtimeHourlyRate, '请填写每小时加班费', '每小时加班费需大于 0', v => v > 0))
  }
  set('dailyCommuteHours', requiredNumber(offer.dailyCommuteHours, '请填写每天通勤小时', '通勤小时需在 0–24 之间', v => v >= 0 && v <= 24))
  set('wfhDaysPerWeek', requiredNumber(offer.wfhDaysPerWeek, '请填写每周居家办公天数，没有则填 0', '居家办公天数不能为负', v => v >= 0))
  if (!errors.wfhDaysPerWeek && !errors.workDaysPerWeek && offer.wfhDaysPerWeek > offer.workDaysPerWeek) {
    errors.wfhDaysPerWeek = '居家办公天数不能超过每周工作天数'
  }

  set('annualLeave', requiredNumber(offer.annualLeave, '请填写年假天数，没有则填 0', '年假不能为负', v => v >= 0))
  set('publicHolidays', requiredNumber(offer.publicHolidays, '请填写法定假天数', '法定假不能为负', v => v >= 0))
  set('paidSickLeave', requiredNumber(offer.paidSickLeave, '请填写带薪病假天数，没有则填 0', '病假不能为负', v => v >= 0))
  if (!errors.annualLeave && !errors.publicHolidays && !errors.paidSickLeave) {
    if (offer.annualLeave + offer.publicHolidays + offer.paidSickLeave > 365) {
      errors.annualLeave = '年假 + 法定假 + 病假不能超过 365 天'
    } else if (!errors.workDaysPerWeek && workDaysPerYear(offer) <= 0) {
      // 年工作日必须 > 0，否则工时为 0、时薪无意义
      errors.annualLeave = '假期扣减后年工作日必须大于 0'
    }
  }

  ENV_FIELDS.forEach(f => {
    set(f.key, requiredNumber(offer[f.key], '请选择环境评分', '环境评分需在 0.8–1.2 之间', v => v >= 0.8 && v <= 1.2))
  })
  if (!EMPLOYER_TYPES.some(e => e.key === offer.employerType)) errors.employerType = '请选择单位性质'

  // 生活成本：四项全填或全不填
  const filled = LIVING_KEYS.filter(k => offer[k] !== null && offer[k] !== undefined)
  if (filled.length > 0 && filled.length < LIVING_KEYS.length) {
    LIVING_KEYS.forEach(k => {
      if (offer[k] === null || offer[k] === undefined) errors[k] = '生活成本四项需全部填写，或全部留空'
    })
  }
  filled.forEach(k => {
    if (!isNum(offer[k])) errors[k] = '请填写有效金额'
    else if (offer[k] < 0) errors[k] = '金额不能为负'
  })

  // —— 软警告 ——
  if (isNum(offer.dailyWorkHours) && isNum(offer.dailyOvertimeHours) && offer.dailyWorkHours + offer.dailyOvertimeHours > 14) {
    warnings.push('每天工时超过 14 小时，请确认是否填错')
  }
  if (isNum(offer.grossAnnual) && (offer.grossAnnual < 10000 || offer.grossAnnual > 20000000)) {
    warnings.push('税前年薪低于 1 万或高于 2000 万，请确认单位是「元」而不是「万元」')
  }
  if (isNum(offer.dailyCommuteHours) && offer.dailyCommuteHours > 6) {
    warnings.push('每天通勤超过 6 小时')
  }
  if (isNum(offer.fundRatePercent) && offer.fundRatePercent > 0 && offer.fundRatePercent < 5) {
    warnings.push('公积金比例低于常见的 5%')
  }
  if (isNum(offer.grossAnnual) && isNum(offer.socialBase) && offer.socialBase > offer.grossAnnual / 12 * 3) {
    warnings.push('社保基数超过月薪 3 倍，可能高于当地封顶线，请手动确认')
  }
  if (!errors.annualLeave && !errors.workDaysPerWeek) {
    const d = workDaysPerYear(offer)
    if (d > 0 && d < 100) warnings.push('年工作日不足 100 天，假期扣减可能过多')
  }

  return { errors, warnings }
}

/** 校验我的背景 */
function validateProfile(profile) {
  const errors = {}
  if (!DEGREE_OPTIONS.some(d => d.key === profile.degree)) errors.degree = '请选择学历'
  const yearsMsg = requiredNumber(profile.workYears, '请填写工作年限', '工作年限需在 0–50 年', v => v >= 0 && v <= 50)
  if (yearsMsg) errors.workYears = yearsMsg
  const expected = Number(profile.expectedGross)
  if (!Number.isFinite(expected) || expected <= 0) errors.expectedGross = '请填写背景期望年薪'
  return { errors, warnings: [] }
}

/** 校验权重：不能全为 0 */
function validateWeights(weights) {
  const sum = Object.keys(weights).reduce((s, k) => s + (Number(weights[k]) || 0), 0)
  return { errors: sum > 0 ? {} : { weights: '权重不能全部为 0' }, warnings: [] }
}

/** 整体校验（生成报告前调用） */
function validateAll(profile, offers, weights) {
  const p = validateProfile(profile)
  const a = validateOffer(offers[0])
  const b = validateOffer(offers[1])
  const w = validateWeights(weights)

  const warnings = []
  a.warnings.forEach(s => warnings.push('Offer A：' + s))
  b.warnings.forEach(s => warnings.push('Offer B：' + s))

  // 跨 offer 警告：城市不同但都没填生活成本
  const cityA = offers[0].city
  const cityB = offers[1].city
  if (cityA && cityB && cityA !== cityB) {
    const aFilled = offers[0].monthlyRent !== null && offers[0].monthlyRent !== undefined
    const bFilled = offers[1].monthlyRent !== null && offers[1].monthlyRent !== undefined
    if (!aFilled && !bFilled) {
      warnings.push('两份 offer 城市不同但都没填生活成本，可支配收入维度不参与评分，结论可能反转')
    }
  }

  const ok = Object.keys(p.errors).length === 0
    && Object.keys(a.errors).length === 0
    && Object.keys(b.errors).length === 0
    && Object.keys(w.errors).length === 0

  return {
    ok,
    errors: { profile: p.errors, offerA: a.errors, offerB: b.errors, weights: w.errors },
    warnings
  }
}

module.exports = { validateOffer, validateProfile, validateWeights, validateAll, LIVING_KEYS }
