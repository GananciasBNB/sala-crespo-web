// "Jaula giratoria" (Pacha's pick, 1/12/2026): the classic wire bingo cage, drawn in 3D seen slightly
// from the side and from above so its spin reads clearly.
// - The cage turns on a horizontal axle held by two posts, with a crank on the right that turns with it.
//   The balls live inside (3D physics): the wall drags them up as it turns and they tumble back down.
// - Draw sequence: the cage speeds up (anticipation, the machine trembles) -> it stops -> the chosen
//   ball leaves through the little door underneath and drops through a short gold funnel into the tray,
//   bounces (squash) and rests there until the next ball (a curved chute looked like a twisted ribbon).
// - Every position is computed from the geometry (base, plates, posts, chute, tray), nothing by eye.
import { useEffect, useRef } from 'react'
import { spritesBolas, dibujarBola, girarNumero } from '../../lib/bolillero-dibujo'

const W = 560, H = 640
const CX = W / 2, CY = 236           // screen position of the cage centre
const RC = 178                       // cage radius (3D)
const BR = 14                        // ball radius (3D)
const F = 1100                       // camera distance (perspective)
const AY = -0.42, AX = 0.3           // view: turned a bit to the right and seen a bit from above
const SALIDA_MS = 1100               // the TV waits the same before showing and calling the ball
const MERIDIANOS = 12
// base, plates and tray, all from these numbers
const BASE = { y: H - 128, alto: 110, ancho: 236 }   // screen: centred, top at y
const PLACA = { ancho: 136, alto: 64, separacion: 142 }


const cy_ = Math.cos(AY), sy_ = Math.sin(AY), cx_ = Math.cos(AX), sx_ = Math.sin(AX)
// cage/world coordinates (y up, z toward the camera before the view turn) -> view coordinates
const vista = (x, y, z) => {
  const x1 = x * cy_ + z * sy_, z1 = -x * sy_ + z * cy_
  return [x1, y * cx_ - z1 * sx_, y * sx_ + z1 * cx_]
}
const proyectar = (x, y, z) => {
  const [vx, vy, vz] = vista(x, y, z)
  const s = F / (F - vz)
  return { x: CX + vx * s, y: CY - vy * s, s, z: vz }
}
const suave = e => e * e * (3 - 2 * e)
// door: the lowest point of the cage's outline as seen on screen (viewed from above, it sits lower than
// the bottom pole), so the funnel joins the wires instead of floating below them (Pacha, 1/12/2026)
const puerta = (() => {
  let mejor = null
  for (let i = 0; i <= 180; i++) {
    const t = (i / 180) * Math.PI
    const p = proyectar(0, -RC * Math.sin(t), RC * Math.cos(t))
    if (!mejor || p.y > mejor.y) mejor = p
  }
  return mejor
})()
// tray right under the door, so the funnel drops straight (the door sits a bit left because of the view)
const BANDEJA = { x: puerta.x, y: BASE.y - 6, rx: 46, ry: 14 }

function crearBola(n) {
  for (;;) {
    const x = (Math.random() * 2 - 1) * RC, y = -Math.random() * RC, z = (Math.random() * 2 - 1) * RC
    if (x * x + y * y + z * z < (RC - BR * 2) ** 2) {
      const u = [Math.random() - 0.5, Math.random() - 0.5, Math.random()]; const m = Math.hypot(...u)
      return { n, x, y, z, vx: 0, vy: 0, vz: 0, u: u.map(c => c / m), sale: 0 }
    }
  }
}

// path of the leaving ball (screen space): to the door, straight down the funnel, bounce in the tray
const FONDO = BANDEJA.y - BR * 1.5   // resting height in the tray
function trayecto(b, k) {
  if (k < 0.3) {
    const e = suave(k / 0.3)
    return { x: b.px + (puerta.x - b.px) * e, y: b.py + (puerta.y - b.py) * e, r: BR * (b.ps + (1.2 - b.ps) * e), aplasta: 0, estira: 0 }
  }
  if (k < 0.62) {   // a beat at the door, then gravity
    const e = Math.max(0, (k - 0.38) / 0.24)
    return { x: puerta.x + (BANDEJA.x - puerta.x) * e, y: puerta.y + (FONDO - puerta.y) * e * e, r: BR * (1.2 + 0.3 * e), aplasta: 0, estira: Math.min(1, e * 1.5) }
  }
  const e = (k - 0.62) / 0.38   // lands, squashes, bounces twice and rests
  const salto = Math.abs(Math.sin(e * Math.PI * 2.2)) * (1 - e) * 20
  return { x: BANDEJA.x, y: FONDO - salto, r: BR * 1.5, aplasta: salto < 3 && e < 0.85 ? 1 - salto / 3 : 0, estira: 0 }
}

export default function BolilleroJaula({ bolillas, girando }) {
  const canvasRef = useRef(null)
  const bolasRef = useRef(null)
  const girandoRef = useRef(girando)
  const calmaHasta = useRef(0)
  const salidaDesde = useRef(-1e9)
  const enBandeja = useRef(null)   // the last ball rests in the tray until the next one comes out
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
        const p = proyectar(b.x, b.y, b.z)
        b.sale = ahora; b.px = p.x; b.py = p.y; b.ps = p.s
        calmaHasta.current = ahora + SALIDA_MS
        salidaDesde.current = ahora
        enBandeja.current = null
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
    let raf = 0, prev = performance.now(), giro = 0, omega = 0.5, potencia = 0

    const fisica = dt => {
      const bolas = bolasRef.current || []
      const lim = RC - BR - 5
      for (const b of bolas) {
        if (b.sale) continue
        b.vy -= 950 * dt
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt
        const d = Math.hypot(b.x, b.y, b.z)
        if (d > lim) {
          const nx = b.x / d, ny = b.y / d, nz = b.z / d
          b.x = nx * lim; b.y = ny * lim; b.z = nz * lim
          const vn = b.vx * nx + b.vy * ny + b.vz * nz
          if (vn > 0) { b.vx -= 1.45 * vn * nx; b.vy -= 1.45 * vn * ny; b.vz -= 1.45 * vn * nz }
          // the cage turns around the x axis: its wall moves at omega x r and drags the ball along
          const sy = -omega * lim * nz, sz = omega * lim * ny
          b.vy += (sy - b.vy) * 0.2; b.vz += (sz - b.vz) * 0.2; b.vx *= 0.98
        }
        b.vx *= 0.997; b.vy *= 0.997; b.vz *= 0.997
        girarNumero(b, dt, BR)
      }
      for (let i = 0; i < bolas.length; i++) {
        const a = bolas[i]; if (a.sale) continue
        for (let j = i + 1; j < bolas.length; j++) {
          const b = bolas[j]; if (b.sale) continue
          const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d2 = dx * dx + dy * dy + dz * dz, min = BR * 2
          if (d2 > 0 && d2 < min * min) {
            const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, sol = (min - d) / 2
            a.x -= nx * sol; a.y -= ny * sol; a.z -= nz * sol; b.x += nx * sol; b.y += ny * sol; b.z += nz * sol
            const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz
            if (rv < 0) { const imp = -rv * 0.85; a.vx -= imp * nx; a.vy -= imp * ny; a.vz -= imp * nz; b.vx += imp * nx; b.vy += imp * ny; b.vz += imp * nz }
          }
        }
      }
    }

    // cage wires as 3D polylines, split into back (behind the balls) and front segments
    const alambres = () => {
      const atras = [], frente = []
      const seg = (a, b) => (((a.z + b.z) / 2) < 0 ? atras : frente).push([a, b])
      for (let j = 0; j < MERIDIANOS; j++) {   // rings through the axle ends, turning with the cage
        const phi = giro + (j / MERIDIANOS) * Math.PI
        let prevP = null
        for (let i = 0; i <= 28; i++) {
          const t = (i / 28) * Math.PI * 2
          const p = proyectar(RC * Math.cos(t), RC * Math.sin(t) * Math.cos(phi), RC * Math.sin(t) * Math.sin(phi))
          if (prevP) seg(prevP, p)
          prevP = p
        }
      }
      for (const x0 of [-0.62, 0, 0.62]) {   // rings around the axle
        const rr = RC * Math.sqrt(1 - x0 * x0)
        let prevP = null
        for (let i = 0; i <= 32; i++) {
          const t = (i / 32) * Math.PI * 2 + giro
          const p = proyectar(RC * x0, rr * Math.cos(t), rr * Math.sin(t))
          if (prevP) seg(prevP, p)
          prevP = p
        }
      }
      return { atras, frente }
    }
    const trazar = (segs, color, ancho) => {
      ctx.strokeStyle = color; ctx.lineWidth = ancho; ctx.lineCap = 'round'
      ctx.beginPath(); for (const [a, b] of segs) { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y) } ctx.stroke()
    }
    const barra = (a, b, ancho, c1, c2) => {   // a gold rod between two projected points
      const g = ctx.createLinearGradient(a.x - ancho, a.y, a.x + ancho, a.y)
      g.addColorStop(0, c2); g.addColorStop(0.5, c1); g.addColorStop(1, c2)
      ctx.strokeStyle = g; ctx.lineWidth = ancho; ctx.lineCap = 'round'
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke()
    }

    // a post: foot on the base, golden column, bearing ring where the axle rests
    const columna = (eje) => {
      const x = eje.x, arriba = eje.y, abajo = BASE.y - 18, ancho = 20
      const g = ctx.createLinearGradient(x - ancho / 2, 0, x + ancho / 2, 0)
      g.addColorStop(0, '#6b4d0e'); g.addColorStop(0.35, '#f6dc86'); g.addColorStop(0.6, '#d9b555'); g.addColorStop(1, '#5a3f0b')
      ctx.fillStyle = g
      ctx.beginPath(); ctx.roundRect(x - ancho / 2, arriba, ancho, abajo - arriba, 6); ctx.fill()
      for (const y of [arriba + 40, abajo - 40]) { ctx.fillRect(x - ancho / 2 - 3, y, ancho + 6, 6) }   // turned rings
      ctx.beginPath(); ctx.moveTo(x - 26, abajo + 12); ctx.lineTo(x + 26, abajo + 12); ctx.lineTo(x + 16, abajo - 4); ctx.lineTo(x - 16, abajo - 4); ctx.closePath(); ctx.fill()   // foot
      const anillo = ctx.createRadialGradient(x - 4, arriba - 4, 2, x, arriba, 18)
      anillo.addColorStop(0, '#fff6d0'); anillo.addColorStop(1, '#8a6414')
      ctx.fillStyle = anillo; ctx.beginPath(); ctx.arc(x, arriba, 16, 0, Math.PI * 2); ctx.fill()
      ctx.strokeStyle = '#5a3f0b'; ctx.lineWidth = 2; ctx.stroke()
    }

    const base = () => {
      const x0 = CX - BASE.ancho, x1 = CX + BASE.ancho, y0 = BASE.y, y1 = BASE.y + BASE.alto
      // top face (seen from above) and front face of a wooden box with gold trim
      ctx.fillStyle = '#3d2610'
      ctx.beginPath(); ctx.moveTo(x0 + 22, y0 - 18); ctx.lineTo(x1 - 22, y0 - 18); ctx.lineTo(x1, y0); ctx.lineTo(x0, y0); ctx.closePath(); ctx.fill()
      const madera = ctx.createLinearGradient(0, y0, 0, y1)
      madera.addColorStop(0, '#6a4220'); madera.addColorStop(1, '#2c1a09')
      ctx.fillStyle = madera; ctx.beginPath(); ctx.roundRect(x0, y0, BASE.ancho * 2, BASE.alto, [0, 0, 12, 12]); ctx.fill()
      ctx.strokeStyle = '#d9b555'; ctx.lineWidth = 3
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); ctx.stroke()
      ctx.strokeStyle = 'rgba(217,181,85,.6)'; ctx.lineWidth = 1.5
      ctx.beginPath(); ctx.roundRect(x0 + 8, y0 + 8, BASE.ancho * 2 - 16, BASE.alto - 16, 8); ctx.stroke()
      const placa = (cx, contenido) => {
        const x = cx - PLACA.ancho / 2, y = y0 + (BASE.alto - PLACA.alto) / 2
        ctx.fillStyle = '#140d05'; ctx.strokeStyle = '#d9b555'; ctx.lineWidth = 2
        ctx.beginPath(); ctx.roundRect(x, y, PLACA.ancho, PLACA.alto, 9); ctx.fill(); ctx.stroke()
        contenido(cx, y + PLACA.alto / 2)
      }
      placa(CX - PLACA.separacion, (cx, cy) => {
        if (!logo.complete || !logo.naturalWidth) return
        const k = Math.min((PLACA.ancho - 16) / logo.naturalWidth, (PLACA.alto - 10) / logo.naturalHeight)
        ctx.drawImage(logo, cx - logo.naturalWidth * k / 2, cy - logo.naturalHeight * k / 2, logo.naturalWidth * k, logo.naturalHeight * k)
      })
      placa(CX + PLACA.separacion, (cx, cy) => {
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillStyle = '#e9cf7a'; ctx.font = '600 14px Oswald, sans-serif'; ctx.letterSpacing = '3px'; ctx.fillText('QUEDAN', cx + 1.5, cy - 15); ctx.letterSpacing = '0px'
        ctx.fillStyle = '#ffd75a'; ctx.font = '700 32px Oswald, sans-serif'
        ctx.fillText(String((bolasRef.current || []).filter(b => !b.sale).length), cx, cy + 13)
      })
    }

    const bandeja = (frente) => {   // the gold tray at the front of the base (back half / front lip)
      const g = ctx.createLinearGradient(BANDEJA.x - BANDEJA.rx, 0, BANDEJA.x + BANDEJA.rx, 0)
      g.addColorStop(0, '#7a5a12'); g.addColorStop(0.5, '#f6dc86'); g.addColorStop(1, '#7a5a12')
      ctx.fillStyle = g
      if (!frente) { ctx.beginPath(); ctx.ellipse(BANDEJA.x, BANDEJA.y, BANDEJA.rx, BANDEJA.ry, 0, Math.PI, Math.PI * 2); ctx.fill() }
      else {
        ctx.beginPath(); ctx.ellipse(BANDEJA.x, BANDEJA.y, BANDEJA.rx, BANDEJA.ry, 0, 0, Math.PI); ctx.lineTo(BANDEJA.x - BANDEJA.rx, BANDEJA.y); ctx.fill()
        ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(BANDEJA.x, BANDEJA.y, BANDEJA.rx, BANDEJA.ry, 0, 0, Math.PI); ctx.stroke()
      }
    }

    // short gold funnel from the door down to the tray (glass in the middle so the ball shows)
    const embudo = (frente) => {
      const arriba = puerta.y - 14, abajo = BANDEJA.y - BANDEJA.ry, a1 = BR * 1.9, a2 = BR * 1.6
      if (!frente) {
        ctx.fillStyle = 'rgba(170,210,255,.16)'
        ctx.beginPath(); ctx.moveTo(puerta.x - a1, arriba); ctx.lineTo(puerta.x + a1, arriba); ctx.lineTo(BANDEJA.x + a2, abajo); ctx.lineTo(BANDEJA.x - a2, abajo); ctx.closePath(); ctx.fill()
        return
      }
      const g = ctx.createLinearGradient(puerta.x - a1, 0, puerta.x + a1, 0)
      g.addColorStop(0, '#7a5a12'); g.addColorStop(0.5, '#f6dc86'); g.addColorStop(1, '#7a5a12')
      ctx.strokeStyle = g; ctx.lineWidth = 5; ctx.lineCap = 'round'
      ctx.beginPath(); ctx.moveTo(puerta.x - a1, arriba); ctx.lineTo(BANDEJA.x - a2, abajo); ctx.moveTo(puerta.x + a1, arriba); ctx.lineTo(BANDEJA.x + a2, abajo); ctx.stroke()
      ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(puerta.x - a1 - 6, arriba - 6, (a1 + 6) * 2, 14, 6); ctx.fill()   // collar gripping the cage
      ctx.strokeStyle = '#5a3a08'; ctx.lineWidth = 1.5; ctx.stroke()
    }

    const dibujar = ahora => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      // soft warm glow behind the cage
      const halo = ctx.createRadialGradient(CX, CY, RC * 0.5, CX, CY, RC * 1.45)
      halo.addColorStop(0, `rgba(255,215,90,${0.12 + 0.15 * potencia})`); halo.addColorStop(1, 'rgba(255,215,90,0)')
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(CX, CY, RC * 1.45, 0, Math.PI * 2); ctx.fill()

      // posts from the base up to the axle ends
      const ejeI = proyectar(-RC - 26, 0, 0), ejeD = proyectar(RC + 26, 0, 0)
      base()
      columna(ejeI)
      columna(ejeD)
      bandeja(false)
      embudo(false)

      const { atras, frente } = alambres()
      trazar(atras, 'rgba(246,220,134,.32)', 2)
      // balls inside, back to front
      const bolas = (bolasRef.current || []).filter(b => !b.sale)
        .map(b => ({ b, p: proyectar(b.x, b.y, b.z) })).sort((a, c) => a.p.z - c.p.z)
      for (const { b, p } of bolas) dibujarBola(ctx, sprites, b.n, p.x, p.y, BR * p.s, vista(...b.u), Math.max(0, -p.z / RC) * 0.45)
      trazar(frente, '#e8c86a', 3)
      // axle through the cage, hub caps, and the crank turning with the cage
      barra(ejeI, ejeD, 8, '#fff3c4', '#8a6414')
      const brazo = proyectar(RC + 40, 62 * Math.cos(giro), 62 * Math.sin(giro)), mango = proyectar(RC + 70, 62 * Math.cos(giro), 62 * Math.sin(giro))
      const codo = proyectar(RC + 40, 0, 0)
      barra(ejeD, codo, 8, '#fff3c4', '#8a6414'); barra(codo, brazo, 9, '#f6dc86', '#7a5a12'); barra(brazo, mango, 13, '#8a5a2a', '#3d2610')

      // door flash when the ball comes out
      const ks = (ahora - salidaDesde.current) / SALIDA_MS
      if (ks >= 0 && ks < 0.45) {
        const fl = Math.max(0, 1 - Math.abs(ks - 0.3) / 0.1)
        const g = ctx.createRadialGradient(puerta.x, puerta.y, 2, puerta.x, puerta.y, 60)
        g.addColorStop(0, `rgba(255,240,180,${0.85 * fl})`); g.addColorStop(1, 'rgba(255,240,180,0)')
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(puerta.x, puerta.y, 60, 0, Math.PI * 2); ctx.fill()
      }
      // the leaving ball, then the one resting in the tray
      for (const b of (bolasRef.current || []).filter(x => x.sale)) {
        const k = Math.min(1, (ahora - b.sale) / SALIDA_MS), p = trayecto(b, k)
        if (k < 0.75) {
          const gl = ctx.createRadialGradient(p.x, p.y, p.r * 0.8, p.x, p.y, p.r * 2.3)
          gl.addColorStop(0, 'rgba(255,215,90,.5)'); gl.addColorStop(1, 'rgba(255,215,90,0)')
          ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 2.3, 0, Math.PI * 2); ctx.fill()
        }
        const giroBola = k * Math.PI * 6
        ctx.save(); ctx.translate(p.x, p.y); if (p.aplasta) ctx.scale(1 + 0.18 * p.aplasta, 1 - 0.18 * p.aplasta)
        dibujarBola(ctx, sprites, b.n, 0, 0, p.r, k > 0.8 || k < 0.38 ? [0, 0.15, 1] : [Math.sin(giroBola) * 0.6, 0.1, Math.abs(Math.cos(giroBola)) * 0.8 + 0.2], 0, p.estira)
        ctx.restore()
        if (k >= 1) { b.fuera = true; enBandeja.current = b.n }
      }
      bolasRef.current = (bolasRef.current || []).filter(b => !b.fuera)
      if (enBandeja.current) dibujarBola(ctx, sprites, enBandeja.current, BANDEJA.x, BANDEJA.y - BR * 1.5, BR * 1.5, [0, 0.15, 1])
      embudo(true)
      bandeja(true)
    }

    const paso = ahora => {
      const dt = Math.min(0.033, (ahora - prev) / 1000); prev = ahora
      // anticipation: the cage speeds up and slows down gradually; it stops while the ball comes out
      const calma = ahora < calmaHasta.current
      const objetivo = calma ? 0 : girandoRef.current ? 5.2 : 0.45
      omega += (objetivo - omega) * Math.min(1, dt * (objetivo > omega ? 2.2 : 5))
      potencia = Math.min(1, Math.max(0, (omega - 0.45) / 4.75))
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
