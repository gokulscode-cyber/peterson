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

const slots = [["image", "hasImage"], ["image2", "hasImage2"]];

// Up to two photos. An untouched photo stays undefined, and a removed one becomes null.
export function useMeasurementImage(sheet) {
  const [images, setImages] = useState({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const picker = useRef(null);
  const target = useRef(null);
  const attached = slots.map(([name, flag]) => images[name] === undefined ? !!sheet?.[flag] : !!images[name]);
  const free = attached.indexOf(false);
  const count = attached.filter(Boolean).length;
  function remove(name) {
    setImages(old => ({ ...old, [name]: null }));
    setError("");
  }
  function clear() {
    setImages(Object.fromEntries(slots.map(([name]) => [name, null])));
    setError("");
  }
  function pick(name) {
    target.current = name;
    picker.current.click();
  }
  async function choose(event) {
    const file = event.target.files[0];
    if (!file) return;
    const name = target.current;
    event.target.value = "";
    setPending(true);
    setError("");
    try {
      const photo = await preparePhoto(file);
      setImages(old => ({ ...old, [name]: photo }));
    }
    catch (err) { setError(err.message); }
    finally { setPending(false); }
  }
  return {
    images, pending, clear,
    button: <>
      <input hidden ref={picker} type="file" accept="image/jpeg,image/png,image/webp" onChange={choose}/>
      {free >= 0 && <button type="button" className="btn outline" disabled={pending} onClick={() => pick(slots[free][0])}>
        <ImagePlus size={18}/>{pending ? "Preparing…" : count ? "Add Another Image" : "Add Image"}
      </button>}
    </>,
    preview: <>
      {error && <p className="alert error" role="alert">{error}</p>}
      {count > 0 && <div className="measurement-photos">
        {slots.map(([name], index) => attached[index] && <div className="measurement-photo" key={name}>
          {images[name] ? <img src={images[name]} alt={"Measurement preview " + (index + 1)}/> : <SavedImage sheet={sheet} only={name}/>}
          <div className="photo-actions">
            <button type="button" className="btn outline" disabled={pending} aria-label={"Replace image " + (index + 1)} onClick={() => pick(name)}>
              <ImagePlus size={16}/> Replace
            </button>
            <button type="button" className="btn outline danger-text" disabled={pending} aria-label={"Remove image " + (index + 1)} onClick={() => remove(name)}>
              <Trash2 size={16}/> Remove
            </button>
          </div>
        </div>)}
      </div>}
    </>
  };
}

// Shows every saved photo, or just one of them when `only` names it.
export function SavedImage({ sheet, only }) {
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [missing, setMissing] = useState(false);
  const saved = slots.filter(([name, flag]) => sheet[flag] && (!only || only === name));
  const open = photos.length > 0;
  const label = saved.length > 1 ? "Images" : "Image";
  async function toggle() {
    if (!saved.length) return setMissing(value => !value);
    if (open) return setPhotos([]);
    setBusy(true);
    setFailed(false);
    try {
      const { data } = await api.get("/measurements/" + sheet._id + "/image");
      const found = saved.map(([name]) => data[name]).filter(Boolean);
      setPhotos(found);
      setFailed(!found.length);
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  return <div className="saved-photo">
    <button type="button" className="btn outline" disabled={busy} aria-expanded={open} onClick={toggle}>
      {busy ? "Loading…" : (open ? "Hide " : "View ") + label}
    </button>
    {missing && !saved.length && <span role="status">No image saved. Use the edit (pencil) button to add one.</span>}
    {failed && <span role="alert">Could not load the image. Try again.</span>}
    {photos.map((src, index) => <img key={index} src={src} alt={"Saved window measurement " + (index + 1)}/>)}
  </div>;
}
