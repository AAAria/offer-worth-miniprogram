App({
  globalData: {
    // 报告页直接读取的当前输入，避免通过 URL 传递大量参数
    currentInput: null
  },
  onLaunch() {
    // 纯本地应用：无登录、无云开发、无网络请求
  }
})
