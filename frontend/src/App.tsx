import { useEffect } from "react";
import { useStore } from "react-redux";
import { useAppDispatch } from "./app/hooks";
import type { RootState } from "./app/store";
import Toaster from "./components/ui/Toaster";
import { TooltipProvider } from "./components/ui/tooltip";
import Router from "./routes/Router";
import ErrorBoundary from "./components/ui/ErrorBoundary";
import { bootstrapSession } from "./services/authSession";

export default function App() {
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();

  useEffect(() => {
    void bootstrapSession(dispatch, () => store.getState().auth);
    if (window.location.pathname === "/") {
      void import("./pages/Dashboard").catch(() => undefined);
    }
  }, [dispatch, store]);

  return (
    <ErrorBoundary>
      <TooltipProvider delayDuration={200}>
        <Router />
        <Toaster />
      </TooltipProvider>
    </ErrorBoundary>
  );
}
