/** Mirrors `MAX_PHOTO_CHARS` in `engine/protocol/src/identity.rs`. */
const MAX_PHOTO_CHARS = 96 * 1024

/**
 * Center-crops a picked image to a square of at most `size` px and encodes it
 * as a JPEG data URL small enough for the engine to accept and send to peers.
 */
export async function toProfilePhoto(file: File, size = 256): Promise<string> {
	const bitmap = await createImageBitmap(file)
	const side = Math.min(bitmap.width, bitmap.height)
	const out = Math.min(size, side)
	const canvas = document.createElement('canvas')
	canvas.width = out
	canvas.height = out
	const ctx = canvas.getContext('2d')
	if (!ctx) throw new Error('canvas unavailable')
	ctx.drawImage(
		bitmap,
		(bitmap.width - side) / 2,
		(bitmap.height - side) / 2,
		side,
		side,
		0,
		0,
		out,
		out
	)
	bitmap.close()
	for (const quality of [0.85, 0.7, 0.5]) {
		const url = canvas.toDataURL('image/jpeg', quality)
		if (url.length <= MAX_PHOTO_CHARS) return url
	}
	throw new Error('photo too large')
}
