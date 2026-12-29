import { Button } from "@poc/ui/components/button";
import { useState } from "react";

import type { NewPolicyData } from "../data/new-policy.server";
import { PolicySetupWizard } from "./policy-setup-wizard";

/** Opens the wizard that sets up the Policy `name` in one go, from its page. */
export function SetUpPolicy({
  name,
  fresh,
}: {
  name: string;
  fresh: NewPolicyData;
}) {
  const [settingUp, setSettingUp] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setSettingUp(true)}
      >
        Set it up…
      </Button>
      {settingUp && (
        <PolicySetupWizard
          {...fresh.layer}
          country={fresh.layer.country!}
          title={name}
          listed={fresh.listed}
          onClose={() => setSettingUp(false)}
        />
      )}
    </>
  );
}
