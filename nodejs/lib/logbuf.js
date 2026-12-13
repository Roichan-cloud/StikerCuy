'use strict';
/** Menyimpan ~400 baris log terakhir di memori supaya bisa dibaca di HP lewat halaman /log. */
const util = require('node:util');
const lines = [];
const MAX = 400;
function push(level, args) {
  const s = args.map((a) => (a instanceof Error ? (a.stack || a.message) : typeof a === 'string' ? a : util.inspect(a, { depth: 3, breakLength: 120 }))).join(' ');
  lines.push(`${new Date().toISOString().slice(11, 19)} ${level} ${s}`.slice(0, 2000));
  if (lines.length > MAX) lines.splice(0, lines.length - MAX);
}
function install() {
  for (const level of ['log', 'warn', 'error']) {
    const orig = console[level].bind(console);
    console[level] = (...args) => { try { push(level, args); } catch { /* abaikan */ } orig(...args); };
  }
}
module.exports = { install, text: () => lines.join('\n') || '(log masih kosong)' };
