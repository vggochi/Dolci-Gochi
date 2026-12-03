import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(scrypt);
const magic = Buffer.from('DOLCIBK1');
const options = { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 };

export async function encryptBackup(snapshot, password) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const header = Buffer.concat([magic, salt, iv]);
  const key = await deriveKey(password, salt, 32, options);
  try {
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(header);
    const data = Buffer.concat([cipher.update(JSON.stringify(snapshot), 'utf8'), cipher.final()]);
    return Buffer.concat([header, cipher.getAuthTag(), data]);
  } finally {
    key.fill(0);
  }
}

export async function decryptBackup(file, password) {
  if (file.length <= 52 || !file.subarray(0, 8).equals(magic)) throw Error('Arquivo de backup inválido.');
  const key = await deriveKey(password, file.subarray(8, 24), 32, options);
  try {
    const cipher = createDecipheriv('aes-256-gcm', key, file.subarray(24, 36));
    cipher.setAAD(file.subarray(0, 36));
    cipher.setAuthTag(file.subarray(36, 52));
    const snapshot = JSON.parse(Buffer.concat([cipher.update(file.subarray(52)), cipher.final()]));
    if (snapshot.versao !== 1 || !snapshot.tabelas) throw Error('Versão de backup inválida.');
    return snapshot;
  } finally {
    key.fill(0);
  }
}
