import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { connect } from "./storage/account";
import { createLibrary } from "./storage/library";
import { isArriving, OLD_ADDRESS, receiveDecks } from "./storage/move";
import { browserTables } from "./storage/tables";
import { App, Opening } from "./ui/App";
import { ArrivingDecks } from "./ui/MovingDecks";
import { applyTheme, savedTheme } from "./ui/theme";
import "@fontsource-variable/quicksand/wght.css";
import "./ui/styles.css";

const element = document.getElementById("root");
if (!element) throw new Error("index.html has no #root element");
applyTheme(savedTheme());
const root = createRoot(element);
root.render(<Opening />);
const tables = browserTables();
const oldDecks = location.origin === OLD_ADDRESS ? createLibrary(tables) : undefined;
void connect(tables).then(({ library, account }) => {
  const openApp = (): void =>
    root.render(
      <StrictMode>
        <App library={library} account={account} oldDecks={oldDecks} />
      </StrictMode>,
    );
  if (isArriving()) root.render(<ArrivingDecks arrival={receiveDecks(library)} onContinue={openApp} />);
  else openApp();
});
