// /cantada-tv — the bingo draw on the hall TV (steps 6-7 of bingo-plan-arquitectura.md).
// The caller's voice (Julieta / Tomi / Uriel) is chosen on the start screen and loaded on the start tap.
// - ?draw=ID: conducts a real draw or a rehearsal with the admin session of this PC (/club-admin).
// - ?demo=KEY: the whole draw runs in the browser with sample cards (nothing real, nothing saved);
//   optional &cartones=600&seg=12.
// The screen is a fixed 1920x1080 stage scaled to the TV, so it looks the same on any screen.
// Keys: Space = pause / resume · + / - = seconds per ball · V = next voice (also on screen, bottom left).
// ?voz=tomi preselects a voice.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motorDemo, motorReal } from '../lib/bingo-motor'
import { BINGO_DEMO_KEY, pesos, numeroCarton, filas } from '../lib/bingo'
import { CartonBingo } from '../components/bingo/carton-bingo'
import BolilleroJaula from '../components/bingo/bolillero-jaula'   // Pacha's pick (1/12/2026)
import PropuestasBolillero from '../components/bingo/propuestas-bolillero'
import { crearLocutor, crearEfectos, VOCES_CANTADA, vozDisponible, clipBolilla, clipsCarton } from '../lib/bingo-audio'
import './BingoTV.css'

const PARAMS = new URLSearchParams(window.location.search)
const DEMO = PARAMS.get('demo') === BINGO_DEMO_KEY
const DRAW_ID = Number(PARAMS.get('draw')) || null
const PROPUESTAS = DEMO && PARAMS.has('propuestas')   // compare machine designs side by side
// Display font for titles and labels (numbers keep Oswald). Options to compare with ?fuente=a..f
// a-c were too thin for Pacha; d-f are heavy display fonts
const FUENTES = { a: 'Cinzel+Decorative:wght@700;900', b: 'Bungee', c: 'Righteous', d: 'Lilita+One', e: 'Titan+One', f: 'Luckiest+Guy' }
const FUENTE = FUENTES[PARAMS.get('fuente')] ? PARAMS.get('fuente') : 'd'
// Look: 'cartel' = hall show (wine red, gold, marquee sign, bulb board); 'azul' = the first version
const LOOK = PARAMS.get('look') === 'azul' ? 'azul' : 'cartel'

// marquee bulbs around a sign (chasing lights)
function Bombitas({ n = 34 }) {
  // spread along the border: 40% top, 10% right, 40% bottom, 10% left
  const pos = i => {
    const t = i / n
    if (t < 0.4) return [t / 0.4, 0]
    if (t < 0.5) return [1, (t - 0.4) / 0.1]
    if (t < 0.9) return [1 - (t - 0.5) / 0.4, 1]
    return [0, 1 - (t - 0.9) / 0.1]
  }
  return (
    <div className="btv-bombitas" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => { const [x, y] = pos(i); return <i key={i} style={{ left: `${x * 100}%`, top: `${y * 100}%`, animationDelay: `${(i % 3) * -0.3}s` }} /> })}
    </div>
  )
}
if (typeof document !== 'undefined' && !document.getElementById('btv-fuentes')) {
  const l = document.createElement('link')
  l.id = 'btv-fuentes'; l.rel = 'stylesheet'
  l.href = `https://fonts.googleapis.com/css2?family=${Object.values(FUENTES).join('&family=')}&display=swap`
  document.head.appendChild(l)
}
const REVELA_MS = 2500
const SALIDA_MS = 1100   // the ball sinks and drops down the tube (components/bingo/bolillero.jsx): then it is called out
const dormir = ms => new Promise(r => setTimeout(r, ms))
const leerToken = () => { try { return localStorage.getItem('sc_admin_token') } catch { return null } }

// Fixed 1920x1080 stage scaled to whatever screen it is on
function useEscala() {
  const [k, setK] = useState(1)
  useEffect(() => {
    const fit = () => setK(Math.min(window.innerWidth / 1920, window.innerHeight / 1080))
    fit(); window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])
  return k
}

function Bolilla({ n, chica = false }) {
  const bola = <div className={`btv-bola${chica ? ' btv-bola--chica' : ''}`} style={{ '--h': `${((n - 1) / 10 | 0) * 40}` }}><b>{n}</b></div>
  if (chica) return bola
  // the drawn ball: lands from the tube (squash), a halo of light turns behind it and sparks burst out
  return (
    <div className="btv-bola-escena">
      <div className="btv-rayos" />
      {Array.from({ length: 12 }, (_, i) => <i key={i} className="btv-chispa" style={{ '--a': `${i * 30 + (i % 2) * 12}deg`, '--d': `${110 + (i % 3) * 40}px` }} />)}
      {bola}
    </div>
  )
}

function Tablero({ bolillas }) {
  const salio = new Set(bolillas)
  const ultima = bolillas[bolillas.length - 1]
  return (
    <div className="btv-tablero">
      {Array.from({ length: 90 }, (_, i) => i + 1).map(n => (
        <span key={n} className={`${salio.has(n) ? 'on' : ''}${n === ultima ? ' ultima' : ''}`}>{n}</span>
      ))}
    </div>
  )
}

// Prize sequence: "Se ha cantado línea" -> the winning cards are checked number by number -> "Línea correcta"
function SecuenciaPremio({ premio, ganadores, bolillas, onSeguir, locutor }) {
  const [fase, setFase] = useState('canto')   // canto | verifica | ok
  const [tics, setTics] = useState(0)
  const esLinea = premio === 'linea'
  const mostrar = ganadores.slice(0, 4)
  const aVerificar = g => (esLinea ? filas(g.grid)[g.fila].filter(n => n > 0) : g.grid.filter(n => n > 0))
  const total = esLinea ? 5 : 15
  useEffect(() => {
    let vivo = true
    ;(async () => {
      await Promise.all([dormir(2800), locutor?.decir(esLinea ? 'linea' : 'bingo')]); if (!vivo) return
      setFase('verifica')
      locutor?.decir('verificamos')
      for (let i = 1; i <= total; i++) { await dormir(esLinea ? 600 : 300); if (!vivo) return; setTics(i) }
      await dormir(700); if (!vivo) return
      setFase('ok')
      const quien = ganadores.length === 1 ? clipsCarton(ganadores[0].serie, ganadores[0].numero) : [ganadores.length === 2 ? 'empate-2' : 'empate-varios']
      await Promise.all([dormir(esLinea ? 9000 : 12000), locutor?.decir([esLinea ? 'linea-correcta' : 'bingo-correcto', ...quien, ...(esLinea ? [] : ['felicitaciones'])])]); if (!vivo) return
      onSeguir()
    })()
    return () => { vivo = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const salio = new Set(bolillas)
  const nombre = esLinea ? 'LÍNEA' : 'BINGO'
  return (
    <div className={`btv-premio btv-premio--${premio}`}>
      {fase === 'canto'
        ? <div className="btv-premio-canto">Se ha cantado<div className="btv-cartel btv-cartel--premio"><Bombitas n={44} /><b>{nombre}</b></div></div>
        : <>
            <div className="btv-premio-tit">{fase === 'ok' ? `${nombre} CORRECTO`.replace('LÍNEA CORRECTO', 'LÍNEA CORRECTA') : 'Verificamos el cartón'}</div>
            <div className={`btv-premio-cartones btv-premio-cartones--${mostrar.length}`}>
              {mostrar.map(g => {
                const nums = aVerificar(g)
                return (
                  <div key={`${g.serie}-${g.numero}`} className="btv-premio-carton">
                    <CartonBingo numero={g.numero} serie={g.serie} grid={g.grid} grande={mostrar.length === 1}
                      marcados={salio} verificados={new Set(nums.slice(0, tics))} fila={esLinea ? g.fila : null} titulo={fase === 'ok' ? g.nombre : null} />
                  </div>
                )
              })}
            </div>
            {fase === 'ok' && (
              <div className="btv-premio-ok">
                {ganadores.length === 1
                  ? <><b>{ganadores[0].nombre}</b> · Serie {ganadores[0].serie} · Cartón N° {numeroCarton(ganadores[0].numero)} · <em>{pesos(ganadores[0].monto)}</em></>
                  : <><b>Empate: {ganadores.length} cartones</b> · {pesos(ganadores[0].monto)} cada uno{ganadores.length > 4 ? ` · y ${ganadores.length - 4} más` : ''}</>}
                {esLinea && <div className="btv-premio-sigue">Continuamos a bingo</div>}
              </div>
            )}
          </>}
      {fase === 'ok' && <button type="button" className="btv-boton btv-boton--seguir" onClick={onSeguir}>{esLinea ? 'SEGUIR ›' : 'TERMINAR ›'}</button>}
    </div>
  )
}

function Final({ st }) {
  const linea = st.ganadores.filter(g => g.premio === 'linea')
  const bingo = st.ganadores.filter(g => g.premio === 'bingo')
  const fila = (g, i) => <li key={i}><b>{g.nombre}</b><span>Serie {g.serie} · Cartón N° {numeroCarton(g.numero)}</span><em>{pesos(g.monto)}</em></li>
  return (
    <div className="btv-final">
      <img src="/jackpoints/logo.webp" alt="Jackpoints" />
      <h1>¡Gracias por jugar!</h1>
      <div className="btv-final-cols">
        <section><h2>Línea</h2><ul>{linea.map(fila)}</ul></section>
        <section><h2>Bingo</h2><ul>{bingo.map(fila)}</ul></section>
      </div>
      <p className="btv-final-hash">{st.draw.llamadas} bolillas cantadas · huella del orden de las bolillas: <code>{st.draw.commitHash}</code></p>
    </div>
  )
}

export default function BingoTV() {
  const escala = useEscala()
  const token = useMemo(leerToken, [])
  const motor = useMemo(() => {
    if (DEMO) return motorDemo({ cartones: Math.max(6, Math.min(4000, Number(PARAMS.get('cartones')) || 600)), segundos: Math.max(3, Math.min(30, Number(PARAMS.get('seg')) || 12)) })
    if (DRAW_ID && token) return motorReal(token, DRAW_ID)
    return null
  }, [token])
  const [st, setSt] = useState(null)
  const [error, setError] = useState('')
  const [corriendo, setCorriendo] = useState(false)   // the conductor started (or resumed) the draw on this screen
  const [girando, setGirando] = useState(false)
  const [segundos, setSegundos] = useState(null)
  const [revela, setRevela] = useState(REVELA_MS)   // spin time the engine asked for on the last ball
  const ocupado = useRef(false)
  const [voz, setVoz] = useState(() => { try { return PARAMS.get('voz') || localStorage.getItem('bingo_voz') || 'julieta' } catch { return 'julieta' } })
  const [hayVoz, setHayVoz] = useState({})   // voice id -> pack available
  const [cargaVoz, setCargaVoz] = useState(null)   // 0..1 while the voice downloads
  const locutor = useRef(null)
  const efectos = useRef(null)
  const [arrancando, setArrancando] = useState(false)   // start tapped: the button locks at once
  const [presentando, setPresentando] = useState(false) // intro being said: the first ball waits
  const dicho = useRef({ cerca: false, fin: false })

  useEffect(() => {
    VOCES_CANTADA.forEach(v => vozDisponible(v.id).then(ok => setHayVoz(h => ({ ...h, [v.id]: ok }))))
  }, [])
  function elegirVoz(id) {
    setVoz(id)
    try { localStorage.setItem('bingo_voz', id) } catch (err) { console.warn('voz:', err) }
  }
  // switch voice in the middle of the draw: the new pack loads while the current voice keeps calling
  async function cambiarVoz(id) {
    if (id === voz || !hayVoz[id]) return
    elegirVoz(id)
    const l = crearLocutor(id)
    try { await l.preparar(); locutor.current = l } catch (err) { console.error('voz:', err); setError('No se pudo cargar esa voz.') }
  }

  useEffect(() => {
    if (!motor) return
    motor.estado().then(r => { setSt(r); setSegundos(s => s ?? r.draw.segundos) }).catch(err => setError(err.message || 'No se pudo cargar la cantada.'))
  }, [motor])

  // one ball per cycle: wait the cadence, ask for the next ball, spin until it can be shown
  useEffect(() => {
    if (!st || !corriendo || girando || presentando) return
    const d = st.draw
    if (d.status !== 'running' || d.pausado) return
    const espera = d.llamadas === 0 ? 1500 : Math.max(500, (segundos || 12) * 1000 - revela)
    const t = setTimeout(async () => {
      if (ocupado.current) return
      ocupado.current = true
      setGirando(true)
      efectos.current?.efecto('gira', 0.8)
      try {
        const r = await motor.avanzar(d.llamadas)
        if (!r.repetido) { setRevela(r.revealInMs || REVELA_MS); await dormir(r.revealInMs || REVELA_MS) }
        else await dormir(800)
        setSt(r); setError('')
        if (!r.repetido && r.draw.bolillas.length) {
          const n = r.draw.bolillas[r.draw.bolillas.length - 1]
          const aviso = !dicho.current.cerca && r.draw.a1Bingo > 0 && r.draw.status === 'running'
          if (aviso) dicho.current.cerca = true
          efectos.current?.efecto('sale')
          setTimeout(() => locutor.current?.decir(aviso ? [clipBolilla(n), 'ultimas-bolillas'] : clipBolilla(n)), SALIDA_MS)
        }
      } catch (err) {
        console.error('cantada avanzar:', err)
        setError('Se cortó la conexión: reintentando…')
        await dormir(3000)
      } finally { ocupado.current = false; setGirando(false) }
    }, espera)
    return () => clearTimeout(t)
  }, [st, corriendo, girando, segundos, motor, revela, presentando])

  const accion = useCallback(async fn => {
    try { setSt(await fn()); setError('') } catch (err) { console.error('cantada:', err); setError(err.message || 'No se pudo completar la acción.') }
  }, [])

  useEffect(() => {
    const tecla = e => {
      if (!st || !corriendo) return
      if (e.code === 'Space') { e.preventDefault(); locutor.current?.decir(st.draw.pausado ? 'reanudamos' : 'pausa'); accion(() => motor.pausa(!st.draw.pausado)) }
      if (e.key === '+') setSegundos(s => Math.min(30, (s || 12) + 1))
      if (e.key === '-') setSegundos(s => Math.max(6, (s || 12) - 1))
      if (e.key === 'v' || e.key === 'V') {
        const ok = VOCES_CANTADA.filter(v => hayVoz[v.id])
        const i = ok.findIndex(v => v.id === voz)
        if (ok.length > 1) cambiarVoz(ok[(i + 1) % ok.length].id)
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [st, corriendo, motor, accion, voz, hayVoz]) // eslint-disable-line react-hooks/exhaustive-deps

  // One tap is enough: the button locks at once, the voice loads (with its %), the draw screen shows
  // and the intro is said there while the first ball waits. (Before, the intro played on the start
  // screen with no feedback and people tapped again, restarting it.)
  async function arrancar() {
    if (arrancando) return
    setArrancando(true)
    document.documentElement.requestFullscreen?.().catch(err => console.warn('pantalla completa:', err))
    // this tap unlocks audio in the browser; the whole voice pack loads now so every ball sounds on time
    const e = crearEfectos()
    e.preparar().then(() => { efectos.current = e; e.ambiente(true) }).catch(err => console.warn('efectos:', err))
    if (hayVoz[voz]) {
      setCargaVoz(0)
      const l = crearLocutor(voz)
      try { await l.preparar(p => setCargaVoz(p)); locutor.current = l } catch (err) { console.error('voz:', err); setError('No se pudo cargar la voz: la cantada sigue sin audio.') }
      setCargaVoz(null)
    }
    const nueva = st.draw.status === 'committed'
    if (nueva) await accion(() => motor.empezar())
    setCorriendo(true)
    if (nueva) {
      setPresentando(true)
      await Promise.all([locutor.current?.decir(['intro', 'cartones-cerrados', 'comenzamos']), dormir(2500)])
      setPresentando(false)
    }
  }
  // the goodbye, once, when the draw ends on this screen
  useEffect(() => {
    if (corriendo && st?.draw.status === 'finished' && !dicho.current.fin) { dicho.current.fin = true; efectos.current?.ambiente(false); locutor.current?.decir('outro') }
  }, [corriendo, st])

  if (PROPUESTAS) {
    return (
      <div className={`btv btv--fuente-${FUENTE} btv--${LOOK}`}>
        <div className="btv-escenario" style={{ transform: `translate(-50%, -50%) scale(${escala})` }}><PropuestasBolillero /></div>
      </div>
    )
  }
  if (!motor) {
    return (
      <div className="btv-aviso">
        <h1>Cantada</h1>
        <p>{DRAW_ID ? 'Para conducir la cantada, entrá primero a /club-admin en esta compu con tu usuario.' : 'Falta indicar qué cantada abrir.'}</p>
      </div>
    )
  }

  const d = st?.draw
  const ultima = d?.bolillas[d.bolillas.length - 1]
  const premioActual = d?.status === 'paused_line' ? 'linea' : d?.status === 'paused_bingo' ? 'bingo' : null
  return (
    <div className={`btv btv--fuente-${FUENTE} btv--${LOOK}`}>
      <div className="btv-escenario" style={{ transform: `translate(-50%, -50%) scale(${escala})` }}>
        {!st ? <div className="btv-cargando">{error || 'Cargando la cantada…'}</div> : !corriendo || d.status === 'committed' ? (
          d.status === 'finished' ? <Final st={st} /> : (
            <div className="btv-inicio">
              {DEMO && <div className="btv-demo">DEMO · datos de ejemplo</div>}
              {st.edicion.sim && !DEMO && <div className="btv-demo">ENSAYO · nombres ficticios</div>}
              <img src="/jackpoints/logo.webp" alt="Jackpoints" />
              <h1>{st.edicion.titulo}</h1>
              <div className="btv-inicio-datos">
                <span><b>{d.cartones.toLocaleString('es-AR')}</b> cartones en juego</span>
                <span>Línea <b>{pesos(st.edicion.premioLinea)}</b></span>
                <span>Bingo <b>{pesos(st.edicion.premioBingo)}</b></span>
              </div>
              <div className="btv-voces">
                <span>Voz</span>
                {VOCES_CANTADA.map(v => (
                  <button key={v.id} type="button" className={`btv-voz${voz === v.id ? ' on' : ''}`} disabled={!hayVoz[v.id]} onClick={() => elegirVoz(v.id)}>
                    {v.nombre}{hayVoz[v.id] === false ? ' (pendiente)' : ''}
                  </button>
                ))}
              </div>
              {arrancando
                ? <div className="btv-carga">{cargaVoz !== null ? `Cargando la voz… ${Math.round(cargaVoz * 100)}%` : 'Arrancando…'}</div>
                : <button type="button" className="btv-boton" onClick={arrancar}>{d.status === 'committed' ? 'EMPEZAR LA CANTADA' : 'CONTINUAR LA CANTADA'}</button>}
              <p className="btv-inicio-ayuda">Se pone en pantalla completa · Espacio: pausa · + / −: segundos por bolilla</p>
              {error && <p className="btv-error">{error}</p>}
            </div>
          )
        ) : d.status === 'finished' ? <Final st={st} /> : (
          <div className="btv-juego">
            <header className="btv-cab">
              <img src="/jackpoints/logo.webp" alt="" />
              <div className="btv-cartel"><Bombitas /><div className="btv-cab-tit">{st.edicion.titulo}{DEMO ? ' · DEMO' : st.edicion.sim ? ' · ENSAYO' : ''}</div></div>
              <div className="btv-cab-premios">
                <span className={`btv-cartelito${d.lineaEn !== null ? ' hecho' : ''}`}>LÍNEA <b>{pesos(st.edicion.premioLinea)}</b></span>
                <span className="btv-cartelito">BINGO <b>{pesos(st.edicion.premioBingo)}</b></span>
              </div>
            </header>
            <div className="btv-izq">
              <BolilleroJaula bolillas={d.bolillas} girando={girando} />
              <div className="btv-actual">{girando || !ultima ? <span className="btv-actual-espera">{d.llamadas === 0 && !girando ? 'Comenzamos' : ''}</span> : <Bolilla key={ultima} n={ultima} />}</div>
            </div>
            <div className="btv-der">
              <div className="btv-ultimas">
                <div className="btv-ultimas-tit"><b>ÚLTIMAS</b><span>BOLILLAS</span></div>
                <div>
                  {/* the ball just drawn joins the strip as soon as it lands (Pacha: it used to wait for the next ball) */}
                  {d.bolillas.length < 1
                    ? <span className="btv-ultimas-vacio">Acá van apareciendo las bolillas que salen</span>
                    : d.bolillas.slice(-8).reverse().map((n, i) => (
                      <div key={n} className={`btv-ultima${i === 0 ? ' btv-ultima-1' : ''}`}>
                        <Bolilla n={n} chica />
                        {i === 0 && <small>ÚLTIMA</small>}
                      </div>
                    ))}
                </div>
              </div>
              <Tablero bolillas={d.bolillas} />
              <div className="btv-contadores">
                <div><b>{d.llamadas}</b><small>bolillas</small></div>
                <div><b>{d.cartones.toLocaleString('es-AR')}</b><small>cartones</small></div>
                {d.a1Linea !== null && <div className="btv-cerca"><b>{d.a1Linea}</b><small>a 1 de línea</small></div>}
                <div className="btv-cerca"><b>{d.a1Bingo}</b><small>a 1 de bingo</small></div>
              </div>
            </div>
            {d.pausado && <div className="btv-pausa">PAUSA</div>}
            {error && <div className="btv-error btv-error--juego">{error}</div>}
            {premioActual && (
              <SecuenciaPremio key={premioActual} premio={premioActual} bolillas={d.bolillas}
                ganadores={st.ganadores.filter(g => g.premio === premioActual)} locutor={locutor.current}
                onSeguir={() => { if (premioActual === 'linea') locutor.current?.decir('continuamos-bingo'); accion(() => motor.reanudar()) }} />
            )}
            <div className="btv-voces btv-voces--juego">
              {VOCES_CANTADA.filter(v => hayVoz[v.id]).map(v => (
                <button key={v.id} type="button" className={`btv-voz${voz === v.id ? ' on' : ''}`} onClick={() => cambiarVoz(v.id)}>{v.nombre}</button>
              ))}
            </div>
            <div className="btv-hud">{segundos} s por bolilla · Espacio: pausa · + / −: ritmo · V: voz</div>
          </div>
        )}
      </div>
    </div>
  )
}
