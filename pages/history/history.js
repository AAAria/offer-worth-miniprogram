const storage = require('../../utils/storage')

function pad(n) {
  return n < 10 ? '0' + n : String(n)
}

function formatDate(ts) {
  const d = new Date(ts)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

Page({
  data: {
    list: []
  },

  onShow() {
    this.refresh()
  },

  refresh() {
    const list = storage.listHistory().map((r) => {
      const a = r.offers && r.offers[0] ? r.offers[0].company : ''
      const b = r.offers && r.offers[1] ? r.offers[1].company : ''
      const s = r.summary || {}
      let summaryText = '综合分持平'
      if (s.winner === 'A') summaryText = `${a || 'Offer A'} 胜出 ${Math.abs(s.gap || 0).toFixed(1)} 分`
      else if (s.winner === 'B') summaryText = `${b || 'Offer B'} 胜出 ${Math.abs(s.gap || 0).toFixed(1)} 分`
      return {
        id: r.id,
        title: `${a || 'Offer A'} vs ${b || 'Offer B'}`,
        dateText: formatDate(r.createdAt),
        summaryText,
        winner: s.winner || 'tie'
      }
    })
    this.setData({ list })
  },

  onView(e) {
    const id = e.currentTarget.dataset.id
    const record = storage.getRecord(id)
    if (!record) {
      wx.showToast({ title: '记录已不存在', icon: 'none' })
      this.refresh()
      return
    }
    storage.setCurrent({
      profile: record.profile,
      offers: record.offers,
      weights: record.weights,
      recordId: record.id
    })
    wx.navigateTo({ url: `/pages/report/report?id=${id}` })
  },

  onEdit(e) {
    const id = e.currentTarget.dataset.id
    const record = storage.getRecord(id)
    if (!record) {
      wx.showToast({ title: '记录已不存在', icon: 'none' })
      this.refresh()
      return
    }
    storage.setDraft({ profile: record.profile, offers: record.offers })
    wx.navigateTo({ url: '/pages/form/form' })
  },

  onDelete(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '删除这条记录？',
      content: '删除后无法恢复。',
      confirmText: '删除',
      confirmColor: '#e5484d',
      success: (res) => {
        if (!res.confirm) return
        storage.removeRecord(id)
        this.refresh()
      }
    })
  },

  onClear() {
    wx.showModal({
      title: '清空全部记录？',
      content: '将删除本机保存的所有对比记录，且无法恢复。',
      confirmText: '清空',
      confirmColor: '#e5484d',
      success: (res) => {
        if (!res.confirm) return
        storage.clearHistory()
        this.refresh()
      }
    })
  }
})
