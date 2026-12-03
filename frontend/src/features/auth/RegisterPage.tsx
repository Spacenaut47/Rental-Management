import { Link } from "react-router-dom";
import AuthShell from "../../components/layout/AuthShell";

export default function RegisterPage() {
  return (
    <AuthShell
      title="Registration is by invitation"
      subtitle="Tenant accounts are created only from a staff invitation sent to your verified email address."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="font-medium text-brand hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <div className="space-y-3 text-sm text-slate-600">
        <p>
          For your security, public registration is disabled. Use the single-use link in your
          invitation email to choose a username and password.
        </p>
        <p>If your link has expired, ask your property manager to send a new invitation.</p>
        <Link
          to="/accept-invitation"
          className="inline-flex font-medium text-brand hover:underline"
        >
          I have an invitation link
        </Link>
      </div>
    </AuthShell>
  );
}
