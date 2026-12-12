import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AuthShell from "../../components/layout/AuthShell";
import Button from "../../components/ui/Button";
import { getErrorMessage } from "../../lib/errors";
import { useResetPasswordMutation } from "../../services/endpoints/authApi";

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token")?.trim() ?? "";
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [resetPassword, { isLoading, error }] = useResetPasswordMutation();

  const clientIssues = useMemo(() => {
    const issues: string[] = [];
    if (newPassword.length < 8) issues.push("Password must be at least 8 characters.");
    if (!/[A-Z]/.test(newPassword)) issues.push("Password needs an uppercase letter.");
    if (!/[a-z]/.test(newPassword)) issues.push("Password needs a lowercase letter.");
    if (!/[0-9]/.test(newPassword)) issues.push("Password needs a digit.");
    if (!/[^a-zA-Z0-9]/.test(newPassword)) issues.push("Password needs a special character.");
    if (confirmPassword !== newPassword) issues.push("Passwords do not match.");
    return issues;
  }, [confirmPassword, newPassword]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token || clientIssues.length) return;

    try {
      await resetPassword({ token, newPassword }).unwrap();
      setSubmitted(true);
    } catch {
      // Mutation state renders the error below.
    }
  };

  if (!token) {
    return (
      <AuthShell
        title="Password reset link"
        subtitle="Open the single-use link from your reset email to continue."
        footer={
          <Link to="/forgot-password" className="font-medium text-brand hover:underline">
            Request a new link
          </Link>
        }
      >
        <p role="alert" className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning-dark">
          This reset link is missing a token. Request a new one from the sign-in page.
        </p>
      </AuthShell>
    );
  }

  if (submitted) {
    return (
      <AuthShell
        title="Password updated"
        subtitle="Your new password is ready to use."
        footer={
          <Link to="/login" className="font-medium text-brand hover:underline">
            Back to sign in
          </Link>
        }
      >
        <p role="status" className="rounded-lg bg-success-soft px-3 py-2 text-sm text-success-dark">
          Sign in with your new password.
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="This link is single-use and expires shortly after it was requested."
      footer={
        <Link to="/login" className="font-medium text-brand hover:underline">
          Back to sign in
        </Link>
      }
    >
      <form onSubmit={submit} className="space-y-3" noValidate>
        <div className="field">
          <label htmlFor="reset-password" className="field-label">
            New password
          </label>
          <input
            id="reset-password"
            className="field-input"
            type="password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            autoComplete="new-password"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="reset-confirm-password" className="field-label">
            Confirm new password
          </label>
          <input
            id="reset-confirm-password"
            className="field-input"
            type="password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            autoComplete="new-password"
            required
          />
        </div>

        <p className="text-xs text-muted">
          Use at least 8 characters with uppercase, lowercase, a digit, and a special character.
        </p>

        {clientIssues.length > 0 && (newPassword || confirmPassword) ? (
          <div className="rounded-lg border border-warning-line bg-warning-soft px-3 py-2 text-sm text-warning-dark">
            {clientIssues.map((message) => (
              <div key={message}>{message}</div>
            ))}
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-dark">
            {getErrorMessage(error, "The password could not be reset.")}
          </p>
        ) : null}

        <Button disabled={isLoading} className="w-full">
          {isLoading ? "Saving..." : "Save new password"}
        </Button>
      </form>
    </AuthShell>
  );
}
