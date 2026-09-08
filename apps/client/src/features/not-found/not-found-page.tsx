import { Link } from "react-router";

export function NotFoundPage() {
  return (
    <>
      <p className="eyebrow">Page not found</p>
      <h1>This page does not exist</h1>
      <p>Check the address or return to the ClientFlow client app.</p>
      <Link to="/">Return home</Link>
    </>
  );
}
