import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { Wheel } from "./views/Wheel";
import "@fontsource-variable/jetbrains-mono";
import "./App.css";

// La même appli sert aussi la roue des persos (fenêtre transparente du multi-compte).
const isWheel = location.hash === "#wheel";
if (isWheel) document.documentElement.classList.add("is-wheel");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {isWheel ? <Wheel /> : <App />}
  </React.StrictMode>,
);
