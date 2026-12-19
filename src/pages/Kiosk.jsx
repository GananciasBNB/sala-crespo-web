import { useState, useEffect, useRef, useCallback } from 'react'
import * as realApi from '../api/client'
import * as demoApi from '../api/kiosk-demo'
import './Kiosk.css'
import KioskKeyboard from './kiosk-keyboard'
import KioskEncuesta from './kiosk-encuesta'
import { sugerencias } from './kiosk-suggest'
import { ArtFortuna, ArtTorneo, ArtCanjes, ArtCarta, ArtVisita, ArtSorteo, IconTicket, IconCopa } from './kiosk-art'
import CofresPopup, { FranjaCofres } from './kiosk-cofres'
import { FranjaBingo, MisCartones, LineaBingoIdle } from './kiosk-bingo'
import { mensajeCompra } from '../lib/bingo'
import KioskSuperclasico, { debeVerSuperclasico } from './kiosk-superclasico'

// Demo mode (/kiosk?demo=1): shareable test link. Same screens, but every call
// goes to an in-browser simulator — no DB writes, no printing, no mails.
const DEMO = demoApi.isKioskDemo()
// /kiosk?demo=1&madre=ver opens the Día de la Madre pop-up straight away (preview, nothing real)
const VER_MADRE = DEMO && new URLSearchParams(window.location.search).get('madre') === 'ver'
// /kiosk?demo=1&super=ver opens the Superclásico pop-up straight away (preview)
const VER_SUPER = DEMO && new URLSearchParams(window.location.search).get('super') === 'ver'
// /kiosk?demo=1&cofre=ver (tap to open) or &cofre=ganaste (weekend) previews 'Días de cofres' (nothing real)
const VER_COFRE = DEMO ? new URLSearchParams(window.location.search).get('cofre') : null
const COFRE_BASE = { nombre: 'Socio', minPts: 100, maxPts: 1000, maxTicket: 20000, abrirHastaTxt: 'jueves 26/11', abreEn: '2026-11-23T12:00:00-03:00' }
const COFRE_PREVIEW = VER_COFRE === 'ganaste'
  ? { ...COFRE_BASE, modo: 'ganaste', pendientes: 1, antesDeAbrir: true, cofres: [{ dia: '2026-11-21', diaTxt: 'sábado', abierto: false }], quedanDiasDeEntrega: ['domingo'] }
  : VER_COFRE === 'hoy'   // one-day edition (group visit), opens next week
    ? { ...COFRE_BASE, modo: 'ganaste', diasEntrega: 1, pendientes: 1, antesDeAbrir: true, cofres: [{ dia: '2026-11-24', diaTxt: 'martes', abierto: false }], quedanDiasDeEntrega: [], abrirDesdeTxt: 'lunes 30/11', abrirHastaTxt: 'jueves 03/12', abreEn: '2026-11-30T12:00:00-03:00' }
  : VER_COFRE === 'ver'
    ? { ...COFRE_BASE, modo: 'abrir', pendientes: 2, cofres: [{ dia: '2026-11-21', diaTxt: 'sábado', abierto: false }, { dia: '2026-11-22', diaTxt: 'domingo', abierto: false }], quedanDiasDeEntrega: [] }
    : null
// /kiosk?demo=1&encuesta=ver logs a test member in and opens 'Contanos de vos' straight away (preview)
const VER_ENCUESTA = DEMO && new URLSearchParams(window.location.search).get('encuesta') === 'ver'
// /kiosk?demo=1&socio=ver logs the test member in and lands on their home screen (add &cofre=ganaste for the chest strip)
const VER_SOCIO = DEMO && new URLSearchParams(window.location.search).get('socio') === 'ver'
const { kioskLookupDni, kioskLogin, kioskSignup, kioskAcceptTerms, clubCreatePin, loyaltyCheckin, getActiveTournament, kioskInscribeTournament, promoUpdateContact, kioskSetBirthday, getLoyaltyMe, getLoyaltyCatalog, redeemLoyaltyReward, getSpinStatus, loyaltyRaffleStatus, loyaltyRaffleTicket, loyaltyRafflePack, pescaEstado, pescaEmpezar, pescaTerminar, pescaRanking, pescaLider, diaMadreEstado, diaMadrePuntos, diaMadreCupon, encuestaEstado, encuestaResponder, bingoMisCartones, bingoComprar, bingoMiQr } = DEMO ? demoApi : realApi
const { API_BASE } = realApi
const kioskKey = DEMO ? () => 'demo' : realApi.kioskKey

// Tótem de autogestión del Sala Crespo Club.
// Flujo DNI-first: DNI → si existe pide PIN (login + check-in), si no registro rápido.
// Pensado para pantalla touch en la sala. Auto-reset por inactividad.
// Ruta: /kiosk (bloqueada en robots, sin link público).

const IDLE_MS = 40000 // vuelve al inicio tras 40s sin tocar
const CARTA_IDLE_MS = 90000 // con la carta abierta se tolera más lectura
const ATTRACT_MS = 180000 // frase de atracción cada 3 min en idle
// Giro Gratuito: 1 giro cada N horas (la matemática/stock diario se define en el
// backend; acá solo corre el contador). DEMO: cooldown en localStorage hasta que
// exista POST /api/loyalty/spin — el estado real SIEMPRE va a ser del servidor.
// Fortuna Dorada: el estado del giro (giros restantes, próxima ventana) vive
// en el SERVIDOR — el kiosk solo lo consulta y muestra el contador.

const TX_LABELS = {
  earn_checkin: 'Puntos por visita', earn_ayb: 'Consumo en barra', earn_birthday: 'Regalo de cumpleaños', earn_cofre: 'Cofre Jackpoints',
  earn_signup_bonus: 'Bienvenida al Club', earn_manual: 'Ajuste del Club', redeem: 'Canje', refund: 'Devolución', expire: 'Vencimiento',
}
function fmtTxFecha(iso) {
  // el backend puede mandar timestamps sin zona: son UTC — sin la 'Z' el
  // navegador los lee como hora local y corre la fecha un día
  const s = String(iso)
  const d = new Date(/Z$|[+-]\d{2}:?\d{2}$/.test(s) ? s : s.replace(' ', 'T') + 'Z')
  return d.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })
}

// 'jueves 29 de octubre a las 21:30' (tournament_date comes in UTC)
function fmtTorneoFecha(iso) {
  if (!iso) return ''
  try {
    const d = new Date(iso)
    const tz = 'America/Argentina/Buenos_Aires'
    const dia = d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz })
    const hora = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz })
    return `${dia.replace(',', '')} a las ${hora}`
  } catch (e) { console.warn('fecha torneo:', e); return '' }
}

// Short form for the tournament card: one line, the cabinet screen has no height to spare
function fmtTorneoCorto(iso) {
  try {
    const tz = 'America/Argentina/Buenos_Aires', d = new Date(iso)
    const dia = d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: tz })
    const hora = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz })
    return `${dia.replace(',', '').replace('-', '/')} · ${hora}`
  } catch (e) { console.warn('fecha torneo:', e); return '' }
}

function fmtCountdown(totalSec) {
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  const p = (n) => String(n).padStart(2, '0')
  return `${h}:${p(m)}:${p(s)}`
}

// Cierre de sesión del Home: contador visible en los últimos 10s, urgente a los
// 5s; cualquier toque lo renueva. Aislado para que su tick no repinte el Home.
const SESION_MS = 40000
// prize tickets expire 7 days after they were won (db.js TICKET_VENCE_DIAS)
const venceEl = (creado) => new Date(new Date(creado).getTime() + 7 * 86400000).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit' })

function SesionTimer({ lastActRef, paused, onExpirar, margen = SESION_MS }) {
  const [rem, setRem] = useState(margen)
  useEffect(() => {
    if (paused) { setRem(margen); return }
    const iv = setInterval(() => {
      const r = margen - (Date.now() - lastActRef.current)
      setRem(r)
      if (r <= 0) onExpirar()
    }, 500)
    return () => clearInterval(iv)
  }, [lastActRef, paused, onExpirar, margen])
  const s = Math.max(0, Math.ceil(rem / 1000))
  if (paused || s > 10) return null
  return (
    <div className="kiosk__sesion kiosk__sesion--urgente">
      Tu sesión se cierra en {s}… ¡tocá la pantalla si necesitás más tiempo!
    </div>
  )
}

// Contador del giro AISLADO: su tick de 1s re-renderiza solo este bloque,
// nunca el Home entero (si viviera arriba, toda la pantalla titila).
// yesterday's sala date in AR time (the sala day changes at 03:00 / 04:00, close enough for a label)
const ayerISO = () => new Date(Date.now() - 3 * 3600e3 - 4 * 3600e3 - 86400e3).toISOString().slice(0, 10)

// Next raffle draw for the fixed reminders: { dia: 'hoy' | 'jueves 29', hora: '23 h', dias: calendar days left }
const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
function fmtSorteo(fecha) {
  const d = new Date(fecha)
  if (!fecha || Number.isNaN(d.getTime()) || d < new Date()) return null
  const ar = new Date(d.getTime() - 3 * 3600e3), hoyAr = new Date(Date.now() - 3 * 3600e3)
  const esHoy = ar.toISOString().slice(0, 10) === hoyAr.toISOString().slice(0, 10)
  const dias = Math.round((Date.parse(ar.toISOString().slice(0, 10)) - Date.parse(hoyAr.toISOString().slice(0, 10))) / 86400e3)
  return { dia: esHoy ? 'hoy' : `${DIAS_SEMANA[ar.getUTCDay()]} ${ar.getUTCDate()}`, hora: `${ar.getUTCHours()} h`, esHoy, dias }
}

// La Gran Pesca: live countdown to the next attempt ("Otro intento en 2:14:05")
function CuentaPesca({ hasta, onFin, soloHora }) {
  const [ahora, setAhora] = useState(Date.now())
  useEffect(() => {
    const iv = setInterval(() => setAhora(Date.now()), 1000)
    return () => clearInterval(iv)
  }, [])
  const s = Math.max(0, Math.ceil((new Date(hasta).getTime() - ahora) / 1000))
  useEffect(() => { if (s === 0 && onFin) onFin() }, [s === 0]) // eslint-disable-line react-hooks/exhaustive-deps
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), seg = s % 60
  const hora = `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(seg).padStart(2, '0')}`
  return soloHora ? <>{hora}</> : <>OTRO INTENTO EN {hora}</>
}

function FortunaEstado({ token, refreshKey, onJugar, art }) {
  const [st, setSt] = useState(null) // { left, nextAt, porVentana } — del servidor
  const [cd, setCd] = useState(0)
  useEffect(() => {
    if (!token) return
    let vivo = true
    getSpinStatus(token).then(s => { if (vivo) setSt(s) }).catch(() => { if (vivo) setSt(null) })
    return () => { vivo = false }
  }, [token, refreshKey])
  useEffect(() => {
    if (!st?.nextAt) { setCd(0); return }
    const leer = () => {
      const s = Math.max(0, Math.ceil((new Date(st.nextAt).getTime() - Date.now()) / 1000))
      setCd(s)
      if (s <= 0) setSt(x => x ? { ...x, left: x.porVentana || 2, nextAt: null } : x)
    }
    leer()
    const iv = setInterval(leer, 1000)
    return () => clearInterval(iv)
  }, [st?.nextAt]) // eslint-disable-line react-hooks/exhaustive-deps
  const left = st?.left ?? 2
  const porVentana = st?.porVentana || 2
  if (left <= 0 && cd > 0) return (
    <>
      <div className="kiosk__hub-sub kiosk__hub-sub--antes">Próxima ronda de {porVentana} giros gratis en:</div>
      <div className="kiosk__hub-countdown">{fmtCountdown(cd)}</div>
      <div className="kiosk__hub-sub">Cada 3 horas, nuevos premios</div>
      {art}
    </>
  )
  return (
    <>
      <div className="kiosk__hub-sub">
        {left === 1 ? '¡Te queda 1 giro en esta ronda!' : `Tenés ${left} giros gratis · premios y puntos`}
      </div>
      {art}
      {/* pulses like La Gran Pesca's JUGAR: this button only shows while there are spins left */}
      <button className="kiosk__cta kiosk__cta--hub kiosk__cta--late" onClick={onJugar}>JUGÁ AHORA</button>
    </>
  )
}

// ── Voz de la máquina (MP3s pregrabados con ElevenLabs en /kiosk-audio) ──
// Un solo canal: la máquina dice una cosa a la vez. Si falta un audio o el
// navegador lo bloquea, la UI sigue muda pero funcional (nunca romper el flujo).
// Música ambiente del Club (neutra, NO la oriental del slot): suena en toda la
// app y se pausa mientras Fortuna Dorada está abierta (el juego tiene la suya).
let musicaClub = null
const MUSICA_VOL = 0.1   // colchon de fondo: audible sin tapar las voces
// Christmas season (Dec 1 - Jan 6): the sala terminal plays the Christmas track (a bit quieter file, so slightly more volume)
const ES_NAVIDAD = (() => { const d = new Date(); return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6) })()
let musicaSrc = ES_NAVIDAD ? '/kiosk-audio/musica-evento-navidad.mp3' : '/kiosk-audio/musica-club-tropical-v2.mp3'
let musicaVol = ES_NAVIDAD ? 0.12 : MUSICA_VOL
// the event terminal plays its own track (rock, louder: it is outdoors); the sala keeps the club music
function musicaClubFuente(src, vol) {
  if (src === musicaSrc) return
  musicaSrc = src; musicaVol = vol
  try {
    if (!musicaClub) return
    const sonaba = !musicaClub.paused
    musicaClub.pause(); musicaClub.src = src; musicaClub.volume = vol
    if (sonaba) { const p = musicaClub.play(); if (p) p.catch(err => console.warn('musica del evento bloqueada:', err && err.name)) }
  } catch (err) { console.warn('musica del evento:', err) }
}
function musicaClubPlay() {
  try {
    if (!musicaClub) {
      musicaClub = new Audio(musicaSrc)
      musicaClub.loop = true; musicaClub.volume = musicaVol
      musicaClub.preload = 'auto'
    }
    if (!musicaClub.paused) return
    const p = musicaClub.play()
    if (p) p.catch(err => console.warn('musica del club bloqueada:', err && err.name))
  } catch { /* sin audio no es fatal */ }
}
function musicaClubPause() { try { if (musicaClub) musicaClub.pause() } catch { /* idem */ } }

// Día de la Madre: soft celebration music under the pop-up (the club music pauses meanwhile)
let musicaMadre = null, madrePendiente = false   // pendiente: the browser blocked autoplay, start on the first tap
function musicaMadrePlay() {
  try {
    if (!musicaMadre) { musicaMadre = new Audio('/kiosk-audio/musica-dia-madre.mp3'); musicaMadre.volume = 0.32; musicaMadre.preload = 'auto' }   // volume under the voice, like the club music
    musicaMadre.currentTime = 0
    const p = musicaMadre.play()
    if (p) p.then(() => { madrePendiente = false }).catch(err => { madrePendiente = true; console.warn('musica dia de la madre bloqueada:', err && err.name) })
  } catch { /* sin audio no es fatal */ }
}
function musicaMadreStop() { try { if (musicaMadre) { musicaMadre.pause(); musicaMadre.currentTime = 0 } } catch { /* idem */ } }

// Audio del kiosk: Chrome bloquea el play() cuando pasó demasiado tiempo desde
// el último toque (por ejemplo tras esperar al servidor en el login). Por eso
// los MP3 se precargan y se "desbloquean" con el primer toque de la pantalla:
// un play+pause en silencio deja a cada archivo habilitado para después.
// Redemption voice lines: two takes per catalog category, picked at random.
// Unknown categories fall back to the generic 'sin_alcohol' takes.
const CANJE_CATS = ['sin_alcohol', 'cerveza', 'trago', 'comida', 'ticket']
const CANJE_VOCES = CANJE_CATS.flatMap(c => [`canje-${c}-1`, `canje-${c}-2`])
function vozCanje(category) {
  const cat = CANJE_CATS.includes(category) ? category : 'sin_alcohol'
  return `canje-${cat}-${Math.random() < 0.5 ? 1 : 2}`
}
const VOCES = ['atraccion-1', 'atraccion-2', 'atraccion-3', 'atraccion-4', 'checkin',
  'cumple', 'cumple-guardado', 'nuevo-socio', 'cupon', 'cupones-pack', 'torneo-inscripto', 'canjes', 'carta', 'mis-datos', 'movimientos', 'cortesia-email', 'despedida', ...CANJE_VOCES, 'ya-checkin', 'ui-tap']
const poolVoz = {}
function audioDe(name) {
  let a = poolVoz[name]
  if (!a) { a = new Audio(`/kiosk-audio/${name}.mp3`); a.preload = 'auto'; poolVoz[name] = a }
  return a
}
VOCES.forEach(audioDe)
let audioListo = false
function desbloquearAudio() {
  if (audioListo) return
  audioListo = true
  // muted (no volume 0): con volumen algunos navegadores dejan escapar un
  // fragmento audible antes de silenciar, y se escuchaba todo junto
  const aDesbloquear = [...Object.values(poolVoz)]
  if (musicaClub && musicaClub.paused) aDesbloquear.push(musicaClub)
  aDesbloquear.forEach(a => {
    if (!a.paused) return   // ya esta sonando: no tocarla
    if (DEMO) {
      // Demo on phones: play() resolves only after the file downloads, and some
      // mobile browsers let the muted clip be heard for a moment. Starting and
      // stopping in the same tick unlocks the element without any sound.
      a.muted = true
      const p = a.play()
      a.pause()
      if (p) p.catch(() => {}).finally(() => { a.muted = false })
      else a.muted = false
      return
    }
    a.muted = true
    const p = a.play()
    if (p) p.then(() => { a.pause(); a.currentTime = 0; a.muted = false })
           .catch(() => { a.muted = false })
    else a.muted = false
  })
}

let vozActual = null
function voz(name, vol = 0.95) {
  try {
    if (vozActual && !vozActual.paused) { vozActual.pause(); vozActual.currentTime = 0 }
    const a = audioDe(name)
    a.volume = vol
    try { a.currentTime = 0 } catch { /* aún sin metadata */ }
    vozActual = a
    const p = a.play()
    if (p) p.catch(err => console.warn('voz', name, 'bloqueada:', err && err.name))
  } catch { /* sin audio no es error fatal */ }
}

// Plays a line right after the one that is sounding (e.g. check-in, then birthday)
function vozDespues(name, vol = 0.95) {
  const prev = vozActual
  if (!prev || prev.paused || prev.ended) { voz(name, vol); return }
  prev.addEventListener('ended', () => voz(name, vol), { once: true })
}

// Torta de cumpleaños (SVG inline en dorado, sin emojis)
function IconoTorta({ size = 40 }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" style={{ flexShrink: 0 }}>
      <defs><linearGradient id="kTortaG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff1b8" /><stop offset=".55" stopColor="#f0d275" /><stop offset="1" stopColor="#b8923e" /></linearGradient></defs>
      <path d="M32 6c3 4 4 7 0 10c-4-3-3-6 0-10z" fill="#ffb347" />
      <rect x="30" y="16" width="4" height="10" rx="1.5" fill="#fdf6e6" />
      <rect x="10" y="26" width="44" height="14" rx="4" fill="url(#kTortaG)" />
      <path d="M10 33c4 4 7 4 11 0s7-4 11 0s7 4 11 0s7-4 11 0" fill="none" stroke="#8e1b2b" strokeWidth="2.5" />
      <rect x="6" y="40" width="52" height="16" rx="4" fill="url(#kTortaG)" />
      <path d="M6 47c4 4 8 4 13 0s9-4 13 0s9 4 13 0s9-4 13 0" fill="none" stroke="#8e1b2b" strokeWidth="2.5" />
      <rect x="2" y="56" width="60" height="4" rx="2" fill="#c9a84c" />
    </svg>
  )
}

function Numpad({ onDigit, onBack, onClear }) {
  const tap = (fn) => () => { voz('ui-tap', 0.45); fn() }
  return (
    <div className="kiosk-pad">
      {['1','2','3','4','5','6','7','8','9'].map(k => (
        <button key={k} className="kiosk-pad__key" onClick={tap(() => onDigit(k))}>{k}</button>
      ))}
      <button className="kiosk-pad__key kiosk-pad__key--sec" onClick={tap(onClear)}>C</button>
      <button className="kiosk-pad__key" onClick={tap(() => onDigit('0'))}>0</button>
      <button className="kiosk-pad__key kiosk-pad__key--sec" onClick={tap(onBack)}>⌫</button>
    </div>
  )
}

// Copa de cortesía (SVG inline, nada de emojis)
// Día de la Madre: two champagne flutes toasting, in gold, with bubbles and a sparkle
function CopasBrindis() {
  return (
    <svg viewBox="0 0 100 80" className="kiosk__copas" aria-hidden="true">
      <defs>
        <linearGradient id="cbOro" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff6cf" /><stop offset=".5" stopColor="#f0d275" /><stop offset="1" stopColor="#b8862e" /></linearGradient>
        <linearGradient id="cbVino" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffe9a8" /><stop offset="1" stopColor="#e9b04a" /></linearGradient>
      </defs>
      <g className="kiosk__copa kiosk__copa--izq">
        <path d="M27 8 h16 l-2.6 32 a5.4 5.4 0 0 1 -10.8 0 z" fill="rgba(255,255,255,.07)" stroke="url(#cbOro)" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M28.1 18 h13.8 l-2 21.5 a4.9 4.9 0 0 1 -9.8 0 z" fill="url(#cbVino)" opacity=".92" />
        <line x1="35" y1="45" x2="35" y2="68" stroke="#e9c35a" strokeWidth="2.6" strokeLinecap="round" />
        <ellipse cx="35" cy="70" rx="8" ry="2.4" fill="url(#cbOro)" />
        <circle cx="33" cy="30" r="1.1" fill="#fffbe8" /><circle cx="36.5" cy="25" r=".9" fill="#fffbe8" /><circle cx="35" cy="35" r=".8" fill="#fffbe8" />
      </g>
      <g className="kiosk__copa kiosk__copa--der">
        <path d="M57 8 h16 l-2.6 32 a5.4 5.4 0 0 1 -10.8 0 z" fill="rgba(255,255,255,.07)" stroke="url(#cbOro)" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M58.1 18 h13.8 l-2 21.5 a4.9 4.9 0 0 1 -9.8 0 z" fill="url(#cbVino)" opacity=".92" />
        <line x1="65" y1="45" x2="65" y2="68" stroke="#e9c35a" strokeWidth="2.6" strokeLinecap="round" />
        <ellipse cx="65" cy="70" rx="8" ry="2.4" fill="url(#cbOro)" />
        <circle cx="63" cy="30" r="1.1" fill="#fffbe8" /><circle cx="66.5" cy="25" r=".9" fill="#fffbe8" /><circle cx="65" cy="35" r=".8" fill="#fffbe8" />
      </g>
      <g className="kiosk__copa-chispa">
        <path d="M50 1.5 l1.7 4.6 4.6 1.7 -4.6 1.7 -1.7 4.6 -1.7 -4.6 -4.6 -1.7 4.6 -1.7 z" fill="#fff3c4" />
        <circle cx="41" cy="6" r="1.2" fill="#fff3c4" /><circle cx="59" cy="5" r="1" fill="#fff3c4" /><circle cx="44" cy="13" r=".9" fill="#fff3c4" /><circle cx="56" cy="13" r=".9" fill="#fff3c4" />
      </g>
    </svg>
  )
}

function IconoBebida() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M4 3h16l-6.9 9.2V19h3.4v2H7.5v-2h3.4v-6.8L4 3zm3.9 2 1.5 2h5.2l1.5-2H7.9z" fill="currentColor" />
      <circle cx="17.5" cy="4.6" r="1.1" fill="currentColor" />
    </svg>
  )
}

// Signup rules (same as the backend): first + last name, and a phone with area code
const nombreCompleto = (n) => String(n || '').trim().split(/\s+/).filter(w => w.length >= 2).length >= 2
// digits still missing to reach area code + number (10); 0 while short-empty or complete
const telFaltan = (t) => { const d = String(t || '').replace(/\D/g, '').length; return d >= 3 && d < 10 ? 10 - d : 0 }
const telValido = (t) => { const d = String(t || '').replace(/\D/g, ''); return d.length >= 10 && d.length <= 13 }

function Dots({ value, len }) {
  return (
    <div className="kiosk-dots">
      {Array.from({ length: len }).map((_, i) => (
        <span key={i} className={`kiosk-dots__d ${i < value.length ? 'on' : ''}`} />
      ))}
    </div>
  )
}

export default function Kiosk() {
  const [screen, setScreen] = useState('idle') // idle | dni | pin | register | done
  // Auto-update: every 5 min compare the deployed bundle with the one running; when it changed, reload
  // as soon as the machine sits idle on the attract screen (never in the middle of a member's session).
  const [hayVersionNueva, setHayVersionNueva] = useState(false)
  useEffect(() => {
    if (DEMO) return
    const actual = document.querySelector('script[src*="/assets/index-"]')?.getAttribute('src')
    if (!actual) return
    const revisar = async () => {
      try {
        const html = await fetch(`/kiosk?v=${Date.now()}`, { cache: 'no-store' }).then(r => r.text())
        const nuevo = (html.match(/\/assets\/index-[\w-]+\.js/) || [])[0]
        if (nuevo && !actual.endsWith(nuevo)) setHayVersionNueva(true)
      } catch (err) { console.warn('auto-update:', err) }
    }
    const t = setInterval(revisar, 5 * 60 * 1000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    if (!hayVersionNueva || screen !== 'idle') return
    const t = setTimeout(() => window.location.reload(), 3000)   // still idle 3 s later
    return () => clearTimeout(t)
  }, [hayVersionNueva, screen])
  const [dni, setDni] = useState('')
  const [pin, setPin] = useState('')
  const [player, setPlayer] = useState(null)
  const [balance, setBalance] = useState(0)
  const [checkin, setCheckin] = useState(null)
  // Cumpleaños: el socio lo carga una vez desde la burbuja de la Home (DDMMAAAA)
  const [showCumple, setShowCumple] = useState(false)
  // "Contanos de vos": profile questions for points (the server sends the pending ones)
  const [showEncuesta, setShowEncuesta] = useState(false)
  const [encuesta, setEncuesta] = useState(null)
  const [encTexto, setEncTexto] = useState('')
  const [encCampo, setEncCampo] = useState(null)   // { modo, label, ph } of the field being typed
  // Día de la Madre 2026: pop-up for women at login (points credited when it opens, coupon on tap)
  const [madre, setMadre] = useState(null)
  const [cofreInfo, setCofreInfo] = useState(null)   // member's chests for the home-screen strip
  const [cofre, setCofre] = useState(!VER_SOCIO && COFRE_PREVIEW && { ...COFRE_PREVIEW, abriendo: null, sumados: 0, error: '' })     // Días de cofres: earned today or waiting to be opened
  const [bingoInfo, setBingoInfo] = useState(null)   // Bingo Jackpoints: this member's cards for the next draw
  const [showBingo, setShowBingo] = useState(false)
  const [bingoNuevo, setBingoNuevo] = useState(null)   // card just bought (highlighted like today's visit card)
  const [bingoComprando, setBingoComprando] = useState(false)
  const [bingoIdle, setBingoIdle] = useState(null)   // attract-screen line (only when the bingo is on)
  const [regalo, setRegalo] = useState(null)   // promo ticket waiting for this member (Monday to Thursday)
  const [superclasico, setSuperclasico] = useState(VER_SUPER)
  // preview: a first tap opens it, so the browser lets the music and the greeting play like at the cabinet
  const [verMadreBoton, setVerMadreBoton] = useState(VER_MADRE)
  function abrirVistaPreviaMadre() {
    setVerMadreBoton(false)
    setMadre({ nombre: 'Ana', puntos: 2000, contador: 0 })
    setTimeout(() => voz('dia-madre'), 1100)
  }   // { nombre, puntos, cuponImpreso, imprimiendo, listo, error }
  const [cumpleDigits, setCumpleDigits] = useState('')
  const [cumpleBusy, setCumpleBusy] = useState(false)
  const [cumpleErr, setCumpleErr] = useState('')
  const [cumpleListo, setCumpleListo] = useState(false) // saved this session
  const [cumpleGracias, setCumpleGracias] = useState(false) // confirmation popup
  const [reg, setReg] = useState({ name: '', tel: '', email: '' })
  const [kb, setKb] = useState(null) // field the on-screen keyboard is typing into (see KB below)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [regErr, setRegErr] = useState(null) // { campo, msg }: sign-up field with a problem
  const [lookup, setLookup] = useState(null) // respuesta del lookup-dni (estado torneo, tel, email)
  const [tourney, setTourney] = useState(null)
  const [tourneyReg, setTourneyReg] = useState(null)
  const [tourneyBusy, setTourneyBusy] = useState(false)
  const [showTorneoOk, setShowTorneoOk] = useState(false)
  const [showCarta, setShowCarta] = useState(false)
  const [showGiro, setShowGiro] = useState(false)
  // La Gran Pesca: daily game in an iframe; this page owns the session and talks to the server
  const [showPesca, setShowPesca] = useState(false)
  const [pescaInfo, setPescaInfo] = useState(null)
  const pescaInfoRef = useRef(null)
  const [ranking, setRanking] = useState(null)   // open ranking sheet (null = closed)
  const [liderPesca, setLiderPesca] = useState(null)
  const [sorteoIdle, setSorteoIdle] = useState(null)   // { fecha, monto }: next draw for the attract screen
  const [showMovs, setShowMovs] = useState(false)
  const [showCanjes, setShowCanjes] = useState(false)
  const [canjeTab, setCanjeTab] = useState('tickets')
  const idleTimer = useRef(null)
  // ref (no estado): los toques renuevan la sesión SIN re-renderizar la pantalla
  const lastActRef = useRef(Date.now())
  // Puerta escondida: 5 toques rápidos en el logo (pantalla de atracción) -> /admin
  const adminTaps = useRef({ n: 0, t: 0 })
  function tapSecreto(e) {
    e.stopPropagation()
    const ahora = Date.now()
    if (ahora - adminTaps.current.t > 4000) adminTaps.current.n = 0
    adminTaps.current.t = ahora
    adminTaps.current.n += 1
    if (adminTaps.current.n >= 5 && !DEMO) window.location.href = '/admin'
  }

  const reset = useCallback(() => {
    setScreen('idle'); setDni(''); setPin(''); setPlayer(null); setBalance(0); setConfirmar(null)
    setCheckin(null); setReg({ name: '', tel: '', email: '' }); setErr(''); setRegErr(null); setKb(null); setBusy(false)
    setTourney(null); setTourneyReg(null); setTourneyBusy(false); setShowTorneoOk(false); setShowCarta(false); setShowGiro(false); setShowPesca(false); setRanking(null); setPescaInfo(null)
    setShowPremios(false); setPremios([]); setPremioNuevo(false); premiosPrev.current = null
    setShowMovs(false); setShowCanjes(false); setMovs([]); setCanjeados({}); setBusyReward(null); setGiroJugado(false); setPescaTerminada(false); setCuponEstado(''); setLookup(null)
    setShowDatos(false); setDatosForm({ tel: '', email: '' }); setDatosOk(false); setDatosBusy(false)
    setSuperclasico(false); setMadre(null); setRegalo(null); setCofre(null); setCofreInfo(null); setBingoInfo(null); setShowBingo(false); setBingoNuevo(null); setBingoComprando(false); setShowEncuesta(false); setEncuesta(null); setEncTexto(''); setEncCampo(null); setShowCumple(false); setCumpleDigits(''); setCumpleBusy(false); setCumpleErr(''); setCumpleListo(false); setCumpleGracias(false)
  }, [])

  // Vinculación de la máquina: una sola vez, abrir /kiosk?key=LLAVE en el
  // gabinete guarda la llave (queda en el perfil de Chrome) y se limpia la URL.
  useEffect(() => {
    try {
      const k = new URLSearchParams(window.location.search).get('key')
      if (k && !DEMO) {
        localStorage.setItem('kiosk_key', k)
        window.history.replaceState({}, '', window.location.pathname)
      }
    } catch { /* sin storage */ }
  }, [])
  const vinculada = !!kioskKey()
  // Event terminal (a notebook outside the sala, no printer): prizes are collected in the sala by DNI
  const [terminal, setTerminal] = useState(null)
  useEffect(() => {
    if (DEMO || !vinculada || !realApi.kioskTerminal) return
    realApi.kioskTerminal().then(setTerminal).catch(e => console.warn('kiosk terminal:', e.message))
  }, [vinculada])
  const evento = terminal?.terminal === 'evento'
  // Christmas season (Dec 1 - Jan 6): the event terminal plays the Christmas track instead of the rock one
  useEffect(() => {
    if (!evento) return
    const d = new Date(), navidad = d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6)
    musicaClubFuente(navidad ? '/kiosk-audio/musica-evento-navidad.mp3' : '/kiosk-audio/musica-evento-rock.mp3', 0.3)
  }, [evento])
  // Event terminal: no printed coupon, so what the member won is shown on screen (code + where to collect)
  const [premios, setPremios] = useState([])
  const [showPremios, setShowPremios] = useState(false)
  const [premioNuevo, setPremioNuevo] = useState(false)
  const premiosPrev = useRef(null)   // pending prizes seen so far in this session (null = not loaded yet)

  // Shrink the visible screen just enough to fit the window, whatever its size: the sala cabinet has no
  // scroll, so a member home with extra rows (chests, birthday, notices) used to lose the logo or the
  // logout button off the edges. Demo, event notebook and sala cabinet all fit. Phones keep scrolling.
  useEffect(() => {
    const pick = () => document.querySelector('.kiosk > .kiosk__idle, .kiosk > .kiosk__step, .kiosk > .kiosk__done')
    const fit = () => {
      const k = document.querySelector('.kiosk'); const c = pick()
      if (!k || !c) return
      c.style.zoom = ''
      if (window.innerWidth <= 700) return
      const cs = getComputedStyle(k)
      const avail = k.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 8
      const need = c.scrollHeight
      if (need > avail) c.style.zoom = String(Math.max(evento ? 0.42 : 0.5, avail / need))
    }
    const t1 = setTimeout(fit, 50); const t2 = setTimeout(fit, 600)
    window.addEventListener('resize', fit)
    const c = pick(); const ro = c && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (!c.style.zoom) fit() }) : null
    if (ro && c) ro.observe(c)
    return () => { clearTimeout(t1); clearTimeout(t2); window.removeEventListener('resize', fit); if (ro) ro.disconnect() }
  }) // runs after every render: cheap, and catches cards that grow (torneo, giros)

  // Auto-reset por inactividad en pantallas de trámite (dni/pin/registro).
  // El Home tiene su propio SesionTimer con contador visible; los overlays
  // (juego/carta/canjes) lo pausan y al cerrarse renuevan la actividad.
  useEffect(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current)
    if (screen !== 'idle' && screen !== 'done') idleTimer.current = setTimeout(reset, IDLE_MS)
    return () => idleTimer.current && clearTimeout(idleTimer.current)
  }, [screen, dni, pin, reg, reset])
  useEffect(() => { lastActRef.current = Date.now() }, [screen, showCarta, showMovs, showCanjes, showGiro, showPesca, ranking, showEncuesta, showPremios, showBingo])
  // a prize won on the event terminal: as soon as the game closes, show it (there is no paper)
  useEffect(() => {
    if (evento && premioNuevo && !showGiro && !showPesca) { setShowPremios(true); setPremioNuevo(false) }
  }, [evento, premioNuevo, showGiro, showPesca])

  // Música del Club: arranca al cargar (con el flag de kiosk) o al primer toque;
  // se pausa mientras el juego está abierto y vuelve al cerrarlo.
  useEffect(() => {
    if (showGiro || showPesca || madre) musicaClubPause()   // the games and the Día de la Madre pop-up bring their own music
    else musicaClubPlay()
  }, [showGiro, showPesca, !!madre]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (madre) musicaMadrePlay(); else musicaMadreStop()
  }, [!!madre]) // eslint-disable-line react-hooks/exhaustive-deps

  // Diálogo con Fortuna Dorada (iframe): al abrirse pide init (le pasamos el
  // token para que gire contra el servidor); cada giro jugado refresca el
  // estado y, agotada la ventana, se destaca el "Volver al Club".
  const [giroJugado, setGiroJugado] = useState(false)
  const [pescaTerminada, setPescaTerminada] = useState(false)   // the game ended: highlight the way back
  const [spinRefresh, setSpinRefresh] = useState(0)
  useEffect(() => {
    function onMsg(e) {
      if (!e?.data?.tipo) return
      if (e.data.tipo === 'listo' && player?.token && !DEMO) {
        try { e.source.postMessage({ tipo: 'init', token: player.token, apiBase: API_BASE, kioskKey: kioskKey(), sinImpresora: evento }, '*') } catch { /* iframe cerrado */ }
      }
      if (e.data.tipo === 'actividad') { lastActRef.current = Date.now(); return }
      // La Gran Pesca: the game asks, this page calls the server with the member's session
      if (String(e.data.tipo).startsWith('pesca-') && player?.token) {
        lastActRef.current = Date.now()
        const responder = (datos) => { try { e.source.postMessage({ respuestaPesca: true, id: e.data.id, ...datos }, '*') } catch (err) { console.warn('pesca: iframe cerrado', err) } }
        if (e.data.tipo === 'pesca-listo') { try { e.source.postMessage({ tipo: 'pesca-estado', ...(pescaInfoRef.current || {}), sinImpresora: evento, rankingPesos: evento ? (terminal.rankingPesos || 0) : 0 }, '*') } catch (err) { console.warn(err) } }
        else if (e.data.tipo === 'pesca-empezar') {
          setPescaTerminada(false)
          pescaEmpezar(player.token).then(r => responder({ ok: true, ...r }))
            .catch(err => responder({ ok: false, error: err.body?.error === 'sin_intentos' ? 'sin_intentos' : 'error', proximoIntento: err.body?.proximoIntento || null }))
        } else if (e.data.tipo === 'pesca-terminar') {
          setPescaTerminada(true)
          const { token, puntaje, atrapados, mejorRacha, dorados } = e.data
          pescaTerminar(player.token, { token, puntaje, atrapados, mejorRacha, dorados, especialAtrapado: e.data.especialAtrapado === true })
            // a points fish is credited on the server: bring balance and movements up to date (like Fortuna does)
            .then(r => { responder({ ok: true, ...r }); refrescarPesca(); if (r?.premioEspecial) refrescarCuenta() })
            .catch(err => { console.error('pesca terminar:', err); responder({ ok: false }) })
        } else if (e.data.tipo === 'pesca-ranking') { setShowPesca(false); abrirRanking() }
        return
      }
      if (e.data.tipo === 'giro-jugado' && player) {
        if (DEMO) demoApi.registerDemoSpin(player.token, e.data.premio)
        setSpinRefresh(k => k + 1)
        if (typeof e.data.left === 'number' && e.data.left <= 0) setGiroJugado(true)
        if (e.data.premio) refrescarCuenta() // premio en puntos -> saldo y movimientos al día
      }
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [player, evento]) // eslint-disable-line react-hooks/exhaustive-deps

  // Home del socio: torneo activo (para la inscripción 1-toque). Si el lookup
  // ya dijo que está inscripto, la tarjeta lo refleja sin que tenga que tocar.
  useEffect(() => {
    if (screen !== 'done') return
    getActiveTournament().then(r => setTourney(r?.active || r?.tournament || null)).catch(() => setTourney(null))
    if (lookup?.tournament?.registered) {
      setTourneyReg({ alreadyRegistered: true, registrationNo: lookup.tournament.registrationNo })
    }
  }, [screen]) // eslint-disable-line react-hooks/exhaustive-deps

  const SOLO_EN_SALA = 'Esto solo se puede hacer en la Máquina del Club, en la sala.'
  async function inscribirTorneo() {
    if (!player || tourneyBusy) return
    if (!vinculada) { setErr(SOLO_EN_SALA); return }
    // Modo prueba (/kiosk?test=1): simula la inscripción sin tocar la base real
    if (new URLSearchParams(window.location.search).has('test')) {
      setTourneyReg({ ok: true, registrationNo: 99 })
      setShowTorneoOk(true)
      voz('torneo-inscripto')
      return
    }
    setTourneyBusy(true); setErr('')
    try {
      const r = await kioskInscribeTournament({ dni: player.dni || dni, name: player.name, tel: player.tel || lookup?.player?.tel || '', email: player.email || lookup?.player?.email || '' })
      setTourneyReg(r)
      setShowTorneoOk(true)
      voz('torneo-inscripto')
    } catch (e) {
      console.error('inscripcion torneo:', e)
      setErr(e.status === 403 ? e.message : 'No pudimos completar tu inscripción. Consultá en la barra.')
    } finally { setTourneyBusy(false) }
  }

  async function refrescarPesca() {
    if (!player?.token) return
    try { const r = await pescaEstado(player.token); pescaInfoRef.current = r; setPescaInfo(r) }
    catch (e) { console.warn('pesca estado:', e.message) }
  }
  async function abrirRanking() {
    if (!player?.token) return
    try { setRanking(await pescaRanking(player.token)) }
    catch (e) { console.warn('pesca ranking:', e.message); setErr('No pudimos cargar el ranking. Probá de nuevo.') }
  }
  function jugarPesca() {
    if (!vinculada && !DEMO) { setErr(SOLO_EN_SALA); return }
    setShowPesca(true)
  }
  useEffect(() => { if (screen === 'done' && player?.token) refrescarPesca() }, [screen, player?.token]) // eslint-disable-line react-hooks/exhaustive-deps
  // leader of tonight on the attract screen (refreshes every minute while idle)
  useEffect(() => {
    if (screen !== 'idle' || (!vinculada && !DEMO)) return
    let vivo = true
    const cargar = () => pescaLider().then(r => { if (vivo) { setLiderPesca(r?.lider || null); setSorteoIdle(r?.sorteo || null); setBingoIdle(r?.bingo || null) } }).catch(e => console.warn('pesca lider:', e.message))
    cargar(); const iv = setInterval(cargar, 60000)
    return () => { vivo = false; clearInterval(iv) }
  }, [screen]) // eslint-disable-line react-hooks/exhaustive-deps

  const [demoGiros, setDemoGiros] = useState(3)
  function jugarGiro() {
    if (DEMO && player?.token) setDemoGiros(demoApi.demoSpinsLeft(player.token))
    setShowGiro(true) // el juego pide init y gira contra el servidor
  }

  // Movimientos y Canjes: dos mundos separados (extracto vs catálogo)
  const [movs, setMovs] = useState([])
  const [rewards, setRewards] = useState([])
  const [busyReward, setBusyReward] = useState(null)
  const [canjeados, setCanjeados] = useState({}) // rewardId -> true (canje pedido en esta sesión)
  function refrescarCuenta() {
    if (!player?.token) return
    getLoyaltyMe(player.token).then(me => {
      setMovs(me.transactions || [])
      if (typeof me.balance === 'number') setBalance(me.balance)
      const pend = (me.pending || []).filter(p => p.code)
      setPremios(pend)
      if (premiosPrev.current !== null && pend.length > premiosPrev.current) setPremioNuevo(true)
      premiosPrev.current = pend.length
    }).catch(() => {})
  }
  function abrirMovs() {
    voz('movimientos')
    setShowMovs(true)
    refrescarCuenta()
  }
  // "Te alcanza para…" on the redeem card: the catalog loads with the member home so the card
  // can name the best thing the balance already buys, or how much is missing for the cheapest
  useEffect(() => {
    if (screen !== 'done') return
    getLoyaltyCatalog().then(c => setRewards((c.rewards || []).sort((a, b) => a.points - b.points))).catch(e => console.warn('catalogo:', e.message))
  }, [screen]) // eslint-disable-line react-hooks/exhaustive-deps
  const canjesCatalogo = rewards.filter(r => r.active !== false && r.points > 0)
  const mejorQueAlcanza = canjesCatalogo.filter(r => r.points <= balance).pop()
  const masBarato = canjesCatalogo[0]
  const alcanceCanje = mejorQueAlcanza ? { alcanza: true, nombre: mejorQueAlcanza.name }
    : masBarato ? { alcanza: false, nombre: masBarato.name, faltan: masBarato.points - balance } : null
  function abrirCanjes() {
    setShowCanjes(true)
    voz('canjes')
    refrescarCuenta()
    getLoyaltyCatalog().then(c => setRewards((c.rewards || []).sort((a, b) => a.points - b.points))).catch(() => {})
  }
  // Todo lo que descuenta puntos pide un segundo toque: en una pantalla táctil
  // un roce alcanza para "canjear" sin querer.
  const [confirmar, setConfirmar] = useState(null) // { titulo, texto, okLabel, onOk }
  // Bases de Jackpoints: el alta exige aceptarlas; los socios anteriores las
  // aceptan una vez al entrar. Se pueden leer completas en una ventana.
  const [aceptoBases, setAceptoBases] = useState(false)
  const [verBases, setVerBases] = useState(false)
  const [aceptandoBases, setAceptandoBases] = useState(false)
  async function entrarConSocio(p) {
    if (!p.termsAccepted) { setPlayer(p); setScreen('terminos'); return }
    const c = await loyaltyCheckin(p.token).catch(() => null)
    setPlayer(p); setCheckin(c); setBalance(c?.balance ?? 0); setScreen('done')
    abrirDiaMadre(p.token)
    abrirRegalo(p.token)
    abrirCofres(p.token)
    abrirBingo(p.token)
    if (debeVerSuperclasico(p.dni || dni)) setSuperclasico(true)
  }
  async function abrirRegalo(token) {
    try {
      if (DEMO) {
        // preview: /kiosk?demo=1&ticket=1 (or ticket=2 for two tickets)
        const n = Number(new URLSearchParams(window.location.search).get('ticket') || 0)
        if (n > 0) setRegalo({ tipo: 'asignado', elegible: true, disponibleHoy: true, cantidad: n, pesos: 10000 * n, nombre: 'Demo', listo: false, enviando: false, error: '' })
        return
      }
      const e = await realApi.regaloSemanaEstado(token)
      if (e?.elegible) { setRegalo({ ...e, tipo: 'semana', listo: false, enviando: false, error: '' }); return }
      const a = await realApi.ticketsAsignadosEstado(token)
      if (a?.elegible) setRegalo({ ...a, tipo: 'asignado', listo: false, enviando: false, error: '' })
    } catch (err) { console.warn('regalo / tickets asignados:', err) }
  }
  async function recibirRegalo() {
    if (!player?.token || regalo?.enviando) return
    setRegalo(g => ({ ...g, enviando: true, error: '' }))
    try {
      const r = DEMO ? { ok: true, codigo: 'DEMO' }
        : regalo?.tipo === 'asignado' ? await realApi.ticketsAsignadosReclamar(player.token) : await realApi.regaloSemanaReclamar(player.token)
      if (!r?.ok) throw new Error(r?.error === 'fuera_de_dia' ? 'El ticket se retira de lunes a jueves.' : 'Este ticket ya fue retirado.')
      setRegalo(g => ({ ...g, enviando: false, listo: true, codigo: r.codigo || r.codigos?.[0] }))
    } catch (err) { setRegalo(g => g && ({ ...g, enviando: false, error: err.message || 'No se pudo entregar. Avisá en caja.' })) }
  }
  async function abrirBingo(token) {
    try {
      const r = await bingoMisCartones(token)
      setBingoInfo(r?.activo && r.edicion ? r : null)
    } catch (err) { console.warn('bingo:', err) }
  }
  // Buy a bingo card with points: second tap to confirm, like every other redemption
  function comprarCartonBingo() {
    const compra = bingoInfo?.compra
    if (!compra || bingoComprando || !player?.token) return
    if (!vinculada && !DEMO) { setErr(SOLO_EN_SALA); return }
    setConfirmar({
      titulo: '¿COMPRÁS UN CARTÓN?',
      texto: `Te descontaremos ${compra.precio.toLocaleString('es-AR')} puntos por un cartón para el bingo (tu compra agranda el pozo). Te quedan ${(balance - compra.precio).toLocaleString('es-AR')}.`,
      okLabel: 'SÍ, COMPRAR',
      onOk: ejecutarCompraBingo,
    })
  }
  async function ejecutarCompraBingo() {
    if (bingoComprando || !player?.token) return
    setBingoComprando(true)
    try {
      const r = await bingoComprar(player.token)
      if (!r?.ok) { setBingoInfo(i => i && ({ ...i, error: mensajeCompra(r?.error) })); setShowBingo(true); return }
      if (typeof r.saldo === 'number') setBalance(r.saldo)
      setBingoNuevo(r.carton)
      setBingoInfo(i => i && ({ ...i, cartones: [r.carton, ...i.cartones], compra: r.compra, error: '' }))
      setShowBingo(true)
      refrescarCuenta()
    } catch (err) {
      console.error('bingo comprar:', err)
      setBingoInfo(i => i && ({ ...i, error: mensajeCompra() }))
      setShowBingo(true)
    } finally { setBingoComprando(false) }
  }
  async function abrirCofres(token) {
    try {
      if (DEMO) { if (COFRE_PREVIEW) setCofreInfo({ ...COFRE_PREVIEW, modo: VER_COFRE === 'ver' ? 'abrir' : null }); return }   // demo: show the home strip
      const e = await realApi.cofresEstado(token)
      setCofreInfo(e?.cofres?.length ? e : null)
      if (!e?.activo) return
      // the weekend hand-over plays once per member and day (repeat logins skip it; the strip stays)
      if (e.modo === 'ganaste') {
        const clave = `cofre-visto-${e.hoy}-${token.slice(-12)}`
        try { if (localStorage.getItem(clave)) return; localStorage.setItem(clave, '1') } catch (err) { console.warn('cofres storage:', err) }
      }
      setCofre({ ...e, abriendo: null, sumados: 0, error: '' })
    } catch (err) { console.warn('cofres:', err) }
  }
  async function abrirUnCofre(dia) {
    if (cofre?.abriendo || (!player?.token && !COFRE_PREVIEW)) return
    setCofre(c => ({ ...c, abriendo: dia, error: '' }))
    const espera = new Promise(r => setTimeout(r, 1100))   // let the chest shake before the reveal
    // preview: the first chest pays random points, the second shows the ticket; nothing is saved
    const simular = () => {
      const quedan = cofre.cofres.filter(x => !x.abierto && x.dia !== dia).length
      if (cofre.cofres.some(x => x.abierto)) return { ok: true, dia, tipo: 'ticket', pesos: 20000, pts: 0, pendientes: quedan }
      const r = Math.random() * 100; const pts = r < 40 ? 100 : r < 70 ? 200 : r < 87 ? 300 : r < 96 ? 500 : 1000
      return { ok: true, dia, tipo: 'puntos', pts, pendientes: quedan }
    }
    try {
      const [r] = await Promise.all([player?.token ? realApi.cofresAbrir(player.token) : simular(), espera])
      if (!r?.ok) throw new Error(r?.error === 'ya_abierto' ? 'Ese cofre ya fue abierto.' : 'Hoy no se pueden abrir cofres.')
      if (typeof r.balance === 'number') setBalance(r.balance)
      const abierto = x => ({ ...x, abierto: true, pts: r.pts, pesos: r.tipo === 'ticket' ? r.pesos : undefined })
      setCofre(c => c && ({ ...c, abriendo: null, sumados: c.sumados + (r.pts || 0), pendientes: r.pendientes,
        cofres: c.cofres.map(x => x.dia === r.dia ? { ...abierto(x), recien: true } : x) }))
      setCofreInfo(i => i && ({ ...i, cofres: i.cofres.map(x => x.dia === r.dia ? abierto(x) : x) }))
    } catch (err) { setCofre(c => c && ({ ...c, abriendo: null, error: err.message || 'No se pudo abrir. Avisá en caja.' })) }
  }
  async function abrirDiaMadre(token) {
    try {
      const e = await diaMadreEstado(token)
      if (!e?.elegible || (e.puntosRecibidos && e.cuponImpreso)) return
      setMadre({ nombre: e.nombre, puntos: e.puntos, puntosRecibidos: e.puntosRecibidos, cuponImpreso: e.cuponImpreso, prueba: e.prueba, contador: 0 })
      setTimeout(() => voz('dia-madre'), 1100)   // after the music's first bar
    } catch (err) { console.warn('dia de la madre:', err) }
  }
  // nothing is credited until she accepts: one tap = the 1.000 points (counting up) + the coupon
  async function aceptarRegaloMadre() {
    if (madre?.aceptando) return
    if (VER_MADRE && !player?.token) {   // preview: just the celebration
      setMadre(m => ({ ...m, puntosRecibidos: true, cuponImpreso: true, listo: true }))
      voz('dia-madre-listo')
      const total = madre.puntos || 2000, t0 = performance.now()
      const subir = () => { const k = Math.min(1, (performance.now() - t0) / 1400); setMadre(m => m && ({ ...m, contador: Math.round(total * (1 - Math.pow(1 - k, 3))) })); if (k < 1) requestAnimationFrame(subir) }
      requestAnimationFrame(subir); return
    }
    if (!player?.token) return
    setMadre(m => ({ ...m, aceptando: true, error: '' }))
    try {
      if (!madre.puntosRecibidos) {
        const r = await diaMadrePuntos(player.token)
        if (typeof r?.balance === 'number') setBalance(r.balance)
      }
      if (!madre.cuponImpreso) await diaMadreCupon(player.token)
      setMadre(m => ({ ...m, aceptando: false, puntosRecibidos: true, cuponImpreso: true, listo: true }))
      voz('dia-madre-listo')
      const total = madre.puntos || 2000, t0 = performance.now()
      const subir = () => { const k = Math.min(1, (performance.now() - t0) / 1400); setMadre(m => m && ({ ...m, contador: Math.round(total * (1 - Math.pow(1 - k, 3))) })); if (k < 1) requestAnimationFrame(subir) }
      requestAnimationFrame(subir)
    } catch { setMadre(m => ({ ...m, aceptando: false, error: 'No pudimos completar tu regalo. Probá de nuevo o avisá en la caja.' })) }
  }
  async function aceptarBasesYEntrar() {
    if (aceptandoBases || !player?.token) return
    setAceptandoBases(true); setErr('')
    try {
      await kioskAcceptTerms(player.token)
      await entrarConSocio({ ...player, termsAccepted: true })
    } catch { setErr('No pudimos registrar tu aceptacion. Proba de nuevo.') }
    finally { setAceptandoBases(false) }
  }
  function canjear(reward) {
    if (busyReward || balance < reward.points || !player?.token) return
    if (!vinculada) { setErr(SOLO_EN_SALA); return }
    setConfirmar({
      titulo: '¿CONFIRMÁS EL CANJE?',
      texto: `Te descontaremos ${reward.points.toLocaleString('es-AR')} puntos por ${reward.name}. Te quedan ${(balance - reward.points).toLocaleString('es-AR')}.`,
      okLabel: 'SÍ, CANJEAR',
      onOk: () => ejecutarCanje(reward),
    })
  }
  async function ejecutarCanje(reward) {
    if (busyReward || balance < reward.points || !player?.token) return
    setBusyReward(reward.id)
    try {
      await redeemLoyaltyReward(player.token, reward.id)
      setCanjeados(c => ({ ...c, [reward.id]: true }))
      // the "Listo" note shows for a few seconds, then the card goes back to normal
      setTimeout(() => setCanjeados(c => { const n = { ...c }; delete n[reward.id]; return n }), 4500)
      voz(vozCanje(reward.category))
      refrescarCuenta()
    } catch {
      setErr('No pudimos completar el canje. Consultá en la barra.')
    } finally { setBusyReward(null) }
  }

  // Datos faltantes: si al socio le falta tel o email, el Home se lo pide amable
  const [showDatos, setShowDatos] = useState(false)
  const [datosForm, setDatosForm] = useState({ tel: '', email: '' })
  const [datosOk, setDatosOk] = useState(false)
  const [datosBusy, setDatosBusy] = useState(false)
  const telActual = player?.tel || lookup?.player?.tel || ''
  const emailActual = player?.email || lookup?.player?.email || ''
  // the courtesy is once per email/phone for life: only offer it if this member can still get it
  const ofrecerCortesia = !emailActual && lookup?.player?.cortesiaDisponible !== false
  const faltanDatos = !datosOk && (!telActual || ofrecerCortesia)
  function abrirDatos() {
    voz('mis-datos')
    setDatosForm({ tel: telActual, email: emailActual })
    setShowDatos(true)
  }
  async function guardarDatos() {
    if (datosBusy) return
    const telNuevo = datosForm.tel.trim() || telActual
    const emailNuevo = datosForm.email.trim() || emailActual
    setDatosBusy(true); setErr('')
    try {
      await promoUpdateContact({ dni: player?.dni || dni, tel: telNuevo, email: emailNuevo })
      // refrescar lo mostrado sin re-loguear
      setLookup(l => l ? { ...l, player: { ...l.player, tel: telNuevo, email: emailNuevo } } : l)
      // player wins over lookup when the panel reopens: keep both in sync
      setPlayer(p => p ? { ...p, tel: telNuevo, email: emailNuevo } : p)
      setDatosOk(true); setShowDatos(false)
      // the backend sends the courtesy voucher only on the FIRST email saved
      voz(ofrecerCortesia && emailNuevo ? 'cortesia-email' : 'ui-tap', ofrecerCortesia && emailNuevo ? 0.95 : 0.7)
    } catch {
      setErr('No pudimos guardar tus datos. Consultá en la barra.')
    } finally { setDatosBusy(false) }
  }

  // Cupón del sorteo: FÍSICO — se imprime y va a la urna, uno por visita/día.
  // La impresión real (impresora del gabinete / térmica ESC-POS) se conecta después.
  const [cuponEstado, setCuponEstado] = useState('') // '' | 'imprimiendo' | 'listo'
  // el cupo diario lo decide el servidor (raffle_per_day): asi se puede subir
  // para pruebas y bajar a 1 sin tocar la maquina
  // Pack de cupones por puntos: el servidor manda precio, tamaño y si hoy ya lo usó
  const [pack, setPack] = useState(null)
  const [sorteoMonto, setSorteoMonto] = useState(150000) // lo manda el servidor (panel: Sorteo)
  const [sorteo, setSorteo] = useState(null)   // { fecha, cupones }: next draw and this member's coupons in it
  const [packEstado, setPackEstado] = useState('') // '' | 'canjeando' | 'listo'
  useEffect(() => {
    if (screen !== 'done' || !player?.token) return
    loyaltyRaffleStatus(player.token).then(r => {
      if (!r.puede) setCuponEstado('listo')
      setPack(r.pack || null)
      if (r.monto) setSorteoMonto(r.monto)
      if (r.sorteo) setSorteo(r.sorteo)
      if (r.pack && !r.pack.puede) setPackEstado('listo')
    }).catch(() => {})
  }, [screen, player])
  function canjearPack() {
    if (packEstado || !pack || balance < pack.points) return
    if (!vinculada) { setErr(SOLO_EN_SALA); return }
    setConfirmar({
      titulo: '¿CONFIRMÁS EL PACK?',
      texto: `Te descontaremos ${pack.points.toLocaleString('es-AR')} puntos por ${pack.size} cupones del sorteo. Te quedan ${(balance - pack.points).toLocaleString('es-AR')}.`,
      okLabel: `SÍ, QUIERO LOS ${pack.size} CUPONES`,
      onOk: () => ejecutarPack(),
    })
  }
  async function ejecutarPack() {
    if (packEstado || !pack) return
    setPackEstado('canjeando')
    try {
      const r = await loyaltyRafflePack(player.token)   // descuenta los puntos e imprime los cupones
      if (typeof r.balance === 'number') setBalance(r.balance)
      setSorteo(s => (s ? { ...s, cupones: s.cupones + pack.size } : s))
      voz('cupones-pack')
      lastActRef.current = Date.now()
      setPackEstado('listo')
      if (DEMO) setTimeout(() => setPackEstado(''), 6000) // demo: let testers repeat it
    } catch (err) {
      setPackEstado(/hoy/i.test(err.message || '') ? 'listo' : '')
      if (!/hoy/i.test(err.message || '')) setErr('No pudimos canjear el pack. Probá de nuevo o consultá en la barra.')
    }
  }
  // Right after the free coupon prints: offer the points pack (spends points, the pack is the upsell)
  function ofrecerPack() {
    if (!vinculada || packEstado || !pack?.disponible || !pack.puede || balance < pack.points) return
    setTimeout(() => setConfirmar({
      titulo: `¿QUERÉS ${pack.size} CUPONES MÁS?`,
      texto: `Más cupones en la urna, más chances de ganar los $${sorteoMonto.toLocaleString('es-AR')}. Canjeá ${pack.size} cupones por ${pack.points.toLocaleString('es-AR')} puntos (te quedan ${(balance - pack.points).toLocaleString('es-AR')}).`,
      okLabel: `SÍ, QUIERO ${pack.size} MÁS`,
      cancelLabel: 'NO, GRACIAS',
      onOk: () => ejecutarPack(),
    }), 2500)   // let the coupon voice play and the "imprimiendo" state show first
  }
  async function imprimirCupon() {
    if (cuponEstado) return
    setCuponEstado('imprimiendo')
    try {
      const r = await loyaltyRaffleTicket(player.token)   // registra el cupon y lo manda a la termica
      setSorteo(s => (s ? { ...s, cupones: s.cupones + 1 } : s))
      voz('cupon')
      lastActRef.current = Date.now()
      ofrecerPack()
      setTimeout(() => setCuponEstado(r.puede && !DEMO ? '' : 'listo'), 3500)
      if (DEMO) setTimeout(() => setCuponEstado(''), 9500) // demo: show 'listo', then allow another
    } catch (err) {
      // 429 = ya uso el cupo de hoy; cualquier otra cosa, que pueda reintentar
      setCuponEstado(/hoy|cupo/i.test(err.message || '') ? 'listo' : '')
    }
  }

  // Modo atracción: en idle, una frase de voz rotativa cada ATTRACT_MS
  // (suena sola solo si Chrome corre con --autoplay-policy=no-user-gesture-required).
  const screenRef = useRef(screen)
  screenRef.current = screen
  useEffect(() => {
    if (screen !== 'idle') {
      // saliendo de idle: si una frase de atracción quedó sonando, se corta
      try { if (vozActual && !vozActual.ended && vozActual.src.includes('atraccion')) vozActual.pause() } catch { /* sin audio */ }
      return
    }
    let n = 0
    const t = setInterval(() => {
      if (screenRef.current !== 'idle') return // doble guarda anti-carrera
      voz(`atraccion-${(n % 4) + 1}`); n++
    }, ATTRACT_MS)
    return () => clearInterval(t)
  }, [screen])

  // Voces del resultado: check-in, ya-sumaste-hoy, socio nuevo
  useEffect(() => {
    if (screen !== 'done') return
    const esNuevo = player?.created_at && Date.now() - new Date(player.created_at).getTime() < 60000
    if (esNuevo) voz('nuevo-socio')
    else if (checkin?.granted) voz('checkin')
    if (checkin?.birthday?.granted) vozDespues('cumple')
    // alreadyToday: sin voz — si entra varias veces en el día no hace falta repetírselo
  }, [screen]) // eslint-disable-line react-hooks/exhaustive-deps

  const faltaCumple = !!checkin?.birthday && !checkin.birthday.set && !cumpleListo
  function abrirCumple() {
    voz('ui-tap', 0.7)
    setCumpleDigits(''); setCumpleErr(''); setShowCumple(true)
  }
  async function guardarCumple() {
    if (cumpleBusy) return
    if (cumpleDigits.length !== 8) { setCumpleErr('Completá día, mes y año.'); return }
    const day = Number(cumpleDigits.slice(0, 2)), month = Number(cumpleDigits.slice(2, 4)), year = Number(cumpleDigits.slice(4))
    setCumpleBusy(true); setCumpleErr('')
    try {
      await kioskSetBirthday(player.token, { day, month, year })
      setCumpleListo(true); setShowCumple(false); setCumpleGracias(true)
      voz('cumple-guardado')
      setTimeout(() => setCumpleGracias(false), 6500)
    } catch (e) {
      setCumpleErr(e.message || 'No pudimos guardar tu cumpleaños. Consultá en la barra.')
      if (/ya está cargado/i.test(e.message || '')) setCumpleListo(true)
    } finally { setCumpleBusy(false) }
  }

  useEffect(() => {
    if (screen !== 'done' || !player?.token) return
    encuestaEstado(player.token).then(setEncuesta).catch(e => { console.warn('encuesta:', e.message); setEncuesta(null) })
  }, [screen, player?.token]) // eslint-disable-line react-hooks/exhaustive-deps
  const hayEncuesta = !!encuesta?.preguntas?.length
  // preview link: test member (no email / phone, so the contact fields show up) and the panel open
  const encuestaAbiertaRef = useRef(false)
  useEffect(() => {
    if (!VER_ENCUESTA && !VER_SOCIO) return
    const DNI_PRUEBA = '99887766', PIN_PRUEBA = '1234'
    ;(async () => {
      try {
        let jugador
        try { jugador = await kioskLogin(DNI_PRUEBA, PIN_PRUEBA) }
        catch { jugador = (await kioskSignup({ dni: DNI_PRUEBA, name: 'Socio Prueba', tel: '', email: '', pin: PIN_PRUEBA, acceptTerms: true })).player }
        const c = await loyaltyCheckin(jugador.token).catch(() => null)
        setPlayer(jugador); setCheckin(c); setBalance(c?.balance ?? 0); setScreen('done')
        abrirCofres(jugador.token)
        abrirBingo(jugador.token)
      } catch (e) { console.error('vista previa encuesta:', e) }
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (VER_ENCUESTA && encuesta && !encuestaAbiertaRef.current) { encuestaAbiertaRef.current = true; setShowEncuesta(true) }
  }, [encuesta])
  function abrirEncuesta() { voz('ui-tap', 0.7); setEncTexto(''); setShowEncuesta(true) }
  function cerrarEncuesta() { setKb(null); setEncCampo(null); setShowEncuesta(false) }
  async function responderEncuesta(respuesta) {
    if (!vinculada) throw new Error(SOLO_EN_SALA)
    const r = await encuestaResponder(player.token, respuesta)
    setEncuesta(r)
    if (typeof r.balance === 'number') setBalance(r.balance)
    // a phone / email typed here is now on file: keep 'Mis datos' in sync
    if (respuesta.id === 'contacto' && respuesta.texto) {
      const campo = respuesta.texto.includes('@') ? 'email' : 'tel'
      setPlayer(p => (p && !p[campo] ? { ...p, [campo]: respuesta.texto } : p))
    }
    voz('ui-tap', 0.7)
    return r
  }

  async function submitDni() {
    if (!vinculada) { setErr(SOLO_EN_SALA); return }
    if (!/^\d{7,8}$/.test(dni)) { setErr('El DNI son 7 u 8 números'); return }
    setBusy(true); setErr('')
    try {
      const r = await kioskLookupDni(dni)
      setLookup(r)
      // Importado del torneo con PIN temporal aleatorio -> crea su PIN primero
      setScreen(!r.exists ? 'register' : r.player?.needsPin ? 'crearpin' : 'pin')
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  // Primera vez de un importado: crea su PIN y entra directo (login + check-in)
  async function submitCrearPin() {
    if (!/^\d{4}$/.test(pin)) { setErr('El PIN son 4 números'); return }
    setBusy(true); setErr('')
    try {
      await clubCreatePin(dni, pin)
    } catch (e) {
      // already created (e.g. a retry after a failed entry): just ask for it
      if (/ya tiene PIN/i.test(e.message || '')) { setScreen('pin'); setPin(''); setErr('Tu PIN ya está creado. Ingresalo para entrar.') }
      else setErr('No pudimos crear tu PIN. Probá de nuevo o consultá en la barra.')
      setBusy(false)
      return
    }
    // the PIN is saved: if entering fails now, the member retries from the PIN screen
    try {
      const p = await kioskLogin(dni, pin)
      await entrarConSocio(p)
    } catch (e) {
      setScreen('pin'); setPin('')
      setErr(`Tu PIN quedó guardado. ${e.message || 'Ingresalo de nuevo para entrar.'}`)
    } finally { setBusy(false) }
  }

  async function submitPin() {
    if (!/^\d{4}$/.test(pin)) { setErr('El PIN son 4 números'); return }
    setBusy(true); setErr('')
    try {
      const p = await kioskLogin(dni, pin)
      await entrarConSocio(p)
    } catch (e) {
      setErr('PIN incorrecto. Probá de nuevo — y si no te sale, en la barra te ayudamos con tu DNI.')
      setPin('')
    } finally { setBusy(false) }
  }

  // A sign-up error must be seen: the on-screen keyboard covers the bottom of the form,
  // so close it (blur), mark the field and scroll to it.
  function errorEnCampo(campo, msg) {
    try { document.activeElement?.blur() } catch (e) { console.warn(e) }
    setRegErr({ campo, msg }); setErr(msg)
    setTimeout(() => {
      try { document.querySelector(`[data-campo="${campo}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }) } catch (e) { console.warn(e) }
    }, 120)
  }
  async function submitRegister() {
    if (!nombreCompleto(reg.name)) return errorEnCampo('name', 'Poné tu nombre y tu apellido.')
    if (!/^\d{4}$/.test(pin)) return errorEnCampo('pin', 'El PIN son 4 números.')
    if (!telValido(reg.tel)) return errorEnCampo('tel', 'Poné tu celular con la característica: 10 números. Ej: 343 4123456')
    if (!aceptoBases) return errorEnCampo('bases', 'Para sumarte tenés que tildar que aceptás los términos y condiciones.')
    try { document.activeElement?.blur() } catch (e) { console.warn(e) }
    setBusy(true); setErr(''); setRegErr(null)
    try {
      const r = await kioskSignup({ dni, name: reg.name.trim(), tel: reg.tel.trim(), email: reg.email.trim(), pin, acceptTerms: true })
      const c = await loyaltyCheckin(r.player.token).catch(() => null)
      setPlayer(r.player); setCheckin(c); setBalance(c?.balance ?? r.balance ?? 0); setScreen('done')
      abrirDiaMadre(r.player.token)
      abrirRegalo(r.player.token)
      abrirCofres(r.player.token)
      abrirBingo(r.player.token)
      if (debeVerSuperclasico(dni)) setSuperclasico(true)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  // ── Own on-screen keyboard (sign-up and 'Mis datos'): which field it is typing into ──
  const KB = {
    name: { mode: 'name', label: 'Nombre y apellido', ph: 'Ej. María González', max: 40, get: () => reg.name, set: v => setReg(r => ({ ...r, name: v })), next: 'pin' },
    pin: { mode: 'num', label: 'Creá tu PIN (4 números)', ph: '4 números fáciles de recordar', max: 4, get: () => pin, set: v => setPin(v), next: 'tel' },
    tel: { mode: 'num', label: 'Celular con característica', ph: 'Ej. 343 4123456', max: 15, get: () => reg.tel, set: v => setReg(r => ({ ...r, tel: v })), next: null }, // email is optional: the keyboard closes after the phone
    email: { mode: 'email', label: 'Email (opcional)', ph: 'tu@email.com', max: 80, get: () => reg.email, set: v => setReg(r => ({ ...r, email: v })), next: null },
    dtel: { mode: 'num', label: 'Teléfono', ph: 'Ej. 343 4123456', max: 15, get: () => datosForm.tel, set: v => setDatosForm(f => ({ ...f, tel: v })), next: 'demail' },
    demail: { mode: 'email', label: 'Email', ph: 'tu@email.com', max: 80, get: () => datosForm.email, set: v => setDatosForm(f => ({ ...f, email: v })), next: null },
    qtexto: { mode: encCampo?.modo === 'fecha' ? 'num' : (encCampo?.modo || 'name'), label: encCampo?.label || 'Tu respuesta', ph: encCampo?.ph || '', max: encCampo?.modo === 'fecha' ? 4 : 80, get: () => encTexto, set: v => setEncTexto(v), next: null },
  }
  // only while its form is on screen (leaving the screen hides it without extra cleanup)
  const kbVisible = kb && ((kb === 'qtexto' && showEncuesta) || (kb !== 'qtexto' && ((screen === 'register' && !kb.startsWith('d')) || (showDatos && kb.startsWith('d')))))
  const kbCampo = kbVisible ? KB[kb] : null
  function kbKey(k) {
    if (!kbCampo) return
    const v = kbCampo.get()
    if (kbCampo.mode === 'name') {
      if (k === ' ' && (v === '' || v.endsWith(' '))) return          // no double / leading spaces
      if (/^[A-ZÑ]$/.test(k) && v !== '' && !v.endsWith(' ')) k = k.toLowerCase() // capital only at word start
    }
    kbCampo.set((v + k).slice(0, kbCampo.max)); setErr(''); setRegErr(null)
  }
  function kbPick(v) { if (kbCampo) { kbCampo.set(v.slice(0, kbCampo.max)); setErr(''); setRegErr(null) } }
  // members tap the whole card, not just its button: the card presses its main
  // button (never the points pack, which spends points)
  function tocarTarjeta(e) {
    if (e.target.closest('button, a, input')) return
    const card = e.target.closest('.kiosk__hub-card')
    card?.querySelector('.kiosk__cta--hub:not(.kiosk__cta--pack):not([disabled])')?.click()
  }
  function kbBack() { if (kbCampo) { kbCampo.set(kbCampo.get().slice(0, -1)); setErr(''); setRegErr(null) } }
  function kbNext() {
    const next = kbCampo?.next
    if (next) { document.querySelector(`[data-kb="${next}"]`)?.focus(); return }
    cerrarTeclado()
  }
  // Keys act on pointerdown, so the keyboard is already gone when the finger lifts:
  // the browser's click then lands on whatever was underneath (in 'Mis datos' that
  // is the backdrop, which closed the panel without saving). Swallow that one click.
  function cerrarTeclado() {
    setKb(null); try { document.activeElement?.blur() } catch (e) { console.warn(e) }
    const tragar = (e) => { e.stopPropagation(); e.preventDefault() }
    window.addEventListener('click', tragar, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', tragar, { capture: true }), 600)
  }
  // inputs: Windows touch keyboard off, ours on
  const kbInput = (campo) => ({
    'data-kb': campo, inputMode: 'none', virtualkeyboardpolicy: 'manual',
    onFocus: (e) => { setKb(campo); setTimeout(() => { try { e.target.scrollIntoView({ behavior: 'smooth', block: 'center' }) } catch (err) { console.warn(err) } }, 60) },
  })

  const firstName = player?.name?.split(' ')[0] || ''
  const esNuevo = !!(player?.created_at && Date.now() - new Date(player.created_at).getTime() < 60000)

  return (
    <div
      className={`kiosk${DEMO ? ' kiosk--demo' : ''}${kbCampo ? ' kiosk--kb' : ''}`}
      onClick={screen === 'idle' ? () => { voz('ui-tap', 0.7); setScreen('dni') } : undefined}
      onPointerDownCapture={() => { lastActRef.current = Date.now(); desbloquearAudio(); if (!showGiro && !madre) musicaClubPlay(); if (madre && madrePendiente) { madrePendiente = false; musicaMadrePlay(); if (!madre.listo) voz('dia-madre') } }}
      onKeyDownCapture={() => { lastActRef.current = Date.now() }}
    >
      <div className="kiosk__bg" />
      {DEMO && <div className="kiosk__demo-badge">MODO PRUEBA · nada se guarda ni se imprime</div>}
      {evento && screen === 'idle' && <div className="kiosk__demo-badge">{terminal.nombre} · Los premios se retiran en la sala con tu DNI</div>}
      <div className="kiosk__vignette" />

      {/* ───────── IDLE ───────── */}
      {screen === 'idle' && (
        <div className="kiosk__idle">
          <img className="kiosk__logo" src="/jackpoints/logo.webp" alt="Jackpoints" onClick={tapSecreto} onError={e => { e.target.style.display = 'none' }} />
          <div className="kiosk__idle-kicker">★ Sala Crespo Club ★</div>
          <h1 className="kiosk__idle-title">Tu visita tiene premio</h1>
          <p className="kiosk__idle-sub">Registrá tu visita en 30 segundos y empezá a ganar HOY.</p>
          <div className="kiosk__perks">
            <div className="kiosk__perk kiosk__perk--star"><div className="kiosk__perk-art"><ArtFortuna /></div><span className="kiosk__perk-num kiosk__perk-num--brand">FORTUNA DORADA</span><span className="kiosk__perk-lbl">Tres giros gratis cada 3 horas (ganá puntos y tickets promocionales)</span></div>
            <div className="kiosk__perk kiosk__perk--pesca"><span className="kiosk__nuevo kiosk__nuevo--chico">NUEVO</span><div className="kiosk__perk-art"><img src={ES_NAVIDAD ? "/la-gran-pesca/img-navidad/pescador-quieto.webp" : "/la-gran-pesca/img/pescador-quieto.webp"} alt="" className="kiosk__perk-pesca" /></div><span className="kiosk__perk-num kiosk__perk-num--brand">LA GRAN PESCA</span><span className="kiosk__perk-lbl">{evento && terminal.rankingPesos > 0 ? `El mejor de la noche gana un ticket de $${terminal.rankingPesos.toLocaleString('es-AR')}` : 'Juego del día: los 3 mejores ganan puntos'}</span></div>
            <div className="kiosk__perk"><div className="kiosk__perk-art"><ArtVisita /></div><span className="kiosk__perk-num kiosk__perk-num--brand">SUMÁ 50 PUNTOS POR TU VISITA</span><span className="kiosk__perk-lbl">Todos los días</span></div>
            <div className="kiosk__perk"><div className="kiosk__perk-art"><ArtSorteo /></div><span className="kiosk__perk-num kiosk__perk-num--brand">PARTICIPÁ DE SORTEOS</span><span className="kiosk__perk-lbl">Obtené cupones a diario</span></div>
            <div className="kiosk__perk"><div className="kiosk__perk-art"><ArtTorneo /></div><span className="kiosk__perk-num kiosk__perk-num--brand">TORNEOS DE SLOTS</span><span className="kiosk__perk-lbl">Inscribite acá y competí por premios</span></div>
          </div>
          {(vinculada || DEMO) && fmtSorteo(sorteoIdle?.fecha) && (
            <div className="kiosk__idle-sorteo">🎟️ {fmtSorteo(sorteoIdle.fecha).dia.toUpperCase()} · {fmtSorteo(sorteoIdle.fecha).hora.toUpperCase()} · <b>SORTEO DE ${Number(sorteoIdle.monto || 0).toLocaleString('es-AR')}</b> · {evento ? 'Sacá tu cupón en la sala' : 'Entrá y sacá tu cupón'}</div>
          )}
          {(vinculada || DEMO) && <LineaBingoIdle bingo={bingoIdle} />}
          {(vinculada || DEMO) && (
            <div className="kiosk__lider-pesca">{liderPesca
              ? <>LÍDER DE LA GRAN PESCA HOY <b>{liderPesca.nombre} · {liderPesca.puntaje.toLocaleString('es-AR')}</b></>
              : <>LA GRAN PESCA <b>¡Sé el primer líder del día!</b></>}</div>
          )}
          <button className="kiosk__idle-btn">TOCÁ Y EMPEZÁ A GANAR</button>
          <p className="kiosk__idle-note">{vinculada ? 'Es gratis · Solo necesitás tu DNI' : 'Máquina no vinculada · el check-in y los giros solo funcionan en la Máquina del Club'}</p>
        </div>
      )}

      {/* ───────── DNI ───────── */}
      {screen === 'dni' && (
        <div className="kiosk__step">
          <button className="kiosk__back" onClick={reset}>← Cancelar</button>
          <h2 className="kiosk__h">Ingresá tu DNI</h2>
          <p className="kiosk__hint">Solo números, sin puntos ni espacios. Tu DNI es tu número de socio — no lo compartimos con nadie.</p>
          <div className="kiosk__display">{dni || <span className="kiosk__display-ph">00000000</span>}</div>
          {err && <div className="kiosk__err">{err}</div>}
          <Numpad
            onDigit={d => { if (dni.length < 8) { setDni(dni + d); setErr('') } }}
            onBack={() => setDni(dni.slice(0, -1))}
            onClear={() => setDni('')}
          />
          <button className="kiosk__cta" disabled={busy || dni.length < 7} onClick={submitDni}>
            {busy ? 'Buscando…' : 'Continuar'}
          </button>
        </div>
      )}

      {/* ───────── CREAR PIN (importado del torneo, primera vez) ───────── */}
      {screen === 'crearpin' && (
        <div className="kiosk__step">
          <button className="kiosk__back" onClick={reset}>← Cancelar</button>
          <h2 className="kiosk__h">¡Hola{lookup?.player?.name ? `, ${lookup.player.name.split(' ')[0]}` : ''}! Creá tu PIN</h2>
          <p className="kiosk__hint">Es tu primera vez en la máquina: elegí tu clave de socio, 4 números fáciles de recordar.</p>
          <Dots value={pin} len={4} />
          {err && <div className="kiosk__err">{err}</div>}
          <Numpad
            onDigit={d => { if (pin.length < 4) { setPin(pin + d); setErr('') } }}
            onBack={() => setPin(pin.slice(0, -1))}
            onClear={() => setPin('')}
          />
          <button className="kiosk__cta" disabled={busy || pin.length < 4} onClick={submitCrearPin}>
            {busy ? 'Creando…' : 'CREAR MI PIN Y ENTRAR'}
          </button>
        </div>
      )}

      {/* ───────── PIN (socio existente) ───────── */}
      {screen === 'pin' && (
        <div className="kiosk__step">
          <button className="kiosk__back" onClick={reset}>← Cancelar</button>
          <h2 className="kiosk__h">{lookup?.player?.name ? `¡Hola, ${lookup.player.name.split(' ')[0]}!` : 'Ingresá tu PIN'}</h2>
          <p className="kiosk__hint">Ingresá tu PIN — tu clave de socio de 4 números.</p>
          <Dots value={pin} len={4} />
          {err && <div className="kiosk__err">{err}</div>}
          <Numpad
            onDigit={d => { if (pin.length < 4) { setPin(pin + d); setErr('') } }}
            onBack={() => setPin(pin.slice(0, -1))}
            onClear={() => setPin('')}
          />
          <button className="kiosk__cta" disabled={busy || pin.length < 4} onClick={submitPin}>
            {busy ? 'Entrando…' : 'Entrar'}
          </button>
        </div>
      )}

      {/* ───────── REGISTRO (socio nuevo) ───────── */}
      {screen === 'register' && (
        <div className="kiosk__step kiosk__step--reg">
          <button className="kiosk__back" onClick={reset}>← Cancelar</button>
          <h2 className="kiosk__h">¡Sumate al Club!</h2>
          <p className="kiosk__hint">Con estos datos ya sos socio y empezás a sumar puntos.</p>
          <div className="kiosk__form">
            <label className={`kiosk__field${regErr?.campo === 'name' ? ' kiosk__field--err' : ''}`} data-campo="name">
              <span>Nombre y apellido</span>
              <input type="text" value={reg.name} maxLength={40} autoComplete="off" {...kbInput('name')}
                onChange={e => { setReg({ ...reg, name: e.target.value }); setErr(''); setRegErr(null) }}
                placeholder="Ej. María González" />
              {regErr?.campo === 'name' && <div className="kiosk__field-err">{regErr.msg}</div>}
            </label>
            <label className={`kiosk__field${regErr?.campo === 'pin' ? ' kiosk__field--err' : ''}`} data-campo="pin">
              <span>Creá tu PIN (4 números)</span>
              <input type="tel" value={pin} maxLength={4} {...kbInput('pin')}
                onChange={e => { setPin(e.target.value.replace(/\D/g, '').slice(0, 4)); setErr(''); setRegErr(null) }}
                placeholder="4 números fáciles de recordar" />
              {regErr?.campo === 'pin' && <div className="kiosk__field-err">{regErr.msg}</div>}
            </label>
            <label className={`kiosk__field${regErr?.campo === 'tel' ? ' kiosk__field--err' : ''}`} data-campo="tel">
              <span>Celular<b className="kiosk__cortesia">Así te avisamos si ganás un premio o un sorteo</b></span>
              <input type="tel" value={reg.tel} maxLength={15} {...kbInput('tel')}
                onChange={e => { setReg({ ...reg, tel: e.target.value }); setErr(''); setRegErr(null) }}
                placeholder="Ej. 343 4123456" />
              {telFaltan(reg.tel) > 0 && regErr?.campo !== 'tel' && (
                <div className="kiosk__field-hint">
                  Te {telFaltan(reg.tel) === 1 ? 'falta 1 número' : `faltan ${telFaltan(reg.tel)} números`} (característica + número: 10 en total)
                </div>
              )}
              {regErr?.campo === 'tel' && <div className="kiosk__field-err">{regErr.msg}</div>}
            </label>
            <label className="kiosk__field">
              <span>Email <em>(opcional)</em><b className="kiosk__cortesia"><IconoBebida /> Completalo y recibí una bebida de cortesía</b></span>
              <input type="email" value={reg.email} maxLength={80} autoComplete="off" {...kbInput('email')}
                onChange={e => setReg({ ...reg, email: e.target.value })}
                placeholder="tu@email.com" />
            </label>
          </div>
          <label className={`kiosk__acepto${regErr?.campo === 'bases' ? ' kiosk__acepto--err' : ''}`} data-campo="bases">
            <input type="checkbox" checked={aceptoBases} onChange={e => { setAceptoBases(e.target.checked); setErr(''); setRegErr(null) }} />
            <span>Leí y acepto los <button type="button" className="kiosk__link" onClick={() => setVerBases(true)}>términos y condiciones de Jackpoints</button></span>
          </label>
          {/* field errors show under their field; this line is for server errors (e.g. DNI already registered) and the terms */}
          {err && (!regErr || regErr.campo === 'bases') && <div className="kiosk__err">{err}</div>}
          {/* not disabled without the terms: on tap it says what is missing */}
          <button className="kiosk__cta" disabled={busy} onClick={submitRegister}>
            {busy ? 'Creando tu cuenta…' : 'Crear mi cuenta'}
          </button>
        </div>
      )}

      {/* ───────── ACEPTACIÓN DE BASES (socios anteriores, una vez) ───────── */}
      {screen === 'terminos' && (
        <div className="kiosk__step kiosk__step--reg">
          <button className="kiosk__back" onClick={reset}>← No acepto · salir</button>
          <h2 className="kiosk__h">Hola {player?.name?.split(' ')[0]}, una cosa antes</h2>
          <p className="kiosk__hint">Jackpoints tiene términos y condiciones. Para seguir usando tu cuenta necesitamos que los aceptes. Podés leerlos completos acá.</p>
          <button type="button" className="kiosk__cta kiosk__cta--pack" onClick={() => setVerBases(true)}>VER TÉRMINOS Y CONDICIONES</button>
          {err && <div className="kiosk__err">{err}</div>}
          <button className="kiosk__cta" disabled={aceptandoBases} onClick={aceptarBasesYEntrar}>
            {aceptandoBases ? 'Guardando…' : 'ACEPTO Y CONTINÚO'}
          </button>
        </div>
      )}

      {verBases && (
        <div className="kiosk__carta kiosk__confirm" onClick={() => setVerBases(false)}>
          <div className="kiosk__carta-panel kiosk__bases-panel" onClick={e => e.stopPropagation()}>
            <div className="kiosk__hub-title">TÉRMINOS Y CONDICIONES · JACKPOINTS</div>
            <iframe className="kiosk__bases-frame" src="/legal/bases-jackpoints.html" title="Bases y condiciones de Jackpoints" />
            <button className="kiosk__cta kiosk__cta--hub" onClick={() => setVerBases(false)}>VOLVER ✓</button>
          </div>
        </div>
      )}

      {/* ───────── HOME DEL SOCIO (post-login) ───────── */}
      {screen === 'done' && (
        <div className="kiosk__done">
          <div className="kiosk__done-saludo">
            <div className="kiosk__done-kicker">{esNuevo ? '¡Ya sos parte del Club!' : '¡Hola de nuevo!'}</div>
            <h1 className="kiosk__done-name">{firstName}</h1>
            {/* inside the name box: the right corner only keeps the invitations (birthday, survey) */}
            {checkin?.alreadyToday && <div className="kiosk__done-visita">✓ Visita de hoy registrada</div>}
          </div>
          <img className="kiosk__done-logo" src="/jackpoints/logo.webp" alt="Jackpoints" onError={e => { e.target.style.display = 'none' }} />

          {checkin?.granted && (
            <div className="kiosk__done-row">
              <div className="kiosk__done-earned">✓ +50 puntos por tu visita de hoy</div>
            </div>
          )}
          {checkin?.birthday?.granted && (
            <div className="kiosk__done-row">
              <div className="kiosk__done-earned kiosk__done-earned--cumple"><IconoTorta size={30} /> ¡Feliz cumpleaños! +{checkin.birthday.points} puntos de regalo</div>
            </div>
          )}
          {(faltaCumple || hayEncuesta) && (
            <div className="kiosk__corner-stack">
              {faltaCumple && (
                <button className="kiosk__cumple-bubble" onClick={abrirCumple}>
                  <span className="kiosk__cumple-ring"><IconoTorta size={34} /></span>
                  <span className="kiosk__cumple-txt"><small>Regalo especial</small>¿Cuándo es tu cumple?</span>
                </button>
              )}
              {hayEncuesta && (
                <button className="kiosk__cumple-bubble kiosk__enc-bubble" onClick={abrirEncuesta}>
                  <span className="kiosk__cumple-ring">💬</span>
                  <span className="kiosk__cumple-txt"><small>+{encuesta.puntos} puntos por respuesta</small>Contanos de vos</span>
                </button>
              )}
            </div>
          )}

          <div className="kiosk__saldo-line">Tenés <strong>{balance.toLocaleString('es-AR')}</strong> puntos</div>

          {/* fixed raffle banner (Pacha: always visible, no pop-up): countdown, coupons, print, in-person rule */}
          {evento && (
            <div className="kiosk__sorteo-banner">
              <img src="/kiosk-art/evento-logo.png" alt={terminal.nombre} style={{ height: 64, borderRadius: 10, flex: 'none' }} onError={e => { e.currentTarget.style.display = 'none' }} />
              <div className="kiosk__sorteo-banner-txt">
                <div className="kiosk__sorteo-banner-l1">🎁 <b>Todo lo que ganes en {terminal.nombre} te espera en Sala de Juegos Crespo</b></div>
                <div className="kiosk__sorteo-banner-l2">Tus puntos ya quedan en tu cuenta · Los tickets se retiran en la sala con tu DNI (tenés 7 días)</div>
              </div>
              {premios.length > 0 && (
                <button className="kiosk__cta kiosk__cta--hub kiosk__sorteo-banner-btn" onClick={() => setShowPremios(true)}>🎁 MIS PREMIOS ({premios.length})</button>
              )}
            </div>
          )}
          {!evento && fmtSorteo(sorteo?.fecha) && (() => {
            const fs = fmtSorteo(sorteo.fecha)
            const cuenta = fs.esHoy ? '¡ES HOY!' : fs.dias === 1 ? 'FALTA 1 DÍA' : `FALTAN ${fs.dias} DÍAS`
            return (
              <div className={`kiosk__sorteo-banner${fs.esHoy ? ' kiosk__sorteo-banner--hoy' : ''}`}>
                <div className="kiosk__sorteo-banner-txt">
                  <div className="kiosk__sorteo-banner-l1">🎟️ <b>{cuenta}</b> para el sorteo de <b>${sorteoMonto.toLocaleString('es-AR')}</b> · {fs.dia} a las {fs.hora}</div>
                  <div className="kiosk__sorteo-banner-l2">
                    {sorteo.cupones === 0 ? 'Todavía no tenés cupones en la urna' : sorteo.cupones === 1 ? <>Tenés <b>1 cupón</b> en la urna</> : <>Tenés <b>{sorteo.cupones} cupones</b> en la urna</>}
                    {' · '}<span className="kiosk__sorteo-banner-presencial">Recordá: el sorteo es presencial, tenés que estar en la sala</span>
                  </div>
                </div>
                {cuponEstado === 'listo' ? (
                  <div className="kiosk__sorteo-banner-ok">✓ Cupón de hoy impreso<br />¡depositalo en la urna!</div>
                ) : cuponEstado === 'imprimiendo' ? (
                  <div className="kiosk__sorteo-banner-ok">Imprimiendo…</div>
                ) : (
                  <button className="kiosk__cta kiosk__cta--hub kiosk__sorteo-banner-btn" onClick={imprimirCupon}>IMPRIMÍ TU CUPÓN</button>
                )}
              </div>
            )
          })()}

          <div className="kiosk__done-row">
            <button className="kiosk__mini-btn" onClick={abrirMovs}>MIS MOVIMIENTOS</button>
            <button className="kiosk__mini-btn" onClick={abrirDatos}>MIS DATOS</button>
            <button className="kiosk__mini-btn" onClick={() => { setShowCarta(true); voz('carta') }}>NUESTRA CARTA</button>
            {faltanDatos && (
              <button className="kiosk__datos-hint" onClick={abrirDatos}>
                {ofrecerCortesia
                  ? <><IconoBebida /> Ingresá tu email y recibí una cortesía</>
                  : 'Te falta cargar tu teléfono'}
              </button>
            )}
          </div>

          {err && <div className="kiosk__err">{err}</div>}

          <FranjaBingo info={bingoInfo} nuevo={bingoNuevo || checkin?.bingo?.nuevo} saldo={balance} comprando={bingoComprando}
            onVer={() => { voz('ui-tap', 0.7); setShowBingo(true) }} onComprar={comprarCartonBingo} />

          <FranjaCofres info={cofreInfo} onAbrir={() => setCofre({ ...cofreInfo, modo: 'abrir', pendientes: cofreInfo.cofres.filter(x => !x.abierto).length, abriendo: null, sumados: 0, error: '' })} />

          <div className="kiosk__hub kiosk__hub--a" onClick={tocarTarjeta}>
            <div className="kiosk__juegos">
              <div className="kiosk__hub-card kiosk__hub-card--giro kiosk__juego">
                <div className="kiosk__juego-arte"><ArtFortuna /></div>
                <div className="kiosk__juego-col">
                  <div className="kiosk__hub-title">FORTUNA DORADA</div>
                  <FortunaEstado token={player?.token} refreshKey={spinRefresh} onJugar={jugarGiro} art={null} />
                </div>
              </div>
              <div className="kiosk__hub-card kiosk__juego">
                <span className="kiosk__nuevo">NUEVO</span>
                <div className="kiosk__juego-arte"><img className="kiosk__pesca-img" src={ES_NAVIDAD ? "/la-gran-pesca/img-navidad/pescador-quieto.webp" : "/la-gran-pesca/img/pescador-quieto.webp"} alt="" /></div>
                <div className="kiosk__juego-col">
                  <div className="kiosk__hub-title">LA GRAN PESCA</div>
                  <button type="button" className="kiosk__pesca-lider" onClick={abrirRanking}>
                    {pescaInfo?.lider
                      ? <>LÍDER DE HOY<b>{pescaInfo.lider.nombre} · {pescaInfo.lider.puntaje.toLocaleString('es-AR')}</b></>
                      : <>JUEGO DEL DÍA<b>¡Sé el primero del día!</b></>}
                    <span>{pescaInfo ? (pescaInfo.intentosQuedan > 99 ? 'Modo prueba · intentos sin límite'
                      : pescaInfo.intentosQuedan > 0 ? `Vos: ${pescaInfo.puesto ? pescaInfo.puesto + '.º' : 'todavía no jugaste'} · ${pescaInfo.intentosQuedan === 1 ? 'te queda 1 intento' : `te quedan ${pescaInfo.intentosQuedan} intentos`}`
                      : `Vos: ${pescaInfo.puesto ? pescaInfo.puesto + '.º' : '—'} · ya usaste tus 2 intentos`) : 'Los 3 mejores del día ganan puntos'}</span>
                    <span className="kiosk__pesca-ver">VER RANKING ›</span>
                  </button>
                  {/* no attempts left: the countdown in big gold, like Fortuna Dorada (inside a disabled button it was too dim) */}
                  {pescaInfo?.intentosQuedan === 0 && pescaInfo.proximoIntento
                    ? <div className="kiosk__pesca-espera">
                        <div className="kiosk__hub-sub kiosk__hub-sub--antes">Próximo intento en:</div>
                        <div className="kiosk__hub-countdown"><CuentaPesca soloHora hasta={pescaInfo.proximoIntento} onFin={refrescarPesca} /></div>
                      </div>
                    : <button className={`kiosk__cta kiosk__cta--hub${pescaInfo?.intentosQuedan > 0 ? ' kiosk__cta--late' : ''}`} onClick={jugarPesca}>JUGAR</button>}
                </div>
              </div>
            </div>

            <div className="kiosk__extras">
              <div className="kiosk__hub-card kiosk__extra">
                <div className="kiosk__extra-ico"><ArtTorneo /></div>
                <div className="kiosk__extra-col">
                  <div className="kiosk__hub-title">TORNEO DE SLOTS</div>
                  <div className="kiosk__hub-sub">{tourney?.name ? tourney.name : 'Torneo de slots'} · participá por $2.000.000{tourney?.tournament_date && <b className="kiosk__sorteo-cuando">{fmtTorneoCorto(tourney.tournament_date)}</b>}</div>
                  {tourneyReg ? (
                    <div className="kiosk__hub-ok">✓ Ya estás inscripto{tourneyReg.registrationNo ? ` con el N° ${tourneyReg.registrationNo}` : ''}{tourney?.tournament_date ? ` · te esperamos el ${fmtTorneoFecha(tourney.tournament_date)}` : ''}</div>
                  ) : (
                    <button className="kiosk__cta kiosk__cta--hub" disabled={tourneyBusy || !tourney} onClick={inscribirTorneo}>
                      {!tourney ? 'PRÓXIMAMENTE' : tourneyBusy ? 'Inscribiendo…' : 'INSCRIBIRME'}
                    </button>
                  )}
                </div>
              </div>

              <div className={`kiosk__hub-card kiosk__extra${fmtSorteo(sorteo?.fecha) ? ' kiosk__hub-card--sorteo' : ''}`}>
                <div className="kiosk__extra-ico"><ArtSorteo /></div>
                <div className="kiosk__extra-col">
                  <div className="kiosk__hub-title">SORTEO DEL MES</div>
                  <div className="kiosk__hub-sub">
                    {fmtSorteo(sorteo?.fecha)
                      ? <>Sorteamos ${sorteoMonto.toLocaleString('es-AR')} <b className="kiosk__sorteo-cuando">{fmtSorteo(sorteo.fecha).dia} a las {fmtSorteo(sorteo.fecha).hora}</b></>
                      : <>Imprimí tu cupón y participá por ${sorteoMonto.toLocaleString('es-AR')}</>}
                  </div>
                  {evento ? (
                    <div className="kiosk__hub-ok">Vení a la sala y sacá tu cupón todos los días</div>
                  ) : cuponEstado === 'listo' ? (
                    <div className="kiosk__hub-ok">✓ Cupón impreso · depositalo en la urna</div>
                  ) : cuponEstado === 'imprimiendo' ? (
                    <div className="kiosk__hub-ok kiosk__hub-ok--proceso">Imprimiendo tu cupón…</div>
                  ) : (
                    <button className="kiosk__cta kiosk__cta--hub" onClick={imprimirCupon}>IMPRIMÍ TU CUPÓN</button>
                  )}
                  {!evento && pack?.disponible && (
                    packEstado === 'listo' ? (
                      <div className="kiosk__hub-ok">✓ Pack de {pack.size} cupones canjeado · mañana podés otro</div>
                    ) : packEstado === 'canjeando' ? (
                      <div className="kiosk__hub-ok kiosk__hub-ok--proceso">Imprimiendo tus {pack.size} cupones…</div>
                    ) : balance >= pack.points ? (
                      <button className="kiosk__cta kiosk__cta--hub kiosk__cta--pack kiosk__cta--pack-fuerte" onClick={canjearPack}>
                        COMPRÁ {pack.size} CUPONES POR {pack.points} PTS
                      </button>
                    ) : (
                      <div className="kiosk__hub-sub kiosk__hub-sub--pack">Con {pack.points} puntos comprás {pack.size} cupones más · te faltan {(pack.points - balance).toLocaleString('es-AR')}</div>
                    )
                  )}
                </div>
              </div>

              <div className="kiosk__hub-card kiosk__extra">
                <div className="kiosk__extra-ico"><ArtCanjes /></div>
                <div className="kiosk__extra-col">
                  <div className="kiosk__hub-title">CANJEÁ TUS PUNTOS</div>
                  <div className="kiosk__hub-sub">{alcanceCanje
                    ? (alcanceCanje.alcanza
                      ? <>Te alcanza para: <b className="kiosk__alcance">{alcanceCanje.nombre}</b></>
                      : <>Te faltan <b className="kiosk__alcance">{alcanceCanje.faltan.toLocaleString('es-AR')}</b> puntos para {alcanceCanje.nombre}</>)
                    : 'Bebidas, comidas o tickets promocionales'}</div>
                  <button className="kiosk__cta kiosk__cta--hub" onClick={abrirCanjes}>QUIERO CANJEAR</button>
                </div>
              </div>
            </div>
          </div>

          <button className="kiosk__cta kiosk__cta--done" onClick={() => { voz('despedida'); reset() }}>SALIR · CERRAR SESIÓN</button>
        </div>
      )}

      {/* Contador de cierre de sesión del Home */}
      {screen === 'done' && (
        <SesionTimer
          lastActRef={lastActRef}
          // No pause while a panel is open: every touch or key restarts the 40 s, so a
          // member who walks away with Canjes open does not leave the session usable.
          paused={false}
          margen={showGiro || showPesca ? 80000 : SESION_MS}
          onExpirar={reset}
        />
      )}

      {/* Cargar cumpleaños: teclado numérico DD MM AAAA */}
      {superclasico && <KioskSuperclasico onContinuar={() => setSuperclasico(false)} />}

      {verMadreBoton && (
        <div className="kiosk__carta kiosk__madre-fondo">
          <button className="kiosk__cta kiosk__madre-aceptar" onClick={abrirVistaPreviaMadre}>▶ VER EL MENSAJE DEL DÍA DE LA MADRE</button>
        </div>
      )}

      {showBingo && bingoInfo && (
        <MisCartones info={bingoInfo} nuevo={bingoNuevo || checkin?.bingo?.nuevo} saldo={balance} comprando={bingoComprando}
          onComprar={comprarCartonBingo} onPedirQr={renovar => bingoMiQr(player.token, renovar)} onCerrar={() => { setShowBingo(false); setBingoInfo(i => i && ({ ...i, error: '' })) }} />
      )}

      {cofre && !regalo && !madre && (
        <CofresPopup cofre={cofre} onAbrir={abrirUnCofre} onCerrar={() => setCofre(null)} />
      )}

      {regalo && !madre && (
        <div className="kiosk__carta kiosk__madre-fondo">
          <div className="kiosk__madre" onClick={e => e.stopPropagation()}>
            <img className="kiosk__madre-logo" src="/jackpoints/logo.webp" alt="Jackpoints" />
            <div className="kiosk__madre-kick">UN REGALO PARA VOS</div>
            <h2 className="kiosk__madre-tit">{regalo.listo ? '¡Listo!' : `${regalo.cantidad > 1 ? `Tenés ${regalo.cantidad} tickets esperándote` : 'Tenés un ticket esperándote'}${regalo.nombre ? `, ${regalo.nombre}` : ''}`}</h2>
            <div className="kiosk__madre-regalos kiosk__madre-regalos--uno">
              <div className={`kiosk__madre-regalo${regalo.listo ? ' kiosk__madre-regalo--ok' : ''}`}>
                <div className="kiosk__madre-pts">${Number(regalo.pesos || 0).toLocaleString('es-AR')}</div>
                <div className="kiosk__madre-grande">TICKET PROMOCIONAL</div>
                <span>{regalo.listo ? (regalo.cantidad > 1 ? '¡tus cupones se están imprimiendo!' : '¡tu cupón se está imprimiendo!') : regalo.cantidad > 1 ? `en ${regalo.cantidad} cupones a tu nombre` : 'a tu nombre, para jugar en la sala'}</span>
              </div>
            </div>
            {regalo.listo ? (
              <>
                <p className="kiosk__madre-txt">Retirá {regalo.cantidad > 1 ? 'los cupones' : 'el cupón'} de la impresora y canjealo en la caja con tu DNI.</p>
                <button className="kiosk__cta" onClick={() => setRegalo(null)}>CONTINUAR</button>
              </>
            ) : regalo.disponibleHoy ? (
              <>
                <p className="kiosk__madre-txt">Tocá el botón y se {regalo.cantidad > 1 ? 'imprimen tus cupones' : 'imprime tu cupón'}. Vale una sola vez.</p>
                {regalo.error && <p className="kiosk__madre-txt" role="alert">{regalo.error}</p>}
                <button className="kiosk__cta" disabled={regalo.enviando} onClick={recibirRegalo}>{regalo.enviando ? 'UN MOMENTO…' : regalo.cantidad > 1 ? 'RECIBIR MIS TICKETS' : 'RECIBIR MI TICKET'}</button>
                <button className="kiosk__madre-luego" onClick={() => setRegalo(null)}>Ahora no</button>
              </>
            ) : (
              <>
                <p className="kiosk__madre-txt">Vení de <b>lunes a jueves</b>, ingresá en esta máquina y es tuyo. Te espera hasta el {regalo.hastaTxt}.</p>
                <button className="kiosk__cta" onClick={() => setRegalo(null)}>ENTENDIDO</button>
              </>
            )}
          </div>
        </div>
      )}

      {madre && (
        <div className="kiosk__carta kiosk__madre-fondo">
          <div className="kiosk__madre" onClick={e => e.stopPropagation()}>
            <img className="kiosk__madre-img" src="/jackpoints/dia-madre.webp" alt="" />
            <img className="kiosk__madre-logo" src="/jackpoints/logo.webp" alt="Jackpoints" />
            <div className="kiosk__madre-kick">18 DE OCTUBRE · DÍA DE LA MADRE</div>
            <h2 className="kiosk__madre-tit">¡Feliz día{madre.nombre ? `, ${madre.nombre}` : ''}!</h2>
            <p className="kiosk__madre-txt">Gracias por ser parte de Jackpoints. Hoy queremos celebrarte con un regalo especial.</p>
            <div className="kiosk__madre-regalos">
              <div className={`kiosk__madre-regalo${madre.listo ? ' kiosk__madre-regalo--ok' : ''}`}>
                <div className="kiosk__madre-pts">{madre.listo ? '+' + madre.contador.toLocaleString('es-AR') : (madre.puntos || 2000).toLocaleString('es-AR')}</div>
                <div className="kiosk__madre-grande">PUNTOS</div>
                <span>{madre.listo ? '¡ya están en tu cuenta!' : 'de regalo para tu cuenta'}</span>
              </div>
              <div className={`kiosk__madre-regalo${madre.listo ? ' kiosk__madre-regalo--ok' : ''}`}>
                <CopasBrindis />
                <div className="kiosk__madre-grande">BEBIDA</div>
                <span>{madre.listo ? '¡tu cupón se está imprimiendo!' : 'de cortesía para vos'}</span>
              </div>
            </div>
            {madre.listo ? (
              <>
                <div className="kiosk__madre-ok">✓ ¡Listo! Retirá tu cupón y canjealo en la caja.</div>
                <button className="kiosk__cta" onClick={() => setMadre(null)}>CONTINUAR</button>
              </>
            ) : (
              <>
                <button className="kiosk__cta kiosk__cta--late kiosk__madre-aceptar" disabled={madre.aceptando} onClick={aceptarRegaloMadre}>
                  {madre.aceptando ? 'UN SEGUNDO…' : '¡ACEPTAR MI REGALO!'}
                </button>
                {madre.error && <div className="kiosk__err">{madre.error}</div>}
                <button className="kiosk__madre-luego" onClick={() => setMadre(null)}>Ahora no</button>
              </>
            )}
          </div>
        </div>
      )}

      {showEncuesta && (
        <KioskEncuesta estado={encuesta} texto={encTexto} setTexto={setEncTexto} inputProps={kbInput('qtexto')}
          onCampo={c => { setEncCampo(c); if (!c) setKb(k => (k === 'qtexto' ? null : k)) }} onResponder={responderEncuesta} onCerrar={cerrarEncuesta} />
      )}
      {showCumple && (
        <div className="kiosk__carta" onClick={() => setShowCumple(false)}>
          <div className="kiosk__carta-panel kiosk__cumple-panel" onClick={e => e.stopPropagation()}>
            <IconoTorta size={64} />
            <div className="kiosk__cumple-title">¿Cuándo es tu cumple?</div>
            <p className="kiosk__carta-txt">El día de tu cumpleaños te espera un <b>regalo especial</b></p>
            <div className="kiosk__cumple-fields">
              {[['Día', 0, 2, 'DD'], ['Mes', 2, 4, 'MM'], ['Año', 4, 8, 'AAAA']].map(([label, from, to, ph]) => {
                const val = cumpleDigits.slice(from, to)
                const activo = cumpleDigits.length >= from && cumpleDigits.length < to
                return (
                  <div key={label} className={'kiosk__cumple-field' + (activo ? ' on' : '') + (to === 8 ? ' y' : '')}>
                    <span>{label}</span>
                    <div className={val ? '' : 'ph'}>{val || ph}</div>
                  </div>
                )
              })}
            </div>
            <Numpad
              onDigit={d => setCumpleDigits(v => (v.length < 8 ? v + d : v))}
              onBack={() => setCumpleDigits(v => v.slice(0, -1))}
              onClear={() => setCumpleDigits('')} />
            {cumpleErr && <div className="kiosk__err">{cumpleErr}</div>}
            <button className="kiosk__cta kiosk__cta--hub" disabled={cumpleBusy || cumpleDigits.length !== 8} onClick={guardarCumple}>
              {cumpleBusy ? 'Guardando…' : 'GUARDAR'}
            </button>
            <button className="kiosk__cumple-later" onClick={() => setShowCumple(false)}>Ahora no</button>
            <p className="kiosk__cumple-legal">Una vez guardada, la fecha solo se puede cambiar en la barra.</p>
          </div>
        </div>
      )}
      {cumpleGracias && (
        <div className="kiosk__carta" onClick={() => setCumpleGracias(false)}>
          <div className="kiosk__carta-panel kiosk__cumple-panel">
            <IconoTorta size={96} />
            <div className="kiosk__cumple-title">¡Listo, {firstName}!</div>
            <p className="kiosk__carta-txt">Te esperamos el <b>día de tu cumpleaños</b><br />con un regalo especial.</p>
          </div>
        </div>
      )}

      {/* Completar datos de contacto */}
      {confirmar && (
        <div className="kiosk__carta kiosk__confirm" onClick={() => setConfirmar(null)}>
          <div className="kiosk__carta-panel kiosk__confirm-panel" onClick={e => e.stopPropagation()}>
            <div className="kiosk__hub-title">{confirmar.titulo}</div>
            <p className="kiosk__carta-txt kiosk__confirm-txt">{confirmar.texto}</p>
            <div className="kiosk__confirm-btns">
              <button className="kiosk__cta kiosk__cta--hub kiosk__cta--pack" onClick={() => setConfirmar(null)}>{confirmar.cancelLabel || 'NO, VOLVER'}</button>
              <button className="kiosk__cta kiosk__cta--hub" onClick={() => { const ok = confirmar.onOk; setConfirmar(null); ok() }}>{confirmar.okLabel}</button>
            </div>
          </div>
        </div>
      )}

      {showDatos && (
        <div className="kiosk__carta" onClick={() => setShowDatos(false)}>
          <div className="kiosk__carta-panel" onClick={e => e.stopPropagation()}>
            <div className="kiosk__hub-title">MIS DATOS</div>
            <p className="kiosk__carta-txt">{player?.name} · DNI {player?.dni || dni}<br />Editá lo que necesites — así te avisamos si ganás.</p>
            <div className="kiosk__form">
              <label className="kiosk__field">
                <span>Teléfono</span>
                <input type="tel" value={datosForm.tel} maxLength={15} {...kbInput('dtel')}
                  onChange={e => setDatosForm(f => ({ ...f, tel: e.target.value }))}
                  placeholder="Ej. 3435 123456" />
              </label>
              <label className="kiosk__field">
                <span>Email {ofrecerCortesia && <b className="kiosk__cortesia"><IconoBebida /> Completalo y recibí una bebida de cortesía</b>}</span>
                <input type="email" value={datosForm.email} maxLength={80} autoComplete="off" {...kbInput('demail')}
                  onChange={e => setDatosForm(f => ({ ...f, email: e.target.value }))}
                  placeholder="tu@email.com" />
              </label>
            </div>
            {err && <div className="kiosk__err">{err}</div>}
            <div className="kiosk__done-row" style={{ width: '100%', marginBottom: 0 }}>
              <button className="kiosk__tab" onClick={() => setShowDatos(false)}>CERRAR</button>
              <button className="kiosk__cta kiosk__cta--hub" style={{ flex: 1 }} disabled={datosBusy} onClick={guardarDatos}>
                {datosBusy ? 'Guardando…' : 'GUARDAR ✓'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inscripción al torneo confirmada */}
      {showTorneoOk && (
        <div className="kiosk__carta" onClick={() => setShowTorneoOk(false)}>
          <div className="kiosk__carta-panel" onClick={e => e.stopPropagation()}>
            <div className="kiosk__done-check">✓</div>
            <div className="kiosk__hub-title">{tourneyReg?.alreadyRegistered ? 'YA ESTABAS INSCRIPTO' : '¡ESTÁS EN EL TORNEO!'}</div>
            <p className="kiosk__carta-txt">
              {tourney?.name || 'Torneo de slots'}{tourneyReg?.registrationNo ? <><br /><strong>Tu número de inscripción: {tourneyReg.registrationNo}</strong></> : null}
              <br />Participás por los $2.000.000 en la Gran Final.
              <br />{tourney?.tournament_date ? `¡Te esperamos el ${fmtTorneoFecha(tourney.tournament_date)}!` : '¡Te esperamos para competir!'}
            </p>
            <button className="kiosk__cta kiosk__cta--hub" onClick={() => setShowTorneoOk(false)}>GENIAL ✓</button>
          </div>
        </div>
      )}

      {/* Carta: QR para verla en el celular */}
      {showCarta && (
        <div className="kiosk__carta" onClick={() => setShowCarta(false)}>
          <div className="kiosk__carta-panel" onClick={e => e.stopPropagation()}>
            <div className="kiosk__hub-title">NUESTRA CARTA</div>
            <div className="kiosk__carta-row">
              <video className="kiosk__carta-mascotas" src="/mascotas-carta.mp4" autoPlay muted loop playsInline />
              <img className="kiosk__carta-qr" src="/carta-qr.png" alt="QR de la carta" />
            </div>
            <p className="kiosk__carta-txt">Escaneala con la cámara de tu celular.<br />Luego podés pedir lo que quieras en la barra. <strong>¡Tus puntos valen!</strong></p>
            <button className="kiosk__cta kiosk__cta--hub" onClick={() => setShowCarta(false)}>LISTO ✓</button>
          </div>
        </div>
      )}

      {/* Mis Movimientos: el extracto de la cuenta (sumas y descuentos) */}
      {showMovs && (
        <div className="kiosk__carta" onClick={() => setShowMovs(false)}>
          <div className="kiosk__carta-panel kiosk__puntos" onClick={e => e.stopPropagation()}>
            <div className="kiosk__hub-title">MIS MOVIMIENTOS</div>
            <div className="kiosk__puntos-saldo">{balance.toLocaleString('es-AR')} <span>puntos</span></div>
            <div className="kiosk__puntos-col kiosk__puntos-col--solo">
              {movs.length === 0 && <p className="kiosk__carta-txt">Todavía no hay movimientos.</p>}
              {movs.map(t => (
                <div key={t.id} className="kiosk__mov">
                  <div className="kiosk__mov-info">
                    <div className="kiosk__mov-lbl">{t.reason || TX_LABELS[t.kind] || t.kind}</div>
                    <div className="kiosk__mov-fecha">{fmtTxFecha(t.created_at)}</div>
                  </div>
                  <div className={`kiosk__mov-pts ${t.points < 0 ? 'kiosk__mov-pts--menos' : ''}`}>
                    {t.points >= 0 ? '+' : ''}{t.points.toLocaleString('es-AR')}
                  </div>
                </div>
              ))}
            </div>
            <button className="kiosk__cta kiosk__cta--volver" onClick={() => setShowMovs(false)}>← VOLVER</button>
          </div>
        </div>
      )}

      {/* Event terminal: what the member has to collect in the sala (no printed coupon here) */}
      {showPremios && (
        <div className="kiosk__carta" onClick={() => setShowPremios(false)}>
          <div className="kiosk__carta-panel kiosk__puntos" onClick={e => e.stopPropagation()}>
            <div className="kiosk__hub-title">🎁 {premios.length === 1 ? '¡ESTE PREMIO ES TUYO!' : '¡ESTOS PREMIOS SON TUYOS!'}</div>
            <div className="kiosk__puntos-col kiosk__puntos-col--solo">
              {premios.length === 0 && <p className="kiosk__carta-txt">Todavía no tenés premios para retirar. ¡Seguí jugando!</p>}
              {premios.map(p => (
                <div key={p.id} className="kiosk__mov">
                  <div className="kiosk__mov-info">
                    <div className="kiosk__mov-lbl" style={{ fontSize: 22 }}>{p.reward_name}</div>
                    <div className="kiosk__mov-fecha" style={{ fontSize: 15 }}>{p.kind === 'prize' ? `Retiralo antes del ${venceEl(p.created_at)}` : 'Retiralo en la barra de la sala'}</div>
                  </div>
                  <div className="kiosk__mov-pts" style={{ fontSize: 20, whiteSpace: 'nowrap' }}>{p.code}</div>
                </div>
              ))}
            </div>
            {premios.length > 0 && (
              <p className="kiosk__carta-txt" style={{ fontSize: 19 }}><b>Retiralo en Sala de Juegos Crespo (San Martín 1053) con tu DNI.</b><br />No hace falta ningún papel: ya quedó guardado a tu nombre.</p>
            )}
            <button className="kiosk__cta kiosk__cta--volver" onClick={() => setShowPremios(false)}>← VOLVER</button>
          </div>
        </div>
      )}

      {/* Canjes: vidriera del catálogo — primero lo que YA puede llevarse */}
      {showCanjes && (
        <div className="kiosk__carta" onClick={() => setShowCanjes(false)}>
          <div className="kiosk__carta-panel kiosk__puntos kiosk__puntos--ancho" onClick={e => e.stopPropagation()}>
            <div className="kiosk__hub-title">CANJEÁ TUS PUNTOS</div>
            <div className="kiosk__puntos-saldo">{balance.toLocaleString('es-AR')} <span>puntos</span></div>
            <div className="kiosk__puntos-col kiosk__puntos-col--canjes">
              {rewards.length === 0 && <p className="kiosk__carta-txt">Cargando el catálogo…</p>}
              {rewards.length > 0 && !rewards.some(r => balance >= r.points) && (
                <div className="kiosk__canje-aviso">Todavía no llegás a ningún premio con tus puntos — ¡seguí sumando, cada visita te acerca!</div>
              )}
              <div className="kiosk__tabs">
                <button className={`kiosk__tab ${canjeTab === 'tickets' ? 'kiosk__tab--on' : ''}`} onClick={() => setCanjeTab('tickets')}><IconTicket />TICKETS PROMOCIONALES</button>
                <button className={`kiosk__tab ${canjeTab === 'consumo' ? 'kiosk__tab--on' : ''}`} onClick={() => setCanjeTab('consumo')}><IconCopa />BEBIDAS Y COMIDAS</button>
              </div>
              {/* both sections share one cell: the panel keeps the height of the larger one */}
              <div className="kiosk__canje-stack">
              {['tickets', 'consumo'].map(tab => (
              <div key={tab} className={'kiosk__canje-grid kiosk__canje-grid--' + tab + (canjeTab === tab ? '' : ' kiosk__canje-grid--oculto')} aria-hidden={canjeTab !== tab}>
                {(() => {
                  // only the closest locked reward says how many points are missing;
                  // the rest show a progress bar (less noise on screen)
                  const tabRewards = rewards.filter(r => tab === 'tickets' ? r.category === 'ticket' : r.category !== 'ticket')
                  const locked = tabRewards.filter(r => balance < r.points).map(r => r.points)
                  const proximoPts = locked.length ? Math.min(...locked) : null
                  return rewards
                  .filter(r => tab === 'tickets' ? r.category === 'ticket' : r.category !== 'ticket')
                  .sort((a, b) => ((balance >= a.points ? 0 : 1) - (balance >= b.points ? 0 : 1)) || a.points - b.points)
                  .map(r => {
                    const puede = balance >= r.points
                    const enPromo = r.discount_pct > 0 && r.points_full > r.points
                    return (
                      <div key={r.id} className={`kiosk__canje ${puede ? 'kiosk__canje--ya' : 'kiosk__canje--no'} ${enPromo ? 'kiosk__canje--promo' : ''}`}>
                        {enPromo && <div className="kiosk__canje-promo">−{r.discount_pct}%</div>}
                        <div className="kiosk__canje-nombre">{r.name}</div>
                        <div className="kiosk__canje-pts">
                          {enPromo && <span className="kiosk__canje-antes">{r.points_full.toLocaleString('es-AR')}</span>}
                          {r.points.toLocaleString('es-AR')} pts
                        </div>
                        {canjeados[r.id] ? (
                          <div className="kiosk__mov-ok">{evento ? '✓ Listo. Retiralo en la sala con tu DNI' : '✓ Listo. Retirá tu cupón y presentalo en la barra'}</div>
                        ) : puede ? (
                          <button className="kiosk__mov-btn" disabled={busyReward === r.id} onClick={() => canjear(r)}>
                            {busyReward === r.id ? 'Canjeando…' : 'CANJEAR'}
                          </button>
                        ) : (
                          r.points === proximoPts
                            ? <div className="kiosk__canje-falta kiosk__canje-falta--proximo">Te faltan {(r.points - balance).toLocaleString('es-AR')} pts</div>
                            : <div className="kiosk__canje-barra"><span style={{ width: `${Math.min(100, Math.round(balance / r.points * 100))}%` }} /></div>
                        )}
                      </div>
                    )
                  })
                })()}
              </div>
              ))}
              </div>
            </div>
            <p className="kiosk__carta-txt">{evento ? 'Una vez seleccionado el canje, queda a tu nombre: retiralo en la barra de Sala de Juegos Crespo con tu DNI.' : 'Una vez seleccionado el canje, se imprime un cupón: presentalo en la barra para retirarlo.'}</p>
            <button className={`kiosk__cta kiosk__cta--volver${Object.keys(canjeados).length ? ' kiosk__cta--volver-listo' : ''}`} onClick={() => setShowCanjes(false)}>{Object.keys(canjeados).length ? '← VOLVER AL CLUB' : '← VOLVER'}</button>
          </div>
        </div>
      )}

      {/* Fortuna Dorada en overlay: el slot completo dentro del kiosk */}
      {showGiro && (
        <div className="kiosk__carta">
          {/* v2 (3x3 + bonus) in trial at the venue; rollback = point back to /fortuna-dorada/ (v1 kept intact) */}
          <iframe src={DEMO ? `/fortuna-dorada-v2/index.html?demo=1&giros=${demoGiros}` : '/fortuna-dorada-v2/index.html'} title="Fortuna Dorada" allow="autoplay" />
          <button
            className={`kiosk__carta-close ${giroJugado ? 'kiosk__carta-close--destacado' : ''}`}
            onClick={() => { setShowGiro(false); setGiroJugado(false) }}
          >
            {giroJugado ? '← VOLVER AL CLUB' : '✕ Volver al Club'}
          </button>
        </div>
      )}

      {/* La Gran Pesca in an overlay, like Fortuna Dorada */}
      {showPesca && (
        <div className="kiosk__carta">
          <iframe src="/la-gran-pesca/index.html?kiosco=1" title="La Gran Pesca" allow="autoplay" />
          <button className={`kiosk__carta-close ${pescaTerminada ? 'kiosk__carta-close--destacado' : ''}`} onClick={() => { setShowPesca(false); setPescaTerminada(false); refrescarPesca() }}>{pescaTerminada ? '← VOLVER AL CLUB' : '✕ Volver al Club'}</button>
        </div>
      )}

      {/* tonight's ranking: first name + surname initial and the time of the score */}
      {ranking && (
        <div className="kiosk__carta" onClick={() => setRanking(null)}>
          <div className="kiosk__carta-panel kiosk__rank" onClick={e => e.stopPropagation()}>
            <div className="kiosk__rank-kick">LA GRAN PESCA · JUEGO DEL DÍA</div>
            <div className="kiosk__rank-tit">Ranking del día</div>
            <div className="kiosk__rank-sub">Al cierre de la sala, los 3 primeros ganan puntos Jackpoints</div>
            {/* the last paid day's winners: proof that it really pays */}
            {ranking.anteriores?.ganadores?.length > 0 && (
              <div className="kiosk__rank-ayer">
                <span className="kiosk__rank-ayer-tit">GANADORES {ranking.anteriores.fecha === ayerISO() ? 'DE AYER' : 'DEL ' + ranking.anteriores.fecha.slice(8, 10) + '/' + ranking.anteriores.fecha.slice(5, 7)}</span>
                {ranking.anteriores.ganadores.map(g => (
                  <span key={g.posicion} className="kiosk__rank-ayer-g">
                    <i className={`kiosk__rank-med kiosk__rank-med--${g.posicion}`}>{g.posicion}</i>
                    <b>{g.nombre}</b> {g.puntaje.toLocaleString('es-AR')} <em>+{g.puntos} pts</em>
                  </span>
                ))}
              </div>
            )}
            {ranking.filas?.length || ranking.yoPrueba ? (
              <div className="kiosk__rank-tabla">
                <div className="kiosk__rank-fila kiosk__rank-fila--head"><span /><span>SOCIO</span><span>HORA</span><span>PUNTAJE</span></div>
                {ranking.filas.map(f => (
                  <div key={f.posicion} className={`kiosk__rank-fila${f.esYo ? ' kiosk__rank-fila--yo' : ''}`}>
                    <span className="kiosk__rank-pos">{f.posicion <= 3 ? <i className={`kiosk__rank-med kiosk__rank-med--${f.posicion}`}>{f.posicion}</i> : `${f.posicion}.º`}</span>
                    <span className="kiosk__rank-nom">{f.nombre}{f.esYo && <em> · VOS</em>}{f.prueba && <em> · prueba</em>}{evento ? (f.posicion === 1 && terminal.rankingPesos > 0 && <small>GANA UN TICKET DE ${terminal.rankingPesos.toLocaleString('es-AR')}</small>) : (f.premio > 0 && <small>GANA {f.premio} PUNTOS</small>)}</span>
                    <span className="kiosk__rank-hora">{f.hora}</span>
                    <span className="kiosk__rank-pts">{f.puntaje.toLocaleString('es-AR')}</span>
                  </div>
                ))}
                {ranking.yo && !ranking.filas.some(f => f.esYo) && (
                  <div className="kiosk__rank-fila kiosk__rank-fila--yo">
                    <span className="kiosk__rank-pos">{ranking.yo.posicion}.º</span>
                    <span className="kiosk__rank-nom">{ranking.yo.nombre}<em> · VOS</em></span>
                    <span className="kiosk__rank-hora">{ranking.yo.hora}</span>
                    <span className="kiosk__rank-pts">{ranking.yo.puntaje.toLocaleString('es-AR')}</span>
                  </div>
                )}
                {/* testers and employees: their own test game apart, never mixed with the members */}
                {ranking.yoPrueba && (
                  <div className="kiosk__rank-fila kiosk__rank-fila--yo">
                    <span className="kiosk__rank-pos">—</span>
                    <span className="kiosk__rank-nom">Tu prueba<em> · no cuenta</em></span>
                    <span className="kiosk__rank-hora">{ranking.yoPrueba.hora}</span>
                    <span className="kiosk__rank-pts">{ranking.yoPrueba.puntaje.toLocaleString('es-AR')}</span>
                  </div>
                )}
              </div>
            ) : <div className="kiosk__rank-vacio">Todavía nadie pescó hoy. ¡Sé el primero!</div>}
            <div className="kiosk__rank-pie">
              <span>Se muestra el nombre y la inicial del apellido · {ranking.total || 0} {ranking.total === 1 ? 'pescador' : 'pescadores'} hoy</span>
              <button className="kiosk__cta kiosk__cta--hub" onClick={() => setRanking(null)}>VOLVER</button>
            </div>
          </div>
        </div>
      )}

      {kbCampo && (
        <KioskKeyboard
          mode={kbCampo.mode}
          label={kbCampo.label}
          value={kbCampo.get()}
          placeholder={kbCampo.ph}
          onKey={kbKey}
          onBack={kbBack}
          onNext={kbNext}
          nextLabel={kbCampo.next ? 'SIGUIENTE ›' : 'LISTO ✓'}
          onClose={cerrarTeclado}
          suggestions={sugerencias(kbCampo.mode, kbCampo.get(), { nombre: reg.name })}
          onPick={kbPick}
        />
      )}
    </div>
  )
}
