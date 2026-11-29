import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readAudioMetadata } from '../../src/read/read-audio-metadata'
import { writeAudioMetadata } from '../../src/write/write-audio-metadata'
import { writeAudioPicture } from '../../src/write/write-audio-picture'

const FIXTURES = path.join(__dirname, '..', 'fixtures')

// 1x1 transparent PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
)

let workDir: string

beforeAll(async () => {
  workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'audiotagr-malformed-'))
})

afterAll(async () => {
  await fs.rm(workDir, { recursive: true, force: true })
})

function syncsafe(size: number): Buffer {
  return Buffer.from([(size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f])
}

function frame(id: string, data: Buffer, version: 3 | 4): Buffer {
  const size = Buffer.alloc(4)
  size.writeUInt32BE(data.length)

  return Buffer.concat([Buffer.from(id), version === 4 ? syncsafe(data.length) : size, Buffer.alloc(2), data])
}

/** The MP3 fixture's audio behind a hand-built ID3v2 tag holding `frames`. */
async function mp3WithFrames(name: string, version: 3 | 4, frames: [id: string, data: Buffer][]): Promise<string> {
  const source = await fs.readFile(path.join(FIXTURES, 'sample.mp3'))
  const hasTag = source.subarray(0, 3).toString('latin1') === 'ID3'
  const tagSize = (source[6] << 21) | (source[7] << 14) | (source[8] << 7) | source[9]
  const audio = hasTag ? source.subarray(10 + tagSize) : source

  const body = Buffer.concat([
    frame('TIT2', Buffer.from('\x03Original title'), version),
    ...frames.map(([id, data]) => frame(id, data, version))
  ])
  const filePath = path.join(workDir, `${name}-v2${version}.mp3`)

  await fs.writeFile(
    filePath,
    Buffer.concat([Buffer.from('ID3'), Buffer.from([version, 0, 0]), syncsafe(body.length), body, audio])
  )
  return filePath
}

// taglib parses these UFID frames without an owner, then throws "Argument
// null: text was not provided" as soon as it has to render the tag again.
const MALFORMED_UFID: [label: string, data: Buffer][] = [
  ['null byte in the identifier', Buffer.from('http://musicbrainz.org\x00ab\x00cd')],
  ['no owner delimiter', Buffer.from('http://musicbrainz.org')]
]

describe.each([3, 4] as const)('ID3v2.%i with a malformed UFID frame', version => {
  describe.each(MALFORMED_UFID)('%s', (label, data) => {
    const slug = label.replace(/[^a-z0-9]+/gi, '-')

    it('still writes tags', async () => {
      const filePath = await mp3WithFrames(`tags-${slug}`, version, [['UFID', data]])

      await writeAudioMetadata(filePath, { artist: 'The Beatles' })

      const meta = await readAudioMetadata(filePath)
      expect(meta.artist).toBe('The Beatles')
      expect(meta.title).toBe('Original title')
    })

    it('still writes a cover', async () => {
      const filePath = await mp3WithFrames(`cover-${slug}`, version, [['UFID', data]])

      await writeAudioPicture(filePath, PNG, 'image/png')

      const meta = await readAudioMetadata(filePath)
      expect(meta.pictures).toHaveLength(1)
      expect(meta.title).toBe('Original title')
    })
  })

  it('keeps a well-formed UFID frame', async () => {
    const filePath = await mp3WithFrames('valid-ufid', version, [
      ['UFID', Buffer.from('http://musicbrainz.org\x00f4a1c1c2-0000-4000-8000-000000000000')]
    ])

    await writeAudioMetadata(filePath, { artist: 'The Beatles' })

    const raw = await fs.readFile(filePath)
    expect(raw.includes(Buffer.from('f4a1c1c2-0000-4000-8000-000000000000'))).toBe(true)
  })
})

describe('sample.wma cover in a format taglib does not sniff', () => {
  it('writes a WebP cover', async () => {
    const filePath = path.join(workDir, 'webp-cover.wma')
    await fs.copyFile(path.join(FIXTURES, 'sample.wma'), filePath)
    const webp = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.from([20, 0, 0, 0]),
      Buffer.from('WEBPVP8 '),
      Buffer.alloc(16)
    ])

    await writeAudioPicture(filePath, webp, 'image/webp')

    expect((await readAudioMetadata(filePath)).pictures).toHaveLength(1)
  })
})
