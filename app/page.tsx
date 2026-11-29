import { redirect } from "next/navigation";

// Root — no content to serve. Send everyone to the staff/admin sign-in;
// the old demo-bill redirect has been removed.
export default function HomePage() {
  redirect("/login");
}
