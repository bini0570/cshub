/**
 * Center-crops and compresses an uploaded campaign recipient photo
 * to a compact square data URL (max 220x220) suitable for D1 storage & fast load.
 */
export async function compressRecipientPhoto(file: File): Promise<string | null> {
  if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)) {
    return null;
  }
  if (file.size > 12 * 1024 * 1024) {
    return null;
  }

  const SIZE = 220;
  try {
    const bitmap = await createImageBitmap(file);
    try {
      const side = Math.min(bitmap.width, bitmap.height);
      const sx = Math.floor((bitmap.width - side) / 2);
      const sy = Math.floor((bitmap.height - side) / 2);

      const canvas = document.createElement('canvas');
      canvas.width = SIZE;
      canvas.height = SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, SIZE, SIZE);
      // Try WebP first, fall back to JPEG for older browsers
      let dataUrl = canvas.toDataURL('image/webp', 0.82);
      if (!dataUrl.startsWith('data:image/webp')) {
        dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      }
      if (dataUrl.length > 115_000) {
        dataUrl = canvas.toDataURL('image/jpeg', 0.65);
      }
      return dataUrl.length <= 118_000 ? dataUrl : null;
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}
