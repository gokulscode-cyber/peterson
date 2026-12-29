import { useRef, useState } from "react";
import { Download, Upload, X } from "lucide-react";
import { categoryLabel } from "../../shared/pricing.mjs";
import { reviewRows, rowLimit } from "../../shared/rangeImport.mjs";
import { areaLabel, money } from "./measurementDisplay.mjs";
import api from "./api";

// Reads an uploaded workbook, or builds one from a list of ranges (none for a blank template).
function processWorkbook(input) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./rangeWorkbook.worker.js", import.meta.url), { type: "module" });
    const timer = setTimeout(() => finish("Workbook took too long. Try a smaller file."), 30000);
    function finish(error, result) {
      clearTimeout(timer);
      worker.terminate();
      if (error) reject(new Error(error));
      else resolve(result);
    }
    worker.onerror = () => finish("Excel processing failed. Refresh and try again.");
    worker.onmessage = ({ data }) => finish(data.error, data.result);
    worker.postMessage(input, input instanceof ArrayBuffer ? [input] : []);
  });
}

export async function downloadWorkbook(ranges, filename) {
  const bytes = await processWorkbook(ranges);
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export default function BulkRanges({ ranges, disabled, saved }) {
  const dialog = useRef(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [rows, setRows] = useState([]);
  const [preview, setPreview] = useState([]);
  const invalid = preview.filter(item => item.error).length;
  function reset() {
    setRows([]);
    setPreview([]);
    setError("");
  }
  async function run(label, task) {
    setBusy(label);
    setError("");
    try { await task(); }
    catch (err) {
      const data = err.response?.data;
      if (data?.errors) {
        const messages = new Map(data.errors.map(e => [e.row, e.error]));
        setPreview(list => list.map(item => ({ ...item, error: messages.get(item.row) })));
      }
      setError(data?.message || (err.response?.status === 404 ? "Restart the backend to enable bulk upload." : err.message));
    } finally { setBusy(""); }
  }
  function download() {
    run("Preparing template…", () => downloadWorkbook([], "Peterson-Pricing.xlsx"));
  }
  function choose(file) {
    if (!file) return;
    reset();
    run("Checking workbook…", async () => {
      if (!/\.xlsx$/i.test(file.name) || file.size > 2 * 1024 * 1024) throw new Error("Select an .xlsx file up to 2 MB.");
      const entries = await processWorkbook(await file.arrayBuffer());
      setPreview(reviewRows(entries, ranges));
      setRows(entries);
    });
  }
  function upload() {
    run("Saving ranges…", async () => {
      const { data } = await api.post("/pricing/ranges/bulk", { rows });
      saved(data.ranges, rows.length);
      dialog.current.close();
    });
  }
  return <>
    <button type="button" className="btn outline" disabled={disabled} onClick={() => {
      reset();
      dialog.current.querySelector("input").value = "";
      dialog.current.showModal();
    }}><Upload size={16}/> Bulk upload</button>
    <dialog ref={dialog} className="bulk-ranges" aria-labelledby="bulk-heading" onCancel={e => { if (busy) e.preventDefault(); }}>
      <div className="range-heading"><h2 id="bulk-heading">Upload Excel ranges</h2>
        <button type="button" className="icon-button" disabled={!!busy} aria-label="Close" onClick={() => dialog.current.close()}><X size={18}/></button>
      </div>
      <p>Fill the Pricing sheet with up to {rowLimit} new ranges. Use inches and rupees. Door and box types are optional. Existing prices stay unchanged.</p>
      <button type="button" className="btn outline" disabled={!!busy} onClick={download}><Download size={16}/> Download Excel template</button>
      <label>Excel workbook (.xlsx, up to 2 MB)
        <input type="file" accept=".xlsx" disabled={!!busy} onChange={e => choose(e.target.files[0])}/>
      </label>
      {busy && <p role="status">{busy}</p>}
      {error && <div role="alert" className="alert error">{error}</div>}
      {!!preview.length && <>
        <p role="status">{invalid ? "Correct " + invalid + " flagged row(s) and choose the file again." : preview.length + " ranges ready to import."}</p>
        <div className="bulk-preview"><table>
          <thead><tr><th>Row</th><th>Product</th><th>Minimum → Maximum</th><th>Total price</th></tr></thead>
          <tbody>{preview.map(({ row, rule, error }) => <tr key={row}>
            <td>{row}</td>
            {error ? <td colSpan={3} className="danger-text">{error}</td> : <>
              <td>{rule.meshType}<small>{rule.doorType || "Any door"} · {rule.boxType || "Any box"}</small></td>
              <td>{areaLabel(rule.minWidth, rule.minHeight)}<small>{areaLabel(rule.maxWidth, rule.maxHeight)}</small></td>
              <td><strong>{money.format(rule.price)}</strong><small>{categoryLabel(rule.feetCategory)}</small></td>
            </>}
          </tr>)}</tbody>
        </table></div>
      </>}
      <div className="range-actions">
        <button type="button" className="btn" disabled={!!busy} onClick={() => dialog.current.close()}>Cancel</button>
        <button type="button" className="btn primary" disabled={!!busy || !rows.length || !!invalid} onClick={upload}>Import ranges</button>
      </div>
    </dialog>
  </>;
}
