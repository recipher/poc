import { EnvelopeIcon, XMarkIcon } from "@heroicons/react/16/solid";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
} from "@poc/ui/components/input-group";

export function Addons() {
  return (
    <div className="flex w-80 flex-col gap-3">
      <InputGroup>
        <InputGroupAddon>
          <EnvelopeIcon />
        </InputGroupAddon>
        <InputGroupInput aria-label="Icon" defaultValue="kenji@example.com" />
      </InputGroup>
      <InputGroup>
        <InputGroupAddon>
          <InputGroupText>£</InputGroupText>
        </InputGroupAddon>
        <InputGroupInput aria-label="Text on both sides" defaultValue="2,400" />
        <InputGroupAddon align="inline-end">
          <InputGroupText>a month</InputGroupText>
        </InputGroupAddon>
      </InputGroup>
      <InputGroup>
        <InputGroupInput aria-label="Buttons" defaultValue="Kenji" />
        <InputGroupAddon align="inline-end">
          <InputGroupButton>Find</InputGroupButton>
          <InputGroupButton size="icon-xs" aria-label="Clear">
            <XMarkIcon />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      <InputGroup>
        <InputGroupAddon align="block-start" className="border-b">
          <InputGroupText>Note</InputGroupText>
        </InputGroupAddon>
        <InputGroupTextarea
          aria-label="Above and below"
          defaultValue="Kenji is on leave until 22 March."
        />
        <InputGroupAddon align="block-end" className="border-t">
          <InputGroupText>33 characters</InputGroupText>
          <InputGroupButton size="sm" variant="default" className="ml-auto">
            Save
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </div>
  );
}

export function States() {
  return (
    <div className="flex w-80 flex-col gap-3">
      <InputGroup>
        <InputGroupAddon>£</InputGroupAddon>
        <InputGroupInput
          aria-label="Invalid"
          aria-invalid
          defaultValue="lots"
        />
      </InputGroup>
      <InputGroup data-disabled>
        <InputGroupAddon>£</InputGroupAddon>
        <InputGroupInput aria-label="Disabled" disabled defaultValue="2,400" />
      </InputGroup>
    </div>
  );
}

export function Focused() {
  return (
    <InputGroup className="w-80">
      <InputGroupAddon>£</InputGroupAddon>
      <InputGroupInput autoFocus aria-label="Salary" defaultValue="2,400" />
    </InputGroup>
  );
}
