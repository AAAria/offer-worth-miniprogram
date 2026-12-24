/**
 * 原生 Canvas 2D 雷达图（无第三方依赖）
 * properties:
 *   labels: string[]                 轴标签
 *   series: { name, color, values }[] values 为 0–100，null 表示该维度未参与评分
 * 约定：宽高由外部 CSS 决定，绘制时按 pixelRatio 放大保证清晰度。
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
    series: { type: Array, value: [] }
  },
  data: { ready: false },
  observers: {
    'labels, series': function () {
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
          const radius = Math.min(w, h) / 2 - 54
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

          // 轴标签：任一系列该维为 null 时标注「未填」
          ctx.font = '12px sans-serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          for (let i = 0; i < n; i++) {
            const missing = series.some((s) => s.values[i] === null || s.values[i] === undefined)
            const [x, y] = pointAt(i, 1.2)
            ctx.fillStyle = missing ? '#b0b6c4' : '#5b6274'
            ctx.fillText(missing ? labels[i] + '(未填)' : labels[i], x, y)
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
