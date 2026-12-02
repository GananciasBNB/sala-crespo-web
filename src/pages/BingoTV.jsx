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
import { BINGO_DEMO_KEY, pesos, enPuntos, numeroCarton, filas } from '../lib/bingo'
import { CartonBingo } from '../components/bingo/carton-bingo'
import BolilleroJaula from '../components/bingo/bolillero-jaula'   // Pacha's pick (1/12/2026)
import PropuestasBolillero from '../components/bingo/propuestas-bolillero'
import { crearLocutor, crearEfectos, VOCES_CANTADA, vozDisponible, clipBolilla, clipsCarton, clipsComprobamos } from '../lib/bingo-audio'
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

// Stage art generated with ChatGPT (1/12/2026, originals in giro-diario-assets/arte-bingo-original)
const ARTE = '/bingo/arte'
// the full stage arch: start, prize and end screens (in the draw its curtains would cover the cage and board)
const Arco = () => <img className="btv-arco" src={`${ARTE}/arco.webp`} alt="" aria-hidden="true" />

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

// Prize sequence: "Se ha cantado línea" -> each winning card is checked number by number, one card after
// the other, the caller reading its number and its numbers -> "Línea correcta" / "Se han cantado 2 líneas
// correctas". Several winners at once are not a tie: every card is checked and announced (Pacha, 1/12/2026).
const cantidadClip = (k, esLinea) => (esLinea ? (k <= 4 ? `lineas-${k}` : 'lineas-varias') : (k <= 4 ? `bingos-${k}` : 'bingos-varios'))
const NUMEROS_TXT = ['', 'una', 'dos', 'tres', 'cuatro']
function SecuenciaPremio({ premio, ganadores, bolillas, onSeguir, locutor }) {
  const [fase, setFase] = useState('canto')   // canto | verifica | ok
  const [tics, setTics] = useState(0)         // numbers checked on the card being verified
  const [carta, setCarta] = useState(0)       // index of the card being verified
  const esLinea = premio === 'linea'
  const mostrar = ganadores.slice(0, 4)
  const aVerificar = g => (esLinea ? filas(g.grid)[g.fila].filter(n => n > 0) : g.grid.filter(n => n > 0))
  const total = esLinea ? 5 : 15
  // "Continuamos a bingo" is said here, before the next ball: said after it, the next ball's sounds cut it off
  const yaSigue = useRef(false)
  async function seguir() {
    if (yaSigue.current) return
    yaSigue.current = true
    if (esLinea) await Promise.all([locutor?.decir('continuamos-bingo'), dormir(1600)])
    onSeguir()
  }
  useEffect(() => {
    let vivo = true
    ;(async () => {
      await Promise.all([dormir(2800), locutor?.decir(esLinea ? 'linea' : 'bingo')]); if (!vivo) return
      setFase('verifica')
      // like the hall caller: "Comprobamos línea en el cartón número …", then each number read out as it lights up
      for (let c = 0; c < mostrar.length; c++) {
        if (!vivo) return
        setCarta(c); setTics(0)
        await Promise.all([locutor?.decir(clipsComprobamos(premio, mostrar[c].serie, mostrar[c].numero)), dormir(2200)]); if (!vivo) return
        const leer = aVerificar(mostrar[c])
        for (let i = 1; i <= total; i++) {
          if (!vivo) return
          setTics(i)
          await Promise.all([locutor?.decir(clipBolilla(leer[i - 1])), dormir(esLinea ? 1100 : 750)])
        }
        await dormir(900)
      }
      if (!vivo) return
      setCarta(mostrar.length)
      await dormir(600); if (!vivo) return
      setFase('ok')
      const anuncio = ganadores.length === 1
        ? [esLinea ? 'linea-correcta' : 'bingo-correcto', ...clipsCarton(ganadores[0].serie, ganadores[0].numero)]
        : [cantidadClip(ganadores.length, esLinea)]
      await Promise.all([dormir(esLinea ? 7000 : 12000), locutor?.decir([...anuncio, ...(esLinea ? [] : ['felicitaciones'])])]); if (!vivo) return
      await seguir()
    })()
    return () => { vivo = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const salio = new Set(bolillas)
  const nombre = esLinea ? 'LÍNEA' : 'BINGO'
  return (
    <div className={`btv-premio btv-premio--${premio}`}>
      <Arco />
      {fase === 'canto'
        ? <div className="btv-premio-canto">Se ha cantado<img className="btv-premio-cartel" src={`${ARTE}/cartel-${premio}.webp`} alt={nombre} /></div>
        : <>
            <div className="btv-premio-tit">{fase !== 'ok'
              ? `Comprobamos ${esLinea ? 'línea' : 'bingo'} en el cartón N° ${numeroCarton(mostrar[Math.min(carta, mostrar.length - 1)].numero)}${mostrar.length > 1 ? ` (${Math.min(carta + 1, mostrar.length)} de ${mostrar.length})` : ''}`
              : ganadores.length === 1
                ? (esLinea ? 'LÍNEA CORRECTA' : 'BINGO CORRECTO')
                : `SE HAN CANTADO ${(NUMEROS_TXT[ganadores.length] || ganadores.length).toString().toUpperCase()} ${esLinea ? 'LÍNEAS CORRECTAS' : 'BINGOS CORRECTOS'}`}</div>
            <div className={`btv-premio-cartones btv-premio-cartones--${mostrar.length}`}>
              {mostrar.map((g, j) => {
                const nums = aVerificar(g)
                const hechos = j < carta ? nums.length : j === carta ? tics : 0
                return (
                  <div key={`${g.serie}-${g.numero}`} className="btv-premio-carton">
                    <CartonBingo numero={g.numero} serie={g.serie} grid={g.grid} grande={mostrar.length === 1}
                      marcados={salio} verificados={new Set(nums.slice(0, hechos))} fila={esLinea ? g.fila : null} titulo={fase === 'ok' ? g.nombre : null} />
                  </div>
                )
              })}
            </div>
            {fase === 'ok' && (
              <div className="btv-premio-ok">
                {ganadores.length === 1
                  ? <><b>{ganadores[0].nombre}</b> · Serie {ganadores[0].serie} · Cartón N° {numeroCarton(ganadores[0].numero)} · <em>{enPuntos(ganadores[0].monto)}</em></>
                  : <div className="btv-premio-lista">{ganadores.map(g => (
                      <div key={`${g.serie}-${g.numero}`}><b>{g.nombre}</b> · Cartón N° {numeroCarton(g.numero)} · <em>{enPuntos(g.monto)}</em></div>
                    ))}</div>}
                {esLinea && <div className="btv-premio-sigue">Continuamos a bingo</div>}
              </div>
            )}
          </>}
      {fase === 'ok' && <button type="button" className="btv-boton btv-boton--seguir" onClick={seguir}>{esLinea ? 'SEGUIR ›' : 'TERMINAR ›'}</button>}
    </div>
  )
}

function Final({ st }) {
  const linea = st.ganadores.filter(g => g.premio === 'linea')
  const bingo = st.ganadores.filter(g => g.premio === 'bingo')
  const fila = (g, i) => <li key={i}><b>{g.nombre}</b><span>Serie {g.serie} · Cartón N° {numeroCarton(g.numero)}</span><em>{pesos(g.monto)}<small> en puntos</small></em></li>
  return (
    <div className="btv-final">
      <Arco />
      <img className="btv-final-cartel" src={`${ARTE}/cartel.webp`} alt="Bingo Jackpoints" />
      <h1>¡Gracias por jugar!</h1>
      <div className="btv-final-cols">
        <section><h2>Línea</h2><ul>{linea.map(fila)}</ul></section>
        <section><h2>Bingo</h2><ul>{bingo.map(fila)}</ul></section>
      </div>
      <p className="btv-final-hash">{st.draw.llamadas} bolillas cantadas · huella del orden de las bolillas: <code>{st.draw.commitHash}</code></p>
      {st.edicion?.id && <p className="btv-final-acta">Acta y verificación: <b>saladejuegoscrespo.ar/acta-bingo/{st.edicion.id}</b></p>}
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
  const [premioListo, setPremioListo] = useState(null)  // the prize screen shows once the winning ball was called out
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
    motor.estado().then(r => { setSt(r); setSegundos(s => s ?? r.draw.segundos) }).catch(err => setError(err.message || 'No se pudo cargar el bingo.'))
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
      try { await l.preparar(p => setCargaVoz(p)); locutor.current = l } catch (err) { console.error('voz:', err); setError('No se pudo cargar la voz: el bingo sigue sin audio.') }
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
  // a prize: first the winning ball drops and is called out, then "Se ha cantado..." (it used to show at once)
  const premioPendiente = st?.draw.status === 'paused_line' ? 'linea' : st?.draw.status === 'paused_bingo' ? 'bingo' : null
  useEffect(() => {
    if (!premioPendiente) return
    const t = setTimeout(() => setPremioListo(premioPendiente), corriendo ? SALIDA_MS + 2600 : 0)
    return () => clearTimeout(t)
  }, [premioPendiente, corriendo])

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
        <h1>Bingo</h1>
        <p>{DRAW_ID ? 'Para conducir el bingo, entrá primero a /club-admin en esta compu con tu usuario.' : 'Falta indicar qué bingo abrir.'}</p>
      </div>
    )
  }

  const d = st?.draw
  const ultima = d?.bolillas[d.bolillas.length - 1]
  const premioEnMotor = d?.status === 'paused_line' ? 'linea' : d?.status === 'paused_bingo' ? 'bingo' : null
  const premioActual = premioEnMotor && premioListo === premioEnMotor ? premioEnMotor : null
  return (
    <div className={`btv btv--fuente-${FUENTE} btv--${LOOK}`}>
      <div className="btv-escenario" style={{ transform: `translate(-50%, -50%) scale(${escala})` }}>
        {!st ? <div className="btv-cargando">{error || 'Cargando el bingo…'}</div> : !corriendo || d.status === 'committed' ? (
          d.status === 'finished' ? <Final st={st} /> : (
            <div className="btv-inicio">
              {DEMO && <div className="btv-demo">DEMO · datos de ejemplo</div>}
              {st.edicion.sim && !DEMO && <div className="btv-demo">ENSAYO · nombres ficticios</div>}
              <Arco />
              <img className="btv-inicio-cartel" src={`${ARTE}/cartel.webp`} alt={st.edicion.titulo} />
              {st.edicion.titulo !== 'Bingo Jackpoints' && <h1>{st.edicion.titulo}</h1>}
              <div className="btv-inicio-datos">
                <span><b>{d.cartones.toLocaleString('es-AR')}</b> cartones en juego</span>
                <span>Línea <b>{enPuntos(st.edicion.premioLinea)}</b></span>
                <span>Bingo <b>{enPuntos(st.edicion.premioBingo)}</b></span>
              </div>
              {/* shown before the first ball: the order of the 90 balls is already fixed (bases, record) */}
              {d.commitHash && <p className="btv-inicio-huella">Orden de las bolillas ya fijado · huella <code>{d.commitHash}</code></p>}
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
                : <button type="button" className="btv-boton" onClick={arrancar}>{d.status === 'committed' ? 'EMPEZAR EL BINGO' : 'CONTINUAR EL BINGO'}</button>}
              <p className="btv-inicio-ayuda">Se pone en pantalla completa · Espacio: pausa · + / −: segundos por bolilla</p>
              {error && <p className="btv-error">{error}</p>}
            </div>
          )
        ) : d.status === 'finished' ? <Final st={st} /> : (
          <div className="btv-juego">
            <header className="btv-cab">
              <div className="btv-cab-cartel">
                <img src={`${ARTE}/cartel.webp`} alt={st.edicion.titulo} />
                {(DEMO || st.edicion.sim) && <em className="btv-cab-marca">{DEMO ? 'DEMO' : 'ENSAYO'}</em>}
              </div>
              <div className="btv-cab-premios">
                <span className={`btv-cartelito${d.lineaEn !== null ? ' hecho' : ''}`}>LÍNEA <b>{pesos(st.edicion.premioLinea)}</b><small>EN PUNTOS</small></span>
                <span className="btv-cartelito">BINGO <b>{pesos(st.edicion.premioBingo)}</b><small>EN PUNTOS</small></span>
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
              <div className="btv-marco"><Tablero bolillas={d.bolillas} /></div>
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
                onSeguir={() => accion(() => motor.reanudar())} />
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
