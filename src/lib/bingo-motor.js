// Draw engines for the hall TV (/cantada-tv). Both expose the same calls and return the same state
// shape as GET /api/admin/bingo/draw/:id/state, so the TV doesn't care which one it drives:
// - motorReal: the server engine (prode-mundial/bingo-cantada.js) with the admin token.
// - motorDemo: everything in the browser with sample cards (demo with key, nothing is saved).
import { generarCartonDemo, evaluarCartones, aUno, repartoPremio } from './bingo'
import { adminBingoDraw } from '../api/client'

const REVELA_MS = 2500
const NOMBRES = ['Marta G.', 'Carlos R.', 'Ana L.', 'Jorge P.', 'Silvia M.', 'Raúl B.', 'Norma C.', 'Hugo D.', 'Graciela F.', 'Oscar V.', 'Liliana S.', 'Miguel T.', 'Beatriz A.', 'Rubén N.', 'Susana O.']

export function motorReal(token, drawId) {
  const llamar = (accion, body) => adminBingoDraw(token, drawId, accion, body)
  return {
    real: true,
    estado: () => llamar('state'),
    empezar: () => llamar('start'),
    avanzar: expect => llamar('advance', { expect }),
    reanudar: () => llamar('resume'),
    pausa: pausado => llamar(pausado ? 'pause' : 'unpause'),
  }
}

export function motorDemo({ cartones = 600, segundos = 12, premioLinea = 50000, premioBingo = 200000 } = {}) {
  const cards = Array.from({ length: cartones }, (_, i) => ({ id: i + 1, serie: 1, numero: i + 1, nombre: NOMBRES[i % NOMBRES.length], grid: generarCartonDemo() }))
  const secuencia = Array.from({ length: 90 }, (_, i) => i + 1)
  for (let i = 89; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [secuencia[i], secuencia[j]] = [secuencia[j], secuencia[i]] }
  const ev = evaluarCartones(cards, secuencia)
  const d = { status: 'committed', pausado: false, llamadas: 0, lineaEn: null, bingoEn: null }
  let ultimaBolilla = 0
  // a quick demo (seg=3) spins shorter so the whole draw can be watched in a few minutes
  const revela = Math.min(REVELA_MS, segundos * 400)
  const gap = Math.min(1500, segundos * 300)

  const ganadores = () => {
    const out = []
    if (d.lineaEn !== null) ev.linea.forEach(g => out.push({ premio: 'linea', nombre: g.nombre, serie: g.serie, numero: g.numero, grid: g.grid, fila: g.fila, monto: repartoPremio(premioLinea, ev.linea.length, 'split'), presente: false }))
    if (d.bingoEn !== null) ev.bingo.forEach(g => out.push({ premio: 'bingo', nombre: g.nombre, serie: g.serie, numero: g.numero, grid: g.grid, fila: null, monto: repartoPremio(premioBingo, ev.bingo.length, 'split'), presente: false }))
    return out
  }
  const estado = () => {
    const bolillas = secuencia.slice(0, d.llamadas)
    const cerca = aUno(cards, bolillas)
    return Promise.resolve({
      draw: { id: 0, status: d.status, pausado: d.pausado, bolillas, llamadas: d.llamadas, lineaEn: d.lineaEn, bingoEn: d.bingoEn,
        a1Linea: d.lineaEn === null ? cerca.linea : null, a1Bingo: cerca.bingo,
        commitHash: 'demo · en la cantada real acá va la huella SHA-256 del orden de las bolillas', cartones, socios: cartones, segundos },
      edicion: { id: 0, titulo: 'Bingo Jackpoints', premioLinea, premioBingo, sim: true, empate: 'split' },
      ganadores: ganadores(),
    })
  }
  return {
    real: false,
    estado,
    empezar: () => { if (d.status === 'committed') d.status = 'running'; return estado() },
    avanzar: async expect => {
      if (d.status !== 'running' || d.pausado || expect !== d.llamadas || Date.now() - ultimaBolilla < gap) return { ...(await estado()), repetido: true }
      ultimaBolilla = Date.now()
      const k = d.llamadas
      d.llamadas++
      if (d.lineaEn === null && k >= ev.primeraLinea) { d.lineaEn = ev.primeraLinea; d.status = 'paused_line' }
      if (d.bingoEn === null && k >= ev.primerBingo) { d.bingoEn = ev.primerBingo; if (d.status === 'running') d.status = 'paused_bingo' }
      return { ...(await estado()), revealInMs: revela }
    },
    reanudar: () => {
      if (d.status === 'paused_line') d.status = d.bingoEn !== null ? 'paused_bingo' : 'running'
      else if (d.status === 'paused_bingo') d.status = 'finished'
      return estado()
    },
    pausa: pausado => { d.pausado = !!pausado; return estado() },
  }
}
