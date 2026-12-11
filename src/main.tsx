import { createRoot } from "react-dom/client";
import App from "./page_v61_pushed";
import { installClipboard } from "./grok/canvas";
import "./index.css";

installClipboard();

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");
createRoot(root).render(<App />);
