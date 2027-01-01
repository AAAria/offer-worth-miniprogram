const app = getApp()
const { EMPLOYER_TYPES, ENV_FIELDS, ENV_LEVELS, ENV_LEVEL_LABELS } = require('../../utils/constants')
const { defaultOffer, defaultWeights, normalizeOffer } = require('../../utils/calc')
const { validateOffer, validateAll } = require('../../utils/validate')
const { envLabel } = require('../../utils/format')
const storage = require('../../utils/storage')

const SALARY_FIELDS = [
  { field: 'company', label: '公司名称', inputType: 'text', placeholder: '必填' },
  { field: 'role', label: '岗位（选填）', inputType: 'text', placeholder: '选填' },
  { field: 'city', label: '城市（选填）', inputType: 'text', placeholder: '选填' },
  { field: 'grossMonthly', label: '税前月薪（不含加班费与奖金）', inputType: 'digit', unit: '元/月', placeholder: '必填' },
  { field: 'annualBonus', label: '年度奖金（选填）', inputType: 'digit', unit: '元', placeholder: '选填', hint: '填全年奖金的具体金额，没有则留空' },
  { field: 'fundRatePercent', label: '公积金个人比例', inputType: 'digit', unit: '%', placeholder: '必填', hint: '常见 5–12%，不交填 0；按个人与单位等额缴存，双边计入税前年收入' }
]

const TIME_FIELDS_A = [
  { field: 'workDaysPerWeek', label: '每周工作天数', inputType: 'digit', unit: '天', placeholder: '必填' },
  { field: 'dailyWorkHours', label: '每天常规工时', inputType: 'digit', unit: '小时', placeholder: '必填' },
  { field: 'dailyOvertimeHours', label: '每天加班小时', inputType: 'digit', unit: '小时', placeholder: '没有填 0' }
]

const OVERTIME_RATE_FIELDS = [
  { field: 'overtimeHourlyRate', label: '每小时加班费', inputType: 'digit', unit: '元/时', placeholder: '必填' }
]

const TIME_FIELDS_B = [
  { field: 'dailyCommuteHours', label: '每天通勤（往返）', inputType: 'digit', unit: '小时', placeholder: '必填' },
  { field: 'wfhDaysPerWeek', label: '每周居家办公天数', inputType: 'digit', unit: '天', placeholder: '没有填 0' },
  { field: 'annualLeave', label: '年假（除法定假期外）', inputType: 'digit', unit: '天', placeholder: '必填' },
  { field: 'paidSickLeave', label: '带薪病假', inputType: 'digit', unit: '天', placeholder: '没有填 0' }
]

const ENV_ROW_FIELDS = ENV_FIELDS.map(f => ({ field: f.key, label: f.label }))

/** 视图分组：每组的行数组名 + 字段定义，用于局部 setData 与错误定位 */
const FIELD_GROUPS = [
  { key: 'salaryRows', fields: SALARY_FIELDS },
  { key: 'timeRowsA', fields: TIME_FIELDS_A },
  { key: 'overtimeRows', fields: OVERTIME_RATE_FIELDS },
  { key: 'timeRowsB', fields: TIME_FIELDS_B },
  { key: 'envRows', fields: ENV_ROW_FIELDS }
]

/** field → { group, index }，输入时只下发变化的路径，避免整表 setData */
const FIELD_LOC = {}
const OFFER_FIELD_ORDER = []
FIELD_GROUPS.forEach((g) => {
  g.fields.forEach((f, i) => {
    FIELD_LOC[f.field] = { group: g.key, index: i }
    OFFER_FIELD_ORDER.push(f.field)
  })
})
OFFER_FIELD_ORDER.push('employerType')

function firstErrorField(order, errors) {
  for (let i = 0; i < order.length; i++) {
    if (errors[order[i]]) return order[i]
  }
  return null
}

/** 两份 offer 的初始值：公司名称默认填 A / B，未填公司名也能直接对比 */
function defaultOffers() {
  return [
    Object.assign(defaultOffer(), { company: 'A' }),
    Object.assign(defaultOffer(), { company: 'B' })
  ]
}

/** 只保留当前模型认识的字段，避免旧草稿里的废弃字段混入；缺省公司名回退为 A / B */
function pickOffer(raw, index) {
  const base = defaultOffers()[index]
  const out = {}
  Object.keys(base).forEach((k) => {
    out[k] = raw && raw[k] !== undefined ? raw[k] : base[k]
  })
  return out
}

/** 由 offers / errors 构建一组的视图行（左 A 右 B 同字段并排） */
function buildRows(fields, offers, errs, extra) {
  return fields.map((f) => Object.assign({
    field: f.field,
    label: f.label,
    unit: f.unit || '',
    hint: f.hint || '',
    placeholder: f.placeholder || '请输入',
    inputType: f.inputType || 'digit',
    valueA: offers[0][f.field],
    valueB: offers[1][f.field],
    errorA: errs[0][f.field] || '',
    errorB: errs[1][f.field] || '',
    disabledA: false,
    disabledB: false
  }, extra ? extra(f) : {}))
}

function defaultGroups() {
  return { salary: true, time: true, env: true }
}

Page({
  data: {
    employerTypes: EMPLOYER_TYPES,
    employerIndexes: [0, 0],
    employerLabels: [EMPLOYER_TYPES[0].label, EMPLOYER_TYPES[0].label],
    salaryRows: [],
    timeRowsA: [],
    overtimeRows: [],
    timeRowsB: [],
    envRows: [],
    offers: defaultOffers(),
    openGroups: defaultGroups(),
    errorsA: {},
    errorsB: {},
    warnings: []
  },

  onLoad(options) {
    if (options && options.reset) storage.clearDraft()

    let offers = defaultOffers()
    const draft = storage.getDraft()
    if (draft && Array.isArray(draft.offers) && draft.offers.length === 2) {
      offers = [pickOffer(draft.offers[0], 0), pickOffer(draft.offers[1], 1)]
    }

    this.setData({ offers })
    this.syncView()
  },

  onHide() {
    this.saveDraft()
  },

  onUnload() {
    this.saveDraft()
  },

  saveDraft() {
    storage.setDraft({ offers: this.data.offers })
  },

  /** 整体重建视图行：onLoad、回填等数据大变动时调用 */
  syncView() {
    const offers = this.data.offers
    const errs = [this.data.errorsA, this.data.errorsB]
    const envExtra = (f) => ({
      textA: envLabel(Number(offers[0][f.field]), ENV_LEVELS, ENV_LEVEL_LABELS),
      textB: envLabel(Number(offers[1][f.field]), ENV_LEVELS, ENV_LEVEL_LABELS)
    })
    const overtimeExtra = () => ({
      disabledA: !offers[0].hasOvertimePay,
      disabledB: !offers[1].hasOvertimePay
    })
    const employerIndexes = offers.map(o => Math.max(0, EMPLOYER_TYPES.findIndex(e => e.key === o.employerType)))

    this.setData({
      salaryRows: buildRows(SALARY_FIELDS, offers, errs),
      timeRowsA: buildRows(TIME_FIELDS_A, offers, errs),
      overtimeRows: buildRows(OVERTIME_RATE_FIELDS, offers, errs, overtimeExtra),
      timeRowsB: buildRows(TIME_FIELDS_B, offers, errs),
      envRows: buildRows(ENV_ROW_FIELDS, offers, errs, envExtra),
      employerIndexes,
      employerLabels: employerIndexes.map(i => EMPLOYER_TYPES[i].label)
    })
  },

  /** 只把两份 offer 的错误下发到对应行，保持输入过程中 setData 最小化 */
  syncErrors() {
    const errs = [this.data.errorsA, this.data.errorsB]
    const patch = {}
    Object.keys(FIELD_LOC).forEach((field) => {
      const loc = FIELD_LOC[field]
      patch[loc.group + '[' + loc.index + '].errorA'] = errs[0][field] || ''
      patch[loc.group + '[' + loc.index + '].errorB'] = errs[1][field] || ''
    })
    this.setData(patch)
  },

  // —— 输入 ——
  onFieldChange(e) {
    const { field, index, value } = e.detail
    const suffix = index === 0 ? 'A' : 'B'
    const patch = { ['offers[' + index + '].' + field]: value }
    const loc = FIELD_LOC[field]
    if (loc) patch[loc.group + '[' + loc.index + '].value' + suffix] = value
    this.setData(patch)
  },

  onFieldBlur(e) {
    const index = Number(e.detail.index)
    const { errors, warnings } = validateOffer(normalizeOffer(this.data.offers[index]))
    const prefix = index === 0 ? 'Offer A：' : 'Offer B：'
    this.setData({
      [index === 0 ? 'errorsA' : 'errorsB']: errors,
      warnings: warnings.map(w => prefix + w)
    })
    this.syncErrors()
  },

  onOvertimeSwitch(e) {
    const index = Number(e.currentTarget.dataset.index)
    const value = e.detail.value
    const loc = FIELD_LOC.overtimeHourlyRate
    const patch = { ['offers[' + index + '].hasOvertimePay']: value }
    patch[loc.group + '[' + loc.index + '].disabled' + (index === 0 ? 'A' : 'B')] = !value
    this.setData(patch)
  },

  onEmployerChange(e) {
    const index = Number(e.currentTarget.dataset.index)
    const i = Number(e.detail.value)
    const patch = { ['offers[' + index + '].employerType']: EMPLOYER_TYPES[i].key }
    patch['employerIndexes[' + index + ']'] = i
    patch['employerLabels[' + index + ']'] = EMPLOYER_TYPES[i].label
    this.setData(patch)
  },

  onEnvChange(e) {
    const field = e.currentTarget.dataset.field
    const index = Number(e.currentTarget.dataset.index)
    const value = Number(e.detail.value)
    const suffix = index === 0 ? 'A' : 'B'
    const loc = FIELD_LOC[field]
    const patch = { ['offers[' + index + '].' + field]: value }
    patch[loc.group + '[' + loc.index + '].value' + suffix] = value
    patch[loc.group + '[' + loc.index + '].text' + suffix] = envLabel(value, ENV_LEVELS, ENV_LEVEL_LABELS)
    this.setData(patch)
  },

  toggleGroup(e) {
    const group = e.currentTarget.dataset.group
    this.setData({ ['openGroups.' + group]: !this.data.openGroups[group] })
  },

  // —— 提交 ——
  onSubmit() {
    const normalized = this.data.offers.map(normalizeOffer)
    const weights = storage.getWeights() || defaultWeights()
    const check = validateAll(normalized, weights)

    if (check.ok) {
      const input = {
        offers: this.data.offers,
        weights,
        recordId: null
      }
      storage.setCurrent(input)
      storage.setDraft({ offers: this.data.offers })
      app.globalData.currentInput = input
      wx.navigateTo({ url: '/pages/report/report' })
      return
    }

    const e = check.errors
    const count = Object.keys(e.offerA).length
      + Object.keys(e.offerB).length
      + Object.keys(e.weights).length

    this.setData({
      errorsA: e.offerA,
      errorsB: e.offerB,
      warnings: check.warnings,
      openGroups: defaultGroups()
    })
    this.syncErrors()

    // 定位到第一个错误项并滚动到该字段
    const field = firstErrorField(OFFER_FIELD_ORDER, e.offerA)
      || firstErrorField(OFFER_FIELD_ORDER, e.offerB)
    const toast = !field && Object.keys(e.weights).length
      ? e.weights.weights
      : `还有 ${count} 处需要修正`
    wx.showToast({ title: toast, icon: 'none' })

    if (field) {
      // 等 setData 渲染完成后再取元素位置
      setTimeout(() => this.scrollToField(field), 150)
    }
  },

  /** 滚动到指定字段（提交校验失败时定位第一个错误项） */
  scrollToField(field) {
    wx.createSelectorQuery()
      .in(this)
      .select('#fld-' + field)
      .boundingClientRect()
      .selectViewport()
      .scrollOffset()
      .exec((res) => {
        const rect = res && res[0]
        const offset = res && res[1]
        if (!rect) return
        const top = rect.top + (offset ? offset.scrollTop : 0) - 120
        wx.pageScrollTo({ scrollTop: Math.max(0, top), duration: 300 })
      })
  }
})
