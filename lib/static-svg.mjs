/** Node wrapper around the shared static SVG input policy. */
import sax from 'sax';
import {createStaticSvgValidator} from './static-svg-core.mjs';
export {MAX_SVG_BYTES, MAX_WEB_BYTES} from './static-svg-core.mjs';
export const validateStaticSvg = createStaticSvgValidator(sax, text => Buffer.byteLength(text));
