/**
 * 原生 Canvas 2D 雷达图（无第三方依赖）
 * properties:
 *   labels: string[]                 轴标签
 *   weights: string[]                与 labels 等长的权重文案（如 "20%"），可为空数组
 *   series: { name, color, values }[] values 为 0–100
 * 约定：宽高由外部 CSS 决定，绘制时按 pixelRatio 放大保证清晰度。
 * 绘制逻辑抽到 utils/radar-draw.js，与分享长图共用。
 */

const { drawRadar, getDpr } = require('../../utils/radar-draw')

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
          drawRadar(ctx, {
            x: 0,
            y: 0,
            width: w,
            height: h,
            labels,
            weights: this.data.weights || [],
            series
          })
        })
    }
  }
})
