import { redirect } from "next/navigation";

// The pools page is gone: every pool is listed in All rates on the home page. Old links land there.
export default function Pools() {
  redirect("/");
}
