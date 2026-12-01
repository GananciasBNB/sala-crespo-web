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
export const pesos = n => `$${Number(n || 0).toLocaleString('es-AR')}`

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
  tope_edicion: 'Llegaste al máximo de cartones comprados para esta cantada.',
  saldo: 'No te alcanzan los puntos para comprar un cartón.',
  cerrado: 'Los cartones para esta cantada ya están cerrados.',
  sin_compra: 'Por ahora los cartones no se venden con puntos.',
}
export const mensajeCompra = error => MOTIVO_COMPRA[error] || 'No se pudo comprar el cartón. Avisá en caja.'

// The bingo is not public yet: its demo doors need this key (kiosk ?demo=1&bingo=KEY, phone /mis-cartones/demo-KEY)
export const BINGO_DEMO_KEY = 'x7k2'
