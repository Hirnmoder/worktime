import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App";
import { initPwa } from "./lib/pwa";
import { loadInitialState } from "./state/store";

initPwa();
const { state, corrupt } = loadInitialState();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App initial={state} corrupt={corrupt} />
  </StrictMode>,
);
