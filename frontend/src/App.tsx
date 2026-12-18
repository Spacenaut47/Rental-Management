import Toaster from "./components/ui/Toaster";
import { TooltipProvider } from "./components/ui/tooltip";
import Router from "./routes/Router";
import ErrorBoundary from "./components/ui/ErrorBoundary";

export default function App() {
  return (
    <ErrorBoundary>
      <TooltipProvider delayDuration={200}>
        <Router />
        <Toaster />
      </TooltipProvider>
    </ErrorBoundary>
  );
}
