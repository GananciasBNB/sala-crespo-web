// /mis-cartones/:token — the member's bingo cards on their phone (opened from the kiosk QR).
// Read-only: the token in the link is the only key; it shows no DNI and no points.
// Before the draw: countdown, prizes, visits toward the next card and every card (newest first).
// During the draw (step 8): live balls, cards marking themselves and sorted by how close they are
// (components/bingo/cantada-movil.jsx, feed in lib/bingo-vivo.js). The demo has a "watch it live" button.
// /mis-cartones/demo-KEY shows sample cards so the team can try it on a phone (not public yet).
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { bingoCelular } from '../api/client'
import { CartonBingo } from '../components/bingo/carton-bingo'
import CantadaMovil from '../components/bingo/cantada-movil'
import { useVivoReal, useVivoDemo } from '../lib/bingo-vivo'
import { fechaCantada, pesos, generarCartonDemo, BINGO_DEMO_KEY, decodificarCartonesDemo } from '../lib/bingo'
import { isIOS, isStandalone } from '../lib/push'
import './BingoMovil.css'

const REFRESCO_MS = 60000

// the kiosk demo QR brings its own cards (?c=…&v=…&nom=…); the plain demo link shows three samples
function datosDemo() {
  const q = new URLSearchParams(window.location.search)
  const traidos = q.get('c') ? decodificarCartonesDemo(q.get('c')).reverse() : null
  const visitas = Math.max(0, Number(q.get('v')) || 0)
  const draw = new Date(); draw.setUTCDate(draw.getUTCDate() + 10); draw.setUTCHours(0, 0, 0, 0)   // 21:00 Argentina
  const dia = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10) }
  return {
    activo: true, demo: true, nombre: (q.get('nom') || '').slice(0, 24) || 'Marta G.',
    visitas: traidos ? visitas : 5, faltan: traidos ? (visitas <= 0 ? 1 : 3 - ((visitas - 1) % 3)) : 2,
    edicion: { titulo: 'Bingo Jackpoints · Enero', nombre: 'Bingo Jackpoints', drawAt: draw.toISOString(), recibe: true,
      premioLinea: 33900, premioBingo: 101850, extraLinea: 0, extraBingo: 0, visitasPorCarton: 3 },
    cartones: traidos || [
      { numero: 1204, serie: 1, grid: generarCartonDemo(), dia: dia(1), fuente: 'visita' },
      { numero: 877, serie: 1, grid: generarCartonDemo(), dia: dia(4), fuente: 'puntos' },
      { numero: 412, serie: 1, grid: generarCartonDemo(), dia: dia(9), fuente: 'visita' },
    ],
  }
}

function Cuenta({ hasta }) {
  const [ahora, setAhora] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 1000); return () => clearInterval(t) }, [])
  const ms = new Date(hasta).getTime() - ahora
  if (!(ms > 0)) return <div className="bm-cuenta bm-cuenta--ya">¡El bingo está por empezar!</div>
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), seg = s % 60
  const dos = n => String(n).padStart(2, '0')
  const caja = (v, l) => <div className="bm-cuenta-caja"><b>{v}</b><small>{l}</small></div>
  return (
    <div className="bm-cuenta">
      {d > 0 && caja(d, d === 1 ? 'día' : 'días')}{caja(dos(h), 'horas')}{caja(dos(m), 'min')}{caja(dos(seg), 'seg')}
    </div>
  )
}

// "Install the app": Android/desktop Chrome get the real install prompt (captured in main.jsx);
// iPhone and the rest get the two steps to add it to the home screen. Hidden once installed.
function InstalarApp() {
  const [prompt, setPrompt] = useState(() => window.__bingoInstalar || null)
  const [pasos, setPasos] = useState(false)
  const [lista, setLista] = useState(false)
  useEffect(() => {
    const al = () => setPrompt(window.__bingoInstalar || null)
    const instalada = () => setLista(true)
    window.addEventListener('bingo-instalable', al)
    window.addEventListener('appinstalled', instalada)
    return () => { window.removeEventListener('bingo-instalable', al); window.removeEventListener('appinstalled', instalada) }
  }, [])
  if (isStandalone()) return null
  if (lista) return <p className="bm-tip">¡Listo! Ya tenés el Bingo en la pantalla de inicio.</p>
  async function instalar() {
    if (!prompt) { setPasos(true); return }
    try {
      prompt.prompt()
      const r = await prompt.userChoice
      if (r?.outcome === 'accepted') setLista(true)
    } catch (err) {
      console.warn('instalar bingo:', err)
      setPasos(true)
    }
    window.__bingoInstalar = null
    setPrompt(null)
  }
  return (
    <div className="bm-instalar">
      <button type="button" className="bm-demo-btn bm-demo-btn--sec" onClick={instalar}>📲 INSTALAR LA APP DEL BINGO</button>
      {pasos && (isIOS()
        ? <p className="bm-tip">En el iPhone: tocá <b>Compartir</b> (el cuadrado con la flecha, abajo) y después <b>«Agregar a inicio»</b>.</p>
        : <p className="bm-tip">Tocá el menú <b>⋮</b> del navegador (arriba a la derecha) y después <b>«Instalar app»</b> o <b>«Agregar a la pantalla principal»</b>.</p>)}
    </div>
  )
}

function Mensaje({ titulo, texto }) {
  return (
    <div className="bm bm--centro">
      <img className="bm-logo" src="/jackpoints/logo.webp" alt="Jackpoints" />
      <h1 className="bm-tit">{titulo}</h1>
      <p className="bm-txt">{texto}</p>
    </div>
  )
}

export default function BingoMovil() {
  const { token } = useParams()
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [demoEnVivo, setDemoEnVivo] = useState(false)
  const esDemo = token === `demo-${BINGO_DEMO_KEY}`
  const vivoReal = useVivoReal({ edicionId: datos?.edicion?.id, drawAt: datos?.edicion?.drawAt, habilitado: !esDemo && !!datos?.activo })
  const vivoDemo = useVivoDemo({ cartones: datos?.cartones || [], nombre: datos?.nombre, encendido: esDemo && demoEnVivo,
    premioLinea: datos?.edicion?.premioLinea, premioBingo: datos?.edicion?.premioBingo })
  const vivo = esDemo ? vivoDemo : vivoReal

  // the link must not leak to other sites through the Referer header
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'referrer'; meta.content = 'no-referrer'
    document.head.appendChild(meta)
    return () => meta.remove()
  }, [])

  useEffect(() => {
    let vivo = true
    const cargar = async () => {
      if (token === `demo-${BINGO_DEMO_KEY}`) { if (vivo) setDatos(d => d || datosDemo()); return }
      try {
        const r = await bingoCelular(token)
        if (vivo) { setDatos(r); setError('') }
      } catch (err) {
        console.error('bingo celular:', err)
        if (vivo) setError(err.status === 404 ? 'link' : 'red')
      }
    }
    cargar()
    const t = setInterval(() => { if (!document.hidden) cargar() }, REFRESCO_MS)
    const alVolver = () => { if (!document.hidden) cargar() }
    document.addEventListener('visibilitychange', alVolver)
    return () => { vivo = false; clearInterval(t); document.removeEventListener('visibilitychange', alVolver) }
  }, [token])

  // neutral text: an invalid link must not reveal what the page is for (the bingo is not public yet)
  if (error === 'link') return <Mensaje titulo="Link no disponible" texto="Este link no existe o ya no está activo." />
  if (!datos) return error ? <Mensaje titulo="Sin conexión" texto="No pudimos cargar tus cartones. Revisá tu internet y volvé a abrir el link." /> : <div className="bm bm--centro"><div className="bm-cargando">Cargando tus cartones…</div></div>
  if (!datos.activo || !datos.edicion) return <Mensaje titulo="Todavía no hay un bingo abierto" texto="Cuando arranque la próxima edición, tus cartones van a aparecer acá. Guardá este link." />

  const e = datos.edicion
  const f = fechaCantada(e.drawAt)
  const cartones = datos.cartones || []
  const llenas = e.visitasPorCarton && datos.faltan != null ? e.visitasPorCarton - datos.faltan : 0
  if (vivo?.activo) {
    return (
      <div className="bm bm--vivo">
        {(datos.prueba || datos.demo) && <div className="bm-prueba">{datos.demo ? 'DEMO · datos de ejemplo' : 'MODO PRUEBA'}</div>}
        <img className="bm-cartel" src="/bingo/arte/cartel.webp" alt={e.nombre || 'Bingo Jackpoints'} />
        <CantadaMovil cartones={cartones} vivo={vivo} nombre={datos.nombre} />
        {vivo.demo && vivo.status === 'finished' && <button type="button" className="bm-demo-btn" onClick={() => setDemoEnVivo(false)}>VOLVER A MIS CARTONES</button>}
      </div>
    )
  }
  return (
    <div className="bm">
      {(datos.prueba || datos.demo) && <div className="bm-prueba">{datos.demo ? 'DEMO · datos de ejemplo' : 'MODO PRUEBA'}</div>}
      <header className="bm-cab">
        <img className="bm-logo" src="/jackpoints/logo.webp" alt="Jackpoints" />
        <div className="bm-kick">{(e.nombre || 'Bingo Jackpoints').toUpperCase()}</div>
        <h1 className="bm-tit">Hola, {datos.nombre}</h1>
      </header>

      <InstalarApp />

      {esDemo && <button type="button" className="bm-demo-btn" onClick={() => setDemoEnVivo(true)}>▶ VER EL BINGO EN VIVO (DEMO)</button>}

      <section className="bm-panel bm-cantada">
        <div className="bm-lbl">El bingo se jugará en</div>
        <Cuenta hasta={e.drawAt} />
        {f && <div className="bm-cuando">{f.dia.charAt(0).toUpperCase() + f.dia.slice(1)} · {f.hora} h · en las pantallas de Sala Crespo</div>}
        <div className="bm-premios">
          <div><small>LÍNEA</small><b>{pesos(e.premioLinea)}</b><small>en puntos</small></div>
          <div><small>BINGO</small><b>{pesos(e.premioBingo)}</b><small>en puntos</small></div>
        </div>
        <p className="bm-extra">El pozo crece con cada cartón comprado y se fija al cerrar los cartones.{(e.extraLinea > 0 || e.extraBingo > 0) ? ' Si viniste a la sala ese día, ganás un extra.' : ''}</p>
      </section>

      {e.recibe && datos.faltan != null && (
        <section className="bm-panel bm-progreso">
          <div className="bm-pips" aria-hidden="true">
            {Array.from({ length: e.visitasPorCarton }, (_, i) => <i key={i} className={i < llenas ? 'on' : ''} />)}
          </div>
          <span>{datos.faltan === 1 ? 'Tu próxima visita a la sala suma un cartón' : `Te faltan ${datos.faltan} visitas para el próximo cartón`}</span>
        </section>
      )}

      <section className="bm-cartones">
        <h2 className="bm-sub">{cartones.length === 0 ? 'Todavía no tenés cartones' : cartones.length === 1 ? 'Tu cartón' : `Tus ${cartones.length} cartones`}</h2>
        {cartones.map(c => (
          <div key={`${c.serie}-${c.numero}`} className="bm-carton">
            <CartonBingo numero={c.numero} serie={c.serie} grid={c.grid} dia={c.dia} />
            <div className="bm-fuente">{c.fuente === 'puntos' ? 'Comprado con puntos' : 'Ganado por tu visita'}</div>
          </div>
        ))}
      </section>

      <section className="bm-panel bm-info">
        <b>El día del bingo, abrí este link o la app</b>
        <p>Los números se marcan solos en tus cartones mientras se cantan en la sala. No hace falta imprimir nada.</p>
      </section>

      <footer className="bm-pie">Este link es personal. Si lo compartiste por error, generá uno nuevo en la Máquina del Club.</footer>
    </div>
  )
}
