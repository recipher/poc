import { StatusPage } from "@poc/chrome/components/status-page";

export function SomethingWentWrong() {
  return <StatusPage error={{ status: 500 }} app="Worker" />;
}

export function NotFound() {
  return <StatusPage error={{ status: 404 }} app="Worker" />;
}
