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
        <p className="text-base font-semibold">{t.title}</p>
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
        <div className="flex flex-col items-center gap-[3vmin]">
          <PadButton buttonId={PAD_BUTTON.L} label="L" send={send} className="h-[9vmin] w-[16vmin] text-[4vmin]" round={false} />
          <DPad send={send} />
        </div>

        <div className="flex flex-col items-center gap-[2.5vmin]">
          <PadButton buttonId={PAD_BUTTON.SELECT} label={t.coin} send={send} className="h-[8vmin] text-[3.2vmin]" round={false} />
          <PadButton buttonId={PAD_BUTTON.START} label={t.start} send={send} className="h-[8vmin] text-[3.2vmin]" round={false} />
        </div>

        <div className="flex flex-col items-center gap-[3vmin]">
          <PadButton buttonId={PAD_BUTTON.R} label="R" send={send} className="h-[9vmin] w-[16vmin] text-[4vmin]" round={false} />
          <div className="relative h-[38vmin] w-[38vmin]">
            <PadButton buttonId={PAD_BUTTON.X} label="X" send={send} className="absolute left-1/2 top-0 h-[15vmin] w-[15vmin] -translate-x-1/2 text-[4.5vmin]" />
            <PadButton buttonId={PAD_BUTTON.Y} label="Y" send={send} className="absolute left-0 top-1/2 h-[15vmin] w-[15vmin] -translate-y-1/2 text-[4.5vmin]" />
            <PadButton buttonId={PAD_BUTTON.A} label="A" send={send} className="absolute right-0 top-1/2 h-[15vmin] w-[15vmin] -translate-y-1/2 text-[4.5vmin]" />
            <PadButton buttonId={PAD_BUTTON.B} label="B" send={send} className="absolute bottom-0 left-1/2 h-[15vmin] w-[15vmin] -translate-x-1/2 text-[4.5vmin]" />
          </div>
        </div>
      </div>
    </div>
  )
}
