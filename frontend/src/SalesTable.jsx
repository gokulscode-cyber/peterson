import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Eye, Trash2, X } from "lucide-react";
import api from "./api";
import DeleteButton from "./DeleteButton";
import EditCustomerButton from "./EditCustomerButton";
import ScrollableTable from "./ScrollableTable";
import { groupCustomers } from "./customerGroups.mjs";

const date = value => value ? new Date(value).toLocaleDateString("en-IN") : "—";
const money = value => "₹" + Number(value || 0).toFixed(2);
const sum = (items, get) => items.reduce((total, item) => total + (get(item) || 0), 0);
const otherPaid = order => sum(order.payments || [], p => p.amount);
const reference = item => "#" + item._id.slice(-6).toUpperCase();

function RecordAction({ kind, item, onAction }) {
  if (kind === "orders" ? item.balanceAmount <= 0 : item.status !== "pending") return null;
  return <button className="btn small primary" onClick={() => onAction(item)}>
    {kind === "orders" ? "Collect Payment" : "Confirm & Order"}
  </button>;
}

export default function SalesTable({ access, kind, records, setRecords, onAction, estimate }) {
  const orders = kind === "orders";
  const groups = useMemo(() => groupCustomers(records), [records]);
  const [selection, setSelection] = useState(null);
  const selected = groups.get(selection?.key);
  function deleteButton(item) {
    const label = orders ? "order" : "lead";
    const name = item.customer?.name || "this customer";
    const amount = orders ? item.totalAmount : estimate(item.measurementSheet || {});
    return <DeleteButton label={label} name={name} onDelete={async () => {
      await api.delete(`/${kind}/${item._id}`);
      setRecords(current => current.filter(row => row._id !== item._id));
      setSelection(null);
    }}>
      Remove {label} <strong>{reference(item)}</strong> for <strong>{name}</strong> ({money(amount)}, {date(item.createdAt)})?
      Measurements and payment records will be kept.
    </DeleteButton>;
  }
  function act(item) {
    setSelection(null);
    onAction(item);
  }
  return <>
    <ScrollableTable><table>
      <thead><tr><th>Customer</th><th>Phone</th>
        {orders ? <><th>Order Total</th><th>Token Paid</th><th>Other Payments</th><th>Balance Due</th></> :
          <><th>Area</th><th>Estimated Amount</th></>}
        <th>Status</th><th>Latest Date</th><th>Actions</th>
      </tr></thead>
      <tbody>{Array.from(groups, ([key, items]) => {
        const first = items[0];
        const pending = items.filter(item => item.status === "pending").length;
        const due = sum(items, item => item.balanceAmount);
        const area = sum(items, item => item.measurementSheet?.totalAreaSqM);
        const status = orders ? (items.length === 1 ? first.paymentStatus : due ? "Balance due" : "Paid")
          : pending ? (items.length > 1 ? pending + " pending" : "Pending") : "Order created";
        const open = (deleting = false) => { setSelection({ key, deleting }); };
        return <tr key={key}>
          <td><b>{first.customer?.name || "Customer"}</b>{items.length > 1 && <div className="muted">{items.length} {kind}</div>}</td>
          <td>{first.customer?.phone || "—"}</td>
          {orders ? <>
            <td>{money(sum(items, item => item.totalAmount))}</td><td>{money(sum(items, item => item.tokenAmount))}</td>
            <td>{money(sum(items, otherPaid))}</td><td>{money(due)}</td>
          </> : <>
            <td>{area.toFixed(3)} m² / {(area * 10.7639104167).toFixed(3)} ft²</td>
            <td>{money(sum(items, item => estimate(item.measurementSheet || {})))}</td>
          </>}
          <td><span className={"status-pill " + (orders ? (due ? first.paymentStatus === "token-paid" ? "token-paid" : "part-paid" : "paid") : pending ? "pending" : "converted")}>{status}</span></td>
          <td>{date(first.createdAt)}</td>
          <td><div className="sales-actions">
            {access.customers && first.customer?._id && <Link className="btn small outline" to={"/customers/" + first.customer._id} state={{ from: kind }}>
              <Eye size={15}/> View Details
            </Link>}
            {access.orders && (items.length === 1 ? <RecordAction kind={kind} item={first} onAction={act}/> :
              (orders ? due > 0 : pending > 0) && <button className="btn small primary" onClick={() => open()}>
                {orders ? "Collect Payment" : "Confirm & Order"}
              </button>)}
            {access.customers && <EditCustomerButton customers={items.map(item => item.customer)} onSaved={updated => {
              setRecords(current => current.map(row => row.customer?._id === updated._id ? { ...row, customer: updated } : row));
            }}/> }
            {items.length === 1 ? deleteButton(first) : <button type="button" className="btn small outline danger-text row-icon"
              title={orders ? "Delete order" : "Delete lead"} aria-label={`Delete ${orders ? "order" : "lead"} for ${first.customer?.name || "customer"}`}
              onClick={() => open(true)}><Trash2 size={16} aria-hidden="true"/></button>}
          </div></td>
        </tr>;
      })}</tbody>
    </table></ScrollableTable>
    {selected && <RecordPicker kind={kind} items={selected} deleting={selection.deleting} estimate={estimate}
      close={() => setSelection(null)} deleteButton={deleteButton} act={act}/>}
  </>;
}

function RecordPicker({ kind, items, deleting, estimate, close, deleteButton, act }) {
  const dialog = useRef(null);
  const orders = kind === "orders";
  const customer = items[0].customer;
  const choices = deleting ? items : items.filter(item => orders ? item.balanceAmount > 0 : item.status === "pending");
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog className="customer-modal sales-history" ref={dialog} aria-labelledby="history-title" onCancel={close}>
    <header><div><h2 id="history-title">{customer?.name || "Customer"}</h2>{customer?.phone}</div>
      <button className="icon-button" aria-label="Close" onClick={close}><X size={22}/></button></header>
    <p>Choose one {orders ? "order" : "lead"} to {deleting ? "delete" : orders ? "collect payment for" : "confirm"}.</p>
    <section>
      {choices.map(item => {
        const sheet = item.measurementSheet;
        return <article key={item._id}>
          <b>{reference(item)} · {date(item.createdAt)} · {orders ? item.paymentStatus : item.status}</b>
          <p>{item.customer?.address}</p>
          <p>{orders ? "Total " + money(item.totalAmount) : "Estimate " + money(estimate(sheet || {}))}
            {orders && <> · Paid {money(item.tokenAmount + otherPaid(item))} · Balance <b>{money(item.balanceAmount)}</b></>}</p>
          {item.tokenAmount > 0 && <p>Token {money(item.tokenAmount)} · {date(item.tokenPaidAt)} {item.tokenCollectedBy?.fullName}</p>}
          {item.payments?.map(p => <p key={p._id}>{money(p.amount)} · {p.method} · {date(p.paidAt)} {p.collectedBy?.fullName}</p>)}
          <div className="sales-actions">
            {deleting ? deleteButton(item) : <RecordAction kind={kind} item={item} onAction={act}/>}
          </div>
        </article>;
      })}
    </section>
  </dialog>;
}
