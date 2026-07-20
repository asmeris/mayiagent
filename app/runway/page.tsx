import { redirect } from "next/navigation";

/** The runway is now the homepage; keep the old URL working. */
export default function RunwayPage() {
  redirect("/");
}
