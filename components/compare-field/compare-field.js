/**
 * 双列对比输入组件：同一字段左右并排（左 Offer A / 右 Offer B）。
 * 事件 change / blur 携带 { field, index, value }，index 0 = A，1 = B。
 * 聚焦时对应列高亮（A 蓝 / B 橙），强化输入反馈与列归属。
 */
Component({
  properties: {
    label: { type: String, value: '' },
    field: { type: String, value: '' },
    valueA: { type: null, value: '' },
    valueB: { type: null, value: '' },
    inputType: { type: String, value: 'digit' },
    placeholder: { type: String, value: '请输入' },
    unit: { type: String, value: '' },
    hint: { type: String, value: '' },
    errorA: { type: String, value: '' },
    errorB: { type: String, value: '' },
    disabledA: { type: Boolean, value: false },
    disabledB: { type: Boolean, value: false }
  },
  data: {
    focusA: false,
    focusB: false
  },
  methods: {
    onFocus(e) {
      const index = Number(e.currentTarget.dataset.index)
      this.setData(index === 0
        ? { focusA: true, focusB: false }
        : { focusA: false, focusB: true })
    },
    onInput(e) {
      this.triggerEvent('change', {
        field: this.data.field,
        index: Number(e.currentTarget.dataset.index),
        value: e.detail.value
      })
    },
    onBlur(e) {
      const index = Number(e.currentTarget.dataset.index)
      this.setData(index === 0 ? { focusA: false } : { focusB: false })
      this.triggerEvent('blur', {
        field: this.data.field,
        index,
        value: e.detail.value
      })
    }
  }
})
