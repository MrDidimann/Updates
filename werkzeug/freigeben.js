'use strict'
// Wie freigeben.py, aber nur mit Node und ohne Zusatzpakete. So läuft es direkt auf dem PC und der Schlüssel verlässt ihn nicht.
//   node freigeben.js APP VERSION --ordner APPORDNER --exe PROGRAMM.exe [--dateien PFAD...] [--name NAME] [--ziel ORDNER] [--neue-app] --neu "Was ist neu"...
// Schlüssel: $DIDDY_SCHLUESSEL oder „Diddy Updates\schluessel.json“ im Benutzerordner. Schreibt ZIEL/neu.bin und ZIEL/paket-VERSION.bin.
// --neue-app legt für eine App, die es noch nicht gibt, einen eigenen Schlüssel an. Vorhandene Schlüssel werden nie geändert.
const fs = require('fs'); const path = require('path'); const os = require('os'); const crypto = require('crypto'); const zlib = require('zlib')
const [app, version, ...rest] = process.argv.slice(2); const o = { dateien: [], neu: [], weg: [] }; let k = ''
for (const x of rest) { if (x.startsWith('--')) { k = x.slice(2); if (k === 'neue-app') o[k] = true } else if (Array.isArray(o[k])) o[k].push(x); else o[k] = x }
const aus = (t) => { console.error(t); process.exit(1) }
if (!/^[a-z0-9-]{2,40}$/.test(app || '') || !/^\d+(\.\d+){1,3}$/.test(version || '') || !o.ordner || !o.exe) aus('Aufruf: siehe oben in der Datei')
const F = process.env.DIDDY_SCHLUESSEL || path.join(os.homedir(), 'Diddy Updates', 'schluessel.json'); const K = JSON.parse(fs.readFileSync(F, 'utf8'))
if (!K.apps[app]) { if (!o['neue-app']) aus('Für diese App gibt es noch keinen Schlüssel.'); K.apps[app] = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(F + '.neu', JSON.stringify(K, null, 1)); JSON.parse(fs.readFileSync(F + '.neu', 'utf8')); fs.renameSync(F + '.neu', F); console.log('Schlüssel für ' + app + ' angelegt') }
const key = Buffer.from(K.apps[app], 'hex'); const sha = (...b) => { const h = crypto.createHash('sha256'); for (const x of b) h.update(x); return h.digest() }
const zu = (b) => { const iv = crypto.randomBytes(16); const c = crypto.createCipheriv('aes-256-cbc', sha('enc', key), iv); const x = Buffer.concat([Buffer.from('DUP1'), iv, c.update(b), c.final()]); return Buffer.concat([x, crypto.createHmac('sha256', sha('mac', key)).update(x).digest()]) }
fs.writeFileSync(path.join(o.ordner, 'Update.json'), JSON.stringify({ id: app, name: o.name || o.exe.slice(0, -4), version, exe: o.exe, sha: sha(fs.readFileSync(path.join(o.ordner, o.exe))).toString('hex'), key: K.apps[app] }, null, 1))
const L = [...new Set([o.exe, 'Update.json', ...o.dateien].map((p) => p.replace(/\\/g, '/')))].sort(); if (L.some((p) => ['daten', 'data', '..'].includes(p.split('/')[0].toLowerCase()))) aus('Eigene Daten gehören nicht in ein Update')
const B = L.map((p) => fs.readFileSync(path.join(o.ordner, ...p.split('/')))); const kopf = Buffer.from(JSON.stringify({ dateien: L.map((p, i) => ({ p, n: B[i].length })), weg: o.weg })); const n = Buffer.alloc(4); n.writeUInt32LE(kopf.length)
const paket = zu(zlib.gzipSync(Buffer.concat([n, kopf, ...B]), { level: 9 })); const D = o.ziel || path.join(__dirname, '..', app); fs.mkdirSync(D, { recursive: true }); const datei = 'paket-' + version + '.bin'; fs.writeFileSync(path.join(D, datei), paket)
const d = JSON.stringify({ app, v: version, datei, groesse: paket.length, sha: sha(paket).toString('hex'), neu: o.neu, zeit: Math.floor(Date.now() / 1000) }); const s = crypto.sign('sha256', Buffer.from(d, 'utf8'), K.unterschrift).toString('base64')
fs.writeFileSync(path.join(D, 'neu.bin'), zu(Buffer.from(JSON.stringify({ d, s })))); console.log(app, version, L.length, 'Dateien,', Math.round(paket.length / 1024), 'KB')
