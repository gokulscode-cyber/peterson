import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";

// Keep the browser's single-use prompt across login and logout.
let promptEvent;
let installed = false;
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  promptEvent = event;
});
window.addEventListener("appinstalled", () => {
  installed = true;
  promptEvent = null;
});

export default function InstallApp() {
  const help = useRef(null);
  const [hidden, setHidden] = useState(() => installed || navigator.standalone ||
    matchMedia("(display-mode: standalone)").matches);
  useEffect(() => {
    const hide = () => setHidden(true);
    window.addEventListener("appinstalled", hide);
    return () => window.removeEventListener("appinstalled", hide);
  }, []);
  if (hidden) return null;

  async function install() {
    const event = promptEvent;
    promptEvent = null;
    if (event) {
      try {
        await event.prompt();
        return;
      } catch {
        // Fall back to the browser's menu if the prompt expired.
      }
    }
    help.current?.showModal();
  }
  return <>
    <button type="button" className="btn install-app" onClick={install}><Download size={18}/> Install App</button>
    <dialog ref={help} className="install-help" aria-label="Install Peterson">
      <h2>Install Peterson</h2>
      {!window.isSecureContext && <p className="alert error">Open the portal using its trusted HTTPS address first.</p>}
      <p><b>Android</b><br/>Open Chrome’s ⋮ menu and choose Add to Home screen, then Install.</p>
      <p><b>iPhone or iPad</b><br/>Open Safari, tap Share, then Add to Home Screen. Enable Open as Web App if shown and tap Add.</p>
      <p><b>Computer</b><br/>Look for Install in the Chrome or Edge address bar or menu.</p>
      <p>Connect to the portal network to use the app.</p>
      <button className="btn primary full" onClick={() => help.current.close()}>Close</button>
    </dialog>
  </>;
}
