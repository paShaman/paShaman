import { ApiError } from '../api/client.js';

function readAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new ApiError('Не удалось прочитать изображение.', 'UNSUPPORTED_TYPE'));
    };
    image.src = url;
  });
}

export async function compressImage(file, maxBytes = 320 * 1024) {
  let source = null;
  if (typeof createImageBitmap === 'function') {
    try {
      source = await createImageBitmap(file);
    } catch {
      source = null;
    }
  }
  if (!source) source = await loadImage(file);
  const maxDim = 1280;
  const scale = Math.min(1, maxDim / Math.max(source.width, source.height));
  let width = Math.round(source.width * scale);
  let height = Math.round(source.height * scale);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(source, 0, 0, width, height);
    const quality = 0.8 - attempt * 0.12;
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', Math.max(0.4, quality)),
    );
    if (blob && blob.size <= maxBytes) {
      const dataUrl = await readAsDataUrl(blob);
      return dataUrl.split(',')[1];
    }
    width = Math.round(width * 0.82);
    height = Math.round(height * 0.82);
  }
  throw new ApiError('Фото слишком большое. Попробуйте другое.', 'PHOTO_TOO_BIG');
}
