/** Crops a chosen picture to a square and compresses it, so it fits in the saved data and loads fast on guests' phones. */
export async function toSmallPhoto(file: File, size = 400): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.width, img.height);
    const out = Math.min(size, side); // never blow a small picture up
    const c = document.createElement("canvas");
    c.width = c.height = out;
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff"; // see-through pictures get a white background, not black
    g.fillRect(0, 0, out, out);
    g.imageSmoothingQuality = "high";
    g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, out, out);
    // WebP is much smaller; browsers that cannot write it hand back a PNG, so use JPEG there
    const type = c.toDataURL("image/webp").startsWith("data:image/webp") ? "image/webp" : "image/jpeg";
    let q = 0.8;
    let data = c.toDataURL(type, q);
    while (data.length > size * 120 && q > 0.5) data = c.toDataURL(type, (q -= 0.1));
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}
