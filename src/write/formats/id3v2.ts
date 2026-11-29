import {
  Id3v2FrameClassType,
  Id3v2FrameIdentifiers,
  Id3v2PopularimeterFrame,
  Id3v2Tag,
  Id3v2UserTextInformationFrame,
  NotImplementedError
} from 'node-taglib-sharp'

/**
 * Drop the frames taglib parsed but cannot write back.
 *
 * Some malformed frames survive parsing with their fields left undefined — a
 * `UFID` whose identifier holds a null byte, or has no owner delimiter at all —
 * and then throw `Argument null: text was not provided` on render. Since taglib
 * re-renders the whole tag on every save, one such frame makes the file
 * impossible to edit at all, whatever field is being written. Nothing of the
 * frame is left to salvage by then, so removing it is the only way to save.
 */
export function dropUnrenderableFrames(id3v2: Id3v2Tag) {
  for (const frame of [...id3v2.frames]) {
    try {
      frame.render(id3v2.version)
    } catch (error) {
      // taglib skips these two itself when it renders the tag.
      if (error instanceof NotImplementedError) continue
      if (error instanceof Error && error.constructor.name === 'NotSupportedError') continue

      id3v2.removeFrame(frame)
    }
  }
}

/** Set (or remove, when `value` is empty) a `TXXX:<description>` user text frame. */
export function setTxxx(id3v2: Id3v2Tag, description: string, value: string | undefined) {
  const existing = id3v2
    .getFramesByIdentifier<Id3v2UserTextInformationFrame>(
      Id3v2FrameClassType.UserTextInformationFrame,
      Id3v2FrameIdentifiers.TXXX
    )
    .filter(f => f.description?.toUpperCase() === description.toUpperCase())
  for (const f of existing) {
    id3v2.removeFrame(f)
  }

  if (value) {
    const frame = Id3v2UserTextInformationFrame.fromDescription(description)
    frame.text = [value]
    id3v2.addFrame(frame)
  }
}

/**
 * Set a `TXXX:<description>` frame to explicit values. ID3v2.4 stores them
 * null-separated in a single frame, the way Picard writes multi-value tags.
 */
export function setTxxxValues(id3v2: Id3v2Tag, description: string, values: string[]) {
  setTxxx(id3v2, description, undefined)

  if (values.length > 0) {
    const frame = Id3v2UserTextInformationFrame.fromDescription(description)
    frame.text = values
    id3v2.addFrame(frame)
  }
}

/** Lyricist lives in the standard `TEXT` frame rather than a TXXX frame. */
export function setLyricist(id3v2: Id3v2Tag, value: string | undefined) {
  id3v2.setTextFrame(Id3v2FrameIdentifiers.TEXT, ...(value ? [value] : []))
}

/** Original release date goes in `TDOR`. */
export function setOriginalDate(id3v2: Id3v2Tag, value: string | undefined) {
  if (value) {
    id3v2.setTextFrame(Id3v2FrameIdentifiers.TDOR, value)
  } else {
    id3v2.setTextFrame(Id3v2FrameIdentifiers.TDOR)
  }
}

/** Rating (0-100) is stored as a `POPM` frame on the 1-255 scale. */
export function setRating(id3v2: Id3v2Tag, rating: number | null | undefined) {
  const existingPopm = id3v2.getFramesByIdentifier<Id3v2PopularimeterFrame>(
    Id3v2FrameClassType.PopularimeterFrame,
    Id3v2FrameIdentifiers.POPM
  )
  for (const f of existingPopm) {
    id3v2.removeFrame(f)
  }

  if (rating !== null && rating !== undefined && rating > 0) {
    const popmRating = Math.round((rating / 100) * 254 + 1)
    const frame = Id3v2PopularimeterFrame.fromUser('')
    frame.rating = Math.min(255, Math.max(1, popmRating))
    id3v2.addFrame(frame)
  }
}
