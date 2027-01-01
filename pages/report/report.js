// 报告页：结论标题拆分为 winnerName（获胜方名称，主题色）+ headlineRest（其余正文色）
// 注意：旧字段 winnerText / gapText 已移除，setData 中不得再引用
const app = getApp()
const { DIMS, COLOR_A, COLOR_B, WEIGHT_PRESETS } = require('../../utils/constants')
const { normalizeOffer, compare, buildRows, defaultWeights } = require('../../utils/calc')
const { buildDrivers, findFlips, buildSummary } = require('../../utils/insight')
const { formatScore, formatDate } = require('../../utils/format')
const { drawRadar, roundRect, getDpr } = require('../../utils/radar-draw')
const storage = require('../../utils/storage')

const POLICY_NOTE = '全部按税前口径计算，不含个税与社保；稳定性系数与环境评分为个人主观取值。结果仅供参考，不构成任何建议。'

/** 画布文本折行 */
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

/** 画布单行截断 */
function ellipsis(ctx, text, maxWidth) {
  const str = String(text || '')
  if (ctx.measureText(str).width <= maxWidth) return str
  let out = str
  while (out.length > 1 && ctx.measureText(out + '…').width > maxWidth) {
    out = out.slice(0, -1)
  }
  return out + '…'
}

// —— 分享长图：完整报告布局（先测量生成绘制指令，再按指令绘制）——

const SHARE_FONTS = {
  title: 'bold 18px sans-serif',
  h2: 'bold 13px sans-serif',
  strong: 'bold 11px sans-serif',
  body: '11px sans-serif',
  small: '10px sans-serif',
  tiny: '9px sans-serif'
}

/** 按指定字体折行（测量用） */
function measureLines(ctx, text, font, maxWidth) {
  ctx.font = font
  return wrapText(ctx, text, maxWidth)
}

/**
 * 生成完整对比报告的绘制指令列表与所需高度。
 * 内容：结论 + 双方总分 + 综合分占比 + 五维雷达图 + 五维得分对比
 *      + 时薪表 + 影响因素 + 翻转提示 + 免责说明
 */
function buildShareLayout(ctx, w, data) {
  const pad = 20
  const inner = w - pad * 2
  const ops = []
  const pushRect = (x, y, rw, rh, color, r, a) => ops.push({ t: 'rect', x, y, w: rw, h: rh, color, r: r || 0, a: a == null ? 1 : a })
  const pushText = (s, x, y, font, color, align) => ops.push({ t: 'text', s: String(s == null ? '' : s), x, y, font, color, align: align || 'left' })
  const pushLine = (x1, y1, x2, y2, color) => ops.push({ t: 'line', x1, y1, x2, y2, color })

  ops.push({ t: 'topbar', h: 6 })
  let y = 26

  // 标题 + 生成日期
  pushText('跳槽吗 · 对比报告', pad, y, SHARE_FONTS.title, '#1f2430')
  pushText(formatDate(Date.now()), w - pad, y + 5, SHARE_FONTS.small, '#9aa0b0', 'right')
  y += 30

  // 结论标题：获胜方名称用其主题色，其余文字保持正文色（不再单独标注胜负与领先分）
  const isTie = data.winner === 'tie'
  const titleColor = data.winner === 'A' ? '#2f6bff' : (data.winner === 'B' ? '#ff8a3d' : '#1f2430')
  ctx.font = SHARE_FONTS.h2
  const winName = String(data.winnerName || '')
  const titleRest = String(data.headlineRest || '')
  if (!isTie && winName && titleRest) {
    if (ctx.measureText(winName + titleRest).width > inner) {
      pushText(ellipsis(ctx, winName + titleRest, inner), pad, y, SHARE_FONTS.h2, titleColor)
    } else {
      const nameW = ctx.measureText(winName).width
      pushText(winName, pad, y, SHARE_FONTS.h2, titleColor)
      pushText(titleRest, pad + nameW, y, SHARE_FONTS.h2, '#1f2430')
    }
  } else {
    pushText(ellipsis(ctx, data.headline, inner), pad, y, SHARE_FONTS.h2, titleColor)
  }
  y += 26

  // 双方总分卡
  const cardGap = 10
  const cardW = (inner - cardGap) / 2
  const cardH = 52
  const scoreCard = (x, bg, color, name, score) => {
    pushRect(x, y, cardW, cardH, bg, 8)
    ctx.font = SHARE_FONTS.small
    pushText(ellipsis(ctx, name, cardW - 20), x + 10, y + 8, SHARE_FONTS.small, '#5b6274')
    pushText(score, x + 10, y + 24, 'bold 22px sans-serif', color)
  }
  scoreCard(pad, '#f2f6ff', '#2f6bff', data.nameA, data.totalAText)
  scoreCard(pad + cardW + cardGap, '#fff5ee', '#ff8a3d', data.nameB, data.totalBText)
  y += cardH + 12

  // 综合分占比条
  const shareA = Math.max(0, Math.min(100, Number(data.totalShareA) || 0))
  const shareB = Math.max(0, Math.min(100, Number(data.totalShareB) || 0))
  const aw = inner * shareA / 100
  const bw = inner * shareB / 100
  pushText('综合分占比', pad, y, SHARE_FONTS.tiny, '#9aa0b0')
  y += 14
  if (aw > 0) pushRect(pad, y, Math.max(0, aw - 1), 6, '#2f6bff', 3)
  if (bw > 0) pushRect(pad + aw + 1, y, Math.max(0, bw - 1), 6, '#ff8a3d', 3)
  y += 20

  // 五维雷达图 + 图例
  y += 8
  pushText('五维雷达图', pad, y, SHARE_FONTS.h2, '#1f2430')
  y += 22
  const radarH = 220
  ops.push({
    t: 'radar',
    x: pad,
    y,
    width: inner,
    height: radarH,
    labels: data.radarLabels || [],
    weights: data.radarWeights || [],
    series: data.radarSeries || []
  })
  y += radarH + 4

  ctx.font = SHARE_FONTS.small
  const legend = [
    { name: ellipsis(ctx, data.nameA || 'Offer A', 120), color: '#2f6bff' },
    { name: ellipsis(ctx, data.nameB || 'Offer B', 120), color: '#ff8a3d' }
  ]
  const legendW = legend.map((l) => 14 + ctx.measureText(l.name).width + 6)
  let lx = pad + Math.max(0, (inner - (legendW[0] + legendW[1] + 10)) / 2)
  legend.forEach((l, i) => {
    pushRect(lx, y + 3, 8, 8, l.color, 4)
    pushText(l.name, lx + 12, y, SHARE_FONTS.small, '#5b6274')
    lx += legendW[i] + 10
  })
  y += 24

  // 五维得分对比：加大行高、条高与字号，避免导出后拥挤发扁
  pushText('五维得分对比', pad, y, SHARE_FONTS.h2, '#1f2430')
  y += 26
  const dimLabelFont = 'bold 12px sans-serif'
  const dimMetaFont = '10px sans-serif'
  ;(data.dims || []).forEach((d) => {
    pushText(d.label, pad, y, dimLabelFont, '#3d4557')
    pushText(d.weightText, pad + 104, y + 1, dimMetaFont, '#9aa0b0')
    pushText(d.scoreAText + ' / ' + d.scoreBText, w - pad, y + 1, dimMetaFont, '#5b6274', 'right')

    const barH = 7
    const barY = y + 22
    const barY2 = barY + barH + 5
    pushRect(pad, barY, inner, barH, '#eef1f7', 4)
    pushRect(pad, barY2, inner, barH, '#eef1f7', 4)
    const aW = inner * Math.max(0, Math.min(100, Number(d.aWidth) || 0)) / 100
    const bW = inner * Math.max(0, Math.min(100, Number(d.bWidth) || 0)) / 100
    // 平局（winner === 'tie'）时两条都淡化；分出胜负时胜者实色、败者淡化
    const aAlpha = d.winner === 'A' ? 1 : 0.3
    const bAlpha = d.winner === 'B' ? 1 : 0.3
    if (aW > 0) pushRect(pad, barY, aW, barH, '#2f6bff', 4, aAlpha)
    if (bW > 0) pushRect(pad, barY2, bW, barH, '#ff8a3d', 4, bAlpha)
    y += 56
  })
  y += 8

  // 时薪表
  pushText('时薪表', pad, y, SHARE_FONTS.h2, '#1f2430')
  y += 20
  const colDiff = 48
  const colAB = 64
  const colLabel = inner - colAB * 2 - colDiff
  const xA = pad + colLabel + colAB
  const xB = xA + colAB
  pushText('指标', pad, y, SHARE_FONTS.tiny, '#9aa0b0')
  pushText('A', xA, y, SHARE_FONTS.tiny, '#2f6bff', 'right')
  pushText('B', xB, y, SHARE_FONTS.tiny, '#ff8a3d', 'right')
  pushText('差值', w - pad, y, SHARE_FONTS.tiny, '#9aa0b0', 'right')
  y += 13
  pushLine(pad, y, w - pad, y, '#e6e9f0')
  y += 6
  ;(data.rows || []).forEach((r) => {
    const aWin = r.better === 'A'
    const bWin = r.better === 'B'
    pushText(r.label, pad, y, SHARE_FONTS.tiny, '#4a5163')
    pushText(r.a + (aWin ? ' ✓' : ''), xA, y, aWin ? 'bold 9px sans-serif' : SHARE_FONTS.tiny, aWin ? '#2f6bff' : '#4a5163', 'right')
    pushText(r.b + (bWin ? ' ✓' : ''), xB, y, bWin ? 'bold 9px sans-serif' : SHARE_FONTS.tiny, bWin ? '#ff8a3d' : '#4a5163', 'right')
    pushText(r.diff, w - pad, y, SHARE_FONTS.tiny, '#8a90a0', 'right')
    y += 19
  })
  y += 6

  // 影响结论最大的因素
  pushText('影响结论最大的因素', pad, y, SHARE_FONTS.h2, '#1f2430')
  y += 20
  const drivers = data.drivers || []
  if (!drivers.length) {
    pushText('两份 offer 综合分持平，没有决定性因素。', pad, y, SHARE_FONTS.small, '#8a90a0')
    y += 18
  } else {
    drivers.forEach((d) => {
      pushText(d.label, pad, y, SHARE_FONTS.strong, '#1f2430')
      pushText('贡献 ' + d.shareText, w - pad, y, SHARE_FONTS.tiny, '#2f6bff', 'right')
      y += 15
      measureLines(ctx, d.desc, SHARE_FONTS.tiny, inner).forEach((ln) => {
        pushText(ln, pad, y, SHARE_FONTS.tiny, '#5b6274')
        y += 13
      })
      y += 8
    })
  }

  // 翻转提示
  ;(data.flips || []).forEach((f) => {
    const full = '翻转提示：' + f.label + '：' + f.desc
    const lines = measureLines(ctx, full, SHARE_FONTS.tiny, inner - 20)
    const boxH = lines.length * 13 + 12
    pushRect(pad, y, inner, boxH, '#fff8e6', 8)
    lines.forEach((ln, idx) => {
      pushText(ln, pad + 10, y + 7 + idx * 13, SHARE_FONTS.tiny, '#a66b00')
    })
    y += boxH + 8
  })

  // 底部说明
  y += 4
  measureLines(ctx, '数据仅保存在本机 · ' + (data.policyNote || ''), SHARE_FONTS.tiny, inner).forEach((ln) => {
    pushText(ln, pad, y, SHARE_FONTS.tiny, '#9aa0b0')
    y += 12
  })
  y += 14

  return { height: Math.ceil(y), ops }
}

/** 按绘制指令在 canvas 上渲染长图 */
function paintShareOps(ctx, ops, w, h) {
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.textBaseline = 'top'
  ops.forEach((op) => {
    if (op.t === 'topbar') {
      const grad = ctx.createLinearGradient(0, 0, w, 0)
      grad.addColorStop(0, '#2f6bff')
      grad.addColorStop(1, '#7aa2ff')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, w, op.h)
    } else if (op.t === 'rect') {
      ctx.globalAlpha = op.a == null ? 1 : op.a
      ctx.fillStyle = op.color
      if (op.r) {
        roundRect(ctx, op.x, op.y, op.w, op.h, op.r)
        ctx.fill()
      } else {
        ctx.fillRect(op.x, op.y, op.w, op.h)
      }
      ctx.globalAlpha = 1
    } else if (op.t === 'text') {
      ctx.font = op.font
      ctx.fillStyle = op.color
      ctx.textAlign = op.align || 'left'
      ctx.fillText(op.s, op.x, op.y)
    } else if (op.t === 'line') {
      ctx.strokeStyle = op.color
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(op.x1, op.y1)
      ctx.lineTo(op.x2, op.y2)
      ctx.stroke()
    } else if (op.t === 'radar') {
      ctx.textAlign = 'left'
      drawRadar(ctx, op)
    }
  })
  ctx.textAlign = 'left'
  ctx.globalAlpha = 1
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
    winnerName: '',
    headlineRest: '',
    totalShareA: 50,
    totalShareB: 50,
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
    policyNote: POLICY_NOTE,
    // 长图画布的 CSS 高度（px），按完整报告内容动态计算
    shareCanvasHeight: 900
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

    const dims = result.dims.map((d) => {
      let winner = 'tie'
      if (Math.abs(d.scoreA - d.scoreB) > 1e-9) winner = d.scoreA > d.scoreB ? 'A' : 'B'
      const a = Number.isFinite(d.scoreA) ? d.scoreA : 0
      const b = Number.isFinite(d.scoreB) ? d.scoreB : 0
      return {
        key: d.key,
        label: d.label,
        weightText: '权重 ' + pct(d.weight),
        scoreAText: formatScore(d.scoreA),
        scoreBText: formatScore(d.scoreB),
        // 0–100 分直接映射为横条宽度百分比
        aWidth: Math.round(Math.max(0, Math.min(100, a))),
        bWidth: Math.round(Math.max(0, Math.min(100, b))),
        winner
      }
    })

    // 总分占比条：两段合计 100%
    const totalSum = result.totalA + result.totalB
    const totalShareA = totalSum > 0 ? Math.round((result.totalA / totalSum) * 100) : 50
    const totalShareB = 100 - totalShareA

    // 结论标题拆分：获胜方名称单独着色（其主题色），其余文字保持正文色
    const isTie = result.winner === 'tie'
    const winName = isTie ? '' : (result.winner === 'A' ? result.nameA : result.nameB)
    const splitHeadline = !!winName && summary.headline.indexOf(winName) === 0
    const headlineWinner = splitHeadline ? winName : ''
    const headlineRest = splitHeadline ? summary.headline.slice(winName.length) : summary.headline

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
      winnerName: headlineWinner,
      headlineRest,
      totalShareA,
      totalShareB,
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
      title: '跳槽吗 · 算清两份 offer 的真实性价比',
      path: '/pages/index/index'
    }
  },

  // —— 长图（完整对比报告）——
  drawShare() {
    return new Promise((resolve, reject) => {
      const query = (cb) => {
        wx.createSelectorQuery()
          .in(this)
          .select('#shareCanvas')
          .fields({ node: true, size: true })
          .exec((res) => {
            if (!res || !res[0] || !res[0].node) {
              reject(new Error('canvas not ready'))
              return
            }
            cb(res[0])
          })
      }

      // 第一步：按画布宽度测量完整报告所需高度与绘制指令
      query((first) => {
        const canvas = first.node
        const ctx = canvas.getContext('2d')
        const w = first.width
        const layout = buildShareLayout(ctx, w, this.data)
        const h = layout.height

        const paint = () => {
          query((info) => {
            const node = info.node
            const cctx = node.getContext('2d')
            // 长图限制 2 倍像素密度：清晰且避免超高画布占用过多内存
            const dpr = Math.min(getDpr(), 2)
            const cw = info.width
            const ch = info.height
            node.width = cw * dpr
            node.height = ch * dpr
            cctx.setTransform(dpr, 0, 0, dpr, 0, 0)
            paintShareOps(cctx, layout.ops, cw, h)
            resolve(node)
          })
        }

        // 第二步：把画布高度调整到实际内容高度，等渲染完成后再绘制
        if (Math.abs((Number(this.data.shareCanvasHeight) || 0) - h) < 1) {
          paint()
          return
        }
        this.setData({ shareCanvasHeight: h }, () => {
          if (typeof wx.nextTick === 'function') wx.nextTick(paint)
          else setTimeout(paint, 30)
        })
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
