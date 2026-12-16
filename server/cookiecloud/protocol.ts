import { createHash } from 'node:crypto'
import { z } from 'zod'
import { browserCookie } from '../cookies'

export const cryptoType = z.enum(['legacy', 'aes-128-cbc-fixed'])
export type CryptoType = z.infer<typeof cryptoType>
export const upload = z.object({
  uuid: z.string().min(1).max(64),
  encrypted: z.string().min(1),
  crypto_type: cryptoType.default('legacy'),
})
export const snapshot = z.object({
  cookie_data: z.record(z.string(), z.array(browserCookie)),
  local_storage_data: z.record(z.string(), z.unknown()).optional(),
  update_time: z.string().optional(),
})
export type Snapshot = z.infer<typeof snapshot>

const md5 = (...parts: Uint8Array[]) => {
  const hash = createHash('md5')
  for (const part of parts) hash.update(part)
  return new Uint8Array(hash.digest())
}
function derive(passphrase: Uint8Array, salt: Uint8Array) {
  const blocks: Uint8Array[] = []
  while (blocks.length < 3) blocks.push(md5(blocks.at(-1) ?? new Uint8Array(), passphrase, salt))
  const material = new Uint8Array(48)
  for (const [i, block] of blocks.entries()) material.set(block, i * 16)
  return { key: material.slice(0, 32), iv: material.slice(32) }
}
export async function decrypt(uuid: string, password: string, encrypted: string, type: CryptoType): Promise<unknown> {
  const passphrase = new TextEncoder().encode(
    createHash('md5').update(`${uuid}-${password}`).digest('hex').slice(0, 16),
  )
  const raw = Uint8Array.from(atob(encrypted), (c) => c.charCodeAt(0))
  let key: Uint8Array
  let iv: Uint8Array
  let body: Uint8Array
  if (type === 'aes-128-cbc-fixed') {
    key = passphrase
    iv = new Uint8Array(16)
    body = raw
  } else {
    if (new TextDecoder().decode(raw.slice(0, 8)) !== 'Salted__') throw new Error('Unsalted payload')
    ;({ key, iv } = derive(passphrase, raw.slice(8, 16)))
    body = raw.slice(16)
  }
  const cipher = await crypto.subtle.importKey('raw', key as Uint8Array<ArrayBuffer>, 'AES-CBC', false, ['decrypt'])
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-CBC', iv: iv as Uint8Array<ArrayBuffer> },
    cipher,
    body as Uint8Array<ArrayBuffer>,
  )
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain))
}
