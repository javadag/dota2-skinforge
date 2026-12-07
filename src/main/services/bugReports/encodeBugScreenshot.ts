import { BUG_REPORT_LIMITS } from '../../../shared/bugReports'

const MAX_SCREENSHOT_WIDTH = 1600

interface ResizableImageLike {
  isEmpty(): boolean
  getSize(): { width: number; height: number }
  resize(options: { width: number; quality: 'best' }): ResizableImageLike
  toPNG(): Buffer
  toJPEG(quality: number): Buffer
}

interface EncodedBugScreenshot {
  mime: 'image/png' | 'image/jpeg'
  dataBase64: string
  sizeBytes: number
}

/** Downscale and encode below the size limit. Re-encoding also strips EXIF/location metadata. */
export function encodeBugScreenshot(image: ResizableImageLike): EncodedBugScreenshot | null {
  if (image.isEmpty()) return null
  let img = image
  if (img.getSize().width > MAX_SCREENSHOT_WIDTH) {
    img = img.resize({ width: MAX_SCREENSHOT_WIDTH, quality: 'best' })
  }

  const png = img.toPNG()
  if (png.length <= BUG_REPORT_LIMITS.screenshotMaxBytes) {
    return { mime: 'image/png', dataBase64: png.toString('base64'), sizeBytes: png.length }
  }
  for (const quality of [85, 70, 50]) {
    const jpg = img.toJPEG(quality)
    if (jpg.length <= BUG_REPORT_LIMITS.screenshotMaxBytes) {
      return { mime: 'image/jpeg', dataBase64: jpg.toString('base64'), sizeBytes: jpg.length }
    }
  }
  return null
}
