import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/alexandria";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import { App } from "./App";
import { applyTextSize, savedTextSize } from "./textSize";

applyTextSize(savedTextSize());

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
