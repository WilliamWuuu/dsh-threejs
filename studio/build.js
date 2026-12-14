import { build } from 'esbuild-wasm'
import { fileURLToPath } from 'node:url'

await build({
  absWorkingDir:fileURLToPath(new URL('.',import.meta.url)),
  entryPoints:['client.jsx'],
  bundle:true, format:'cjs', target:'es2022', external:['react','react-dom'],
  loader:{'.css':'text','.svg':'text'}, outfile:'dist/client.js', minify:true,
  banner:{js:'window.__ModuleLoader__.load({id:"dsh-threejs",factory(require){const module={exports:{}};'},
  footer:{js:'return module.exports}});'}
})
