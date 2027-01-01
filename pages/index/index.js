const storage = require('../../utils/storage')

Page({
  data: {
    features: [
      { title: '税前年收入', desc: '月薪 × 12 + 年度奖金 + 加班费 + 双边公积金，一眼看全' },
      { title: '有效时薪', desc: '把加班和通勤都算进分母，还原真实时薪' },
      { title: '五维雷达图', desc: '收入 / 时薪 / 生活平衡 / 工作环境 / 稳定性，轴上标权重' },
      { title: '可调权重综合分', desc: '拖动滑块实时重算，权重自动归一化' },
      { title: '决定性因素', desc: '告诉你哪一项真正决定了结论，以及多重权会反转' }
    ],
    historyCount: 0,
    hasDraft: false
  },

  onShow() {
    this.setData({
      historyCount: storage.listHistory().length,
      hasDraft: !!storage.getDraft()
    })
  },

  onStart() {
    wx.navigateTo({ url: '/pages/form/form?reset=1' })
  },

  onContinue() {
    wx.navigateTo({ url: '/pages/form/form' })
  },

  onHistory() {
    wx.navigateTo({ url: '/pages/history/history' })
  }
})
