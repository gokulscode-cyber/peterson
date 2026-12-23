import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./styles.css";

async function start() {
  // Upgrade before any form is opened. Never copy session tokens or drafts between origins.
  if (import.meta.env.DEV && location.origin === "http://192.168.29.27:5173") {
    const secure = new URL("https://192.168.29.27:5443");
    try {
      await fetch(new URL("/index.html", secure), {
        mode: "no-cors", credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(2500)
      });
      secure.pathname = location.pathname;
      secure.search = location.search;
      secure.hash = location.hash;
      location.replace(secure.href);
      return;
    } catch {
      // Keep manual entry available if the phone does not trust the local certificate.
    }
  }
  ReactDOM.createRoot(document.getElementById("root")).render(
    <React.StrictMode><BrowserRouter><App /></BrowserRouter></React.StrictMode>
  );
}

start();
