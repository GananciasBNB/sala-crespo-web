// One 90-ball card: 'SERIE 1 · CARTÓN N° 0412' and its 3x9 grid. Shared by the kiosk, the phone page and (later) the hall TV.
import { filas, numeroCarton, diaCarton } from '../../lib/bingo'
import './carton-bingo.css'

export function CartonBingo({ numero, serie, grid, dia, nuevo = false, chico = false, grande = false }) {
  return (
    <div className={`bcarton${nuevo ? ' bcarton--nuevo' : ''}${chico ? ' bcarton--chico' : ''}${grande ? ' bcarton--grande' : ''}`}>
      <div className="bcarton-cab">
        <span>{serie ? <>SERIE {serie} · </> : null}CARTÓN <b>N° {numeroCarton(numero)}</b></span>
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
