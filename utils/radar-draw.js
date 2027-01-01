/**
 * 雷达图绘制（Canvas 2D），供页面雷达组件与分享长图共用。
 * 入口：drawRadar(ctx, { x, y, width, height, labels, weights, series })
 * - 在 (x, y) 起、width × height 的区域内绘制，圆心为区域中心
 * - 轴标签画两行：维度名 + 权重胶囊，横向夹紧防止越界
 * - 调用方负责清屏、缩放（dpr）与背景色
 */

function clampRatio(v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return 0
  return Math.max(0, Math.min(100, v)) / 100
}

/** '#rrggbb' → 'rgba(r,g,b,a)'，非 6 位 hex 原样返回 */
function hexToRgba(color, alpha) {
  const hex = String(color || '').trim()
  if (hex.length !== 7 || hex[0] !== '#') return hex
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return hex
  return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')'
}

/** 圆角矩形路径（不依赖 ctx.roundRect，兼容旧基础库） */
function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

function drawRadar(ctx, opts) {
  const options = opts || {}
  const labels = options.labels || []
  const series = options.series || []
  const weights = options.weights || []
  const width = Number(options.width) || 0
  const height = Number(options.height) || 0
  if (!labels.length || !series.length || width <= 0 || height <= 0) return

  const originX = Number(options.x) || 0
  const originY = Number(options.y) || 0
  const n = labels.length
  const cx = originX + width / 2
  const cy = originY + height / 2
  // 预留 46px：顶部标签「维度名 + 权重胶囊」完整落在区域内
  const radius = Math.max(10, Math.min(width, height) / 2 - 46)
  const angleAt = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n
  const pointAt = (i, ratio) => {
    const a = angleAt(i)
    return [cx + radius * ratio * Math.cos(a), cy + radius * ratio * Math.sin(a)]
  }

  // 网格：内两圈淡、最外圈稍深，形成层次（玻璃底上略微加深以保证可读）
  ctx.lineWidth = 1
  ctx.strokeStyle = '#dde3f1'
  ;[1 / 3, 2 / 3].forEach((r) => {
    ctx.beginPath()
    for (let i = 0; i < n; i++) {
      const [x, y] = pointAt(i, r)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.closePath()
    ctx.stroke()
  })
  ctx.strokeStyle = '#c7cfdf'
  ctx.beginPath()
  for (let i = 0; i < n; i++) {
    const [x, y] = pointAt(i, 1)
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
  ctx.stroke()

  // 轴线
  ctx.strokeStyle = '#d2d9e8'
  for (let i = 0; i < n; i++) {
    const [x, y] = pointAt(i, 1)
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.lineTo(x, y)
    ctx.stroke()
  }

  // 刻度：沿顶轴右侧标 25 / 50 / 75
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.font = '9px sans-serif'
  ctx.fillStyle = '#9aa3ba'
  ;[25, 50, 75].forEach((p) => {
    ctx.fillText(String(p), cx + 5, cy - radius * (p / 100))
  })

  // 轴标签：维度名 + 权重胶囊
  const hasWeights = weights.length === n
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let i = 0; i < n; i++) {
    let [x, y] = pointAt(i, 1.18)
    const name = String(labels[i] || '')
    const wText = hasWeights ? String(weights[i] || '') : ''

    ctx.font = 'bold 12px sans-serif'
    const nameW = ctx.measureText(name).width
    ctx.font = '10px sans-serif'
    const pillW = wText ? ctx.measureText(wText).width + 14 : 0
    const pillH = 16

    // 横向夹紧，防止左右两侧标签被裁切
    const half = Math.max(nameW / 2, pillW / 2)
    x = Math.max(originX + half + 4, Math.min(originX + width - half - 4, x))

    ctx.font = 'bold 12px sans-serif'
    ctx.fillStyle = '#3d4557'
    ctx.fillText(name, x, wText ? y - 9 : y)

    if (wText) {
      const py = y + 8
      // 权重胶囊：品牌色淡染玻璃底 + 同色系描边，与页面胶囊体系一致，避免突兀白块
      ctx.fillStyle = 'rgba(47, 107, 255, 0.12)'
      roundRect(ctx, x - pillW / 2, py - pillH / 2, pillW, pillH, pillH / 2)
      ctx.fill()
      ctx.lineWidth = 1
      ctx.strokeStyle = 'rgba(47, 107, 255, 0.26)'
      ctx.stroke()
      ctx.font = '10px sans-serif'
      ctx.fillStyle = '#3d5bb5'
      ctx.fillText(wText, x, py)
    }
  }

  // 数据多边形：先画后者再画前者（A 在上层）；径向渐变填充强调「越靠外分越高」
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  for (let s = series.length - 1; s >= 0; s--) {
    const item = series[s]
    const pts = []
    for (let i = 0; i < n; i++) {
      pts.push(pointAt(i, clampRatio(item.values[i])))
    }
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius)
    grad.addColorStop(0, hexToRgba(item.color, 0.05))
    grad.addColorStop(1, hexToRgba(item.color, 0.28))

    ctx.beginPath()
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) ctx.moveTo(pts[i][0], pts[i][1])
      else ctx.lineTo(pts[i][0], pts[i][1])
    }
    ctx.closePath()
    ctx.fillStyle = grad
    ctx.fill()
    ctx.lineWidth = 2.5
    ctx.strokeStyle = item.color
    ctx.stroke()
  }

  // 顶点：白底圆点 + 系列色内点，重叠处也清晰可辨
  for (let s = series.length - 1; s >= 0; s--) {
    const item = series[s]
    for (let i = 0; i < n; i++) {
      const v = item.values[i]
      if (v === null || v === undefined) continue
      const [x, y] = pointAt(i, clampRatio(v))
      ctx.beginPath()
      ctx.arc(x, y, 4, 0, Math.PI * 2)
      ctx.fillStyle = '#ffffff'
      ctx.fill()
      ctx.beginPath()
      ctx.arc(x, y, 2.4, 0, Math.PI * 2)
      ctx.fillStyle = item.color
      ctx.fill()
    }
  }
}

/** 设备像素比（雷达组件与长图绘制共用，失败时兜底 2） */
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

module.exports = { drawRadar, roundRect, getDpr }
