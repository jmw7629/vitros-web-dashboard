import { AlertTriangle, RotateCcw } from "lucide-react";
import { Component, type ReactNode } from "react";

/**
 * Contains a crash to the one page that failed, so the menu and the rest of the
 * app keep working. Remounted per route (keyed by pathname in VitrosLayout).
 */
interface Props { children: ReactNode }
interface State { error: Error | null }

function explain(error: Error): string {
  const text = error.message ?? "";
  if (/Could not find public function|Server Error|is not a function on the server/i.test(text)) {
    return "This page's server functions aren't deployed on the live backend yet. The rest of the app still works; this page will work once the backend is deployed.";
  }
  if (/Not authenticated|not authorized|capability/i.test(text)) {
    return "You don't have access to this page, or your sign-in expired. Sign in again or ask a superuser.";
  }
  return "This page hit an unexpected error. The rest of the app still works.";
}

export class PageErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("Page error", error);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div role="alert" className="mx-auto max-w-xl p-8 text-center space-y-4">
        <AlertTriangle aria-hidden="true" className="mx-auto h-10 w-10 text-amber-400" />
        <h2 className="text-xl font-semibold">This page couldn't load</h2>
        <p className="text-slate-400">{explain(error)}</p>
        <button
          type="button"
          onClick={() => this.setState({ error: null })}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-500"
        >
          <RotateCcw aria-hidden="true" className="h-4 w-4" /> Try again
        </button>
      </div>
    );
  }
}
