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
