// Win celebration on the phone: two confetti cannons from the bottom corners, hall colours
// (gold, wine red, cream). Each piece is a small ribbon that flips in 3D (its height follows a cosine),
// sways and slows down with air drag. One burst plus a short shower, then the canvas goes idle.
import { useEffect, useRef } from 'react'

const COLORES = ['#ffd75a', '#f0c040', '#fff1b8', '#c9a84c', '#b3122b', '#e8344e', '#ffffff']

function pieza(x, y, angulo, fuerza, escala) {
  return {
    x, y,
    vx: Math.cos(angulo) * fuerza, vy: Math.sin(angulo) * fuerza,
    w: (7 + Math.random() * 7) * escala, h: (11 + Math.random() * 9) * escala,
    giro: Math.random() * Math.PI * 2, vGiro: (Math.random() - 0.5) * 0.3,
    flip: Math.random() * Math.PI * 2, vFlip: 0.08 + Math.random() * 0.12,
    vaiven: Math.random() * Math.PI * 2,
    color: COLORES[(Math.random() * COLORES.length) | 0],
    brillo: Math.random() < 0.18,   // a few round sparkles among the ribbons
  }
}

export default function Confeti() {
  const ref = useRef(null)
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const canvas = ref.current
    const ctx = canvas.getContext('2d')
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    let W = 0, H = 0
    const medir = () => {
      W = canvas.clientWidth; H = canvas.clientHeight
      canvas.width = W * dpr; canvas.height = H * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    medir()
    const escala = Math.max(0.8, Math.min(1.3, W / 400))
    const piezas = []
    const disparo = (n) => {
      for (let i = 0; i < n; i++) {
        const izq = i % 2 === 0
        const ang = izq ? -Math.PI / 2 + 0.25 + Math.random() * 0.5 : -Math.PI / 2 - 0.25 - Math.random() * 0.5
        piezas.push(pieza(izq ? -10 : W + 10, H * 0.92, ang, (H / 52) * (0.75 + Math.random() * 0.5), escala))
      }
    }
    disparo(140)
    const inicio = performance.now()
    let ultimo = inicio, raf = 0
    const cuadro = (t) => {
      const dt = Math.min(2.5, (t - ultimo) / 16.67); ultimo = t
      // a gentle shower from the top for the first seconds
      if (t - inicio < 2600 && Math.random() < 0.5) {
        const p = pieza(Math.random() * W, -20, Math.PI / 2, 1 + Math.random() * 2, escala)
        piezas.push(p)
      }
      ctx.clearRect(0, 0, W, H)
      for (let i = piezas.length - 1; i >= 0; i--) {
        const p = piezas[i]
        p.vy += 0.16 * dt                       // gravity
        p.vx *= Math.pow(0.985, dt); p.vy *= Math.pow(0.985, dt)   // air drag
        if (p.vy > 3.2) p.vy = 3.2              // paper falls slowly
        p.vaiven += 0.05 * dt
        p.x += (p.vx + Math.sin(p.vaiven) * 0.6) * dt
        p.y += p.vy * dt
        p.giro += p.vGiro * dt; p.flip += p.vFlip * dt
        if (p.y > H + 30) { piezas.splice(i, 1); continue }
        ctx.save()
        ctx.translate(p.x, p.y); ctx.rotate(p.giro)
        ctx.fillStyle = p.color
        if (p.brillo) {
          ctx.globalAlpha = 0.6 + 0.4 * Math.abs(Math.sin(p.flip))
          ctx.beginPath(); ctx.arc(0, 0, p.w * 0.35, 0, Math.PI * 2); ctx.fill()
        } else {
          const alto = p.h * Math.cos(p.flip)  // the flip: the ribbon shows its edge, then the other side
          ctx.globalAlpha = 0.75 + 0.25 * Math.abs(Math.cos(p.flip))
          ctx.fillRect(-p.w / 2, -alto / 2, p.w, alto)
        }
        ctx.restore()
      }
      if (piezas.length) raf = requestAnimationFrame(cuadro)
    }
    raf = requestAnimationFrame(cuadro)
    window.addEventListener('resize', medir)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', medir) }
  }, [])
  return <canvas ref={ref} className="cm-confeti" aria-hidden="true" />
}
