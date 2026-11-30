// PhonePad: pair a phone as a wireless gamepad for the self-hosted
// EmulatorJS player. The desktop player shows a QR code; the phone opens
// /{locale}/pad/{room}; the two browsers shake hands through the
// padsignal Worker (pad.1231533.com) and then talk over a WebRTC data
// channel — input never transits a server.
//
// Button ids follow the libretro RetroPad numbering that
// EmulatorJS's gameManager.simulateInput(player, button, value) expects.

export const PAD_SIGNAL_BASE = 'wss://pad.1231533.com/signal'

export const PAD_ICE_SERVERS: Array<RTCIceServer> = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
]

export const PAD_BUTTON = {
  B: 0,
  Y: 1,
  SELECT: 2,
  START: 3,
  UP: 4,
  DOWN: 5,
  LEFT: 6,
  RIGHT: 7,
  A: 8,
  X: 9,
  L: 10,
  R: 11,
} as const

const ROOM_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

export function createRoomCode(): string {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => ROOM_ALPHABET[b % ROOM_ALPHABET.length]).join('')
}

export type PadSignalFrame =
  | { t: 'signal'; pid?: string; data: RTCSessionDescriptionInit | RTCIceCandidateInit }
  | { t: 'pad-joined'; pid: string }
  | { t: 'pad-left'; pid: string }
  | { t: 'host-joined' }
  | { t: 'welcome'; pid: string }
  | { t: 'claim'; p: number }
  | { t: 'slot-state'; you: number; taken: Array<number> }

export type PadInputFrame = { p: number; b: number; v: number }
