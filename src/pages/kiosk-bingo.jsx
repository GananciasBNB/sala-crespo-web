// Bingo Jackpoints on the kiosk (step 3 of bingo-plan-arquitectura.md).
// - FranjaBingo: member home strip (cards so far, countdown to the draw, "sumaste el cartón" highlight).
// - MisCartones: modal with every card of the edition, paged (the cabinet has no scroll).
// - CartonBingo: one 3x9 card, reused later by the phone page and the TV.
// Cards are never printed: the member follows them here and, from step 4, on the phone by QR.
import { useEffect, useState } from 'react'
import { filas, numeroCarton, pesos, fechaCantada, diaCarton } from '../lib/bingo'
import './kiosk-bingo.css'

const POR_PAGINA = 4

export function CartonBingo({ numero, grid, dia, nuevo = false, chico = false }) {
  return (
    <div className={`bcarton${nuevo ? ' bcarton--nuevo' : ''}${chico ? ' bcarton--chico' : ''}`}>
      <div className="bcarton-cab">
        <span>CARTÓN <b>N° {numeroCarton(numero)}</b></span>
        {nuevo ? <em className="bcarton-badge">¡NUEVO!</em> : dia ? <small>{diaCarton(dia)}</small> : null}
      </div>
      <div className="bcarton-grid">
        {filas(grid).map((fila, r) => fila.map((n, c) => (
          <span key={`${r}-${c}`} className={n ? 'bcarton-n' : 'bcarton-vacio'}>{n || ''}</span>
        )))}
      </div>
    </div>
  )
}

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

function textoCartones(n, palabra = 'cartón') {
  const plural = palabra.endsWith('n') ? `${palabra.slice(0, -2)}ones` : `${palabra}s`   // cartón -> cartones
  return n === 1 ? `1 ${palabra}` : `${n} ${plural}`
}

// Member home: what they have for the next draw. Hidden when the bingo is off for this member.
export function FranjaBingo({ info, nuevo, onVer }) {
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
              ? <>Tenés <b>{textoCartones(n)}</b> · {e.recibe ? 'cada visita suma uno más' : 'ya están cerrados para la cantada'}</>
              : <>Cada visita te da un cartón gratis · Bingo de <b>{pesos(e.premioBingo)}</b></>}
        </span>
        {f && <small>Cantada {f.dia} a las {f.hora} · Línea {pesos(e.premioLinea)} · Bingo {pesos(e.premioBingo)}</small>}
      </div>
      <div className="franja-bingo-cuenta"><small>Faltan</small><CuentaCantada hasta={e.drawAt} /></div>
      {n > 0 && <button type="button" className="kiosk__cta kiosk__cta--hub franja-bingo-btn" onClick={onVer}>MIS CARTONES</button>}
    </div>
  )
}

export function MisCartones({ info, nuevo, onCerrar }) {
  const cartones = info.cartones
  const paginas = Math.max(1, Math.ceil(cartones.length / POR_PAGINA))
  // open on the last page: the newest card is the one the member just earned
  const [pagina, setPagina] = useState(paginas - 1)
  const e = info.edicion
  const f = fechaCantada(e.drawAt)
  const visibles = cartones.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA)
  return (
    <div className="kiosk__carta kiosk__madre-fondo" onClick={onCerrar}>
      <div className="kiosk__madre bingo-modal" onClick={ev => ev.stopPropagation()}>
        <img className="kiosk__madre-logo" src="/jackpoints/logo.webp" alt="Jackpoints" />
        <div className="kiosk__madre-kick">{(e.nombre || 'Bingo Jackpoints').toUpperCase()}{info.prueba ? ' · MODO PRUEBA' : ''}</div>
        <h2 className="kiosk__madre-tit">{cartones.length === 1 ? 'Tu cartón' : `Tus ${cartones.length} cartones`}</h2>
        <p className="bingo-regla">
          {f && <>La cantada es el <b>{f.dia} a las {f.hora}</b> en las pantallas de la sala. </>}
          Línea <b>{pesos(e.premioLinea)}</b> · Bingo <b>{pesos(e.premioBingo)}</b>
          {(e.extraLinea > 0 || e.extraBingo > 0) && <> · si estás en la sala cuando ganás, <b>cobrás un extra</b></>}.
          {' '}Los números se marcan solos: no hace falta imprimir nada.
        </p>
        <div className="bingo-cartones">
          {visibles.map(c => (
            <CartonBingo key={c.numero} numero={c.numero} grid={c.grid} dia={c.dia} nuevo={nuevo?.numero === c.numero} />
          ))}
        </div>
        {paginas > 1 && (
          <div className="bingo-paginas">
            <button type="button" className="kiosk__mini-btn" disabled={pagina === 0} onClick={() => setPagina(p => p - 1)}>‹ ANTERIORES</button>
            <span>{pagina + 1} de {paginas}</span>
            <button type="button" className="kiosk__mini-btn" disabled={pagina >= paginas - 1} onClick={() => setPagina(p => p + 1)}>SIGUIENTES ›</button>
          </div>
        )}
        <button className="kiosk__cta" onClick={onCerrar}>VOLVER</button>
      </div>
    </div>
  )
}

// Attract screen line (only when the bingo is on and an edition is receiving cards)
export function LineaBingoIdle({ bingo }) {
  const f = bingo && fechaCantada(bingo.drawAt)
  if (!f) return null
  return <div className="kiosk__idle-sorteo kiosk__idle-bingo">🎱 {bingo.titulo.toUpperCase()} · {f.dia.toUpperCase()} {f.hora} · <b>BINGO DE {pesos(bingo.premioBingo)}</b> · Cada visita, un cartón gratis</div>
}
