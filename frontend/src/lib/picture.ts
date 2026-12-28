/** Shrinks a picture from a phone or camera and returns it as base64 JPEG. Redrawing it also drops hidden details such as the place it was taken. */
export async function shrink(file: File, longest: number): Promise<string> {
  const picture = await createImageBitmap(file).catch(() => { throw new Error('This picture could not be opened. Choose a JPG or PNG.') })
  const scale = Math.min(1, longest / Math.max(picture.width, picture.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(picture.width * scale)
  canvas.height = Math.round(picture.height * scale)
  const pen = canvas.getContext('2d')!
  pen.fillStyle = '#fff'   // see-through parts of a PNG
  pen.fillRect(0, 0, canvas.width, canvas.height)
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1]
}
