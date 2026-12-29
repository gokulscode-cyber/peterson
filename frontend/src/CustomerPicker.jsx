import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";

export default function CustomerPicker({ customers, value, onChange }) {
  const id = useId();
  const input = useRef(null);
  const list = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const selected = customers.find(c => c._id === value);
  const search = query.trim().toLowerCase();
  const options = customers.filter(c => c.name.toLowerCase().includes(search) || c.phone?.includes(search));

  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
    else if (document.activeElement === input.current) input.current.select();
  }, [active, open, query]);

  function show() {
    if (open) return;
    setQuery("");
    setActive(Math.max(0, customers.indexOf(selected)));
    setOpen(true);
  }
  function choose(customer) {
    if (!customer) return;
    if (customer._id !== value) onChange(customer._id);
    setOpen(false);
  }
  function handleKey(e) {
    if (e.key === "Escape") {
      setOpen(false);
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      choose(options[active]);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return show();
      if (options.length) setActive((active + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
    }
  }

  return <div className="span-2 customer-picker">
    <label htmlFor={id}>Choose Customer *</label>
    <div className="picker-field">
      <Search size={16} aria-hidden="true"/>
      <input id={id} ref={input} role="combobox" autoComplete="off" aria-autocomplete="list"
        aria-expanded={open} aria-controls={id + "-list"} required
        aria-activedescendant={open && options[active] ? id + "-" + active : undefined}
        placeholder={open ? "Search by name or phone" : "Select a saved customer…"}
        value={open ? query : selected ? [selected.name, selected.phone].filter(Boolean).join(" - ") : ""}
        onFocus={show} onClick={show} onBlur={() => setOpen(false)} onKeyDown={handleKey}
        onChange={e => { setQuery(e.target.value); setActive(0); setOpen(true); }}
        onInvalid={() => input.current.focus()}/>
      <button type="button" tabIndex={-1} aria-label={open ? "Close customer list" : "Open customer list"}
        onMouseDown={e => e.preventDefault()} onClick={() => {
          if (open) setOpen(false);
          else { input.current.focus(); show(); }
        }}><ChevronDown size={17}/></button>
      {selected && <button type="button" className="picker-clear" aria-label="Clear customer" title="Clear customer"
        onMouseDown={e => e.preventDefault()} onClick={() => {
          onChange("");
          setQuery("");
          setActive(0);
          input.current.focus();
          setOpen(true);
        }}><X size={15}/></button>}
    </div>
    <div role="listbox" aria-label="Saved customers" id={id + "-list"} ref={list} hidden={!open} className="picker-list">
      {open && options.map((c, index) => <div key={c._id} role="option" id={id + "-" + index}
        aria-selected={c._id === value} className={index === active ? "is-active" : ""}
        onMouseDown={e => e.preventDefault()} onClick={() => choose(c)}>
        <span><strong>{c.name}</strong><small>{c.phone}</small></span>
        {c._id === value && <Check size={17}/>}
      </div>)}
      {open && !options.length && <div className="picker-empty">No matching customers</div>}
    </div>
  </div>;
}
