// "Jaula giratoria": the classic lottery drum seen from the front. A wire cage (spokes + rings) spins on
// its axle with a crank; the balls are dragged along the wall in the spin's direction and tumble back
// down. Same props and draw sequence as Bolillero (bolillero.jsx): spin -> stop -> the chosen ball
// leaves through the gate at the bottom and drops down the chute.
import { useEffect, useRef } from 'react'
import { spritesBolas, dibujarBola, girarNumero } from '../../lib/bolillero-dibujo'

const W = 560, H = 640
const CX = W / 2, CY = 262, R = 222
const BR = 16
const BOCA = { x: CX, y: CY + R - 22 }
const FIN = H + 40
const SALIDA_MS = 1100
const RAYOS = 12

const suave = e => e * e * (3 - 2 * e)

function crearBola(n) {
  for (;;) {
    const x = (Math.random() * 2 - 1) * (R - BR * 2), y = Math.random() * (R - BR * 2)
    if (x * x + y * y < (R - BR * 2) ** 2) {
      const u = [Math.random() - 0.5, Math.random() - 0.5, Math.random()]; const m = Math.hypot(...u)
      return { n, x: CX + x, y: CY + y, vx: 0, vy: 0, z: Math.random(), u: u.map(c => c / m), sale: 0 }
    }
  }
}

function trayecto(b, k) {
  if (k < 0.4) {
    const e = suave(k / 0.4)
    const cx = (b.x0 + BOCA.x) / 2, cy = Math.max(b.y0, BOCA.y - 40)
    return { x: (1 - e) ** 2 * b.x0 + 2 * (1 - e) * e * cx + e * e * BOCA.x, y: (1 - e) ** 2 * b.y0 + 2 * (1 - e) * e * cy + e * e * BOCA.y, escala: 1 + 0.45 * e, estira: 0 }
  }
  if (k < 0.55) return { x: BOCA.x, y: BOCA.y, escala: 1.45, estira: 0 }
  const e = (k - 0.55) / 0.45
  return { x: BOCA.x, y: BOCA.y + (FIN - BOCA.y) * e * e, escala: 1.45 - 0.25 * Math.min(1, e * 3), estira: Math.min(1, e * 1.6) }
}

export default function BolilleroJaula({ bolillas, girando }) {
  const canvasRef = useRef(null)
  const bolasRef = useRef(null)
  const girandoRef = useRef(girando)
  const calmaHasta = useRef(0)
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
      if (salieron.has(b.n) && !b.sale) { b.sale = ahora; b.x0 = b.x; b.y0 = b.y; calmaHasta.current = ahora + SALIDA_MS; salidaDesde.current = ahora }
    }
  }, [bolillas])

  useEffect(() => {
    const cv = canvasRef.current
    const ctx = cv.getContext('2d')
    const dpr = 2
    cv.width = W * dpr; cv.height = H * dpr
    const sprites = spritesBolas()
    const logo = new Image(); logo.src = '/jackpoints/logo.webp'
    let raf = 0, prev = performance.now(), giro = 0, omega = 0.5   // cage angle and angular speed (rad/s)

    const fisica = dt => {
      const bolas = bolasRef.current || []
      const lim = R - BR - 6
      for (const b of bolas) {
        if (b.sale) continue
        b.vy += 950 * dt
        b.x += b.vx * dt; b.y += b.vy * dt
        const dx = b.x - CX, dy = b.y - CY, d = Math.hypot(dx, dy)
        if (d > lim) {   // the cage wall drags the balls along with its spin
          const nx = dx / d, ny = dy / d
          b.x = CX + nx * lim; b.y = CY + ny * lim
          const vn = b.vx * nx + b.vy * ny
          if (vn > 0) { b.vx -= 1.45 * vn * nx; b.vy -= 1.45 * vn * ny }
          const tx = -ny, ty = nx, vt = b.vx * tx + b.vy * ty, pared = omega * lim
          b.vx += (pared - vt) * tx * 0.22; b.vy += (pared - vt) * ty * 0.22
        }
        b.vx *= 0.997; b.vy *= 0.997
        b.vz = 0; girarNumero(b, dt, BR)
      }
      for (let i = 0; i < bolas.length; i++) {
        const a = bolas[i]; if (a.sale) continue
        for (let j = i + 1; j < bolas.length; j++) {
          const b = bolas[j]; if (b.sale) continue
          const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy, min = BR * 2
          if (d2 > 0 && d2 < min * min) {
            const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, sol = (min - d) / 2
            a.x -= nx * sol; a.y -= ny * sol; b.x += nx * sol; b.y += ny * sol
            const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
            if (rv < 0) { const imp = -rv * 0.85; a.vx -= imp * nx; a.vy -= imp * ny; b.vx += imp * nx; b.vy += imp * ny }
          }
        }
      }
    }

    const alambres = (frente) => {   // spokes and rings of the cage; the front set is drawn over the balls
      ctx.strokeStyle = frente ? 'rgba(246,220,134,.9)' : 'rgba(246,220,134,.28)'
      ctx.lineWidth = frente ? 3 : 2
      for (const rr of [R * 0.36, R * 0.7]) { ctx.beginPath(); ctx.arc(CX, CY, rr, 0, Math.PI * 2); ctx.stroke() }
      for (let i = 0; i < RAYOS; i++) {
        const a = giro + (i / RAYOS) * Math.PI * 2 + (frente ? 0 : Math.PI / RAYOS)
        ctx.beginPath(); ctx.moveTo(CX + Math.cos(a) * 26, CY + Math.sin(a) * 26); ctx.lineTo(CX + Math.cos(a) * R, CY + Math.sin(a) * R); ctx.stroke()
      }
    }

    const dibujar = ahora => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      const potencia = Math.min(1, Math.max(0, (omega - 0.5) / 4.5))
      if (potencia > 0.05) ctx.translate((Math.random() - 0.5) * 2 * potencia, (Math.random() - 0.5) * 1.6 * potencia)
      // stand: A-frame legs to the axle and a wooden-gold base
      const pata = ctx.createLinearGradient(0, CY, 0, H)
      pata.addColorStop(0, '#f6dc86'); pata.addColorStop(1, '#7a5a12')
      ctx.strokeStyle = pata; ctx.lineWidth = 16; ctx.lineCap = 'round'
      ctx.beginPath(); ctx.moveTo(CX - 170, H - 70); ctx.lineTo(CX - 40, CY + 40); ctx.moveTo(CX + 170, H - 70); ctx.lineTo(CX + 40, CY + 40); ctx.stroke()
      const base = ctx.createLinearGradient(0, H - 86, 0, H - 6)
      base.addColorStop(0, '#5a3a14'); base.addColorStop(1, '#2a1a08')
      ctx.fillStyle = base; ctx.beginPath(); ctx.roundRect(CX - 220, H - 86, 440, 80, 14); ctx.fill()
      ctx.strokeStyle = '#c9a84c'; ctx.lineWidth = 2; ctx.stroke()
      if (logo.complete && logo.naturalWidth) {
        const k = Math.min(110 / logo.naturalWidth, 60 / logo.naturalHeight)
        ctx.drawImage(logo, CX - 160 - logo.naturalWidth * k / 2, H - 46 - logo.naturalHeight * k / 2, logo.naturalWidth * k, logo.naturalHeight * k)
      }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillStyle = '#e9cf7a'; ctx.font = '600 14px Oswald, sans-serif'; ctx.letterSpacing = '3px'; ctx.fillText('QUEDAN', CX + 161.5, H - 62); ctx.letterSpacing = '0px'
      ctx.fillStyle = '#ffd75a'; ctx.font = '700 32px Oswald, sans-serif'
      ctx.fillText(String((bolasRef.current || []).filter(b => !b.sale).length), CX + 160, H - 34)
      // back of the cage
      ctx.fillStyle = 'rgba(30,50,90,.45)'; ctx.beginPath(); ctx.arc(CX, CY, R, 0, Math.PI * 2); ctx.fill()
      alambres(false)
      // balls (bigger ones in front)
      const bolas = (bolasRef.current || []).filter(b => !b.sale).sort((a, b) => a.z - b.z)
      for (const b of bolas) dibujarBola(ctx, sprites, b.n, b.x, b.y, BR * (0.92 + 0.16 * b.z), b.u, (1 - b.z) * 0.25)
      // chute under the gate
      ctx.fillStyle = 'rgba(170,210,255,.14)'; ctx.strokeStyle = '#c9a84c'; ctx.lineWidth = 3
      ctx.beginPath(); ctx.roundRect(CX - 26, CY + R - 8, 52, H - (CY + R) - 70, 6); ctx.fill(); ctx.stroke()
      // leaving ball
      const ks = (ahora - salidaDesde.current) / SALIDA_MS
      for (const b of (bolasRef.current || []).filter(x => x.sale)) {
        const k = Math.min(1, (ahora - b.sale) / SALIDA_MS), p = trayecto(b, k), r = BR * p.escala
        if (k < 0.6) {
          const gl = ctx.createRadialGradient(p.x, p.y, r * 0.8, p.x, p.y, r * 2.4)
          gl.addColorStop(0, 'rgba(255,215,90,.55)'); gl.addColorStop(1, 'rgba(255,215,90,0)')
          ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.4, 0, Math.PI * 2); ctx.fill()
        }
        dibujarBola(ctx, sprites, b.n, p.x, p.y, r, [0, 0, 1], 0, p.estira)
        b.fuera = k >= 1
      }
      bolasRef.current = (bolasRef.current || []).filter(b => !b.fuera)
      // front of the cage: wires, rim, hub and crank
      alambres(true)
      ctx.strokeStyle = '#b8902e'; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(CX, CY, R, 0, Math.PI * 2); ctx.stroke()
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(CX, CY, R - 6, 0, Math.PI * 2); ctx.stroke()
      const hub = ctx.createRadialGradient(CX - 6, CY - 6, 2, CX, CY, 30)
      hub.addColorStop(0, '#fff6d0'); hub.addColorStop(1, '#8a6414')
      ctx.fillStyle = hub; ctx.beginPath(); ctx.arc(CX, CY, 28, 0, Math.PI * 2); ctx.fill()
      const mx = CX + Math.cos(giro) * 70, my = CY + Math.sin(giro) * 70
      ctx.strokeStyle = '#d9b555'; ctx.lineWidth = 9; ctx.lineCap = 'round'
      ctx.beginPath(); ctx.moveTo(CX, CY); ctx.lineTo(mx, my); ctx.stroke()
      ctx.fillStyle = '#5a3a14'; ctx.beginPath(); ctx.arc(mx, my, 11, 0, Math.PI * 2); ctx.fill()
      if (ks >= 0 && ks < 0.6) {   // gate flash
        const fl = Math.max(0, 1 - Math.abs(ks - 0.5) / 0.08)
        const g = ctx.createRadialGradient(BOCA.x, BOCA.y, 2, BOCA.x, BOCA.y, 70)
        g.addColorStop(0, `rgba(255,240,180,${0.9 * fl})`); g.addColorStop(1, 'rgba(255,240,180,0)')
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(BOCA.x, BOCA.y, 70, 0, Math.PI * 2); ctx.fill()
      }
    }

    const paso = ahora => {
      const dt = Math.min(0.033, (ahora - prev) / 1000); prev = ahora
      const objetivo = girandoRef.current && ahora >= calmaHasta.current ? 5 : ahora < calmaHasta.current ? 0 : 0.5
      omega += (objetivo - omega) * Math.min(1, dt * (objetivo > omega ? 2.5 : 4))
      giro += omega * dt
      fisica(dt / 2); fisica(dt / 2)
      dibujar(ahora)
      raf = requestAnimationFrame(paso)
    }
    raf = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(raf)
  }, [])

  return <div className="bolillero"><canvas ref={canvasRef} className="bolillero-canvas" style={{ width: W, height: H }} aria-label="Bolillero" /></div>
}
