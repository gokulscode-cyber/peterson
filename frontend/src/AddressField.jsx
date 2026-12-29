import { useEffect, useId, useRef, useState } from "react";
import { MapPin, X } from "lucide-react";
import api from "./api";
import { searchOnline } from "../../shared/placeLookup.mjs";

export default function AddressField({ value, onChange, near }) {
  const id = useId();
  const position = useRef(null);
  const field = useRef(null);
  const [searching, setSearching] = useState(false);
  const [manual, setManual] = useState(false);
  const [result, setResult] = useState(null);
  const [active, setActive] = useState(-1);
  const query = value.trim();
  const open = searching && !manual && query.length > 0 && !/-?\d+\.\d{4,},\s*-?\d+\.\d+/.test(query);
  const items = result?.items || [];

  // Rank nearby places first. Never ask for GPS here; use it only if already allowed.
  useEffect(() => {
    let active = true;
    navigator.permissions?.query({ name: "geolocation" }).then(({ state }) => {
      if (state !== "granted" || !active) return;
      navigator.geolocation.getCurrentPosition(({ coords }) => {
        position.current = { latitude: coords.latitude, longitude: coords.longitude };
      }, () => {}, { maximumAge: 600000, timeout: 10000 });
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!open || query.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.post("/customers/address-suggestions", { input: query, near: near || position.current },
          { signal: controller.signal, timeout: 8000 });
        if (controller.signal.aborted) return;
        if (!data.offline || !data.near) return setResult(data);
        const found = await searchOnline(query, data.near, data).catch(() => data);
        if (!controller.signal.aborted) setResult(found);
      } catch (error) {
        const status = error.response?.status;
        const message = status === 401 ? "Sign in again for suggestions" :
          status === 429 ? "Too many searches. Try again in a minute." :
          "Could not reach address search. Check your connection.";
        if (!controller.signal.aborted) setResult({ error: message });
      }
    }, 400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, query, near]);

  useEffect(() => {
    if (active >= 0) document.getElementById(id + active)?.scrollIntoView({ block: "nearest" });
  }, [active, id]);

  function close() {
    setSearching(false);
    setActive(-1);
    setResult(null);
  }
  function select(item) {
    onChange(item.address);
    close();
    field.current.focus();
  }
  function handleKey(e) {
    if (!open || e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (items.length && ["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      setActive(e.key === "ArrowDown" ? (active + 1) % items.length : active <= 0 ? items.length - 1 : active - 1);
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      select(items[active]);
    }
  }
  return <div className="customer-modal-wide address-field" onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) close();
  }}>
    <label>Address *
      <textarea ref={field} required maxLength={500} rows={3} placeholder="Enter customer address"
        value={value} autoComplete="off" spellCheck={false} aria-autocomplete="list" aria-controls={open ? id : undefined}
        aria-activedescendant={active >= 0 ? id + active : undefined} onKeyDown={handleKey}
        onChange={e => {
          if (query !== e.target.value.trim()) { setResult(null); setActive(-1); }
          if (!e.target.value) setManual(false);
          setSearching(true);
          onChange(e.target.value);
        }}/>
    </label>
    {open && <div className="address-menu" onMouseDown={e => e.preventDefault()}>
      <div className="address-heading">
        <span role="status">{query.length < 2 ? "Type 2 characters to search" :
          !result ? "Looking up addresses…" : result.error ? result.error :
          result.source === "google" ? "Suggestions from Google Maps" :
          result.offline ? "Online search unavailable" : result.nearby && items.length ? "No match. Streets nearby:" : items.length ? "Address suggestions" : "No exact match found"}</span>
        <button type="button" aria-label="Close suggestions" onClick={close}><X size={16}/></button>
      </div>
      <div id={id} role="listbox" aria-label="Address suggestions">
        {items.map((item, index) => <button key={index} id={id + index} type="button" role="option"
          tabIndex={-1} aria-selected={active === index} onClick={() => select(item)}>
          <MapPin size={18} aria-hidden="true"/>
          <span title={item.address}><strong>{item.title}</strong> {item.title === item.address ? "" : item.detail}</span>
        </button>)}
      </div>
      {result?.source === "osm" && items.length > 0 &&
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors · Photon</a>}
      <button type="button" onClick={() => { close(); setManual(true); field.current.focus(); }}>Use “{query}” as entered</button>
    </div>}
    {manual && <button className="btn small outline" type="button" onClick={() => {
      setManual(false); setSearching(true); field.current.focus();
    }}>Show suggestions</button>}
  </div>;
}
