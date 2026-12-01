// Air-blower bingo machine on a <canvas>, simulated in 3D and drawn with perspective (no libraries,
// light enough for the hall TV PC).
// - Every ball still in play lives inside the glass sphere: gravity, puffs of air from the bottom
//   nozzle, ball-to-ball and glass collisions in 3D. Balls at the back look smaller and darker; each
//   ball spins with its motion, so its number turns away and comes back like on a real machine.
// - Game-feel pass (game-development skill, 1/12/2026):
//   anticipation: the blower ramps up (the machine starts to tremble, LEDs speed up) and ramps down;
//   staging: while the chosen ball comes out the machine dims and the ball glows;
//   arc + slow in/out: it arcs forward to the gate growing (presenting itself), holds a beat, drops;
//   squash & stretch: it stretches as it falls down the tube (the TV squashes it on landing);
//   secondary action: shake while blowing, air streams, gate flash, LED chase and gold flash.
// - Layout is computed from the machine's geometry (the pedestal plates are sized from the plinth),
//   never placed "by eye": the logo and the counter sit centred in their plates.
import { useEffect, useRef } from 'react'

const W = 560, H = 640                  // drawing size (the TV stage scales it)
const CX = W / 2, CY = 258, R = 230     // sphere on screen
const RI = 210                          // inner radius of the 3D space the balls move in
const BR = 15.5                         // ball radius (3D units = px at depth 0)
const F = 1150                          // perspective: camera distance
const BOCA = { x: CX, y: CY + R - 24 }  // gate at the bottom of the glass
const FIN_TUBO = H + 40                 // the ball leaves the canvas through the tube
const SALIDA_MS = 1100                  // from "the air stops" to the ball leaving the tube (BingoTV waits the same)
const LEDS = 36
// pedestal: a neck around the tube and a wide plinth with two plates (logo | balls left)
const CUELLO = { arriba: CY + R - 46, ancho: 64 }
const ZOCALO = { y: H - 104, alto: 98, ancho: 210 }
const PLACA = { ancho: 128, alto: 74, separacion: 116 }   // centre of each plate = CX ± separacion
const TUBO = 26                          // half width of the glass tube

const tono = n => ((n - 1) / 10 | 0) * 40
const proy = z => F / (F - z)           // scale for a point at depth z (z > 0 = closer to the camera)
const suave = e => e * e * (3 - 2 * e)  // slow in / slow out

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
    const x = (Math.random() * 2 - 1) * RI, y = -Math.random() * RI, z = (Math.random() * 2 - 1) * RI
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
  let ax = -b.vz + b.vy * 0.3, ay = b.vx * 0.2, az = b.vx - b.vy * 0.3
  const m = Math.hypot(ax, ay, az) || 1; ax /= m; ay /= m; az /= m
  const [ux, uy, uz] = b.u, c = Math.cos(ang), s = Math.sin(ang), d = ax * ux + ay * uy + az * uz
  b.u = [ux * c + (ay * uz - az * uy) * s + ax * d * (1 - c), uy * c + (az * ux - ax * uz) * s + ay * d * (1 - c), uz * c + (ax * uy - ay * ux) * s + az * d * (1 - c)]
}

// where the leaving ball is at k (0..1 of SALIDA_MS): arc to the gate, hold, drop
function trayecto(b, k) {
  if (k < 0.4) {   // quadratic arc, coming forward (bigger)
    const e = suave(k / 0.4)
    const cx = (b.sx0 + BOCA.x) / 2, cy = Math.min(b.sy0, BOCA.y) - 70
    const x = (1 - e) ** 2 * b.sx0 + 2 * (1 - e) * e * cx + e * e * BOCA.x
    const y = (1 - e) ** 2 * b.sy0 + 2 * (1 - e) * e * cy + e * e * BOCA.y
    return { x, y, escala: b.k0 + (1.45 - b.k0) * e, estira: 0 }
  }
  if (k < 0.55) return { x: BOCA.x, y: BOCA.y, escala: 1.45, estira: 0 }   // a beat at the gate
  const e = (k - 0.55) / 0.45   // gravity: accelerates down the tube, stretching with speed
  return { x: BOCA.x, y: BOCA.y + (FIN_TUBO - BOCA.y) * e * e, escala: 1.45 - 0.25 * Math.min(1, e * 3), estira: Math.min(1, e * 1.6) }
}

export default function Bolillero({ bolillas, girando }) {
  const canvasRef = useRef(null)
  const bolasRef = useRef(null)
  const girandoRef = useRef(girando)
  const calmaHasta = useRef(0)    // the air is off until then (balls settle while one leaves)
  const salidaDesde = useRef(-1e9)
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
        b.sale = ahora; b.sx0 = CX + b.x * k; b.sy0 = CY - b.y * k; b.k0 = k
        calmaHasta.current = ahora + SALIDA_MS
        salidaDesde.current = ahora
      }
    }
  }, [bolillas])

  useEffect(() => {
    const cv = canvasRef.current
    const ctx = cv.getContext('2d')
    const dpr = 2
    cv.width = W * dpr; cv.height = H * dpr
    const sprites = spritesBolas()
    const logo = new Image(); logo.src = '/jackpoints/logo.webp'
    const aire = []   // air streams from the nozzle
    let raf = 0, prev = performance.now(), potencia = 0

    const fisica = (dt, ahora) => {
      const bolas = bolasRef.current || []
      const calma = ahora < calmaHasta.current
      for (const b of bolas) {
        if (b.sale) continue
        b.vy -= 950 * dt   // gravity (y up in 3D)
        const bajo = -b.y / RI   // 1 at the bottom, where the nozzle blows
        if (potencia > 0.05) {
          // puffs of air only in the lower part, strongest over the nozzle: a fountain up the middle
          const centro = 1 - Math.min(1, Math.hypot(b.x, b.z) / RI)
          if (bajo > -0.15 && Math.random() < 0.16 * potencia) {
            b.vy += (420 + Math.random() * 720) * (0.45 + bajo) * (0.6 + centro * 0.8) * Math.sqrt(potencia)
            b.vx += (Math.random() - 0.5) * 380 * potencia; b.vz += (Math.random() - 0.5) * 380 * potencia
          }
          b.vx += (Math.random() - 0.5) * 900 * dt * potencia; b.vz += (Math.random() - 0.5) * 900 * dt * potencia
        } else if (!calma && bajo > 0.45 && Math.random() < 0.045) {   // idle: a gentle bubbling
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
    }

    // ball at screen (sx, sy) with radius r; u = direction of its number (z toward the camera);
    // estira 0..1 = vertical stretch while falling fast
    const bola = (n, sx, sy, r, u, oscuro = 0, estira = 0) => {
      ctx.save()
      ctx.translate(sx, sy)
      if (estira) ctx.scale(1 - 0.16 * estira, 1 + 0.32 * estira)
      ctx.drawImage(sprites[tono(n)], -r, -r, r * 2, r * 2)
      if (u[2] > 0.05) {   // the number only shows on the side facing us, squashed as it turns
        const ox = u[0] * r * 0.55, oy = -u[1] * r * 0.55
        const ang = Math.atan2(oy, ox)
        ctx.save()
        ctx.translate(ox, oy); ctx.rotate(ang); ctx.scale(Math.max(0.15, u[2]), 1); ctx.rotate(-ang)
        ctx.fillStyle = '#fff'
        ctx.beginPath(); ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = '#0b1526'; ctx.font = `700 ${r * 0.72}px Oswald, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillText(String(n), 0, 1)
        ctx.restore()
      }
      if (oscuro > 0) {   // depth: balls at the back fade into the machine
        ctx.fillStyle = `rgba(6,14,32,${oscuro})`
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill()
      }
      ctx.restore()
    }

    const leds = (ahora, flash) => {
      for (let i = 0; i < LEDS; i++) {
        const a = (i / LEDS) * Math.PI * 2 - Math.PI / 2
        const x = CX + Math.cos(a) * (R + 9), y = CY + Math.sin(a) * (R + 9)
        const chase = Math.max(0, Math.cos(((i / LEDS) - ahora / (900 - 450 * potencia)) * Math.PI * 2 * 3))
        let luz = (0.35 + 0.2 * Math.sin(ahora / 900 + i * 0.4)) * (1 - potencia) + (0.25 + 0.75 * chase) * potencia
        luz = Math.min(1, luz + flash)
        ctx.fillStyle = `rgba(255,${200 + 40 * flash | 0},${110 + 100 * luz * (1 - flash) | 0},${0.25 + luz * 0.75})`
        ctx.shadowColor = 'rgba(255,215,90,.9)'; ctx.shadowBlur = 12 * luz
        ctx.beginPath(); ctx.arc(x, y, 4.2, 0, Math.PI * 2); ctx.fill()
      }
      ctx.shadowBlur = 0
    }

    const placa = (cx, contenido) => {
      const x = cx - PLACA.ancho / 2, y = ZOCALO.y + (ZOCALO.alto - PLACA.alto) / 2
      const g = ctx.createLinearGradient(0, y, 0, y + PLACA.alto)
      g.addColorStop(0, '#2a1d05'); g.addColorStop(1, '#15100a')
      ctx.fillStyle = g; ctx.strokeStyle = '#f6dc86'; ctx.lineWidth = 2
      ctx.beginPath(); ctx.roundRect(x, y, PLACA.ancho, PLACA.alto, 10); ctx.fill(); ctx.stroke()
      contenido(cx, y + PLACA.alto / 2)
    }

    const pedestal = () => {
      const oro = ctx.createLinearGradient(CX - ZOCALO.ancho, 0, CX + ZOCALO.ancho, 0)
      oro.addColorStop(0, '#6b4d0e'); oro.addColorStop(0.3, '#d9b555'); oro.addColorStop(0.5, '#f6dc86'); oro.addColorStop(0.7, '#d9b555'); oro.addColorStop(1, '#6b4d0e')
      ctx.fillStyle = oro
      // neck: widens from the sphere down to the plinth
      ctx.beginPath()
      ctx.moveTo(CX - CUELLO.ancho, CUELLO.arriba); ctx.lineTo(CX + CUELLO.ancho, CUELLO.arriba)
      ctx.quadraticCurveTo(CX + CUELLO.ancho, ZOCALO.y - 10, CX + ZOCALO.ancho * 0.72, ZOCALO.y)
      ctx.lineTo(CX - ZOCALO.ancho * 0.72, ZOCALO.y)
      ctx.quadraticCurveTo(CX - CUELLO.ancho, ZOCALO.y - 10, CX - CUELLO.ancho, CUELLO.arriba)
      ctx.fill()
      // plinth
      ctx.beginPath(); ctx.roundRect(CX - ZOCALO.ancho, ZOCALO.y, ZOCALO.ancho * 2, ZOCALO.alto, 14); ctx.fill()
      ctx.strokeStyle = 'rgba(255,240,190,.55)'; ctx.lineWidth = 1.5
      ctx.beginPath(); ctx.roundRect(CX - ZOCALO.ancho + 5, ZOCALO.y + 5, ZOCALO.ancho * 2 - 10, ZOCALO.alto - 10, 10); ctx.stroke()
      // left plate: the logo, fitted inside keeping its proportions
      placa(CX - PLACA.separacion, (cx, cy) => {
        if (!logo.complete || !logo.naturalWidth) return
        const maxW = PLACA.ancho - 16, maxH = PLACA.alto - 12
        const k = Math.min(maxW / logo.naturalWidth, maxH / logo.naturalHeight)
        const w = logo.naturalWidth * k, h = logo.naturalHeight * k
        ctx.drawImage(logo, cx - w / 2, cy - h / 2, w, h)
      })
      // right plate: balls left in the machine
      placa(CX + PLACA.separacion, (cx, cy) => {
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillStyle = '#e9cf7a'; ctx.font = '600 14px Oswald, sans-serif'
        ctx.letterSpacing = '3px'; ctx.fillText('QUEDAN', cx + 1.5, cy - 17); ctx.letterSpacing = '0px'
        ctx.fillStyle = '#ffd75a'; ctx.font = '700 34px Oswald, sans-serif'
        ctx.fillText(String((bolasRef.current || []).filter(b => !b.sale).length), cx, cy + 12)
      })
    }

    const dibujar = ahora => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      const ks = (ahora - salidaDesde.current) / SALIDA_MS   // 0..1 while a ball is leaving
      const saliendo = ks >= 0 && ks <= 1.15
      const foco = saliendo ? Math.min(1, ks / 0.2) * Math.min(1, (1.15 - ks) / 0.25) : 0   // staging: dim the rest
      const flashCompuerta = Math.max(0, 1 - Math.abs(ks - 0.5) / 0.08)
      // the whole machine trembles while blowing
      if (potencia > 0.02) ctx.translate((Math.random() - 0.5) * 2.4 * potencia, (Math.random() - 0.5) * 2 * potencia)

      pedestal()
      // glass: back half, with the inner glow of the nozzle
      const fondo = ctx.createRadialGradient(CX, CY + R * 0.75, 10, CX, CY, R)
      fondo.addColorStop(0, `rgba(150,200,255,${0.2 + 0.2 * potencia})`)
      fondo.addColorStop(0.45, 'rgba(70,120,200,.16)'); fondo.addColorStop(1, 'rgba(120,170,255,.28)')
      ctx.fillStyle = fondo; ctx.beginPath(); ctx.arc(CX, CY, R, 0, Math.PI * 2); ctx.fill()
      const sombra = ctx.createRadialGradient(CX, CY + R * 0.82, 4, CX, CY + R * 0.82, R * 0.62)
      sombra.addColorStop(0, 'rgba(0,0,0,.45)'); sombra.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = sombra; ctx.beginPath(); ctx.ellipse(CX, CY + R * 0.82, R * 0.62, R * 0.16, 0, 0, Math.PI * 2); ctx.fill()

      // air streams from the nozzle while blowing
      if (potencia > 0.3) for (let i = 0; i < 3; i++) if (Math.random() < potencia) aire.push({ x: CX + (Math.random() - 0.5) * 40, y: CY + R - 30, vx: (Math.random() - 0.5) * 120, vy: -(380 + Math.random() * 380), t: 0 })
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
      if (foco > 0) {   // staging: the machine dims while the chosen ball comes out
        ctx.fillStyle = `rgba(4,10,24,${0.5 * foco})`
        ctx.beginPath(); ctx.arc(CX, CY, R, 0, Math.PI * 2); ctx.fill()
      }

      // nozzle and gate
      const boq = ctx.createLinearGradient(CX - 34, 0, CX + 34, 0)
      boq.addColorStop(0, '#7a5a12'); boq.addColorStop(0.5, '#f6dc86'); boq.addColorStop(1, '#7a5a12')
      ctx.fillStyle = boq
      ctx.beginPath(); ctx.moveTo(CX - 34, CY + R - 6); ctx.lineTo(CX - 22, CY + R - 30); ctx.lineTo(CX + 22, CY + R - 30); ctx.lineTo(CX + 34, CY + R - 6); ctx.closePath(); ctx.fill()
      if (flashCompuerta > 0) {
        const fl = ctx.createRadialGradient(BOCA.x, BOCA.y, 2, BOCA.x, BOCA.y, 70)
        fl.addColorStop(0, `rgba(255,240,180,${0.9 * flashCompuerta})`); fl.addColorStop(1, 'rgba(255,240,180,0)')
        ctx.fillStyle = fl; ctx.beginPath(); ctx.arc(BOCA.x, BOCA.y, 70, 0, Math.PI * 2); ctx.fill()
      }

      // the ball on its way out
      const tuboArriba = CY + R - 8
      for (const b of (bolasRef.current || []).filter(x => x.sale)) {
        const k = Math.min(1, (ahora - b.sale) / SALIDA_MS)
        const p = trayecto(b, k)
        const r = BR * p.escala
        if (k < 0.6) {   // golden glow around it while it presents itself
          const gl = ctx.createRadialGradient(p.x, p.y, r * 0.8, p.x, p.y, r * 2.4)
          gl.addColorStop(0, 'rgba(255,215,90,.55)'); gl.addColorStop(1, 'rgba(255,215,90,0)')
          ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.4, 0, Math.PI * 2); ctx.fill()
        }
        const giro = k * Math.PI * 4
        bola(b.n, p.x, p.y, r, k < 0.55 ? [0, 0, 1] : [Math.sin(giro) * 0.5, 0.1, Math.abs(Math.cos(giro)) * 0.8 + 0.2], 0, p.estira)
        b.fuera = k >= 1
      }
      bolasRef.current = (bolasRef.current || []).filter(b => !b.fuera)

      // glass tube (in front of the falling ball)
      ctx.fillStyle = 'rgba(170,210,255,.14)'; ctx.strokeStyle = '#c9a84c'; ctx.lineWidth = 3
      ctx.beginPath(); ctx.roundRect(CX - TUBO, tuboArriba, TUBO * 2, H - tuboArriba + 10, 6); ctx.fill(); ctx.stroke()
      ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(CX - TUBO + 5, tuboArriba + 6, 3, H - tuboArriba)

      // glass: front half (rim, reflections) and the LED ring
      ctx.lineWidth = 8; ctx.strokeStyle = '#b8902e'; ctx.beginPath(); ctx.arc(CX, CY, R, 0, Math.PI * 2); ctx.stroke()
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.beginPath(); ctx.arc(CX, CY, R - 7, 0, Math.PI * 2); ctx.stroke()
      const brillo = ctx.createLinearGradient(CX - R, CY - R, CX - R * 0.2, CY - R * 0.2)
      brillo.addColorStop(0, 'rgba(255,255,255,.34)'); brillo.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = brillo; ctx.beginPath(); ctx.ellipse(CX - R * 0.4, CY - R * 0.45, R * 0.4, R * 0.17, -0.75, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.ellipse(CX + R * 0.55, CY + R * 0.35, R * 0.1, R * 0.28, 0.5, 0, Math.PI * 2); ctx.fill()
      leds(ahora, saliendo ? Math.max(0, 1 - Math.abs(ks - 0.5) / 0.35) : 0)
    }

    const paso = ahora => {
      const dt = Math.min(0.033, (ahora - prev) / 1000); prev = ahora
      // anticipation: the blower ramps up (~0.5 s) and down instead of switching on/off
      const objetivo = girandoRef.current && ahora >= calmaHasta.current ? 1 : 0
      potencia += (objetivo - potencia) * Math.min(1, dt * (objetivo > potencia ? 3.4 : 5))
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
