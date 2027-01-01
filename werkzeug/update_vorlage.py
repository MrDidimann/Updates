# ================================================================ Updates (Diddy-Apps)
# Die Updates liegen verschlüsselt auf GitHub (MrDidimann/Updates/<app>). Eingespielt wird nur, was mit dem Schlüssel
# dieser App verschlüsselt UND richtig unterschrieben ist. Kommt ohne Zusatzpakete aus.
VERSION = "@@VERSION@@"


class DiddyUpdate:
    APP = "@@APP@@"
    _KEY = "@@KEY@@"
    _N = int("@@N@@", 16)

    def __init__(self, datei, ablage):
        import os
        self.datei, self.ablage = os.path.abspath(datei), str(ablage)
        self.basis = os.environ.get("DIDDY_UPDATES", "https://raw.githubusercontent.com/MrDidimann/Updates/main")
        self.stand, self.v, self.neu, self.prozent, self.fehler, self.weg, self._d = "", "", [], 0, "", "", None
        self._stand = os.path.join(self.ablage, "update-stand.json")
        self._vorher = os.path.join(self.ablage, "update-vorher.txt")
        self._weg = os.path.join(self.ablage, "update-zurueck.json")

    # ---- Entschlüsseln und prüfen
    @staticmethod
    def _aes_cbc(key, iv, daten):
        def mal(a, b):
            r = 0
            while b:
                if b & 1:
                    r ^= a
                a = (a << 1) ^ (0x11B if a & 128 else 0)
                b >>= 1
            return r
        s, p, q = [0] * 256, 1, 1
        while True:
            p = p ^ ((p << 1) & 255) ^ (0x1B if p & 128 else 0)
            q ^= q << 1
            q ^= q << 2
            q ^= q << 4
            q &= 255
            if q & 128:
                q ^= 9
            s[p] = (q ^ (q << 1 | q >> 7) ^ (q << 2 | q >> 6) ^ (q << 3 | q >> 5) ^ (q << 4 | q >> 4)) & 255 ^ 0x63
            if p == 1:
                break
        s[0] = 0x63
        inv = [0] * 256
        for i, x in enumerate(s):
            inv[x] = i
        w, rc = [list(key[i:i + 4]) for i in range(0, 32, 4)], 1
        for i in range(8, 60):
            t = w[i - 1][:]
            if i % 8 == 0:
                t = [s[t[1]] ^ rc, s[t[2]], s[t[3]], s[t[0]]]
                rc = mal(rc, 2)
            elif i % 8 == 4:
                t = [s[x] for x in t]
            w.append([a ^ b for a, b in zip(w[i - 8], t)])
        T = []
        for m in ((14, 9, 13, 11), (11, 14, 9, 13), (13, 11, 14, 9), (9, 13, 11, 14)):
            T.append([mal(x, m[0]) << 24 | mal(x, m[1]) << 16 | mal(x, m[2]) << 8 | mal(x, m[3]) for x in inv])
        T0, T1, T2, T3 = T
        wort = [int.from_bytes(bytes(x), "big") for x in w]
        rk = []
        for r in range(15):
            z = wort[4 * r:4 * r + 4]
            if 0 < r < 14:
                z = [T0[s[x >> 24]] ^ T1[s[x >> 16 & 255]] ^ T2[s[x >> 8 & 255]] ^ T3[s[x & 255]] for x in z]
            rk.append(z)
        aus, vor = bytearray(), int.from_bytes(iv, "big")
        for o in range(0, len(daten), 16):
            block = int.from_bytes(daten[o:o + 16], "big")
            a, b, c, d = (x ^ k for x, k in zip((block >> 96, block >> 64 & 0xFFFFFFFF, block >> 32 & 0xFFFFFFFF,
                                                 block & 0xFFFFFFFF), rk[14]))
            for r in range(13, 0, -1):
                k = rk[r]
                a, b, c, d = (T0[a >> 24] ^ T1[d >> 16 & 255] ^ T2[c >> 8 & 255] ^ T3[b & 255] ^ k[0],
                              T0[b >> 24] ^ T1[a >> 16 & 255] ^ T2[d >> 8 & 255] ^ T3[c & 255] ^ k[1],
                              T0[c >> 24] ^ T1[b >> 16 & 255] ^ T2[a >> 8 & 255] ^ T3[d & 255] ^ k[2],
                              T0[d >> 24] ^ T1[c >> 16 & 255] ^ T2[b >> 8 & 255] ^ T3[a & 255] ^ k[3])
            k = rk[0]
            a, b, c, d = ((inv[a >> 24] << 24 | inv[d >> 16 & 255] << 16 | inv[c >> 8 & 255] << 8 | inv[b & 255]) ^ k[0],
                          (inv[b >> 24] << 24 | inv[a >> 16 & 255] << 16 | inv[d >> 8 & 255] << 8 | inv[c & 255]) ^ k[1],
                          (inv[c >> 24] << 24 | inv[b >> 16 & 255] << 16 | inv[a >> 8 & 255] << 8 | inv[d & 255]) ^ k[2],
                          (inv[d >> 24] << 24 | inv[c >> 16 & 255] << 16 | inv[b >> 8 & 255] << 8 | inv[a & 255]) ^ k[3])
            aus += ((a << 96 | b << 64 | c << 32 | d) ^ vor).to_bytes(16, "big")
            vor = block
        n = aus[-1]
        if not 1 <= n <= 16 or aus[-n:] != bytes([n]) * n:
            raise ValueError("Das Update ist beschädigt.")
        return bytes(aus[:-n])

    def _oeffne(self, b):
        import hashlib
        import hmac
        key = bytes.fromhex(self._KEY)
        if len(b) < 68 or b[:4] != b"DUP1":
            raise ValueError("Das ist kein Update.")
        if not hmac.compare_digest(hmac.new(hashlib.sha256(b"mac" + key).digest(), b[:-32], "sha256").digest(), b[-32:]):
            raise ValueError("Das Update passt nicht zu dieser App.")
        return self._aes_cbc(hashlib.sha256(b"enc" + key).digest(), b[4:20], b[20:-32])

    def _echt(self, text, unterschrift):
        import hashlib
        n = (self._N.bit_length() + 7) // 8
        if len(unterschrift) != n:
            return False
        h = bytes.fromhex("3031300d060960864801650304020105000420") + hashlib.sha256(text).digest()
        soll = b"\0\1" + b"\xff" * (n - len(h) - 3) + b"\0" + h
        return pow(int.from_bytes(unterschrift, "big"), 65537, self._N).to_bytes(n, "big") == soll

    def _hole(self, name, bei=None, groesse=0):
        import urllib.error
        import urllib.request
        try:
            with urllib.request.urlopen(urllib.request.Request(f"{self.basis}/{self.APP}/{name}",
                                                               headers={"User-Agent": "Diddy-Update"}), timeout=20) as r:
                teile, n = [], 0
                while True:
                    c = r.read(65536)
                    if not c:
                        return b"".join(teile)
                    teile.append(c)
                    n += len(c)
                    if n > 50_000_000:
                        raise ValueError("Das Update ist zu groß.")
                    if bei and groesse:
                        bei(min(99, n * 100 // groesse))
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            raise ValueError(f"Der Update-Server antwortet nicht ({e.code}).")
        except OSError:
            raise ValueError("Keine Verbindung zum Update-Server.")

    def _lies(self, f):
        import json
        try:
            with open(f, encoding="utf-8") as h:
                return json.load(h)
        except Exception:
            return None

    @staticmethod
    def _zahlen(v):
        return ([int(x) if x.isdigit() else 0 for x in str(v).split(".")] + [0, 0, 0, 0])[:4]

    # ---- Ablauf (suche und einspielen laufen in einem eigenen Thread)
    def suche(self, von_hand=False):
        import base64
        import json
        if self.stand in ("laedt", "bereit"):
            return
        self.stand, self.fehler = "sucht", ""
        try:
            b = self._hole("neu.bin")
            weg = self._lies(self._weg)
            self.weg = weg["v"] if weg else ""
            self._d = None
            if b:
                o = json.loads(self._oeffne(b))
                if not self._echt(o["d"].encode("utf-8"), base64.b64decode(o["s"])):
                    raise ValueError("Die Unterschrift vom Update stimmt nicht.")
                d = json.loads(o["d"])
                if d["app"] != self.APP:
                    raise ValueError("Das Update gehört zu einer anderen App.")
                if self._zahlen(d["v"]) > self._zahlen(VERSION) and (von_hand or self.weg != d["v"]):
                    self._d, self.v, self.neu = d, d["v"], d.get("neu") or []
            self.stand = "neu" if self._d else "aktuell"
        except Exception as e:
            self.stand, self.fehler = "fehler", str(e)

    def einspielen(self):
        """Lädt und prüft das Update und tauscht das Skript aus. True: jetzt neu starten."""
        import gzip
        import hashlib
        import json
        import os
        d = self._d
        if not d or self.stand != "neu":
            return False
        self.stand, self.prozent = "laedt", 0
        try:
            b = self._hole(os.path.basename(d["datei"]), lambda p: setattr(self, "prozent", p), d["groesse"])
            if not b or len(b) != d["groesse"] or hashlib.sha256(b).hexdigest() != d["sha"]:
                raise ValueError("Das Update ist nicht vollständig angekommen. Versuch es gleich noch einmal.")
            k = gzip.decompress(self._oeffne(b))
            n = int.from_bytes(k[:4], "little")
            dateien = json.loads(k[4:4 + n])["dateien"]
            name = os.path.basename(self.datei)
            if [f["p"] for f in dateien] != [name]:
                raise ValueError(f"Das Update ist für eine andere Datei als {name}.")
            quelle = k[4 + n:]
            compile(quelle, name, "exec")
            with open(self.datei, "rb") as h:
                alt = h.read()
            os.makedirs(self.ablage, exist_ok=True)
            with open(self._vorher, "wb") as h:
                h.write(alt)
            with open(self._stand, "w", encoding="utf-8") as h:
                json.dump({"von": VERSION, "auf": d["v"], "versuche": 0}, h)
            if os.path.exists(self._weg):
                os.remove(self._weg)
            with open(self.datei + ".neu", "wb") as h:
                h.write(quelle)
            os.replace(self.datei + ".neu", self.datei)
            self.stand = "bereit"
            return True
        except Exception as e:
            self.stand, self.fehler = "fehler", str(e)
            return False

    def wache(self):
        """Ganz am Anfang: Kommt eine frisch eingespielte Version nicht hoch, holt sie die vorherige zurück."""
        import json
        import sys
        s = self._lies(self._stand)
        if not s:
            return
        s["versuche"] = s.get("versuche", 0) + 1
        if s["versuche"] > 2:
            if self.zurueck():
                sys.exit(0)
            return
        try:
            with open(self._stand, "w", encoding="utf-8") as h:
                json.dump(s, h)
        except OSError:
            return
        alt = sys.excepthook
        sys.excepthook = lambda *a: None if self.zurueck() else alt(*a)

    def zurueck(self):
        """Holt nach einem missglückten Update die vorherige Version zurück und startet sie. True: hat geklappt."""
        import json
        import os
        import subprocess
        import sys
        s = self._lies(self._stand)
        if not s:
            return False
        try:
            os.replace(self._vorher, self.datei)
            os.remove(self._stand)
            with open(self._weg, "w", encoding="utf-8") as h:
                json.dump({"v": s["auf"]}, h)
        except OSError:
            return False
        subprocess.Popen([sys.executable] + sys.argv)
        return True

    def gut(self):
        """Die neue Version läuft: aufräumen."""
        import os
        for f in (self._stand, self._vorher):
            try:
                os.remove(f)
            except OSError:
                pass

    def text(self):
        return {"sucht": "Sucht …", "neu": f"Version {self.v} ist da, du hast {VERSION}.", "laedt": f"Wird geladen: {self.prozent} %",
                "bereit": "Fertig, startet neu.", "fehler": self.fehler,
                "aktuell": f"Version {self.weg} ließ sich nicht starten, du hast wieder {VERSION}." if self.weg else
                f"Version {VERSION} ist aktuell."}.get(self.stand, f"Version {VERSION}")
