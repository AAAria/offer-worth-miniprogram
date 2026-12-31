/**
 * 全局常量：评分维度、单位性质、环境档位、公积金比例、权重预设
 * ⚠️ 稳定性系数、权重预设均为**主观默认值**，集中在此便于统一调整。
 */

/** 5 个评分维度，顺序即雷达图轴顺序 */
const DIMS = [
  { key: 'income', label: '税前年收入' },
  { key: 'hourly', label: '有效时薪' },
  { key: 'wlb', label: '工作生活平衡' },
  { key: 'environment', label: '工作环境' },
  { key: 'stability', label: '稳定性' }
]

/** 单位性质 → 稳定性系数 */
const EMPLOYER_TYPES = [
  { key: 'government', label: '机关/事业单位', coef: 1.20 },
  { key: 'state', label: '国有企业', coef: 1.10 },
  { key: 'foreign', label: '外资企业', coef: 1.00 },
  { key: 'listed', label: '上市公司', coef: 1.00 },
  { key: 'private', label: '民营企业', coef: 0.95 },
  { key: 'startup', label: '创业公司', coef: 0.80 },
  { key: 'dispatch', label: '劳务派遣', coef: 0.75 }
]

/** 稳定性系数映射区间：score = (coef - MIN) / (MAX - MIN) * 100 */
const STABILITY_RANGE = { min: 0.70, max: 1.25 }

/** 公积金个人缴存比例（%）。按个人与单位等额缴存计，双边计入税前年收入 */
const FUND_RATE = { minPercent: 0, maxPercent: 12, defaultPercent: 8 }

/** 工作环境 4 个滑块的档位 */
const ENV_LEVELS = [0.8, 0.9, 1.0, 1.1, 1.2]
const ENV_LEVEL_LABELS = ['很差', '偏差', '一般', '较好', '很好']

/** 工作环境 4 个子项，相乘后映射为「工作环境」得分 */
const ENV_FIELDS = [
  { key: 'workEnvironment', label: '办公环境' },
  { key: 'leadership', label: '领导/管理' },
  { key: 'teamwork', label: '团队氛围' },
  { key: 'canteen', label: '餐饮福利' }
]

/** 权重预设（原始值 0–100，计算时归一化） */
const WEIGHT_PRESETS = [
  {
    key: 'balanced',
    label: '均衡',
    weights: { income: 100, hourly: 100, wlb: 100, environment: 100, stability: 100 }
  },
  {
    key: 'money',
    label: '钱优先',
    weights: { income: 100, hourly: 100, wlb: 30, environment: 30, stability: 30 }
  },
  {
    key: 'life',
    label: '生活优先',
    weights: { income: 30, hourly: 100, wlb: 100, environment: 100, stability: 30 }
  }
]

/** 展示用主题色：A / B */
const COLOR_A = '#2f6bff'
const COLOR_B = '#ff8a3d'

module.exports = {
  DIMS,
  EMPLOYER_TYPES,
  STABILITY_RANGE,
  FUND_RATE,
  ENV_LEVELS,
  ENV_LEVEL_LABELS,
  ENV_FIELDS,
  WEIGHT_PRESETS,
  COLOR_A,
  COLOR_B
}
