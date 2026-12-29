import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createLibrary } from "./storage/library";
import { browserTables } from "./storage/tables";
import { App } from "./ui/App";
import "./ui/styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");
const library = createLibrary(browserTables());
createRoot(root).render(
  <StrictMode>
    <App library={library} />
  </StrictMode>,
);
