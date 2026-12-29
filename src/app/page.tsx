import { redirect } from "next/navigation";

export default function RootPage() {
  // home:start
  redirect("/home");
  // home:end
  redirect("/dashboard");
}
