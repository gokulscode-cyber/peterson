import { useEffect, useId, useRef, useState } from "react";
import { MapPin, Pencil } from "lucide-react";
import api from "./api";
import AddressField from "./AddressField";
import { reverseSearch } from "../../shared/placeLookup.mjs";

// Opens the saved GPS pin, or searches the address when one is given and there is no pin.
export function LocationLink({ location, address, className = "location-link", label = "Google Maps" }) {
  const query = location ? location.latitude + "," + location.longitude : address;
  if (!query) return null;
  return <a className={className} href={"https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(query)}
    target="_blank" rel="noopener noreferrer"><MapPin size={16}/>{label}</a>;
}

function pinAddress(pin) {
  return pin ? pin.latitude.toFixed(6) + ", " + pin.longitude.toFixed(6) : "";
}

export function CustomerFields({ customer, setCustomer, saving, editing = false }) {
  const [message, setMessage] = useState("");
  const useSecurePage = !window.isSecureContext && import.meta.env.DEV && window.location.hostname === "192.168.29.27";
  const request = useRef(0);
  const filled = useRef(""); // Address text this form filled in from GPS.
  useEffect(() => () => { request.current++; }, []);
  function locate() {
    document.activeElement?.blur();
    if (!window.isSecureContext) {
      return setMessage(useSecurePage ? <>GPS needs trusted HTTPS.{" "}
        <a className="location-link" href={"https://192.168.29.27:5443/customers" + (editing ? "" : "?add=1")}
          target="_blank" rel="noopener noreferrer">Open secure form</a> (draft stays here).</> :
        "Open the app over HTTPS or localhost to use location.");
    }
    if (!navigator.geolocation) return setMessage("Location is unavailable in this browser.");
    const id = ++request.current;
    setMessage("");
    setCustomer(old => ({ ...old, locating: true }));
    // Only replace an address the user has not typed themselves.
    async function finish(location, error = "") {
      if (request.current !== id) return;
      if (!location) {
        setMessage(error);
        return setCustomer(old => ({ ...old, locating: false }));
      }
      let text = "";
      try {
        text = await api.post("/customers/reverse-address", { location }, { timeout: 8000 })
          .then(({ data }) => data.address, () => reverseSearch(location));
      } catch {
        // The GPS pin is still saved; the address can be typed by hand.
      }
      if (request.current !== id) return;
      const previous = filled.current;
      filled.current = text;
      setMessage(text ? "" : "Location saved, but no address was found. Type the address.");
      setCustomer(old => {
        const automatic = !old.address.trim() || old.address === previous || old.address === pinAddress(old.location);
        return { ...old, locating: false, location, address: automatic ? text : old.address };
      });
    }
    try {
      navigator.geolocation.getCurrentPosition(({ coords }) => {
        finish({ latitude: coords.latitude, longitude: coords.longitude });
      }, error => finish(null, error.code === 1
        ? "Location is blocked. Open site settings, allow Location, and try again. Check that phone location services are on."
        : "Could not find your location. Check device location settings and try again."),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
    } catch {
      finish(null, "Location is unavailable. Check browser permissions.");
    }
  }
  return (
    <div className="customer-modal-fields">
      <label>Customer Name *<input value={customer.name} onChange={e => setCustomer({ ...customer, name: e.target.value })} required maxLength="100" placeholder="Enter customer name"/></label>
      <label>Phone Number *<input value={customer.phone} onChange={e => setCustomer({ ...customer, phone: e.target.value })} required maxLength="20" placeholder="Enter phone number"/></label>
      <AddressField near={customer.location} value={customer.address} onChange={address => setCustomer(old => ({ ...old, address }))}/>
      <div className="customer-location">
        <button type="button" className="btn small outline" disabled={saving || customer.locating}
          onMouseDown={e => e.preventDefault()} onClick={locate}>
          <MapPin size={18}/>{customer.locating ? "Finding location…" : "Location"}
        </button>
        {customer.location && <>
          <LocationLink location={customer.location}/>
          <button type="button" className="btn small outline" aria-label="Remove location" disabled={saving || customer.locating}
            onClick={() => {
              setMessage("");
              setCustomer({ ...customer, location: null,
                address: [pinAddress(customer.location), filled.current].includes(customer.address) ? "" : customer.address });
            }}>Remove</button>
        </>}
        {customer.location && <div className="gps-coordinates" aria-live="polite">
          <span>Latitude<strong>{customer.location.latitude.toFixed(6)}</strong></span>
          <span>Longitude<strong>{customer.location.longitude.toFixed(6)}</strong></span>
        </div>}
        {message && <span role="alert">{message}</span>}
      </div>
      <label>Visit Date<input type="date" value={customer.visitDate} onChange={e => setCustomer({ ...customer, visitDate: e.target.value })}/></label>
      <label>Remarks<input value={customer.remarks} onChange={e => setCustomer({ ...customer, remarks: e.target.value })} maxLength="1000" placeholder="Optional notes"/></label>
    </div>
  );
}

export default function EditCustomerButton({ customers, onSaved }) {
  const [open, setOpen] = useState(false);
  const choices = Array.from(new Map(customers.filter(Boolean).map(c => [c._id, c])).values());
  if (!choices.length) return null;
  return <>
    <button type="button" className="btn small outline row-icon edit-customer" title="Edit customer"
      aria-label={"Edit customer " + choices[0].name} onClick={() => setOpen(true)}>
      <Pencil size={16} aria-hidden="true"/>
    </button>
    {open && <CustomerEditor choices={choices} onSaved={onSaved} close={() => setOpen(false)}/>}
  </>;
}

function draft(c) {
  return { name: c.name, phone: c.phone, address: c.address, location: c.location, visitDate: c.visitDate?.slice(0, 10) || "", remarks: c.remarks || "" };
}

function CustomerEditor({ choices, onSaved, close }) {
  const dialog = useRef(null);
  const title = useId();
  const [id, setId] = useState(choices[0]._id);
  const [customer, setCustomer] = useState(() => draft(choices[0]));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  async function save(event) {
    event.preventDefault();
    if (saving || customer.locating) return;
    if (!customer.visitDate) return setError("Choose a visit date.");
    setSaving(true);
    setError("");
    try {
      const { data } = await api.put("/customers/" + id, customer);
      onSaved(data.customer);
      close();
    } catch (e) {
      setError(e.response?.data?.message || "Could not update the customer. Please try again.");
      setSaving(false);
    }
  }
  return <dialog ref={dialog} className="customer-modal customer-editor" aria-labelledby={title}
    onCancel={e => saving ? e.preventDefault() : close()}>
    <h2 id={title}>Edit Customer</h2>
    <form onSubmit={save}>
      {choices.length > 1 && <label className="token-label">Customer visit
        <select value={id} disabled={saving} onChange={e => {
          const next = choices.find(c => c._id === e.target.value);
          setId(next._id);
          setCustomer(draft(next));
          setError("");
        }}>
          {choices.map(c => <option value={c._id} key={c._id}>{c.visitDate?.slice(0,10)} ? {c.address} ? #{c._id.slice(-6)}</option>)}
        </select>
      </label>}
      <CustomerFields key={id} customer={customer} setCustomer={setCustomer} saving={saving} editing/>
      {error && <div role="alert" className="alert error">{error}</div>}
      <div className="customer-modal-actions">
        <button type="button" className="btn outline" disabled={saving} onClick={close}>Cancel</button>
        <button className="btn primary" disabled={saving || customer.locating}>{saving ? "Saving..." : "Save Changes"}</button>
      </div>
    </form>
  </dialog>;
}
