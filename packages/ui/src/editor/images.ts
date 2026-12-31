/** Pictures in the text of a note. They are written in the note itself, like the add-on does: every client shows them. */

/** All the notes of an account together can take 1.5 MB, so a picture in the text is small. The large ones are attached */
export const NOTE_IMAGE_MAX_SIDE = 1200;
export const NOTE_IMAGE_MAX_BYTES = 150 * 1024;
/** Characters of the largest `data:` address */
export const NOTE_IMAGE_MAX_LENGTH = Math.ceil(NOTE_IMAGE_MAX_BYTES / 3) * 4 + 30;
/** The kinds cleanNoteHtml() accepts */
const KEPT_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
const QUALITIES = [0.85, 0.7, 0.55];

type Picture = ImageBitmap | HTMLImageElement;
const sizeOf = (picture: Picture): [number, number] =>
  "naturalWidth" in picture ? [picture.naturalWidth, picture.naturalHeight] : [picture.width, picture.height];

/** Only shown, never sent anywhere: also an SVG is safe here, because the scripts of a picture do not run */
function loadPicture(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

async function readPicture(source: Blob): Promise<Picture | null> {
  const bitmap = await createImageBitmap(source).catch(() => null);
  if (bitmap) return bitmap;
  // Some kinds are only read by the <img> of the web view, like SVG and the pictures of the iPhone
  const url = URL.createObjectURL(source);
  const image = await loadPicture(url);
  URL.revokeObjectURL(url);
  return image;
}

function toDataUrl(source: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(source);
  });
}

function draw(picture: Picture): string | null {
  const [width, height] = sizeOf(picture);
  if (!width || !height) return null;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  for (let scale = Math.min(1, NOTE_IMAGE_MAX_SIDE / Math.max(width, height)); scale > 0.01; scale *= 0.75) {
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    // WebKit cannot write WebP and answers with a PNG: right for drawings and transparent pictures, too large for photos
    let data = canvas.toDataURL("image/webp", QUALITIES[0]);
    if (data.length <= NOTE_IMAGE_MAX_LENGTH) return data;
    const type = data.startsWith("data:image/webp") ? "image/webp" : "image/jpeg";
    if (type === "image/jpeg") {
      // JPEG has no transparency: without a sheet under it, it would become black
      context.globalCompositeOperation = "destination-over";
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.globalCompositeOperation = "source-over";
    }
    for (const quality of QUALITIES) {
      data = canvas.toDataURL(type, quality);
      if (data.length <= NOTE_IMAGE_MAX_LENGTH) return data;
    }
  }
  return null;
}

/** The address to write in the note. A picture which is already small stays as it is. null: it is not a picture */
export async function toNoteImage(source: Blob): Promise<string | null> {
  const picture = await readPicture(source);
  if (!picture) return null;
  try {
    const isSmall = source.size <= NOTE_IMAGE_MAX_BYTES && Math.max(...sizeOf(picture)) <= NOTE_IMAGE_MAX_SIDE;
    return isSmall && KEPT_TYPES.includes(source.type) ? await toDataUrl(source) : draw(picture);
  } finally {
    if ("close" in picture) picture.close();
  }
}

/** A picture inside some pasted HTML, which only this page can read */
export async function redrawImage(url: string): Promise<string | null> {
  const picture = await loadPicture(url);
  try {
    return picture && draw(picture);
  } catch {
    // It comes from a website which does not let other pages read it
    return null;
  }
}

/** The pictures of a paste or of a drop, when they are its content */
export function takePictures(data: DataTransfer | null): File[] {
  const pictures = Array.from(data?.files ?? []).filter(({ type }) => type.startsWith("image/"));
  if (pictures.length === 0) return [];
  const html = data!.getData("text/html");
  if (!html) return pictures;
  // Word and Excel also give a picture of what is copied: there the text counts. With the picture of a page its address is
  // enough, as in the add-on, unless the app could not show it
  const { body } = new DOMParser().parseFromString(html, "text/html");
  const images = Array.from(body.querySelectorAll("img"));
  const isShown = images.length > 0 && images.every((image) => /^(https:|data:image\/)/i.test(image.getAttribute("src") ?? ""));
  return (body.textContent ?? "").trim() !== "" || isShown ? [] : pictures;
}
