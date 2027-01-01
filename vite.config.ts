import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { build, defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * What Excalidraw has and the board does not use stays out: the other languages, the diagrams of Mermaid, making letters smaller for an SVG, and the
 * letters for Chinese and Japanese (13 MB), which are said to be of the device. The other letters go inside the script, as the page may only take
 * them from there, and the CDN, which would be asked for them, is taken out. A new version that has not what is looked for here stops the build.
 */
const boardParts: Plugin = {
  name: 'board-parts',
  enforce: 'pre',
  buildStart() { found.clear() },
  resolveId(id, from) {
    if (!from?.includes('@excalidraw')) return
    const [, what] = /^\.\/(locales|subset)[/-]/.exec(id) ?? /^@excalidraw\/(mermaid)-to-excalidraw$/.exec(id) ?? []
    if (!what || /\/(en|pt-BR|percentages)-\w+\.js$/.test(id)) return
    found.add(what)
    return '\0left-out'
  },
  load(id) { if (id === '\0left-out') return 'export default {}' },
  transform(code, id) {
    if (!id.includes('@excalidraw/excalidraw/dist/') || !id.endsWith('.js')) return
    const ours = code.replace(/"\.\/(fonts\/(\w+)\/[^"]+\.woff2)"/g, (_, file, name) => {
      found.add(name === 'Xiaolai' ? name : 'fonts')
      return name === 'Xiaolai' ? '"local:"' : `"data:font/woff2;base64,${readFileSync(`node_modules/@excalidraw/excalidraw/dist/prod/${file}`, 'base64')}"`
    }).replace(/\b[\w$]+\.push\(new URL\([\w$]+, ?[\w$]+\.ASSETS_FALLBACK_URL\)\)/g, () => { found.add('CDN'); return '0' })
      // On a wide screen its panel of colours opens by itself over whatever is touched, and over what is being written: here it always waits for its button, as on a phone.
      .replace(/\b([\w$]+)=730,(?=[\w$]+=1e3,[\w$]+=500,)/, (_, name) => { found.add('layout'); return `${name}=1e5,` })
      // Its drawing goes through `board/pace.ts`, which spares most of it in a pinch.
      .replace(/([\w$]+)=([\w$]+)\((\w)=>\{([\w$]+)\(\3\)\},\{trailing:!0\}\),([\w$]+)=\((\w),(\w)\)=>\{if\(\7\)\{\1\(\6\);return\}\4\(\6\)\}/, (_, throttled, throttle, _e, draw, render) => {
        found.add('drawing')
        return `${throttled}=${throttle}(e=>{paced(e,${draw})},{trailing:!0}),${render}=(e,t)=>{if(t){${throttled}(e);return}paced(e,${draw})}`
      })
      // It compares the size of its canvas, a whole number, with one that seldom is, where a pixel of the page is not a whole number of those of the screen: it would be made again, and emptied, at each step of a pinch.
      .replace(/\b(\w)\.width!==(\w)&&\(\1\.width=\2\),\1\.height!==(\w)&&\(\1\.height=\3\)/, (_, canvas, width, height) => {
        found.add('size')
        return `${canvas}.width!==Math.floor(${width})&&(${canvas}.width=${width}),${canvas}.height!==Math.floor(${height})&&(${canvas}.height=${height})`
      })
      .replace(/\.zoomValue!==[\w$]+\.value&&![\w$]+\?\.shouldCacheIgnoreZoom/, (all) => { found.add('pictures'); return `${all}&&mayRemake()` })
    return ours === code ? undefined : { code: /\b(paced|mayRemake)\(/.test(ours) ? `import{paced,mayRemake}from${JSON.stringify(resolve('src/board/pace.ts').replaceAll('\\', '/'))};${ours}` : ours, map: null }
  },
  buildEnd() {
    const missing = ['locales', 'subset', 'mermaid', 'Xiaolai', 'fonts', 'CDN', 'layout', 'drawing', 'size', 'pictures'].filter((what) => !found.has(what))
    if (missing.length) this.error(`Excalidraw changed: see boardParts for ${missing.join(', ')}`)
  },
}
const found = new Set<string>()

/** The board (`src/board`), built as a script apart, which the reader brings when one is opened (`load.ts`) and knows by its SHA-256. */
let built: Promise<{ file: string; size: number; hash: string; code: string }> | undefined
const board = () => built ??= (async () => {
  const made = await build({
    configFile: false, logLevel: 'warn', publicDir: false, plugins: [boardParts, react()],
    build: {
      write: false, target: 'es2022', assetsInlineLimit: () => true, modulePreload: false, chunkSizeWarningLimit: 10000,
      rollupOptions: { input: 'src/board/index.tsx', preserveEntrySignatures: 'strict', output: { format: 'es', inlineDynamicImports: true } },
    },
  })
  const files = (Array.isArray(made) ? made : [made]).flatMap((m) => ('output' in m ? m.output : []))
  const [script] = files
  if (files.length !== 1 || script.type !== 'chunk') throw new Error(`The board should be one script, and is ${files.map((f) => f.fileName).join(', ')}`)
  const hash = createHash('sha256').update(script.code).digest('hex')
  return { file: `${hash.slice(0, 24)}.js`, size: Buffer.byteLength(script.code), hash, code: script.code }
})()
const boardApart: Plugin = {
  name: 'board-apart',
  resolveId: (id) => (id === 'virtual:board' ? '\0virtual:board' : undefined),
  async load(id) {
    if (id !== '\0virtual:board') return
    const { code: _, ...about } = await board()
    return `export const board = ${JSON.stringify(about)}`
  },
}

/**
 * The letters go inside the page, and so only those for the languages of the books: the others are left to the device. What is left out here is never
 * asked for. Without the signs of `extra`, a dash or a small number in the middle of a line would come from another font.
 */
const ourLetters: Plugin = {
  name: 'our-letters',
  enforce: 'pre',
  transform(code, id) {
    if (!/@fontsource-variable\/.+\.css$/.test(id.replaceAll('\\', '/'))) return
    const kept = (code.match(/@font-face\s*\{[^}]*\}/g) ?? []).filter((face) => /-(latin|latin-ext|extra)-(opsz|wght)-(normal|italic)\.woff2/.test(face))
    if (kept.length !== 3) this.error(`The letters changed: see what became of ${id}`)
    return { code: kept.join('\n'), map: null }
  },
}

/** Puts the script and the styles inside the page, so that the program is one file, and marks it and its service worker with a version made from what they are. */
const oneFile: Plugin = {
  name: 'one-file',
  enforce: 'post',
  async generateBundle(_, bundle) {
    const page = bundle['index.html']
    if (page?.type !== 'asset') throw new Error('index.html is missing')
    let html = String(page.source).replace(/<script[^>]*src=[^>]*><\/script>|<link[^>]*rel="(stylesheet|modulepreload)"[^>]*>/g, '')
    for (const [name, file] of Object.entries(bundle)) {
      if (file === page) continue
      // The replacement is a function because `$&` in the code would mean something in a string.
      if (file.type === 'chunk') html = html.replace('</body>', () => `<script type="module">${file.code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--')}</script></body>`)
      else if (name.endsWith('.css')) html = html.replace('</head>', () => `<style>${file.source}</style></head>`)
      else throw new Error(`${name} would be left out of the page`)
      delete bundle[name]
    }
    const { file, hash, code } = await board()
    const worker = readFileSync('src/sw.js', 'utf8').replace('__BOARD__', file).replace('__BOARD_HASH__', Buffer.from(hash, 'hex').toString('base64'))
    const version = createHash('sha256').update(html).update(worker)
    for (const name of readdirSync('public').sort()) version.update(readFileSync(`public/${name}`))
    const mark = (text: string) => text.replaceAll('__VERSION__', short)
    const short = version.digest('hex').slice(0, 10)
    page.source = mark(html)
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: mark(worker) })
    this.emitFile({ type: 'asset', fileName: `quadro/${file}`, source: code })
  },
}

/**
 * `openPdf` asks pdf.js to make the large images smaller. For images of one bit, as most scans in black and white, it does so by a way that leaves
 * the letters pale and saves no time: they stay whole, unless they are larger than a tablet can hold. For those in layers, whose letters are such an
 * image, it takes most of the time of a page: `ink.ts` does the same faster.
 */
const wholeScans: Plugin = {
  name: 'whole-scans',
  transform(code, id) {
    if (!/pdf\.worker\.mjs/.test(id)) return
    const large = (width: string, height: string) => `(${width} * ${height} > 1e8 || Math.max(${width}, ${height}) > 32767)`
    for (const [was, now] of [
      ['isOffscreenCanvasSupported && ImageResizer.needsToBeResized(drawWidth, drawHeight);', `isOffscreenCanvasSupported && (bpc > 1 || ${large('drawWidth', 'drawHeight')}) && ImageResizer.needsToBeResized(drawWidth, drawHeight);`],
      ['if (ImageResizer.needsToBeResized(width, height)) {', `if (${large('width', 'height')} && ImageResizer.needsToBeResized(width, height)) {`], // in `createMask`, whose images are all of one bit
      ['  async _fillDownscaledRgba(dest, width, height) {\n', '  async _fillDownscaledRgba(dest, width, height) {\n    if (await inked(this, dest, width, height)) return;\n'],
    ]) {
      if (code.split(was).length !== 2) throw new Error(`pdf.js changed: see what became of “${was}”`)
      code = code.replace(was, () => now)
    }
    return { code: `import { inked } from ${JSON.stringify(resolve('src/ink.ts').replaceAll('\\', '/'))};\n${code}`, map: null }
  },
}

export default defineConfig({
  base: './',
  plugins: [boardApart, ourLetters, react(), tailwindcss(), oneFile],
  build: { assetsInlineLimit: () => true, cssCodeSplit: false, modulePreload: false, chunkSizeWarningLimit: 10000, target: 'es2022' },
  worker: { format: 'iife', plugins: () => [wholeScans] },
})
