// Air-blower bingo machine on a <canvas>: a glass sphere with every ball still in play, numbered and
// coloured by tens, moving with simple physics (gravity, air jets, ball-to-ball and glass collisions).
// Draw sequence (Pacha 1/12/2026): calm air while waiting -> strong turbulence while the ball is being
// drawn (girando) -> the air stops and the balls settle -> the chosen ball sinks to the exit at the very
// bottom and drops down the tube, out of the machine (then the TV shows it big).
import { useEffect, useRef } from 'react'

const W = 560, H = 640               // drawing size (the TV stage scales it)
const CX = W / 2, CY = 268, R = 236  // sphere
const BR = 16                        // ball radius
const BOCA = { x: CX, y: CY + R - BR - 6 }   // exit at the bottom of the glass
const FIN_TUBO = H + BR + 4                   // the ball leaves the canvas through the tube
const SALIDA_MS = 1100                        // from "the air stops" to the ball leaving the tube (BingoTV waits the same)

const colorDe = n => `hsl(${((n - 1) / 10 | 0) * 40} 85% 56%)`

function crearBola(n) {
  const a = Math.random() * Math.PI * 2, d = Math.random() * (R - BR * 2)
  return { n, x: CX + Math.cos(a) * d, y: CY + Math.abs(Math.sin(a)) * d * 0.7, vx: (Math.random() - 0.5) * 200, vy: (Math.random() - 0.5) * 200, sale: 0 }
}

export default function Bolillero({ bolillas, girando }) {
  const canvasRef = useRef(null)
  const bolasRef = useRef(null)
  const girandoRef = useRef(girando)
  const calmaHasta = useRef(0)   // the air is off until then (balls settle while one leaves)
  useEffect(() => { girandoRef.current = girando }, [girando])

  // a called number: the air stops and its ball heads for the exit
  useEffect(() => {
    const salieron = new Set(bolillas)
    if (!bolasRef.current) {
      bolasRef.current = Array.from({ length: 90 }, (_, i) => i + 1).filter(n => !salieron.has(n)).map(crearBola)
      return
    }
    const ahora = performance.now()
    for (const b of bolasRef.current) {
      if (salieron.has(b.n) && !b.sale) { b.sale = ahora; b.x0 = b.x; b.y0 = b.y; calmaHasta.current = ahora + SALIDA_MS }
    }
  }, [bolillas])

  useEffect(() => {
    const cv = canvasRef.current
    const ctx = cv.getContext('2d')
    const dpr = 2
    cv.width = W * dpr; cv.height = H * dpr
    ctx.scale(dpr, dpr)
    let raf = 0, prev = performance.now()

    const fisica = (dt, ahora) => {
      const bolas = bolasRef.current || []
      const calma = ahora < calmaHasta.current
      const fuerte = girandoRef.current && !calma
      for (const b of bolas) {
        if (b.sale) {   // 0-45%: sinks to the exit · 45-100%: drops down the tube
          const k = Math.min(1, (ahora - b.sale) / SALIDA_MS)
          if (k < 0.45) {
            const e = k / 0.45, s = e * e * (3 - 2 * e)
            b.x = b.x0 + (BOCA.x - b.x0) * s; b.y = b.y0 + (BOCA.y - b.y0) * s
          } else {
            const e = (k - 0.45) / 0.55
            b.x = BOCA.x; b.y = BOCA.y + (FIN_TUBO - BOCA.y) * e * e
          }
          b.fuera = k >= 1
          continue
        }
        b.vy += 900 * dt   // gravity
        const abajo = (b.y - CY) / R   // -1 top .. 1 bottom: the jets blow from the bottom
        if (fuerte) {
          b.vx += (Math.random() - 0.5) * 5200 * dt
          b.vy -= (900 + Math.random() * 2600) * dt * (0.6 + Math.max(0, abajo))
        } else if (!calma && abajo > 0.35 && Math.random() < 0.05) {
          b.vy -= 360 + Math.random() * 480; b.vx += (Math.random() - 0.5) * 240
        }
        const roce = calma ? 0.955 : 0.996   // without air the balls lose speed fast and settle
        b.vx *= roce; b.vy *= roce
        b.x += b.vx * dt; b.y += b.vy * dt
        const dx = b.x - CX, dy = b.y - CY, d = Math.hypot(dx, dy), lim = R - BR - 4
        if (d > lim) {   // bounce on the glass
          const nx = dx / d, ny = dy / d
          b.x = CX + nx * lim; b.y = CY + ny * lim
          const vn = b.vx * nx + b.vy * ny
          if (vn > 0) { b.vx -= 1.75 * vn * nx; b.vy -= 1.75 * vn * ny }
        }
      }
      for (let i = 0; i < bolas.length; i++) {   // ball-to-ball
        const a = bolas[i]; if (a.sale) continue
        for (let j = i + 1; j < bolas.length; j++) {
          const b = bolas[j]; if (b.sale) continue
          const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy, min = BR * 2
          if (d2 > 0 && d2 < min * min) {
            const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, solap = (min - d) / 2
            a.x -= nx * solap; a.y -= ny * solap; b.x += nx * solap; b.y += ny * solap
            const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
            if (rv < 0) { const imp = -rv * 0.9; a.vx -= imp * nx; a.vy -= imp * ny; b.vx += imp * nx; b.vy += imp * ny }
          }
        }
      }
      bolasRef.current = bolas.filter(b => !b.fuera)
    }

    const bola = (b, r = BR) => {
      const g = ctx.createRadialGradient(b.x - r * 0.35, b.y - r * 0.4, r * 0.15, b.x, b.y, r)
      g.addColorStop(0, '#fff'); g.addColorStop(0.35, colorDe(b.n)); g.addColorStop(1, `hsl(${((b.n - 1) / 10 | 0) * 40} 80% 28%)`)
      ctx.fillStyle = g
      ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#fff'
      ctx.beginPath(); ctx.arc(b.x, b.y, r * 0.58, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#0b1526'; ctx.font = `700 ${r * 0.78}px Oswald, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(String(b.n), b.x, b.y + 1)
    }

    const dibujar = () => {
      ctx.clearRect(0, 0, W, H)
      // stand: two golden legs around the tube
      const pie = ctx.createLinearGradient(0, CY + R - 30, 0, H)
      pie.addColorStop(0, '#f0d275'); pie.addColorStop(1, '#7a5a12')
      ctx.fillStyle = pie
      ctx.beginPath(); ctx.moveTo(CX - 110, CY + R - 40); ctx.lineTo(CX - 40, CY + R - 10); ctx.lineTo(CX - 70, H - 4); ctx.lineTo(CX - 170, H - 4); ctx.closePath(); ctx.fill()
      ctx.beginPath(); ctx.moveTo(CX + 110, CY + R - 40); ctx.lineTo(CX + 40, CY + R - 10); ctx.lineTo(CX + 70, H - 4); ctx.lineTo(CX + 170, H - 4); ctx.closePath(); ctx.fill()
      // back of the glass
      const fondo = ctx.createRadialGradient(CX, CY + 40, 40, CX, CY, R)
      fondo.addColorStop(0, 'rgba(120,170,255,.10)'); fondo.addColorStop(1, 'rgba(120,170,255,.22)')
      ctx.fillStyle = fondo; ctx.beginPath(); ctx.arc(CX, CY, R, 0, Math.PI * 2); ctx.fill()
      const bolas = bolasRef.current || []
      bolas.filter(b => !b.sale).forEach(b => bola(b))
      // the ball on its way out is drawn on top, a bit bigger as it comes forward
      bolas.filter(b => b.sale).forEach(b => bola(b, BR * 1.15))
      // exit tube under the sphere (glass, so the falling ball shows through)
      ctx.fillStyle = 'rgba(160,200,255,.16)'; ctx.strokeStyle = '#c9a84c'; ctx.lineWidth = 4
      ctx.beginPath(); ctx.roundRect(CX - BR - 8, CY + R - 14, (BR + 8) * 2, H - (CY + R) + 20, 8); ctx.fill(); ctx.stroke()
      // glass rim and shine
      ctx.lineWidth = 7; ctx.strokeStyle = '#c9a84c'; ctx.beginPath(); ctx.arc(CX, CY, R, 0, Math.PI * 2); ctx.stroke()
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.arc(CX, CY, R - 8, 0, Math.PI * 2); ctx.stroke()
      const brillo = ctx.createLinearGradient(CX - R, CY - R, CX, CY)
      brillo.addColorStop(0, 'rgba(255,255,255,.28)'); brillo.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = brillo; ctx.beginPath(); ctx.ellipse(CX - R * 0.38, CY - R * 0.42, R * 0.42, R * 0.2, -0.7, 0, Math.PI * 2); ctx.fill()
    }

    const paso = ahora => {
      const dt = Math.min(0.033, (ahora - prev) / 1000); prev = ahora
      // two half steps keep fast balls from tunnelling through each other
      fisica(dt / 2, ahora); fisica(dt / 2, ahora)
      dibujar()
      raf = requestAnimationFrame(paso)
    }
    raf = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(raf)
  }, [])

  return <canvas ref={canvasRef} className="bolillero-canvas" style={{ width: W, height: H }} aria-label="Bolillero" />
}
