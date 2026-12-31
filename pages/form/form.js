const app = getApp()
const { EMPLOYER_TYPES, ENV_FIELDS, ENV_LEVELS, ENV_LEVEL_LABELS } = require('../../utils/constants')
const { defaultOffer, defaultWeights, normalizeOffer } = require('../../utils/calc')
const { validateOffer, validateAll } = require('../../utils/validate')
const { envLabel } = require('../../utils/format')
const storage = require('../../utils/storage')

const SALARY_FIELDS = [
  { field: 'company', label: '公司名称', inputType: 'text', placeholder: '如：某某科技' },
  { field: 'role', label: '岗位（选填）', inputType: 'text', placeholder: '如：后端工程师' },
  { field: 'city', label: '城市（选填）', inputType: 'text', placeholder: '如：杭州' },
  { field: 'grossMonthly', label: '税前月薪（不含加班费与奖金）', inputType: 'digit', unit: '元/月' },
  { field: 'bonusMonths', label: '年度奖金（选填）', inputType: 'digit', unit: '倍月薪', hint: '年终奖按几个月工资发，没有则留空' },
  { field: 'fundRatePercent', label: '公积金个人比例', inputType: 'digit', unit: '%', hint: '常见 5–12%，不交填 0；按个人与单位等额缴存，双边计入税前年收入' }
]

const TIME_FIELDS_A = [
  { field: 'workDaysPerWeek', label: '每周工作天数', inputType: 'digit', unit: '天' },
  { field: 'dailyWorkHours', label: '每天常规工时', inputType: 'digit', unit: '小时' },
  { field: 'dailyOvertimeHours', label: '每天加班小时', inputType: 'digit', unit: '小时', hint: '没有加班填 0' }
]

const TIME_FIELDS_B = [
  { field: 'dailyCommuteHours', label: '每天通勤（往返）', inputType: 'digit', unit: '小时' },
  { field: 'wfhDaysPerWeek', label: '每周居家办公天数', inputType: 'digit', unit: '天', hint: '没有填 0' },
  { field: 'annualLeave', label: '年假', inputType: 'digit', unit: '天', hint: '法定假已按 11 天固定计入，无需填写' },
  { field: 'paidSickLeave', label: '带薪病假', inputType: 'digit', unit: '天', hint: '按 0.6 权重折算，没有填 0' }
]

/** 字段展示顺序，用于定位「第一个错误项」（与 WXML 渲染顺序一致） */
const OFFER_FIELD_ORDER = [].concat(
  SALARY_FIELDS.map(f => f.field),
  TIME_FIELDS_A.map(f => f.field),
  ['overtimeHourlyRate'],
  TIME_FIELDS_B.map(f => f.field),
  ENV_FIELDS.map(f => f.key),
  ['employerType']
)

function firstErrorField(order, errors) {
  for (let i = 0; i < order.length; i++) {
    if (errors[order[i]]) return order[i]
  }
  return null
}

function clone(v) {
  return JSON.parse(JSON.stringify(v))
}

/** 只保留当前模型认识的字段，避免旧草稿里的废弃字段混入 */
function pickOffer(raw) {
  const base = defaultOffer()
  const out = {}
  Object.keys(base).forEach((k) => {
    out[k] = raw && raw[k] !== undefined ? raw[k] : base[k]
  })
  return out
}

function envTexts(cur) {
  const map = {}
  ENV_FIELDS.forEach((f) => {
    map[f.key] = envLabel(Number(cur[f.key]), ENV_LEVELS, ENV_LEVEL_LABELS)
  })
  return map
}

function defaultGroups() {
  return { salary: true, time: true, env: true }
}

Page({
  data: {
    step: 1,
    steps: ['Offer A', 'Offer B'],
    employerTypes: EMPLOYER_TYPES,
    employerIndex: 0,
    salaryFields: SALARY_FIELDS,
    timeFieldsA: TIME_FIELDS_A,
    timeFieldsB: TIME_FIELDS_B,
    envFields: ENV_FIELDS,
    offers: [defaultOffer(), defaultOffer()],
    cur: defaultOffer(),
    curIndex: 0,
    openGroups: defaultGroups(),
    envTexts: {},
    curErrors: {},
    warnings: []
  },

  onLoad(options) {
    if (options && options.reset) storage.clearDraft()

    let offers = [defaultOffer(), defaultOffer()]
    const draft = storage.getDraft()
    if (draft && Array.isArray(draft.offers) && draft.offers.length === 2) {
      offers = [pickOffer(draft.offers[0]), pickOffer(draft.offers[1])]
    }

    this.setData({ offers })
    this.syncCur(0)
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

  syncCur(idx) {
    const cur = clone(this.data.offers[idx])
    this.setData({
      curIndex: idx,
      cur,
      employerIndex: Math.max(0, EMPLOYER_TYPES.findIndex(e => e.key === cur.employerType)),
      envTexts: envTexts(cur),
      openGroups: defaultGroups(),
      curErrors: {},
      warnings: []
    })
  },

  // —— Offer A / B ——
  onOfferChange(e) {
    const { field, value } = e.detail
    const idx = this.data.curIndex
    this.setData({
      ['cur.' + field]: value,
      ['offers[' + idx + '].' + field]: value
    })
  },

  onOfferBlur() {
    const { errors, warnings } = validateOffer(normalizeOffer(this.data.cur))
    this.setData({ curErrors: errors, warnings })
  },

  onOvertimeSwitch(e) {
    const value = e.detail.value
    const idx = this.data.curIndex
    this.setData({
      'cur.hasOvertimePay': value,
      ['offers[' + idx + '].hasOvertimePay']: value
    })
  },

  onEmployerChange(e) {
    const i = Number(e.detail.value)
    const idx = this.data.curIndex
    const key = EMPLOYER_TYPES[i].key
    this.setData({
      employerIndex: i,
      'cur.employerType': key,
      ['offers[' + idx + '].employerType']: key
    })
  },

  onEnvChange(e) {
    const field = e.currentTarget.dataset.field
    const value = Number(e.detail.value)
    const idx = this.data.curIndex
    this.setData({
      ['cur.' + field]: value,
      ['offers[' + idx + '].' + field]: value,
      ['envTexts.' + field]: envLabel(value, ENV_LEVELS, ENV_LEVEL_LABELS)
    })
  },

  toggleGroup(e) {
    const group = e.currentTarget.dataset.group
    this.setData({ ['openGroups.' + group]: !this.data.openGroups[group] })
  },

  onCopyA() {
    const src = clone(this.data.offers[0])
    src.company = '' // 公司名不复制，避免误提交
    const offers = this.data.offers.slice()
    offers[1] = src
    this.setData({ offers })
    this.syncCur(1)
    wx.showToast({ title: '已复制，请修改差异项', icon: 'none' })
  },

  // —— 导航 ——
  validateStep() {
    const { errors, warnings } = validateOffer(normalizeOffer(this.data.cur))
    this.setData({ curErrors: errors, warnings })
    return Object.keys(errors).length === 0
  },

  onPrev() {
    this.saveDraft()
    this.setData({ step: 1 })
    this.syncCur(0)
  },

  onNext() {
    if (!this.validateStep()) {
      wx.showToast({ title: '请先修正标红项', icon: 'none' })
      return
    }
    this.saveDraft()
    this.setData({ step: 2 })
    this.syncCur(1)
  },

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

    // 定位到第一个错误项：先切到出错的步骤，再滚动到该字段
    let step = this.data.step
    let errors = {}
    let field = null
    if (Object.keys(e.offerA).length) {
      step = 1
      errors = e.offerA
      field = firstErrorField(OFFER_FIELD_ORDER, errors)
    } else if (Object.keys(e.offerB).length) {
      step = 2
      errors = e.offerB
      field = firstErrorField(OFFER_FIELD_ORDER, errors)
    }

    const idx = step - 1
    if (idx !== this.data.curIndex) this.syncCur(idx)
    this.setData({
      step,
      curErrors: errors,
      warnings: check.warnings,
      openGroups: { salary: true, time: true, env: true }
    })

    // 只有权重错误时没有可滚动目标，直接给出权重提示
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
