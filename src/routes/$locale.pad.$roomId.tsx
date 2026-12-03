import { createFileRoute } from '@tanstack/react-router'
import { useCallback, useEffect, useRef, useState } from 'react'

import type { Locale } from '#/lib/ggemu'
import { normalizeLocale } from '#/lib/i18n'
import {
  PAD_BUTTON,
  PAD_ICE_SERVERS,
  PAD_SIGNAL_BASE,
  type PadSignalFrame,
} from '#/lib/phone-pad'

export const Route = createFileRoute('/$locale/pad/$roomId')({
  component: PhonePadPage,
})

type PadCopy = {
  title: string
  connecting: string
  waiting: string
  connected: string
  closed: string
  error: string
  reconnect: string
  player: string
  coin: string
  start: string
  slotTaken: string
  settings: string
  settingsTitle: string
  preset: string
  customize: string
  resetLayout: string
  done: string
  dragHint: string
  fullscreen: string
}

const copy: Record<Locale, PadCopy> = {
  'zh-CN': {
    title: '手机手柄',
    connecting: '正在连接电脑…',
    waiting: '正在与电脑建立直连…',
    connected: '已连接，开始玩吧',
    closed: '连接已断开（电脑端面板已关闭或网络中断）',
    error: '连接失败，请检查网络后重试',
    reconnect: '重新连接',
    player: '玩家',
    coin: '投币',
    start: '开始',
    slotTaken: 'P{n} 已被其他手机占用',
    settings: '设置',
    settingsTitle: '虚拟手柄',
    preset: '选择预设',
    customize: '自定义按键位置',
    resetLayout: '恢复默认布局',
    done: '完成',
    dragHint: '拖动按键区域调整位置',
    fullscreen: '全屏',
  },
  en: {
    title: 'PhonePad',
    connecting: 'Connecting to your computer…',
    waiting: 'Setting up a direct link…',
    connected: 'Connected — play away',
    closed: 'Disconnected (host panel closed or network dropped)',
    error: 'Connection failed. Check your network and retry.',
    reconnect: 'Reconnect',
    player: 'Player',
    coin: 'COIN',
    start: 'START',
    slotTaken: 'P{n} is taken by another phone',
    settings: 'Settings',
    settingsTitle: 'Virtual Gamepad',
    preset: 'Select Preset',
    customize: 'Customize Buttons',
    resetLayout: 'Reset Layout',
    done: 'Done',
    dragHint: 'Drag a control cluster to move it',
    fullscreen: 'Fullscreen',
  },
  ja: {
    title: 'スマホ手柄',
    connecting: 'パソコンに接続中…',
    waiting: '直接リンクを確立中…',
    connected: '接続しました',
    closed: '切断されました（ホスト側パネルが閉じたか、ネットワークの問題です）',
    error: '接続に失敗しました。ネットワークを確認して再試行してください',
    reconnect: '再接続',
    player: 'プレイヤー',
    coin: 'コイン',
    start: 'スタート',
    slotTaken: 'P{n} は他のスマホが使用中です',
    settings: '設定',
    settingsTitle: 'バーチャルゲームパッド',
    preset: 'プリセットを選択',
    customize: 'ボタンをカスタマイズ',
    resetLayout: 'レイアウトをリセット',
    done: '完了',
    dragHint: 'ボタンエリアをドラッグして移動',
    fullscreen: '全画面',
  },
}

type PadStatus = 'connecting' | 'waiting' | 'connected' | 'closed' | 'error'

// One action button (A/B/X/Y/L/R/SELECT/START): sends press/release
// frames, tracks its own pointer so multi-touch chords work.
function PadButton({
  buttonId,
  label,
  send,
  className = '',
  round = true,
}: {
  buttonId: number
  label: string
  send: (button: number, value: number) => void
  className?: string
  round?: boolean
}) {
  const [pressed, setPressed] = useState(false)
  const activePointer = useRef<number | null>(null)

  function down(event: React.PointerEvent<HTMLButtonElement>) {
    event.preventDefault()
    if (activePointer.current !== null) return
    activePointer.current = event.pointerId
    event.currentTarget.setPointerCapture(event.pointerId)
    setPressed(true)
    send(buttonId, 1)
    navigator.vibrate?.(8)
  }

  function up(event: React.PointerEvent<HTMLButtonElement>) {
    if (activePointer.current !== event.pointerId) return
    activePointer.current = null
    setPressed(false)
    send(buttonId, 0)
  }

  return (
    <button
      aria-label={label}
      className={`flex touch-none items-center justify-center font-bold text-white transition-colors ${
        round ? 'rounded-full' : 'rounded-full px-4'
      } ${pressed ? 'bg-indigo-400' : 'bg-white/15 active:bg-indigo-400'} ${className}`}
      onContextMenu={(e) => e.preventDefault()}
      onPointerCancel={up}
      onPointerDown={down}
      onPointerUp={up}
      type="button"
    >
      {label}
    </button>
  )
}

// The D-pad is one surface split into a 3x3 grid: the touched cell
// decides which directions are held (corners hold two), and sliding a
// finger across cells re-aims without lifting — like a real pad.
function DPad({ send }: { send: (button: number, value: number) => void }) {
  const held = useRef<Set<number>>(new Set())
  const activePointer = useRef<number | null>(null)
  const [visual, setVisual] = useState<Set<number>>(new Set())

  const applyCell = useCallback(
    (cellX: number, cellY: number) => {
      const next = new Set<number>()
      if (cellY === 0) next.add(PAD_BUTTON.UP)
      if (cellY === 2) next.add(PAD_BUTTON.DOWN)
      if (cellX === 0) next.add(PAD_BUTTON.LEFT)
      if (cellX === 2) next.add(PAD_BUTTON.RIGHT)
      for (const b of held.current) if (!next.has(b)) send(b, 0)
      for (const b of next) if (!held.current.has(b)) send(b, 1)
      held.current = next
      setVisual(next)
    },
    [send],
  )

  function cellFromEvent(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = Math.min(2, Math.max(0, Math.floor(((event.clientX - rect.left) / rect.width) * 3)))
    const y = Math.min(2, Math.max(0, Math.floor(((event.clientY - rect.top) / rect.height) * 3)))
    return { x, y }
  }

  function down(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault()
    if (activePointer.current !== null) return
    activePointer.current = event.pointerId
    event.currentTarget.setPointerCapture(event.pointerId)
    const { x, y } = cellFromEvent(event)
    applyCell(x, y)
    navigator.vibrate?.(8)
  }

  function move(event: React.PointerEvent<HTMLDivElement>) {
    if (activePointer.current !== event.pointerId) return
    const { x, y } = cellFromEvent(event)
    applyCell(x, y)
  }

  function up(event: React.PointerEvent<HTMLDivElement>) {
    if (activePointer.current !== event.pointerId) return
    activePointer.current = null
    for (const b of held.current) send(b, 0)
    held.current = new Set()
    setVisual(new Set())
  }

  const cellClass = (dir: number) =>
    `flex items-center justify-center text-[5vmin] ${visual.has(dir) ? 'text-indigo-300' : 'text-white/70'}`

  return (
    <div
      className="grid h-[38vmin] w-[38vmin] touch-none select-none grid-cols-3 grid-rows-3 rounded-full bg-white/10 p-[2vmin]"
      onContextMenu={(e) => e.preventDefault()}
      onPointerCancel={up}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      role="group"
      aria-label="D-Pad"
    >
      <div />
      <div className={cellClass(PAD_BUTTON.UP)}>▲</div>
      <div />
      <div className={cellClass(PAD_BUTTON.LEFT)}>◀</div>
      <div className="flex items-center justify-center">
        <div className="h-[4vmin] w-[4vmin] rounded-full bg-white/20" />
      </div>
      <div className={cellClass(PAD_BUTTON.RIGHT)}>▶</div>
      <div />
      <div className={cellClass(PAD_BUTTON.DOWN)}>▼</div>
      <div />
    </div>
  )
}

// Analog stick: drag the knob; past the dead zone the direction(s)
// engage, diagonals included. Releasing recentres and lets go.
function Stick({ send }: { send: (button: number, value: number) => void }) {
  const held = useRef<Set<number>>(new Set())
  const activePointer = useRef<number | null>(null)
  const [knob, setKnob] = useState({ x: 0, y: 0 })

  const applyVector = useCallback(
    (dx: number, dy: number, radius: number) => {
      const next = new Set<number>()
      const dead = radius * 0.32
      if (dx > dead) next.add(PAD_BUTTON.RIGHT)
      if (dx < -dead) next.add(PAD_BUTTON.LEFT)
      if (dy > dead) next.add(PAD_BUTTON.DOWN)
      if (dy < -dead) next.add(PAD_BUTTON.UP)
      for (const b of held.current) if (!next.has(b)) send(b, 0)
      for (const b of next) if (!held.current.has(b)) send(b, 1)
      held.current = next
    },
    [send],
  )

  function vectorFromEvent(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    let dx = event.clientX - (rect.left + rect.width / 2)
    let dy = event.clientY - (rect.top + rect.height / 2)
    const radius = rect.width / 2
    const max = radius * 0.58
    const dist = Math.hypot(dx, dy)
    if (dist > max) {
      dx = (dx / dist) * max
      dy = (dy / dist) * max
    }
    return { dx, dy, radius }
  }

  function down(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault()
    if (activePointer.current !== null) return
    activePointer.current = event.pointerId
    event.currentTarget.setPointerCapture(event.pointerId)
    const { dx, dy, radius } = vectorFromEvent(event)
    setKnob({ x: dx, y: dy })
    applyVector(dx, dy, radius)
    navigator.vibrate?.(8)
  }

  function move(event: React.PointerEvent<HTMLDivElement>) {
    if (activePointer.current !== event.pointerId) return
    const { dx, dy, radius } = vectorFromEvent(event)
    setKnob({ x: dx, y: dy })
    applyVector(dx, dy, radius)
  }

  function up(event: React.PointerEvent<HTMLDivElement>) {
    if (activePointer.current !== event.pointerId) return
    activePointer.current = null
    for (const b of held.current) send(b, 0)
    held.current = new Set()
    setKnob({ x: 0, y: 0 })
  }

  return (
    <div
      aria-label="Joystick"
      className="relative h-[38vmin] w-[38vmin] touch-none select-none rounded-full border-2 border-white/25"
      onContextMenu={(e) => e.preventDefault()}
      onPointerCancel={up}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      role="group"
    >
      <div className="pointer-events-none absolute inset-[15%] rounded-full border border-white/15" />
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 h-[15vmin] w-[15vmin] rounded-full bg-white/25"
        style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
      />
    </div>
  )
}

type ClusterId = 'left' | 'mid' | 'right'
type ClusterOffsets = Record<ClusterId, { x: number; y: number }>

// Wraps one control cluster. In customize mode an overlay captures
// drags and moves the whole cluster; the offset persists per phone.
function ClusterShell({
  offset,
  customizing,
  onMove,
  className = '',
  children,
}: {
  offset: { x: number; y: number }
  customizing: boolean
  onMove: (next: { x: number; y: number }) => void
  className?: string
  children: React.ReactNode
}) {
  const drag = useRef<{ pointerId: number; startX: number; startY: number; base: { x: number; y: number } } | null>(null)

  function down(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault()
    drag.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, base: offset }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function move(event: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || d.pointerId !== event.pointerId) return
    const clamp = (v: number) => Math.max(-260, Math.min(260, v))
    onMove({ x: clamp(d.base.x + event.clientX - d.startX), y: clamp(d.base.y + event.clientY - d.startY) })
  }

  function up(event: React.PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId === event.pointerId) drag.current = null
  }

  return (
    <div className={`relative ${className}`} style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}>
      {children}
      {customizing ? (
        <div
          aria-hidden
          className="absolute -inset-2 z-20 cursor-move touch-none rounded-3xl outline-2 outline-dashed outline-white/60"
          onPointerCancel={up}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
        />
      ) : null}
    </div>
  )
}

type PadPreset = 'dpad-abxy' | 'stick-bayx' | 'stick-abxy' | 'dpad-bayx'

const PRESETS: Array<{ id: PadPreset; name: string }> = [
  { id: 'dpad-abxy', name: 'DPAD-ABXY' },
  { id: 'stick-bayx', name: 'JOYSTICK-BAYX' },
  { id: 'stick-abxy', name: 'JOYSTICK-ABXY' },
  { id: 'dpad-bayx', name: 'DPAD-BAYX' },
]

const DEFAULT_OFFSETS: ClusterOffsets = { left: { x: 0, y: 0 }, mid: { x: 0, y: 0 }, right: { x: 0, y: 0 } }
const PRESET_STORAGE_KEY = 'retroplay.pad.preset'
const OFFSETS_STORAGE_KEY = 'retroplay.pad.offsets'

function PhonePadPage() {
  const { locale: rawLocale, roomId } = Route.useParams()
  const locale = normalizeLocale(rawLocale)
  const t = copy[locale]
  const [status, setStatus] = useState<PadStatus>('connecting')
  const [slot, setSlot] = useState(-1)
  const [takenSlots, setTakenSlots] = useState<Array<number>>([])
  const [notice, setNotice] = useState('')
  const wsRef = useRef<WebSocket | null>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const dcRef = useRef<RTCDataChannel | null>(null)
  const slotRef = useRef(-1)
  const requestedRef = useRef<number | null>(null)
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingCandidates = useRef<Array<RTCIceCandidateInit>>([])
  const remoteSet = useRef(false)
  const connectingRef = useRef(false)
  const [preset, setPreset] = useState<PadPreset>('dpad-abxy')
  const [offsets, setOffsets] = useState<ClusterOffsets>(DEFAULT_OFFSETS)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [customizing, setCustomizing] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)

  // Layout choices are per-phone preferences: restore them on mount.
  useEffect(() => {
    try {
      const savedPreset = window.localStorage.getItem(PRESET_STORAGE_KEY)
      if (savedPreset && PRESETS.some((p) => p.id === savedPreset)) setPreset(savedPreset as PadPreset)
      const savedOffsets = window.localStorage.getItem(OFFSETS_STORAGE_KEY)
      if (savedOffsets) {
        const parsed = JSON.parse(savedOffsets) as Partial<ClusterOffsets>
        setOffsets({
          left: parsed.left ?? DEFAULT_OFFSETS.left,
          mid: parsed.mid ?? DEFAULT_OFFSETS.mid,
          right: parsed.right ?? DEFAULT_OFFSETS.right,
        })
      }
    } catch {
      // storage unavailable (private mode): defaults apply
    }
  }, [])

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined)
      return
    }
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void
    }
    const request = el.requestFullscreen?.bind(el) ?? el.webkitRequestFullscreen?.bind(el)
    if (!request) return
    Promise.resolve(request())
      .then(() => {
        // Landscape suits a gamepad; best effort only.
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (o: string) => Promise<void>
        }
        orientation.lock?.('landscape')?.catch(() => undefined)
      })
      .catch(() => undefined)
  }

  function selectPreset(next: PadPreset) {
    setPreset(next)
    try {
      window.localStorage.setItem(PRESET_STORAGE_KEY, next)
    } catch {
      // non-fatal
    }
  }

  function moveCluster(id: ClusterId, next: { x: number; y: number }) {
    setOffsets((prev) => {
      const merged = { ...prev, [id]: next }
      try {
        window.localStorage.setItem(OFFSETS_STORAGE_KEY, JSON.stringify(merged))
      } catch {
        // non-fatal
      }
      return merged
    })
  }

  function resetLayout() {
    setOffsets(DEFAULT_OFFSETS)
    try {
      window.localStorage.removeItem(OFFSETS_STORAGE_KEY)
    } catch {
      // non-fatal
    }
  }

  const hasCustomOffsets =
    offsets.left.x !== 0 || offsets.left.y !== 0 || offsets.mid.x !== 0 || offsets.mid.y !== 0 || offsets.right.x !== 0 || offsets.right.y !== 0

  const send = useCallback((button: number, value: number) => {
    const dc = dcRef.current
    if (dc && dc.readyState === 'open' && slotRef.current >= 0) {
      dc.send(JSON.stringify({ p: slotRef.current, b: button, v: value }))
    }
  }, [])

  function showNotice(text: string) {
    setNotice(text)
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current)
    noticeTimerRef.current = setTimeout(() => setNotice(''), 2500)
  }

  // Ask the room for a player slot. The room grants first-come-first-
  // served; the answer (and every later change) arrives as slot-state.
  function sendClaim(p: number) {
    requestedRef.current = p
    const ws = wsRef.current
    if (ws && ws.readyState === WebSocket.OPEN) {
      const frame: PadSignalFrame = { t: 'claim', p }
      ws.send(JSON.stringify(frame))
    }
  }

  function handleSlotState(frame: { you: number; taken: Array<number> }) {
    setTakenSlots(frame.taken)
    const requested = requestedRef.current
    if (requested !== null && frame.taken.includes(requested)) {
      // Denied: someone else holds the slot we asked for.
      showNotice(t.slotTaken.replace('{n}', String(requested + 1)))
      requestedRef.current = null
    } else if (requested !== null && frame.you === requested) {
      requestedRef.current = null
    }
    if (frame.you >= 0) {
      setSlot(frame.you)
      slotRef.current = frame.you
      return
    }
    // Holding nothing: fall back to the lowest free slot automatically.
    slotRef.current = -1
    const free = [0, 1, 2, 3].filter((s) => !frame.taken.includes(s))
    if (free.length > 0) sendClaim(free[0])
  }

  const connect = useCallback(() => {
    if (connectingRef.current) return
    connectingRef.current = true
    setStatus('connecting')
    remoteSet.current = false
    pendingCandidates.current = []
    // Re-claim the slot we held (or P1 on first connect) once the new
    // signaling socket is up; inputs stay blocked until it is granted.
    const desired = slotRef.current >= 0 ? slotRef.current : 0
    slotRef.current = -1

    const ws = new WebSocket(`${PAD_SIGNAL_BASE}/${roomId}?role=pad`)
    wsRef.current = ws

    const startPeer = () => {
      pcRef.current?.close()
      const pc = new RTCPeerConnection({ iceServers: PAD_ICE_SERVERS })
      pcRef.current = pc
      const dc = pc.createDataChannel('pad')
      dcRef.current = dc
      dc.onopen = () => {
        setStatus('connected')
        connectingRef.current = false
        navigator.wakeLock?.request('screen').catch(() => undefined)
      }
      dc.onclose = () => {
        if (dcRef.current === dc) {
          setStatus('closed')
          connectingRef.current = false
        }
      }
      pc.onicecandidate = (event) => {
        if (event.candidate && ws.readyState === WebSocket.OPEN) {
          const frame: PadSignalFrame = { t: 'signal', data: event.candidate.toJSON() }
          ws.send(JSON.stringify(frame))
        }
      }
      pc.createOffer()
        .then(async (offer) => {
          await pc.setLocalDescription(offer)
          const frame: PadSignalFrame = { t: 'signal', data: offer }
          ws.send(JSON.stringify(frame))
          setStatus((s) => (s === 'connecting' ? 'waiting' : s))
        })
        .catch(() => {
          setStatus('error')
          connectingRef.current = false
        })
    }

    ws.onopen = () => {
      startPeer()
      sendClaim(desired)
    }
    ws.onmessage = (event) => {
      let frame: PadSignalFrame
      try {
        frame = JSON.parse(String(event.data)) as PadSignalFrame
      } catch {
        return
      }
      if (frame.t === 'slot-state') {
        handleSlotState(frame)
        return
      }
      if (frame.t === 'host-joined') {
        // Our first offer went nowhere (host was not there yet): redo it.
        startPeer()
        return
      }
      if (frame.t !== 'signal') return
      const pc = pcRef.current
      if (!pc) return
      const data = frame.data
      if ('type' in data && data.type === 'answer') {
        pc.setRemoteDescription(data)
          .then(async () => {
            remoteSet.current = true
            for (const candidate of pendingCandidates.current) {
              await pc.addIceCandidate(candidate).catch(() => undefined)
            }
            pendingCandidates.current = []
          })
          .catch(() => undefined)
      } else if ('candidate' in data) {
        if (remoteSet.current) {
          pc.addIceCandidate(data).catch(() => undefined)
        } else {
          pendingCandidates.current.push(data)
        }
      }
    }
    ws.onclose = () => {
      if (dcRef.current?.readyState !== 'open') {
        setStatus((s) => (s === 'connected' ? s : 'closed'))
        connectingRef.current = false
      }
    }
    ws.onerror = () => {
      setStatus('error')
      connectingRef.current = false
    }
  }, [roomId])

  useEffect(() => {
    connect()
    return () => {
      dcRef.current?.close()
      pcRef.current?.close()
      wsRef.current?.close()
    }
  }, [connect])

  function pickSlot(index: number) {
    sendClaim(index)
  }

  const statusText =
    status === 'connected'
      ? t.connected
      : status === 'waiting'
        ? t.waiting
        : status === 'closed'
          ? t.closed
          : status === 'error'
            ? t.error
            : t.connecting

  return (
    <div className="fixed inset-0 z-50 flex touch-none select-none flex-col bg-[#0b0e14] text-white">
      <div className="flex items-center justify-between gap-3 px-4 pt-4">
        <div className="flex items-center gap-2">
          <button
            aria-label={t.settings}
            className="rounded-md bg-white/10 p-1.5 text-white/80"
            onClick={() => setSettingsOpen(true)}
            type="button"
          >
            <svg aria-hidden className="h-5 w-5" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
          <p className="text-base font-semibold">{t.title}</p>
        </div>
        <div className="flex items-center gap-1" role="group" aria-label={t.player}>
          {[0, 1, 2, 3].map((index) => (
            <button
              className={`rounded-md px-2.5 py-1 text-sm font-semibold ${
                slot === index
                  ? 'bg-indigo-500 text-white'
                  : takenSlots.includes(index)
                    ? 'bg-white/10 text-white/35'
                    : 'bg-white/10 text-white/60'
              }`}
              key={index}
              onClick={() => pickSlot(index)}
              type="button"
            >
              P{index + 1}
            </button>
          ))}
          <button
            aria-label={t.fullscreen}
            className="ml-1 rounded-md bg-white/10 p-1.5 text-white/80"
            onClick={toggleFullscreen}
            type="button"
          >
            {isFullscreen ? (
              <svg aria-hidden className="h-5 w-5" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
                <path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />
              </svg>
            ) : (
              <svg aria-hidden className="h-5 w-5" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
                <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
              </svg>
            )}
          </button>
        </div>
      </div>
      <p
        aria-live="polite"
        className={`px-4 pt-2 text-sm ${status === 'connected' ? 'text-emerald-400' : status === 'closed' || status === 'error' ? 'text-red-400' : 'text-amber-300'}`}
      >
        {statusText}
        {status === 'closed' || status === 'error' ? (
          <button
            className="ml-3 rounded-md bg-indigo-500 px-3 py-1 text-sm font-semibold text-white"
            onClick={() => {
              dcRef.current?.close()
              pcRef.current?.close()
              wsRef.current?.close()
              connect()
            }}
            type="button"
          >
            {t.reconnect}
          </button>
        ) : null}
      </p>
      {notice ? (
        <p aria-live="polite" className="px-4 pt-1 text-sm font-medium text-amber-300">
          {notice}
        </p>
      ) : null}

      <div className="flex flex-1 items-center justify-between gap-2 px-[3vmin] pb-[4vmin]">
        <ClusterShell
          className="flex flex-col items-center gap-[3vmin]"
          customizing={customizing}
          offset={offsets.left}
          onMove={(next) => moveCluster('left', next)}
        >
          <PadButton buttonId={PAD_BUTTON.L} label="L" send={send} className="h-[9vmin] w-[16vmin] text-[4vmin]" round={false} />
          {preset.startsWith('stick') ? <Stick send={send} /> : <DPad send={send} />}
        </ClusterShell>

        <ClusterShell
          className="flex flex-row items-center gap-[2.5vmin]"
          customizing={customizing}
          offset={offsets.mid}
          onMove={(next) => moveCluster('mid', next)}
        >
          <PadButton buttonId={PAD_BUTTON.SELECT} label={t.coin} send={send} className="h-[8vmin] text-[3.2vmin]" round={false} />
          <PadButton buttonId={PAD_BUTTON.START} label={t.start} send={send} className="h-[8vmin] text-[3.2vmin]" round={false} />
        </ClusterShell>

        <ClusterShell
          className="flex flex-col items-center gap-[3vmin]"
          customizing={customizing}
          offset={offsets.right}
          onMove={(next) => moveCluster('right', next)}
        >
          <PadButton buttonId={PAD_BUTTON.R} label="R" send={send} className="h-[9vmin] w-[16vmin] text-[4vmin]" round={false} />
          {preset.endsWith('bayx') ? (
            <div className="relative h-[38vmin] w-[38vmin]">
              <PadButton buttonId={PAD_BUTTON.X} label="X" send={send} className="absolute right-0 top-0 h-[15vmin] w-[15vmin] text-[4.5vmin]" />
              <PadButton buttonId={PAD_BUTTON.Y} label="Y" send={send} className="absolute left-0 top-[16%] h-[15vmin] w-[15vmin] text-[4.5vmin]" />
              <PadButton buttonId={PAD_BUTTON.A} label="A" send={send} className="absolute bottom-[16%] right-0 h-[15vmin] w-[15vmin] text-[4.5vmin]" />
              <PadButton buttonId={PAD_BUTTON.B} label="B" send={send} className="absolute bottom-0 left-0 h-[15vmin] w-[15vmin] text-[4.5vmin]" />
            </div>
          ) : (
            <div className="relative h-[38vmin] w-[38vmin]">
              <PadButton buttonId={PAD_BUTTON.X} label="X" send={send} className="absolute left-1/2 top-0 h-[15vmin] w-[15vmin] -translate-x-1/2 text-[4.5vmin]" />
              <PadButton buttonId={PAD_BUTTON.Y} label="Y" send={send} className="absolute left-0 top-1/2 h-[15vmin] w-[15vmin] -translate-y-1/2 text-[4.5vmin]" />
              <PadButton buttonId={PAD_BUTTON.A} label="A" send={send} className="absolute right-0 top-1/2 h-[15vmin] w-[15vmin] -translate-y-1/2 text-[4.5vmin]" />
              <PadButton buttonId={PAD_BUTTON.B} label="B" send={send} className="absolute bottom-0 left-1/2 h-[15vmin] w-[15vmin] -translate-x-1/2 text-[4.5vmin]" />
            </div>
          )}
        </ClusterShell>
      </div>

      {customizing ? (
        <div className="fixed left-1/2 top-[11vmin] z-40 flex -translate-x-1/2 items-center gap-3 rounded-full bg-white px-4 py-2 text-neutral-900 shadow-lg">
          <span className="whitespace-nowrap text-sm">{t.dragHint}</span>
          <button
            className="rounded-full bg-indigo-500 px-3 py-1 text-sm font-semibold text-white"
            onClick={() => setCustomizing(false)}
            type="button"
          >
            {t.done}
          </button>
        </div>
      ) : null}

      {settingsOpen ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 px-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 text-neutral-900 shadow-xl">
            <div className="flex items-center justify-between">
              <p className="text-lg font-bold">{t.settingsTitle}</p>
              <button
                aria-label="Close"
                className="rounded-md px-2 py-1 text-xl leading-none text-neutral-400"
                onClick={() => setSettingsOpen(false)}
                type="button"
              >
                ×
              </button>
            </div>
            <p className="mt-4 text-sm font-semibold text-neutral-500">{t.preset}</p>
            <div className="mt-1">
              {PRESETS.map((p) => (
                <button
                  className="flex w-full items-center justify-between border-b border-neutral-100 py-2.5 text-left last:border-0"
                  key={p.id}
                  onClick={() => selectPreset(p.id)}
                  type="button"
                >
                  <span className="font-medium tracking-wide">{p.name}</span>
                  {preset === p.id ? <span className="font-bold text-indigo-500">✓</span> : null}
                </button>
              ))}
            </div>
            <button
              className="mt-3 flex w-full items-center justify-between py-2 text-left font-medium"
              onClick={() => {
                setSettingsOpen(false)
                setCustomizing(true)
              }}
              type="button"
            >
              <span>{t.customize}</span>
              <span className="text-neutral-300">›</span>
            </button>
            <button
              className={`flex w-full items-center justify-between py-2 text-left font-medium ${hasCustomOffsets ? '' : 'text-neutral-300'}`}
              disabled={!hasCustomOffsets}
              onClick={resetLayout}
              type="button"
            >
              <span>{t.resetLayout}</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
