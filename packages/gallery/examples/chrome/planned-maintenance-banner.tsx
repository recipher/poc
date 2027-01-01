import { PlannedMaintenanceBanner } from "@poc/chrome/components/planned-maintenance-banner";

export function Soon() {
  return (
    <PlannedMaintenanceBanner
      at="2027-03-15T12:00:00Z"
      until="2027-03-15T13:00:00Z"
      message="Pay runs carry on meanwhile."
      now={Date.parse("2027-03-15T10:00:00Z")}
    />
  );
}
