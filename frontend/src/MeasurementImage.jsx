import { useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import api from "./api";

async function preparePhoto(file) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 15 * 1024 * 1024) {
    throw new Error("Choose a JPG, PNG or WebP image up to 15 MB.");
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    for (const limit of [1600, 1200, 900, 640]) {
      const scale = Math.min(1, limit / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const photo = canvas.toDataURL("image/jpeg", 0.82);
      if (photo.length <= 800000) return photo;
    }
  } catch {
    throw new Error("Could not read this image. Choose another photo.");
  } finally {
    URL.revokeObjectURL(url);
  }
  throw new Error("Choose a smaller image.");
}

export function useMeasurementImage(sheet) {
  const [image, setImage] = useState(undefined);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const picker = useRef(null);
  function clear() {
    setImage(null);
    setError("");
  }
  async function choose(event) {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = "";
    setPending(true);
    setError("");
    try { setImage(await preparePhoto(file)); }
    catch (err) { setError(err.message); }
    finally { setPending(false); }
  }
  const attached = image === undefined ? sheet?.hasImage : !!image;
  return {
    image, pending, clear,
    button: <>
      <input hidden ref={picker} type="file" accept="image/jpeg,image/png,image/webp" onChange={choose}/>
      <button type="button" className="btn outline" disabled={pending} onClick={() => picker.current.click()}>
        <ImagePlus size={18}/>{pending ? "Preparing…" : attached ? "Replace Image" : "Add Image"}
      </button>
    </>,
    preview: <>
      {error && <p className="alert error" role="alert">{error}</p>}
      {attached && <div className="measurement-photo">
        {image ? <img src={image} alt="Measurement preview"/> : <SavedImage sheet={sheet}/>}
        <button type="button" className="btn outline danger-text" disabled={pending} onClick={clear}>
          <Trash2 size={16}/> Remove Image
        </button>
      </div>}
    </>
  };
}

export function SavedImage({ sheet }) {
  const [src, setSrc] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [missing, setMissing] = useState(false);
  async function toggle() {
    if (!sheet.hasImage) return setMissing(value => !value);
    if (src) return setSrc("");
    setBusy(true);
    setFailed(false);
    try {
      const { data } = await api.get("/measurements/" + sheet._id + "/image");
      setSrc(data.image);
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  return <div className="saved-photo">
    <button type="button" className="btn outline" disabled={busy} aria-expanded={!!src} onClick={toggle}>
      {busy ? "Loading…" : src ? "Hide Image" : "View Image"}
    </button>
    {missing && !sheet.hasImage && <span role="status">No image saved. Use the edit (pencil) button to add one.</span>}
    {failed && <span role="alert">Could not load the image. Try again.</span>}
    {src && <img src={src} alt="Saved window measurement"/>}
  </div>;
}
