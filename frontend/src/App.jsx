import { useEffect, useRef, useState } from "react";
import { quoteWindow, totalCost, meshes, doors, boxes, retiredMesh, MESH_PRICING } from "../../shared/pricing.mjs";
import { areaLabel, money, pricedWindows } from "./measurementDisplay.mjs";
import Pricing, { usePrices } from "./Pricing";
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Activity, ArrowDownToLine, ArrowLeft, CalendarDays, Check, ChevronDown, ClipboardList,
  DoorOpen, Eye, EyeOff, LayoutDashboard, LogOut, Menu, Pencil, Plus, Ruler, Search, Trash2, UserRound, Users, X
} from "lucide-react";
import api from "./api";
import { SavedImage, useMeasurementImage } from "./MeasurementImage";
import InstallApp from "./InstallApp";
import petersonLogo from "./peterson.png";
import UserRoles, { roleName } from "./UserRoles";
import { IndianRupee, ShieldCheck } from "lucide-react";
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
  const [registrationOpen, setRegistrationOpen] = useState(false);
  useEffect(() => {
    api.get("/auth/registration").then(({ data }) => setRegistrationOpen(data.open === true)).catch(() => {});
  }, []);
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
      <img className="portal-logo" src={petersonLogo} alt="Peterson Hardwares"/>
      <p>Sales Person Portal</p>
      <div className="brand-caption">Measure accurately. Serve confidently.</div>
    </section>
    <section className="auth-card">
      <div className="eyebrow">PETERSON MOSQUITO NETS</div>
      {import.meta.env.DEV && location.origin === "http://192.168.29.27:5173" &&
        <p className="alert error">This connection is unencrypted. <a href="https://192.168.29.27:5443/login">Open the HTTPS login</a> on a device that trusts the portal certificate.</p>}
      <h1>{mode === "login" ? "Welcome back" : "Create your account"}</h1>
      <p className="muted">{mode === "login" ? "Sign in to manage your customer visits and measurements." : "Register as a sales person to get started."}</p>
      <form onSubmit={submit} className="form-stack">
        {mode === "register" && <>
          <label>Full Name<input name="fullName" value={form.fullName} onChange={update} placeholder="Enter your full name" required maxLength="80"/></label>
          <label>Phone Number<input name="phone" value={form.phone} onChange={update} placeholder="Enter phone number" required maxLength="20"/></label>
        </>}
        <label>Email ID<input name="userId" value={form.userId} onChange={update} placeholder="Enter your email ID" autoComplete="username" required minLength="3" maxLength="254"/></label>
        <label>Password<div className="password-input-wrap"><input type={showPassword ? "text" : "password"} name="password" value={form.password} onChange={update} placeholder="Enter password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "register" ? 5 : 1} maxLength={mode === "register" ? 20 : undefined}/><button type="button" className="password-toggle" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} title={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={19}/> : <Eye size={19}/>}</button></div></label>
        {mode === "register" && <small className="hint">Email ID: your email address. Password: 5–20 characters.</small>}
        {error && <div className="alert error">{error}</div>}
        <button className="btn primary full" disabled={busy}>{busy ? "Please wait..." : mode === "login" ? "Login" : "Create Account"}</button>
      </form>
      {registrationOpen ? <div className="auth-switch">{mode === "login" ? "New sales person?" : "Already registered?"}
        <button className="link-button" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); setShowPassword(false); }}> {mode === "login" ? "Create account" : "Login"}</button>
      </div> : <p className="muted">Need a login? Contact your Super Admin.</p>}
      <InstallApp/>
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
  const drawer = useRef(null);
  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const opener = document.activeElement;
    const wide = matchMedia("(min-width: 761px)");
    const close = () => setMenuOpen(false);
    const escape = e => { if (e.key === "Escape") close(); };
    drawer.current?.querySelector(".menu-close")?.focus();
    wide.addEventListener("change", close);
    document.addEventListener("keydown", escape);
    return () => {
      wide.removeEventListener("change", close);
      document.removeEventListener("keydown", escape);
      opener?.focus({ preventScroll: true });
    };
  }, [menuOpen]);

  useEffect(() => {
    const token = session?.token;
    if (!token) return;
    let active = true;
    async function refresh() {
      try {
        const { data } = await api.get("/auth/me");
        if (!active || localStorage.getItem("peterson_token") !== token) return;
        localStorage.setItem("peterson_person", JSON.stringify(data.salesPerson));
        setSession({ token, salesPerson: data.salesPerson });
      } catch (error) {
        if (active && error.response?.status === 401 && localStorage.getItem("peterson_token") === token) clearSession();
      }
    }
    refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [session?.token]);

  function saveSession(data) {
    localStorage.setItem("peterson_token", data.token);
    localStorage.setItem("peterson_person", JSON.stringify(data.salesPerson));
    setSession({ token: data.token, salesPerson: data.salesPerson });
  }
  function handleAuth(data) {
    saveSession(data);
    navigate(location.pathname === "/customers" ? "/customers" + location.search : "/");
  }
  function logout() {
    // Send the explicit logout even if the user immediately closes the tab.
    fetch(api.getUri({ url: "/auth/logout" }), {
      method: "POST", keepalive: true, headers: { Authorization: "Bearer " + session.token }
    }).catch(() => {}); // Local sign-out must also work offline.
    clearSession();
  }
  function clearSession() {
    setMenuOpen(false);
    localStorage.removeItem("peterson_token"); localStorage.removeItem("peterson_person");
    setSession(null); navigate("/login");
  }
  if (!session) return <Routes><Route path="*" element={<AuthPage onAuth={handleAuth}/>}/></Routes>;

  const access = session.salesPerson.permissions;
  const admin = session.salesPerson.role === "admin";
  const owner = admin && session.salesPerson.protectedAdmin;
  if (!access) return <main className="panel">Checking access... <button className="btn" onClick={logout}>Sign out</button></main>;
  const primaryPages = [
    { to: "/", label: "Dashboard", icon: LayoutDashboard },
    { to: "/customers", label: "Customers", icon: Users, enabled: access.customers },
    { to: "/leads", label: "Leads", icon: UserRound, enabled: access.leads },
    { to: "/orders", label: "Orders", icon: ClipboardList, enabled: access.orders }
  ].filter(page => page.to === "/" || page.enabled);
  const currentPage = primaryPages.find(({ to }) => location.pathname === to || location.pathname.startsWith(to + "/"));
  function primaryLinks(mobile) {
    return primaryPages.map(page => <NavItem key={page.to} to={page.to}
      icon={<page.icon size={mobile ? 20 : 19}/>} active={page === currentPage}
      label={!mobile && page.to === "/customers" ? "My Customers" : page.label}/>);
  }
  return <div className="app-layout" key={JSON.stringify(access)}>
    <aside id="site-menu" ref={drawer} aria-label="Main menu" className={`sidebar ${menuOpen ? "open" : ""}`}>
      <div className="side-brand">
        <span className="side-emblem"><img src={petersonLogo} alt=""/></span>
        <span>PETERSON</span>
        <button className="icon-button menu-close" aria-label="Close menu" onClick={() => setMenuOpen(false)}><X/></button>
      </div>
      <div className="side-user"><div className="avatar"><UserRound size={18}/></div><div><strong>{session.salesPerson.fullName}</strong><small>{roleName(session.salesPerson.role, session.salesPerson.protectedAdmin)}</small></div></div>
      <nav aria-label="Pages" onClick={() => setMenuOpen(false)}>
        {primaryLinks(false)}
        {admin && <NavItem to="/users" icon={<ShieldCheck size={19}/>} label={session.salesPerson.protectedAdmin ? "User Role Management" : "User Roles"} active={location.pathname === "/users"}/>}
        {owner && <NavItem to="/pricing" icon={<IndianRupee size={19}/>} label="Manage Pricing" active={location.pathname === "/pricing"}/>}
        {access.measurements && <NavItem to="/new-measurement" icon={<Plus size={19}/>} label="New Measurement" active={location.pathname === "/new-measurement"}/>}
      </nav>
      <div className="side-actions">
        <InstallApp/>
        <button className="logout-side" onClick={logout}><LogOut size={18}/> Logout</button>
      </div>
    </aside>
    {menuOpen && <div className="mobile-scrim" onClick={() => setMenuOpen(false)}/>}
    <main className="main-area" inert={menuOpen ? "" : undefined}>
      <header className="topbar">
        <button className="icon-button menu-toggle" aria-label="Open menu" aria-controls="site-menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu/></button>
        <div className="welcome">Welcome, {session.salesPerson.fullName}</div>
        <div className="topbar-right"><span className="server-status"><i/> Server Active</span><ProfileMenu person={session.salesPerson} logout={logout}/></div>
      </header>
      <div className="page-content">
        <Routes>
          {owner && <Route path="/pricing" element={<Pricing/>}/>}
          {admin && <Route path="/users" element={<UserRoles person={session.salesPerson} key={session.salesPerson.id}
            onProfile={({ fullName, userId, phone }, token = session.token) => {
              if (localStorage.getItem("peterson_token") === session.token) {
                saveSession({ token, salesPerson: { ...session.salesPerson, fullName, userId, phone } });
              }
            }}/>}/>}
          <Route path="/" element={<Dashboard person={session.salesPerson}/>}/>
          {access.customers && <Route path="/customers" element={<Customers/>}/>}
          {access.customers && <Route path="/customers/:id" element={<CustomerDetails access={access}/>}/>}
          {access.measurements && <Route path="/new-measurement" element={<NewMeasurement access={access}/>}/>}
          {access.measurements && <Route path="/measurements/:id" element={<MeasurementDetail access={access}/>}/>}
          {access.leads && <Route path="/leads" element={<Leads access={access}/>}/>}
          {access.orders && <Route path="/orders" element={<Orders access={access}/>}/>}
          <Route path="*" element={<Navigate to="/" replace/>}/>
        </Routes>
      </div>
      <footer>Copyright © {new Date().getFullYear()} <b>PETERSON HARDWARES.</b> All rights reserved. Peterson Sales Portal</footer>
      <nav className="mobile-nav" aria-label="Quick links">
        {primaryLinks(true)}
        <button className={currentPage ? "nav-item" : "nav-item active"} aria-controls="site-menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu size={20}/>More</button>
      </nav>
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
        <small>{roleName(person.role, person.protectedAdmin)}</small>
        <div>{person.userId}</div>
        {person.phone && <div>{person.phone}</div>}
        <button type="button" onClick={logout}><LogOut size={15}/> Logout</button>
      </div>
    </div>
  </div>;
}

function NavItem({ to, icon, label, active }) {
  const navigate = useNavigate();
  return <button className={`nav-item ${active ? "active" : ""}`} aria-current={active ? "page" : undefined} onClick={() => navigate(to)}>{icon}<span>{label}</span></button>;
}

function PageTitle({ icon: Icon, title, children }) {
  return <div className="page-title">{children}<div className="title-left"><Icon size={31}/><h1>{title}</h1></div></div>;
}

function Dashboard({ person }) {
  const access = person.permissions;
  const [stats, setStats] = useState({ customers: 0, area: 0 });
  const [error, setError] = useState("");
  useEffect(() => {
    Promise.all([
      access.customers ? api.get("/customers") : { data: { customers: [] } },
      access.measurements ? api.get("/measurements") : { data: { sheets: [] } }
    ]).then(([c, m]) => {
      setStats({ customers: c.data.customers.length, area: m.data.sheets.reduce((s, x) => s + x.totalAreaSqM, 0) });
    }).catch(e => setError(e.response?.data?.message || "Unable to load dashboard."));
  }, []);
  return <>
    <PageTitle icon={LayoutDashboard} title="Sales Dashboard"/>
    <div className="welcome-panel"><div><span className="eyebrow light">{roleName(person.role, person.protectedAdmin).toUpperCase()} WORKSPACE</span><h2>Hello, {person.fullName}</h2><p>Choose an available section from the menu to get started.</p></div><div className="welcome-icon"><Ruler size={44}/></div></div>
    {error && <div className="alert error">{error}</div>}
    <div className="stats-grid">
      {access.customers && <StatCard icon={Users} label="My Customers" value={stats.customers}/>}
      {access.measurements && <StatCard icon={Activity} label="Total Measured Area" value={`${fmt(stats.area, 2)} m² / ${fmt(toSquareFeet(stats.area), 2)} ft²`}/>}
    </div>
    {person.role === "admin" && <Link to="/users" className="stat-card access-link">
      <span className="stat-icon"><ShieldCheck size={22}/></span>
      <span><small>Your role</small><strong>{roleName(person.role, person.protectedAdmin)}</strong></span>
      <span>{person.protectedAdmin ? "Manage users" : "View users"} →</span>
    </Link>}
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

function WindowFields({ photo, windows, setWindows, rate = 0, editing = false, version, ranges }) {
  const hasRanges = !!ranges?.length && version === MESH_PRICING;
  const updateWindow = (index, key, value) => setWindows(old => old.map((w, i) => i === index ? { ...w, [key]: value } : w));
  function addWindow() { setWindows(old => [...old, { label: `Window ${old.length + 1}`, widthInches: "", heightInches: "", quantity: 1 }]); }
  return <>
        <div className="section-heading">{!editing && <span className="step">02</span>}<div><h2>Window Measurements</h2><p>{version === MESH_PRICING ? "Choose a window type and enter dimensions in inches. Matching prices apply automatically." : !rate && version !== "legacy" ? "Blank options use the single door and without box rates." : "Enter dimensions in inches to calculate the cost."}</p></div>
          <div className="window-actions">
            {photo.button}
            <button type="button" className="btn outline add-window" onClick={addWindow}><Plus size={17}/> Add Window</button>
          </div>
        </div>
        {photo.preview}
        <div className="window-list">
          {windows.map((w, i) => {
            const actualSqFt = w.widthInches > 0 && w.heightInches > 0 ? w.widthInches * w.heightInches / 144 : null;
            const { cost, message } = rate
              ? { cost: toSquareFeet(toMeters(w.widthInches) * toMeters(w.heightInches)) * Number(w.quantity) * rate }
              : quoteWindow(w, version);
            const totalText = cost > 0 ? money.format(cost) : message || "—";
            return <div className="window-card" key={i}>
              <div className="window-grid">
                <label>Window Name<input maxLength={60} value={w.label} onChange={e => updateWindow(i, "label", e.target.value)} placeholder={`Window ${i+1}`}/></label>
                <label>Window Type{version === MESH_PRICING && " *"}
                  <select required={version === MESH_PRICING} value={w.meshType || ""} onChange={e => updateWindow(i, "meshType", e.target.value)}>
                    <option value="" disabled={version === MESH_PRICING}>Select mesh</option>
                    {retiredMesh(w.meshType) && <option hidden value={w.meshType}>Saved type</option>}
                    {meshes.map(mesh => <option key={mesh}>{mesh}</option>)}
                  </select>
                </label>
                {["widthInches", "heightInches"].map((name, axis) =>
                  <label key={name}>{axis ? "Height" : "Width"} (Inches) *
                    <input type="number" min="0.01" step="0.01" value={w[name]}
                      onChange={e => updateWindow(i, name, e.target.value)}
                      placeholder={axis ? "e.g. 48" : "e.g. 43"} required/>
                  </label>)}
                <label>Quantity<input type="number" min="1" max="1000" step="1" value={w.quantity} onChange={e => updateWindow(i, "quantity", e.target.value)} required/></label>
              </div>
              <div className="window-options">
                {[["doorType", "Door Type", doors], ["boxType", "Box Type", boxes]].map(([name, label, choices]) =>
                  <label key={name}>{label} (optional)
                    <select value={w[name] || ""} onChange={e => updateWindow(i, name, e.target.value)}>
                      <option value="">Not specified</option>
                      {choices.map(choice => <option key={choice}>{choice}</option>)}
                    </select>
                  </label>)}
              </div>
              {hasRanges && <div className="sales-range">
                <output>Area per window<b>{areaLabel(w.widthInches, w.heightInches)}</b></output>
                <output aria-live="polite">Total price<strong>{totalText}</strong></output>
              </div>}
              <div className="window-result">
                {w.priceCode && <span className="window-area">Price code <b>{w.priceCode}</b></span>}
                {w.fixedSqFt && <span className="window-area">Billable area <b>{w.fixedSqFt} ft² × ₹{fmt(w.rangeRate, 2)}</b></span>}
                {!hasRanges && <span className="window-area" title="Area per window before billing adjustments">Actual ft²
                  <b>{actualSqFt === null ? "—" : actualSqFt < 0.01 ? "<0.01" : fmt(actualSqFt, 2)}</b>
                </span>}
                {!hasRanges && <span className="window-cost" aria-live="polite">Total price <b className={cost > 0 ? "red-text" : "pending-cost"}>{totalText}</b></span>}
                {windows.length > 1 && <button type="button" className="icon-button danger-text" onClick={() => setWindows(old => old.filter((_, idx) => idx !== i))} title="Remove window"><Trash2 size={17}/></button>}
              </div>
            </div>;
          })}
        </div>
  </>;
}

function NewMeasurement({ access }) {
  const photo = useMeasurementImage();
  const navigate = useNavigate();
  const [customer, setCustomer] = useState({ name: "", phone: "", address: "", visitDate: new Date().toISOString().slice(0,10), remarks: "" });
  const [customerChoices, setCustomerChoices] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [tokenAmount, setTokenAmount] = useState("");
  const [draft, setWindows] = useState([{ label: "Window 1", widthInches: "", heightInches: "", quantity: 1 }]);
  const { prices, ranges, status } = usePrices();
  const version = ranges?.length || (prices && Object.keys(prices).length) ? MESH_PRICING : undefined;
  const windows = pricedWindows(draft, prices, ranges);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    api.get(access.customers ? "/customers" : "/measurements/choices").then(({ data }) => setCustomerChoices(data.customers)).catch(e => setError(e.response?.data?.message || "Could not load saved customers."));
  }, []);
  if (status) return status;
  const totalAmount = totalCost(windows, version);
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
        customerId: selectedCustomerId, image: photo.image,
        tokenAmount: Number(tokenAmount),
        windows: windows.map(w => ({ ...w, widthInches: Number(w.widthInches), heightInches: Number(w.heightInches), quantity: Number(w.quantity) }))
      });
      const paid = Number(tokenAmount);
      if (paid === 0) {
        navigate(access.leads ? "/leads" : "/measurements/" + sheetData.sheet._id);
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
          {!customerChoices.length && <p className="span-2 muted">No saved customers yet. {access.customers && <Link to="/customers">Add a customer from My Customers.</Link>}</p>}
        </div>
      </section>
      <section className="panel">
        <WindowFields photo={photo} ranges={ranges} windows={windows} setWindows={setWindows} version={version}/>
      </section>
      {access.leads && access.orders && <section className="panel form-grid">
        <label>Token Amount Received (₹) · Optional
          <input type="number" min="0" max={totalAmount ?? undefined} disabled={totalAmount === null} step="0.01" placeholder="0.00"
            value={tokenAmount} onChange={e => setTokenAmount(e.target.value)}/>
          <small className="muted">Any token above ₹0 confirms the order. Leave blank or enter zero to save a lead.</small>
        </label>
        <label>Remaining Balance (₹)
          <input readOnly value={balance === null ? "—" : balance < 0 ? "Token exceeds the estimated total" : fmt(balance, 2)}/>
        </label>
      </section>}
      <section className="price-summary">
        <div className="price-summary-total"><small>ESTIMATED TOTAL</small><strong>{totalAmount === null ? "—" : "₹" + fmt(totalAmount, 2)}</strong></div>
      </section>
      {error && <div className="alert error">{error}</div>}
      <div className="form-actions"><button type="button" className="btn outline" disabled={busy || photo.pending} onClick={() => { setCustomer({ name: "", phone: "", address: "", visitDate: new Date().toISOString().slice(0,10), remarks: "" }); photo.clear(); setSelectedCustomerId(""); setTokenAmount(""); setWindows([{ label: "Window 1", widthInches: "", heightInches: "", quantity: 1 }]); }}>Clear Form</button><button className="btn primary" disabled={busy || photo.pending}><Check size={18}/>{busy ? "Saving..." : "Submit Measurement Sheet"}</button></div>
    </form>
  </>;
}

function Leads({ access }) {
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
      {!leads.length ? <Empty text={access.measurements ? "No leads yet. Submit a measurement sheet to add a customer lead." : "No leads yet."}/> :
        <SalesTable access={access} kind="leads" records={leads} setRecords={setLeads} estimate={sheetAmount}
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

function Orders({ access }) {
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
      {!orders.length ? <Empty text={access.leads ? "No confirmed orders yet. Confirm a customer from the Leads page." : "No confirmed orders yet."}/> :
        <SalesTable access={access} kind="orders" records={orders} setRecords={setOrders} estimate={sheetAmount}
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

function CustomerDetails({ access }) {
  const { id } = useParams();
  const { state } = useLocation();
  const [history, setHistory] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setHistory(null);
    setError("");
    Promise.all(["customers", "measurements", "leads", "orders"].map(path => access[path] ? api.get("/" + path) : { data: { [path === "measurements" ? "sheets" : path]: [] } }))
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
  const sheets = access.leads && access.orders ? activeMeasurements(history.sheets, leads, orders) : history.sheets;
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
        {access.measurements && <span>Measurements <b>{sheets.length}</b></span>}
        {access.leads && <span>Pending leads <b>{leads.filter(l => l.status === "pending").length}</b></span>}
        {access.orders && <><span>Confirmed orders <b>{orders.length}</b></span>
        <span>Order total <b>₹{fmt(total("totalAmount"), 2)}</b></span>
        <span>Paid on orders <b>₹{fmt(total("totalAmount") - balance, 2)}</b></span>
        <span>Balance due <b className="red-text">₹{fmt(balance, 2)}</b></span></>}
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
  const photo = useMeasurementImage(sheet);
  const [draft, setWindows] = useState(sheet.windows);
  const { prices, ranges, status } = usePrices(sheet.pricingVersion === MESH_PRICING);
  const windows = pricedWindows(draft, prices, ranges, sheet.windows);
  const [notes, setNotes] = useState(sheet.notes || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const rate = sheet.ratePerSqFt ?? PRICE_PER_SQ_FT;
  const area = windows.reduce((sum, w) => sum + toMeters(w.widthInches) * toMeters(w.heightInches) * Number(w.quantity || 1), 0);
  const version = sheet.pricingVersion ?? "legacy";
  if (status) return status;
  const estimate = rate ? Math.round(toSquareFeet(area) * rate * 100) / 100 : totalCost(windows, version);
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (estimate === null) {
        setBusy(false);
        return setError("Select a priced combination for every window.");
      }
      const { data } = await api.put("/measurements/" + sheet._id, { windows, notes, image: photo.image });
      onSaved(data.sheet);
    } catch (e) {
      setError(e.response?.data?.message || "Could not update measurement. Please try again.");
      setBusy(false);
    }
  }
  return <form className="measurement-form measurement-editor" onSubmit={save}>
    <fieldset disabled={busy}>
      <WindowFields photo={photo} ranges={ranges} windows={windows} setWindows={setWindows} rate={rate} version={version} editing/>
      <label className="notes-label">Notes<textarea maxLength={1000} rows={2} value={notes} onChange={e => setNotes(e.target.value)}/></label>
      <div className="detail-total">
        <div>Updated estimate <strong>{estimate === null ? "—" : "₹" + fmt(estimate, 2)}</strong></div>
        {order && <p>Confirmed order price stays at ₹{fmt(order.totalAmount, 2)}. Payments and balance will stay unchanged.</p>}
      </div>
      {error && <div className="alert error" role="alert">{error}</div>}
      <div className="form-actions">
        <button className="btn outline" type="button" onClick={cancel}>Cancel</button>
        <button className="btn primary" disabled={photo.pending}>{busy ? "Saving..." : "Save Changes"}</button>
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

function MeasurementDetail({ access }) {
  const { id } = useParams();
  const [sheet, setSheet] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { api.get(`/measurements/${id}`).then(r => setSheet(r.data.sheet)).catch(e => setError(e.response?.data?.message || "Could not load sheet.")); }, [id]);
  if (error) return <div className="alert error">{error}</div>;
  if (!sheet) return <div className="panel">Loading measurement sheet...</div>;
  return <>
    <PageTitle icon={Ruler} title="Measurement Details"/>
    <section className="panel detail-panel">
      <div className="detail-top"><div><span className="eyebrow">CUSTOMER</span><h2>{sheet.customer.name}</h2>{access.customers && <p>{sheet.customer.phone} · {sheet.customer.address}</p>}<LocationLink location={sheet.customer.location}/></div><button className="btn outline" onClick={() => window.print()}><ArrowDownToLine size={17}/> Print</button></div>
      <div className="detail-meta">{access.customers && <span>Visit: {dateOnly(sheet.customer.visitDate)}</span>}<span>Submitted: {dateOnly(sheet.createdAt)}</span></div>
      <WindowDetails sheet={sheet}/>
    </section>
  </>;
}

function WindowDetails({ sheet }) {
  return <>
      <SavedImage key={sheet._id} sheet={sheet}/>
      <ScrollableTable><table><thead><tr><th>Window</th><th>Width (in)</th><th>Height (in)</th><th>Width (m)</th><th>Height (m)</th><th>Qty</th><th>Area (m²)</th></tr></thead><tbody>
        {sheet.windows.map((w,i) => { const areaSqM = toMeters(w.widthInches) * toMeters(w.heightInches) * w.quantity; return <tr key={w._id}><td>{w.label || `Window ${i+1}`}{[w.meshType, w.boxType, w.doorType, w.priceCode && "Code " + w.priceCode, w.fixedSqFt && w.fixedSqFt + " ft² × ₹" + fmt(w.rangeRate, 2), w.unitPrice && "Total price " + money.format(quoteWindow(w, MESH_PRICING).cost)].filter(Boolean).map(value => <div key={value} className="muted">{value}</div>)}</td><td>{w.widthInches}</td><td>{w.heightInches}</td><td>{fmt(toMeters(w.widthInches))}</td><td>{fmt(toMeters(w.heightInches))}</td><td>{w.quantity}</td><td>{fmt(areaSqM)} m²<br/>{fmt(toSquareFeet(areaSqM))} ft²</td></tr>; })}
      </tbody></table></ScrollableTable>
      <div className="detail-total">Total Area: <strong>{fmt(sheet.totalAreaSqM)} m² / {fmt(toSquareFeet(sheet.totalAreaSqM))} ft²</strong><div>Estimated Total: <strong>₹{fmt(sheetAmount(sheet), 2)}</strong></div>{sheet.ratePerSqFt !== 0 && <small>Rate: ₹{sheet.ratePerSqFt ?? PRICE_PER_SQ_FT} per ft²</small>}</div>
      {sheet.notes && <p className="muted">Notes: {sheet.notes}</p>}
  </>;
}
function Empty({ text }) { return <div className="empty-state"><ClipboardList size={32}/><p>{text}</p></div>; }

export default App;
