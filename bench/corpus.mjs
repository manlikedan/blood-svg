// Generate deterministic, original test inputs locally. No external artwork.
import {readdir} from 'node:fs/promises';
import {generateFixtures} from './fixtures.mjs';

const dir = 'work/input';
const names = await generateFixtures(dir);
const extra = (await readdir(dir)).filter(name => name.endsWith('.svg') && !names.includes(name));
if (extra.length) throw Error('Unexpected SVG files in ' + dir + '; use a clean synthetic fixture directory.');
console.log('Prepared', names.length, 'synthetic SVGs in', dir);
