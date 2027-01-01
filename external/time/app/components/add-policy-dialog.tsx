import { Button } from "@poc/ui/components/button";
import { Combobox } from "@poc/ui/components/combobox";
import { CountrySelect } from "@poc/ui/components/country-select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { isCountry } from "@poc/ui/lib/countries";
import { regionNoun, regionsOf } from "@poc/ui/lib/regions";
import { useId, useState } from "react";
import { Link, useNavigate, useSubmit } from "react-router";

import type { ListedPolicy, PolicyAccount } from "../data/policies-data";
import { isAtLayer, type LayerAddress } from "../lib/effective-policy";
import { possessive } from "../lib/place-names";
import { policyHref, policyName, policySetupHref } from "../lib/policies";
import { templateHref } from "../lib/template-table";
import { CountryTemplateNote } from "./country-template-note";
import { NotReachedNote } from "./not-reached";

/** The Account select's value for no Account: a Select item can't be empty. */
const everyAccount = "every";

/**
 * Picks the layer a Policy is for, then adds it there, goes to setting it up, or
 * opens the one it has.
 */
export function AddPolicyDialog({
  accounts,
  listed,
  withTemplate,
  open,
  onOpenChange,
}: {
  accounts: PolicyAccount[];
  listed: ListedPolicy[];
  withTemplate: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const id = useId();
  const submit = useSubmit();
  const navigate = useNavigate();
  const [country, setCountry] = useState("");
  const [region, setRegion] = useState("");
  const [accountId, setAccountId] = useState("");
  const layer: LayerAddress<string> = {
    country,
    region: region || null,
    accountId: accountId || null,
  };
  const regions = isCountry(country) ? regionsOf(country) : [];
  const noun = regionNoun(isCountry(country) ? country : undefined);
  const inUse = listed.find(isAtLayer(layer));
  const setAlready = inUse !== undefined && !inUse.empty;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a Policy</DialogTitle>
          <DialogDescription>
            It starts empty, changing nothing, until it sets a Type or a Leave
            year. A Region’s or an Account’s Policy sits under its Country’s,
            added too if there’s none. Set it up to make its changes in one go.
          </DialogDescription>
        </DialogHeader>
        <form
          aria-label="Add a Policy"
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!country) return;
            onOpenChange(false);
            if (inUse) {
              void navigate(policyHref(layer));
              return;
            }
            void submit(
              {
                intent: "add-policy",
                name: policyName(
                  layer,
                  accounts.find(({ id }) => id === accountId)?.name,
                ),
              },
              {
                method: "post",
                action: policyHref(layer),
              },
            );
          }}
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-country`} className="text-sm font-medium">
              Country
            </label>
            <CountrySelect
              id={`${id}-country`}
              name="country"
              defaultValue={isCountry(country) ? country : undefined}
              required
              className="w-full"
              onValueChange={(chosen) => {
                setCountry(chosen);
                setRegion("");
              }}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-region`} className="text-sm font-medium">
              {noun}
            </label>
            <Combobox
              // A new Country starts with none chosen.
              key={country}
              id={`${id}-region`}
              options={regions.map(({ code, name }) => ({
                value: code,
                label: name,
              }))}
              none="The whole Country"
              searchPlaceholder="Search by name"
              disabled={regions.length === 0}
              onValueChange={setRegion}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-account`} className="text-sm font-medium">
              Account
            </label>
            <Select
              value={layer.accountId ?? everyAccount}
              onValueChange={(value) =>
                setAccountId(value === everyAccount ? "" : value)
              }
            >
              <SelectTrigger id={`${id}-account`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={everyAccount}>Every Account</SelectItem>
                {accounts
                  .filter((account) => !account.archived)
                  .map((account) => (
                    <SelectItem key={account.id} value={account.id}>
                      {account.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          {!inUse && (
            <>
              <CountryTemplateNote
                layer={layer}
                listed={listed}
                hasTemplate={withTemplate.includes(country)}
              />
              <NotReachedNote listed={listed} region={layer} />
            </>
          )}
          {withTemplate.includes(region || country) && (
            <Link
              to={templateHref(layer)}
              className="w-fit text-sm underline underline-offset-2"
            >
              Read {possessive(policyName({ ...layer, accountId: null }))}{" "}
              template
            </Link>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!country || setAlready}
              title={setAlready ? "There’s a Policy there already" : undefined}
              onClick={() => {
                onOpenChange(false);
                void navigate(policySetupHref(layer));
              }}
            >
              Set it up
            </Button>
            <Button type="submit" disabled={!country}>
              {inUse ? "Open" : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
