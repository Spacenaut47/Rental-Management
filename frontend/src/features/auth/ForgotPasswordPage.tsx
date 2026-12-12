import { useState } from "react";
import { Link } from "react-router-dom";
import AuthShell from "../../components/layout/AuthShell";
import Button from "../../components/ui/Button";
import { getErrorMessage } from "../../lib/errors";
import { useForgotPasswordMutation } from "../../services/endpoints/authApi";

export default function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [forgotPassword, { isLoading, error }] = useForgotPasswordMutation();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!identifier.trim()) return;

    try {
      await forgotPassword({ emailOrUsername: identifier.trim() }).unwrap();
      setSubmitted(true);
    } catch {
      // Mutation state renders the error below.
    }
  };

  return (
    <AuthShell
      title="Reset your password"
      subtitle="We will email a single-use reset link if the details match an account."
      footer={
        <Link to="/login" className="font-medium text-brand hover:underline">
          Back to sign in
        </Link>
      }
    >
      {submitted ? (
        <div className="space-y-3 text-sm text-ink-soft">
          <p role="status" className="rounded-lg bg-success-soft px-3 py-2 text-success-dark">
            If an account matches, a password reset link has been sent. The link expires soon and
            can only be used once.
          </p>
          <p>
            Check your inbox and spam folder. Contact your property manager if it does not arrive.
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <div className="field">
            <label htmlFor="forgot-identifier" className="field-label">
              Username or email
            </label>
            <input
              id="forgot-identifier"
              className="field-input"
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              autoComplete="username"
              required
            />
          </div>

          {error ? (
            <p
              role="alert"
              className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-dark"
            >
              {getErrorMessage(error, "The reset request could not be sent.")}
            </p>
          ) : null}

          <Button disabled={isLoading || !identifier.trim()} className="w-full">
            {isLoading ? "Sending..." : "Send reset link"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
