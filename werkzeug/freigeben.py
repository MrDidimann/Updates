#!/usr/bin/env python3
"""Gibt ein Update fuer eine Diddy-App frei (Anleitung: CLAUDE.md).

  freigeben.py APP VERSION --ordner APPORDNER --dateien MUSTER... [--weg PFAD...] --neu "Was ist neu"...
  freigeben.py APP VERSION --ordner APPORDNER --exe PROGRAMM.exe --neu "Was ist neu"...

Liest die Schluessel aus $DIDDY_SCHLUESSEL und schreibt APP/neu.bin und APP/paket-VERSION.bin ins Repo ($DIDDY_REPO
oder der Ordner ueber diesem Skript). Danach committen und pushen."""
import argparse, base64, glob, gzip, hashlib, hmac, json, os, struct, sys, time
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
p = argparse.ArgumentParser(); p.add_argument('app'); p.add_argument('version'); p.add_argument('--ordner', required=True)
p.add_argument('--dateien', nargs='+', default=[]); p.add_argument('--exe'); p.add_argument('--name'); p.add_argument('--weg', nargs='*', default=[]); p.add_argument('--neu', nargs='*', default=[]); a = p.parse_args()
K = json.load(open(os.environ.get('DIDDY_SCHLUESSEL', '/home/claude/updkeys/schluessel.json'))); key = bytes.fromhex(K['apps'][a.app])
REPO = os.environ.get('DIDDY_REPO') or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sha = lambda *b: hashlib.sha256(b''.join(b)).digest()
def zu(b):
    iv = os.urandom(16); n = 16 - len(b) % 16; e = Cipher(algorithms.AES(sha(b'enc', key)), modes.CBC(iv)).encryptor()
    x = b'DUP1' + iv + e.update(b + bytes([n]) * n) + e.finalize(); return x + hmac.new(sha(b'mac', key), x, 'sha256').digest()
if a.exe: # Programme, die sich nicht selbst aktualisieren: Diddy's Brain erkennt sie an der Update.json daneben
    json.dump(dict(id=a.app, name=a.name or a.exe[:-4], version=a.version, exe=a.exe, sha=hashlib.sha256(open(os.path.join(a.ordner, a.exe), 'rb').read()).hexdigest(), key=K['apps'][a.app]), open(os.path.join(a.ordner, 'Update.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    a.dateien += [a.exe, 'Update.json']
L = sorted({os.path.relpath(f, a.ordner).replace(os.sep, '/') for m in a.dateien for f in glob.glob(os.path.join(a.ordner, m), recursive=True) if os.path.isfile(f)})
if not L: sys.exit('Keine Dateien gefunden')
if any(f.split('/')[0].lower() in ('daten', 'data') or f.startswith('..') for f in L): sys.exit('Eigene Daten gehoeren nicht in ein Update')
B = [open(os.path.join(a.ordner, f), 'rb').read() for f in L]
kopf = json.dumps(dict(dateien=[dict(p=f, n=len(b)) for f, b in zip(L, B)], weg=a.weg), ensure_ascii=False).encode()
paket = zu(gzip.compress(struct.pack('<I', len(kopf)) + kopf + b''.join(B), 9, mtime=0)); D = os.path.join(REPO, a.app); os.makedirs(D, exist_ok=True)
# Das vorige Paket bleibt noch liegen, weil GitHub die alte neu.bin bis zu fuenf Minuten lang weiter ausliefert.
alte = sorted((f for f in os.listdir(D) if f.startswith('paket-')), key=lambda f: [int(x) if x.isdigit() else 0 for x in f[6:-4].split('.')])
for f in alte[:-1]: os.remove(os.path.join(D, f))
n = f'paket-{a.version}.bin'; open(os.path.join(D, n), 'wb').write(paket)
d = json.dumps(dict(app=a.app, v=a.version, datei=n, groesse=len(paket), sha=hashlib.sha256(paket).hexdigest(), neu=a.neu, zeit=int(time.time())), ensure_ascii=False)
s = serialization.load_pem_private_key(K['unterschrift'].encode(), None).sign(d.encode(), padding.PKCS1v15(), hashes.SHA256())
open(os.path.join(D, 'neu.bin'), 'wb').write(zu(json.dumps(dict(d=d, s=base64.b64encode(s).decode()), ensure_ascii=False).encode()))
print(a.app, a.version, len(L), 'Dateien,', round(len(paket) / 1024), 'KB')
