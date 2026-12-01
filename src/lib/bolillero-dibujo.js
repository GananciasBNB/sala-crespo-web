// Ball drawing shared by every bingo machine design (components/bingo/bolillero*.jsx), so all of
// them use exactly the same balls: colour by tens, shaded sphere, number that turns with the ball.

export const tono = n => ((n - 1) / 10 | 0) * 40

// one shaded sphere per colour, drawn once and reused (drawImage is much cheaper than gradients per ball)
export function spritesBolas() {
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

// ball n at screen (sx, sy), radius r; u = direction of its number (z toward the camera);
// oscuro 0..1 darkens balls at the back; estira 0..1 stretches it vertically while falling fast
export function dibujarBola(ctx, sprites, n, sx, sy, r, u, oscuro = 0, estira = 0) {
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
  if (oscuro > 0) {
    ctx.fillStyle = `rgba(6,14,32,${oscuro})`
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill()
  }
  ctx.restore()
}

// rotates a ball's number direction u as it rolls with velocity (vx, vy, vz)
export function girarNumero(b, dt, radio) {
  const v = Math.hypot(b.vx, b.vy, b.vz || 0)
  if (v < 1) return
  const ang = (v * dt) / radio
  let ax = -(b.vz || 0) + b.vy * 0.3, ay = b.vx * 0.2, az = b.vx - b.vy * 0.3
  const m = Math.hypot(ax, ay, az) || 1; ax /= m; ay /= m; az /= m
  const [ux, uy, uz] = b.u, c = Math.cos(ang), s = Math.sin(ang), d = ax * ux + ay * uy + az * uz
  b.u = [ux * c + (ay * uz - az * uy) * s + ax * d * (1 - c), uy * c + (az * ux - ax * uz) * s + ay * d * (1 - c), uz * c + (ax * uy - ay * ux) * s + az * d * (1 - c)]
}
