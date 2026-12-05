import { MediaFile, type TagPatch } from 'music-metadata'
import { mapAudioTags } from '../read/common-fields.mapper'
import { mapCustomTags } from '../read/native-tags.mapper'
import { buildWriterPatch } from './to-writer-patch'

/** Carry writable common tags and audiotagr's native fields into the replacement ID3v2.4 tag. */
export async function replaceLegacyId3(filePath: string, patch: TagPatch): Promise<void> {
  const file = await MediaFile.open(filePath)
  const { common, native } = file.metadata
  const tags = mapAudioTags(common, native)
  const extra = buildWriterPatch(
    {
      style: tags.style,
      genre: tags.style ? tags.genre : undefined,
      customTags: mapCustomTags(native)
    },
    'id3'
  )

  Object.assign(common, extra, patch, { native: { ...extra.native, ...patch.native } })
  await file.save({ replaceId3: true })
}
