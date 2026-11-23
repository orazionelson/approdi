// Dalla build a file unico (dist/index.html) ricava dist/approdi.html, la pagina da pubblicare:
// il servizio che la ospita aggiunge da sé doctype, <html>, <head> e <body>, quindi qui si toglie lo scheletro.
import { readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync('dist/index.html', 'utf8');
const pick = (re) => [...src.matchAll(re)].map(m => m[0]).join('\n');
const title = pick(/<title>[\s\S]*?<\/title>/g);
const links = pick(/<link\b[^>]*>/g);
const styles = pick(/<style\b[^>]*>[\s\S]*?<\/style>/g);
const scripts = pick(/<script\b[^>]*>[\s\S]*?<\/script>/g);
const body = src.slice(src.indexOf('<body>') + 6, src.lastIndexOf('</body>')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '').trim();
writeFileSync('dist/approdi.html', [title, links, styles, body, scripts].join('\n'));
console.log('dist/approdi.html', (src.length / 1024).toFixed(0) + ' KB');
