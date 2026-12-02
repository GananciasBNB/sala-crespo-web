// Bingo Jackpoints on the kiosk.
// - FranjaBingo: member home strip (cards so far, visits toward the next card, buy with points, countdown).
// - MisCartones: modal with every card of the edition, paged (the cabinet has no scroll), plus the purchase.
// - CartonBingo: one 3x9 card ("Serie 1 · N° 0412"), reused later by the phone page and the TV.
// Rules (1/12/2026): 1st visit of the edition gives a card, then one every N visits; more can be bought
// with points within daily/edition caps. Cards come in order from a printed-style series; never printed.
import { useEffect, useRef, useState } from 'react'
import { numeroCarton, pesos, enPuntos, fechaCantada, diaCarton } from '../lib/bingo'
import { CartonBingo } from '../components/bingo/carton-bingo'
import './kiosk-bingo.css'


// Live countdown to the draw ("12 días 04 h 10 m")
function CuentaCantada({ hasta }) {
  const [ahora, setAhora] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 30000); return () => clearInterval(t) }, [])
  const ms = new Date(hasta).getTime() - ahora
  if (!(ms > 0)) return <span className="bcuenta bcuenta--ya">¡Es ahora!</span>
  const m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), min = m % 60
  const dos = n => String(n).padStart(2, '0')
  return (
    <span className="bcuenta">
      {d > 0 && <><b>{d}</b><small>{d === 1 ? 'día' : 'días'}</small></>}
      <b>{dos(h)}</b><small>h</small><b>{dos(min)}</b><small>m</small>
    </span>
  )
}

const textoCartones = n => (n === 1 ? '1 cartón' : `${n} cartones`)

// Visits toward the next card, like a stamp card: ●●○ "te falta 1 visita"
function ProgresoVisitas({ cada, faltan }) {
  if (!cada || faltan == null) return null
  const llenas = cada - faltan
  return (
    <span className="bprogreso">
      <span className="bprogreso-pips" aria-hidden="true">
        {Array.from({ length: cada }, (_, i) => <i key={i} className={i < llenas ? 'on' : ''} />)}
      </span>
      {faltan === 1 ? 'Tu próxima visita suma un cartón' : `Te faltan ${faltan} visitas para el próximo cartón`}
    </span>
  )
}


function BotonCompra({ compra, saldo, comprando, onComprar, className = '' }) {
  if (!compra?.precio) return null
  if (compra.quedanHoy <= 0) {
    return <span className="bcompra-nota">{compra.quedanEdicion > 0 ? 'Cartones con puntos: volvé mañana por más' : 'Ya compraste el máximo de cartones'}</span>
  }
  const alcanza = saldo >= compra.precio
  return (
    <button type="button" className={`kiosk__cta kiosk__cta--hub bcompra-btn ${className}`} disabled={!alcanza || comprando} onClick={onComprar}>
      {comprando ? 'COMPRANDO…' : alcanza ? `+1 CARTÓN · ${compra.precio} PTS` : `TE FALTAN ${(compra.precio - saldo).toLocaleString('es-AR')} PTS`}
    </button>
  )
}

// Member home: what they have for the next draw. Hidden when the bingo is off for this member.
export function FranjaBingo({ info, nuevo, saldo, comprando, onVer, onComprar }) {
  if (!info?.activo || !info.edicion) return null
  const e = info.edicion
  const n = info.cartones.length
  const f = fechaCantada(e.drawAt)
  return (
    <div className={`franja-bingo${nuevo ? ' franja-bingo--nuevo' : ''}`}>
      <div className="franja-bingo-bolillas" aria-hidden="true">
        <span>B</span><span>7</span><span>42</span>
      </div>
      <div className="franja-bingo-txt">
        <b>{(e.nombre || 'Bingo Jackpoints').toUpperCase()}{info.prueba && <em className="franja-bingo-prueba">MODO PRUEBA</em>}</b>
        <span>
          {nuevo
            ? <>¡Sumaste el cartón <b>N° {numeroCarton(nuevo.numero)}</b> por tu visita! Ya tenés <b>{textoCartones(n)}</b></>
            : n > 0
              ? <>Tenés <b>{textoCartones(n)}</b> para el bingo</>
              : <>Tu primera visita del mes te da un cartón gratis · Pozo <b>{enPuntos(e.premioLinea + e.premioBingo)}</b></>}
        </span>
        {e.recibe && <ProgresoVisitas cada={e.visitasPorCarton} faltan={info.faltan} />}
        {f && <small>Se juega el {f.dia} a las {f.hora} · Pozo {enPuntos(e.premioLinea + e.premioBingo)} (línea {pesos(e.premioLinea)} · bingo {pesos(e.premioBingo)})</small>}
      </div>
      <div className="franja-bingo-cuenta"><small>Faltan</small><CuentaCantada hasta={e.drawAt} /></div>
      <div className="franja-bingo-btns">
        {n > 0 && <button type="button" className="kiosk__cta kiosk__cta--hub franja-bingo-btn" onClick={onVer}>MIS CARTONES</button>}
        {e.recibe && <BotonCompra compra={info.compra} saldo={saldo} comprando={comprando} onComprar={onComprar} className="franja-bingo-btn" />}
      </div>
    </div>
  )
}

// "Mis cartones": newest first in a grid you swipe through (any amount of cards fits), and a tap
// opens one card big with arrows to move between them. "Llevalos en tu celu" shows the personal QR.
export function MisCartones({ info, nuevo, saldo, comprando, onComprar, onPedirQr, onCerrar }) {
  const cartones = info.cartones   // newest first (server and demo)
  const [abierto, setAbierto] = useState(null)   // index of the card shown big
  const [hayMas, setHayMas] = useState(false)   // more cards below the visible area
  const [qr, setQr] = useState(null)   // { cargando, url, img, error, renovar: 'pregunta' | 'listo' }
  const listaRef = useRef(null)
  const e = info.edicion
  const f = fechaCantada(e.drawAt)
  const destacado = nuevo?.numero ?? null
  const porVisita = cartones.filter(c => c.fuente !== 'puntos').length
  const comprados = cartones.length - porVisita

  const medir = () => {
    const el = listaRef.current
    setHayMas(!!el && el.scrollHeight - el.scrollTop - el.clientHeight > 12)
  }
  useEffect(() => {
    if (listaRef.current) listaRef.current.scrollTop = 0   // a new card lands at the top
    const raf = requestAnimationFrame(medir)   // measure once the grid is laid out
    return () => cancelAnimationFrame(raf)
  }, [cartones.length, abierto])

  const c = abierto !== null ? cartones[abierto] : null
  async function verQr(renovar = false) {
    setAbierto(null)
    setQr(q => ({ ...(q || {}), cargando: true, error: '', renovar: null }))
    try {
      const r = await onPedirQr(renovar)
      setQr({ url: r.url, img: r.qr, renovar: renovar ? 'listo' : null })
    } catch (err) {
      console.error('bingo qr:', err)
      setQr({ error: 'No se pudo generar el QR. Probá de nuevo.' })
    }
  }
  return (
    <div className="kiosk__carta kiosk__madre-fondo bingo-fondo" onClick={onCerrar}>
      <div className="kiosk__madre bingo-modal" onClick={ev => ev.stopPropagation()}>
        <div className="kiosk__madre-kick">{(e.nombre || 'Bingo Jackpoints').toUpperCase()}{info.prueba ? ' · MODO PRUEBA' : ''}</div>
        <h2 className="kiosk__madre-tit bingo-tit">{cartones.length === 0 ? 'Todavía no tenés cartones' : cartones.length === 1 ? 'Tu cartón' : `Tus ${cartones.length} cartones`}</h2>
        <p className="bingo-regla">
          {f && <>Se juega el <b>{f.dia} a las {f.hora}</b> en las pantallas de la sala · </>}
          Pozo <b>{enPuntos(e.premioLinea + e.premioBingo)}</b> · línea <b>{pesos(e.premioLinea)}</b> · bingo <b>{pesos(e.premioBingo)}</b> · crece con cada cartón comprado
          {(e.extraLinea > 0 || e.extraBingo > 0) && <> · si estás en la sala cuando ganás, <b>cobrás un extra</b></>}
        </p>

        {qr ? (
          <div className="bingo-qr">
            <div className="bingo-qr-img">
              {qr.img ? <img src={qr.img} alt="Código QR de tus cartones" /> : <span>{qr.cargando ? 'Generando…' : ''}</span>}
            </div>
            <div className="bingo-qr-txt">
              <b>Seguí tus cartones en tu celu</b>
              <ol>
                <li>Abrí la cámara del celular y apuntá al código.</li>
                <li>Tocá el link que aparece y guardalo (o agregalo a la pantalla de inicio).</li>
                <li>El día del bingo abrilo: <b>los números se marcan solos</b>.</li>
              </ol>
              <small>El link es personal, no muestra tu DNI ni tus puntos. No lo compartas.</small>
              {qr.error && <p className="bingo-error" role="alert">{qr.error}</p>}
              {qr.renovar === 'listo' && <p className="bingo-qr-ok">✓ Listo: el link anterior ya no funciona.</p>}
              {qr.renovar === 'pregunta'
                ? <div className="bingo-qr-renovar">
                    <span>¿Generar uno nuevo? El anterior deja de funcionar.</span>
                    <button type="button" className="kiosk__mini-btn" onClick={() => verQr(true)}>SÍ, GENERAR</button>
                    <button type="button" className="kiosk__mini-btn" onClick={() => setQr(q => ({ ...q, renovar: null }))}>NO</button>
                  </div>
                : qr.img && <button type="button" className="bingo-qr-link" onClick={() => setQr(q => ({ ...q, renovar: 'pregunta' }))}>¿Compartiste el link por error? Generá uno nuevo</button>}
            </div>
          </div>
        ) : c ? (
          <div className="bingo-detalle">
            <button type="button" className="bingo-flecha" disabled={abierto === 0} onClick={() => setAbierto(i => i - 1)} aria-label="Cartón más nuevo">‹</button>
            <div className="bingo-detalle-centro">
              <CartonBingo numero={c.numero} serie={c.serie} grid={c.grid} nuevo={destacado === c.numero} grande />
              <div className="bingo-detalle-info">
                {c.fuente === 'puntos' ? 'Comprado con puntos' : 'Ganado por tu visita'}{c.dia ? ` el ${diaCarton(c.dia)}` : ''} · {abierto + 1} de {cartones.length}
              </div>
            </div>
            <button type="button" className="bingo-flecha" disabled={abierto >= cartones.length - 1} onClick={() => setAbierto(i => i + 1)} aria-label="Cartón más viejo">›</button>
          </div>
        ) : cartones.length > 0 && (
          <>
            {cartones.length > 1 && (
              <div className="bingo-resumen">
                <span>{porVisita} por visita</span>{comprados > 0 && <span>{comprados} con puntos</span>}<span className="bingo-resumen-tip">Tocá un cartón para verlo grande</span>
              </div>
            )}
            <div className={`bingo-lista${hayMas ? ' bingo-lista--mas' : ''}`}>
              <div className={`bingo-cartones${cartones.length > 4 ? ' bingo-cartones--muchos' : ''}`} ref={listaRef} onScroll={medir}>
                {cartones.map((x, i) => (
                  <button type="button" key={`${x.serie}-${x.numero}`} className="bingo-tocable" onClick={() => setAbierto(i)}>
                    <CartonBingo numero={x.numero} serie={x.serie} grid={x.grid} dia={x.dia} nuevo={destacado === x.numero} chico={cartones.length > 4} />
                  </button>
                ))}
              </div>
              {hayMas && <div className="bingo-mas">Deslizá para ver más ↓</div>}
            </div>
          </>
        )}

        {info.error && <p className="kiosk__madre-txt bingo-error" role="alert">{info.error}</p>}
        <div className="bingo-pie">
          {e.recibe && <ProgresoVisitas cada={e.visitasPorCarton} faltan={info.faltan} />}
          {e.recibe && <BotonCompra compra={info.compra} saldo={saldo} comprando={comprando} onComprar={() => { setAbierto(null); setQr(null); onComprar() }} />}
          {!qr && onPedirQr && cartones.length > 0 && <button type="button" className="kiosk__cta kiosk__cta--hub bingo-celu-btn" onClick={() => verQr(false)}>📱 LLEVALOS EN TU CELU</button>}
          {qr || c
            ? <button className="kiosk__cta bingo-volver" onClick={() => { setQr(null); setAbierto(null) }}>VER TODOS</button>
            : <button className="kiosk__cta bingo-volver" onClick={onCerrar}>VOLVER</button>}
        </div>
      </div>
    </div>
  )
}

// Attract screen line (only when the bingo is on and an edition is receiving cards)
export function LineaBingoIdle({ bingo }) {
  const f = bingo && fechaCantada(bingo.drawAt)
  if (!f) return null
  return <div className="kiosk__idle-sorteo kiosk__idle-bingo">🎱 {bingo.titulo.toUpperCase()} · {f.dia.toUpperCase()} {f.hora} · <b>POZO DE {enPuntos(bingo.premioLinea + bingo.premioBingo).toUpperCase()}</b> · Tu visita te da cartones gratis</div>
}
