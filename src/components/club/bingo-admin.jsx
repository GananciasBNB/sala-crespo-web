// Bingo Jackpoints section of the Club panel: global switch + name, editions (create/edit/cancel)
// and how many cards each edition has. The draw itself runs from /cantada-tv.
import { useState, useEffect } from 'react'
import {
  adminBingoConfig, adminBingoSetConfig, adminBingoEdiciones, adminBingoEdicion,
  adminBingoCrearEdicion, adminBingoEditarEdicion, adminBingoSellar, adminBingoCrearEnsayo, adminBingoBorrarEnsayo, adminBingoGanadores, adminBingoGanador,
} from '../../api/client'
import './bingo-admin.css'

const TZ = 'America/Argentina/Buenos_Aires'
const pesos = n => '$' + Math.round(Number(n) || 0).toLocaleString('es-AR')
const enPuntos = n => pesos(n) + ' en puntos'
const fechaTxt = iso => iso ? new Date(iso).toLocaleString('es-AR', { timeZone: TZ, weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'

// <input type="datetime-local"> works in Argentina time regardless of the browser's zone
function aInputAR(iso) {
  if (!iso) return ''
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(iso)).map(x => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}
const desdeInputAR = v => (v ? new Date(`${v}:00-03:00`).toISOString() : null)

const ESTADOS = {
  open: { txt: 'Recibiendo cartones', cls: 'ok' },
  frozen: { txt: 'Cartones cerrados', cls: 'ojo' },
  done: { txt: 'Cantada terminada', cls: 'neutro' },
  cancelled: { txt: 'Cancelada', cls: 'mal' },
}

const VACIO = { title: '', drawAt: '', cutoffAt: '', opensAt: '', prizeLine: '40000', prizeBingo: '110000', bonusPresenceLine: '0', bonusPresenceBingo: '0', tieMode: 'split', maxCardsPerMember: '', ballSeconds: '12' }

export default function BingoAdmin({ token, toast }) {
  const [cfg, setCfg] = useState(null)
  const [ediciones, setEdiciones] = useState(null)
  const [abierta, setAbierta] = useState(null)   // edition id whose detail is shown
  const [form, setForm] = useState(null)         // { id?: number, ...fields }

  async function cargar() {
    try {
      const [c, e] = await Promise.all([adminBingoConfig(token), adminBingoEdiciones(token)])
      setCfg(c); setEdiciones(e.ediciones)
    } catch (err) { toast.show(err.message, 'err') }
  }
  useEffect(() => { cargar() }, [])

  async function guardarCfg(patch) {
    try { setCfg(await adminBingoSetConfig(token, patch)); toast.show('Guardado') }
    catch (err) { toast.show(err.message, 'err') }
  }

  if (!cfg || !ediciones) return <p className="ca__cargando">Cargando…</p>
  const reales = ediciones.filter(e => !e.is_sim)
  const ensayos = ediciones.filter(e => e.is_sim)

  return (
    <>
      <section className="ca__bloque">
        <h2 className="ca__bloque-tit">Estado</h2>
        <div className={`ca__nw ${cfg.activo ? 'ca__nw--ok' : 'ca__nw--ojo'}`}>
          <div className="ca__nw-pct">{cfg.activo ? 'Prendido' : 'Apagado'}</div>
          <div className="ca__nw-txt">
            {cfg.activo
              ? `Los socios reciben cartones en la máquina: el primero en su 1.ª visita y uno cada ${cfg.visitasPorCarton} visitas, y pueden comprar con puntos.`
              : 'Los socios no reciben cartones. Los testers de la máquina sí, de una serie de prueba aparte (no cuentan ni participan).'}
          </div>
          <div className="ca__nw-edit">
            <button className={`ca__btn ${cfg.activo ? '' : 'ca__btn--ok'}`} onClick={() => guardarCfg({ activo: !cfg.activo })}>
              {cfg.activo ? 'Apagar' : 'Prender'}
            </button>
          </div>
        </div>
        <NombreEditable valor={cfg.nombre} onGuardar={nombre => guardarCfg({ nombre })} />
      </section>

      <ReglasEntrega cfg={cfg} onGuardar={guardarCfg} />

      <section className="ca__bloque">
        <h2 className="ca__bloque-tit">Ediciones</h2>
        {!form && <button className="ca__btn ca__btn--ok" onClick={() => setForm({ ...VACIO, title: `${cfg.nombre} · ${new Date().toLocaleDateString('es-AR', { month: 'long', timeZone: TZ })}` })}>+ Nueva edición</button>}
        {form && <FormEdicion token={token} toast={toast} form={form} setForm={setForm} onListo={() => { setForm(null); cargar() }} />}
        {!reales.length && !form && <p className="ca__nw-vacio" style={{ marginTop: 14 }}>Todavía no hay ediciones.</p>}
        <div className="bga__lista">
          {reales.map(e => (
            <div key={e.id} className="bga__ed">
              <button className="bga__ed-cab" onClick={() => setAbierta(abierta === e.id ? null : e.id)}>
                <div>
                  <div className="bga__ed-tit">{e.title}</div>
                  <div className="bga__ed-sub">Cantada: {fechaTxt(e.draw_at)} · {e.cartones} cartones de {e.socios} socios</div>
                </div>
                <span className={`bga__pill bga__pill--${ESTADOS[e.status]?.cls || 'neutro'}`}>{ESTADOS[e.status]?.txt || e.status}</span>
              </button>
              {abierta === e.id && <DetalleEdicion token={token} toast={toast} id={e.id}
                onEditar={d => setForm({
                  id: d.id, title: d.title, drawAt: aInputAR(d.draw_at), cutoffAt: aInputAR(d.cutoff_at), opensAt: aInputAR(d.opens_at),
                  prizeLine: String(d.prize_line), prizeBingo: String(d.prize_bingo),
                  bonusPresenceLine: String(d.bonus_presence_line), bonusPresenceBingo: String(d.bonus_presence_bingo),
                  tieMode: d.tie_mode, maxCardsPerMember: d.max_cards_per_member ? String(d.max_cards_per_member) : '', ballSeconds: String(d.ball_seconds),
                })}
                onCambio={cargar} />}
            </div>
          ))}
        </div>
      </section>

      <Ensayos token={token} toast={toast} ensayos={ensayos} onCambio={cargar} />
    </>
  )
}

// How members get cards: visits, points, series size. Changes apply from the next card handed out.
const REGLAS = [
  ['visitasPorCarton', 'Cartón cada N visitas (el 1.º en la 1.ª visita)', 1, 30],
  ['precioPuntos', 'Precio del cartón en puntos (0 = no se vende)', 0, 100000],
  ['pozoBase', 'Pozo: base que pone la sala (puntos)', 0, 10000000],
  ['retornoPct', 'Pozo: % de lo gastado en cartones que vuelve en premios', 0, 100],
  ['lineaPct', 'Pozo: % para la línea (el resto es el bingo)', 0, 100],
  ['topeCompraDia', 'Compra con puntos: tope por día', 0, 50],
  ['topeCompraEdicion', 'Compra con puntos: tope por edición', 0, 500],
  ['tamanoSerie', 'Cartones por serie (múltiplo de 6)', 60, 12000],
]
function ReglasEntrega({ cfg, onGuardar }) {
  const inicial = () => Object.fromEntries(REGLAS.map(([k]) => [k, String(cfg[k])]))
  const [v, setV] = useState(inicial)
  const cambiado = REGLAS.some(([k]) => String(cfg[k]) !== v[k])
  const valido = REGLAS.every(([k, , min, max]) => v[k] !== '' && Number(v[k]) >= min && Number(v[k]) <= max)
  return (
    <section className="ca__bloque">
      <h2 className="ca__bloque-tit">Reglas de entrega</h2>
      <div className="bga__grid">
        {REGLAS.map(([k, label, min, max]) => (
          <label key={k} className="bga__campo">
            <span className="bga__lbl">{label}</span>
            <input type="number" min={min} max={max} value={v[k]} onChange={e => setV(x => ({ ...x, [k]: e.target.value }))} />
          </label>
        ))}
      </div>
      <p className="bga__ayuda">Los premios se pagan en puntos ("$X en puntos"): pozo = base + el % de los puntos gastados en cartones; el resto de esos puntos se retira. El pozo se fija al sellar. Las reglas del pozo se copian a cada edición al crearla.</p>
      <p className="bga__ayuda">Los cartones salen en orden de una serie impresa de antemano (planchas de 6 que cubren del 1 al 90). Si la serie se termina, se abre la siguiente sola. El tamaño nuevo rige desde la próxima serie.</p>
      {cambiado && (
        <div className="bga__fila">
          <button className="ca__btn ca__btn--ok" disabled={!valido} onClick={() => onGuardar(Object.fromEntries(REGLAS.map(([k]) => [k, Number(v[k])])))}>Guardar reglas</button>
          <button className="ca__btn" onClick={() => setV(inicial())}>Descartar</button>
        </div>
      )}
    </section>
  )
}

// Rehearsals: a fake draw (sample cards, fictitious names) to try the hall TV. Never real members.
function Ensayos({ token, toast, ensayos, onCambio }) {
  const [v, setV] = useState({ cartones: '600', segundos: '12' })
  const [creando, setCreando] = useState(false)
  const [verGan, setVerGan] = useState(null)
  async function crear() {
    setCreando(true)
    try {
      const r = await adminBingoCrearEnsayo(token, { cartones: Number(v.cartones), segundos: Number(v.segundos) })
      toast.show(`Ensayo listo (cantada ${r.drawId}): tocá abrir en la lista`)
      onCambio()
    } catch (err) { toast.show(err.message, 'err') }
    finally { setCreando(false) }
  }
  async function borrar(id) {
    try { await adminBingoBorrarEnsayo(token, id); toast.show('Ensayo borrado'); onCambio() }
    catch (err) { toast.show(err.message, 'err') }
  }
  return (
    <section className="ca__bloque">
      <h2 className="ca__bloque-tit">Ensayo en la tele</h2>
      <p className="bga__ayuda">Una cantada de prueba con cartones de ejemplo y nombres ficticios, para probar la tele de la sala. No toca socios ni premios reales.</p>
      <div className="bga__fila">
        <label className="bga__campo"><span className="bga__lbl">Cartones</span><input type="number" min={6} max={4000} value={v.cartones} onChange={e => setV(x => ({ ...x, cartones: e.target.value }))} /></label>
        <label className="bga__campo"><span className="bga__lbl">Segundos por bolilla</span><input type="number" min={6} max={60} value={v.segundos} onChange={e => setV(x => ({ ...x, segundos: e.target.value }))} /></label>
        <button className="ca__btn ca__btn--ok" disabled={creando} onClick={crear}>{creando ? 'Preparando…' : 'Crear ensayo'}</button>
      </div>
      {ensayos.length > 0 && (
        <ul className="bga__datos">
          {ensayos.map(e => (
            <li key={e.id}>{e.title} · {e.draw_status === 'finished' ? 'terminado' : e.balls_called ? `${e.balls_called} bolillas` : 'sin empezar'}
              {' '}{e.draw_id && <a href={`/cantada-tv?draw=${e.draw_id}`} target="_blank" rel="noopener noreferrer">abrir</a>}
              {e.draw_status === 'finished' && <>{' · '}<button className="bga__link" onClick={() => setVerGan(x => x === e.draw_id ? null : e.draw_id)}>ganadores</button>
                {' · '}<a href={`/acta-bingo/${e.id}`} target="_blank" rel="noopener noreferrer">acta</a></>}
              {' · '}<button className="bga__link" onClick={() => borrar(e.id)}>borrar</button>
              {verGan === e.draw_id && <Ganadores token={token} toast={toast} drawId={e.draw_id} />}</li>
          ))}
        </ul>
      )}
    </section>
  )
}

// Winners of a finished draw: confirm who was in the hall (adds the extra), credit the prize
// (creates the prize to collect at the cashier, superadmin) and mark it paid.
function Ganadores({ token, toast, drawId }) {
  const [lista, setLista] = useState(null)
  const [ocupado, setOcupado] = useState(null)
  async function cargar() {
    try { setLista((await adminBingoGanadores(token, drawId)).ganadores) } catch (err) { toast.show(err.message, 'err') }
  }
  useEffect(() => { cargar() }, [drawId]) // eslint-disable-line react-hooks/exhaustive-deps
  async function accion(g, que, body, confirmar) {
    if (confirmar && !window.confirm(confirmar)) return
    setOcupado(g.id)
    try {
      const r = await adminBingoGanador(token, g.id, que, body)
      if (que === 'acreditar') toast.show(`Acreditado: ${enPuntos(r.total)}`)
      await cargar()
    } catch (err) { toast.show(err.message, 'err') }
    finally { setOcupado(null) }
  }
  if (!lista) return <p className="ca__cargando">Cargando ganadores…</p>
  if (!lista.length) return <p className="bga__ayuda">Sin ganadores.</p>
  return (
    <div className="bga__gan">
      <div className="bga__lbl" style={{ marginTop: 12 }}>Ganadores{lista[0].sim ? ' (ensayo: no se acredita nada)' : ' · los puntos se acreditan solos al terminar'}</div>
      {lista.map(g => {
        const total = g.monto + (g.acreditado ? g.bonus : g.presente ? g.extra : 0)
        return (
          <div key={g.id} className="bga__gan-fila">
            <div className="bga__gan-quien">
              <b>{g.premio === 'linea' ? 'LÍNEA' : 'BINGO'}</b> {g.nombre}{g.dni ? ` · DNI ${g.dni}` : ''}
              <small>Cartón {g.serie}-{String(g.numero).padStart(4, '0')} · {enPuntos(total)}{g.presenteSenal ? ' · vino a la sala ese día' : ''}</small>
            </div>
            <label className="bga__gan-check">
              <input type="checkbox" checked={!!g.presente} disabled={!!g.acreditado || g.sim || ocupado === g.id || !g.extra}
                onChange={ev => accion(g, 'presente', { presente: ev.target.checked })} />
              En la sala {g.extra ? `(+${enPuntos(g.extra)})` : '(sin extra)'}
            </label>
            {g.acreditado ? <span className="bga__pill bga__pill--ok">Acreditado</span>
              : <button className="ca__btn ca__btn--ok" disabled={g.sim || ocupado === g.id}
                  onClick={() => accion(g, 'acreditar', null, `¿Acreditar ${enPuntos(total)} a ${g.nombre}? Se suman a su cuenta de Jackpoints.`)}>Acreditar</button>}
          </div>
        )
      })}
    </div>
  )
}

function NombreEditable({ valor, onGuardar }) {
  const [editando, setEditando] = useState(false)
  const [v, setV] = useState(valor)
  return (
    <div className="bga__nombre">
      <span className="bga__lbl">Nombre público</span>
      {editando ? (
        <div className="bga__fila">
          <input value={v} maxLength={60} onChange={e => setV(e.target.value)} autoFocus />
          <button className="ca__btn ca__btn--ok" onClick={() => { onGuardar(v.trim()); setEditando(false) }} disabled={!v.trim()}>Guardar</button>
          <button className="ca__btn" onClick={() => { setV(valor); setEditando(false) }}>Cancelar</button>
        </div>
      ) : (
        <div className="bga__fila"><strong>{valor}</strong><button className="ca__btn" onClick={() => setEditando(true)}>Cambiar</button></div>
      )}
    </div>
  )
}

function FormEdicion({ token, toast, form, setForm, onListo }) {
  const [guardando, setGuardando] = useState(false)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const campo = (k, label, props = {}) => (
    <label className="bga__campo">
      <span className="bga__lbl">{label}</span>
      <input value={form[k]} onChange={e => set(k, e.target.value)} {...props} />
    </label>
  )

  async function guardar() {
    if (!form.title.trim() || !form.drawAt) { toast.show('Completá el nombre y la fecha de la cantada.', 'err'); return }
    const body = {
      title: form.title.trim(), drawAt: desdeInputAR(form.drawAt),
      cutoffAt: desdeInputAR(form.cutoffAt), opensAt: desdeInputAR(form.opensAt),
      bonusPresenceLine: Number(form.bonusPresenceLine || 0), bonusPresenceBingo: Number(form.bonusPresenceBingo || 0),
      tieMode: form.tieMode, maxCardsPerMember: form.maxCardsPerMember === '' ? null : Number(form.maxCardsPerMember),
      ballSeconds: Number(form.ballSeconds),
    }
    setGuardando(true)
    try {
      if (form.id) await adminBingoEditarEdicion(token, form.id, body)
      else await adminBingoCrearEdicion(token, body)
      toast.show(form.id ? 'Edición actualizada' : 'Edición creada')
      onListo()
    } catch (err) { toast.show(err.message, 'err') }
    finally { setGuardando(false) }
  }

  return (
    <div className="bga__form">
      {campo('title', 'Nombre de la edición', { maxLength: 80 })}
      <div className="bga__grid">
        {campo('drawAt', 'Cantada (día y hora)', { type: 'datetime-local' })}
        {campo('cutoffAt', 'Cierre de cartones (vacío = 30 min antes)', { type: 'datetime-local' })}
        {campo('opensAt', 'Desde (vacío = donde cerró la anterior)', { type: 'datetime-local' })}
        {campo('ballSeconds', 'Segundos por bolilla', { type: 'number', min: 6, max: 60 })}
        {campo('bonusPresenceLine', 'Extra si vino a la sala ese día: línea (puntos)', { type: 'number', step: 1000, min: 0 })}
        {campo('bonusPresenceBingo', 'Extra si vino a la sala ese día: bingo (puntos)', { type: 'number', step: 1000, min: 0 })}
        {campo('maxCardsPerMember', 'Tope de cartones por socio (vacío = sin tope)', { type: 'number', min: 1 })}
        <label className="bga__campo">
          <span className="bga__lbl">Si cantan dos a la vez</span>
          <select value={form.tieMode} onChange={e => set('tieMode', e.target.value)}>
            <option value="split">Se divide el premio</option>
            <option value="full_each">Cada uno cobra entero</option>
          </select>
        </label>
      </div>
      <div className="bga__fila">
        <button className="ca__btn ca__btn--ok" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        <button className="ca__btn" onClick={() => setForm(null)}>Cancelar</button>
      </div>
    </div>
  )
}

function DetalleEdicion({ token, toast, id, onEditar, onCambio }) {
  const [d, setD] = useState(null)
  async function cargar() {
    try { setD(await adminBingoEdicion(token, id)) } catch (err) { toast.show(err.message, 'err') }
  }
  useEffect(() => { cargar() }, [id])

  async function sellar() {
    const antes = new Date() < new Date(d.edicion.cutoff_at)
    if (!window.confirm(antes
      ? 'Todavía no llegó el cierre de cartones. ¿Sellar igual? Desde ahora no se entregan más cartones.'
      : '¿Sellar la edición? Se cierran los cartones y se fija el orden de las bolillas.')) return
    try { await adminBingoSellar(token, id, antes); toast.show('Edición sellada: lista para cantar'); await cargar(); onCambio() }
    catch (err) { toast.show(err.message, 'err') }
  }
  async function cancelar() {
    if (!window.confirm('¿Cancelar esta edición? Los cartones quedan guardados pero no se canta.')) return
    try { await adminBingoEditarEdicion(token, id, { status: 'cancelled' }); toast.show('Edición cancelada'); onCambio() }
    catch (err) { toast.show(err.message, 'err') }
  }

  if (!d) return <p className="ca__cargando">Cargando…</p>
  const e = d.edicion, t = d.totales
  return (
    <div className="bga__det">
      <div className="ca__kpis">
        <div className="ca__kpi"><div className="ca__kpi-valor">{t.cartones}</div><div className="ca__kpi-label">Cartones ({t.por_visita} visita · {t.por_puntos} puntos)</div></div>
        <div className="ca__kpi"><div className="ca__kpi-valor">{t.socios}</div><div className="ca__kpi-label">Socios</div></div>
        <div className="ca__kpi"><div className="ca__kpi-valor">{t.hoy}</div><div className="ca__kpi-label">Hoy</div></div>
        <div className="ca__kpi"><div className="ca__kpi-valor">{pesos(e.prize_line)} / {pesos(e.prize_bingo)}</div><div className="ca__kpi-label">Pozo en puntos: línea / bingo{e.pool_pct ? ` (base ${pesos(e.pool_base)} + ${e.pool_pct}%)` : ''}</div></div>
      </div>
      <ul className="bga__datos">
        <li>Recibe cartones desde {fechaTxt(e.opens_at)} hasta {fechaTxt(e.cutoff_at)}</li>
        <li>Cantada: {fechaTxt(e.draw_at)} · {e.ball_seconds} s por bolilla</li>
        <li>Empates: {e.tie_mode === 'split' ? 'se divide el premio' : 'cada uno cobra entero'} · Tope: {e.max_cards_per_member || 'sin tope'}</li>
        <li>Extra si vino a la sala ese día: línea {enPuntos(e.bonus_presence_line)} · bingo {enPuntos(e.bonus_presence_bingo)}</li>
        {(t.prueba > 0 || t.anulados > 0) && <li>Cartones de prueba: {t.prueba} · anulados: {t.anulados} (no participan)</li>}
        {(d.series || []).filter(x => !x.is_test).map(x => (
          <li key={x.serie_no}>Serie {x.serie_no}: entregados {x.entregados} de {x.size} · huella <code title={x.series_hash}>{x.series_hash.slice(0, 16)}…</code></li>
        ))}
      </ul>
      {d.top.length > 0 && (
        <>
          <div className="bga__lbl" style={{ marginTop: 12 }}>Socios con más cartones</div>
          <ol className="bga__top">{d.top.map(r => <li key={r.dni}><span>{r.name}</span><b>{r.cartones}</b></li>)}</ol>
        </>
      )}
      {d.draw && (
        <div className="bga__fila" style={{ marginTop: 14 }}>
          <span>Cantada: {d.draw.status === 'finished' ? 'terminada' : d.draw.status === 'committed' ? 'lista para empezar' : `en curso (${d.draw.balls_called} bolillas)`}</span>
          <a className="ca__btn ca__btn--ok" href={`/cantada-tv?draw=${d.draw.id}`} target="_blank" rel="noopener noreferrer">Abrir la tele</a>
          {d.draw.status === 'finished' && <a className="ca__btn" href={`/acta-bingo/${e.id}`} target="_blank" rel="noopener noreferrer">Acta pública</a>}
        </div>
      )}
      {d.draw?.status === 'finished' && <Ganadores token={token} toast={toast} drawId={d.draw.id} />}
      {e.status === 'open' && (
        <div className="bga__fila" style={{ marginTop: 14 }}>
          <button className="ca__btn" onClick={() => onEditar(e)}>Editar</button>
          <button className="ca__btn ca__btn--ok" onClick={sellar}>Sellar y preparar la cantada</button>
          <button className="ca__btn" onClick={cancelar}>Cancelar edición</button>
        </div>
      )}
    </div>
  )
}
