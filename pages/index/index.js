const storage = require('../../utils/storage')

Page({
  data: {
    features: [
      { title: '税后年收入', desc: '内置个税与五险一金，按年度汇算口径算到手' },
      { title: '实际可支配收入', desc: '扣掉房租、通勤、餐饮后真正能留下的钱' },
      { title: '有效时薪', desc: '把加班和通勤都算进分母，还原真实时薪' },
      { title: '可调权重综合分', desc: '6 个维度自由调权，雷达图一眼看出差异' },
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
