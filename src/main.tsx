import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createLibrary } from "./storage/library";
import { browserTables } from "./storage/tables";
import { App } from "./ui/App";
import { applyTheme, savedTheme } from "./ui/theme";
import "@fontsource-variable/inter/wght.css";
import "./ui/styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");
applyTheme(savedTheme());
const library = createLibrary(browserTables());
createRoot(root).render(
  <StrictMode>
    <App library={library} />
  </StrictMode>,
);
