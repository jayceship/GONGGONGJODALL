import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./ui/App";
import { AppProvider } from "./ui/state";
import { Gate } from "./ui/Gate";
import "./ui/styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Gate>
      <AppProvider>
        <App />
      </AppProvider>
    </Gate>
  </StrictMode>,
);
