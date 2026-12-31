import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { connect } from "./storage/account";
import { browserTables } from "./storage/tables";
import { App, Opening } from "./ui/App";
import { applyTheme, savedTheme } from "./ui/theme";
import "@fontsource-variable/quicksand/wght.css";
import "./ui/styles.css";

const element = document.getElementById("root");
if (!element) throw new Error("index.html has no #root element");
applyTheme(savedTheme());
const root = createRoot(element);
root.render(<Opening />);
void connect(browserTables()).then(({ library, account }) =>
  root.render(
    <StrictMode>
      <App library={library} account={account} />
    </StrictMode>,
  ),
);
