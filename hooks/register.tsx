import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionRateLimit } from 'claude-code'

import type { Limit, Limits, Look } from '../types'

const limits = atom({ plugin: 'peters-super-simple-usage-bar', key: 'limits' } as const, {
  fiveHour: null,
  sevenDay: null,
  fable: null,
})
const look = atom({ plugin: 'peters-super-simple-usage-bar', key: 'look' } as const, 1)
const isPicking = atom({ plugin: 'peters-super-simple-usage-bar', key: 'isPicking' } as const, false)
const isAsking = atom({ plugin: 'peters-super-simple-usage-bar', key: 'isAsking' } as const, false)

// 5시간·주간은 Claude Code가 응답마다 모드에 직접 준다.
const fromEngine = (windows: readonly SessionRateLimit[], kind: string): Limit | null => {
  const found = windows.find(w => w.kind === kind)
  // 앱의 사용량 카드처럼 올림한다(23.1 → 24).
  return found ? { percent: Math.ceil(found.percentUsed), resetsAt: found.resetsAt } : null
}

type UsageEntry = {
  kind: string
  percent: number
  resets_at: string | null
  scope: { model: { display_name: string } | null } | null
}

// Fable 주간 한도는 모드에 오지 않아서 Claude Code를 따로 띄워 get_usage로 묻는다.
// 모델을 부르지 않으므로 사용량이 들지 않는다. --safe-mode는 플러그인을 끄므로
// 이 모드가 자식 안에서 다시 뜨는 일도 막는다.
async function askClaudeCode($: EngineInterface): Promise<Limits> {
  const claude = (await $.env.get('CLAUDE_CODE_EXECPATH')) ?? 'claude'
  const { stdout } = await $.process.run(
    [
      claude, '--safe-mode', '--no-session-persistence', '-p', '--verbose',
      '--input-format', 'stream-json', '--output-format', 'stream-json',
    ],
    {
      stdin: `${JSON.stringify({
        type: 'control_request',
        request_id: 'usage',
        request: { subtype: 'get_usage', skip_behaviors: true },
      })}\n`,
    },
  )
  const line = stdout.split('\n').find(l => l.includes('"control_response"'))
  const entries: UsageEntry[] = JSON.parse(line ?? '{}').response.response.rate_limits.limits
  const pick = (isMatch: (entry: UsageEntry) => boolean): Limit | null => {
    const found = entries.find(isMatch)
    return found ? { percent: found.percent, resetsAt: found.resets_at ?? undefined } : null
  }

  return {
    fiveHour: pick(e => e.kind === 'session'),
    sevenDay: pick(e => e.kind === 'weekly_all'),
    fable: pick(e => e.kind === 'weekly_scoped' && e.scope?.model?.display_name === 'Fable'),
  }
}

async function refresh($: EngineInterface): Promise<void> {
  // 화면이 없는 세션(claude -p)에서는 묻지 않는다.
  if ((await $.session.surfaces()).length === 0) return

  try {
    const fresh = await askClaudeCode($)
    await update($, limits, old => ({
      fiveHour: fresh.fiveHour ?? old.fiveHour,
      sevenDay: fresh.sevenDay ?? old.sevenDay,
      fable: fresh.fable,
    }))
  } catch {
    // 못 읽었으면 옛 값을 새 값처럼 두지 않고 "–"로 되돌린다.
    await update($, limits, old => ({ ...old, fable: null }))
  }
}

const LOOKS: readonly { id: Look; name: string }[] = [
  { id: 1, name: 'Bar' },
  { id: 2, name: 'Group' },
  { id: 3, name: 'Plain' },
  { id: 4, name: 'Battery' },
  { id: 5, name: 'Donut' },
]

// 게이지 그라데이션의 왼쪽(from)과 오른쪽(to) 색. Radix Colors 어두운 테마의 11·9단계.
const HUES = {
  blue: { from: '#70b8ff', to: '#0090ff' },
  purple: { from: '#baa7ff', to: '#6e56cf' },
  orange: { from: '#ffa057', to: '#f76b15' },
}
const MINUTE = 60_000

const hex = (n: number) => Math.round(n).toString(16).padStart(2, '0')

// a와 b를 섞은 색. t가 0이면 a, 1이면 b.
function mix(a: string, b: string, t: number): string {
  const at = (color: string, i: number) => parseInt(color.slice(i, i + 2), 16)
  return `#${[1, 3, 5].map(i => hex(at(a, i) + (at(b, i) - at(a, i)) * t)).join('')}`
}

// 2d20h, 4h28, 28m
function remaining(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / MINUTE))
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  if (days > 0) return `${days}d${hours}h`
  if (hours > 0) return `${hours}h${String(minutes % 60).padStart(2, '0')}`
  return `${minutes}m`
}

const svg = (width: number, height: number, body: string) => ({
  width,
  height,
  source: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`,
})

// 앱에서 쓰는 게이지 그림
function gauge(style: Look, left: number, [start, end]: [string, string], track: string) {
  const fade = `<defs><linearGradient id="g"><stop offset="0" stop-color="${start}"/><stop offset="1" stop-color="${end}"/></linearGradient></defs>`
  if (style === 4) {
    return svg(29, 12, `${fade}<rect x="0.6" y="0.6" width="24.8" height="10.8" rx="3.2" fill="none" stroke="${track}" stroke-opacity="0.7" stroke-width="1.2"/>
<rect x="26.6" y="3.8" width="2" height="4.4" rx="1" fill="${track}" opacity="0.7"/>
<rect x="2.4" y="2.4" width="${(21.2 * left) / 100}" height="7.2" rx="1.8" fill="url(#g)"/>`)
  }
  if (style === 5) {
    const round = 2 * Math.PI * 5
    const arc = left > 0
      ? `<circle cx="7" cy="7" r="5" stroke="url(#g)" stroke-dasharray="${(round * left) / 100} ${round}"/>`
      : ''
    return svg(14, 14, `${fade}<g transform="rotate(-90 7 7)" fill="none" stroke-width="2.8"><circle cx="7" cy="7" r="5" stroke="${track}" opacity="0.28"/>${arc}</g>`)
  }
  const fill = left > 0 ? Math.max(6, (44 * left) / 100) : 0
  return svg(44, 6, `${fade}<rect width="44" height="6" rx="3" fill="${track}" opacity="0.25"/><rect width="${fill}" height="6" rx="3" fill="url(#g)"/>`)
}

const REFRESH_ICON = svg(14, 14, '<g fill="none" stroke="#8f8d86" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11.6 5.2A5 5 0 1 0 12 7.6"/><path d="M12.2 2.4V5.4H9.2"/></g>')
const REFRESH_BUSY_ICON = svg(14, 14, '<g fill="#8f8d86"><circle cx="3" cy="7" r="1.2"/><circle cx="7" cy="7" r="1.2"/><circle cx="11" cy="7" r="1.2"/></g>')
const TEETH = [0, 45, 90, 135, 180, 225, 270, 315]
  .map(turn => `<path d="M7 1.1V2.9" transform="rotate(${turn} 7 7)"/>`)
  .join('')
const SETTINGS_ICON = svg(14, 14, `<g fill="none" stroke="#8f8d86" stroke-width="1.6" stroke-linecap="round"><circle cx="7" cy="7" r="3.7" stroke-width="1.4"/><circle cx="7" cy="7" r="1.1" stroke-width="1.2"/>${TEETH}</g>`)

// 터미널에서 쓰는 게이지 글자: [찬 부분, 빈 부분]
function glyphs(style: Look, left: number): [string, string] {
  if (style === 5) return [['○', '◔', '◑', '◕', '●'][left > 0 ? Math.max(1, Math.round(left / 25)) : 0]!, '']
  // 조금이라도 남았으면 한 칸은 채운다.
  const cells = style === 4 ? 5 : 8
  const filled = left > 0 ? Math.max(1, Math.round((left * cells) / 100)) : 0
  return style === 4
    ? [`[${'■'.repeat(filled)}`, `${'·'.repeat(cells - filled)}]`]
    : ['━'.repeat(filled), '─'.repeat(cells - filled)]
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const saved = await $.store.get('look')
    const known = LOOKS.find(l => l.id === saved)
    if (known) await update($, look, () => known.id)

    void refresh($)
    // 남은 시간을 1분마다 다시 그리고, 초기화 시각이 지난 값은 새로 묻는다.
    $.clock.every(MINUTE, async () => {
      const now = await $.clock.now()
      const isExpired = (limit: Limit | null) =>
        limit?.resetsAt !== undefined && Date.parse(limit.resetsAt) <= now
      if (Object.values(await read($, limits)).some(isExpired)) await refresh($)
      $.ui.invalidate('ui.render')
    })
    return next(e)
  })

  on('session.attach', ($, e, next) => {
    void refresh($)
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    await update($, limits, old => ({
      ...old,
      fiveHour: fromEngine(e.rateLimits, 'five_hour') ?? old.fiveHour,
      sevenDay: fromEngine(e.rateLimits, 'seven_day') ?? old.sevenDay,
    }))
    return next(e)
  })

  on('turn.complete', ($, e, next) => {
    if (!e.agentId) void refresh($)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)

    const { fiveHour, sevenDay, fable } = await read($, limits)
    const style = await read($, look)
    const isOpen = await read($, isPicking)
    const isBusy = await read($, isAsking)
    const now = await $.clock.now()

    const items = [
      { name: '5H', hue: HUES.blue, limit: fiveHour, hasTime: true },
      { name: '7D', hue: HUES.purple, limit: sevenDay, hasTime: true },
      { name: 'F', hue: HUES.orange, limit: fable, hasTime: false },
    ].map(({ name, hue, limit, hasTime }) => {
      // 받은 값은 쓴 양이라 남은 양으로 바꿔 보여준다.
      const left = limit ? Math.max(0, 100 - limit.percent) : null
      const used = left === null ? 0 : (100 - left) / 100
      const base = mix(hue.from, hue.to, 0.5)
      // 많이 남았을 때는 흰색을 섞어 연하게, 줄어들수록 to 쪽으로 진하게.
      const colors: [string, string] = [
        mix(mix(hue.from, '#ffffff', 0.3), mix(hue.from, hue.to, 0.6), used),
        mix(mix(hue.to, '#ffffff', 0.3), hue.to, used),
      ]
      return {
        name,
        left,
        base,
        // 배경이 진해져도 이름이 묻히지 않게 조금씩 밝아진다.
        label: mix(base, hue.from, used),
        colors,
        // 칸의 배경과 테두리도 줄어들수록 진해진다.
        background: `${hue.to}${hex(18 + 100 * used)}`,
        border: `${hue.to}${hex(55 + 200 * used)}`,
        time: hasTime && limit?.resetsAt ? remaining(Date.parse(limit.resetsAt) - now) : null,
      }
    })

    const toggle = () => update($, isPicking, open => !open)
    const pick = async (id: Look) => {
      await update($, look, () => id)
      await update($, isPicking, () => false)
      await $.store.set('look', id)
    }
    const askNow = async () => {
      await update($, isAsking, () => true)
      await refresh($)
      await update($, isAsking, () => false)
    }

    if (e.surface === 'terminal') {
      const { Box, Button, Text } = $.ui.resolve(e)
      const settings = <Button key="settings" plain dimColor label="⚙" onPress={toggle} />
      if (isOpen) {
        return (
          <Box gap={2}>
            {LOOKS.map(({ id, name }) => (
              <Button key={`look-${id}`} plain dimColor={id !== style} label={`${id} ${name}`} onPress={() => pick(id)} />
            ))}
            {settings}
          </Box>
        )
      }
      return (
        <Box gap={style === 2 ? 1 : 3}>
          {items.map(({ name, label, left, colors, time }, i) => {
            const [full, empty] = glyphs(style, left ?? 0)
            return (
              <Box key={name} gap={1} flexShrink={0}>
                {style === 2 && i > 0 ? <Text dimColor>│</Text> : null}
                <Text color={label} weight="semibold">{name}</Text>
                {left === null ? <Text dimColor>–</Text> : (
                  <Text>
                    {[...full].map((cell, k) => (
                      <Text color={mix(...colors, k / Math.max(1, full.length - 1))}>{cell}</Text>
                    ))}
                    <Text dimColor>{empty}</Text>
                  </Text>
                )}
                {left === null ? null : <Text weight="semibold">{`${left}%`}</Text>}
                {time ? <Text dimColor>{time}</Text> : null}
              </Box>
            )
          })}
          <Box gap={2}>
            <Button key="refresh" plain dimColor label={isBusy ? '…' : '↻'} onPress={askNow} />
            {settings}
          </Box>
        </Box>
      )
    }

    const { Box, Button, Svg, Text } = $.ui.resolve(e)
    // 한 줄보다 조금 낮게, 글자가 잘리지 않는 만큼만
    const chip = { alignItems: 'center', gap: 'sm', flexShrink: 0, borderStyle: 'round', paddingX: 'sm', paddingY: 0, height: 0.9 } as const
    const gray = { borderColor: '#8f8d8655', backgroundColor: '#8f8d861a' }
    const settings = (
      <Button key="settings" plain label="Change style" onPress={toggle}>
        <Svg {...SETTINGS_ICON} alt="Change style" />
      </Button>
    )

    if (isOpen) {
      return (
        <Box gap="sm" alignItems="center">
          {LOOKS.map(({ id, name }) => (
            <Button key={`look-${id}`} plain label={`${id} ${name}`} onPress={() => pick(id)}>
              <Box
                {...chip}
                borderColor={id === style ? HUES.blue.to : gray.borderColor}
                backgroundColor={id === style ? `${HUES.blue.to}33` : gray.backgroundColor}
              >
                <Text weight={id === style ? 'semibold' : 'regular'}>{`${id} ${name}`}</Text>
              </Box>
            </Button>
          ))}
          {settings}
        </Box>
      )
    }

    const contents = items.map(({ name, base, label, left, colors, time }) => [
      <Text color={label} weight="semibold">{name}</Text>,
      left === null
        ? <Text dimColor>–</Text>
        : <Svg {...gauge(style, left, colors, base)} alt={`${left}% left`} />,
      left === null ? null : <Text weight="semibold" tabular>{`${left}%`}</Text>,
      time ? <Text dimColor size="footnote" tabular>{time}</Text> : null,
    ])
    return (
      <Box gap="sm" alignItems="center">
        {style === 2 ? (
          <Box key="all" {...chip} {...gray}>
            {contents.map((content, i) => (
              <Box key={items[i]!.name} alignItems="center" gap="sm" flexShrink={0}>
                {i > 0 ? <Text color={gray.borderColor}>│</Text> : null}
                {content}
              </Box>
            ))}
          </Box>
        ) : items.map(({ name, border, background }, i) => (
          style === 3
            ? <Box key={name} alignItems="center" gap="sm" flexShrink={0} paddingRight="sm">{contents[i]}</Box>
            : <Box key={name} {...chip} borderColor={border} backgroundColor={background}>{contents[i]}</Box>
        ))}
        <Button key="refresh" plain label="Refresh now" onPress={askNow}>
          <Svg {...(isBusy ? REFRESH_BUSY_ICON : REFRESH_ICON)} alt="Refresh now" />
        </Button>
        {settings}
      </Box>
    )
  })
}
