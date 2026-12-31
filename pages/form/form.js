const app = getApp()
const { DEGREE_OPTIONS, EMPLOYER_TYPES, ENV_FIELDS, ENV_LEVELS, ENV_LEVEL_LABELS } = require('../../utils/constants')
const { expectedGross } = require('../../utils/expect')
const { defaultOffer, defaultProfile, defaultWeights, normalizeOffer } = require('../../utils/calc')
const { validateOffer, validateProfile, validateAll } = require('../../utils/validate')
const { envLabel, formatMoney } = require('../../utils/format')
const storage = require('../../utils/storage')

const SALARY_FIELDS = [
  { field: 'company', label: '公司名称', inputType: 'text', placeholder: '如：某某科技' },
  { field: 'role', label: '岗位（选填）', inputType: 'text', placeholder: '如：后端工程师' },
  { field: 'city', label: '城市（选填）', inputType: 'text', placeholder: '如：杭州' },
  { field: 'grossAnnual', label: '税前基本年薪（不含加班费）', inputType: 'digit', unit: '元/年' },
  { field: 'socialBase', label: '社保基数', inputType: 'digit', unit: '元/月', hint: '默认按月薪自动填，可手动修改' },
  { field: 'fundBase', label: '公积金基数', inputType: 'digit', unit: '元/月', hint: '默认按月薪自动填，可手动修改' },
  { field: 'fundRatePercent', label: '公积金个人比例', inputType: 'digit', unit: '%', hint: '常见 5–12%，不交填 0' },
  { field: 'specialDeduction', label: '专项附加扣除', inputType: 'digit', unit: '元/月', hint: '子女教育、租房、赡养老人等合计，没有填 0' }
]

const TIME_FIELDS_A = [
  { field: 'workDaysPerWeek', label: '每周工作天数', inputType: 'digit', unit: '天' },
  { field: 'dailyWorkHours', label: '每天常规工时', inputType: 'digit', unit: '小时' },
  { field: 'dailyOvertimeHours', label: '每天加班小时', inputType: 'digit', unit: '小时', hint: '没有加班填 0' }
]

const TIME_FIELDS_B = [
  { field: 'dailyCommuteHours', label: '每天通勤（往返）', inputType: 'digit', unit: '小时' },
  { field: 'wfhDaysPerWeek', label: '每周居家办公天数', inputType: 'digit', unit: '天', hint: '没有填 0' },
  { field: 'annualLeave', label: '年假', inputType: 'digit', unit: '天' },
  { field: 'publicHolidays', label: '法定假', inputType: 'digit', unit: '天', hint: '中国法定 11 天，公司多放可改' },
  { field: 'paidSickLeave', label: '带薪病假', inputType: 'digit', unit: '天', hint: '按 0.6 权重折算，没有填 0' }
]

const LIVING_FIELDS = [
  { field: 'monthlyRent', label: '房租 / 房贷', inputType: 'digit', unit: '元/月' },
  { field: 'monthlyTransport', label: '通勤交通费', inputType: 'digit', unit: '元/月' },
  { field: 'monthlyFood', label: '餐饮', inputType: 'digit', unit: '元/月' },
  { field: 'monthlyOther', label: '其他固定支出', inputType: 'digit', unit: '元/月' }
]

/** 字段展示顺序，用于定位「第一个错误项」（与 WXML 渲染顺序一致） */
const PROFILE_ORDER = ['degree', 'workYears', 'expectedGross']
const OFFER_FIELD_ORDER = [].concat(
  SALARY_FIELDS.map(f => f.field),
  TIME_FIELDS_A.map(f => f.field),
  ['overtimeHourlyRate'],
  TIME_FIELDS_B.map(f => f.field),
  ENV_FIELDS.map(f => f.key),
  ['employerType'],
  LIVING_FIELDS.map(f => f.field)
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

function envTexts(cur) {
  const map = {}
  ENV_FIELDS.forEach((f) => {
    map[f.key] = envLabel(Number(cur[f.key]), ENV_LEVELS, ENV_LEVEL_LABELS)
  })
  return map
}

function defaultGroups() {
  return { salary: true, time: true, env: true, living: false }
}

/** 基数是否被用户手动改过（改过就不再随年薪自动覆盖） */
function isBaseTouched(offer) {
  const monthly = Math.round(Number(offer.grossAnnual) / 12)
  if (!Number.isFinite(monthly)) return false
  return Number(offer.socialBase) !== monthly || Number(offer.fundBase) !== monthly
}

Page({
  data: {
    step: 1,
    steps: ['我的背景', 'Offer A', 'Offer B'],
    degrees: DEGREE_OPTIONS,
    degreeIndex: 2,
    employerTypes: EMPLOYER_TYPES,
    employerIndex: 0,
    salaryFields: SALARY_FIELDS,
    timeFieldsA: TIME_FIELDS_A,
    timeFieldsB: TIME_FIELDS_B,
    livingFields: LIVING_FIELDS,
    envFields: ENV_FIELDS,
    profile: defaultProfile(),
    offers: [defaultOffer(), defaultOffer()],
    cur: defaultOffer(),
    curIndex: 0,
    baseTouched: [false, false],
    openGroups: defaultGroups(),
    envTexts: {},
    curErrors: {},
    profileErrors: {},
    warnings: [],
    expectedHint: ''
  },

  onLoad(options) {
    if (options && options.reset) storage.clearDraft()

    let profile = defaultProfile()
    let offers = [defaultOffer(), defaultOffer()]
    const draft = storage.getDraft()
    if (draft && draft.profile && Array.isArray(draft.offers) && draft.offers.length === 2) {
      profile = Object.assign(defaultProfile(), draft.profile)
      offers = [
        Object.assign(defaultOffer(), draft.offers[0]),
        Object.assign(defaultOffer(), draft.offers[1])
      ]
    }
    if (!profile.expectedGross) {
      profile.expectedGross = expectedGross(profile.degree, profile.workYears)
    }

    this.setData({
      profile,
      offers,
      degreeIndex: Math.max(0, DEGREE_OPTIONS.findIndex(d => d.key === profile.degree)),
      baseTouched: [isBaseTouched(offers[0]), isBaseTouched(offers[1])]
    })
    this.updateExpectedHint()
    this.syncCur(0)
  },

  onHide() {
    this.saveDraft()
  },

  onUnload() {
    this.saveDraft()
  },

  saveDraft() {
    storage.setDraft({ profile: this.data.profile, offers: this.data.offers })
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

  updateExpectedHint() {
    const p = this.data.profile
    const degreeLabel = (DEGREE_OPTIONS.find(d => d.key === p.degree) || {}).label || ''
    const estimated = expectedGross(p.degree, Number(p.workYears) || 0)
    const hint = p.expectedTouched
      ? '已手动修改，不再随学历与年限自动更新'
      : `按「${degreeLabel} · ${p.workYears} 年」估算约 ${formatMoney(estimated)}/年，可手动修改`
    this.setData({ expectedHint: hint })
  },

  // —— 步骤 1：我的背景 ——
  onDegreeChange(e) {
    const idx = Number(e.detail.value)
    const degree = DEGREE_OPTIONS[idx].key
    const patch = { degreeIndex: idx, 'profile.degree': degree }
    if (!this.data.profile.expectedTouched) {
      patch['profile.expectedGross'] = expectedGross(degree, Number(this.data.profile.workYears) || 0)
    }
    this.setData(patch)
    this.updateExpectedHint()
  },

  onProfileChange(e) {
    const { field, value } = e.detail
    const patch = { ['profile.' + field]: value }
    if (field === 'expectedGross') patch['profile.expectedTouched'] = true
    this.setData(patch)
    if (field === 'workYears' && !this.data.profile.expectedTouched) {
      this.setData({
        'profile.expectedGross': expectedGross(this.data.profile.degree, Number(value) || 0)
      })
    }
    this.updateExpectedHint()
  },

  onProfileBlur() {
    const { errors } = validateProfile(this.normalizedProfile())
    this.setData({ profileErrors: errors })
  },

  normalizedProfile() {
    const p = this.data.profile
    return {
      degree: p.degree,
      workYears: Number(p.workYears),
      expectedGross: Number(p.expectedGross),
      expectedTouched: !!p.expectedTouched
    }
  },

  // —— 步骤 2 / 3：Offer ——
  onOfferChange(e) {
    const { field, value } = e.detail
    const idx = this.data.curIndex
    const patch = {
      ['cur.' + field]: value,
      ['offers[' + idx + '].' + field]: value
    }

    if (field === 'grossAnnual' && !this.data.baseTouched[idx]) {
      const monthly = Math.round(Number(value) / 12)
      if (Number.isFinite(monthly) && monthly > 0) {
        patch['cur.socialBase'] = monthly
        patch['cur.fundBase'] = monthly
        patch['offers[' + idx + '].socialBase'] = monthly
        patch['offers[' + idx + '].fundBase'] = monthly
      }
    }

    if (field === 'socialBase' || field === 'fundBase') {
      const touched = this.data.baseTouched.slice()
      touched[idx] = true
      patch.baseTouched = touched
    }

    this.setData(patch)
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
    const touched = this.data.baseTouched.slice()
    touched[1] = this.data.baseTouched[0]
    this.setData({ offers, baseTouched: touched })
    this.syncCur(1)
    wx.showToast({ title: '已复制，请修改差异项', icon: 'none' })
  },

  // —— 导航 ——
  validateStep() {
    if (this.data.step === 1) {
      const { errors } = validateProfile(this.normalizedProfile())
      this.setData({ profileErrors: errors })
      return Object.keys(errors).length === 0
    }
    const { errors, warnings } = validateOffer(normalizeOffer(this.data.cur))
    this.setData({ curErrors: errors, warnings })
    return Object.keys(errors).length === 0
  },

  onPrev() {
    if (this.data.step === 3) {
      this.saveDraft()
      this.setData({ step: 2 })
      this.syncCur(0)
      return
    }
    this.saveDraft()
    this.setData({ step: 1 })
  },

  onNext() {
    if (!this.validateStep()) {
      wx.showToast({ title: '请先修正标红项', icon: 'none' })
      return
    }
    this.saveDraft()
    if (this.data.step === 1) {
      this.setData({ step: 2 })
      this.syncCur(0)
      return
    }
    this.setData({ step: 3 })
    this.syncCur(1)
  },

  onSubmit() {
    const profile = this.normalizedProfile()
    const normalized = this.data.offers.map(normalizeOffer)
    const weights = storage.getWeights() || defaultWeights()
    const check = validateAll(profile, normalized, weights)

    if (check.ok) {
      const input = {
        profile: this.data.profile,
        offers: this.data.offers,
        weights,
        recordId: null
      }
      storage.setCurrent(input)
      storage.setDraft({ profile: this.data.profile, offers: this.data.offers })
      app.globalData.currentInput = input
      wx.navigateTo({ url: '/pages/report/report' })
      return
    }

    const e = check.errors
    const count = Object.keys(e.profile).length
      + Object.keys(e.offerA).length
      + Object.keys(e.offerB).length
      + Object.keys(e.weights).length

    // 定位到第一个错误项：先切到出错的步骤，再滚动到该字段
    let step = this.data.step
    let errors = {}
    let field = null
    if (Object.keys(e.profile).length) {
      step = 1
      errors = e.profile
      field = firstErrorField(PROFILE_ORDER, errors)
    } else if (Object.keys(e.offerA).length) {
      step = 2
      errors = e.offerA
      field = firstErrorField(OFFER_FIELD_ORDER, errors)
    } else if (Object.keys(e.offerB).length) {
      step = 3
      errors = e.offerB
      field = firstErrorField(OFFER_FIELD_ORDER, errors)
    }

    if (step === 1) {
      this.setData({ step, profileErrors: errors, warnings: check.warnings })
    } else {
      const idx = step - 2
      if (idx !== this.data.curIndex) this.syncCur(idx)
      this.setData({
        step,
        curErrors: errors,
        warnings: check.warnings,
        openGroups: { salary: true, time: true, env: true, living: true }
      })
    }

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
