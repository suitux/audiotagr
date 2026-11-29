import { ByteVector, File, Id3v2Tag, Picture, PictureType, TagTypes } from 'node-taglib-sharp'
import { MetadataWriteError } from '../shared/errors'
import { dropUnrenderableFrames } from './formats/id3v2'

/**
 * Replace every embedded picture with a single front cover.
 *
 * @throws {MetadataWriteError} when the file cannot be opened or saved.
 */
export async function writeAudioPicture(filePath: string, image: Buffer, mimeType: string): Promise<void> {
  let file
  try {
    file = File.createFromPath(filePath)
  } catch (error) {
    throw new MetadataWriteError(filePath, { cause: error })
  }

  try {
    const picture = Picture.fromData(ByteVector.fromByteArray(image))
    picture.mimeType = mimeType
    picture.type = PictureType.FrontCover
    // taglib only fills the description for the formats it sniffs (PNG, JPEG,
    // GIF, BMP); ASF cannot render a picture without one, so a WebP cover
    // would fail to save there.
    picture.description ??= ''
    file.tag.pictures = [picture]

    const id3v2 = file.getTag(TagTypes.Id3v2, false) as Id3v2Tag | null
    if (id3v2) dropUnrenderableFrames(id3v2)

    file.save()
  } catch (error) {
    throw new MetadataWriteError(filePath, { cause: error })
  } finally {
    file.dispose()
  }
}
