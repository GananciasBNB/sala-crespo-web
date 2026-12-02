// Live draw feed for the member's phone (step 8).
// - useVivoReal: polls GET /api/bingo/live. Idle (20 s) until 15 min before the draw; 0.8 s while the
//   member's edition is being sung; stops while the tab is hidden and catches up when it comes back.
//   The server releases each ball when it lands on the TV (3.3 s) and each prize when the TV announces it.
// - useVivoDemo: the whole draw in the browser with the member's sample cards (demo link only); it is
//   set up so the first card makes the line, to show the celebration.
import { useEffect, useState } from 'react'
import { bingoVivo } from '../api/client'
import { evaluarCartones, generarCartonDemo, filas, repartoPremio } from './bingo'

export function useVivoReal({ edicionId, drawAt, habilitado }) {
  const [vivo, setVivo] = useState(null)
  useEffect(() => {
    if (!habilitado || !edicionId) return
    let parado = false, v = null, timer = null, enVivo = false
    const tick = async () => {
      clearTimeout(timer)
      let espera = 20000
      const cerca = Date.now() > new Date(drawAt).getTime() - 15 * 60000
      if (!document.hidden && cerca) {
        try {
          const r = await bingoVivo(v)
          if ('activo' in r) {
            if (r.activo && Number(r.edicionId) === Number(edicionId)) { v = r.v; enVivo = r.status !== 'finished'; setVivo(r) }
            else { v = null; enVivo = false; setVivo(null) }
          }
          espera = enVivo ? 800 : 20000   // 0.8 s: in sync with the hall TV (unchanged answers are a few bytes)
        } catch (err) {
          console.warn('bingo en vivo:', err)
          espera = 5000
        }
      }
      if (!parado) timer = setTimeout(tick, espera)
    }
    const alVolver = () => { if (!document.hidden) tick() }
    tick()
    document.addEventListener('visibilitychange', alVolver)
    return () => { parado = true; clearTimeout(timer); document.removeEventListener('visibilitychange', alVolver) }
  }, [edicionId, drawAt, habilitado])
  return vivo
}

const NOMBRES = ['Carlos R.', 'Ana L.', 'Jorge P.', 'Silvia M.', 'Raúl B.', 'Norma C.', 'Hugo D.', 'Graciela F.', 'Oscar V.']

export function useVivoDemo({ cartones, nombre, encendido, segundos = 2.5, premioLinea = 50000, premioBingo = 200000 }) {
  const [vivo, setVivo] = useState(null)
  useEffect(() => {
    if (!encendido || !cartones.length) return
    // the member's cards plus other players
    const otros = Array.from({ length: 150 }, (_, i) => ({ serie: 1, numero: 2000 + i, grid: generarCartonDemo(), nombre: NOMBRES[i % NOMBRES.length] }))
    const mios = cartones.map(c => ({ ...c, nombre }))
    // ball order: random, but the first card's top row comes out by ball 16
    const fila = filas(mios[0].grid)[0].filter(n => n > 0)
    const resto = Array.from({ length: 90 }, (_, i) => i + 1).filter(n => !fila.includes(n))
    for (let i = resto.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [resto[i], resto[j]] = [resto[j], resto[i]] }
    const secuencia = [...resto]
    ;[3, 6, 9, 12, 15].forEach((pos, k) => secuencia.splice(pos, 0, fila[k]))
    const ev = evaluarCartones([...mios, ...otros], secuencia)
    const gan = (lista, premio, monto) => lista.map(g => ({ premio, nombre: g.nombre, serie: g.serie, numero: g.numero, monto: repartoPremio(monto, lista.length, 'split') }))
    let k = 0, pausaHasta = 0, timer = null
    const paso = () => {
      if (Date.now() < pausaHasta) { timer = setTimeout(paso, 500); return }
      k++
      const ganadores = [
        ...(k > ev.primeraLinea ? gan(ev.linea, 'linea', premioLinea) : []),
        ...(k > ev.primerBingo ? gan(ev.bingo, 'bingo', premioBingo) : []),
      ]
      const fin = k > ev.primerBingo
      setVivo({ activo: true, demo: true, status: fin ? 'finished' : 'running', pausado: false, bolillas: secuencia.slice(0, k), ganadores, premioLinea, premioBingo })
      if (k === ev.primeraLinea + 1) pausaHasta = Date.now() + 8000   // the hall checks the line
      if (!fin) timer = setTimeout(paso, segundos * 1000)
    }
    setVivo({ activo: true, demo: true, status: 'running', bolillas: [], ganadores: [], premioLinea, premioBingo })
    timer = setTimeout(paso, 1500)
    return () => clearTimeout(timer)
  }, [encendido]) // eslint-disable-line react-hooks/exhaustive-deps
  return vivo
}
