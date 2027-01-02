import { Link } from "react-router-dom";
import { ArrowLeft, Compass, Home } from "lucide-react";

export function NotFound() {
  return (
    <div className="not-found-page">
      <div className="not-found-orbit"><span /><span /><span /><Compass size={38} /></div>
      <span className="eyebrow">404</span>
      <h1>Page not found.</h1>
      <p>The link may be outdated or the page may have moved. Use one of the links below to continue.</p>
      <div className="not-found-actions">
        <Link to="/" className="btn btn-lime"><ArrowLeft size={16} /> Back to home</Link>
        <Link to="/help" className="btn btn-secondary"><Home size={16} /> Help centre</Link>
        <Link to="/support" className="btn btn-secondary">Support</Link>
      </div>
    </div>
  );
}
