// The page of a plugin at the second address. Anybody can have written its script, so it runs locked in: it can draw itself and
// talk to the app, and nothing else. What each part of the lock stops was tried in Chrome and in WebKit.
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import type { Store } from '../db/store.ts'
import { PAGE_TYPES } from '../plugins/folder.ts'
import { pageFile, type Installed } from '../plugins/installed.ts'

/**
 * Stands before every script of a plugin, in the same line. It takes away what a policy cannot stop: WebRTC and WebTransport,
 * and every way to make a <link>, which WebKit follows to any address. Frames and objects go too, because nothing could be
 * shown in them. It keeps its own copies of what it needs, so that a script cannot change them under its hands.
 */
export const LOCK = `(()=>{'use strict';const g=globalThis;for(const k of ['RTCPeerConnection','webkitRTCPeerConnection','RTCDataChannel','RTCIceTransport','RTCDtlsTransport','WebTransport','XSLTProcessor'])try{delete g[k]}catch{};if(g.corpoLock)return;Object.defineProperty(g,'corpoLock',{value:true});const{apply}=Reflect,{toLowerCase,lastIndexOf,slice}=String.prototype,NO={__proto__:null,link:1,iframe:1,frame:1,frameset:1,object:1,embed:1,fencedframe:1,portal:1},check=n=>{const s=apply(toLowerCase,n,[]);if(NO[apply(slice,s,[apply(lastIndexOf,s,[':'])+1])]===1)throw new TypeError('Corpo does not allow this element in a plugin.')},d=Document.prototype,i=DOMImplementation.prototype,{createElement,createElementNS,execCommand}=d,{createDocument}=i;d.createElement=function(n){n=\`\${n}\`;check(n);return apply(createElement,this,[n])};d.createElementNS=function(s,n){n=\`\${n}\`;check(n);return apply(createElementNS,this,[s,n])};i.createDocument=function(s,n,t=null){if(n!=null){n=\`\${n}\`;check(n)}return apply(createDocument,this,[s,n,t])};if(execCommand)d.execCommand=function(c,u,v){c=\`\${c}\`;return apply(toLowerCase,c,[])==='inserthtml'?false:apply(execCommand,this,[c,u,v])};if(g.CustomElementRegistry){const r=CustomElementRegistry.prototype,{define}=r;r.define=function(n,c){return apply(define,this,[n,c])}}})();`

/** Files of Corpo stand below "-/", which no file of a plugin can be called. */
const OWN = '-/'
const own = (name: string) => readFileSync(new URL(`./${name}`, import.meta.url))
const GUIDE: Readonly<Record<string, { type: string; body: Buffer }>> = {
  [`${OWN}guide.css`]: { type: 'text/css; charset=utf-8', body: own('guide.css') },
  [`${OWN}Geist.woff2`]: { type: 'font/woff2', body: own('Geist.woff2') },
  [`${OWN}GeistMono.ttf`]: { type: 'font/ttf', body: own('GeistMono.ttf') },
  // The messages between a page and the app. It has the lock before it like every script.
  [`${OWN}corpo.js`]: { type: PAGE_TYPES['.js']!, body: Buffer.concat([Buffer.from(LOCK), own('corpo.js')]) },
}
/**
 * Runs before the plugin and is a file of its own, because a script can hide the names that a text before it uses. At its end it
 * tells the app that the page came, before any line of the plugin runs. The sign of the other pages, an empty frame, is no good
 * here, because a script could take it out before the app looks. A refusal, an error and a server that is away send no message.
 * The app answers at once with a private line. That can be before the module of the plugin runs, so the line is kept here for it.
 */
const KEEP_LINE = `(()=>{let give;Object.defineProperty(globalThis,'corpoPort',{value:new Promise(done=>{give=done})});addEventListener('message',function take(e){if(e.source!==parent||e.data?.corpo!=='port'||!e.ports[0])return;removeEventListener('message',take);give(e.ports[0])})})();`
const lockFile = (appOrigin: string): string => `${LOCK}${KEEP_LINE}parent.postMessage({corpo:'shown'},${JSON.stringify(appOrigin)});`

/** `base` is the address of this page with a / at its end. Nothing outside of it can be loaded, and nothing at all can be sent. */
export const pluginHeaders = (base: string, appOrigin: string): Record<string, string> => ({
  'content-security-policy': [
    `default-src 'none'`, `script-src ${base}`, `style-src ${base} 'unsafe-inline'`, `img-src ${base} data:`, `font-src ${base} data:`, `media-src ${base} data:`,
    `connect-src 'none'`, `worker-src 'none'`, `frame-src 'none'`, `object-src 'none'`, `form-action 'none'`, `base-uri 'none'`, `frame-ancestors ${appOrigin}`,
    `require-trusted-types-for 'script'`, `trusted-types 'none'`, 'sandbox allow-scripts',
  ].join('; '),
  // Chrome knows this one. It reads the address as a pattern, so the address holds no character with a meaning there.
  'connection-allowlist': `("${base}*")`,
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), display-capture=(), clipboard-read=(), clipboard-write=(), fullscreen=(), payment=(), usb=(), serial=(), hid=(), bluetooth=(), midi=(), publickey-credentials-get=(), identity-credentials-get=(), screen-wake-lock=(), web-share=(), focus-without-user-activation=()',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store',
  'x-dns-prefetch-control': 'off',
  // A page in a sandbox asks for its scripts and fonts as "null".
  'access-control-allow-origin': '*',
})

const escape = (text: string): string => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)

/** Without a <link>, also for the styles: a script could give it another address. */
export const pluginHtml = ({ facts }: Installed): string => {
  const page = facts.page!
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escape(page.title)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<script src="${OWN}lock.js"></script>
<style>${[`${OWN}guide.css`, ...page.styles].map(s => `@import "${escape(s)}";`).join(' ')}</style>
<script type="module" src="${escape(page.script)}"></script>
</head>
<body><div id="page"></div></body>
</html>
`
}

/** `name` is what follows the address of the page, empty for the page itself. */
export function pluginAnswer(store: Store, plugin: Installed, name: string, appOrigin: string): { headers: Record<string, string>; body: string | Buffer } | undefined {
  if (!plugin.facts.page) return undefined
  if (name === '') return { headers: { 'content-type': 'text/html; charset=utf-8' }, body: pluginHtml(plugin) }
  // Only the page itself can be opened as a page. An SVG that is opened as a page can hold a fixed <link>, and WebKit follows that.
  const file = (type: string, body: string | Buffer) => ({ headers: { 'content-type': type, 'content-disposition': 'attachment' }, body })
  if (name === `${OWN}lock.js`) return file(PAGE_TYPES['.js']!, lockFile(appOrigin))
  if (Object.hasOwn(GUIDE, name)) return file(GUIDE[name]!.type, GUIDE[name]!.body)
  const content = pageFile(store, plugin.id, name)
  const type = PAGE_TYPES[extname(name)]
  if (!content || !type) return undefined
  return file(type, extname(name) === '.js' ? Buffer.concat([Buffer.from(LOCK), content]) : content)
}
