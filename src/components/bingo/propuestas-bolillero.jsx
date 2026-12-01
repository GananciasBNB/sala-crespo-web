// Side-by-side comparison of the ball machine designs (/cantada-tv?demo=KEY&propuestas=1).
// One button draws a ball in all of them at once, so Pacha can pick the look for the hall TV.
import { useEffect, useRef, useState } from 'react'
import Bolillero from './bolillero'
import BolilleroJaula from './bolillero-jaula'

const PROPUESTAS = [
  { id: 'clasico', titulo: '1 · Clásico de sala', txt: 'Esfera de vidrio, luces doradas cálidas, bombitas en la base.' },
  { id: 'jaula', titulo: '2 · Jaula giratoria', txt: 'El bolillero de alambre de toda la vida: gira con su manija.' },
  { id: 'neon', titulo: '3 · Neón moderno', txt: 'Vidrio ahumado, aro de neón cian y magenta, base negra.' },
  { id: 'show', titulo: '4 · Show de TV', txt: 'Luces de colores que corren, luces internas, marquesina.' },
]

export default function PropuestasBolillero() {
  const [bolillas, setBolillas] = useState([])
  const [girando, setGirando] = useState(false)
  const [auto, setAuto] = useState(false)
  const ocupado = useRef(false)

  const sacar = () => {
    if (ocupado.current) return
    ocupado.current = true
    setGirando(true)
    setTimeout(() => {
      setBolillas(b => {
        const quedan = Array.from({ length: 90 }, (_, i) => i + 1).filter(n => !b.includes(n))
        return quedan.length ? [...b, quedan[Math.floor(Math.random() * quedan.length)]] : b
      })
      setGirando(false)
      setTimeout(() => { ocupado.current = false }, 1300)
    }, 2500)
  }
  useEffect(() => {
    if (!auto) return
    const t = setInterval(sacar, 6000)
    return () => clearInterval(t)
  }, [auto])

  const ultima = bolillas[bolillas.length - 1]
  return (
    <div className="prop">
      <header className="prop-cab">
        <h1>Propuestas de bolillero</h1>
        <div className="prop-acciones">
          {ultima && <span className="prop-ultima">Salió el <b>{ultima}</b></span>}
          <button type="button" className="btv-boton prop-boton" onClick={sacar}>SACAR BOLILLA</button>
          <button type="button" className={`btv-voz${auto ? ' on' : ''}`} onClick={() => setAuto(a => !a)}>{auto ? 'AUTOMÁTICO ✓' : 'AUTOMÁTICO'}</button>
        </div>
      </header>
      <div className="prop-grilla">
        {PROPUESTAS.map(p => (
          <section key={p.id} className="prop-celda">
            <div className="prop-maquina">
              {p.id === 'jaula' ? <BolilleroJaula bolillas={bolillas} girando={girando} /> : <Bolillero bolillas={bolillas} girando={girando} estilo={p.id} />}
            </div>
            <div className="prop-txt"><b>{p.titulo}</b><span>{p.txt}</span></div>
          </section>
        ))}
      </div>
    </div>
  )
}
