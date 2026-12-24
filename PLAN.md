# Offer 对比小程序 · 实施计划（PLAN）

> 本文件是三轮 Grill Me 追问的共识产物，是后续写代码的唯一依据。
> 状态：**待确认**。第 12 节有一个待拍板项，确认后开始编码。

---

## 1. 目标

微信小程序，用于**并排对比两份工作 offer 的性价比**：

- 计算：税后年收入、实际可支配收入、有效时薪、可调权重综合评分
- 展示：对比卡片、明细表、雷达图
- 总结：影响结论最大的因素（加权贡献度 + 结论翻转提示）
- 交互：微信小程序原生适配，含表单校验（硬阻断 + 软警告两档）

---

## 2. 已锁定决策（三轮共识）

| # | 决策 | 结论 |
|---|---|---|
| 1 | 地域/币种 | 仅中国大陆、人民币（元） |
| 2 | 税后收入 | 内置个税 + 五险一金自动计算（年度汇算口径） |
| 3 | 可支配收入 | **可选参数**；未填则该维度从评分中剔除并重归一化 |
| 4 | 个人属性 | 学历 + 工作年限提为「我的背景」，全局只填一份（用途见第 12 节） |
| 5 | 有效时薪 | 由工时/加班/加班费/通勤推导，公式见第 5 节 |
| 6 | 评分维度 | 6 维：税后收入、可支配收入、有效时薪、工作生活平衡、工作环境、稳定性 |
| 7 | 技术路线 | **纯本地**，无云开发、无自建后端、无登录 |
| 8 | 表单校验 | 硬阻断（不提交）+ 软警告（可提交但标黄） |
| 9 | 页面范围 | 首页 / 表单 / 报告 / 历史记录，含分享报告能力 |
| 10 | 开发方式 | 微信原生 WXML/WXSS/JS，不引入跨端框架 |
| 11 | 雷达图 | 原生 Canvas 2D 手绘，不引入图表库（省包体积） |
| 12 | 权重 | 6 滑块实时调节、自动归一化、内置 3 套预设 + 自定义预设 |
| 13 | 历史记录 | 本地存储，上限 50 条，支持查看 / 回填编辑 / 删除 / 清空 |
| 14 | 分享 | 主：分享小程序卡片（不带薪资数字）；次：canvas 长图保存相册 |
| 15 | 阶段 | 先做到开发者工具 + 真机预览跑通，暂不提审 |

---

## 3. 目录结构

```
offer-compare-miniprogram/
├── PLAN.md                              # 本文件
├── app.js / app.json / app.wxss
├── project.config.json                  # appid 用测试号占位
├── sitemap.json
├── pages/
│   ├── index/    index.{js,json,wxml,wxss}      # 首页
│   ├── form/     form.{js,json,wxml,wxss}       # 3 步向导表单
│   ├── report/   report.{js,json,wxml,wxss}     # 对比报告
│   └── history/  history.{js,json,wxml,wxss}    # 历史记录
├── components/
│   ├── radar/        # Canvas 2D 雷达图
│   ├── field/        # 表单字段封装（label / input / error / warn）
│   └── score-bar/    # 维度得分对比条
└── utils/
    ├── tax.js        # 个税 + 五险一金（常量集中在 TAX_CONFIG）
    ├── calc.js       # 指标计算 + 6 维评分 + 综合分
    ├── insight.js    # 决定性因素 + 翻转提示
    ├── validate.js   # 硬阻断 + 软警告
    ├── storage.js    # 历史记录 CRUD + 权重预设
    └── format.js     # 金额 / 时长格式化
```

主包体积预计 < 200KB，**不需要分包**。无 `cloudfunctions/`（纯本地）。
无 `tabBar`（页面少，首页入口足够）。

---

## 4. 数据模型

```js
// 我的背景（全局一份）
profile = {
  degree: 'highschool' | 'college' | 'bachelor' | 'master' | 'phd',
  workYears: number            // 工作年限，0 = 应届
}

// 单份 offer
offer = {
  // 标识（仅展示，不参与计算）
  company: string, role: string, city: string,

  // 薪资与税务
  grossAnnual: number,         // 税前基本年薪（元，**不含加班费**）
  socialBase: number,          // 社保基数（元/月），默认 = grossAnnual / 12
  fundBase: number,            // 公积金基数（元/月），默认 = grossAnnual / 12
  fundRatePercent: number,       // 公积金个人比例，百分数（0–12，如 8 表示 8%）
  specialDeduction: number,    // 专项附加扣除（元/月，用户自行加总）

  // 工时与通勤
  workDaysPerWeek: number,     // 1–7
  dailyWorkHours: number,      // 每天常规工时
  dailyOvertimeHours: number,  // 每天加班小时
  hasOvertimePay: boolean,
  overtimeHourlyRate: number,  // 每小时加班费（元）
  dailyCommuteHours: number,   // 每天通勤（往返）小时
  wfhDaysPerWeek: number,      // 每周居家办公天数
  annualLeave: number,
  publicHolidays: number,      // 默认 11（中国法定），可改
  paidSickLeave: number,

  // 工作环境（各 0.8 / 0.9 / 1.0 / 1.1 / 1.2 五档）
  workEnvironment: number, leadership: number, teamwork: number, canteen: number,

  // 稳定性
  employerType: 'government' | 'state' | 'foreign' | 'listed' | 'private' | 'startup' | 'dispatch',

  // 可支配（可选，四项全填才计入）
  monthlyRent: number | null,        // 房租或房贷
  monthlyTransport: number | null,   // 通勤交通费
  monthlyFood: number | null,        // 餐饮
  monthlyOther: number | null        // 其他固定支出
}

// 权重（0–100 原始值，计算时归一化）
weights = { netIncome, disposable, hourly, wlb, environment, stability }

// 结果
result = {
  metricsA, metricsB,          // 见第 5 节
  dims: [{ key, label, scoreA, scoreB, weight, available }],
  totalA, totalB, winner,      // winner: 'A' | 'B' | 'tie'
  drivers: [{ key, label, gap, weight, contribution, share }],
  flips: [{ key, label, fromWeight, toWeight }],
  warnings: string[]
}

// 历史记录
record = { id, createdAt, profile, offerA, offerB, weights,
           summary: { winner, totalA, totalB, gap } }
```

---

## 5. 计算公式

```
D                = 52 × workDaysPerWeek − annualLeave − publicHolidays − paidSickLeave × 0.6
regularHours     = dailyWorkHours × D
overtimeHours    = dailyOvertimeHours × D
overtimePay      = hasOvertimePay ? overtimeHourlyRate × overtimeHours : 0
grossTotal       = grossAnnual + overtimePay

officeDays       = D × (1 − wfhDaysPerWeek ÷ workDaysPerWeek)
commuteHours     = dailyCommuteHours × officeDays

insurance        = socialBase × (养老8% + 医疗2% + 失业0.5%) × 12
                 + fundBase × (fundRatePercent ÷ 100) × 12
taxable          = max(0, grossTotal − insurance − 60000 − specialDeduction × 12)
tax              = 个税(taxable)                     // 7 级超额累进，年度税率表
netAnnual        = grossTotal − insurance − tax

workHoursTotal   = regularHours + overtimeHours
pureHourly       = netAnnual ÷ workHoursTotal        // 纯工时时薪（明细表展示）
effectiveHourly  = netAnnual ÷ (workHoursTotal + commuteHours)   // 有效时薪（评分用）
annualInput      = workHoursTotal + commuteHours     // 年总投入时间

livingCost       = (rent + transport + food + other) × 12   // 仅四项全填时
disposable       = netAnnual − livingCost                     // 未填则为 null
```

**个税年度税率表（综合所得）** ⚠️ 政策可能已更新，代码中集中在 `utils/tax.js` 的 `TAX_CONFIG`，页面标注口径年份，上线前请以国家税务总局最新规定为准。

| 级数 | 应纳税所得额（元/年） | 税率 | 速算扣除数 |
|---|---|---|---|
| 1 | ≤ 36,000 | 3% | 0 |
| 2 | 36,000 – 144,000 | 10% | 2,520 |
| 3 | 144,000 – 300,000 | 20% | 16,920 |
| 4 | 300,000 – 420,000 | 25% | 31,920 |
| 5 | 420,000 – 660,000 | 30% | 52,920 |
| 6 | 660,000 – 960,000 | 35% | 85,920 |
| 7 | > 960,000 | 45% | 181,920 |

---

## 6. 六维评分（绝对锚点 + 分段线性插值，区间外截断到 0/100）

| 维度 | key | 20 分 | 60 分 | 90 分 | 100 分 |
|---|---|---|---|---|---|
| 税后年收入 | `netIncome` | 10 万 | 30 万 | 60 万 | 100 万 |
| 可支配收入 | `disposable` | 5 万 | 15 万 | 30 万 | 50 万 |
| 有效时薪 | `hourly` | 30 元/时 | 80 元/时 | 150 元/时 | 250 元/时 |
| 工作生活平衡 | `wlb` | 年投入 3500 h | 2500 h | 2000 h | 1700 h |
| 工作环境 | `environment` | 见下 | | | |
| 稳定性 | `stability` | 见下 | | | |

- **工作生活平衡**（反向指标，投入越少分越高）：基于 `annualInput`（年总投入时间 = 年工时 + 年通勤）。
  假期已通过 `D` 体现（假期多 → 年总工时少 → 分数高），居家办公通过通勤减少体现。
- **工作环境**：`envFactor = workEnvironment × leadership × teamwork × canteen`，
  `score = clamp(50 + (envFactor − 1) × 80, 0, 100)`。
  ⚠️ **已去掉参考项目的「城市系数」**——城市差异已在可支配的生活成本中体现，避免同一因素计两遍。
- **稳定性**（单位性质 → 系数）：

| 单位性质 | 系数 | | 单位性质 | 系数 |
|---|---|---|---|---|
| 机关/事业单位 `government` | 1.20 | | 上市公司 `listed` | 1.00 |
| 国有企业 `state` | 1.10 | | 民营企业 `private` | 0.95 |
| 外资企业 `foreign` | 1.00 | | 创业公司 `startup` | 0.80 |
| | | | 劳务派遣 `dispatch` | 0.75 |

  `score = clamp((系数 − 0.70) ÷ (1.25 − 0.70) × 100, 0, 100)`

---

## 7. 权重与综合分

```
可用维度集 V = 六维中 available === true 的维度
w_i      = raw_i ÷ Σ_{j∈V} raw_j          // 自动归一化
total    = Σ_{i∈V} w_i × score_i
winner   = totalA > totalB ? 'A' : totalA < totalB ? 'B' : 'tie'
```

- **可支配未填** → 该维度 `available = false`，从 `V` 中剔除，剩余维度权重按比例重新归一化。
- 预设 3 套：均衡（各 100）/ 钱优先（收入类 100，其余 30）/ 生活优先（时薪+平衡+环境 100，其余 30）。
- 自定义预设可存本地。

---

## 8. 决定性因素与翻转提示

```
贡献度_i  = |scoreA_i − scoreB_i| × w_i
share_i   = 贡献度_i ÷ Σ贡献度
```

- **决定性因素**：取 `share` 最高的 1–2 个维度。
  文案模板：「决定结论的是**有效时薪**——A 比 B 高 32 分，权重占 25%，贡献了总差距的 61%」。
- **翻转提示**：对每个维度 `i`，枚举 `w_i` 从当前值到 0.99（步长 0.01），其余维度按原比例分配，
  一旦 `winner` 反转则记录最小 `w_i`。若存在，提示：「若把【工作生活平衡】权重从 15% 调到 40%，结论会反转」。
- 若 `winner === 'tie'`，不显示决定性因素，改为提示「两份 offer 综合分持平，建议看单项明细」。

---

## 9. 校验规则

### 硬阻断（不提交，红字 + 边框变红）

| 规则 |
|---|
| 必填字段为空 / 非数字 / 负数 |
| 每周工作天数 < 1 或 > 7 |
| 每周居家办公天数 > 每周工作天数 |
| 每天常规工时 + 每天加班小时 > 24 |
| 每天通勤小时 > 24 |
| 年假 + 法定假 + 病假 > 365 |
| 公积金比例 < 0 或 > 12% |
| 社保基数 ≤ 0 或 公积金基数 ≤ 0 |
| 可支配四项填了部分但未填全（要么全填要么全不填） |

### 软警告（可提交，黄色提示条）

| 规则 |
|---|
| 每天工时（常规 + 加班）> 14 小时 |
| 税前基本年薪 < 1 万 或 > 2000 万 |
| 每天通勤 > 6 小时 |
| 公积金比例 < 5%（低于常见下限） |
| 社保基数 > 月薪 × 3（可能超过当地封顶线，需手动下调） |
| 年工作日 `D` < 100（假期扣减过多） |
| 两份 offer 城市不同，但都没填生活成本（结论可能反转） |

**校验时机**：输入框失焦（blur）校验单字段；点「生成报告」时全量校验，滚动到第一个错误项。

---

## 10. 页面与交互

### pages/index（首页）
简介 + 「开始对比」主按钮 + 「历史记录」入口 + 一句隐私说明（「所有数据仅保存在你的手机本地，不上传服务器」）。

### pages/form（3 步向导）
顶部步骤条；底部「上一步 / 下一步 / 生成报告」。
1. **我的背景**：学历、工作年限
2. **Offer A**：四个折叠组 —— 薪资税务 / 工时通勤 / 环境与稳定性 / 生活成本（可选）
3. **Offer B**：同结构，顶部带 **「复制 A 的内容」** 按钮（两份 offer 多数字段相似，改少数几项即可）

### pages/report（报告页，自上而下）
1. **结论卡**：胜出方 + 综合分差 + 一句话结论
2. **对比卡片**：A/B 并排，6 维得分 + 综合分，胜出方高亮
3. **雷达图**：双系列叠加，未填维度该轴留空标「—」
4. **明细表**：行 = 指标，列 = A / B / 差值；胜出方用 A/B 主题色加粗打勾（**不用红绿**，避免歧义）
   行项：税前年总收入、加班费、五险一金个人部分、个税、税后年收入、年工作日、年工时、年通勤时间、
   纯工时时薪、有效时薪、可支配收入（未填显示「—」）、6 维得分、综合分
5. **决定性因素区**
6. **权重调节区**：6 滑块，拖动即实时重算
7. **操作栏**：保存到历史 / 分享 / 重新编辑

### pages/history
列表项：公司A vs 公司B · 日期 · 胜出方 · 分差。
操作：查看报告 / 回填表单再编辑 / 单条删除 / 清空全部（二次确认）。

---

## 11. 上线前与合规

- **类目**：工具类。⚠️ 具体类目与资质要求**以微信最新规则为准**，提审前请核实。
- **隐私**：不采集手机号、位置、麦克风；所有薪资数据仅存本机 `wx.setStorage`，**不上传任何服务器**。
- **相册**：保存长图用 `wx.saveImageToPhotosAlbum`，属隐私接口 —— 必须先弹授权说明、并在隐私协议中声明；
  用户拒绝后引导 `wx.openSetting`，不反复弹窗。⚠️ 隐私接口清单与 `requiredPrivateInfos` 声明范围**需核实官方最新文档**。
- **分享**：卡片只带标题，**不带任何薪资数字**；页面不出现「分享解锁」类诱导分享文案。
- **测试号**：`project.config.json` 用测试号 appid —— 测试号无法使用支付、订阅消息、云开发，
  本项目三者都不需要，**不影响开发与预览**；正式提审前换成你自己的 AppID。
- **不做**：不诱导分享、不伪造资质、不绕过审核。

---

## 12. 「我的背景」的用途：已拍板 = 方案 A ✅

**结论：学历 + 工作年限不进 6 维评分，只作「薪资达成率」参照。**

实现口径（三轮共识后的细化）：

```
背景期望年薪（税前） = 学历起薪估算 × 工作年限倍数
薪资达成率           = 税前总收入 ÷ 背景期望年薪
```

- 学历起薪估算表（`utils/expect.js`，**主观估算值，非统计数据**）：
  高中/中专 6 万、大专 8.4 万、本科 12 万、硕士 18 万、博士 24 万。
- 工作年限倍数曲线（线性插值，上限 15 年）：
  0 年 1.0、1 年 1.35、3 年 1.8、5 年 2.3、8 年 2.8、10 年 3.2、15 年 3.5。
- 表单里「背景期望年薪」**自动按学历 × 年限填入，用户可手动改**；一旦手动改过，就不再随学历/年限自动更新。
- 达成率显示在明细表「收入」分组下，与税后收入、时薪并列，不参与综合分计算。

**为什么不选 B（让锚点随背景缩放）**：会改动已锁定的绝对锚点表，且学历系数（0.9–2.0）× 经验倍数（0.8–3.9）的乘积范围过宽，直接缩放锚点容易失真。

---

## 14. 实现落地记录（编码阶段补充）

| 项 | 计划 | 实际实现 |
|---|---|---|
| 公积金比例 | `fundRate` 小数 0.05–0.12 | 改为 `fundRatePercent` 百分数 0–12，避免表单层反复换算出错 |
| 明细表维度行 | 与金额行同名 | 维度得分行加「（得分）」后缀，并为每行生成唯一 `key`（否则 `wx:key` 重复） |
| 空值报错 | 未细分 | 区分「没填」与「填错」两套文案，例如「请填写年假天数，没有则填 0」vs「年假不能为负」 |
| 长图画布 | 次按钮 | `#shareCanvas` 固定定位 + `opacity:0` + `z-index:-1`，保持在渲染树内供 `canvasToTempFilePath` 取图 |
| 权重拖动 | 实时重算 | `bindchanging` 加 120ms 节流，`bindchange`（松手）强制重算并落盘 |
| 校验时机 | 失焦 + 提交 | 额外：提交失败时自动展开全部分组，避免错误藏在折叠区里看不见 |

### 已通过的自动化自测（Node 直接调用计算内核）

60+ 条断言全部通过，覆盖：指标公式、加班费计入/不计入、居家办公通勤折算、可支配四项全填、
权重归一化与可支配缺失重归一化、权重全 0 不产生 NaN、决定性因素与翻转提示、明细表、
硬阻断 11 类、软警告、跨 offer 城市警告、极端输入（工时 0、假期扣光）无 Infinity/NaN。

⚠️ 上述自测只覆盖**计算内核**。页面渲染、Canvas 雷达图、picker/slider 交互、分享与相册授权
**必须在微信开发者工具 + 真机上验证**，见第 13 节清单。


---

## 13. 验证清单（写完后逐项跑）

- [ ] 两份 offer 输入不同数字，明细表差值方向与数值正确
- [ ] 可支配四项不填 → 该维度剔除、权重重归一化、雷达图该轴留空、出现「未填生活成本」提示
- [ ] 权重拖到极端 → 结论可反转、翻转提示正确出现
- [ ] 故意输入 0 工时 / 0 天 / 空值 → 被硬阻断拦住，**不出现 Infinity / NaN**
- [ ] 加班费开关切换 → 收入与时薪同步变化，无加班费时加班工时仍进分母
- [ ] 历史记录存到 51 条 → 淘汰最旧一条
- [ ] 回填编辑 → 表单完整还原，改完重新生成结果正确
- [ ] 真机预览 iOS + Android 各一次（样式、字体、Canvas 雷达图、分享卡片）
