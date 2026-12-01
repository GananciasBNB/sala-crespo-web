// One 90-ball card: 'SERIE 1 · CARTÓN N° 0412' and its 3x9 grid. Shared by the kiosk, the phone page and the hall TV.
// marcados: numbers already called (shown marked). verificados: numbers ticked during the TV check (gold).
import { filas, numeroCarton, diaCarton } from '../../lib/bingo'
import './carton-bingo.css'

export function CartonBingo({ numero, serie, grid, dia, nuevo = false, chico = false, grande = false, marcados = null, verificados = null, fila = null, titulo = null }) {
  const clase = n => {
    if (!n) return 'bcarton-vacio'
    if (verificados?.has(n)) return 'bcarton-n bcarton-n--ok'
    if (marcados?.has(n)) return 'bcarton-n bcarton-n--marca'
    return 'bcarton-n'
  }
  return (
    <div className={`bcarton${nuevo ? ' bcarton--nuevo' : ''}${chico ? ' bcarton--chico' : ''}${grande ? ' bcarton--grande' : ''}`}>
      <div className="bcarton-cab">
        <span>{serie ? <>SERIE {serie} · </> : null}CARTÓN <b>N° {numeroCarton(numero)}</b></span>
        {titulo ? <small>{titulo}</small> : nuevo ? <em className="bcarton-badge">¡NUEVO!</em> : dia ? <small>{diaCarton(dia)}</small> : null}
      </div>
      <div className="bcarton-grid">
        {filas(grid).map((fs, r) => fs.map((n, c) => (
          <span key={`${r}-${c}`} className={`${clase(n)}${fila === r ? ' bcarton-fila' : ''}`}>{n || ''}</span>
        )))}
      </div>
    </div>
  )
}
