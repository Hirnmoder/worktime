import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App";
import { initPwa } from "./lib/pwa";
import { initTheme } from "./lib/theme";
import { loadInitialState } from "./state/store";

initTheme();
initPwa();
const { state, corrupt, sample } = loadInitialState();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App initial={state} corrupt={corrupt} sample={sample} />
  </StrictMode>,
);
