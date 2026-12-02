// The member's phone during the draw (step 8): the last ball big, the last ones, the cards marking
// themselves and sorting by how close they are (closest first, animated), badges ("A 1 de línea"),
// and a celebration when one of the member's cards wins. Optional voice (off by default: in the hall
// the TV already sings; the phone voice is for members following from home).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CartonBingo } from './carton-bingo'
import { filas, numeroCarton, pesos, enPuntos } from '../../lib/bingo'
import { crearLocutor, clipBolilla } from '../../lib/bingo-audio'
import Confeti from './confeti'

const CLIPS_CELU = ['linea-correcta', 'bingo-correcto', ...Array.from({ length: 90 }, (_, i) => clipBolilla(i + 1))]
const VOZ_CELU = 'julieta'

// the voice on the phone: downloads only the numbers (~2 MB) the first time it is switched on
function useVozCelu(ultima, cantPremios, ultimoPremio) {
  const [estado, setEstado] = useState('off')   // off | cargando | on
  const locutor = useRef(null)
  async function alternar() {
    if (estado === 'on') { locutor.current?.silenciar(true); setEstado('off'); return }
    if (locutor.current) { locutor.current.silenciar(false); setEstado('on'); return }
    setEstado('cargando')
    try {
      const l = crearLocutor(VOZ_CELU)
      await l.preparar(null, CLIPS_CELU)
      locutor.current = l
      setEstado('on')
    } catch (err) {
      console.warn('voz celu:', err)
      setEstado('off')
    }
  }
  useEffect(() => { if (estado === 'on' && ultima) locutor.current?.decir(clipBolilla(ultima)) }, [ultima]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (estado === 'on' && cantPremios > 0) locutor.current?.decir(ultimoPremio === 'bingo' ? 'bingo-correcto' : 'linea-correcta')
  }, [cantPremios]) // eslint-disable-line react-hooks/exhaustive-deps
  return { estado, alternar }
}

const colorBola = n => `hsl(${((n - 1) / 10 | 0) * 40} 85% 55%)`

function Bola({ n, chica = false }) {
  return <span className={`cm-bola${chica ? ' cm-bola--chica' : ''}`} style={{ '--c': colorBola(n) }}><b>{n}</b></span>
}

// how many numbers each card is missing for line / bingo
function estado(grid, salio) {
  const faltanFila = filas(grid).map(r => r.filter(n => n > 0 && !salio.has(n)).length)
  return { linea: Math.min(...faltanFila), bingo: faltanFila.reduce((a, b) => a + b, 0) }
}

// FLIP: cards slide to their new place when the order changes
function useFlip(claves) {
  const refs = useRef(new Map())
  const prev = useRef(new Map())
  useLayoutEffect(() => {
    const ahora = new Map()
    for (const [k, el] of refs.current) if (el) ahora.set(k, el.getBoundingClientRect().top)
    for (const [k, top] of ahora) {
      const antes = prev.current.get(k)
      const el = refs.current.get(k)
      if (antes !== undefined && el && Math.abs(antes - top) > 2) {
        el.style.transition = 'none'
        el.style.transform = `translateY(${antes - top}px)`
        requestAnimationFrame(() => { el.style.transition = 'transform .5s cubic-bezier(.2,.8,.3,1)'; el.style.transform = '' })
      }
    }
    prev.current = ahora
  }, [claves])
  return (k) => (el) => { if (el) refs.current.set(k, el); else refs.current.delete(k) }
}

export default function CantadaMovil({ cartones, vivo, nombre }) {
  const bolillas = useMemo(() => vivo.bolillas || [], [vivo.bolillas])
  const salio = useMemo(() => new Set(bolillas), [bolillas])
  const ultima = bolillas[bolillas.length - 1]
  const lineaHecha = (vivo.ganadores || []).some(g => g.premio === 'linea')
  const terminado = vivo.status === 'finished'
  const clave = c => `${c.serie}-${c.numero}`
  const mios = new Set(cartones.map(clave))
  const misPremios = (vivo.ganadores || []).filter(g => mios.has(`${g.serie}-${g.numero}`))
  const [visto, setVisto] = useState(0)   // how many of my prizes the member already closed
  const premiosTipos = [...new Set((vivo.ganadores || []).map(g => g.premio))]
  const voz = useVozCelu(ultima, premiosTipos.length, premiosTipos[premiosTipos.length - 1])

  const ordenados = useMemo(() => cartones
    .map(c => ({ c, e: estado(c.grid, salio) }))
    // before the line: closest to a line first; after it: closest to bingo
    .sort((a, b) => (lineaHecha ? 0 : a.e.linea - b.e.linea) || a.e.bingo - b.e.bingo || a.c.numero - b.c.numero),
  [cartones, salio, lineaHecha])
  const ref = useFlip(ordenados.map(x => clave(x.c)).join(','))

  const badge = e => {
    if (e.bingo === 0) return { txt: '¡BINGO!', cls: 'oro' }
    if (!lineaHecha && e.linea === 0) return { txt: '¡LÍNEA!', cls: 'oro' }
    if (e.bingo <= 3) return { txt: `A ${e.bingo} del bingo`, cls: 'fuego' }
    if (!lineaHecha && e.linea === 1) return { txt: 'A 1 de línea', cls: 'fuego' }
    if (!lineaHecha && e.linea === 2) return { txt: 'A 2 de línea', cls: 'tibio' }
    return null
  }

  return (
    <div className="cm">
      <div className="cm-cab">
        <div className="cm-fila">
          <div className="cm-envivo"><i />{terminado ? 'TERMINÓ EL BINGO' : vivo.pausado ? 'EN PAUSA' : 'EN VIVO'}</div>
          <button type="button" className={`cm-sonido${voz.estado === 'on' ? ' on' : ''}`} onClick={voz.alternar} disabled={voz.estado === 'cargando'}>
            {voz.estado === 'cargando' ? 'Cargando voz…' : voz.estado === 'on' ? '🔊 Voz activada' : '🔇 Activar voz'}
          </button>
        </div>
        {voz.estado === 'on' && <div className="cm-aviso">Si estás en la sala, apagala: la voz ya sale en las pantallas.</div>}
        <div className="cm-actual">
          {ultima ? <Bola key={ultima} n={ultima} /> : <span className="cm-espera">Ya empieza…</span>}
          <div className="cm-actual-txt">
            <b>{ultima ? `Salió el ${ultima}` : 'Atento a la tele'}</b>
            <span>{bolillas.length} de 90 bolillas</span>
          </div>
        </div>
        {bolillas.length > 1 && (
          <div className="cm-ultimas">{bolillas.slice(-7, -1).reverse().map(n => <Bola key={n} n={n} chica />)}</div>
        )}
        {/* the two prizes always on screen; once won, who won it */}
        <div className="cm-premios">
          {['linea', 'bingo'].map(p => {
            const gs = (vivo.ganadores || []).filter(g => g.premio === p)
            const monto = p === 'linea' ? vivo.premioLinea : vivo.premioBingo
            return (
              <div key={p} className={`cm-premio${gs.length ? ' cm-premio--salio' : ''}`}>
                <small>{p === 'linea' ? 'LÍNEA' : 'BINGO'}{gs.length ? ' · SALIÓ' : ''}</small>
                <b>{pesos(monto)}</b>
                <small>en puntos</small>
                {gs.length > 0 && <span>{gs.map(g => `${g.nombre} (N° ${numeroCarton(g.numero)})`).join(' · ')}</span>}
              </div>
            )
          })}
        </div>
      </div>

      <div className="cm-cartones">
        {ordenados.map(({ c, e }, i) => {
          const b = badge(e)
          const mejor = i === 0 && !terminado && ordenados.length > 1
          const aUno = !terminado && (e.bingo === 1 || (!lineaHecha && e.linea === 1))   // one number away from a prize
          return (
            <div key={clave(c)} ref={ref(clave(c))} className={`cm-carton${mejor ? ' cm-carton--mejor' : ''}${aUno ? ' cm-carton--a1' : ''}`}>
              {mejor && <span className="cm-mejor">★ MEJOR CARTÓN</span>}
              {b && <span className={`cm-badge cm-badge--${b.cls}`}>{b.txt}</span>}
              <CartonBingo numero={c.numero} serie={c.serie} grid={c.grid} marcados={salio} verificados={ultima ? new Set([ultima]) : null} />
            </div>
          )
        })}
      </div>

      {misPremios.length > visto && (
        <div className="cm-festejo" role="alert">
          <Confeti />
          <div className="cm-festejo-caja">
            <small>{nombre ? `¡${nombre}!` : '¡Felicitaciones!'}</small>
            <b>{misPremios.some(g => g.premio === 'bingo') ? '¡GANASTE EL BINGO!' : '¡GANASTE LA LÍNEA!'}</b>
            {misPremios.map(g => <span key={`${g.premio}-${g.numero}`}>Cartón N° {numeroCarton(g.numero)} · <em>{enPuntos(g.monto)}</em></span>)}
            <p>Los puntos se suman solos a tu cuenta de Jackpoints cuando termina el bingo.</p>
            <button type="button" onClick={() => setVisto(misPremios.length)}>SEGUIR MIRANDO</button>
          </div>
        </div>
      )}
    </div>
  )
}
