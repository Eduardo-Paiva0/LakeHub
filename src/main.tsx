// Ponto de entrada da interface React do LakeHub.
// Carrega as fontes empacotadas offline e aplica o tema salvo antes do primeiro frame.
import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/anton/400.css";
import "@fontsource/barlow-condensed/400.css";
import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/kalam/400.css";
import "@fontsource/kalam/700.css";
import "@fontsource/special-elite/400.css";
import App from "./App";
import { DEFAULT_THEME_CONFIG, applyThemeTokens, loadCachedThemeConfig } from "./lib/theme";
import "./styles/globals.css";

// Aplica o tema em cache de forma síncrona para evitar piscar nas cores padrão ao abrir o app
const initialTheme = loadCachedThemeConfig() ?? DEFAULT_THEME_CONFIG;
applyThemeTokens(initialTheme.tokens);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
