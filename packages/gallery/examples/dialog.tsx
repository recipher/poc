import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@poc/ui/components/dialog";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";

function RoleDialog({
  defaultOpen,
  showCloseButton,
}: {
  defaultOpen: boolean;
  showCloseButton?: boolean;
}) {
  return (
    <Dialog defaultOpen={defaultOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Change role</Button>
      </DialogTrigger>
      <DialogContent showCloseButton={showCloseButton}>
        <DialogHeader>
          <DialogTitle>Change Kenji Tanaka’s role</DialogTitle>
          <DialogDescription>
            It shows beside his name in every App.
          </DialogDescription>
        </DialogHeader>
        <FormField name="role" id="role" label="Role">
          {(control) => <Input {...control} defaultValue="Painter" />}
        </FormField>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function Closed() {
  return <RoleDialog defaultOpen={false} />;
}

export function Open() {
  return <RoleDialog defaultOpen />;
}

export function WithoutCloseButton() {
  return <RoleDialog defaultOpen showCloseButton={false} />;
}
