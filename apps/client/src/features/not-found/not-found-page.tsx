import { Link } from "react-router";

export function NotFoundPage() {
  return (
    <>
      <h1>This page does not exist</h1>
      <p>Check the address or return to the ClientFlow client app.</p>
      <Link to="/">Return home</Link>
    </>
  );
}
