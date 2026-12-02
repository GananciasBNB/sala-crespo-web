// /acta-bingo/:id — public record of a finished draw. Before the first ball the system fixes the
// order of the 90 balls and publishes its fingerprint (commit hash). After the draw this page shows
// the order, the salt and the list of cards that played, and anyone can recompute both hashes
// right here in the browser (Web Crypto): if they match, nothing was changed during the draw.
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { bingoActa, API_BASE } from '../api/client'
import { enPuntos, numeroCarton } from '../lib/bingo'
import './ActaBingo.css'

const TZ = 'America/Argentina/Buenos_Aires'
const fechaTxt = iso => iso ? new Date(iso).toLocaleString('es-AR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'

async function sha256(texto) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto))
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
}

export default function ActaBingo() {
  const { id } = useParams()
  const [acta, setActa] = useState(null)
  const [error, setError] = useState('')
  const [verif, setVerif] = useState(null)   // null | 'calculando' | { cartones, orden, error }

  useEffect(() => {
    bingoActa(id).then(setActa).catch(err => setError(err.message || 'No se pudo cargar el acta.'))
  }, [id])

  async function verificar() {
    setVerif('calculando')
    try {
      const r = await fetch(`${API_BASE}/api/bingo/acta/${encodeURIComponent(id)}/cartones.txt`)
      if (!r.ok) throw new Error('No se pudo bajar la lista de cartones.')
      const txt = await r.text()
      const huellaCartones = await sha256(txt)
      const huellaOrden = await sha256(`${acta.edicionId}|${huellaCartones}|${acta.salt}|${acta.secuencia.join(',')}`)
      setVerif({ cartones: huellaCartones === acta.cardsHash, orden: huellaOrden === acta.commitHash, calculada: huellaOrden })
    } catch (err) {
      console.error('acta verificar:', err)
      setVerif({ error: err.message })
    }
  }

  if (error) return <main className="ab ab--centro"><p className="ab-txt">{error}</p></main>
  if (!acta) return <main className="ab ab--centro"><p className="ab-txt">Cargando el acta…</p></main>

  const salieron = acta.secuencia.slice(0, acta.bolillasCantadas)
  const enBolilla = n => acta.ganadores.filter(g => g.bolilla === n)
  const ok = verif && typeof verif === 'object' && !verif.error && verif.cartones && verif.orden

  return (
    <main className="ab">
      <header className="ab-cab">
        <img className="ab-logo" src="/bingo/arte/cartel.webp" alt="Jackpoints" />
        {acta.sim && <span className="ab-ensayo">ENSAYO · NO ES UN BINGO REAL</span>}
        <h1 className="ab-tit">Acta del bingo</h1>
        <p className="ab-sub">{acta.titulo}</p>
      </header>

      <section className="ab-panel ab-datos">
        <div><small>Empezó</small><b>{fechaTxt(acta.fecha)}</b></div>
        <div><small>Terminó</small><b>{fechaTxt(acta.terminada)}</b></div>
        <div><small>Cartones en juego</small><b>{acta.cartones.toLocaleString('es-AR')}</b></div>
        <div><small>Socios</small><b>{acta.socios}</b></div>
        <div><small>Bolillas cantadas</small><b>{acta.bolillasCantadas}</b></div>
        {acta.premioLinea != null && <div><small>Pozo línea</small><b>{enPuntos(acta.premioLinea)}</b></div>}
        {acta.premioBingo != null && <div><small>Pozo bingo</small><b>{enPuntos(acta.premioBingo)}</b></div>}
      </section>

      <section className="ab-panel">
        <h2 className="ab-h2">Ganadores</h2>
        {acta.ganadores.map(g => (
          <div key={`${g.premio}-${g.serie}-${g.numero}`} className="ab-gan">
            <span className={`ab-tag ab-tag--${g.premio}`}>{g.premio === 'linea' ? 'LÍNEA' : 'BINGO'}</span>
            <span className="ab-gan-quien">{g.nombre}<small>Cartón N° {numeroCarton(g.numero)} · serie {g.serie} · en la bolilla {g.bolilla}</small></span>
            <b>{enPuntos(g.monto)}</b>
          </div>
        ))}
      </section>

      <section className="ab-panel">
        <h2 className="ab-h2">Orden de las bolillas</h2>
        <p className="ab-txt">Las primeras {acta.bolillasCantadas} salieron en el juego. Las demás estaban en el bolillero y no llegaron a salir.</p>
        <ol className="ab-orden">
          {acta.secuencia.map((n, i) => {
            const g = enBolilla(i + 1)
            return (
              <li key={n} className={`${i < salieron.length ? 'salio' : 'quedo'}${g.length ? ` premio premio--${g[0].premio}` : ''}`} title={`Bolilla ${i + 1}`}>
                <b>{n}</b><small>{i + 1}</small>
              </li>
            )
          })}
        </ol>
      </section>

      <section className="ab-panel">
        <h2 className="ab-h2">Comprobalo vos</h2>
        <p className="ab-txt">Antes de la primera bolilla, el sistema fijó el orden de las 90 bolillas y publicó esta huella. Si alguien hubiera cambiado el orden o los cartones durante el juego, la huella no coincidiría.</p>
        <div className="ab-hash"><small>Huella publicada antes de empezar</small><code>{acta.commitHash}</code></div>
        <div className="ab-hash"><small>Huella de los cartones</small><code>{acta.cardsHash}</code></div>
        <div className="ab-hash"><small>Clave secreta (se revela al terminar)</small><code>{acta.salt}</code></div>
        <p className="ab-txt ab-chico">Cálculo: {acta.formula}. Lista de cartones: <a href={`${API_BASE}/api/bingo/acta/${encodeURIComponent(id)}/cartones.txt`} target="_blank" rel="noopener noreferrer">cartones.txt</a></p>
        <button type="button" className="ab-btn" onClick={verificar} disabled={verif === 'calculando'}>
          {verif === 'calculando' ? 'Calculando…' : 'Verificar ahora'}
        </button>
        {verif && typeof verif === 'object' && (
          verif.error ? <p className="ab-res ab-res--mal">{verif.error}</p>
            : <div className={`ab-res ${ok ? 'ab-res--ok' : 'ab-res--mal'}`}>
                <p>{verif.cartones ? '✔' : '✘'} La lista de cartones coincide con su huella</p>
                <p>{verif.orden ? '✔' : '✘'} El orden de las bolillas coincide con la huella publicada antes de empezar</p>
                <b>{ok ? 'Bingo verificado: no se cambió nada.' : 'La verificación no coincide.'}</b>
              </div>
        )}
      </section>

      <p className="ab-pie">Sala de Juegos Crespo · Jackpoints</p>
    </main>
  )
}
