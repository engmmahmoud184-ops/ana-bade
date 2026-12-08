export async function prepareBusinessImage(file) {
  let source;
  try {
    source = await createImageBitmap(file);
    const maxSide = Math.max(source.width, source.height);
    const maxBytes = 512 * 1024;
    if (file.type === "image/webp" && file.size <= maxBytes && maxSide <= 1200) return file;

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("image-processing-failed");

    for (const limit of [1200, 900, 640, 400]) {
      const scale = Math.min(1, limit / maxSide);
      canvas.width = Math.max(1, Math.round(source.width * scale));
      canvas.height = Math.max(1, Math.round(source.height * scale));
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      const image = await new Promise(resolve => canvas.toBlob(resolve, "image/webp", 0.82));
      if (image?.type !== "image/webp") throw new Error("image-processing-failed");
      if (image.size <= maxBytes) return image;
    }
    throw new Error("image-processing-failed");
  } catch {
    throw new Error("image-processing-failed");
  } finally {
    source?.close();
  }
}
