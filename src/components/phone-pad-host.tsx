import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'

import type { Locale } from '#/lib/ggemu'
import {
  PAD_ICE_SERVERS,
  PAD_SIGNAL_BASE,
  createRoomCode,
  type PadInputFrame,
  type PadSignalFrame,
} from '#/lib/phone-pad'

type HostCopy = {
  button: string
  title: string
  hint: string
  waiting: string
  connected: string
  padsUnit: string
  error: string
  close: string
  endSession: string
}

const copy: Record<Locale, HostCopy> = {
  'zh-CN': {
    button: '手机手柄',
    title: '用手机当手柄',
    hint: '用手机扫码，手机立刻变手柄，最多 4 台同场（各自在手机上选 P1–P4）。连上后可以关掉这个窗口，手柄不会断开。手机和电脑连同一个 Wi-Fi 时延迟最低。',
    waiting: '等待手机扫码连接…',
    connected: '手机已连接，可以开始玩了',
    padsUnit: ' 台',
    error: '连接失败，请结束会话后重试',
    close: '关闭',
    endSession: '结束会话',
  },
  en: {
    button: 'PhonePad',
    title: 'Use your phone as a gamepad',
    hint: 'Scan with your phone to turn it into a gamepad — up to 4 phones per room (each picks P1–P4 on the phone). Once connected you can close this panel; the pads stay connected. Same Wi-Fi for the lowest latency.',
    waiting: 'Waiting for your phone…',
    connected: 'Phone connected — play away',
    padsUnit: ' connected',
    error: 'Connection failed. End the session and try again.',
    close: 'Close',
    endSession: 'End session',
  },
  ja: {
    button: 'スマホ手柄',
    title: 'スマホをゲームパッドに',
    hint: 'スマホでスキャンするとゲームパッドになります。最大 4 台まで同時接続できます（各自 P1–P4 を選択）。接続後はこの画面を閉じても接続は続きます。同じ Wi-Fi が最低遅延です。',
    waiting: 'スマホの接続を待っています…',
    connected: '接続しました。どうぞプレイしてください',
    padsUnit: ' 台接続中',
    error: '接続に失敗しました。セッションを終了してもう一度お試しください。',
    close: '閉じる',
    endSession: 'セッション終了',
  },
}

type Status = 'idle' | 'waiting' | 'connected' | 'error'

// Feed one phone input event into the running EmulatorJS core.
function simulateInput(frame: PadInputFrame) {
  const emu = window.EJS_emulator as
    | { gameManager?: { simulateInput?: (p: number, b: number, v: number) => void } }
    | undefined
  emu?.gameManager?.simulateInput?.(frame.p, frame.b, frame.v)
}

// Desktop side of PhonePad. The pairing session (room, signaling
// socket, one peer connection per phone) is owned by this component's
// lifecycle on the play page — NOT by the QR panel: closing the panel
// only hides it, pads stay connected while the user plays. The session
// ends when the user ends it explicitly or leaves the play page.
export function PhonePadHost({ locale }: { locale: Locale }) {
  const t = copy[locale]
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [connectedCount, setConnectedCount] = useState(0)
  const [room, setRoom] = useState('')
  const [qrDataUrl, setQrDataUrl] = useState('')
  const wsRef = useRef<WebSocket | null>(null)
  const peersRef = useRef(new Map<string, RTCPeerConnection>())
  const connectedRef = useRef(new Set<string>())
  const endingRef = useRef(false)

  function refreshConnectionState() {
    const count = connectedRef.current.size
    setConnectedCount(count)
    setStatus(count > 0 ? 'connected' : 'waiting')
  }

  function closePeer(pid: string) {
    peersRef.current.get(pid)?.close()
    peersRef.current.delete(pid)
    connectedRef.current.delete(pid)
  }

  function teardownAll() {
    for (const pid of Array.from(peersRef.current.keys())) closePeer(pid)
    wsRef.current?.close()
    wsRef.current = null
  }

  function setupPeer(pid: string, ws: WebSocket) {
    closePeer(pid)
    const pc = new RTCPeerConnection({ iceServers: PAD_ICE_SERVERS })
    peersRef.current.set(pid, pc)
    pc.onicecandidate = (event) => {
      if (event.candidate && ws.readyState === WebSocket.OPEN) {
        const frame: PadSignalFrame = { t: 'signal', pid, data: event.candidate.toJSON() }
        ws.send(JSON.stringify(frame))
      }
    }
    pc.ondatachannel = (event) => {
      const dc = event.channel
      dc.onopen = () => {
        connectedRef.current.add(pid)
        refreshConnectionState()
      }
      dc.onclose = () => {
        connectedRef.current.delete(pid)
        if (peersRef.current.get(pid) === pc) refreshConnectionState()
      }
      dc.onmessage = (msg) => {
        try {
          const frame = JSON.parse(String(msg.data)) as PadInputFrame
          if (typeof frame.b === 'number' && typeof frame.v === 'number') {
            simulateInput({ p: frame.p || 0, b: frame.b, v: frame.v })
          }
        } catch {
          // ignore malformed frames
        }
      }
    }
  }

  async function handleSignal(pid: string, ws: WebSocket, data: RTCSessionDescriptionInit | RTCIceCandidateInit) {
    const pc = peersRef.current.get(pid)
    if (!pc) return
    try {
      if ('type' in data && (data.type === 'offer' || data.type === 'answer')) {
        await pc.setRemoteDescription(data)
        if (data.type === 'offer') {
          const answer = await pc.createAnswer()
          await pc.setLocalDescription(answer)
          const frame: PadSignalFrame = { t: 'signal', pid, data: answer }
          ws.send(JSON.stringify(frame))
        }
      } else if ('candidate' in data) {
        await pc.addIceCandidate(data)
      }
    } catch {
      // a stale candidate for a torn-down peer lands here; harmless
    }
  }

  function startSession() {
    endingRef.current = false
    const code = createRoomCode()
    setRoom(code)
    setStatus('waiting')
    const url = `${window.location.origin}/${locale}/pad/${code}`
    QRCode.toDataURL(url, { margin: 1, width: 232 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''))
    const ws = new WebSocket(`${PAD_SIGNAL_BASE}/${code}?role=host`)
    wsRef.current = ws
    ws.onmessage = (event) => {
      let frame: PadSignalFrame
      try {
        frame = JSON.parse(String(event.data)) as PadSignalFrame
      } catch {
        return
      }
      if (frame.t === 'pad-joined') {
        if (connectedRef.current.size === 0) setStatus('waiting')
        setupPeer(frame.pid, ws)
      } else if (frame.t === 'pad-left') {
        closePeer(frame.pid)
        refreshConnectionState()
      } else if (frame.t === 'signal' && frame.pid) {
        void handleSignal(frame.pid, ws, frame.data)
      }
    }
    ws.onclose = () => {
      // Once a data channel is up, signaling is disposable — only
      // surface an error when no pad ever got connected.
      if (!endingRef.current && connectedRef.current.size === 0) setStatus('error')
    }
    ws.onerror = () => {
      if (connectedRef.current.size === 0) setStatus('error')
    }
  }

  function openPanel() {
    if (!wsRef.current) startSession()
    setOpen(true)
  }

  function endSession() {
    endingRef.current = true
    teardownAll()
    setConnectedCount(0)
    setRoom('')
    setQrDataUrl('')
    setStatus('idle')
    setOpen(false)
  }

  useEffect(() => teardownAll, [])

  const padUrl = room ? `${typeof window !== 'undefined' ? window.location.origin : ''}/${locale}/pad/${room}` : ''

  return (
    <>
      <button
        aria-label={t.button}
        className="btn btn-sm border border-white/30 bg-black/75 text-white hover:bg-black"
        onClick={openPanel}
        type="button"
      >
        <i className="ri-smartphone-line" aria-hidden="true" />
        <span className="hidden sm:inline">{t.button}</span>
        {status === 'connected' ? (
          <span aria-hidden="true" className="ml-1 inline-block h-2 w-2 rounded-full bg-emerald-400" />
        ) : status === 'waiting' ? (
          <span aria-hidden="true" className="ml-1 inline-block h-2 w-2 rounded-full bg-amber-300" />
        ) : null}
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/85 p-4">
          <div className="w-full max-w-xs rounded-xl bg-zinc-900 p-5 text-center shadow-2xl">
            <p className="text-base font-semibold">{t.title}</p>
            {qrDataUrl ? (
              <img alt={padUrl} className="mx-auto mt-4 rounded-lg bg-white p-2" height={232} src={qrDataUrl} width={232} />
            ) : null}
            <p className="mt-3 break-all text-[11px] leading-relaxed text-white/50">{padUrl}</p>
            <p className="mt-3 text-sm text-white/80">{t.hint}</p>
            <p aria-live="polite" className={`mt-3 text-sm font-medium ${status === 'connected' ? 'text-emerald-400' : status === 'error' ? 'text-red-400' : 'text-amber-300'}`}>
              {status === 'connected'
                ? connectedCount > 1
                  ? `${t.connected}（${connectedCount}${t.padsUnit}）`
                  : t.connected
                : status === 'error'
                  ? t.error
                  : t.waiting}
            </p>
            <div className="mt-4 flex gap-2">
              <button className="btn btn-primary btn-sm flex-1" onClick={() => setOpen(false)} type="button">
                {t.close}
              </button>
              <button className="btn btn-sm border border-white/25 text-white/80 hover:bg-white/10" onClick={endSession} type="button">
                {t.endSession}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
