import { Injectable } from '@angular/core';
import { supabase } from './supabase';

/** Supabase Storage bucket for product and return photos. */
export const PHOTO_BUCKET = 'product-photos';

/** Longest side (px) of the image stored in the bucket. */
const MAX_SIDE = 1024;

/**
 * Uploads product / return photos to Supabase Storage and returns their
 * public URLs. Phone photos are downscaled to at most 1024px (JPEG 0.85)
 * before upload so a snapshot stays small on mobile data and in storage;
 * if downscaling fails the original file is uploaded as-is.
 */
@Injectable({ providedIn: 'root' })
export class PhotoService {
  async upload(file: File, folder: 'products' | 'returns', id: string): Promise<string> {
    const prepared = await this.prepare(file);
    const ext = prepared.type === 'image/png' ? 'png' : 'jpg';
    const path = `${folder}/${id}-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, prepared, {
      cacheControl: '3600',
      upsert: false,
      contentType: prepared.type || 'image/jpeg',
    });
    if (error) throw new Error(error.message);
    return supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
  }

  /** Downscale to MAX_SIDE px and convert to JPEG; falls back to the original file. */
  private async prepare(file: File): Promise<Blob> {
    try {
      if (!file.type.startsWith('image/')) throw new Error('not an image');
      const bitmap = await this.toBitmap(file);
      const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
      if (scale >= 1 && file.type === 'image/jpeg' && file.size <= 1024 * 1024) return file;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.85),
      );
      return blob ?? file;
    } catch {
      return file;
    }
  }

  private async toBitmap(file: File): Promise<ImageBitmap> {
    if (typeof createImageBitmap === 'function') {
      return createImageBitmap(file, { imageOrientation: 'from-image' });
    }
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('cannot load image'));
        el.src = url;
      });
      return createImageBitmap(img);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}
