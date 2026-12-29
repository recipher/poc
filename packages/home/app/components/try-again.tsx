import { Button } from "@poc/ui/components/button";
import { useRevalidator } from "react-router";

export function TryAgain({
  size = "sm",
  waiting = false,
}: {
  size?: "xs" | "sm";
  waiting?: boolean;
}) {
  const revalidator = useRevalidator();
  return (
    <Button
      size={size}
      variant="outline"
      disabled={waiting || revalidator.state === "loading"}
      onClick={() => void revalidator.revalidate()}
    >
      Try again
    </Button>
  );
}
