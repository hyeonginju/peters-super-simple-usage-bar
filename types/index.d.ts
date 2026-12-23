/** percent: 쓴 양(정수 %). resetsAt: 초기화 시각(ISO 8601), 창이 아직 안 열렸으면 없음. */
export type Limit = { percent: number; resetsAt?: string }

/** null은 아직 못 받았거나 읽지 못한 값이다("–"로 표시). */
export type Limits = {
  fiveHour: Limit | null
  sevenDay: Limit | null
  fable: Limit | null
}

/** 1 Bar, 2 Group, 3 Plain, 4 Battery, 5 Donut */
export type Look = 1 | 2 | 3 | 4 | 5

declare module 'claude-code' {
  interface PluginState {
    'peters-super-simple-usage-bar': { limits: Limits; look: Look; isPicking: boolean; isAsking: boolean }
  }
}
