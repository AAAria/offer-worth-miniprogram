/**
 * 结论洞察：决定性因素（加权贡献度）+ 结论翻转提示
 */

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v)
}

/**
 * 加权贡献度：贡献度_i = |得分差_i| × 归一化权重_i
 * 只看分差会误判 —— 分差大但权重低的维度未必决定结论。
 */
function buildDrivers(dims) {
  const active = dims.filter(d => d.available && d.weight > 0)
  const total = active.reduce((s, d) => s + Math.abs(d.scoreA - d.scoreB) * d.weight, 0)
  const drivers = active.map(d => {
    const contribution = Math.abs(d.scoreA - d.scoreB) * d.weight
    return {
      key: d.key,
      label: d.label,
      gap: d.scoreA - d.scoreB,
      weight: d.weight,
      contribution,
      share: total > 0 ? contribution / total : 0
    }
  })
  drivers.sort((a, b) => b.contribution - a.contribution)
  return {
    total,
    drivers: drivers.filter(d => d.contribution > 0).slice(0, 2)
  }
}

/**
 * 翻转提示：把某个维度的权重调到多少，结论会反转
 * 其余维度按原原始权重比例分配剩余权重。
 */
function findFlips(dims, winner) {
  if (winner === 'tie') return []
  const active = dims.filter(d => d.available && d.raw > 0)
  if (active.length < 2) return []

  const flips = []
  for (let t = 0; t < active.length; t++) {
    const target = active[t]
    const others = active.filter(d => d.key !== target.key)
    const otherRawSum = others.reduce((s, d) => s + d.raw, 0)
    if (otherRawSum <= 0) continue

    for (let w = target.weight + 0.01; w < 0.999; w += 0.01) {
      let a = 0
      let b = 0
      for (let i = 0; i < others.length; i++) {
        const o = others[i]
        const ow = (1 - w) * o.raw / otherRawSum
        a += ow * o.scoreA
        b += ow * o.scoreB
      }
      a += w * target.scoreA
      b += w * target.scoreB
      const next = Math.abs(a - b) < 1e-9 ? 'tie' : (a > b ? 'A' : 'B')
      if (next !== winner) {
        flips.push({
          key: target.key,
          label: target.label,
          fromWeight: target.weight,
          toWeight: w,
          toWinner: next
        })
        break
      }
    }
  }

  flips.sort((x, y) => x.toWeight - y.toWeight)
  return flips
}

/** 生成结论文案 */
function buildSummary(result, insights) {
  const { winner, totalA, totalB, dims } = result
  const nameA = result.nameA || 'Offer A'
  const nameB = result.nameB || 'Offer B'

  if (winner === 'tie') {
    return {
      headline: '两份 offer 综合分持平',
      detail: '综合分差距不足 0.1 分，建议直接看下方明细表的单项差异。'
    }
  }

  const winnerName = winner === 'A' ? nameA : nameB
  const loserName = winner === 'A' ? nameB : nameA
  const gap = Math.abs(totalA - totalB)
  const headline = `${winnerName} 胜出 ${gap.toFixed(1)} 分`

  const parts = []
  insights.drivers.forEach(d => {
    const higher = d.gap > 0 ? nameA : nameB
    parts.push(
      `【${d.label}】${higher} 高 ${Math.abs(d.gap).toFixed(1)} 分，权重占 ${(d.weight * 100).toFixed(0)}%，贡献了总差距的 ${(d.share * 100).toFixed(0)}%`
    )
  })

  let detail = parts.length ? `决定结论的是${parts.join('；')}。` : ''
  if (!result.disposableAvailable) {
    detail += '未填写生活成本，可支配收入维度未参与评分；若两份 offer 城市不同，结论可能反转。'
  } else if (insights.flips.length) {
    const f = insights.flips[0]
    detail += `若把【${f.label}】权重从 ${(f.fromWeight * 100).toFixed(0)}% 调到 ${(f.toWeight * 100).toFixed(0)}%，结论会反转。`
  } else {
    detail += `在当前权重下，${loserName} 无法通过调整单一维度权重反超。`
  }

  return { headline, detail }
}

module.exports = { buildDrivers, findFlips, buildSummary, isNum }
