import { Link } from "react-router-dom";
import { useAppSelector } from "../app/hooks";

export default function NotFoundPage() {
  const signedIn = useAppSelector((s) => Boolean(s.auth.token && s.auth.user));

  return (
    <section className="mx-auto max-w-xl p-8 text-center">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="mt-2 text-sm text-muted">
        The page you are looking for does not exist or has moved.
      </p>
      <Link
        to={signedIn ? "/" : "/login"}
        className="mt-4 inline-block font-medium text-brand hover:underline"
      >
        {signedIn ? "Back to the dashboard" : "Go to sign in"}
      </Link>
    </section>
  );
}
