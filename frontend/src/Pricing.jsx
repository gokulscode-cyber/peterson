import { useEffect, useState } from "react";
import { IndianRupee } from "lucide-react";
import api from "./api";
import { activePrices } from "../../shared/pricing.mjs";
import "./pricing.css";
import RangePricing from "./RangePricing";

export function usePrices(enabled = true) {
  const [prices, setPrices] = useState(null);
  const [ranges, setRanges] = useState(null);
  const [supportsAreaRanges, setSupportsAreaRanges] = useState(false);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    api.get("/pricing").then(({ data }) => {
      if (active) {
        setSupportsAreaRanges(data.supportsAreaRanges === true);
        setRanges(data.ranges ?? null);
        setPrices(activePrices(data.prices));
      }
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [enabled, revision]);
  const status = failed ? <p role="alert">Could not load prices. <button type="button" className="link-button" onClick={() => {
    setFailed(false);
    setRevision(n => n + 1);
  }}>Retry</button></p> : enabled && !prices ? <p role="status">Loading prices…</p> : null;
  return { prices, ranges, setRanges, status, supportsAreaRanges };
}

export default function Pricing() {
  const { prices, ranges, setRanges, status, supportsAreaRanges } = usePrices();
  return <div className="pricing">
    <div className="page-title"><div className="title-left"><IndianRupee size={30}/><h1>Manage Pricing</h1></div></div>
    {status}
    {prices && <RangePricing ranges={ranges} setRanges={setRanges}
      hasPrices={Object.keys(prices).length > 0} supportsAreaRanges={supportsAreaRanges}/>}
  </div>;
}
