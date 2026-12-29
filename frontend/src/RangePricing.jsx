import { useEffect, useRef, useState } from "react";
import { Download, Pencil, Plus, X } from "lucide-react";
import { meshes, doors, boxes, validLimits, categoryLabel } from "../../shared/pricing.mjs";
import DeleteButton from "./DeleteButton";
import ScrollableTable from "./ScrollableTable";
import BulkRanges, { downloadWorkbook } from "./BulkRanges";
import api from "./api";
import { areaLabel, areaValue, money, rangeInInches } from "./measurementDisplay.mjs";

const initial = { meshType: meshes[0], doorType: "", boxType: "", dimensionUnit: "in",
  minWidth: "", minHeight: "", maxWidth: "", maxHeight: "", feetCategory: "", price: "" };
const limits = [["minWidth", "Min width"], ["minHeight", "Min height"], ["maxWidth", "Max width"], ["maxHeight", "Max height"]];

const noFilters = { meshType: "all", doorType: "all", boxType: "all" };
const filterFields = [["meshType", "Mesh type", meshes], ["doorType", "Door type", ["", ...doors]], ["boxType", "Box type", ["", ...boxes]]];

function RangeForm({ original, close, busy, setBusy, supportsAreaRanges, setRanges, setNotice }) {
  const editing = original?.code;
  const [draft, setDraft] = useState(() => original ? { ...initial, ...rangeInInches(original) } : initial);
  const [error, setError] = useState("");
  const price = Number(draft.price);

  function field(name) {
    return { value: draft[name], onChange: e => {
      setDraft({ ...draft, [name]: e.target.value });
      setError("");
      setNotice("");
    }};
  }
  function number(name, label, placeholder, required = true) {
    return <label key={name}>{label}<input type="number" min="0.01" step="0.01" required={required} placeholder={placeholder} {...field(name)}/></label>;
  }
  async function save(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    const { meshType, doorType, boxType } = draft;
    const code = editing || "R-" + Date.now().toString(36).toUpperCase();
    const body = { meshType, doorType, boxType, code, price, dimensionUnit: "in" };
    for (const [name] of limits) body[name] = Number(draft[name]);
    if (draft.feetCategory) body.feetCategory = Number(draft.feetCategory);
    if (!validLimits(body)) return setError("Maximum width and height must be at least the minimum.");

    if (original?.fixedSqFt && price === original.price) {
      Object.assign(body, { fixedSqFt: original.fixedSqFt, rate: original.rate });
    }
    setBusy(true);
    try {
      const { data } = editing ? await api.put("/pricing/ranges/" + encodeURIComponent(editing), body)
        : await api.post("/pricing/ranges", body);
      setRanges(data.ranges);
      if (editing) close();
      setDraft({ ...initial, meshType, doorType, boxType });
      setNotice("Saved the range for all users.");
    } catch (err) {
      setError(err.response?.data?.message || "Could not save this range. Refresh and try again.");
    } finally { setBusy(false); }
  }
  const fields = (
      <fieldset disabled={busy || !supportsAreaRanges} className="range-fields">
        {[["meshType", "Mesh Type", meshes], ["doorType", "Door Type", doors], ["boxType", "Box Type", boxes]].map(([name, label, options]) =>
          <label key={name}>{label}{name !== "meshType" && " (optional)"}
            <select {...field(name)}>
              {name !== "meshType" && <option value="">{name === "doorType" ? "Any door type" : "Any box type"}</option>}
              {options.map(o => <option key={o}>{o}</option>)}
            </select>
          </label>)}
        {["min", "max"].map((side, index) => <div className="range-limit" key={side}>
          {limits.slice(index * 2, index * 2 + 2).map(([name, label]) => number(name, label + " (in)", "0.00"))}
          <output aria-live="polite">{index ? "Actual ft² (maximum)" : "Actual ft² (minimum)"}
            <b>{areaLabel(draft[side + "Width"], draft[side + "Height"])}</b>
          </output>
        </div>)}
        {number("feetCategory", "Feet category (optional)", "e.g. 3", false)}
        {number("price", "Total price (₹)", "Enter amount")}
        <output>Total price<strong>{price > 0 ? money.format(price) : "—"}</strong></output>
        {!editing && <div className="range-actions">
          <button className="btn primary"><Plus size={16}/>{busy ? "Saving…" : "Add range"}</button>
        </div>}
      </fieldset>
  );
  return <form onSubmit={save}>
    {editing ? <>
      <div className="range-editor-body">
        {fields}
      </div>
      <footer>
        {error && <p className="alert error" role="alert">{error}</p>}
        <div className="range-actions">
          <button type="button" className="btn" disabled={busy} onClick={close}>Cancel</button>
          <button className="btn primary" disabled={busy || !supportsAreaRanges}>{busy ? "Saving…" : "Save changes"}</button>
        </div>
      </footer>
    </> : <>
      {fields}
      {error && <p className="alert error" role="alert">{error}</p>}
    </>}
  </form>;
}

export default function RangePricing({ ranges, setRanges, hasPrices, supportsAreaRanges }) {
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [filters, setFilters] = useState(noFilters);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const dialog = useRef(null);
  // Row numbers stay the same while filtering.
  const shown = (ranges || []).map((saved, index) => ({ saved, rowNumber: index + 1 }))
    .filter(({ saved }) => filterFields.every(([name]) => filters[name] === "all" || (saved[name] || "") === filters[name]));
  const filtered = filterFields.some(([name]) => filters[name] !== "all");

  async function download() {
    setDownloading(true);
    setDownloadError("");
    try { await downloadWorkbook(shown.map(({ saved }) => rangeInInches(saved)), "Peterson-Saved-Ranges.xlsx"); }
    catch (err) { setDownloadError(err.message || "Could not create the Excel file."); }
    finally { setDownloading(false); }
  }
  const formProps = { busy, setBusy, supportsAreaRanges, setRanges, setNotice };

  useEffect(() => {
    if (editor) dialog.current.showModal();
  }, [editor]);

  function openEditor(original, number) {
    setNotice("");
    setEditor({ original, number });
  }

  function closeEditor() {
    dialog.current.close();
    setEditor(null);
  }

  return <section className="panel range-panel">
    <div className="range-heading">
      <h2>Measurement ranges (inches)</h2>
      <BulkRanges ranges={ranges} disabled={busy || !supportsAreaRanges || !ranges} saved={(list, count) => {
        setRanges(list);
        setNotice("Imported " + count + (count === 1 ? " range" : " ranges") + " for all users.");
      }}/>
    </div>
    <p>Enter width and height in inches. A window gets this price when its width and its height are both within the range. The feet category, such as 3 Feet, is shown with the price. If ranges overlap, the smaller feet category is used. The ft² is shown for information only. Sales staff enter quantity when measuring.</p>
    {!supportsAreaRanges && <p className="alert error" role="alert">Restart the backend and refresh this page to save ranges.</p>}
    {ranges && !ranges.length && !hasPrices && <p><strong>Saving the first price switches new measurements to custom pricing.</strong> Only priced combinations can be used.</p>}
    <RangeForm {...formProps}/>
    <dialog ref={dialog} className="range-editor" aria-labelledby="edit-range-heading"
      onCancel={event => { event.preventDefault(); if (!busy) closeEditor(); }}>
      {editor && <>
        <div className="range-heading">
          <h2 id="edit-range-heading" tabIndex={-1} autoFocus>Edit range {editor.number}</h2>
          <button className="icon-button" type="button" aria-label="Close" disabled={busy} onClick={closeEditor}><X size={20}/></button>
        </div>
        <RangeForm {...formProps} original={editor.original} close={closeEditor}/>
      </>}
    </dialog>
    {notice && <p role="status" className="role-notice">{notice}</p>}
    {!!ranges?.length && <>
      <h3 id="saved-ranges" aria-live="polite">Saved ranges ({filtered ? shown.length + " of " + ranges.length : ranges.length})</h3>
      <div className="range-filters">
        {filterFields.map(([name, label, options]) => <label key={name}>{label}
          <select value={filters[name]} onChange={e => setFilters({ ...filters, [name]: e.target.value })}>
            <option value="all">All</option>
            {options.map(o => <option key={o} value={o}>{o || "Any"}</option>)}
          </select>
        </label>)}
        {filtered && <button type="button" className="btn" onClick={() => setFilters(noFilters)}><X size={16}/> Clear</button>}
        <button type="button" className="btn outline range-download" disabled={downloading || !shown.length} onClick={download}>
          <Download size={16}/> {downloading ? "Preparing…" : "Download Excel"}
        </button>
      </div>
      {downloadError && <p className="alert error" role="alert">{downloadError}</p>}
      {!shown.length ? <p>No saved ranges match these filters.</p> : <ScrollableTable>
        <table className="range-table" aria-labelledby="saved-ranges">
          <thead><tr>
            {["No.", "Mesh type", "Door type", "Box type", "Min size (in)", "Max size (in)", "Actual ft²", "Category", "Total price", "Actions"].map(title =>
              <th key={title} scope="col">{title}</th>)}
          </tr></thead>
          <tbody>{shown.map(({ saved, rowNumber }) => {
            const rule = rangeInInches(saved);
            return <tr key={rule.code}>
              <td><strong>{rowNumber}</strong></td>
              <td>{rule.meshType}</td>
              <td>{rule.doorType || "Any"}</td>
              <td>{rule.boxType || "Any"}</td>
              <td><div>{rule.minWidth} × {rule.minHeight}</div></td>
              <td><div>{rule.maxWidth} × {rule.maxHeight}</div></td>
              <td>{areaValue(rule.minWidth, rule.minHeight)} – {areaValue(rule.maxWidth, rule.maxHeight)}</td>
              <td><div>{categoryLabel(rule.feetCategory) || "—"}</div></td>
              <td><div><strong>{money.format(rule.price)}</strong>
                {rule.fixedSqFt && <small>{rule.fixedSqFt} ft² × {money.format(rule.rate)}</small>}
              </div></td>
              <td><div className="range-actions">
                <button className="btn outline" disabled={busy} aria-label={"Edit range " + rowNumber} onClick={() => openEditor(saved, rowNumber)}><Pencil size={15}/> Edit</button>
                <DeleteButton label="range" name={String(rowNumber)} onDelete={async () => {
                  const { data } = await api.delete("/pricing/ranges/" + encodeURIComponent(rule.code));
                  setRanges(data.ranges);
                  setNotice("Removed the " + rule.meshType + " range.");
                }}>Remove <strong>range {rowNumber} ({rule.meshType})</strong> for all users? Saved quotes will keep their prices.
                  {ranges.length === 1 && !hasPrices && " New measurements will return to the original door pricing."}
                </DeleteButton>
              </div></td>
            </tr>;
          })}</tbody>
        </table>
      </ScrollableTable>}
    </>}
  </section>;
}
