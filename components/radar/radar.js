/**
 * 原生 Canvas 2D 雷达图（无第三方依赖）
 * properties:
 *   labels: string[]                 轴标签
 *   weights: string[]                与 labels 等长的权重文案（如 "20%"），可为空数组
 *   series: { name, color, values }[] values 为 0–100
 * 约定：宽高由外部 CSS 决定，绘制时按 pixelRatio 放大保证清晰度。
 * 轴标签画两行（标签 + 权重），避免「税前年收入 20%」单行横向溢出画布。
 */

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

function clampRatio(v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return 0
  return Math.max(0, Math.min(100, v)) / 100
}

Component({
  properties: {
    labels: { type: Array, value: [] },
    weights: { type: Array, value: [] },
    series: { type: Array, value: [] }
  },
  data: { ready: false },
  observers: {
    'labels, weights, series': function () {
      if (this.data.ready) this.draw()
    }
  },
  lifetimes: {
    ready() {
      this.setData({ ready: true })
      this.draw()
    }
  },
  methods: {
    draw() {
      const labels = this.data.labels
      const series = this.data.series
      if (!labels || !labels.length || !series || !series.length) return

      wx.createSelectorQuery()
        .in(this)
        .select('#radarCanvas')
        .fields({ node: true, size: true })
        .exec((res) => {
          if (!res || !res[0] || !res[0].node) return
          const canvas = res[0].node
          const ctx = canvas.getContext('2d')
          const dpr = getDpr()
          const w = res[0].width
          const h = res[0].height
          canvas.width = w * dpr
          canvas.height = h * dpr
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
          ctx.clearRect(0, 0, w, h)

          const cx = w / 2
          const cy = h / 2
          // 预留 44px：顶部轴标签最上边缘 = cy − 1.18r − 13 ≥ 0
          // （1.18 为标签外扩比例，13 为「标签行 + 权重行」向上占用的高度）
          const radius = Math.min(w, h) / 2 - 44
          const n = labels.length
          const angleAt = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n
          const pointAt = (i, ratio) => {
            const a = angleAt(i)
            return [cx + radius * ratio * Math.cos(a), cy + radius * ratio * Math.sin(a)]
          }

          // 网格：3 圈
          ctx.lineWidth = 1
          ctx.strokeStyle = '#e6e9f0'
          ;[1 / 3, 2 / 3, 1].forEach((r) => {
            ctx.beginPath()
            for (let i = 0; i < n; i++) {
              const [x, y] = pointAt(i, r)
              if (i === 0) ctx.moveTo(x, y)
              else ctx.lineTo(x, y)
            }
            ctx.closePath()
            ctx.stroke()
          })

          // 轴线
          for (let i = 0; i < n; i++) {
            const [x, y] = pointAt(i, 1)
            ctx.beginPath()
            ctx.moveTo(cx, cy)
            ctx.lineTo(x, y)
            ctx.stroke()
          }

          // 轴标签：两行 —— 上行维度名，下行权重百分比
          const weights = this.data.weights || []
          const hasWeights = weights.length === n
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          for (let i = 0; i < n; i++) {
            let [x, y] = pointAt(i, 1.18)
            const wText = hasWeights ? String(weights[i] || '') : ''

            ctx.font = '12px sans-serif'
            // 横向夹紧，防止左右两侧标签被画布裁切
            const half = ctx.measureText(labels[i]).width / 2
            x = Math.max(half + 4, Math.min(w - half - 4, x))

            ctx.fillStyle = '#5b6274'
            ctx.fillText(labels[i], x, wText ? y - 7 : y)

            if (wText) {
              ctx.font = '10px sans-serif'
              ctx.fillStyle = '#9aa0b0'
              ctx.fillText(wText, x, y + 8)
            }
          }

          // 数据多边形：先 B 后 A，保证 A 在上层
          for (let s = series.length - 1; s >= 0; s--) {
            const item = series[s]
            ctx.beginPath()
            for (let i = 0; i < n; i++) {
              const [x, y] = pointAt(i, clampRatio(item.values[i]))
              if (i === 0) ctx.moveTo(x, y)
              else ctx.lineTo(x, y)
            }
            ctx.closePath()
            ctx.globalAlpha = 0.18
            ctx.fillStyle = item.color
            ctx.fill()
            ctx.globalAlpha = 1
            ctx.lineWidth = 2
            ctx.strokeStyle = item.color
            ctx.stroke()

            for (let i = 0; i < n; i++) {
              const v = item.values[i]
              if (v === null || v === undefined) continue
              const [x, y] = pointAt(i, clampRatio(v))
              ctx.beginPath()
              ctx.arc(x, y, 3, 0, Math.PI * 2)
              ctx.fillStyle = item.color
              ctx.fill()
            }
          }
        })
    }
  }
})
