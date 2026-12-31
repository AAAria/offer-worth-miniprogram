const app = getApp()
const { DIMS, COLOR_A, COLOR_B, WEIGHT_PRESETS } = require('../../utils/constants')
const { normalizeOffer, compare, buildRows, defaultWeights } = require('../../utils/calc')
const { buildDrivers, findFlips, buildSummary } = require('../../utils/insight')
const { formatScore } = require('../../utils/format')
const storage = require('../../utils/storage')

const POLICY_NOTE = '全部按税前口径计算，不含个税与社保；稳定性系数与环境评分为个人主观取值。结果仅供参考，不构成任何建议。'

function getDpr() {
  try {
    if (typeof wx.getWindowInfo === 'function') {
      const info = wx.getWindowInfo()
      return info.pixelRatio || 2
    }
    return wx.getSystemInfoSync().pixelRatio || 2
  } catch (e) {
    return 2
  }
}

function wrapText(ctx, text, maxWidth) {
  const lines = []
  let line = ''
  const chars = String(text || '')
  for (let i = 0; i < chars.length; i++) {
    const test = line + chars[i]
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line)
      line = chars[i]
    } else {
      line = test
    }
  }
  if (line) lines.push(line)
  return lines
}

function pct(v) {
  return (v * 100).toFixed(0) + '%'
}

Page({
  data: {
    ready: false,
    nameA: '',
    nameB: '',
    headline: '',
    detail: '',
    winner: 'tie',
    totalAText: '',
    totalBText: '',
    dims: [],
    rows: [],
    radarLabels: [],
    radarWeights: [],
    radarSeries: [],
    drivers: [],
    flips: [],
    presets: [],
    weightList: [],
    saved: false,
    policyNote: POLICY_NOTE
  },

  onLoad(options) {
    let input = app.globalData.currentInput

    if (options && options.id) {
      const record = storage.getRecord(options.id)
      if (record) {
        input = {
          offers: record.offers,
          weights: record.weights,
          recordId: record.id
        }
      }
    }
    if (!input) input = storage.getCurrent()

    if (!input || !Array.isArray(input.offers) || input.offers.length !== 2) {
      this.redirectToForm('没有可对比的数据')
      return
    }
    // 防御：历史记录若来自旧数据模型（无 grossMonthly 字段），无法参与计算
    const isCurrentShape = input.offers.every(o => o && typeof o === 'object' && 'grossMonthly' in o)
    if (!isCurrentShape) {
      this.redirectToForm('该记录来自旧版本，无法计算')
      return
    }

    app.globalData.currentInput = input
    this.input = input
    this.setData({ saved: !!input.recordId })
    this.recompute()
  },

  redirectToForm(title) {
    wx.showToast({ title, icon: 'none' })
    setTimeout(() => {
      wx.reLaunch({ url: '/pages/index/index' })
    }, 800)
  },

  /** 重新计算并刷新视图。权重拖动时会频繁调用，只下发变化的部分。 */
  recompute() {
    const input = this.input
    const offers = input.offers.map(normalizeOffer)
    const weights = input.weights || defaultWeights()
    const result = compare(offers, weights)
    const insights = buildDrivers(result.dims)
    insights.flips = findFlips(result.dims, result.winner)
    const summary = buildSummary(result, insights)
    const rows = buildRows(result)

    const dims = result.dims.map((d) => ({
      key: d.key,
      label: d.label,
      weightText: '权重 ' + pct(d.weight),
      scoreAText: formatScore(d.scoreA),
      scoreBText: formatScore(d.scoreB)
    }))

    const weightList = result.dims.map((d) => ({
      key: d.key,
      label: d.label,
      raw: Number(weights[d.key]) || 0,
      percentText: pct(d.weight)
    }))

    const drivers = insights.drivers.map((d) => ({
      key: d.key,
      label: d.label,
      shareText: pct(d.share),
      desc: `${d.gap > 0 ? result.nameA : result.nameB} 高 ${Math.abs(d.gap).toFixed(1)} 分，权重占 ${pct(d.weight)}`
    }))

    const flips = insights.flips.map((f) => {
      let to = '持平'
      if (f.toWinner === 'A') to = result.nameA + ' 胜出'
      else if (f.toWinner === 'B') to = result.nameB + ' 胜出'
      return {
        key: f.key,
        label: f.label,
        desc: `权重从 ${pct(f.fromWeight)} 调到 ${pct(f.toWeight)}，结论会变为「${to}」`
      }
    })

    this.result = result
    this.setData({
      ready: true,
      nameA: result.nameA,
      nameB: result.nameB,
      headline: summary.headline,
      detail: summary.detail,
      winner: result.winner,
      totalAText: formatScore(result.totalA),
      totalBText: formatScore(result.totalB),
      dims,
      rows,
      radarLabels: result.dims.map(d => d.label),
      radarWeights: result.dims.map(d => pct(d.weight)),
      radarSeries: [
        { name: result.nameA, color: COLOR_A, values: result.dims.map(d => d.scoreA) },
        { name: result.nameB, color: COLOR_B, values: result.dims.map(d => d.scoreB) }
      ],
      drivers,
      flips,
      weightList,
      presets: this.buildPresets()
    })
  },

  buildPresets() {
    const cur = this.input.weights || defaultWeights()
    return WEIGHT_PRESETS.concat(storage.getPresets()).map((p) => ({
      key: p.key,
      label: p.label,
      active: DIMS.every(d => Number(cur[d.key] || 0) === Number((p.weights || {})[d.key] || 0))
    }))
  },

  // —— 权重 ——
  applyWeight(key, value, force) {
    const weights = Object.assign({}, this.input.weights)
    weights[key] = value
    this.input.weights = weights

    const now = Date.now()
    if (!force && this._lastCalc && now - this._lastCalc < 120) return
    this._lastCalc = now

    storage.setWeights(weights)
    this.recompute()
  },

  onWeightChanging(e) {
    this.applyWeight(e.currentTarget.dataset.key, Number(e.detail.value), false)
  },

  onWeightChange(e) {
    this.applyWeight(e.currentTarget.dataset.key, Number(e.detail.value), true)
  },

  onPresetTap(e) {
    const key = e.currentTarget.dataset.key
    const found = WEIGHT_PRESETS.concat(storage.getPresets()).find(p => p.key === key)
    if (!found) return
    this.input.weights = Object.assign({}, found.weights)
    storage.setWeights(this.input.weights)
    this.recompute()
  },

  onSavePreset() {
    wx.showModal({
      title: '保存当前权重为预设',
      editable: true,
      placeholderText: '预设名称',
      success: (res) => {
        if (!res.confirm) return
        const name = (res.content || '').trim() || `自定义 ${storage.getPresets().length + 1}`
        storage.savePreset({
          key: 'custom_' + Date.now(),
          label: name,
          weights: Object.assign({}, this.input.weights)
        })
        this.setData({ presets: this.buildPresets() })
        wx.showToast({ title: '预设已保存', icon: 'success' })
      }
    })
  },

  // —— 操作 ——
  onSave() {
    const record = {
      id: this.input.recordId || ('rec_' + Date.now() + '_' + Math.floor(Math.random() * 1000)),
      createdAt: Date.now(),
      offers: this.input.offers,
      weights: this.input.weights,
      summary: {
        winner: this.result.winner,
        totalA: this.result.totalA,
        totalB: this.result.totalB,
        gap: this.result.gap
      }
    }
    storage.saveRecord(record)
    this.input.recordId = record.id
    this.setData({ saved: true })
    wx.showToast({ title: '已保存到历史', icon: 'success' })
  },

  onEdit() {
    storage.setDraft({ offers: this.input.offers })
    wx.navigateTo({ url: '/pages/form/form' })
  },

  onShareAppMessage() {
    // 分享卡片只带标题，不带任何薪资数字
    return {
      title: 'Offer 对比：算清两份工作的真实性价比',
      path: '/pages/index/index'
    }
  },

  // —— 长图 ——
  drawShare() {
    return new Promise((resolve, reject) => {
      wx.createSelectorQuery()
        .in(this)
        .select('#shareCanvas')
        .fields({ node: true, size: true })
        .exec((res) => {
          if (!res || !res[0] || !res[0].node) {
            reject(new Error('canvas not ready'))
            return
          }
          const canvas = res[0].node
          const ctx = canvas.getContext('2d')
          const dpr = getDpr()
          const w = res[0].width
          const h = res[0].height
          canvas.width = w * dpr
          canvas.height = h * dpr
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

          const pad = 20
          const inner = w - pad * 2
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, w, h)

          let y = pad + 6
          ctx.fillStyle = '#1f2430'
          ctx.font = 'bold 18px sans-serif'
          ctx.textAlign = 'left'
          ctx.textBaseline = 'top'
          ctx.fillText('Offer 对比结果', pad, y)

          y += 30
          ctx.font = 'bold 14px sans-serif'
          ctx.fillStyle = '#2f6bff'
          ctx.fillText(this.data.headline, pad, y)

          y += 26
          ctx.font = '12px sans-serif'
          ctx.fillStyle = '#5b6274'
          const nameLines = wrapText(ctx, `${this.data.nameA}  ${this.data.totalAText} 分  vs  ${this.data.nameB}  ${this.data.totalBText} 分`, inner)
          nameLines.forEach((line) => {
            ctx.fillText(line, pad, y)
            y += 18
          })

          y += 10
          this.data.dims.forEach((d) => {
            ctx.fillStyle = '#1f2430'
            ctx.font = '12px sans-serif'
            ctx.fillText(d.label, pad, y)
            ctx.fillStyle = '#8a90a0'
            ctx.font = '10px sans-serif'
            ctx.fillText(d.weightText, pad + 96, y + 2)

            ctx.fillStyle = '#4a5163'
            ctx.font = '10px sans-serif'
            ctx.textAlign = 'right'
            ctx.fillText(`${d.scoreAText} / ${d.scoreBText}`, w - pad, y + 1)
            ctx.textAlign = 'left'
            y += 26
          })

          y += 8
          ctx.font = '12px sans-serif'
          ctx.fillStyle = '#4a5163'
          wrapText(ctx, this.data.detail, inner).forEach((line) => {
            ctx.fillText(line, pad, y)
            y += 18
          })

          ctx.fillStyle = '#9aa0b0'
          ctx.font = '10px sans-serif'
          wrapText(ctx, '数据仅保存在本机 · ' + POLICY_NOTE, inner).forEach((line) => {
            ctx.fillText(line, pad, y)
            y += 14
          })

          resolve(canvas)
        })
    })
  },

  onSaveImage() {
    this.drawShare()
      .then((canvas) => {
        wx.canvasToTempFilePath({
          canvas,
          success: (res) => this.saveToAlbum(res.tempFilePath),
          fail: () => wx.showToast({ title: '生成图片失败', icon: 'none' })
        })
      })
      .catch(() => wx.showToast({ title: '生成图片失败', icon: 'none' }))
  },

  saveToAlbum(filePath) {
    const doSave = () => {
      wx.saveImageToPhotosAlbum({
        filePath,
        success: () => wx.showToast({ title: '已保存到相册', icon: 'success' }),
        fail: (err) => {
          const msg = err && err.errMsg ? err.errMsg : ''
          if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0) this.guideToSetting()
          else wx.showToast({ title: '保存失败', icon: 'none' })
        }
      })
    }

    wx.getSetting({
      success: (res) => {
        const auth = res.authSetting['scope.writePhotosAlbum']
        if (auth === true) {
          doSave()
        } else if (auth === false) {
          this.guideToSetting()
        } else {
          // 首次：先弹系统授权框
          wx.authorize({
            scope: 'scope.writePhotosAlbum',
            success: doSave,
            fail: () => this.guideToSetting()
          })
        }
      },
      fail: doSave
    })
  },

  guideToSetting() {
    wx.showModal({
      title: '需要相册权限',
      content: '保存长图需要你授权「保存到相册」，可在设置中开启。',
      confirmText: '去设置',
      success: (m) => {
        if (m.confirm) wx.openSetting()
      }
    })
  }
})
