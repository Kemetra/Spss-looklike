import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/markazi-text";
import "@fontsource-variable/source-serif-4";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/frame.css";
import "./styles/areas.css";
import { App } from "./App";
import { applyTextSize, savedTextSize } from "./textSize";
import { startTheme } from "./theme";

applyTextSize(savedTextSize());
startTheme();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
