import { useEffect, useRef, useState } from "react";
import { quoteWindow, totalCost } from "../../shared/pricing.mjs";
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Activity, ArrowDownToLine, ArrowLeft, CalendarDays, Check, ChevronDown, ClipboardList,
  DoorOpen, Eye, EyeOff, LayoutDashboard, LogOut, Menu, Pencil, Plus, Ruler, Search, Trash2, UserRound, Users, X
} from "lucide-react";
import api from "./api";
import DeleteButton from "./DeleteButton";
import { activeMeasurements, customerKey } from "./customerGroups.mjs";
import EditCustomerButton, { CustomerFields, LocationLink } from "./EditCustomerButton";
import SalesTable from "./SalesTable";
import ScrollableTable from "./ScrollableTable";
import CustomerPicker from "./CustomerPicker";

const INCHES_PER_METER = 39.37007874015748;
const SQUARE_FEET_PER_SQUARE_METER = 10.7639104167;
const PRICE_PER_SQ_FT = 300;
const toMeters = (inches) => Number(inches || 0) / INCHES_PER_METER;
const toSquareFeet = (squareMeters) => Number(squareMeters || 0) * SQUARE_FEET_PER_SQUARE_METER;
const sheetAmount = (sheet) => Number(sheet.totalAmount ?? (toSquareFeet(sheet.totalAreaSqM) * PRICE_PER_SQ_FT));
const fmt = (value, digits = 4) => Number(value || 0).toFixed(digits);
const dateOnly = (date) => date ? new Date(date).toLocaleDateString("en-IN") : "—";

function AuthPage({ onAuth }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ fullName: "", userId: "", phone: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const update = (e) => setForm({ ...form, [e.target.name]: e.target.value });
  async function submit(e) {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      const endpoint = mode === "login" ? "/auth/login" : "/auth/register";
      const { data } = await api.post(endpoint, form);
      onAuth(data);
    } catch (err) { setError(err.response?.data?.message || "Unable to connect to server."); }
    finally { setBusy(false); }
  }
  return <main className="auth-shell">
    <section className="auth-brand">
      <div className="brand-mark">✥</div><div className="brand-name">PETERSON</div>
      <p>Sales Person Portal</p>
      <div className="brand-caption">Measure accurately. Serve confidently.</div>
    </section>
    <section className="auth-card">
      <div className="eyebrow">PETERSON MOSQUITO NETS</div>
      <h1>{mode === "login" ? "Welcome back" : "Create your account"}</h1>
      <p className="muted">{mode === "login" ? "Sign in to manage your customer visits and measurements." : "Register as a sales person to get started."}</p>
      <form onSubmit={submit} className="form-stack">
        {mode === "register" && <>
          <label>Full Name<input name="fullName" value={form.fullName} onChange={update} placeholder="Enter your full name" required maxLength="80"/></label>
          <label>Phone Number<input name="phone" value={form.phone} onChange={update} placeholder="Enter phone number" required maxLength="20"/></label>
        </>}
        <label>User ID<input name="userId" value={form.userId} onChange={update} placeholder="Enter your user ID" autoComplete="username" required minLength="3" maxLength="30"/></label>
        <label>Password<div className="password-input-wrap"><input type={showPassword ? "text" : "password"} name="password" value={form.password} onChange={update} placeholder="Enter password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "register" ? 8 : 1}/><button type="button" className="password-toggle" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} title={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={19}/> : <Eye size={19}/>}</button></div></label>
        {mode === "register" && <small className="hint">User ID: 3–30 characters; letters, numbers, @, dot, underscore or hyphen. Password: at least 8 characters.</small>}
        {error && <div className="alert error">{error}</div>}
        <button className="btn primary full" disabled={busy}>{busy ? "Please wait..." : mode === "login" ? "Login" : "Create Account"}</button>
      </form>
      <div className="auth-switch">{mode === "login" ? "New sales person?" : "Already registered?"}
        <button className="link-button" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); setShowPassword(false); }}> {mode === "login" ? "Create account" : "Login"}</button>
      </div>
    </section>
  </main>;
}

function App() {
  const [session, setSession] = useState(() => {
    const token = localStorage.getItem("peterson_token");
    const person = localStorage.getItem("peterson_person");
    return token && person ? { token, salesPerson: JSON.parse(person) } : null;
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  function handleAuth(data) {
    localStorage.setItem("peterson_token", data.token);
    localStorage.setItem("peterson_person", JSON.stringify(data.salesPerson));
    setSession({ token: data.token, salesPerson: data.salesPerson });
    navigate(location.pathname === "/customers" ? "/customers" + location.search : "/");
  }
  function logout() {
    localStorage.removeItem("peterson_token"); localStorage.removeItem("peterson_person");
    setSession(null); navigate("/login");
  }
  if (!session) return <Routes><Route path="*" element={<AuthPage onAuth={handleAuth}/>}/></Routes>;

  return <div className="app-layout">
    <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
      <div className="side-brand"><span className="brand-mark small">✥</span><span>PETERSON</span></div>
      <div className="side-user"><div className="avatar"><UserRound size={18}/></div><div><strong>{session.salesPerson.fullName}</strong><small>Sales Person</small></div></div>
      <nav>
        <NavItem to="/" icon={<LayoutDashboard size={19}/>} label="Dashboard" active={location.pathname === "/"}/>
        <NavItem to="/customers" icon={<Users size={19}/>} label="My Customers" active={location.pathname.startsWith("/customers")}/>
        <NavItem to="/leads" icon={<UserRound size={19}/>} label="Leads" active={location.pathname === "/leads"}/>
        <NavItem to="/orders" icon={<ClipboardList size={19}/>} label="Orders" active={location.pathname === "/orders"}/>
        <NavItem to="/new-measurement" icon={<Plus size={19}/>} label="New Measurement" active={location.pathname === "/new-measurement"}/>
      </nav>
      <button className="logout-side" onClick={logout}><LogOut size={18}/> Logout</button>
    </aside>
    {menuOpen && <div className="mobile-scrim" onClick={() => setMenuOpen(false)}/>}
    <main className="main-area">
      <header className="topbar">
        <button className="icon-button menu-toggle" onClick={() => setMenuOpen(!menuOpen)}><Menu/></button>
        <div className="welcome">Welcome, {session.salesPerson.fullName}</div>
        <div className="topbar-right"><span className="server-status"><i/> Server Active</span><ProfileMenu person={session.salesPerson} logout={logout}/></div>
      </header>
      <div className="page-content">
        <Routes>
          <Route path="/" element={<Dashboard person={session.salesPerson}/>}/>
          <Route path="/customers" element={<Customers/>}/>
          <Route path="/customers/:id" element={<CustomerDetails/>}/>
          <Route path="/new-measurement" element={<NewMeasurement/>}/>
          <Route path="/measurements/:id" element={<MeasurementDetail/>}/>
          <Route path="/leads" element={<Leads/>}/>
          <Route path="/orders" element={<Orders/>}/>
          <Route path="*" element={<Navigate to="/" replace/>}/>
        </Routes>
      </div>
      <footer>Copyright © {new Date().getFullYear()} <b>PETERSON HARDWARES.</b> All rights reserved. Peterson Sales Portal</footer>
    </main>
  </div>;
}

function ProfileMenu({ person, logout }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);
  useEffect(() => {
    if (!open) return;
    function outside(event) {
      if (!root.current?.contains(event.target)) setOpen(false);
    }
    function escape(event) {
      if (event.key !== "Escape") return;
      if (root.current?.contains(document.activeElement)) trigger.current.focus();
      setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return <div className="profile-menu" ref={root}
    onPointerEnter={e => { if (e.pointerType === "mouse") setOpen(true); }}
    onPointerLeave={e => { if (e.pointerType === "mouse") setOpen(false); }}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
    <button type="button" ref={trigger} className="profile-button" aria-label="Profile details"
      aria-expanded={open} aria-controls="profile-details" onClick={() => setOpen(value => !value)}>
      <span className="avatar red"><UserRound size={16}/></span><span>{person.userId}</span><ChevronDown size={15}/>
    </button>
    <div hidden={!open} id="profile-details" className="profile-dropdown">
      <div className="profile-card">
        <strong>{person.fullName}</strong>
        <small>Sales Person</small>
        <div>{person.userId}</div>
        {person.phone && <div>{person.phone}</div>}
        <button type="button" onClick={logout}><LogOut size={15}/> Logout</button>
      </div>
    </div>
  </div>;
}

function NavItem({ to, icon, label, active }) {
  const navigate = useNavigate();
  return <button className={`nav-item ${active ? "active" : ""}`} onClick={() => navigate(to)}>{icon}<span>{label}</span></button>;
}

function PageTitle({ icon: Icon, title, children }) {
  return <div className="page-title">{children}<div className="title-left"><Icon size={31}/><h1>{title}</h1></div></div>;
}

function Dashboard({ person }) {
  const [stats, setStats] = useState({ customers: 0, area: 0 });
  const [error, setError] = useState("");
  useEffect(() => {
    Promise.all([api.get("/customers"), api.get("/measurements")]).then(([c, m]) => {
      setStats({ customers: c.data.customers.length, area: m.data.sheets.reduce((s, x) => s + x.totalAreaSqM, 0) });
    }).catch(e => setError(e.response?.data?.message || "Unable to load dashboard."));
  }, []);
  return <>
    <PageTitle icon={LayoutDashboard} title="Sales Dashboard"/>
    <div className="welcome-panel"><div><span className="eyebrow light">SALES PERSON WORKSPACE</span><h2>Hello, {person.fullName}</h2><p>Manage your customer visits and submit accurate window measurements.</p></div><div className="welcome-icon"><Ruler size={44}/></div></div>
    {error && <div className="alert error">{error}</div>}
    <div className="stats-grid">
      <StatCard icon={Users} label="My Customers" value={stats.customers}/>
      <StatCard icon={Activity} label="Total Measured Area" value={`${fmt(stats.area, 2)} m² / ${fmt(toSquareFeet(stats.area), 2)} ft²`}/>
    </div>
  </>;
}
function StatCard({ icon: Icon, label, value }) {
  return <div className="stat-card"><div className="stat-icon"><Icon size={21}/></div><div><small>{label}</small><strong>{value}</strong></div></div>;
}

function Customers() {
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(() => new URLSearchParams(window.location.search).get("add") === "1");
  const [saving, setSaving] = useState(false);
  const [customer, setCustomer] = useState({ name: "", phone: "", address: "", visitDate: new Date().toISOString().slice(0, 10), remarks: "" });
  async function load() { try { const { data } = await api.get("/customers"); setCustomers(data.customers); } catch(e) { setError(e.response?.data?.message || "Could not load customers."); } }
  useEffect(() => { load(); }, []);
  async function deleteCustomer(row) {
    setError("");
    await api.delete(`/customers/${row._id}/archive`);
    setCustomers(current => current.filter(item => item._id !== row._id));
  }
  function closeCustomerForm() {
    setShowForm(false);
    setCustomer(old => ({ ...old, locating: false, location: undefined,
      address: old.location && old.address === old.location.latitude.toFixed(6) + ", " + old.location.longitude.toFixed(6) ? "" : old.address }));
  }
  async function addCustomer(e) {
    e.preventDefault();
    if (saving || customer.locating) return;
    setError(""); setSaving(true);
    try {
      const { data } = await api.post("/customers", customer);
      setCustomers(current => [data.customer, ...current]);
      setSearch("");
      setCustomer({ name: "", phone: "", address: "", visitDate: new Date().toISOString().slice(0, 10), remarks: "" });
      setShowForm(false);
    } catch (e) { setError(e.response?.data?.message || "Could not add customer."); }
    finally { setSaving(false); }
  }
  const filtered = customers.filter(c => `${c.name} ${c.phone} ${c.address}`.toLowerCase().includes(search.toLowerCase()));
  return <>
    <PageTitle icon={Users} title="My Customers"/>
    <section className="panel">
      <div className="toolbar"><div><h2>Customer List</h2><small>{customers.length} customers registered</small></div><div className="customer-toolbar-actions"><div className="search-box"><Search size={17}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search customers..."/></div><button className="btn primary" onClick={() => { if (showForm) closeCustomerForm(); else setShowForm(true); setError(""); }}><Plus size={18}/>{showForm ? "Cancel" : "Add Customer"}</button></div></div>
      {error && <div className="alert error">{error}</div>}
      {showForm && <div className="customer-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !saving) closeCustomerForm(); }}>
        <form className="customer-modal" onSubmit={addCustomer}>
          <h2>Add Customer</h2>
          <CustomerFields customer={customer} setCustomer={setCustomer} saving={saving}/>
          <div className="customer-modal-actions"><button type="submit" className="btn primary" disabled={saving || customer.locating}>{saving ? "Saving..." : "Save"}</button><button type="button" className="btn outline" onClick={closeCustomerForm} disabled={saving}>Cancel</button></div>
        </form>
      </div>}
      {filtered.length ? <ScrollableTable><table>
        <thead><tr><th>Customer Name</th><th>Phone</th><th>Address</th><th>Visit Date</th><th>Action</th></tr></thead>
        <tbody>{filtered.map(c => <tr key={c._id}>
          <td><b>{c.name}</b></td><td>{c.phone}</td><td>{c.address}{c.location && <div><LocationLink location={c.location}/></div>}</td><td>{dateOnly(c.visitDate)}</td>
          <td><div className="sales-actions">
            <Link className="btn small outline" to={`/customers/${c._id}`} aria-label={`View details for ${c.name}`}><Eye size={15}/> View</Link>
            <EditCustomerButton customers={[c]} onSaved={updated => {
              setCustomers(current => current.map(row => row._id === updated._id ? updated : row));
              setSearch("");
            }}/>
            <DeleteButton label="customer" name={c.name} onDelete={() => deleteCustomer(c)}>
            Remove <strong>{c.name} ({c.phone})</strong> from My Customers? Existing measurements, leads and orders will be kept.
            </DeleteButton>
          </div></td>
        </tr>)}</tbody>
      </table></ScrollableTable> : <Empty text={search ? "No customers match your search." : "No customers yet. Use Add Customer to create one."}/>}
    </section>
  </>;
}

function WindowFields({ windows, setWindows, rate = 0, editing = false, version }) {
  const needsOptions = !rate && version !== "legacy";
  const updateWindow = (index, key, value) => setWindows(old => old.map((w, i) => i === index ? { ...w, [key]: value } : w));
  function addWindow() { setWindows(old => [...old, { label: `Window ${old.length + 1}`, widthInches: "", heightInches: "", quantity: 1 }]); }
  return <>
        <div className="section-heading">{!editing && <span className="step">02</span>}<div><h2>Window Measurements</h2><p>{needsOptions ? "Enter dimensions in inches and choose a box option and door type to see the cost." : "Enter dimensions in inches to calculate the cost."}</p></div><button type="button" className="btn outline add-window" onClick={addWindow}><Plus size={17}/> Add Window</button></div>
        <div className="window-list">
          {windows.map((w, i) => {
            const actualSqFt = w.widthInches > 0 && w.heightInches > 0 ? w.widthInches * w.heightInches / 144 : null;
            const missingBox = needsOptions && !w.boxType;
            const { cost, message } = rate
              ? { cost: toSquareFeet(toMeters(w.widthInches) * toMeters(w.heightInches)) * Number(w.quantity) * rate }
              : quoteWindow(w, version);
            return <div className="window-card" key={i}>
              <div className="window-grid">
                <label>Window Name<input maxLength={60} value={w.label} onChange={e => updateWindow(i, "label", e.target.value)} placeholder={`Window ${i+1}`}/></label>
                <label>Width (Inches) *<input type="number" min="0.01" step="0.01" value={w.widthInches} onChange={e => updateWindow(i, "widthInches", e.target.value)} placeholder="e.g. 43" required/></label>
                <label>Height (Inches) *<input type="number" min="0.01" step="0.01" value={w.heightInches} onChange={e => updateWindow(i, "heightInches", e.target.value)} placeholder="e.g. 48" required/></label>
                <label>Quantity<input type="number" min="1" max="1000" step="1" value={w.quantity} onChange={e => updateWindow(i, "quantity", e.target.value)} required/></label>
              </div>
              <div className="window-options">
                {["With Box", "Without Box"].map(option =>
                  <label key={option}>
                    <input type="checkbox" checked={w.boxType === option}
                      ref={input => input?.setCustomValidity(missingBox && option === "With Box" ? "Choose With Box or Without Box." : "")}
                      onChange={e => updateWindow(i, "boxType", e.target.checked ? option : "")}/>
                    {option}
                  </label>
                )}
                <label>Door Type
                  <select required={needsOptions} value={w.doorType || ""} onChange={e => updateWindow(i, "doorType", e.target.value)}>
                    <option value="" hidden={needsOptions} disabled={needsOptions}>Select door</option>
                    <option>Single Door</option>
                    <option>Double Door</option>
                  </select>
                </label>
              </div>
              <div className="window-result">
                <span className="window-area" title="Area per window before billing adjustments">Actual ft²
                  <b>{actualSqFt === null ? "—" : actualSqFt < 0.01 ? "<0.01" : fmt(actualSqFt, 2)}</b>
                </span>
                <span className="window-cost" aria-live="polite">Cost <b className={cost > 0 ? "red-text" : "pending-cost"}>{cost > 0 ? "₹" + fmt(cost, 2) : missingBox || !w.doorType ? "—" : message || "—"}</b></span>
                {windows.length > 1 && <button type="button" className="icon-button danger-text" onClick={() => setWindows(old => old.filter((_, idx) => idx !== i))} title="Remove window"><Trash2 size={17}/></button>}
              </div>
            </div>;
          })}
        </div>
  </>;
}

function NewMeasurement() {
  const navigate = useNavigate();
  const [customer, setCustomer] = useState({ name: "", phone: "", address: "", visitDate: new Date().toISOString().slice(0,10), remarks: "" });
  const [customerChoices, setCustomerChoices] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [tokenAmount, setTokenAmount] = useState("");
  const [windows, setWindows] = useState([{ label: "Window 1", widthInches: "", heightInches: "", quantity: 1 }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    api.get("/customers").then(({ data }) => setCustomerChoices(data.customers)).catch(e => setError(e.response?.data?.message || "Could not load saved customers."));
  }, []);
  const totalAmount = totalCost(windows);
  const balance = totalAmount === null ? null : totalAmount - Number(tokenAmount);
  function chooseCustomer(id) {
    setSelectedCustomerId(id);
    if (selectedCustomerId) setTokenAmount("");
    if (!id) return;
    const saved = customerChoices.find(item => item._id === id);
    if (saved) setCustomer({ name: saved.name, phone: saved.phone, address: saved.address, location: saved.location, visitDate: saved.visitDate ? new Date(saved.visitDate).toISOString().slice(0,10) : "", remarks: saved.remarks || "" });
  }

  async function submit(e) {
    e.preventDefault(); setError("");
    if (!selectedCustomerId) { setError("Choose a saved customer before adding measurements."); return; }
    if (totalAmount === null) { setError("Complete the pricing details for every window before saving."); return; }
    if (windows.some(w => !(Number(w.widthInches) > 0) || !(Number(w.heightInches) > 0) || !(Number(w.quantity) >= 1))) {
      setError("Enter a valid width, height and quantity for every window."); return;
    }
    setBusy(true);
    try {
      const { data: sheetData } = await api.post("/measurements", {
        customerId: selectedCustomerId,
        tokenAmount: Number(tokenAmount),
        windows: windows.map(w => ({ ...w, widthInches: Number(w.widthInches), heightInches: Number(w.heightInches), quantity: Number(w.quantity) }))
      });
      const paid = Number(tokenAmount);
      if (paid === 0) {
        navigate("/leads");
        return;
      }
      // Older API versions save the token but leave the lead pending.
      if (!sheetData.orderId && sheetData.leadId) {
        try {
          await api.post("/orders", { leadId: sheetData.leadId, tokenAmount: paid });
        } catch {
          // A lost response can still mean success. Verify against the orders list below.
        }
      }
      navigate("/orders", { state: { unverifiedSheetId: sheetData.sheet._id } });
    } catch (e) { setError(e.response?.data?.message || "Could not save measurement. Please try again."); }
    finally { setBusy(false); }
  }
  return <>
    <PageTitle icon={Ruler} title="New Measurement"/>
    <form onSubmit={submit} className="measurement-form">
      <section className="panel">
        <div className="section-heading"><span className="step">01</span><div><h2>Customer Details</h2><p>Select a saved customer for this measurement.</p></div></div>
        <div className="form-grid">
          <CustomerPicker customers={customerChoices} value={selectedCustomerId} onChange={chooseCustomer}/>
          {selectedCustomerId && <div className="span-2 selected-customer-card"><strong>{customer.name}</strong><span>{customer.phone}</span><span>{customer.address}</span><LocationLink location={customer.location}/></div>}
          {!customerChoices.length && <p className="span-2 muted">No saved customers yet. <Link to="/customers">Add a customer from My Customers.</Link></p>}
        </div>
      </section>
      <section className="panel">
        <WindowFields windows={windows} setWindows={setWindows}/>
      </section>
      <section className="panel form-grid">
        <label>Token Amount Received (₹) · Optional
          <input type="number" min="0" max={totalAmount ?? undefined} disabled={totalAmount === null} step="0.01" placeholder="0.00"
            value={tokenAmount} onChange={e => setTokenAmount(e.target.value)}/>
          <small className="muted">Any token above ₹0 confirms the order. Leave blank or enter zero to save a lead.</small>
        </label>
        <label>Remaining Balance (₹)
          <input readOnly value={balance === null ? "—" : balance < 0 ? "Token exceeds the estimated total" : fmt(balance, 2)}/>
        </label>
      </section>
      <section className="price-summary">
        <div className="price-summary-total"><small>ESTIMATED TOTAL</small><strong>{totalAmount === null ? "—" : "₹" + fmt(totalAmount, 2)}</strong></div>
      </section>
      {error && <div className="alert error">{error}</div>}
      <div className="form-actions"><button type="button" className="btn outline" onClick={() => { setCustomer({ name: "", phone: "", address: "", visitDate: new Date().toISOString().slice(0,10), remarks: "" }); setSelectedCustomerId(""); setTokenAmount(""); setWindows([{ label: "Window 1", widthInches: "", heightInches: "", quantity: 1 }]); }}>Clear Form</button><button className="btn primary" disabled={busy}><Check size={18}/>{busy ? "Saving..." : "Submit Measurement Sheet"}</button></div>
    </form>
  </>;
}

function Leads() {
  const navigate = useNavigate();
  const [leads, setLeads] = useState([]);
  const [error, setError] = useState("");
  const [selectedLead, setSelectedLead] = useState(null);
  const [tokenAmount, setTokenAmount] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    try {
      const { data } = await api.get("/leads");
      setLeads(data.leads);
    }
    catch (e) { setError(e.response?.data?.message || "Could not load leads."); }
  }
  useEffect(() => { load(); }, []);
  async function confirmOrder(e) {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      await api.post("/orders", { leadId: selectedLead._id, tokenAmount: Number(tokenAmount || 0) });
      navigate("/orders", { replace: true });
    } catch (e) { setError(e.response?.data?.message || "Could not create order."); }
    finally { setBusy(false); }
  }
  return <>
    <PageTitle icon={UserRound} title="Leads"/>
    <section className="panel">
      <div className="toolbar"><div><h2>Customer Leads</h2><small>{leads.length} leads</small></div></div>
      {error && <div className="alert error">{error}</div>}
      {!leads.length ? <Empty text="No leads yet. Submit a measurement sheet to add a customer lead."/> : 
        <SalesTable kind="leads" records={leads} setRecords={setLeads} estimate={sheetAmount}
          onAction={item => { setSelectedLead(item); setTokenAmount(String(item.tokenAmount || "")); setError(""); }}/> }
    </section>
    {selectedLead && <div className="customer-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !busy) setSelectedLead(null); }}>
      <form className="customer-modal" onSubmit={confirmOrder}>
        <h2>Confirm Customer Order</h2>
        <p className="muted">{selectedLead.customer?.name} · Order total: <strong>₹{fmt(sheetAmount(selectedLead.measurementSheet || {}), 2)}</strong></p>
        <label className="token-label">Token Amount Received (₹)<input type="number" min="0.01" max={sheetAmount(selectedLead.measurementSheet || {})} step="0.01" value={tokenAmount} onChange={e => setTokenAmount(e.target.value)} readOnly={selectedLead.tokenAmount > 0} required/></label>
        <small className="muted">{selectedLead.tokenAmount > 0 ? "This token was recorded with the measurement and will be credited to the order." : "Enter a token above zero to confirm this order."}</small>
        <p>Remaining balance <strong>₹{fmt(sheetAmount(selectedLead.measurementSheet || {}) - Number(tokenAmount), 2)}</strong></p>
        {error && <div className="alert error">{error}</div>}
        <div className="customer-modal-actions"><button className="btn primary" disabled={busy}>{busy ? "Saving..." : "Confirm Order"}</button><button type="button" className="btn outline" onClick={() => setSelectedLead(null)} disabled={busy}>Cancel</button></div>
      </form>
    </div>}
  </>;
}

function Orders() {
  const { state } = useLocation();
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState("");
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [savingPayment, setSavingPayment] = useState(false);
  async function load() {
    try {
      const { data } = await api.get("/orders");
      setOrders(data.orders);
      if (state?.unverifiedSheetId && !data.orders.some(order => order.measurementSheet === state.unverifiedSheetId)) {
        setError("Measurement saved, but the order could not be confirmed. Do not submit the measurement again. Retry confirmation from Leads.");
      }
    }
    catch (e) { setError(e.response?.data?.message || "Could not load orders."); }
  }
  useEffect(() => { load(); }, []);
  async function collectPayment(e) {
    e.preventDefault(); setError(""); setSavingPayment(true);
    try {
      const { data } = await api.post(`/orders/${selectedOrder._id}/payments`, { amount: Number(paymentAmount), method: paymentMethod });
      setOrders(current => current.map(order => order._id === data.order._id ? data.order : order));
      setSelectedOrder(null); setPaymentAmount(""); setPaymentMethod("cash");
    } catch (e) { setError(e.response?.data?.message || "Could not record payment."); }
    finally { setSavingPayment(false); }
  }
  return <>
    <PageTitle icon={ClipboardList} title="Orders"/>
    <section className="panel">
      <div className="toolbar"><div><h2>Confirmed Orders</h2><small>{orders.length} orders</small></div></div>
      {error && <div className="alert error">{error}</div>}
      {!orders.length ? <Empty text="No confirmed orders yet. Confirm a customer from the Leads page."/> : 
        <SalesTable kind="orders" records={orders} setRecords={setOrders} estimate={sheetAmount}
          onAction={item => { setSelectedOrder(item); setPaymentAmount(""); setPaymentMethod("cash"); setError(""); }}/> }
    </section>
    {selectedOrder && <div className="customer-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !savingPayment) setSelectedOrder(null); }}>
      <form className="customer-modal" onSubmit={collectPayment}>
        <h2>Collect Customer Payment</h2>
        <p className="muted">{selectedOrder.customer?.name} · Balance due: <strong>₹{fmt(selectedOrder.balanceAmount, 2)}</strong></p>
        <label className="token-label">Amount Collected (₹)<input type="number" min="0.01" max={selectedOrder.balanceAmount} step="0.01" value={paymentAmount} onChange={e => setPaymentAmount(e.target.value)} placeholder="Enter amount collected" required/></label>
        <label className="token-label">Payment Method<select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank-transfer">Bank transfer</option><option value="card">Card</option></select></label>
        <small className="muted">This payment will be recorded under the logged-in sales person.</small>
        {error && <div className="alert error">{error}</div>}
        <div className="customer-modal-actions"><button className="btn primary" disabled={savingPayment}>{savingPayment ? "Saving..." : "Save Payment"}</button><button type="button" className="btn outline" onClick={() => setSelectedOrder(null)} disabled={savingPayment}>Cancel</button></div>
      </form>
    </div>}
  </>;
}

function CustomerDetails() {
  const { id } = useParams();
  const { state } = useLocation();
  const [history, setHistory] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setHistory(null);
    setError("");
    Promise.all(["customers", "measurements", "leads", "orders"].map(path => api.get("/" + path)))
      .then(([customers, measurements, leads, orders]) => {
        if (!active) return;
        // A customer removed from My Customers can still have active sales.
        const customer = customers.data.customers.find(c => c._id === id)
          || orders.data.orders.find(row => row.customer?._id === id)?.customer
          || leads.data.leads.find(row => row.customer?._id === id)?.customer;
        if (!customer) return setError("Customer not found.");
        const key = customerKey({ customer });
        const matches = row => row.customer?._id === id || customerKey(row) === key;
        const visits = customers.data.customers.filter(c => matches({ customer: c }));
        if (!visits.some(c => c._id === id)) visits.push(customer);
        setHistory({
          customer,
          visits,
          sheets: measurements.data.sheets.filter(matches),
          leads: leads.data.leads.filter(matches),
          orders: orders.data.orders.filter(matches)
        });
      }).catch(() => { if (active) setError("Could not load customer details. Please refresh to retry."); });
    return () => { active = false; };
  }, [id]);
  const [destination, label] = state?.from === "orders" ? ["/orders", "Confirmed Orders"]
    : state?.from === "leads" ? ["/leads", "Customer Leads"] : ["/customers", "Customer List"];
  const back = <Link className="btn outline customer-back" to={destination} title={`Back to ${label}`} aria-label={`Back to ${label}`}><ArrowLeft size={20} aria-hidden="true"/></Link>;
  if (error) return <>{back}<div className="alert error">{error}</div></>;
  if (!history) return <div className="panel">Loading customer details…</div>;
  const { customer, visits, leads, orders } = history;
  const sheets = activeMeasurements(history.sheets, leads, orders);
  const total = field => orders.reduce((sum, order) => sum + Math.round(order[field] * 100), 0) / 100;
  const balance = total("balanceAmount");
  const leadBySheet = new Map(leads.map(lead => [lead.measurementSheet?._id, lead]));
  const orderBySheet = new Map(orders.map(order => [order.measurementSheet, order]));
  const sheetIds = new Set(sheets.map(sheet => sheet._id));
  return <div className="customer-details">
    <PageTitle icon={Users} title="Customer Details">{back}</PageTitle>
    <section className="panel detail-panel">
      <div className="detail-top">
        <div><span className="eyebrow">CUSTOMER</span><h2>{customer.name}</h2><p>{customer.phone} · {customer.address}</p></div>
        <button className="btn outline" onClick={() => window.print()}><ArrowDownToLine size={17}/> Print</button>
      </div>
      {visits.map(visit => <div className="detail-meta" key={visit._id}>
        <span>Visit: {dateOnly(visit.visitDate)}</span>{visit.createdAt && <span>Registered: {dateOnly(visit.createdAt)}</span>}
        {visits.length > 1 && <span>{visit.address}</span>}<LocationLink location={visit.location}/>{visit.remarks && <span>Remarks: {visit.remarks}</span>}
      </div>)}
      <div className="customer-summary">
        <span>Measurements <b>{sheets.length}</b></span>
        <span>Pending leads <b>{leads.filter(l => l.status === "pending").length}</b></span>
        <span>Confirmed orders <b>{orders.length}</b></span>
        <span>Order total <b>₹{fmt(total("totalAmount"), 2)}</b></span>
        <span>Paid on orders <b>₹{fmt(total("totalAmount") - balance, 2)}</b></span>
        <span>Balance due <b className="red-text">₹{fmt(balance, 2)}</b></span>
      </div>
    </section>
    {!sheets.length && <section className="panel">No measurements linked to pending leads or confirmed orders.</section>}
    {sheets.map(sheet => <section key={sheet._id} className="panel detail-panel">
      <div className="measurement-heading">
        <h2>Measurement Details</h2>
        {!editingId && <div className="sales-actions">
          <button type="button" className="btn small outline row-icon edit-customer" title="Edit measurement"
            aria-label={"Edit measurement " + sheet._id.slice(-6)} onClick={() => setEditingId(sheet._id)}>
            <Pencil size={16} aria-hidden="true"/>
          </button>
          <DeleteButton label="measurement" name={customer.name + " #" + sheet._id.slice(-6)} onDelete={async () => {
            await api.delete("/measurements/" + sheet._id + "/archive");
            setHistory(current => ({ ...current, sheets: current.sheets.filter(row => row._id !== sheet._id) }));
          }}>
            Remove measurement <strong>#{sheet._id.slice(-6).toUpperCase()}</strong> for <strong>{customer.name}</strong> from Customer Details?
            The linked lead, order and payments will be kept.
          </DeleteButton>
        </div>}
      </div>
      <div className="detail-meta"><span>Submitted: {dateOnly(sheet.createdAt)}</span><span>{sheet.customer.address}</span>
        <span>#{sheet._id.slice(-6).toUpperCase()}</span></div>
      {editingId === sheet._id ? <MeasurementEditor sheet={sheet} order={orderBySheet.get(sheet._id)}
        cancel={() => setEditingId(null)} onSaved={updated => {
          setHistory(current => ({ ...current, sheets: current.sheets.map(row => row._id === sheet._id
            ? { ...updated, customer: row.customer } : row) }));
          setEditingId(null);
        }}/> : <WindowDetails sheet={sheet}/>}
      <CustomerSale lead={leadBySheet.get(sheet._id)} order={orderBySheet.get(sheet._id)}/>
    </section>)}
    {orders.filter(order => !sheetIds.has(order.measurementSheet)).map(order =>
      <section className="panel" key={order._id}><CustomerSale order={order}/></section>)}
    {leads.filter(lead => lead.status === "pending" && !sheetIds.has(lead.measurementSheet?._id)).map(lead =>
      <section className="panel" key={lead._id}><CustomerSale lead={lead}/></section>)}
  </div>;
}

function MeasurementEditor({ sheet, order, cancel, onSaved }) {
  const [windows, setWindows] = useState(sheet.windows);
  const [notes, setNotes] = useState(sheet.notes || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const rate = sheet.ratePerSqFt ?? PRICE_PER_SQ_FT;
  const area = windows.reduce((sum, w) => sum + toMeters(w.widthInches) * toMeters(w.heightInches) * Number(w.quantity || 1), 0);
  const version = sheet.pricingVersion ?? "legacy";
  const estimate = rate ? Math.round(toSquareFeet(area) * rate * 100) / 100 : totalCost(windows, version);
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await api.put("/measurements/" + sheet._id, { windows, notes });
      onSaved(data.sheet);
    } catch (e) {
      setError(e.response?.data?.message || "Could not update measurement. Please try again.");
      setBusy(false);
    }
  }
  return <form className="measurement-form measurement-editor" onSubmit={save}>
    <fieldset disabled={busy}>
      <WindowFields windows={windows} setWindows={setWindows} rate={rate} version={version} editing/>
      <label className="notes-label">Notes<textarea maxLength={1000} rows={2} value={notes} onChange={e => setNotes(e.target.value)}/></label>
      <div className="detail-total">
        <div>Updated estimate <strong>{estimate === null ? "—" : "₹" + fmt(estimate, 2)}</strong></div>
        {order && <p>Confirmed order price stays at ₹{fmt(order.totalAmount, 2)}. Payments and balance will stay unchanged.</p>}
      </div>
      {error && <div className="alert error" role="alert">{error}</div>}
      <div className="form-actions">
        <button className="btn outline" type="button" onClick={cancel}>Cancel</button>
        <button className="btn primary">{busy ? "Saving..." : "Save Changes"}</button>
      </div>
    </fieldset>
  </form>;
}

function CustomerSale({ lead, order }) {
  if (!lead && !order) return null;
  const payment = order || lead;
  return <div className="customer-sale">
    {lead && <p>Lead · {dateOnly(lead.createdAt)} · <b>{lead.status === "converted" ? "Converted" : "Pending"}</b></p>}
    {order && <p>Order #{order._id.slice(-6).toUpperCase()} · {dateOnly(order.createdAt)} · <span className={"status-pill " + order.paymentStatus}>{order.paymentStatus}</span></p>}
    <p>Token received <b>₹{fmt(payment.tokenAmount, 2)}</b> {payment.tokenPaidAt && dateOnly(payment.tokenPaidAt)} {payment.tokenCollectedBy?.fullName}</p>
    {order?.payments?.map(p => <p key={p._id}>Payment <b>₹{fmt(p.amount, 2)}</b> · {p.method} · {dateOnly(p.paidAt)} {p.collectedBy?.fullName}</p>)}
    {order && <p>Order total <b>₹{fmt(order.totalAmount, 2)}</b> · Balance due <b>₹{fmt(order.balanceAmount, 2)}</b></p>}
  </div>;
}

function MeasurementDetail() {
  const { id } = useParams();
  const [sheet, setSheet] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { api.get(`/measurements/${id}`).then(r => setSheet(r.data.sheet)).catch(e => setError(e.response?.data?.message || "Could not load sheet.")); }, [id]);
  if (error) return <div className="alert error">{error}</div>;
  if (!sheet) return <div className="panel">Loading measurement sheet...</div>;
  return <>
    <PageTitle icon={Ruler} title="Measurement Details"/>
    <section className="panel detail-panel">
      <div className="detail-top"><div><span className="eyebrow">CUSTOMER</span><h2>{sheet.customer.name}</h2><p>{sheet.customer.phone} · {sheet.customer.address}</p><LocationLink location={sheet.customer.location}/></div><button className="btn outline" onClick={() => window.print()}><ArrowDownToLine size={17}/> Print</button></div>
      <div className="detail-meta"><span>Visit: {dateOnly(sheet.customer.visitDate)}</span><span>Submitted: {dateOnly(sheet.createdAt)}</span></div>
      <WindowDetails sheet={sheet}/>
    </section>
  </>;
}

function WindowDetails({ sheet }) {
  return <>
      <ScrollableTable><table><thead><tr><th>Window</th><th>Width (in)</th><th>Height (in)</th><th>Width (m)</th><th>Height (m)</th><th>Qty</th><th>Area (m²)</th></tr></thead><tbody>
        {sheet.windows.map((w,i) => { const areaSqM = toMeters(w.widthInches) * toMeters(w.heightInches) * w.quantity; return <tr key={w._id}><td>{w.label || `Window ${i+1}`}{[w.boxType, w.doorType].filter(Boolean).map(value => <div key={value} className="muted">{value}</div>)}</td><td>{w.widthInches}</td><td>{w.heightInches}</td><td>{fmt(toMeters(w.widthInches))}</td><td>{fmt(toMeters(w.heightInches))}</td><td>{w.quantity}</td><td>{fmt(areaSqM)} m²<br/>{fmt(toSquareFeet(areaSqM))} ft²</td></tr>; })}
      </tbody></table></ScrollableTable>
      <div className="detail-total">Total Area: <strong>{fmt(sheet.totalAreaSqM)} m² / {fmt(toSquareFeet(sheet.totalAreaSqM))} ft²</strong><div>Estimated Total: <strong>₹{fmt(sheetAmount(sheet), 2)}</strong></div>{sheet.ratePerSqFt !== 0 && <small>Rate: ₹{sheet.ratePerSqFt ?? PRICE_PER_SQ_FT} per ft²</small>}</div>
      {sheet.notes && <p className="muted">Notes: {sheet.notes}</p>}
  </>;
}
function Empty({ text }) { return <div className="empty-state"><ClipboardList size={32}/><p>{text}</p></div>; }

export default App;
