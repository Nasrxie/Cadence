import { supabase } from './supabase';

const AVATAR_BUCKET = 'avatars';
const TARGET_SIZE = 256;

function loadImageElement(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, sx: number, sy: number, sw: number, sh: number, dw: number, dh: number) => void; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, sx, sy, sw, sh, dw, dh) => ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh),
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read that image file. Try a PNG, JPG, or WebP image.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality);
  });
}

export async function prepareSquareAvatarBlob(file: File): Promise<{
  blob: Blob;
  contentType: string;
  ext: string;
}> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPG, PNG, or WebP).');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Image is too large (max 15MB before compression).');
  }

  let width = 0;
  let height = 0;
  let draw: (ctx: CanvasRenderingContext2D, sx: number, sy: number, sw: number, sh: number, dw: number, dh: number) => void;
  let cleanup = () => {};

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      width = bitmap.width;
      height = bitmap.height;
      draw = (ctx, sx, sy, sw, sh, dw, dh) => ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, dw, dh);
      cleanup = () => bitmap.close();
    } catch {
      const loaded = await loadImageElement(file);
      width = loaded.width;
      height = loaded.height;
      draw = loaded.draw;
      cleanup = loaded.cleanup;
    }
  } else {
    const loaded = await loadImageElement(file);
    width = loaded.width;
    height = loaded.height;
    draw = loaded.draw;
    cleanup = loaded.cleanup;
  }

  try {
    if (!width || !height) {
      throw new Error('Selected image has invalid dimensions.');
    }

    const side = Math.min(width, height);
    const sx = Math.floor((width - side) / 2);
    const sy = Math.floor((height - side) / 2);

    const canvas = document.createElement('canvas');
    canvas.width = TARGET_SIZE;
    canvas.height = TARGET_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas image processing is unavailable.');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    draw(ctx, sx, sy, side, side, TARGET_SIZE, TARGET_SIZE);

    let blob = await canvasToBlob(canvas, 'image/webp', 0.86);
    if (blob && blob.type === 'image/webp') {
      return { blob, contentType: 'image/webp', ext: 'webp' };
    }

    blob = await canvasToBlob(canvas, 'image/jpeg', 0.88);
    if (blob) {
      return { blob, contentType: 'image/jpeg', ext: 'jpg' };
    }

    throw new Error('Unable to encode image.');
  } finally {
    cleanup();
  }
}

export async function uploadUserAvatar(userId: string, file: File): Promise<string> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { blob, contentType, ext } = await prepareSquareAvatarBlob(file);
  const path = `${userId}/avatar.${ext}`;

  const { error: uploadErr } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(path, blob, {
      upsert: true,
      contentType,
      cacheControl: '3600',
    });

  if (uploadErr) {
    throw new Error(uploadErr.message || 'Failed to upload profile picture.');
  }

  const { data } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path);
  return `${data.publicUrl}?v=${Date.now()}`;
}

export async function deleteUserAvatarFiles(userId: string): Promise<void> {
  if (!supabase) return;
  await supabase.storage
    .from(AVATAR_BUCKET)
    .remove([`${userId}/avatar.webp`, `${userId}/avatar.jpg`, `${userId}/avatar.png`])
    .catch(() => {});
}
