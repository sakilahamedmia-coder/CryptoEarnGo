import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, '..');

const DOS_TIME_FIXED = 0x0821; // 01:01:02
const DOS_DATE_FIXED = 0x0221; // 1981-01-01 (deterministic Gradle ZIP epoch)
const APK_SIG_V2_ID = 0x7109871a;
const VERITY_PADDING_ID = 0x42726577;
const RSA_PKCS1_SHA256_ALG_ID = 0x0103;
const CHUNK_SIZE = 1048576; // 1 MB

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function u32Prefixed(buf) {
  const len = Buffer.allocUnsafe(4);
  len.writeUInt32LE(buf.length, 0);
  return Buffer.concat([len, buf]);
}

function shouldStoreUncompressed(entryName) {
  const lower = entryName.toLowerCase();
  return (
    lower === 'resources.arsc' ||
    lower.endsWith('.arsc') ||
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.gif') ||
    lower.endsWith('.woff2') ||
    lower.endsWith('.mp3') ||
    lower.endsWith('.ogg') ||
    lower.endsWith('.so')
  );
}

function isSignatureFile(entryName) {
  const upper = entryName.toUpperCase();
  return (
    upper === 'META-INF/MANIFEST.MF' ||
    (upper.startsWith('META-INF/') &&
      (upper.endsWith('.SF') || upper.endsWith('.RSA') || upper.endsWith('.DSA') || upper.endsWith('.EC')))
  );
}

function parseZipEntries(apkBuffer) {
  let eocdOffset = -1;
  const minOffset = Math.max(0, apkBuffer.length - 65557);
  for (let i = apkBuffer.length - 22; i >= minOffset; i--) {
    if (
      apkBuffer[i] === 0x50 &&
      apkBuffer[i + 1] === 0x4b &&
      apkBuffer[i + 2] === 0x05 &&
      apkBuffer[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Template APK is not a valid ZIP archive (missing EOCD).');
  }

  const totalEntries = apkBuffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = apkBuffer.readUInt32LE(eocdOffset + 16);

  const entries = [];
  let pos = cdOffset;
  for (let idx = 0; idx < totalEntries; idx++) {
    if (apkBuffer.readUInt32LE(pos) !== 0x02014b50) {
      throw new Error(`Invalid Central Directory header at offset ${pos}`);
    }
    const compressionMethod = apkBuffer.readUInt16LE(pos + 10);
    const dosTime = apkBuffer.readUInt16LE(pos + 12);
    const dosDate = apkBuffer.readUInt16LE(pos + 14);
    const entryCrc = apkBuffer.readUInt32LE(pos + 16);
    const compressedSize = apkBuffer.readUInt32LE(pos + 20);
    const uncompressedSize = apkBuffer.readUInt32LE(pos + 24);
    const nameLen = apkBuffer.readUInt16LE(pos + 28);
    const extraLen = apkBuffer.readUInt16LE(pos + 30);
    const commentLen = apkBuffer.readUInt16LE(pos + 32);
    const externalAttr = apkBuffer.readUInt32LE(pos + 38);
    const localHeaderOffset = apkBuffer.readUInt32LE(pos + 42);
    const name = apkBuffer.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    pos += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue;

    if (apkBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error(`Invalid Local File Header for ${name}`);
    }
    const lfhNameLen = apkBuffer.readUInt16LE(localHeaderOffset + 26);
    const lfhExtraLen = apkBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    const rawCompressed = Buffer.from(apkBuffer.subarray(dataStart, dataStart + compressedSize));

    let uncompressed = null;
    const getUncompressed = () => {
      if (uncompressed !== null) return uncompressed;
      if (compressionMethod === 0) {
        uncompressed = rawCompressed;
      } else if (compressionMethod === 8) {
        uncompressed = zlib.inflateRawSync(rawCompressed);
      } else {
        throw new Error(`Unsupported ZIP compression method ${compressionMethod} for ${name}`);
      }
      return uncompressed;
    };

    entries.push({
      name,
      compressionMethod,
      dosTime,
      dosDate,
      crc: entryCrc,
      compressedSize,
      uncompressedSize,
      externalAttr,
      rawCompressed,
      getUncompressed
    });
  }

  return entries;
}

function makeFreshEntry(name, uncompressedBuf) {
  const store = shouldStoreUncompressed(name);
  const crc = crc32(uncompressedBuf);
  const rawCompressed = store ? uncompressedBuf : zlib.deflateRawSync(uncompressedBuf, { level: 9 });
  return {
    name,
    compressionMethod: store ? 0 : 8,
    dosTime: DOS_TIME_FIXED,
    dosDate: DOS_DATE_FIXED,
    crc,
    compressedSize: rawCompressed.length,
    uncompressedSize: uncompressedBuf.length,
    externalAttr: 0o100644 << 16,
    rawCompressed,
    getUncompressed: () => uncompressedBuf
  };
}

function collectFilesRecursively(dirPath, prefix = '') {
  const out = [];
  if (!fs.existsSync(dirPath)) return out;
  const items = fs.readdirSync(dirPath, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const item of items) {
    const abs = path.join(dirPath, item.name);
    const rel = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.isDirectory()) {
      out.push(...collectFilesRecursively(abs, rel));
    } else if (item.isFile()) {
      out.push({ abs, rel: rel.replace(/\\/g, '/') });
    }
  }
  return out;
}

function ensureSigningCredentials(rootDir) {
  const signingDir = path.join(rootDir, '.build-outputs', 'debug-signing');
  fs.mkdirSync(signingDir, { recursive: true });
  const keyPath = path.join(signingDir, 'apk-signing-key.pem');
  const certPemPath = path.join(signingDir, 'apk-signing-cert.pem');
  const certDerPath = path.join(signingDir, 'apk-signing-cert.der');

  if (!fs.existsSync(keyPath) || !fs.existsSync(certPemPath) || !fs.existsSync(certDerPath)) {
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-keyout',
        keyPath,
        '-out',
        certPemPath,
        '-days',
        '10950',
        '-subj',
        '/CN=Android Debug/O=CryptoEarnGo/C=US',
        '-sha256'
      ],
      { stdio: 'ignore' }
    );
    execFileSync(
      'openssl',
      ['x509', '-in', certPemPath, '-outform', 'DER', '-out', certDerPath],
      { stdio: 'ignore' }
    );
  }

  return {
    keyPath,
    certPemPath,
    certDerPath,
    privateKeyPem: fs.readFileSync(keyPath, 'utf8'),
    certPem: fs.readFileSync(certPemPath, 'utf8'),
    certDer: fs.readFileSync(certDerPath)
  };
}

function wrapManifestLine(line) {
  const buf = Buffer.from(line, 'utf8');
  if (buf.length <= 70) return `${line}\r\n`;
  let out = '';
  let offset = 0;
  let first = true;
  while (offset < line.length) {
    const maxBytes = first ? 70 : 69;
    let end = offset;
    let bytes = 0;
    while (end < line.length) {
      const chBytes = Buffer.byteLength(line[end], 'utf8');
      if (bytes + chBytes > maxBytes) break;
      bytes += chBytes;
      end++;
    }
    out += (first ? '' : ' ') + line.slice(offset, end) + '\r\n';
    offset = end;
    first = false;
  }
  return out;
}

function buildV1SignatureEntries(entries, creds, signingDir) {
  const manifestHeader =
    'Manifest-Version: 1.0\r\n' +
    'Created-By: 1.0 (CryptoEarnGo APK Packager)\r\n\r\n';

  const manifestSections = [];
  const sfSections = [];

  for (const entry of entries) {
    const upper = entry.name.toUpperCase();
    if (isSignatureFile(upper)) continue;
    const rawBytes = entry.getUncompressed();
    const sha256B64 = crypto.createHash('sha256').update(rawBytes).digest('base64');
    const sectionText =
      wrapManifestLine(`Name: ${entry.name}`) +
      `SHA-256-Digest: ${sha256B64}\r\n\r\n`;
    manifestSections.push(sectionText);

    const sectionSha256B64 = crypto.createHash('sha256').update(Buffer.from(sectionText, 'utf8')).digest('base64');
    sfSections.push(
      wrapManifestLine(`Name: ${entry.name}`) +
        `SHA-256-Digest: ${sectionSha256B64}\r\n\r\n`
    );
  }

  const manifestBuf = Buffer.from(manifestHeader + manifestSections.join(''), 'utf8');
  const manifestDigestB64 = crypto.createHash('sha256').update(manifestBuf).digest('base64');
  const mainAttrsDigestB64 = crypto.createHash('sha256').update(Buffer.from(manifestHeader, 'utf8')).digest('base64');

  const sfHeader =
    'Signature-Version: 1.0\r\n' +
    'Created-By: 1.0 (CryptoEarnGo APK Packager)\r\n' +
    `SHA-256-Digest-Manifest: ${manifestDigestB64}\r\n` +
    `SHA-256-Digest-Manifest-Main-Attributes: ${mainAttrsDigestB64}\r\n` +
    'X-Android-APK-Signed: 2\r\n\r\n';

  const sfBuf = Buffer.from(sfHeader + sfSections.join(''), 'utf8');
  const sfTmp = path.join(signingDir, 'CERT.SF.tmp');
  const rsaTmp = path.join(signingDir, 'CERT.RSA.tmp');
  fs.writeFileSync(sfTmp, sfBuf);
  execFileSync(
    'openssl',
    [
      'cms',
      '-sign',
      '-binary',
      '-noattr',
      '-md',
      'sha256',
      '-outform',
      'DER',
      '-inkey',
      creds.keyPath,
      '-signer',
      creds.certPemPath,
      '-in',
      sfTmp,
      '-out',
      rsaTmp
    ],
    { stdio: 'ignore' }
  );
  const rsaBuf = fs.readFileSync(rsaTmp);
  try {
    fs.unlinkSync(sfTmp);
    fs.unlinkSync(rsaTmp);
  } catch {
    // ignore cleanup error
  }

  return [
    makeFreshEntry('META-INF/MANIFEST.MF', manifestBuf),
    makeFreshEntry('META-INF/CERT.SF', sfBuf),
    makeFreshEntry('META-INF/CERT.RSA', rsaBuf)
  ];
}

function buildZipSections(entries) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    let extraBuf = Buffer.alloc(0);

    // Android 11+ (targetSdk 30+) requires resources.arsc and stored entries to be 4-byte aligned
    if (entry.compressionMethod === 0) {
      const alignment = entry.name.toLowerCase().endsWith('.so') ? 4096 : 4;
      const unalignedDataOff = offset + 30 + nameBuf.length;
      const pad = (alignment - (unalignedDataOff % alignment)) % alignment;
      if (pad > 0) {
        extraBuf = Buffer.alloc(pad, 0);
      }
    }

    const lfh = Buffer.allocUnsafe(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4); // version needed
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    lfh.writeUInt16LE(entry.compressionMethod, 8);
    lfh.writeUInt16LE(entry.dosTime, 10);
    lfh.writeUInt16LE(entry.dosDate, 12);
    lfh.writeUInt32LE(entry.crc >>> 0, 14);
    lfh.writeUInt32LE(entry.compressedSize >>> 0, 18);
    lfh.writeUInt32LE(entry.uncompressedSize >>> 0, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(extraBuf.length, 28);

    localParts.push(lfh, nameBuf, extraBuf, entry.rawCompressed);

    const cdh = Buffer.allocUnsafe(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4); // version made by
    cdh.writeUInt16LE(20, 6); // version needed
    cdh.writeUInt16LE(0x0800, 8); // UTF-8 flag
    cdh.writeUInt16LE(entry.compressionMethod, 10);
    cdh.writeUInt16LE(entry.dosTime, 12);
    cdh.writeUInt16LE(entry.dosDate, 14);
    cdh.writeUInt32LE(entry.crc >>> 0, 16);
    cdh.writeUInt32LE(entry.compressedSize >>> 0, 20);
    cdh.writeUInt32LE(entry.uncompressedSize >>> 0, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30); // extra len in CD
    cdh.writeUInt16LE(0, 32); // comment len
    cdh.writeUInt16LE(0, 34); // disk start
    cdh.writeUInt16LE(0, 36); // internal attr
    cdh.writeUInt32LE(entry.externalAttr >>> 0, 38);
    cdh.writeUInt32LE(offset >>> 0, 42);

    cdParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + extraBuf.length + entry.rawCompressed.length;
  }

  const section1 = Buffer.concat(localParts);
  const centralDir = Buffer.concat(cdParts);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length >>> 0, 12);
  eocd.writeUInt32LE(section1.length >>> 0, 16); // temporarily equals section1.length for digest
  eocd.writeUInt16LE(0, 20);

  return { section1, centralDir, eocd };
}

function computeV2Digest(section1, centralDir, eocdForDigest) {
  const chunkDigests = [];
  const pushSectionChunks = (buf) => {
    if (buf.length === 0) {
      const h = crypto.createHash('sha256');
      const hdr = Buffer.allocUnsafe(5);
      hdr[0] = 0xa5;
      hdr.writeUInt32LE(0, 1);
      h.update(hdr);
      chunkDigests.push(h.digest());
      return;
    }
    for (let pos = 0; pos < buf.length; pos += CHUNK_SIZE) {
      const chunk = buf.subarray(pos, Math.min(buf.length, pos + CHUNK_SIZE));
      const h = crypto.createHash('sha256');
      const hdr = Buffer.allocUnsafe(5);
      hdr[0] = 0xa5;
      hdr.writeUInt32LE(chunk.length, 1);
      h.update(hdr);
      h.update(chunk);
      chunkDigests.push(h.digest());
    }
  };

  pushSectionChunks(section1);
  pushSectionChunks(centralDir);
  pushSectionChunks(eocdForDigest);

  const topHash = crypto.createHash('sha256');
  const topHdr = Buffer.allocUnsafe(5);
  topHdr[0] = 0x5a;
  topHdr.writeUInt32LE(chunkDigests.length, 1);
  topHash.update(topHdr);
  for (const d of chunkDigests) {
    topHash.update(d);
  }
  return topHash.digest();
}

function buildApkSigningBlock(digest, creds) {
  // signedData
  const algIdBuf = Buffer.allocUnsafe(4);
  algIdBuf.writeUInt32LE(RSA_PKCS1_SHA256_ALG_ID, 0);

  const digestRecord = u32Prefixed(Buffer.concat([algIdBuf, u32Prefixed(digest)]));
  const digestsSeq = u32Prefixed(digestRecord);
  const certsSeq = u32Prefixed(u32Prefixed(creds.certDer));
  const attrsSeq = Buffer.alloc(4, 0); // empty length-prefixed

  const signedData = Buffer.concat([digestsSeq, certsSeq, attrsSeq]);

  const rawSignature = crypto.sign('sha256', signedData, {
    key: creds.privateKeyPem,
    padding: crypto.constants.RSA_PKCS1_PADDING
  });

  const sigRecord = u32Prefixed(Buffer.concat([algIdBuf, u32Prefixed(rawSignature)]));
  const sigsSeq = u32Prefixed(sigRecord);

  const pubKeyDer = crypto.createPublicKey(creds.certPem).export({ type: 'spki', format: 'der' });

  const signerBlock = u32Prefixed(
    Buffer.concat([u32Prefixed(signedData), sigsSeq, u32Prefixed(pubKeyDer)])
  );
  const v2Value = u32Prefixed(signerBlock);

  // Pair: uint64 pairLen (= 4 + v2Value.length), uint32 pairId, value
  const v2PairHeader = Buffer.allocUnsafe(12);
  v2PairHeader.writeBigUInt64LE(BigInt(4 + v2Value.length), 0);
  v2PairHeader.writeUInt32LE(APK_SIG_V2_ID, 8);
  const v2Pair = Buffer.concat([v2PairHeader, v2Value]);

  // Add standard Verity 4096-byte padding pair
  const unpaddedTotal = 8 + v2Pair.length + 24;
  const rem = unpaddedTotal % 4096;
  let padPair = Buffer.alloc(0);
  if (rem !== 0) {
    let need = 4096 - rem;
    if (need < 12) need += 4096;
    padPair = Buffer.alloc(need, 0);
    padPair.writeBigUInt64LE(BigInt(need - 8), 0);
    padPair.writeUInt32LE(VERITY_PADDING_ID, 8);
  }

  const pairsLen = v2Pair.length + padPair.length;
  const blockSizeField = BigInt(pairsLen + 24); // size excluding initial 8 bytes

  const prefixSize = Buffer.allocUnsafe(8);
  prefixSize.writeBigUInt64LE(blockSizeField, 0);

  const suffix = Buffer.allocUnsafe(24);
  suffix.writeBigUInt64LE(blockSizeField, 0);
  Buffer.from('APK Sig Block 42', 'ascii').copy(suffix, 8);

  return Buffer.concat([prefixSize, v2Pair, padPair, suffix]);
}

function verifySignedApkBuffer(apkBuf) {
  const eocdOff = apkBuf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocdOff === -1) throw new Error('Signed APK verification failed: missing EOCD.');
  const cdOff = apkBuf.readUInt32LE(eocdOff + 16);
  const magic = apkBuf.subarray(cdOff - 16, cdOff).toString('ascii');
  if (magic !== 'APK Sig Block 42') {
    throw new Error('Signed APK verification failed: missing APK Sig Block 42 magic.');
  }
  const size2 = Number(apkBuf.readBigUInt64LE(cdOff - 24));
  const blockStart = cdOff - size2 - 8;
  const size1 = Number(apkBuf.readBigUInt64LE(blockStart));
  if (size1 !== size2) {
    throw new Error('Signed APK verification failed: size1 !== size2 mismatch.');
  }

  let pos = blockStart + 8;
  let v2Val = null;
  while (pos < cdOff - 24) {
    const pLen = Number(apkBuf.readBigUInt64LE(pos));
    const pId = apkBuf.readUInt32LE(pos + 8);
    if (pId === APK_SIG_V2_ID) {
      v2Val = apkBuf.subarray(pos + 12, pos + 8 + pLen);
    }
    pos += 8 + pLen;
  }
  if (!v2Val) throw new Error('Signed APK verification failed: missing v2 signature block.');

  const signerLen = v2Val.readUInt32LE(4);
  const signer = v2Val.subarray(8, 8 + signerLen);
  const signedDataLen = signer.readUInt32LE(0);
  const signedData = signer.subarray(4, 4 + signedDataLen);
  const sigsStart = 4 + signedDataLen;
  const sigsLen = signer.readUInt32LE(sigsStart);
  const sigRec = signer.subarray(sigsStart + 4, sigsStart + 4 + sigsLen);
  const sigBytesLen = sigRec.readUInt32LE(8);
  const signature = sigRec.subarray(12, 12 + sigBytesLen);
  const pubStart = sigsStart + 4 + sigsLen;
  const pubLen = signer.readUInt32LE(pubStart);
  const pubDer = signer.subarray(pubStart + 4, pubStart + 4 + pubLen);
  const pubKey = crypto.createPublicKey({ key: pubDer, format: 'der', type: 'spki' });

  const okSig = crypto.verify('sha256', signedData, { key: pubKey, padding: crypto.constants.RSA_PKCS1_PADDING }, signature);
  if (!okSig) throw new Error('Signed APK verification failed: RSA signature invalid.');

  const expectedDigest = signedData.subarray(16, 48);
  const eocdForDigest = Buffer.from(apkBuf.subarray(eocdOff));
  eocdForDigest.writeUInt32LE(blockStart, 16);
  const computedDigest = computeV2Digest(apkBuf.subarray(0, blockStart), apkBuf.subarray(cdOff, eocdOff), eocdForDigest);
  if (!computedDigest.equals(expectedDigest)) {
    throw new Error('Signed APK verification failed: SHA-256 content digest mismatch.');
  }
}

export function getApkOutputPaths(rootDir = DEFAULT_ROOT) {
  return [
    path.join(rootDir, 'APK_DOWNLOAD', 'app-debug.apk'),
    path.join(rootDir, '.build-outputs', 'app-debug.apk'),
    path.join(rootDir, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk')
  ];
}

export function getLatestDistMtimeMs(rootDir = DEFAULT_ROOT) {
  const distIndex = path.join(rootDir, 'dist', 'index.html');
  if (!fs.existsSync(distIndex)) return 0;
  let maxMtime = fs.statSync(distIndex).mtimeMs;
  const assetsDir = path.join(rootDir, 'dist', 'assets');
  if (fs.existsSync(assetsDir)) {
    for (const file of collectFilesRecursively(assetsDir)) {
      const m = fs.statSync(file.abs).mtimeMs;
      if (m > maxMtime) maxMtime = m;
    }
  }
  return maxMtime;
}

export function isApkOutOfDate(rootDir = DEFAULT_ROOT) {
  const distMtime = getLatestDistMtimeMs(rootDir);
  if (!distMtime) return false;
  const primaryApk = path.join(rootDir, 'APK_DOWNLOAD', 'app-debug.apk');
  if (!fs.existsSync(primaryApk)) return true;
  const apkMtime = fs.statSync(primaryApk).mtimeMs;
  if (distMtime > apkMtime + 500) return true;

  try {
    const distHtml = fs.readFileSync(path.join(rootDir, 'dist', 'index.html'), 'utf8');
    const match = distHtml.match(/assets\/(index-[A-Za-z0-9_-]+\.js)/);
    if (match) {
      const apkBuf = fs.readFileSync(primaryApk);
      if (!apkBuf.includes(Buffer.from(match[1], 'utf8'))) {
        return true;
      }
    }
  } catch {
    return true;
  }
  return false;
}

export function getApkSummary(rootDir = DEFAULT_ROOT) {
  const primaryApk = path.join(rootDir, 'APK_DOWNLOAD', 'app-debug.apk');
  if (!fs.existsSync(primaryApk)) {
    return { exists: false };
  }
  const stat = fs.statSync(primaryApk);
  const apkBuf = fs.readFileSync(primaryApk);
  const sha256 = crypto.createHash('sha256').update(apkBuf).digest('hex');
  const entries = parseZipEntries(apkBuf);
  const jsBundle = entries.find((e) => /^assets\/public\/assets\/index-.*\.js$/i.test(e.name))?.name || '';
  return {
    exists: true,
    sizeBytes: stat.size,
    updatedAt: stat.mtime.toISOString(),
    sha256,
    bundleScript: path.basename(jsBundle),
    upToDateWithDist: !isApkOutOfDate(rootDir)
  };
}

export function syncApkFromDist({ rootDir = DEFAULT_ROOT, quiet = false } = {}) {
  const distDir = path.join(rootDir, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  if (!fs.existsSync(distIndex)) {
    throw new Error('dist/index.html not found. Run Vite build first.');
  }

  const templateCandidates = getApkOutputPaths(rootDir);
  const templatePath = templateCandidates.find((p) => fs.existsSync(p));
  if (!templatePath) {
    throw new Error('Base APK template not found in APK_DOWNLOAD or .build-outputs.');
  }

  const templateBuf = fs.readFileSync(templatePath);
  const baseEntries = parseZipEntries(templateBuf).filter((entry) => {
    if (isSignatureFile(entry.name)) return false;
    if (entry.name.startsWith('assets/public/')) return false;
    if (entry.name === 'assets/capacitor.config.json') return false;
    return true;
  });

  // Also sync android/app/src/main/assets/public cleanly so Gradle source tree stays aligned
  const androidPublicDir = path.join(rootDir, 'android', 'app', 'src', 'main', 'assets', 'public');
  if (fs.existsSync(path.dirname(androidPublicDir))) {
    fs.rmSync(androidPublicDir, { recursive: true, force: true });
    fs.cpSync(distDir, androidPublicDir, { recursive: true });
    if (!fs.existsSync(path.join(androidPublicDir, 'cordova.js'))) {
      fs.writeFileSync(path.join(androidPublicDir, 'cordova.js'), '');
    }
    if (!fs.existsSync(path.join(androidPublicDir, 'cordova_plugins.js'))) {
      fs.writeFileSync(path.join(androidPublicDir, 'cordova_plugins.js'), '');
    }
  }

  const freshEntries = [];
  const capConfigPath = fs.existsSync(path.join(rootDir, 'android', 'app', 'src', 'main', 'assets', 'capacitor.config.json'))
    ? path.join(rootDir, 'android', 'app', 'src', 'main', 'assets', 'capacitor.config.json')
    : path.join(rootDir, 'capacitor.config.json');
  if (fs.existsSync(capConfigPath)) {
    freshEntries.push(makeFreshEntry('assets/capacitor.config.json', fs.readFileSync(capConfigPath)));
  }

  const distFiles = collectFilesRecursively(distDir);
  const seenNames = new Set(baseEntries.map((e) => e.name));
  seenNames.add('assets/capacitor.config.json');

  for (const file of distFiles) {
    const zipName = `assets/public/${file.rel}`;
    freshEntries.push(makeFreshEntry(zipName, fs.readFileSync(file.abs)));
    seenNames.add(zipName);
  }

  if (!seenNames.has('assets/public/cordova.js')) {
    freshEntries.push(makeFreshEntry('assets/public/cordova.js', Buffer.alloc(0)));
  }
  if (!seenNames.has('assets/public/cordova_plugins.js')) {
    freshEntries.push(makeFreshEntry('assets/public/cordova_plugins.js', Buffer.alloc(0)));
  }

  const unsignedEntries = [...baseEntries, ...freshEntries];
  const signingDir = path.join(rootDir, '.build-outputs', 'debug-signing');
  const creds = ensureSigningCredentials(rootDir);
  const sigEntries = buildV1SignatureEntries(unsignedEntries, creds, signingDir);
  const allEntries = [...unsignedEntries, ...sigEntries];

  const { section1, centralDir, eocd } = buildZipSections(allEntries);
  const digest = computeV2Digest(section1, centralDir, eocd);
  const signingBlock = buildApkSigningBlock(digest, creds);

  const finalEocd = Buffer.from(eocd);
  finalEocd.writeUInt32LE((section1.length + signingBlock.length) >>> 0, 16);

  const finalApk = Buffer.concat([section1, signingBlock, centralDir, finalEocd]);
  verifySignedApkBuffer(finalApk);

  const outputs = getApkOutputPaths(rootDir);
  for (const outPath of outputs) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const tmp = `${outPath}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, finalApk);
    fs.renameSync(tmp, outPath);
  }

  const summary = getApkSummary(rootDir);
  if (!quiet) {
    console.log(
      `[APK Sync] Updated & signed app-debug.apk (${(finalApk.length / (1024 * 1024)).toFixed(2)} MB, bundle: ${summary.bundleScript || 'updated'})`
    );
  }
  return summary;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  syncApkFromDist({ rootDir: DEFAULT_ROOT, quiet: false });
}
