/** Input policy for local verification/rendering; never an SVG sanitizer. */

export const MAX_SVG_BYTES = 16 * 1024 * 1024;
export const MAX_WEB_BYTES = 2 * 1024 * 1024;
const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const XMLNS_NS = 'http://www.w3.org/2000/xmlns/';
const INTERNAL_REF = /^#[A-Za-z0-9_.:-]+$/;
const ACTIVE = /^(?:script|foreignObject|iframe|set|discard|animate.*|audio|video|object|link|embed|include|handler|font-face-uri|font-face-src|font-face-format)$/i;

function checkCSS(text) {
  // Escapes/at-rules and unsupported resource functions are outside the
  // static subset. Remove comments before inspecting tokens.
  const css = text.replace(/\/\*[\s\S]*?\*\//g, '');
  if (/\\|@|\/\*|\*\/|(?:image-set|image|expression)\s*\(|(?:^|[;{\s])(?:animation|transition)(?:-[a-z-]+)?\s*:/i.test(css)) {
    throw new Error('Only static, self-contained SVG styles are supported.');
  }
  const urls = /\burl\s*\(/gi;
  let match;
  while ((match = urls.exec(css))) {
    const close = css.indexOf(')', urls.lastIndex);
    if (close < 0) throw new Error('Malformed CSS URL.');
    const value = css.slice(urls.lastIndex, close).trim();
    const unquoted = value.replace(/^(['"])(.*)\1$/, '$2').trim();
    if (!INTERNAL_REF.test(unquoted)) throw new Error('External resources are unsupported.');
    urls.lastIndex = close + 1;
  }
}

/** Validate the supported static subset; returns the original UTF-8 string.
 * No normalization, rewriting or remote-resource resolution is performed.
 * Treat all rendering of unfamiliar SVGs as untrusted native processing.
 */
export function createStaticSvgValidator(sax, byteLength) {
  return function validateStaticSvg(input, {maxBytes = MAX_SVG_BYTES} = {}) {
    let xml;
    if (typeof input === 'string') {
      if (byteLength(input) > maxBytes) throw new Error('SVG exceeds the size limit.');
      xml = input;
    } else {
      if (!(input instanceof Uint8Array) || input.byteLength > maxBytes) throw new Error('SVG exceeds the size limit.');
      xml = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(input);
    }
    if (!xml.length || xml.includes('\0')) throw new Error('Expected a nonempty UTF-8 SVG.');
    const parser = sax.parser(true, {xmlns:true, strictEntities:true});
    let depth = 0, roots = 0, style = null, nodes = 0;
    parser.ondoctype = parser.onsgmldeclaration = () => { throw new Error('DTDs and entity declarations are unsupported.'); };
    parser.onprocessinginstruction = ({name, body}) => {
      if (name !== 'xml' || roots || /encoding\s*=\s*["'](?!utf-8["'])/i.test(body)) {
        throw new Error('Expected UTF-8 SVG without processing instructions.');
      }
    };
    parser.onopentag = tag => {
      if (!depth && (++roots !== 1 || tag.name !== 'svg' || (tag.uri && tag.uri !== SVG_NS))) throw new Error('Expected one SVG root.');
      if (++depth > 128 || ++nodes > 50000) throw new Error('SVG exceeds the static complexity limit.');
      if (style !== null || ACTIVE.test(tag.local) || (tag.uri && tag.uri !== SVG_NS)) throw new Error('Only self-contained static SVG elements are supported.');
      if (tag.local.toLowerCase() === 'style') style = '';
      for (const {name, local, uri, value} of Object.values(tag.attributes)) {
        if (uri === XMLNS_NS) continue;
        if (/^on[a-z]/i.test(local) || (uri === XML_NS && local === 'base') || /^xml:base$/i.test(name)) throw new Error('Event handlers and external bases are unsupported.');
        if (uri && ![XML_NS, XLINK_NS, SVG_NS].includes(uri)) throw new Error('Unsupported attribute namespace.');
        if (/^(href|src|poster|data|srcset)$/i.test(local)) {
          if (!INTERNAL_REF.test(value.trim())) throw new Error('Only internal fragment references are supported.');
        } else if (/^(style|fill|stroke|filter|mask|clip-path|cursor|marker.*)$/i.test(local) || /url\s*\(|@import|\\/i.test(value)) {
          checkCSS(value);
        }
      }
    };
    parser.ontext = parser.oncdata = value => { if (style !== null) style += value; };
    parser.onclosetag = () => { if (style !== null) { checkCSS(style); style = null; } depth--; };
    parser.write(xml).close();
    if (roots !== 1 || depth !== 0) throw new Error('Expected a complete SVG file.');
    return xml;
  };
}
