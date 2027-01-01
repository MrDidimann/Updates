'use strict'
// Update-Funktion der Diddy-Apps. Die Updates liegen verschlüsselt auf GitHub (MrDidimann/Updates/<app>).
// Eingespielt wird nur, was mit dem Schlüssel dieser App verschlüsselt UND richtig unterschrieben ist.
let fs; try { fs = require('original-fs') } catch { fs = require('fs') } // in Electron: .asar wie normale Dateien behandeln
const path = require('path'); const crypto = require('crypto'); const zlib = require('zlib')
const BASIS = process.env.DIDDY_UPDATES || 'https://raw.githubusercontent.com/MrDidimann/Updates/main'
const PUB = `-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAwlF0Y4EAntG05xCElFk7
qatloncrVO4nO5XU8zatLjmnzaddNblTyApNDu88wG7IK1Qov2OaWhK61WtKYBiU
L5xN2jB7FO6S0xM/qyH8+Q0E5onVf1eUbWz6iwyjJoqZjkBS9PuJrs9o0xKb34iz
/uYrOklpdULC3SRBg8dHyyUqKc4mBM3hlfyYkBnbVgjSS06iYkPqizh17LjYVpEv
GC+tefy9pETDr80ikzkWepzoT3MB1EkpKUJkFHQcBwliPfnZrlT2HzWhGn1+co3S
0DWrAHI/Cu9YaaB0d8ePH4/9CFkLwK6wOSF4gc3AfBeFHM7Dd1Pd6bvAbvY6mklS
MonGweVPzY1Jfsp7wacB7zKG7T3CtLvo5PpzFykAe4cIl+8XO9IoCPTNjIMzQ6n0
pH30f0r7UTYltRkpvxUxW+b5Ynh7kKtt0u93am7bqy5MM8W4IhV4D5jt4VJIodcd
dAIQ67X//IRkwDGrZvktdroVUjZewnfRgwOiHpmdHIE3AgMBAAE=
-----END PUBLIC KEY-----`
const h256 = (...b) => { const h = crypto.createHash('sha256'); for (const x of b) h.update(x); return h.digest() }

function oeffne (buf, key) {
  const k = Buffer.from(key, 'hex'); const n = buf.length
  if (n < 68 || buf.toString('latin1', 0, 4) !== 'DUP1') throw new Error('Das ist kein Update.')
  const mac = crypto.createHmac('sha256', h256('mac', k)).update(buf.subarray(0, n - 32)).digest()
  if (!crypto.timingSafeEqual(mac, buf.subarray(n - 32))) throw new Error('Das Update passt nicht zu dieser App.')
  const d = crypto.createDecipheriv('aes-256-cbc', h256('enc', k), buf.subarray(4, 20))
  return Buffer.concat([d.update(buf.subarray(20, n - 32)), d.final()])
}
const zahlen = (v) => String(v || '0').split('.').map((x) => parseInt(x, 10) || 0)
function neuer (a, b) { const x = zahlen(a); const y = zahlen(b); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false }
// Nur Pfade innerhalb des App-Ordners, nie in die eigenen Daten
function sicher (p, tabu) {
  const t = String(p).split('/')
  if (!p || p.length > 300 || /[\\:*?"<>|\x00-\x1f]/.test(p) || t.some((x) => !x || x === '.' || x === '..' || /[. ]$/.test(x))) return false
  return !tabu.some((x) => x.toLowerCase() === t[0].toLowerCase())
}
async function hole (url, bei, max = 400e6) {
  const ab = new AbortController(); let uhr = setTimeout(() => ab.abort(), 20000)
  try {
    const r = await fetch(url, { cache: 'no-store', signal: ab.signal })
    if (r.status === 404) return null
    if (!r.ok) throw new Error('Der Update-Server antwortet nicht (' + r.status + ').')
    const L = []; let n = 0
    for await (const c of r.body) { clearTimeout(uhr); uhr = setTimeout(() => ab.abort(), 30000); L.push(Buffer.from(c)); n += c.length; if (n > max) throw new Error('Das Update ist zu groß.'); if (bei) bei(n) }
    return Buffer.concat(L)
  } catch (e) { throw ab.signal.aborted || /fetch failed|network|terminated/i.test(e.message) ? new Error('Keine Verbindung zum Update-Server.') : e } finally { clearTimeout(uhr) }
}

// id: Ordner auf GitHub, wurzel: App-Ordner, ablage: hier liegen Zwischenstände, tabu: Ordner, die ein Update nie anfasst
module.exports = function update ({ id, key, version, wurzel, ablage, tabu = ['Daten', 'data'], melde = () => {} }) {
  const S = { stand: '', v: '', neu: [], groesse: 0, prozent: 0, fehler: '', version, weg: '' } // weg: diese Version ließ sich nicht starten und wurde zurückgenommen
  const sag = (o) => { Object.assign(S, o); melde({ ...S }) }
  const F = path.join(ablage, 'stand.json'); const Z = path.join(ablage, 'zurueck.json'); const ALT = path.join(ablage, 'vorher')
  let info = null; let laeuft = false
  const lies = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return null } }
  const ziel = (p) => path.join(wurzel, ...p.split('/'))

  async function suche (vonHand) {
    if (laeuft) return S
    sag({ stand: 'sucht', fehler: '' })
    try {
      const b = await hole(`${BASIS}/${id}/neu.bin`, null, 1e6)
      if (!b) { sag({ stand: 'aktuell' }); return S }
      const o = JSON.parse(oeffne(b, key).toString('utf8'))
      if (!crypto.verify('sha256', Buffer.from(o.d, 'utf8'), PUB, Buffer.from(o.s, 'base64'))) throw new Error('Die Unterschrift vom Update stimmt nicht.')
      const d = JSON.parse(o.d); if (d.app !== id) throw new Error('Das Update gehört zu einer anderen App.')
      const weg = lies(Z); S.weg = weg ? weg.v : ''; const kaputt = weg && weg.v === d.v && !vonHand // ließ sich schon einmal nicht starten
      info = neuer(d.v, version) && !kaputt ? d : null
      sag(info ? { stand: 'neu', v: d.v, neu: d.neu || [], groesse: d.groesse } : { stand: 'aktuell', v: '' })
    } catch (e) { sag({ stand: 'fehler', fehler: e.message }) }
    return S
  }

  async function lade () {
    const d = info; sag({ stand: 'laedt', prozent: 0 }); let p0 = 0
    const url = /^https:\/\/github\.com\/MrDidimann\//.test(d.datei) ? d.datei : `${BASIS}/${id}/${path.posix.basename(d.datei)}`
    const b = await hole(url, (n) => { const p = Math.min(99, Math.floor(n / d.groesse * 100)); if (p !== p0) { p0 = p; sag({ prozent: p }) } })
    if (!b || b.length !== d.groesse || h256(b).toString('hex') !== d.sha) throw new Error('Das Update ist nicht vollständig angekommen. Versuch es gleich noch einmal.')
    const k = zlib.gunzipSync(oeffne(b, key)); const n = k.readUInt32LE(0); const kopf = JSON.parse(k.toString('utf8', 4, 4 + n))
    const D = []; let a = 4 + n
    for (const f of kopf.dateien) { if (!sicher(f.p, tabu)) throw new Error('Das Update enthält einen ungültigen Pfad.'); D.push({ p: f.p, b: k.subarray(a, a + f.n) }); a += f.n }
    if (a !== k.length) throw new Error('Das Update ist beschädigt.')
    const weg = (kopf.weg || []).filter((p) => sicher(p, tabu))
    return { D, weg }
  }

  // Tauscht die Dateien aus. Geht dabei etwas schief, liegt danach wieder genau der alte Stand da.
  function tausche ({ D, weg }) {
    const alt = []; const neu = []
    fs.rmSync(ALT, { recursive: true, force: true }); fs.mkdirSync(ALT, { recursive: true })
    const sichere = (p) => { const q = path.join(ALT, ...p.split('/')); fs.mkdirSync(path.dirname(q), { recursive: true }); fs.copyFileSync(ziel(p), q); alt.push(p) }
    for (const { p, b } of D) {
      const z = ziel(p); if (fs.existsSync(z)) { if (Buffer.compare(fs.readFileSync(z), b) === 0) continue; sichere(p) } else neu.push(p)
      fs.mkdirSync(path.dirname(z), { recursive: true }); fs.writeFileSync(z + '.neu~', b)
    }
    for (const p of weg) if (fs.existsSync(ziel(p))) sichere(p)
    const stand = { von: version, auf: info.v, alt, neu, versuche: 0, zeit: Date.now() }
    fs.writeFileSync(F, JSON.stringify(stand)); fs.rmSync(Z, { force: true })
    try {
      for (const p of alt.concat(neu)) { const z = ziel(p); if (fs.existsSync(z + '.neu~')) setze(z + '.neu~', z); else fs.rmSync(z, { force: true }) }
    } catch (e) { zurueck(stand); throw new Error('Windows gibt eine Datei gerade nicht her. Schließ die App ganz und versuch es noch einmal.') }
  }
  // Laufende Programme lassen sich nicht überschreiben, aber umbenennen.
  function setze (von, nach) { try { fs.renameSync(von, nach) } catch { fs.renameSync(nach, nach + '.alt~'); fs.renameSync(von, nach) } }
  function zurueck (s) {
    for (const p of s.neu) { fs.rmSync(ziel(p) + '.neu~', { force: true }); fs.rmSync(ziel(p), { force: true }) }
    for (const p of s.alt) { fs.rmSync(ziel(p) + '.neu~', { force: true }); const q = ziel(p) + '.neu~'; fs.copyFileSync(path.join(ALT, ...p.split('/')), q); setze(q, ziel(p)) }
    fs.rmSync(F, { force: true })
  }

  async function einspielen () { // true: fertig, die App muss jetzt neu starten
    if (!info || laeuft) return false; laeuft = true
    try { const x = await lade(); tausche(x); sag({ stand: 'bereit', prozent: 100 }); return true } catch (e) { sag({ stand: 'fehler', fehler: e.message }); return false } finally { laeuft = false }
  }
  // Nach dem ersten guten Start: Zwischenstände aufräumen. Liefert, was gerade neu eingespielt wurde.
  function gut () {
    const s = lies(F); fs.rmSync(F, { force: true }); fs.rmSync(ALT, { recursive: true, force: true })
    if (s) for (const p of s.alt) fs.rmSync(ziel(p) + '.alt~', { force: true })
    return s
  }
  function zurueckholen () { const s = lies(F); if (!s) return false; zurueck(s); fs.writeFileSync(Z, JSON.stringify({ v: s.auf, zeit: Date.now() })); return true }
  return { suche, einspielen, gut, S, zurueckholen, frisch: () => lies(F) }
}
Object.assign(module.exports, { oeffne, neuer, sicher, hole, h256, PUB, BASIS })
