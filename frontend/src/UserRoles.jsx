import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, LockKeyhole, Pencil, RefreshCw, Search, ShieldCheck, UserPlus, UserRound, Users, X } from "lucide-react";
import DeleteButton from "./DeleteButton";
import api from "./api";
import "./roles.css";

const modules = { customers: "Customers", leads: "Leads", orders: "Orders", measurements: "Measurements" };
const initialAccess = { active: true, permissions: Object.fromEntries(Object.keys(modules).map(key => [key, true])) };

function AccessFields({ value, change }) {
  const enabled = Object.keys(modules).filter(key => value.permissions[key]).length;
  return <div className="access-fields">
    <label>Active account<input type="checkbox" role="switch" checked={value.active} onChange={e => change({ ...value, active: e.target.checked })}/></label>
    {!value.active && <small>Sign-in will be blocked and existing sessions revoked.</small>}
    <fieldset>
      <legend>Permissions <span aria-live="polite">{enabled} enabled</span></legend>
      <h3>General</h3>
      {Object.entries(modules).map(([key, label]) => <label key={key}>
        {label}
        <input type="checkbox" role="switch" checked={value.permissions[key]} onChange={e => change({
          ...value, permissions: { ...value.permissions, [key]: e.target.checked }
        })}/>
      </label>)}
    </fieldset>
  </div>;
}

export const roleName = (role, protectedAdmin, title) => protectedAdmin ? "Super Admin" : role === "admin" ? "Admin" : title || "Sales Person";

export default function UserRoles({ person, onProfile }) {
  if (person.role !== "admin") return null;
  return <div className="roles">
    <div className="page-title"><div className="title-left"><ShieldCheck size={31}/><h1>{person.protectedAdmin ? "User Role Management" : "User Roles"}</h1></div></div>
    <Directory currentId={person.id} canCreate={person.protectedAdmin} onProfile={onProfile}/>
  </div>;
}

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata"
});
const timeFormat = new Intl.DateTimeFormat("en-IN", {
  hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata"
});

function AccountDate({ label, value }) {
  const date = value && new Date(value);
  return <div className="account-date">
    <small>{label}</small>
    {date && Number.isFinite(date.getTime())
      ? <time dateTime={value}>{dateFormat.format(date)}<small>{timeFormat.format(date).toUpperCase()}</small></time>
      : <span>Not recorded</span>}
  </div>;
}

function Directory({ currentId, canCreate, onProfile }) {
  const [users, setUsers] = useState(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [profile, setProfile] = useState(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api.get(canCreate ? "/users?profiles=1" : "/users", { signal: controller.signal })
      .then(({ data }) => setUsers(data.users))
      .catch(err => {
        if (!controller.signal.aborted) setError(err.response?.data?.message || "Could not load users.");
      });
    return () => controller.abort();
  }, [revision, canCreate]);

  function refresh() {
    setError("");
    setNotice("");
    setUsers(null);
    setRevision(value => value + 1);
  }
  const matches = users?.filter(user => (filter === "all" || user.role === filter) &&
    (user.fullName + " " + user.userId).toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => Number(!!b.protectedAdmin) - Number(!!a.protectedAdmin));
  const tabs = [["all", "All users", Users], ["admin", "Admins", ShieldCheck], ["sales", "Sales staff", UserRound]];

  return <>
    {error && <div className="alert error" role="alert">{error} <button className="link-button" onClick={refresh}>Retry</button></div>}
    {!users && !error && <p role="status">Loading users…</p>}
    {users && <>
      <div className="role-filters">
        {tabs.map(([value, label, Icon]) => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>
          <Icon size={20}/><span>{label}</span><strong>{value === "all" ? users.length : users.filter(u => u.role === value).length}</strong>
        </button>)}
      </div>
      <section className={canCreate ? "panel directory editable" : "panel directory"}>
        <div className="role-tools">
          <div className="directory-title"><h2>User directory</h2><small>All times in IST</small></div>
          {canCreate && <button className="btn primary" onClick={() => setAdding(true)}><UserPlus size={17}/> Add User</button>}
          <div className="role-search"><Search size={17}/><input type="search" aria-label="Search users" placeholder="Search by name or email ID" value={query} onChange={e => setQuery(e.target.value)}/></div>
          <button className="btn" onClick={refresh} aria-label="Refresh users"><RefreshCw size={17}/></button>
        </div>
        {notice && <p className="role-notice" role="status">{notice}</p>}
        {!matches.length && <p>No matching users. <button className="link-button" onClick={() => {setQuery(""); setFilter("all");}}>Clear filters</button></p>}
        {!!matches.length && <div className="directory-head" aria-hidden="true">
          <span>User</span><span>Role</span><span>Status</span><span>Account created</span><span>Last login</span><span>Last logout</span>
          {canCreate && <span>Actions</span>}
        </div>}
        {matches.map(user => <div key={user._id} className="role-entry">
          <div className="role-person">
            <span className="stat-icon">{user.fullName.trim().split(/\s+/).slice(0,2).map(word => word[0]).join("").toUpperCase()}</span>
            <div><strong>{user.fullName}{user._id === currentId && " (you)"}</strong><small>{user.userId}</small></div>
          </div>
          <span className={"role-tag " + user.role}>{roleName(user.role, user.protectedAdmin, user.roleTitle)}</span>
          <span className={"account-status " + (user.active ? "enabled" : "disabled")}>{user.active ? "Active" : "Inactive"}</span>
          <AccountDate label="Account created" value={user.createdAt}/>
          <AccountDate label="Last login" value={user.lastLoginAt}/>
          <AccountDate label="Last logout" value={user.lastLogoutAt}/>
          {canCreate && <div className="access-actions">
            {(!user.protectedAdmin || user._id === currentId) &&
              <button className="btn outline" aria-label={"Edit " + user.userId} onClick={() => setProfile(user)}><Pencil size={14}/> Edit</button>}
            {user.protectedAdmin ? <small><LockKeyhole size={14}/> Protected</small> :
              user._id !== currentId && <DeleteButton showText label="user" name={user.userId} onDelete={async () => {
                await api.delete("/users/" + user._id);
                setUsers(list => list.filter(item => item._id !== user._id));
                setNotice("Deleted " + user.userId + ". Sales records were kept.");
              }}>
                Delete <strong>{user.fullName} ({user.userId})</strong>? This signs them out and removes their login.
                Sales records will be kept, and the email ID can be used again.
              </DeleteButton>}
          </div>}
        </div>)}
        <small>Sales records are private to each account.</small>
      </section>
    </>}
    {profile && canCreate && <UserForm profile={profile} close={() => setProfile(null)} saved={(updated, token) => {
      setUsers(list => list.map(user => user._id === updated._id ? updated : user));
      if (updated._id === currentId) onProfile(updated, token);
      if (filter !== "all" && filter !== updated.role) setFilter("all");
      setQuery("");
      setProfile(null);
      setNotice("Updated " + updated.fullName + ". Email ID: " + updated.userId);
    }}/>}
    {adding && <UserForm close={() => setAdding(false)} saved={user => {
      setUsers(list => [user, ...list]);
      setFilter("all");
      setQuery("");
      setNotice("Login created for " + user.userId + (user.active ? ". They can now sign in." : ". Account is inactive."));
      setAdding(false);
    }}/>}
  </>;
}

function UserForm({ profile, close, saved }) {
  const profileId = profile?._id;
  const [access, setAccess] = useState(profile ? { active: profile.active, permissions: profile.permissions } : initialAccess);
  const dialog = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [savedPassword, setSavedPassword] = useState("");
  const [passwordStatus, setPasswordStatus] = useState("Loading…");
  useEffect(() => {
    if (!profileId) return;
    let cancelled = false;
    api.get("/users/" + profileId + "/profile").then(({ data }) => {
      if (cancelled) return;
      setSavedPassword(data.password || "");
      setPasswordStatus(data.password ? "" : "Not viewable until the next sign-in or password change");
    }).catch(() => {
      if (!cancelled) setPasswordStatus("Unable to load password");
    });
    return () => { cancelled = true; };
  }, [profileId]);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  async function submit(event) {
    event.preventDefault();
    const { confirmPassword, ...account } = Object.fromEntries(new FormData(event.currentTarget));
    if (!profile?.protectedAdmin) {
      // "Admin" grants admin access; any other title has Sales Person access.
      const title = account.role.trim().replace(/\s+/g, " ");
      const lower = title.toLowerCase();
      account.role = lower === "admin" ? "admin" : "sales";
      account.roleTitle = ["admin", "sales", "sales person", "salesperson"].includes(lower) ? "" : title;
    }
    if ((!profileId || account.password || confirmPassword) && account.password !== confirmPassword) {
      return setError("Passwords do not match.");
    }
    if (profile?.protectedAdmin && account.password && !account.currentPassword) {
      return setError("Enter your current password.");
    }
    if (profileId && !account.password) {
      delete account.password;
      delete account.currentPassword;
    }
    setBusy(true);
    setError("");
    try {
      if (profile && !profile.protectedAdmin &&
          (access.active !== profile.active || access.permissions !== profile.permissions)) {
        account.access = access;
      }
      const { data } = profileId
        ? await api.patch("/users/" + profileId + "/profile", account)
        : await api.post("/users", { ...account, ...access });
      saved(data.user, data.token);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to save user. Refresh the directory before retrying.");
      setBusy(false);
    }
  }
  return <dialog ref={dialog} aria-labelledby="add-user" onCancel={e => {e.preventDefault(); if (!busy) close();}}>
    <div className="role-tools"><h2 id="add-user">{profileId ? "Edit User" : "Add User"}</h2>
      <button className="btn" aria-label="Close" onClick={close} disabled={busy}><X size={18}/></button>
    </div>
    <form className="form-stack create-user" onSubmit={submit} autoComplete={profile?.protectedAdmin ? "on" : "off"}>
      <label>Full name<input name="fullName" defaultValue={profile?.fullName} required maxLength={80}/></label>
      <label>Phone number<input type="tel" name="phone" defaultValue={profile?.phone} required={!profile?.protectedAdmin} maxLength={20}/></label>
      <label>Email ID<input type={profile?.protectedAdmin ? "text" : "email"} name="userId" defaultValue={profile?.userId} required maxLength={254} autoCapitalize="none" autoComplete={profile?.protectedAdmin ? "username" : "off"}/></label>
      {profile?.protectedAdmin ? <label>Role<input value="Super Admin" readOnly/></label> :
      <label>Role
        <input type="text" name="role" defaultValue={profile ? roleName(profile.role, false, profile.roleTitle) : ""}
          placeholder="Type any role" required maxLength={40} autoComplete="off"/>
        <small>Only "Admin" gets admin access. Other roles have Sales Person access.</small>
      </label>}
      {!profile?.protectedAdmin && <AccessFields value={access} change={setAccess}/>}
      {profileId &&
        <label>Current password<div className="password-input-wrap">
          <input key={savedPassword} type={showCurrent ? "text" : "password"} defaultValue={savedPassword}
            name={profile.protectedAdmin ? "currentPassword" : undefined} readOnly={!profile.protectedAdmin}
            autoComplete={profile.protectedAdmin ? "current-password" : "off"} placeholder={passwordStatus} autoCapitalize="none" spellCheck={false}/>
          <button type="button" className="password-toggle" onClick={() => setShowCurrent(value => !value)} aria-label={showCurrent ? "Hide current password" : "Show current password"} aria-pressed={showCurrent}>{showCurrent ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
        </div></label>
      }
      <label>{profileId ? "New password (optional)" : "Password"}<div className="password-input-wrap">
        <input type={showPassword ? "text" : "password"} name="password" required={!profileId} minLength={5} maxLength={20} autoComplete="new-password" placeholder={profileId ? undefined : "5–20 characters"}/>
        <button type="button" className="password-toggle" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} title={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
      </div></label>
      <label>{profileId ? "Confirm new password" : "Confirm password"}<div className="password-input-wrap">
        <input type={showConfirmPassword ? "text" : "password"} name="confirmPassword" required={!profileId} minLength={5} maxLength={20} autoComplete="new-password"/>
        <button type="button" className="password-toggle" onClick={() => setShowConfirmPassword(value => !value)} aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"} aria-pressed={showConfirmPassword} title={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}>{showConfirmPassword ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
      </div></label>
      {error && <div role="alert" className="alert error">{error}</div>}
      <div className="role-actions">
        <button className="btn" type="button" disabled={busy} onClick={close}>Cancel</button>
        <button className="btn primary" disabled={busy}>{busy ? "Saving…" : profileId ? "Save changes" : "Create Login"}</button>
      </div>
    </form>
  </dialog>;
}
