// RetroPlay PhonePad signaling service.
//
// Pairs one desktop "host" (the local game player page) with one phone
// "pad" per room over WebSocket, relays their WebRTC SDP/ICE handshake,
// then steps aside: game input travels over the WebRTC data channel
// directly between the two browsers and never passes through here.
//
// Protocol (JSON text frames over the WebSocket):
//   connect          : GET /signal/<room>?role=host|pad (one of each per room)
//   server -> host   : { t: 'pad-joined' } | { t: 'pad-left' }
//   client -> server : { t: 'signal', data: <RTCSessionDescriptionInit | RTCIceCandidateInit> }
//   server -> other  : the same 'signal' frame, relayed verbatim

const ROOM_PATTERN = /^[A-Za-z0-9_-]{8,32}$/
const MAX_MESSAGE_BYTES = 65536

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

export class PadRoom {
  constructor(state) {
    this.state = state
  }

  socketsByRole(role) {
    return this.state.getWebSockets(role)
  }

  async fetch(request) {
    const url = new URL(request.url)
    const role = url.searchParams.get('role')
    if (role !== 'host' && role !== 'pad') {
      return new Response('role must be host or pad', { status: 400 })
    }
    const existing = this.socketsByRole(role)
    if (existing.length > 0) {
      return new Response(role + ' slot already taken', { status: 409 })
    }
    const pair = new WebSocketPair()
    this.state.acceptWebSocket(pair[1], [role])
    if (role === 'pad') this.notifyHost({ t: 'pad-joined' })
    if (role === 'host' && this.socketsByRole('pad').length > 0) {
      // A pad opened the room link before the host panel: tell the host
      // a pad is already waiting, and tell the pad to re-send its offer
      // (the first one had nowhere to go).
      this.notifyHost({ t: 'pad-joined' })
      for (const pad of this.socketsByRole('pad')) {
        try {
          pad.send(JSON.stringify({ t: 'host-joined' }))
        } catch {
          // pad socket already gone
        }
      }
    }
    return new Response(null, { status: 101, webSocket: pair[0] })
  }

  notifyHost(frame) {
    for (const ws of this.socketsByRole('host')) {
      try {
        ws.send(JSON.stringify(frame))
      } catch {
        // host socket already gone; close handler cleans up
      }
    }
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== 'string' || message.length > MAX_MESSAGE_BYTES) return
    let frame
    try {
      frame = JSON.parse(message)
    } catch {
      return
    }
    if (!frame || frame.t !== 'signal' || frame.data === undefined) return
    const tags = this.state.getTags(ws)
    const targetRole = tags.includes('host') ? 'pad' : 'host'
    for (const target of this.socketsByRole(targetRole)) {
      try {
        target.send(message)
      } catch {
        // peer socket already gone
      }
    }
  }

  async webSocketClose(ws) {
    const tags = this.state.getTags(ws)
    if (tags.includes('pad')) {
      this.notifyHost({ t: 'pad-left' })
    }
    if (tags.includes('host')) {
      // The room dies with its host: drop any pad so it can show a
      // clear "host disconnected" state instead of typing into a void.
      for (const pad of this.socketsByRole('pad')) {
        try {
          pad.close(1000, 'host gone')
        } catch {
          // already closed
        }
      }
    }
  }
}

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
