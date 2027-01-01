"use client";

import { ArrowRightEndOnRectangleIcon } from "@heroicons/react/20/solid";
import { Badge } from "@poc/ui/components/badge";
import { Moment } from "@poc/ui/components/moment";
import { Pager } from "@poc/ui/components/pager";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { CouldntLoad, EmptyState } from "@poc/ui/patterns/empty-state";
import { WhileLoading } from "@poc/ui/patterns/while-loading";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { FocusKept } from "../../../../components/focus-kept";
import { GreyLines } from "../../../../components/grey-lines";
import { useSignIns } from "../../../../lib/queries";
import {
  signInsSearchFor,
  useListSearch,
  useSignInsPage,
  useUserId,
} from "../../../../lib/search";
import {
  type SignIn,
  type SignInPage,
  signInPageSize,
} from "../../../../lib/sign-ins";

export default function UserSignInsPage() {
  const id = useUserId();
  const { data, isPlaceholderData, isError, isFetching, refetch } = useSignIns(
    id,
    useSignInsPage(),
  );

  if (isError) {
    return (
      <FocusKept>
        <CouldntLoad
          noun={{ many: "Sign-ins" }}
          part
          retrying={isFetching}
          onRetry={() => void refetch()}
        />
      </FocusKept>
    );
  }
  return (
    <WhileLoading
      loading={!data || isPlaceholderData}
      label="Sign-ins"
      placeholder={!data && <GreyLines />}
    >
      {data && <SignIns data={data} />}
    </WhileLoading>
  );
}

function SignIns({ data }: { data: SignInPage }) {
  const listSearch = useListSearch();
  const pathname = usePathname();
  if (data.signIns.length === 0) {
    return (
      <EmptyState icon={ArrowRightEndOnRectangleIcon} className="text-sm">
        No Sign-ins in the last 30 days, which is how long Auth0 keeps them.
      </EmptyState>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>When</TableHead>
            <TableHead>Outcome</TableHead>
            <TableHead>App</TableHead>
            <TableHead>Where from</TableHead>
            <TableHead>Browser</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.signIns.map((signIn) => (
            <TableRow key={signIn.id}>
              <TableCell>
                <Moment at={signIn.at} />
              </TableCell>
              <TableCell>
                <Outcome signIn={signIn} />
              </TableCell>
              <TableCell>{signIn.app}</TableCell>
              <TableCell>
                <WhereFrom signIn={signIn} />
              </TableCell>
              <TableCell className="whitespace-normal">
                {signIn.browser}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pager
        page={data.page}
        pages={data.pages}
        size={signInPageSize}
        total={data.total}
        label="Sign-ins pages"
        href={(to) => pathname + signInsSearchFor(listSearch, to)}
        renderLink={(props) => <Link scroll={false} {...props} />}
      />
      <p className="text-sm text-muted-foreground">
        Auth0 keeps Sign-ins for 30 days.
      </p>
    </div>
  );
}

function Outcome({ signIn }: { signIn: SignIn }) {
  if (signIn.succeeded) return "Succeeded";
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Badge tone="critical">Failed</Badge>
      {signIn.reason && (
        <span className="whitespace-normal">{signIn.reason}</span>
      )}
    </span>
  );
}

function WhereFrom({ signIn }: { signIn: SignIn }) {
  return (
    <span className="flex flex-col">
      {signIn.ip && <span>{signIn.ip}</span>}
      {signIn.place && (
        <span className="text-muted-foreground">{signIn.place}</span>
      )}
    </span>
  );
}
