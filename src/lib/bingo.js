// Bingo Jackpoints helpers shared by the kiosk, the phone page and the hall TV.
// The server is the source of truth for real cards; generarCartonDemo only feeds /kiosk?demo=1&bingo=1.

// Argentine 90-ball card: 3 rows x 9 columns (row-major, 0 = blank), 5 numbers per row, every column used.
const rangoColumna = c => (c === 0 ? [1, 9] : c === 8 ? [80, 90] : [c * 10, c * 10 + 9])

function elegir(n, k) {   // k distinct ints from [0, n)
  const pool = [...Array(n).keys()]
  for (let i = 0; i < k; i++) { const j = i + Math.floor(Math.random() * (n - i)); [pool[i], pool[j]] = [pool[j], pool[i]] }
  return pool.slice(0, k)
}

export function generarCartonDemo() {
  let mask
  for (;;) {
    mask = [0, 1, 2].map(() => new Set(elegir(9, 5)))
    if ([...Array(9).keys()].every(c => mask.some(r => r.has(c)))) break
  }
  const grid = new Array(27).fill(0)
  for (let c = 0; c < 9; c++) {
    const filas = [0, 1, 2].filter(r => mask[r].has(c))
    const [lo, hi] = rangoColumna(c)
    const nums = elegir(hi - lo + 1, filas.length).map(x => x + lo).sort((a, b) => a - b)
    filas.forEach((r, i) => { grid[r * 9 + c] = nums[i] })
  }
  return grid
}

export const filas = grid => [0, 1, 2].map(r => grid.slice(r * 9, r * 9 + 9))
export const numeroCarton = n => String(n).padStart(4, '0')
export const pesos = n => '$' + Number(n || 0).toLocaleString('es-AR')
// bingo prizes are paid in points (1 point = $1) and always said like this
export const enPuntos = n => `${pesos(n)} en puntos`

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
// "jueves 28/1 a las 21:00" in Argentina time, whatever the device clock zone
export function fechaCantada(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const ar = new Date(d.getTime() - 3 * 3600000)
  const hh = String(ar.getUTCHours()).padStart(2, '0'), mm = String(ar.getUTCMinutes()).padStart(2, '0')
  return { dia: `${DIAS[ar.getUTCDay()]} ${ar.getUTCDate()}/${ar.getUTCMonth() + 1}`, hora: `${hh}:${mm}` }
}

// "sábado 21/11" from a sala day 'YYYY-MM-DD'
export function diaCarton(ymd) {
  const s = String(ymd || '').slice(0, 10)
  const d = new Date(`${s}T12:00:00Z`)
  if (Number.isNaN(d.getTime())) return ''
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`
}

// Why a points purchase was refused (server error codes)
const MOTIVO_COMPRA = {
  tope_dia: 'Ya compraste los cartones de hoy. Mañana podés comprar más.',
  tope_edicion: 'Llegaste al máximo de cartones comprados para este bingo.',
  saldo: 'No te alcanzan los puntos para comprar un cartón.',
  cerrado: 'Los cartones para este bingo ya están cerrados.',
  sin_compra: 'Por ahora los cartones no se venden con puntos.',
}
export const mensajeCompra = error => MOTIVO_COMPRA[error] || 'No se pudo comprar el cartón. Avisá en caja.'

// The bingo is not public yet: its demo doors need this key (kiosk ?demo=1&bingo=KEY, phone /mis-cartones/demo-KEY)
export const BINGO_DEMO_KEY = 'x7k2'

// ─── Draw helpers (mirror of prode-mundial/bingo-cantada.js, used by the demo engine) ───
// Given the ball order, each card's line ball (first full row) and bingo ball (all 15) are fixed.
export function evaluarCartones(cartones, secuencia) {
  const pos = new Array(91)
  secuencia.forEach((b, i) => { pos[b] = i })
  let primeraLinea = 99, primerBingo = 99, linea = [], bingo = []
  for (const c of cartones) {
    const fs = filas(c.grid).map(r => Math.max(...r.filter(n => n > 0).map(n => pos[n])))
    const l = Math.min(...fs), b = Math.max(...fs)
    const g = { ...c, fila: fs.indexOf(l) }
    if (l < primeraLinea) { primeraLinea = l; linea = [g] } else if (l === primeraLinea) linea.push(g)
    if (b < primerBingo) { primerBingo = b; bingo = [c] } else if (b === primerBingo) bingo.push(c)
  }
  return { primeraLinea, primerBingo, linea, bingo }
}

// Cards one number away from a line / from bingo
export function aUno(cartones, llamadas) {
  const sale = new Set(llamadas)
  let linea = 0, bingo = 0
  for (const c of cartones) {
    const faltan = filas(c.grid).map(r => r.filter(n => n > 0 && !sale.has(n)).length)
    if (Math.min(...faltan) === 1) linea++
    if (faltan.reduce((a, b) => a + b, 0) === 1) bingo++
  }
  return { linea, bingo }
}

export const repartoPremio = (premio, k, modo) => (modo === 'full_each' ? premio : Math.floor(premio / k / 100) * 100)

// How the caller reads a ball (hall style, Pacha 1/12/2026): 60s and 70s also digit by digit
export const seRepiteEnDigitos = n => n >= 60 && n <= 79

// Demo only: the kiosk demo QR carries the sample cards to the phone demo inside the link.
// Per card 18 bytes: number (2), source (1: 1 = points), the 15 numbers row by row. base64url.
export function codificarCartonesDemo(cartones) {
  const bytes = []
  for (const c of cartones.slice(0, 30)) {
    bytes.push((c.numero >> 8) & 255, c.numero & 255, c.fuente === 'puntos' ? 1 : 0)
    for (const n of c.grid) if (n > 0) bytes.push(n)
  }
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export function decodificarCartonesDemo(txt) {
  try {
    const bin = atob(String(txt).replace(/-/g, '+').replace(/_/g, '/'))
    const b = [...bin].map(ch => ch.charCodeAt(0))
    const out = []
    for (let i = 0; i + 18 <= b.length; i += 18) {
      const grid = new Array(27).fill(0)
      const nums = b.slice(i + 3, i + 18)
      if (nums.some(n => n < 1 || n > 90)) return []
      nums.forEach((n, k) => { grid[Math.floor(k / 5) * 9 + Math.min(8, Math.floor(n / 10))] = n })
      out.push({ numero: (b[i] << 8) | b[i + 1], serie: 1, grid, fuente: b[i + 2] === 1 ? 'puntos' : 'visita' })
    }
    return out
  } catch (err) {
    console.warn('cartones demo inválidos:', err)
    return []
  }
}
