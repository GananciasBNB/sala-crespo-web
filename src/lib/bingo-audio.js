// Voice of the bingo caller on the hall TV. Every clip of the chosen voice is downloaded and decoded
// when the conductor taps start (that tap also unlocks audio in the browser), so each ball sounds
// right on time. A missing clip never blocks the draw: it is just skipped.
// Packs: /cantada-audio/<voice>/<name>.mp3 (generated from giro-diario-assets/frases-bingo.mjs).

export const VOCES_CANTADA = [
  { id: 'julieta', nombre: 'Julieta' },
  { id: 'tomi', nombre: 'Tomi' },
  { id: 'uriel', nombre: 'Uriel' },
]

const FRASES = ['intro', 'cartones-cerrados', 'comenzamos', 'linea', 'verificamos', 'linea-correcta', 'continuamos-bingo', 'bingo',
  'bingo-correcto', 'serie', 'carton-numero', 'comprobamos-linea', 'comprobamos-bingo', 'de-la-serie', 'empate-2', 'empate-varios', 'lineas-2', 'lineas-3', 'lineas-4', 'lineas-varias', 'bingos-2', 'bingos-3', 'bingos-4', 'bingos-varios', 'felicitaciones', 'pausa', 'reanudamos', 'ultimas-bolillas', 'outro']
const TODOS = [...FRASES, ...Array.from({ length: 90 }, (_, i) => `n-${String(i + 1).padStart(2, '0')}`), ...Array.from({ length: 10 }, (_, i) => `d-${i}`)]

export const clipBolilla = n => `n-${String(n).padStart(2, '0')}`
// "Comprobamos línea en el cartón número cuatro uno dos" (+ "de la serie dos" only beyond series 1)
export const clipsComprobamos = (premio, serie, numero) => [
  premio === 'linea' ? 'comprobamos-linea' : 'comprobamos-bingo',
  ...String(Number(numero)).split('').map(d => `d-${d}`),
  ...(Number(serie) > 1 ? ['de-la-serie', ...String(serie).split('').map(d => `d-${d}`)] : []),
]
// "Serie uno, cartón número cero cuatro uno dos"
export const clipsCarton = (serie, numero) => ['serie', ...String(serie).split('').map(d => `d-${d}`), 'carton-numero', ...String(numero).padStart(4, '0').split('').map(d => `d-${d}`)]

// true when the pack exists on the server (the Uriel pack arrives later)
export async function vozDisponible(voz) {
  // a missing file may come back as the site's index.html with 200: check that it really is audio
  try { const r = await fetch(`/cantada-audio/${voz}/n-01.mp3`, { method: 'HEAD' }); return r.ok && /audio|mpeg/.test(r.headers.get('content-type') || '') } catch { return false }
}

// One AudioContext for the whole page, shared by the voice and the machine effects
let ctxCompartido = null
async function contexto() {
  ctxCompartido = ctxCompartido || new (window.AudioContext || window.webkitAudioContext)()
  // without a real tap the browser keeps audio locked and resume() never settles: don't hang the TV on it
  if (ctxCompartido.state === 'suspended') await Promise.race([ctxCompartido.resume(), new Promise(r => setTimeout(r, 1500))])
  return ctxCompartido
}

// Ball machine sounds (giro-diario-assets/gen-sfx-bingo.mjs): soft rattling in a loop, a stronger burst
// while a ball is being drawn and a click when it comes out. Independent from the voice, so switching
// voices does not cut them.
export function crearEfectos() {
  const buffers = new Map()
  let ctx = null, fondo = null, ganancia = null
  async function preparar() {
    ctx = await contexto()
    await Promise.all(['ambiente', 'gira', 'sale'].map(async n => {
      try {
        const r = await fetch(`/cantada-audio/sfx/${n}.mp3`)
        if (r.ok) buffers.set(n, await ctx.decodeAudioData(await r.arrayBuffer()))
      } catch (err) { console.warn('cantada sfx', n, err) }
    }))
  }
  function ambiente(prendido) {
    if (!ctx || !buffers.has('ambiente')) return
    if (prendido && !fondo) {
      ganancia = ctx.createGain(); ganancia.gain.value = 0
      ganancia.gain.linearRampToValueAtTime(0.55, ctx.currentTime + 1.5)
      ganancia.connect(ctx.destination)
      fondo = ctx.createBufferSource(); fondo.buffer = buffers.get('ambiente'); fondo.loop = true
      fondo.connect(ganancia); fondo.start()
    } else if (!prendido && fondo) {
      const f = fondo, g = ganancia
      g.gain.linearRampToValueAtTime(0, ctx.currentTime + 1.2)
      setTimeout(() => { try { f.stop() } catch { /* already stopped */ } }, 1300)
      fondo = null; ganancia = null
    }
  }
  function efecto(nombre, volumen = 1) {
    if (!ctx || !buffers.has(nombre)) return
    const g = ctx.createGain(); g.gain.value = volumen; g.connect(ctx.destination)
    const src = ctx.createBufferSource(); src.buffer = buffers.get(nombre); src.connect(g); src.start()
  }
  return { preparar, ambiente, efecto }
}

export function crearLocutor(voz) {
  let ctx = null
  const buffers = new Map()
  let actual = null
  let silencio = false

  // lista: only some clips (the phone downloads just the numbers and a few phrases)
  async function preparar(onProgreso, lista = TODOS) {
    ctx = await contexto()
    let listos = 0
    const cola = [...lista]
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let n = cola.shift(); n; n = cola.shift()) {
        try {
          const r = await fetch(`/cantada-audio/${voz}/${n}.mp3`)
          if (r.ok) buffers.set(n, await ctx.decodeAudioData(await r.arrayBuffer()))
        } catch (err) { console.warn('cantada audio', n, err) }
        listos++
        onProgreso?.(listos / lista.length)
      }
    }))
    return buffers.size
  }

  // Plays the clips one after another; resolves when the last one ends. A new call cuts the previous one.
  function decir(nombres) {
    if (actual) { try { actual.stop() } catch { /* already finished */ } actual = null }
    const lista = Array.isArray(nombres) ? nombres : [nombres]
    return new Promise(resolve => {
      if (!ctx || silencio) { resolve(); return }
      let i = 0
      const siguiente = () => {
        while (i < lista.length && !buffers.has(lista[i])) i++   // missing clip: skip it
        if (i >= lista.length) { actual = null; resolve(); return }
        const src = ctx.createBufferSource()
        src.buffer = buffers.get(lista[i++])
        src.connect(ctx.destination)
        src.onended = () => { if (actual === src) siguiente() }
        actual = src
        src.start(ctx.currentTime + 0.05)
      }
      siguiente()
      // never hang the show on audio
      setTimeout(resolve, 600 + lista.length * 3500)
    })
  }

  return { preparar, decir, silenciar: v => { silencio = v } }
}
