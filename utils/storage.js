/**
 * 本地存储：历史记录、当前输入、草稿、权重与预设
 * 所有数据仅保存在用户手机本地，不上传任何服务器。
 * ⚠️ wx.setStorageSync 单 key 上限 1MB；历史记录上限 50 条，远低于该限制。
 *
 * 键名带 _v3，历史模型与当前模型互不兼容（无法换算），因此旧键一律不再读取：
 * - v1：税前年薪 + 社保/公积金基数 + 专项附加扣除 + 法定假 + 我的背景
 * - v2：税前月薪 + 奖金倍数，但仍是「6 维 + 税后口径 + 20 行明细表」，含 netIncome / disposable 维度
 * - v3（当前）：5 维（income / hourly / wlb / environment / stability）+ 税前口径 + 5 行时薪表
 * v1 / v2 数据仍留在本机，未被删除。
 */

const KEYS = {
  HISTORY: 'offer_compare_history_v3',
  CURRENT: 'offer_compare_current_v3',
  DRAFT: 'offer_compare_draft_v3',
  WEIGHTS: 'offer_compare_weights_v3',
  PRESETS: 'offer_compare_weight_presets_v3'
}

const MAX_HISTORY = 50

function read(key, fallback) {
  try {
    const v = wx.getStorageSync(key)
    return v === '' || v === null || v === undefined ? fallback : v
  } catch (e) {
    return fallback
  }
}

function write(key, value) {
  try {
    wx.setStorageSync(key, value)
    return true
  } catch (e) {
    return false
  }
}

function remove(key) {
  try {
    wx.removeStorageSync(key)
  } catch (e) {
    // 忽略：删除失败不影响主流程
  }
}

/** 历史记录列表（按时间倒序） */
function listHistory() {
  const list = read(KEYS.HISTORY, [])
  return Array.isArray(list) ? list : []
}

/** 新增或更新一条记录；超出上限淘汰最旧 */
function saveRecord(record) {
  const list = listHistory()
  const idx = list.findIndex(r => r.id === record.id)
  if (idx >= 0) {
    list[idx] = record
  } else {
    list.unshift(record)
  }
  const trimmed = list.slice(0, MAX_HISTORY)
  const ok = write(KEYS.HISTORY, trimmed)
  if (!ok) {
    // 存储写入失败时再砍一半重试
    write(KEYS.HISTORY, trimmed.slice(0, Math.floor(MAX_HISTORY / 2)))
  }
  return ok
}

function getRecord(id) {
  return listHistory().find(r => r.id === id) || null
}

function removeRecord(id) {
  const list = listHistory().filter(r => r.id !== id)
  return write(KEYS.HISTORY, list)
}

function clearHistory() {
  return write(KEYS.HISTORY, [])
}

/** 当前报告输入（报告页读取） */
function getCurrent() {
  return read(KEYS.CURRENT, null)
}

function setCurrent(input) {
  return write(KEYS.CURRENT, input)
}

/** 表单草稿（中途退出后继续填写） */
function getDraft() {
  return read(KEYS.DRAFT, null)
}

function setDraft(draft) {
  return write(KEYS.DRAFT, draft)
}

function clearDraft() {
  remove(KEYS.DRAFT)
}

/** 权重 */
function getWeights() {
  return read(KEYS.WEIGHTS, null)
}

function setWeights(weights) {
  return write(KEYS.WEIGHTS, weights)
}

/** 自定义权重预设 */
function getPresets() {
  const list = read(KEYS.PRESETS, [])
  return Array.isArray(list) ? list : []
}

function savePreset(preset) {
  const list = getPresets()
  const idx = list.findIndex(p => p.key === preset.key)
  if (idx >= 0) list[idx] = preset
  else list.push(preset)
  return write(KEYS.PRESETS, list)
}

function removePreset(key) {
  return write(KEYS.PRESETS, getPresets().filter(p => p.key !== key))
}

module.exports = {
  KEYS,
  MAX_HISTORY,
  listHistory,
  saveRecord,
  getRecord,
  removeRecord,
  clearHistory,
  getCurrent,
  setCurrent,
  getDraft,
  setDraft,
  clearDraft,
  getWeights,
  setWeights,
  getPresets,
  savePreset,
  removePreset
}
