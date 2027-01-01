import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";

export function Parts() {
  return (
    <Table>
      <TableCaption>The March Pay run</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Worker</TableHead>
          <TableHead>Pay group</TableHead>
          <TableHead className="text-right">Gross</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableCell>Kenji Tanaka</TableCell>
          <TableCell>Monthly</TableCell>
          <TableCell className="text-right">£2,400.00</TableCell>
        </TableRow>
        <TableRow data-state="selected">
          <TableCell>Priya Shah (selected)</TableCell>
          <TableCell>Monthly</TableCell>
          <TableCell className="text-right">£3,150.00</TableCell>
        </TableRow>
        <TableRow>
          <TableCell>Tom Reed</TableCell>
          <TableCell>Directors</TableCell>
          <TableCell className="text-right">£4,000.00</TableCell>
        </TableRow>
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell colSpan={2}>Total</TableCell>
          <TableCell className="text-right">£9,550.00</TableCell>
        </TableRow>
      </TableFooter>
    </Table>
  );
}
