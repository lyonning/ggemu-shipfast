// RetroPlay PhonePad signaling service.
//
// Pairs one desktop "host" (the local game player page) with up to four
// phone "pads" per room over WebSocket, relays their WebRTC SDP/ICE
// handshakes, then steps aside: game input travels over WebRTC data
// channels directly between the browsers and never passes through here.
//
// Protocol (JSON text frames):
//   connect          : GET /signal/<room>?role=host|pad (one host, up to 4 pads)
//   server -> pad    : { t: 'welcome', pid } (the pad's id in this room)
//   server -> host   : { t: 'pad-joined', pid } | { t: 'pad-left', pid }
//   server -> pad    : { t: 'host-joined' } (re-send your offer)
//   pad -> server    : { t: 'signal', data } — relayed to the host stamped with the sender's pid
//   host -> server   : { t: 'signal', pid, data } — relayed to that pad only, pid stripped
//                      (a host frame without pid goes to the room's only pad, for v1 clients)
//   pad -> server    : { t: 'claim', p: 0..3 } — ask to own player slot p (first come, first served)
//   server -> pad    : { t: 'slot-state', you: <slot|-1>, taken: [slots owned by other pads] }

const ROOM_PATTERN = /^[A-Za-z0-9_-]{8,32}$/
const MAX_MESSAGE_BYTES = 65536
const MAX_PADS = 4

function newPid(taken) {
  let pid = ''
  do {
    pid = Math.random().toString(36).slice(2, 8)
  } while (taken.has(pid))
  return pid
}

export class PadRoom {
  constructor(state) {
    this.state = state
  }

  pads() {
    return this.state.getWebSockets('pad')
  }

  hosts() {
    return this.state.getWebSockets('host')
  }

  attachment(ws) {
    try {
      return ws.deserializeAttachment() || {}
    } catch {
      return {}
    }
  }

  notifyHost(frame) {
    for (const ws of this.hosts()) {
      try {
        ws.send(JSON.stringify(frame))
      } catch {
        // host socket already gone; close handler cleans up
      }
    }
  }

  // Player-slot ownership lives in each pad socket's attachment, so it
  // survives Durable Object hibernation: taken = scan the live pads.
  takenSlots(excludeWs) {
    const taken = new Set()
    for (const ws of this.pads()) {
      if (ws === excludeWs) continue
      const slot = this.attachment(ws).slot
      if (Number.isInteger(slot)) taken.add(slot)
    }
    return taken
  }

  slotStateFor(ws, excludeWs) {
    const att = this.attachment(ws)
    const taken = this.takenSlots(excludeWs)
    taken.delete(att.slot)
    return {
      t: 'slot-state',
      you: Number.isInteger(att.slot) ? att.slot : -1,
      taken: Array.from(taken).sort(),
    }
  }

  broadcastSlotStates(excludeWs) {
    for (const ws of this.pads()) {
      if (ws === excludeWs) continue
      try {
        ws.send(JSON.stringify(this.slotStateFor(ws, excludeWs)))
      } catch {
        // pad socket already gone
      }
    }
  }

  async fetch(request) {
    const url = new URL(request.url)
    const role = url.searchParams.get('role')
    if (role !== 'host' && role !== 'pad') {
      return new Response('role must be host or pad', { status: 400 })
    }
    if (role === 'host' && this.hosts().length > 0) {
      return new Response('host slot already taken', { status: 409 })
    }
    if (role === 'pad' && this.pads().length >= MAX_PADS) {
      return new Response('room is full', { status: 409 })
    }
    const pair = new WebSocketPair()
    const server = pair[1]
    if (role === 'pad') {
      const taken = new Set(this.pads().map((ws) => this.attachment(ws).pid))
      const pid = newPid(taken)
      server.serializeAttachment({ role, pid, slot: null })
      this.state.acceptWebSocket(server, [role])
      try {
        server.send(JSON.stringify({ t: 'welcome', pid }))
        server.send(JSON.stringify(this.slotStateFor(server)))
      } catch {
        // pad socket already gone
      }
      this.notifyHost({ t: 'pad-joined', pid })
    } else {
      server.serializeAttachment({ role })
      this.state.acceptWebSocket(server, [role])
      // Pads that opened the room link before the host panel: tell the
      // host about each of them, and tell each pad to re-send its offer
      // (the first one had nowhere to go).
      for (const pad of this.pads()) {
        const pid = this.attachment(pad).pid
        this.notifyHost({ t: 'pad-joined', pid })
        try {
          pad.send(JSON.stringify({ t: 'host-joined' }))
        } catch {
          // pad socket already gone
        }
      }
    }
    return new Response(null, { status: 101, webSocket: pair[0] })
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== 'string' || message.length > MAX_MESSAGE_BYTES) return
    let frame
    try {
      frame = JSON.parse(message)
    } catch {
      return
    }
    if (!frame) return
    const sender = this.attachment(ws)
    if (frame.t === 'claim') {
      // Player-slot claim, first come first served. Granted when the
      // slot is free or already the claimer's own; denied otherwise.
      // Either way every pad gets a fresh slot-state.
      if (
        sender.role === 'pad' &&
        Number.isInteger(frame.p) &&
        frame.p >= 0 &&
        frame.p <= 3 &&
        !this.takenSlots(ws).has(frame.p)
      ) {
        ws.serializeAttachment({ ...sender, slot: frame.p })
      }
      if (sender.role === 'pad') this.broadcastSlotStates()
      return
    }
    if (frame.t !== 'signal' || frame.data === undefined) return
    if (sender.role === 'pad') {
      const out = JSON.stringify({ t: 'signal', pid: sender.pid, data: frame.data })
      for (const host of this.hosts()) {
        try {
          host.send(out)
        } catch {
          // host socket already gone
        }
      }
      return
    }
    if (sender.role === 'host') {
      let target = null
      if (frame.pid) {
        target = this.pads().find((pad) => this.attachment(pad).pid === frame.pid) || null
      } else if (this.pads().length === 1) {
        target = this.pads()[0]
      }
      if (target) {
        try {
          target.send(JSON.stringify({ t: 'signal', data: frame.data }))
        } catch {
          // pad socket already gone
        }
      }
    }
  }

  async webSocketClose(ws) {
    const att = this.attachment(ws)
    if (att.role === 'pad') {
      this.notifyHost({ t: 'pad-left', pid: att.pid })
      // The departed pad's slot is free again; tell the remaining pads
      // (excluding the closing socket from the taken scan).
      this.broadcastSlotStates(ws)
    }
    if (att.role === 'host') {
      // The room dies with its host: drop every pad so phones show a
      // clear "host disconnected" state instead of typing into a void.
      for (const pad of this.pads()) {
        try {
          pad.close(1000, 'host gone')
        } catch {
          // already closed
        }
      }
    }
  }
}

// Standalone WebRTC handshake diagnostic page (role=host|pad&room=...):
// logs every signaling/ICE/data-channel step on screen so a failing leg
// can be localized without devtools. Not linked from anywhere.
const DIAG_HTML = `<!doctype html><meta charset="utf-8"><title>pad diag</title>
<body style="background:#111;color:#0f0;font:12px monospace"><pre id="log"></pre>
<script>
const q = new URLSearchParams(location.search)
const role = q.get('role'), room = q.get('room')
const el = document.getElementById('log')
const log = (...a) => { el.textContent += a.join(' ') + '\\n' }
log('role', role, 'room', room)
const ws = new WebSocket('wss://pad.1231533.com/signal/' + room + '?role=' + role)
let pc, dc
function wireDc(tag) {
  dc.onopen = () => { log(tag, 'DC OPEN'); if (role === 'pad') setInterval(() => { try { dc.send('ping') } catch {} }, 1000) }
  dc.onclose = () => log(tag, 'DC CLOSE')
  dc.onmessage = (e) => log(tag, 'DC MSG', e.data)
}
function newPc(tag) {
  pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun.l.google.com:19302' }] })
  pc.onicecandidate = (e) => { if (e.candidate) { ws.send(JSON.stringify({ t: 'signal', data: e.candidate.toJSON() })); log(tag, 'sent cand', e.candidate.candidate.slice(0, 50)) } else log(tag, 'cand gathering done') }
  pc.onicegatheringstatechange = () => log(tag, 'gathering:', pc.iceGatheringState)
  pc.oniceconnectionstatechange = () => log(tag, 'ice:', pc.iceConnectionState)
  pc.onconnectionstatechange = () => log(tag, 'conn:', pc.connectionState)
  pc.ondatachannel = (e) => { dc = e.channel; wireDc(tag) }
  return pc
}
ws.onopen = async () => {
  log('ws open')
  if (role === 'pad') {
    newPc('pad')
    dc = pc.createDataChannel('pad'); wireDc('pad')
    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    ws.send(JSON.stringify({ t: 'signal', data: offer }))
    log('pad sent offer sdp-len', offer.sdp.length)
    log('pad offer sdp:', offer.sdp.replace(/\\r\\n/g, ' | '))
  }
}
ws.onmessage = async (e) => {
  const f = JSON.parse(e.data)
  log('ws msg', f.t, f.data ? (f.data.type || 'candidate') : '')
  if (f.t === 'pad-joined' && role === 'host') newPc('host')
  if (f.t === 'signal' && pc) {
    const d = f.data
    try {
      if (d.type === 'offer') { await pc.setRemoteDescription(d); const ans = await pc.createAnswer(); await pc.setLocalDescription(ans); ws.send(JSON.stringify({ t: 'signal', data: ans })); log('host sent answer sdp-len', ans.sdp.length) }
      else if (d.type === 'answer') { await pc.setRemoteDescription(d); log('pad set answer ok') }
      else if (d.candidate) { await pc.addIceCandidate(d); log('added cand ok') }
    } catch (err) { log('signal err', err.message) }
  }
}
ws.onclose = (e) => log('ws close', e.code)
ws.onerror = () => log('ws error')
</script></body>`

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname === '/') {
      return new Response('retroplay padsignal ok', { status: 200 })
    }
    if (url.pathname === '/diag') {
      return new Response(DIAG_HTML, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      })
    }
    const match = url.pathname.match(/^\/signal\/([^/]+)$/)
    if (!match || !ROOM_PATTERN.test(match[1])) {
      return new Response('not found', { status: 404 })
    }
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('websocket upgrade required', { status: 426 })
    }
    const stub = env.PAD_ROOMS.getByName(match[1])
    return stub.fetch(request)
  },
}
