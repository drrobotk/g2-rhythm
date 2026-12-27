// Pure helpers for the microphone and location features. Nothing here stores or sends anything.

// Breath detector: loudness envelope of 16 kHz s16le mono PCM against a slowly adapting room-noise floor.
export type Breath = { floor: number; loudMs: number; heard: boolean }
export const newBreath = (): Breath => ({ floor: 0, loudMs: 0, heard: false })
export function rms(pcm: Uint8Array) {
  let sum = 0; const n = pcm.length >> 1
  for (let i = 0; i < n; i++) { const v = ((pcm[2 * i] | (pcm[2 * i + 1] << 8)) << 16) >> 16; sum += v * v }
  return n ? Math.sqrt(sum / n) / 32768 : 0
}
export function hear(b: Breath, pcm: Uint8Array): Breath {
  const level = rms(pcm), ms = pcm.length / 32
  if (!b.floor) return { floor: Math.max(level, 0.002), loudMs: 0, heard: false }
  const loud = level > Math.max(0.012, b.floor * 2.5)
  const floor = loud ? b.floor : b.floor + (level - b.floor) * (level < b.floor ? 0.3 : 0.02)
  const loudMs = loud ? b.loudMs + ms : 0
  return { floor: Math.max(floor, 0.002), loudMs, heard: loudMs >= 300 }
}

// Sunrise and sunset (NOAA sunrise equation), accurate to a couple of minutes outside polar regions.
export function sunTimes(date: number, lat: number, lon: number): { rise: number; set: number } | null {
  const rad = Math.PI / 180, day = Math.round(date / 86400000 - 0.5) + 2440588 - 2451545
  const j = day + 0.0008 - lon / 360
  const M = (357.5291 + 0.98560028 * j) % 360
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad)
  const L = (M + C + 282.9372) % 360
  const transit = 2451545 + j + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad)
  const dec = Math.asin(Math.sin(L * rad) * Math.sin(23.4397 * rad))
  const cos = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(dec)) / (Math.cos(lat * rad) * Math.cos(dec))
  if (cos < -1 || cos > 1) return null
  const half = Math.acos(cos) / rad / 360, ms = (jd: number) => (jd - 2440587.5) * 86400000
  return { rise: ms(transit - half), set: ms(transit + half) }
}

export type Point = { lat: number; lon: number }
export function metres(a: Point, b: Point) {
  const rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(h))
}
