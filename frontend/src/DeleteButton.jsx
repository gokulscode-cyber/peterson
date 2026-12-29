import { useId, useRef, useState } from "react";
import { Trash2 } from "lucide-react";

export default function DeleteButton({ label, name, children, onDelete, showText = false }) {
  const dialog = useRef(null);
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function confirmDelete() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onDelete();
      dialog.current?.close();
    } catch (e) {
      setError(e.response?.data?.message || `Could not delete this ${label}. Please try again.`);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" className={"btn small outline danger-text" + (showText ? "" : " row-icon")} title={`Delete ${label}`} aria-label={`Delete ${label} for ${name}`}
      onClick={() => { setError(""); dialog.current.showModal(); }}>
      <Trash2 size={16} aria-hidden="true"/>{showText && "Delete"}
    </button>
    <dialog ref={dialog} className="delete-dialog" aria-labelledby={id} aria-describedby={id + "-text"}
      onCancel={e => { if (busy) e.preventDefault(); }}>
      <h2 id={id}>Delete {label}?</h2>
      <div className="delete-copy" id={id + "-text"}>
        {children}
        {error && <div role="alert" className="alert error">{error}</div>}
      </div>
      <div className="delete-actions">
        <button type="button" disabled={busy} onClick={() => dialog.current.close()}>Cancel</button>
        <button type="button" disabled={busy} className="delete-confirm" onClick={confirmDelete}>
          {busy ? "Deleting…" : "Delete " + label}
        </button>
      </div>
    </dialog>
  </>;
}
