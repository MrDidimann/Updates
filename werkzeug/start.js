'use strict'
// Startet die App. Lässt sich eine frisch eingespielte Version nicht starten, kommt von selbst die vorherige zurück.
const fs = require('fs'); const path = require('path'); const { app } = require('electron')
const W = process.env.DIDDY_WURZEL && !app.isPackaged ? process.env.DIDDY_WURZEL : path.dirname(process.execPath)
const A = path.join(W, 'Daten', 'Update'); const F = path.join(A, 'stand.json')
const lebt = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
function zurueck (s) {
  for (const p of s.neu) try { fs.rmSync(path.join(W, p), { force: true }) } catch {}
  for (const p of s.alt) try { fs.copyFileSync(path.join(A, 'vorher', p), path.join(W, p)) } catch {}
  try { fs.writeFileSync(path.join(A, 'zurueck.json'), JSON.stringify({ v: s.auf, zeit: Date.now() })) } catch {}
  fs.rmSync(F, { force: true }); app.relaunch(); app.exit(0)
}
let s = null; try { s = JSON.parse(fs.readFileSync(F, 'utf8')) } catch {}
if (s && !(s.pid && s.pid !== process.pid && lebt(s.pid))) {
  s.versuche = (s.versuche || 0) + 1; s.pid = process.pid
  if (s.versuche > 2) zurueck(s); else { try { fs.writeFileSync(F, JSON.stringify(s)) } catch {} los() }
} else los()
function los () { try { require('./main.js') } catch (e) { if (s) zurueck(s); else throw e } }
