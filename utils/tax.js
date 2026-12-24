/**
 * 个税与五险一金计算
 *
 * ⚠️ 口径为 2026 年现行规则，政策可能已更新。
 * 上线前请以国家税务总局、各地社保局最新规定为准。
 * 所有可调参数集中在 TAX_CONFIG，政策变化只需改这一处。
 */

const TAX_CONFIG = {
  policyYear: 2026,
  basicDeduction: 60000,      // 减除费用（起征点），元/年
  pensionRate: 0.08,          // 养老保险个人比例
  medicalRate: 0.02,          // 医疗保险个人比例
  unemploymentRate: 0.005,    // 失业保险个人比例
  fundRateMinPercent: 0,      // 公积金个人比例下限（%）
  fundRateMaxPercent: 12,     // 公积金个人比例上限（%）
  fundRateDefaultPercent: 8,  // 公积金个人比例默认值（%）
  // 综合所得年度税率表：[应纳税所得额上限, 税率, 速算扣除数]
  brackets: [
    [36000, 0.03, 0],
    [144000, 0.10, 2520],
    [300000, 0.20, 16920],
    [420000, 0.25, 31920],
    [660000, 0.30, 52920],
    [960000, 0.35, 85920],
    [Infinity, 0.45, 181920]
  ]
}

/** 社保个人部分合计比例 */
function socialRate() {
  return TAX_CONFIG.pensionRate + TAX_CONFIG.medicalRate + TAX_CONFIG.unemploymentRate
}

/**
 * 五险一金个人部分（年度）
 * @param {number} socialBase 社保基数，元/月
 * @param {number} fundBase 公积金基数，元/月
 * @param {number} fundRatePercent 公积金个人比例，百分数（0–12）
 */
function calcInsurance(socialBase, fundBase, fundRatePercent) {
  const social = socialBase * socialRate() * 12
  const fund = fundBase * (fundRatePercent / 100) * 12
  return { social, fund, total: social + fund }
}

/**
 * 综合所得年度个税（超额累进，速算扣除数法）
 * @param {number} taxable 应纳税所得额，元/年
 */
function calcTax(taxable) {
  if (!Number.isFinite(taxable) || taxable <= 0) return 0
  for (let i = 0; i < TAX_CONFIG.brackets.length; i++) {
    const [limit, rate, quick] = TAX_CONFIG.brackets[i]
    if (taxable <= limit) {
      return Math.max(0, taxable * rate - quick)
    }
  }
  return 0
}

module.exports = { TAX_CONFIG, socialRate, calcInsurance, calcTax }
