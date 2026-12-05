/* ZIP-Export eines Projektordners (ohne Abhaengigkeiten, Deflate ueber zlib).
   Laesst node_modules, .git, .npm und Symlinks aus. Grenzen: 5000 Dateien, 150 MB unkomprimiert. */
"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const AUSLASSEN = new Set(["node_modules", ".git", ".npm", ".cache"]);
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function dosZeit(d) {
  return { zeit: ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff, datum: (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff };
}

function dateienSammeln(basis) {
  const out = []; let summe = 0;
  const lauf = (d) => {
    for (const n of fs.readdirSync(d, { withFileTypes: true })) {
      if (AUSLASSEN.has(n.name)) continue;
      const f = path.join(d, n.name);
      if (n.isSymbolicLink()) continue;
      if (n.isDirectory()) { lauf(f); continue; }
      if (!n.isFile()) continue;
      const st = fs.statSync(f); summe += st.size;
      if (out.length >= 5000) throw new Error("Zu viele Dateien fuer den Export (max. 5000)");
      if (summe > 150 * 1024 * 1024) throw new Error("Projekt zu gross fuer den Export (max. 150 MB)");
      out.push({ f, name: path.relative(basis, f).split(path.sep).join("/"), mtime: st.mtime });
    }
  };
  lauf(basis);
  return out;
}

/** Liefert einen Buffer mit dem ZIP-Archiv des Ordners */
function zipOrdner(basis, praefix) {
  const teile = [], zentral = []; let offset = 0;
  const vor = praefix ? String(praefix).replace(/[^A-Za-z0-9_.-]/g, "_") + "/" : "";
  for (const d of dateienSammeln(basis)) {
    const roh = fs.readFileSync(d.f), komp = zlib.deflateRawSync(roh, { level: 6 });
    const name = Buffer.from(vor + d.name, "utf8"), crc = crc32(roh), { zeit, datum } = dosZeit(d.mtime);
    const lokal = Buffer.alloc(30);
    lokal.writeUInt32LE(0x04034b50, 0); lokal.writeUInt16LE(20, 4); lokal.writeUInt16LE(0x0800, 6); lokal.writeUInt16LE(8, 8);
    lokal.writeUInt16LE(zeit, 10); lokal.writeUInt16LE(datum, 12); lokal.writeUInt32LE(crc, 14); lokal.writeUInt32LE(komp.length, 18); lokal.writeUInt32LE(roh.length, 22);
    lokal.writeUInt16LE(name.length, 26); lokal.writeUInt16LE(0, 28);
    teile.push(lokal, name, komp);
    const z = Buffer.alloc(46);
    z.writeUInt32LE(0x02014b50, 0); z.writeUInt16LE(20, 4); z.writeUInt16LE(20, 6); z.writeUInt16LE(0x0800, 8); z.writeUInt16LE(8, 10);
    z.writeUInt16LE(zeit, 12); z.writeUInt16LE(datum, 14); z.writeUInt32LE(crc, 16); z.writeUInt32LE(komp.length, 20); z.writeUInt32LE(roh.length, 24);
    z.writeUInt16LE(name.length, 28); z.writeUInt16LE(0, 30); z.writeUInt16LE(0, 32); z.writeUInt16LE(0, 34); z.writeUInt16LE(0, 36); z.writeUInt32LE(0, 38); z.writeUInt32LE(offset, 42);
    zentral.push(z, name);
    offset += 30 + name.length + komp.length;
  }
  const zb = Buffer.concat(zentral), anzahl = zentral.length / 2;
  const ende = Buffer.alloc(22);
  ende.writeUInt32LE(0x06054b50, 0); ende.writeUInt16LE(anzahl, 8); ende.writeUInt16LE(anzahl, 10); ende.writeUInt32LE(zb.length, 12); ende.writeUInt32LE(offset, 16);
  return Buffer.concat(teile.concat([zb, ende]));
}

module.exports = { zipOrdner, crc32 };
