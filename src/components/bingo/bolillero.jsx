// Air-blower bingo machine on a <canvas>, simulated in 3D and drawn with perspective (no libraries,
// light enough for the hall TV PC).
// - Every ball still in play lives inside the glass sphere: gravity, air jets from the bottom nozzle,
//   ball-to-ball and glass collisions in 3D. Balls at the back look smaller and darker; each ball
//   spins with its motion, so its number turns away and comes back like on a real machine.
// - LED ring around the glass: slow breathing while waiting, a chase while drawing, a gold flash when
//   the ball comes out. Air streams rise from the nozzle while drawing.
// - Draw sequence (Pacha 1/12/2026): strong air while drawing -> the air stops, the balls settle ->
//   the gate at the very bottom opens, the chosen ball drops down the glass tube spinning.
import { useEffect, useRef } from 'react'

const W = 560, H = 640                  // drawing size (the TV stage scales it)
const CX = W / 2, CY = 262, R = 232     // sphere on screen
const RI = 212                          // inner radius of the 3D space the balls move in
const BR = 15.5                         // ball radius (3D units = px at depth 0)
const F = 1150                          // perspective: camera distance (front balls still fit inside the glass)
const BOCA = { x: CX, y: CY + R - 26 }  // gate at the bottom of the glass
const FIN_TUBO = H + 30                 // the ball leaves the canvas through the tube
const SALIDA_MS = 1100                  // from "the air stops" to the ball leaving the tube (BingoTV waits the same)
const LEDS = 36

const tono = n => ((n - 1) / 10 | 0) * 40
const proy = z => F / (F - z)           // scale for a point at depth z (z > 0 = closer to the camera)

// one shaded sphere per colour, drawn once and reused (drawImage is much cheaper than gradients per ball)
function spritesBolas() {
  const out = {}
  const S = 64
  for (let d = 0; d < 9; d++) {
    const c = document.createElement('canvas'); c.width = c.height = S * 2
    const x = c.getContext('2d')
    const g = x.createRadialGradient(S * 0.7, S * 0.6, S * 0.08, S, S, S)
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.18, `hsl(${d * 40} 90% 72%)`)
    g.addColorStop(0.62, `hsl(${d * 40} 82% 50%)`); g.addColorStop(1, `hsl(${d * 40} 85% 20%)`)
    x.fillStyle = g; x.beginPath(); x.arc(S, S, S - 1, 0, Math.PI * 2); x.fill()
    out[d * 40] = c
  }
  return out
}

function crearBola(n) {
  for (;;) {
    const x = (Math.random() * 2 - 1) * RI, y = Math.random() * RI, z = (Math.random() * 2 - 1) * RI
    if (x * x + y * y + z * z < (RI - BR) ** 2) {
      const u = [Math.random() - 0.5, Math.random() - 0.5, Math.random()]
      const m = Math.hypot(...u)
      return { n, x, y, z, vx: 0, vy: 0, vz: 0, u: u.map(c => c / m), sale: 0 }
    }
  }
}

// rotates the number's direction as the ball rolls (axis perpendicular to its motion)
function girar(b, dt) {
  const v = Math.hypot(b.vx, b.vy, b.vz)
  if (v < 1) return
  const ang = (v * dt) / BR
  let ax = -b.vz, ay = 0, az = b.vx   // up x velocity, plus some tumble
  ax += b.vy * 0.3; az -= b.vy * 0.3; ay = b.vx * 0.2
  const m = Math.hypot(ax, ay, az) || 1; ax /= m; ay /= m; az /= m
  const [ux, uy, uz] = b.u, c = Math.cos(ang), s = Math.sin(ang), d = ax * ux + ay * uy + az * uz
  // Rodrigues rotation
  b.u = [ux * c + (ay * uz - az * uy) * s + ax * d * (1 - c), uy * c + (az * ux - ax * uz) * s + ay * d * (1 - c), uz * c + (ax * uy - ay * ux) * s + az * d * (1 - c)]
}

export default function Bolillero({ bolillas, girando }) {
  const canvasRef = useRef(null)
  const bolasRef = useRef(null)
  const girandoRef = useRef(girando)
  const calmaHasta = useRef(0)    // the air is off until then (balls settle while one leaves)
  const destello = useRef(0)      // gold flash of the LEDs
  useEffect(() => { girandoRef.current = girando }, [girando])

  useEffect(() => {
    const salieron = new Set(bolillas)
    if (!bolasRef.current) {
      bolasRef.current = Array.from({ length: 90 }, (_, i) => i + 1).filter(n => !salieron.has(n)).map(crearBola)
      return
    }
    const ahora = performance.now()
    for (const b of bolasRef.current) {
      if (salieron.has(b.n) && !b.sale) {
        const k = proy(b.z)
        b.sale = ahora; b.sx0 = CX + b.x * k; b.sy0 = CY - b.y * k + 0; b.k0 = k
        calmaHasta.current = ahora + SALIDA_MS
        destello.current = ahora
      }
    }
  }, [bolillas])

  useEffect(() => {
    const cv = canvasRef.current
    const ctx = cv.getContext('2d')
    const dpr = 2
    cv.width = W * dpr; cv.height = H * dpr
    ctx.scale(dpr, dpr)
    const sprites = spritesBolas()
    const logo = new Image(); logo.src = '/jackpoints/logo.webp'
    const aire = []   // air streams from the nozzle
    let raf = 0, prev = performance.now()

    const fisica = (dt, ahora) => {
      const bolas = bolasRef.current || []
      const calma = ahora < calmaHasta.current
      const fuerte = girandoRef.current && !calma
      for (const b of bolas) {
        if (b.sale) continue
        b.vy -= 950 * dt   // gravity (y up in 3D)
        const bajo = -b.y / RI   // 1 at the bottom, where the nozzle blows
        if (fuerte) {
          // like a real blower: only the balls in the lower part get puffs of air, strongest over the
          // nozzle; they shoot up the middle and fall back down the sides (a fountain, not a ceiling)
          const centro = 1 - Math.min(1, Math.hypot(b.x, b.z) / RI)
          if (bajo > -0.15 && Math.random() < 0.16) {
            b.vy += (420 + Math.random() * 720) * (0.45 + bajo) * (0.6 + centro * 0.8)
            b.vx += (Math.random() - 0.5) * 380; b.vz += (Math.random() - 0.5) * 380
          }
          b.vx += (Math.random() - 0.5) * 900 * dt; b.vz += (Math.random() - 0.5) * 900 * dt
        } else if (!calma && bajo > 0.45 && Math.random() < 0.045) {
          b.vy += 330 + Math.random() * 460; b.vx += (Math.random() - 0.5) * 220; b.vz += (Math.random() - 0.5) * 220
        }
        const roce = calma ? 0.955 : 0.996
        b.vx *= roce; b.vy *= roce; b.vz *= roce
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt
        const d = Math.hypot(b.x, b.y, b.z), lim = RI - BR
        if (d > lim) {   // glass
          const nx = b.x / d, ny = b.y / d, nz = b.z / d
          b.x = nx * lim; b.y = ny * lim; b.z = nz * lim
          const vn = b.vx * nx + b.vy * ny + b.vz * nz
          if (vn > 0) { b.vx -= 1.7 * vn * nx; b.vy -= 1.7 * vn * ny; b.vz -= 1.7 * vn * nz }
        }
        girar(b, dt)
      }
      for (let i = 0; i < bolas.length; i++) {   // ball-to-ball in 3D
        const a = bolas[i]; if (a.sale) continue
        for (let j = i + 1; j < bolas.length; j++) {
          const b = bolas[j]; if (b.sale) continue
          const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d2 = dx * dx + dy * dy + dz * dz, min = BR * 2
          if (d2 > 0 && d2 < min * min) {
            const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, sol = (min - d) / 2
            a.x -= nx * sol; a.y -= ny * sol; a.z -= nz * sol; b.x += nx * sol; b.y += ny * sol; b.z += nz * sol
            const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz
            if (rv < 0) { const imp = -rv * 0.9; a.vx -= imp * nx; a.vy -= imp * ny; a.vz -= imp * nz; b.vx += imp * nx; b.vy += imp * ny; b.vz += imp * nz }
          }
        }
      }
      bolasRef.current = bolas.filter(b => !b.fuera)
    }

    // ball at screen (sx, sy) with radius r; u = direction of its number (z toward the camera)
    const bola = (n, sx, sy, r, u, oscuro = 0) => {
      ctx.drawImage(sprites[tono(n)], sx - r, sy - r, r * 2, r * 2)
      if (u[2] > 0.05) {   // the number only shows on the side facing us, squashed as it turns
        const ox = u[0] * r * 0.55, oy = -u[1] * r * 0.55
        const ang = Math.atan2(oy, ox)
        ctx.save()
        ctx.translate(sx + ox, sy + oy)
        ctx.rotate(ang)
        ctx.scale(Math.max(0.15, u[2]), 1)
        ctx.rotate(-ang)
        ctx.fillStyle = '#fff'
        ctx.beginPath(); ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = '#0b1526'; ctx.font = `700 ${r * 0.72}px Oswald, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillText(String(n), 0, 1)
        ctx.restore()
      }
      if (oscuro > 0) {   // depth: balls at the back fade into the machine
        ctx.fillStyle = `rgba(6,14,32,${oscuro})`
        ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill()
      }
    }

    const leds = (ahora, fuerte) => {
      const flash = Math.max(0, 1 - (ahora - destello.current) / 900)
      for (let i = 0; i < LEDS; i++) {
        const a = (i / LEDS) * Math.PI * 2 - Math.PI / 2
        const x = CX + Math.cos(a) * (R + 9), y = CY + Math.sin(a) * (R + 9)
        let luz
        if (fuerte) luz = 0.25 + 0.75 * Math.max(0, Math.cos(((i / LEDS) - ahora / 650) * Math.PI * 2 * 3))
        else luz = 0.35 + 0.2 * Math.sin(ahora / 900 + i * 0.4)
        luz = Math.min(1, luz + flash)
        ctx.fillStyle = `rgba(255,${200 + 40 * flash | 0},${110 + 100 * luz * (1 - flash) | 0},${0.25 + luz * 0.75})`
        ctx.shadowColor = 'rgba(255,215,90,.9)'; ctx.shadowBlur = 12 * luz
        ctx.beginPath(); ctx.arc(x, y, 4.2, 0, Math.PI * 2); ctx.fill()
      }
      ctx.shadowBlur = 0
    }

    const dibujar = ahora => {
      ctx.clearRect(0, 0, W, H)
      const calma = ahora < calmaHasta.current
      const fuerte = girandoRef.current && !calma
      // base: golden pedestal with the logo and the balls left
      const pie = ctx.createLinearGradient(0, CY + R - 40, 0, H)
      pie.addColorStop(0, '#f6dc86'); pie.addColorStop(0.5, '#c9a84c'); pie.addColorStop(1, '#6b4d0e')
      ctx.fillStyle = pie
      ctx.beginPath(); ctx.moveTo(CX - 120, CY + R - 50); ctx.quadraticCurveTo(CX - 60, CY + R + 20, CX - 150, H - 6)
      ctx.lineTo(CX + 150, H - 6); ctx.quadraticCurveTo(CX + 60, CY + R + 20, CX + 120, CY + R - 50); ctx.closePath(); ctx.fill()
      if (logo.complete && logo.naturalWidth) ctx.drawImage(logo, CX - 128, H - 86, 74, 74 * logo.naturalHeight / logo.naturalWidth)
      ctx.fillStyle = '#2a1d05'; ctx.font = '600 15px Oswald, sans-serif'; ctx.textAlign = 'center'
      ctx.fillText('QUEDAN', CX + 92, H - 60)
      ctx.font = '700 32px Oswald, sans-serif'
      ctx.fillText(String((bolasRef.current || []).filter(b => !b.sale).length), CX + 92, H - 28)

      // glass: back half, with the inner glow of the nozzle
      const fondo = ctx.createRadialGradient(CX, CY + R * 0.75, 10, CX, CY, R)
      fondo.addColorStop(0, fuerte ? 'rgba(150,200,255,.38)' : 'rgba(150,200,255,.2)')
      fondo.addColorStop(0.45, 'rgba(70,120,200,.16)'); fondo.addColorStop(1, 'rgba(120,170,255,.28)')
      ctx.fillStyle = fondo; ctx.beginPath(); ctx.arc(CX, CY, R, 0, Math.PI * 2); ctx.fill()
      // floor shadow where the balls rest
      const sombra = ctx.createRadialGradient(CX, CY + R * 0.82, 4, CX, CY + R * 0.82, R * 0.62)
      sombra.addColorStop(0, 'rgba(0,0,0,.45)'); sombra.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = sombra; ctx.beginPath(); ctx.ellipse(CX, CY + R * 0.82, R * 0.62, R * 0.16, 0, 0, Math.PI * 2); ctx.fill()

      // air streams from the nozzle while drawing
      if (fuerte && Math.random() < 0.9) for (let i = 0; i < 3; i++) aire.push({ x: CX + (Math.random() - 0.5) * 40, y: CY + R - 30, vx: (Math.random() - 0.5) * 120, vy: -(380 + Math.random() * 380), t: 0 })
      for (const p of aire) { p.t += 1 / 60; p.x += p.vx / 60; p.y += p.vy / 60 }
      while (aire.length && aire[0].t > 0.9) aire.shift()
      for (const p of aire) {
        ctx.fillStyle = `rgba(210,230,255,${0.32 * (1 - p.t / 0.9)})`
        ctx.beginPath(); ctx.ellipse(p.x, p.y, 2.2, 9, Math.atan2(p.vx, -p.vy), 0, Math.PI * 2); ctx.fill()
      }

      // balls, back to front
      const bolas = (bolasRef.current || []).filter(b => !b.sale).sort((a, b) => a.z - b.z)
      for (const b of bolas) {
        const k = proy(b.z)
        bola(b.n, CX + b.x * k, CY - b.y * k, BR * k, b.u, Math.max(0, -b.z / RI) * 0.5)
      }

      // nozzle and gate at the bottom
      const boq = ctx.createLinearGradient(CX - 34, 0, CX + 34, 0)
      boq.addColorStop(0, '#7a5a12'); boq.addColorStop(0.5, '#f6dc86'); boq.addColorStop(1, '#7a5a12')
      ctx.fillStyle = boq
      ctx.beginPath(); ctx.moveTo(CX - 34, CY + R - 6); ctx.lineTo(CX - 22, CY + R - 30); ctx.lineTo(CX + 22, CY + R - 30); ctx.lineTo(CX + 34, CY + R - 6); ctx.closePath(); ctx.fill()

      // the ball on its way out: sinks to the gate, then drops down the tube spinning
      const tuboArriba = CY + R - 8
      for (const b of (bolasRef.current || []).filter(x => x.sale)) {
        const k = Math.min(1, (ahora - b.sale) / SALIDA_MS)
        let sx, sy, r
        if (k < 0.45) {
          const e = k / 0.45, s = e * e * (3 - 2 * e)
          sx = b.sx0 + (BOCA.x - b.sx0) * s; sy = b.sy0 + (BOCA.y - b.sy0) * s; r = BR * (b.k0 + (1.15 - b.k0) * s)
        } else {
          const e = (k - 0.45) / 0.55
          sx = BOCA.x; sy = BOCA.y + (FIN_TUBO - BOCA.y) * e * e; r = BR * 1.15
        }
        const giro = k * Math.PI * 5
        bola(b.n, sx, sy, r, [Math.sin(giro) * 0.5, 0.15, Math.abs(Math.cos(giro)) * 0.8 + 0.2])
        b.fuera = k >= 1
      }
      // glass tube (in front of the falling ball)
      ctx.fillStyle = 'rgba(170,210,255,.14)'; ctx.strokeStyle = '#c9a84c'; ctx.lineWidth = 3
      ctx.beginPath(); ctx.roundRect(CX - BR * 1.15 - 7, tuboArriba, (BR * 1.15 + 7) * 2, H - tuboArriba + 10, 6); ctx.fill(); ctx.stroke()
      ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(CX - BR * 1.15 - 2, tuboArriba + 6, 3, H - tuboArriba)

      // glass: front half (rim, reflections) and the LED ring
      ctx.lineWidth = 8; ctx.strokeStyle = '#b8902e'; ctx.beginPath(); ctx.arc(CX, CY, R, 0, Math.PI * 2); ctx.stroke()
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.beginPath(); ctx.arc(CX, CY, R - 7, 0, Math.PI * 2); ctx.stroke()
      const brillo = ctx.createLinearGradient(CX - R, CY - R, CX - R * 0.2, CY - R * 0.2)
      brillo.addColorStop(0, 'rgba(255,255,255,.34)'); brillo.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = brillo; ctx.beginPath(); ctx.ellipse(CX - R * 0.4, CY - R * 0.45, R * 0.4, R * 0.17, -0.75, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.ellipse(CX + R * 0.55, CY + R * 0.35, R * 0.1, R * 0.28, 0.5, 0, Math.PI * 2); ctx.fill()
      leds(ahora, fuerte)
    }

    const paso = ahora => {
      const dt = Math.min(0.033, (ahora - prev) / 1000); prev = ahora
      // two half steps keep fast balls from tunnelling through each other
      fisica(dt / 2, ahora); fisica(dt / 2, ahora)
      dibujar(ahora)
      raf = requestAnimationFrame(paso)
    }
    raf = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(raf)
  }, [])

  return <canvas ref={canvasRef} className="bolillero-canvas" style={{ width: W, height: H }} aria-label="Bolillero" />
}
