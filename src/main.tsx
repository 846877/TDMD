import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/jetbrains-mono";

// La même appli sert aussi la roue des persos (petite fenêtre transparente du multi-compte).
// Chaque fenêtre ne charge que ce dont elle a besoin : la roue ne charge pas les données du jeu.
const isWheel = location.hash === "#wheel";
if (isWheel) document.documentElement.classList.add("is-wheel");

const root = ReactDOM.createRoot(document.getElementById("root") as HTMLElement);
if (isWheel) {
  void Promise.all([import("./views/Wheel"), import("./App.css")]).then(([{ Wheel }]) =>
    root.render(<React.StrictMode><Wheel /></React.StrictMode>));
} else {
  void import("./App").then(({ default: App }) => root.render(<React.StrictMode><App /></React.StrictMode>));
}
