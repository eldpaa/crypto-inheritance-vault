import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { AppErrorBoundary } from "@/components/AppErrorBoundary";
import { Providers } from "@/providers";
import App from "@/App";

const PRELOAD_RETRY_KEY = "iv_vite_preload_retried_at";
const PRELOAD_COOLDOWN_MS = 60_000;

window.addEventListener("vite:preloadError", (event) => {
  try {
    const rawLastRetry = window.sessionStorage.getItem(PRELOAD_RETRY_KEY);
    const lastRetry = rawLastRetry ? Number(rawLastRetry) : 0;
    const now = Date.now();
    if (!Number.isFinite(lastRetry) || lastRetry === 0 || now - lastRetry > PRELOAD_COOLDOWN_MS) {
      event.preventDefault();
      window.sessionStorage.setItem(PRELOAD_RETRY_KEY, String(now));
      window.location.reload();
    }
  } catch {
    // If sessionStorage is unavailable, avoid an uncontrolled reload loop.
  }
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppErrorBoundary>
      <Providers>
        <App />
      </Providers>
    </AppErrorBoundary>
  </StrictMode>
);
