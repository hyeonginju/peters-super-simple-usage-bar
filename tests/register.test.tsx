import { expect, mock, test } from 'claude-code/testing'

const BAND = {
  plugin: 'peters-super-simple-usage-bar',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const NOW = Date.UTC(2026, 11, 23, 11, 0)
const FIVE = new Date(NOW + (4 * 60 + 28) * 60_000).toISOString()
const SEVEN = new Date(NOW + (2 * 24 + 20) * 3_600_000).toISOString()

const reply = (five: number, seven: number, fable: number | null) =>
  `${JSON.stringify({
    type: 'control_response',
    response: {
      response: {
        rate_limits: {
          limits: [
            { kind: 'session', percent: five, resets_at: FIVE, scope: null },
            { kind: 'weekly_all', percent: seven, resets_at: SEVEN, scope: null },
            ...(fable === null
              ? []
              : [{
                  kind: 'weekly_scoped',
                  percent: fable,
                  resets_at: SEVEN,
                  scope: { model: { display_name: 'Fable' } },
                }]),
          ],
        },
      },
    },
  })}\n`

const TURN = {
  answer: 'ok', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer',
} as const

for (const surface of ['terminal', 'desktop'] as const) {
  test(`${surface}: 받기 전 –, 받은 뒤 세 값과 남은 시간, 실패하면 F만 –`, async ($, on) => {
    let stdout: string | null = reply(7, 47, 24)
    on('session.surfaces', () => ({ value: [surface] }))
    on('env.get', () => ({ value: undefined }))
    on('clock.now', () => ({ value: NOW }))
    on('process.run', () => {
      if (stdout === null) throw new Error('offline')
      return {
        value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
      }
    })
    on('turn.complete', (_, e) => ({ text: e.answer }))

    const ui = await $.ui.mount({ ...BAND, surface })
    const texts = async () => (await ui.findAll({ type: 'Text' })).map(t => t.text).filter(t => t !== '' && !/[━─]/.test(t))
    expect(await texts()).toEqual(['5H', '–', '7D', '–', 'F', '–'])

    await $.turn.complete(TURN)
    expect(await texts()).toEqual(
      ['5H', '93%', '4h28', '7D', '53%', '2d20h', 'F', '76%'],
    )

    stdout = null
    await $.turn.complete(TURN)
    expect(await texts()).toEqual(
      ['5H', '93%', '4h28', '7D', '53%', '2d20h', 'F', '–'],
    )
    await ui.unmount()
  })

  test(`${surface}: 남은 양이 줄수록 색이 진해진다`, async ($, on) => {
    let used = 0
    on('session.surfaces', () => ({ value: [surface] }))
    on('env.get', () => ({ value: undefined }))
    on('clock.now', () => ({ value: NOW }))
    on('process.run', () => ({
      value: {
        exitCode: 0, stdout: reply(used, used, used), stderr: '',
        isStdoutTruncated: false, isStderrTruncated: false,
      },
    }))
    on('turn.complete', (_, e) => ({ text: e.answer }))

    const ui = await $.ui.mount({ ...BAND, surface })
    const seen: string[] = []
    for (used of [0, 50, 100]) {
      await $.turn.complete(TURN)
      seen.push(JSON.stringify(await ui.drawn()))
    }
    // 가득일 때의 연한 파랑은 줄어들면 사라지고, 다 쓰면 원래의 진한 파랑이 된다.
    expect(seen[0]).toContain('#9bcdff')
    expect(seen[1]).not.toContain('#9bcdff')
    if (surface === 'desktop') expect(seen[2]).toContain('#0090ff')
    await ui.unmount()
  })

  test(`${surface}: 설정에서 버전을 고르면 바뀌고 저장된다`, async ($, on) => {
    let saved: unknown
    on('store.set', (_, e) => {
      saved = e.value
      return { value: undefined }
    })
    on('session.surfaces', () => ({ value: [surface] }))
    on('env.get', () => ({ value: undefined }))
    on('clock.now', () => ({ value: NOW }))
    let asked = 0
    on('process.run', () => {
      asked += 1
      return {
        value: { exitCode: 0, stdout: reply(7, 47, 24), stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
      }
    })

    const ui = await $.ui.mount({ ...BAND, surface })
    await ui.press({ key: 'refresh' })
    expect(asked).toBe(1)

    for (const id of [2, 3, 4, 5, 1]) {
      await ui.press({ key: 'settings' })
      expect(await ui.findAll({ type: 'Button', text: /^[1-5] / })).toHaveLength(5)
      await ui.press({ key: `look-${id}` })
      expect(saved).toBe(id)
      expect(await ui.find({ type: 'Text', text: /^93%$/ })).toBeDefined()
      expect(await ui.find({ type: 'Button', key: 'refresh' })).toBeDefined()
    }
    await ui.unmount()
  })

  test(`${surface}: 저장해 둔 버전으로 시작한다`, async ($, on) => {
    mock.store(on, { look: 2 })
    mock.clock(on)
    on('session.surfaces', () => ({ value: [] }))
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface, isInteractive: true })

    const ui = await $.ui.mount({ ...BAND, surface })
    // 2번 묶음에만 있는 것: 터미널은 구분선, 앱은 하나로 묶은 칸
    const tree = JSON.stringify(await ui.drawn())
    expect(tree).toContain(surface === 'terminal' ? '│' : '"key":"all"')
    await ui.unmount()
  })
}
