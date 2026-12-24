/**
 * 全局常量：评分维度、单位性质、环境档位、学历、权重预设
 * ⚠️ 稳定性系数、学历起薪、权重预设均为**主观默认值**，集中在此便于统一调整。
 */

/** 6 个评分维度，顺序即雷达图轴顺序 */
const DIMS = [
  { key: 'netIncome', label: '税后年收入' },
  { key: 'disposable', label: '可支配收入' },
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

/** 工作环境 4 个滑块的档位 */
const ENV_LEVELS = [0.8, 0.9, 1.0, 1.1, 1.2]
const ENV_LEVEL_LABELS = ['很差', '偏差', '一般', '较好', '很好']

/** 工作环境 4 个子项 */
const ENV_FIELDS = [
  { key: 'workEnvironment', label: '办公环境' },
  { key: 'leadership', label: '领导/管理' },
  { key: 'teamwork', label: '团队氛围' },
  { key: 'canteen', label: '餐饮福利' }
]

/** 学历选项（base = 0 年起薪估算值，元/年，税前） */
const DEGREE_OPTIONS = [
  { key: 'highschool', label: '高中/中专及以下', base: 60000 },
  { key: 'college', label: '大专', base: 84000 },
  { key: 'bachelor', label: '本科', base: 120000 },
  { key: 'master', label: '硕士', base: 180000 },
  { key: 'phd', label: '博士', base: 240000 }
]

/** 权重预设（原始值 0–100，计算时归一化） */
const WEIGHT_PRESETS = [
  {
    key: 'balanced',
    label: '均衡',
    weights: { netIncome: 100, disposable: 100, hourly: 100, wlb: 100, environment: 100, stability: 100 }
  },
  {
    key: 'money',
    label: '钱优先',
    weights: { netIncome: 100, disposable: 100, hourly: 100, wlb: 30, environment: 30, stability: 30 }
  },
  {
    key: 'life',
    label: '生活优先',
    weights: { netIncome: 30, disposable: 30, hourly: 100, wlb: 100, environment: 100, stability: 30 }
  }
]

/** 展示用主题色：A / B */
const COLOR_A = '#2f6bff'
const COLOR_B = '#ff8a3d'

module.exports = {
  DIMS,
  EMPLOYER_TYPES,
  STABILITY_RANGE,
  ENV_LEVELS,
  ENV_LEVEL_LABELS,
  ENV_FIELDS,
  DEGREE_OPTIONS,
  WEIGHT_PRESETS,
  COLOR_A,
  COLOR_B
}
