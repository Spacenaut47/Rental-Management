import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  useAcceptInvitationMutation,
  useValidateInvitationQuery,
} from "../../services/endpoints/authApi";
import { setCredentials } from "./authSlice";
import { useAppDispatch } from "../../app/hooks";
import { normalizeRole } from "../../lib/roles";
import { getErrorMessage } from "../../lib/errors";
import AuthShell from "../../components/layout/AuthShell";
import Button from "../../components/ui/Button";

export default function AcceptInvitationPage() {
  const [params] = useSearchParams();
  const token = params.get("token")?.trim() ?? "";
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const [accept, { isLoading, error }] = useAcceptInvitationMutation();
  const {
    data: invitation,
    isLoading: validating,
    error: validationError,
  } = useValidateInvitationQuery(token, { skip: !token });

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const clientIssues = useMemo(() => {
    const issues: string[] = [];
    if (username.trim().length < 3) issues.push("Username must be at least 3 characters.");
    if (password.length < 8) issues.push("Password must be at least 8 characters.");
    if (!/[A-Z]/.test(password)) issues.push("Password needs an uppercase letter.");
    if (!/[a-z]/.test(password)) issues.push("Password needs a lowercase letter.");
    if (!/[0-9]/.test(password)) issues.push("Password needs a digit.");
    if (!/[^a-zA-Z0-9]/.test(password)) issues.push("Password needs a special character.");
    if (confirmPassword !== password) issues.push("Passwords do not match.");
    return issues;
  }, [confirmPassword, password, username]);

  const serverError = getErrorMessage(error, "The invitation could not be accepted.");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (clientIssues.length || !invitation) return;

    try {
      const response = await accept({ token, username, password }).unwrap();
      dispatch(
        setCredentials({
          token: response.accessToken,
          user: {
            userId: response.userId,
            username: response.username,
            email: response.email,
            role: normalizeRole(response.role),
          },
        }),
      );
      navigate("/tenant", { replace: true });
    } catch {
      // The mutation error is rendered below.
    }
  };

  if (!token) {
    return (
      <AuthShell
        title="Invitation link"
        subtitle="Open the single-use link from your invitation email to continue."
        footer={
          <Link to="/login" className="font-medium text-brand hover:underline">
            Back to sign in
          </Link>
        }
      >
        <p role="alert" className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning-dark">
          This invitation link is missing a token. Ask your property manager to resend it.
        </p>
      </AuthShell>
    );
  }

  if (validating) {
    return (
      <AuthShell title="Checking invitation" subtitle="This will only take a moment.">
        <p role="status" className="text-sm text-muted">
          Validating your invitation...
        </p>
      </AuthShell>
    );
  }

  if (validationError || !invitation) {
    return (
      <AuthShell
        title="Invitation unavailable"
        subtitle="This invitation may have expired, been used, or been revoked."
        footer={
          <Link to="/login" className="font-medium text-brand hover:underline">
            Back to sign in
          </Link>
        }
      >
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-dark">
          {getErrorMessage(validationError, "Invitation is invalid or has expired.")}
        </p>
        <p className="mt-3 text-sm text-muted">
          Ask your property manager to send a new invitation.
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Set up your tenant account"
      subtitle={`Invitation for ${invitation.firstName} ${invitation.lastName} (${invitation.email})`}
      footer={
        <Link to="/login" className="font-medium text-brand hover:underline">
          Back to sign in
        </Link>
      }
    >
      <form onSubmit={submit} className="space-y-3" noValidate>
        <div className="field">
          <label htmlFor="invite-username" className="field-label">
            Username
          </label>
          <input
            id="invite-username"
            className="field-input"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="invite-password" className="field-label">
            Password
          </label>
          <input
            id="invite-password"
            className="field-input"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="invite-confirm-password" className="field-label">
            Confirm password
          </label>
          <input
            id="invite-confirm-password"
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

        {submitted && clientIssues.length > 0 ? (
          <div className="rounded-lg border border-warning-line bg-warning-soft px-3 py-2 text-sm text-warning-dark">
            {clientIssues.map((message) => (
              <div key={message}>{message}</div>
            ))}
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-dark">
            {serverError}
          </p>
        ) : null}

        <Button disabled={isLoading} className="w-full">
          {isLoading ? "Creating account..." : "Create my account"}
        </Button>
      </form>
    </AuthShell>
  );
}
