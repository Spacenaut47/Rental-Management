import React from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { BrowserRouter } from "react-router-dom";
import { store } from "./app/store";
import App from "./App";
import { installClientLogForwarder } from "./lib/clientLogging";
import { initTheme } from "./lib/theme";
import "./index.css";

initTheme();
installClientLogForwarder();

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Provider store={store}>
      <BrowserRouter useTransitions={false}>
        <App />
      </BrowserRouter>
    </Provider>
  </React.StrictMode>,
);
