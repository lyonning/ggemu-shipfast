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
  error: string
  close: string
}

const copy: Record<Locale, HostCopy> = {
  'zh-CN': {
    button: '手机手柄',
    title: '用手机当手柄',
    hint: '用手机扫码，手机立刻变手柄。手机和电脑连同一个 Wi-Fi 时延迟最低。',
    waiting: '等待手机扫码连接…',
    connected: '手机已连接，可以开始玩了',
    error: '连接失败，请关闭后重试',
    close: '关闭',
  },
  en: {
    button: 'PhonePad',
    title: 'Use your phone as a gamepad',
    hint: 'Scan with your phone to turn it into a gamepad. Same Wi-Fi for the lowest latency.',
    waiting: 'Waiting for your phone…',
    connected: 'Phone connected — play away',
    error: 'Connection failed. Close and try again.',
    close: 'Close',
  },
  ja: {
    button: 'スマホ手柄',
    title: 'スマホをゲームパッドに',
    hint: 'スマホでスキャンするとゲームパッドになります。同じ Wi-Fi が最低遅延です。',
    waiting: 'スマホの接続を待っています…',
    connected: '接続しました。どうぞプレイしてください',
    error: '接続に失敗しました。閉じてもう一度お試しください。',
    close: '閉じる',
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

// Desktop side of PhonePad: shows the pairing QR code, answers the
// phone's WebRTC offer through the signaling Worker, and forwards data
// channel input frames into the emulator. Rendered inside the local
// player's chrome; owns its whole lifecycle (opens on demand, tears
// everything down on close/unmount).
export function PhonePadHost({ locale }: { locale: Locale }) {
  const t = copy[locale]
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [room, setRoom] = useState('')
  const [qrDataUrl, setQrDataUrl] = useState('')
  const wsRef = useRef<WebSocket | null>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)

  function teardownPeer() {
    pcRef.current?.close()
    pcRef.current = null
  }

  function teardownAll() {
    teardownPeer()
    wsRef.current?.close()
    wsRef.current = null
  }

  function setupPeer(ws: WebSocket) {
    teardownPeer()
    const pc = new RTCPeerConnection({ iceServers: PAD_ICE_SERVERS })
    pcRef.current = pc
    pc.onicecandidate = (event) => {
      if (event.candidate && ws.readyState === WebSocket.OPEN) {
        const frame: PadSignalFrame = { t: 'signal', data: event.candidate.toJSON() }
        ws.send(JSON.stringify(frame))
      }
    }
    pc.ondatachannel = (event) => {
      const dc = event.channel
      dc.onopen = () => setStatus('connected')
      dc.onclose = () => {
        if (pcRef.current === pc) setStatus('waiting')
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

  async function handleSignal(ws: WebSocket, data: RTCSessionDescriptionInit | RTCIceCandidateInit) {
    const pc = pcRef.current
    if (!pc) return
    try {
      if ('type' in data && (data.type === 'offer' || data.type === 'answer')) {
        await pc.setRemoteDescription(data)
        if (data.type === 'offer') {
          const answer = await pc.createAnswer()
          await pc.setLocalDescription(answer)
          const frame: PadSignalFrame = { t: 'signal', data: answer }
          ws.send(JSON.stringify(frame))
        }
      } else if ('candidate' in data) {
        await pc.addIceCandidate(data)
      }
    } catch {
      // a stale candidate for a torn-down peer lands here; harmless
    }
  }

  function openPanel() {
    const code = createRoomCode()
    setRoom(code)
    setStatus('waiting')
    setOpen(true)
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
        setStatus('waiting')
        setupPeer(ws)
      } else if (frame.t === 'pad-left') {
        teardownPeer()
        setStatus('waiting')
      } else if (frame.t === 'signal') {
        void handleSignal(ws, frame.data)
      }
    }
    ws.onerror = () => setStatus('error')
  }

  function closePanel() {
    teardownAll()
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
              {status === 'connected' ? t.connected : status === 'error' ? t.error : t.waiting}
            </p>
            <button className="btn btn-primary btn-sm mt-4 w-full" onClick={closePanel} type="button">
              {t.close}
            </button>
          </div>
        </div>
      ) : null}
    </>
  )
}
