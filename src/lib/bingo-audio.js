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
  'bingo-correcto', 'serie', 'carton-numero', 'empate-2', 'empate-varios', 'felicitaciones', 'pausa', 'reanudamos', 'ultimas-bolillas', 'outro']
const TODOS = [...FRASES, ...Array.from({ length: 90 }, (_, i) => `n-${String(i + 1).padStart(2, '0')}`), ...Array.from({ length: 10 }, (_, i) => `d-${i}`)]

export const clipBolilla = n => `n-${String(n).padStart(2, '0')}`
// "Serie uno, cartón número cero cuatro uno dos"
export const clipsCarton = (serie, numero) => ['serie', ...String(serie).split('').map(d => `d-${d}`), 'carton-numero', ...String(numero).padStart(4, '0').split('').map(d => `d-${d}`)]

// true when the pack exists on the server (the Uriel pack arrives later)
export async function vozDisponible(voz) {
  // a missing file may come back as the site's index.html with 200: check that it really is audio
  try { const r = await fetch(`/cantada-audio/${voz}/n-01.mp3`, { method: 'HEAD' }); return r.ok && /audio|mpeg/.test(r.headers.get('content-type') || '') } catch { return false }
}

export function crearLocutor(voz) {
  let ctx = null
  const buffers = new Map()
  let actual = null
  let silencio = false

  async function preparar(onProgreso) {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)()
    if (ctx.state === 'suspended') await ctx.resume()
    let listos = 0
    const cola = [...TODOS]
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let n = cola.shift(); n; n = cola.shift()) {
        try {
          const r = await fetch(`/cantada-audio/${voz}/${n}.mp3`)
          if (r.ok) buffers.set(n, await ctx.decodeAudioData(await r.arrayBuffer()))
        } catch (err) { console.warn('cantada audio', n, err) }
        listos++
        onProgreso?.(listos / TODOS.length)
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
