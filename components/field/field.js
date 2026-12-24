Component({
  properties: {
    label: { type: String, value: '' },
    field: { type: String, value: '' },
    value: { type: null, value: '' },
    inputType: { type: String, value: 'digit' },
    placeholder: { type: String, value: '请输入' },
    unit: { type: String, value: '' },
    hint: { type: String, value: '' },
    error: { type: String, value: '' },
    disabled: { type: Boolean, value: false }
  },
  methods: {
    onInput(e) {
      this.triggerEvent('change', { field: this.data.field, value: e.detail.value })
    },
    onBlur(e) {
      this.triggerEvent('blur', { field: this.data.field, value: e.detail.value })
    }
  }
})
