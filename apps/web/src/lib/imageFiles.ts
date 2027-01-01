import { notify } from '@/lib/notify';

/** An image by its type, or by its name: some systems give a HEIC file no type. */
export const isImageFile = (f: File) =>
  f.type.startsWith('image/') || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name);

/** The images among files a person chose or dropped; what is no image is refused in one message. */
export function onlyImages(files: readonly File[]): File[] {
  const images = files.filter(isImageFile);
  if (images.length < files.length) notify.error('Nur Bilder können hochgeladen werden');
  return images;
}
