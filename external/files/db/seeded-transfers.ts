// The Transfers a local database is seeded with: one in every status, sent
// each way, for each kind of Counterparty, and one that needs an Operations
// team. Made up, like everything in them.
import type { Author } from "@poc/db";
import { createHash } from "node:crypto";

import type { FileKind } from "../app/lib/file-kinds.ts";
import type {
  CounterpartyRef,
  TransferDirection,
  TransferStatus,
} from "../app/lib/transfers.ts";
import {
  seededAccounts,
  seededLegalEntities,
  seededPayrollProviders,
  seededWorkers,
} from "./seeded-copies.ts";

/** One made-up file, which is a line of text. */
interface SeededFile {
  id: string;
  /** `null` in one that's Erased, as its Transfer's title is. */
  name: string | null;
  kind: FileKind;
  storageKey: string;
  contents: string;
}

export interface SeededTransfer {
  id: string;
  direction: TransferDirection;
  counterparty: CounterpartyRef;
  /** `null` for one that needs a team. */
  legalEntityId: string | null;
  /** One of the Counterparty's people: who sent it, or could open it. */
  person: Author;
  title: string | null;
  /** Each status it has had, and how many days ago. */
  moves: [TransferStatus, number][];
  /** Whether the side it's to has downloaded it. */
  collected: boolean;
  file: SeededFile;
}

/** Someone Files knows only by what's seeded, never a User. */
const someone = (name: string, email: string): Author => ({
  id: `seeded|${email}`,
  name,
  email,
});

const worker = (name: string) => {
  const { id, email } = seededWorkers.find((each) => each.name === name)!;
  return {
    counterparty: { type: "worker", id } as const,
    person: someone(name, email),
  };
};
const legalEntity = (name: string) =>
  seededLegalEntities.find(({ legalName }) => legalName === name)!.id;

/** One of each kind, all the UK Payroll Team's. */
const counterparties: (Pick<
  SeededTransfer,
  "counterparty" | "legalEntityId" | "person"
> &
  Record<TransferDirection, { title: string; kind: FileKind }>)[] = [
  {
    counterparty: {
      type: "payroll_provider",
      id: seededPayrollProviders.find(
        ({ name }) => name === "Northgate Payroll Services",
      )!.id,
    },
    legalEntityId: legalEntity("Acme Construction Ltd"),
    person: someone("Nina Walsh", "nina@northgate.example"),
    in: { title: "Payroll results", kind: "payroll_result" },
    out: { title: "Payroll inputs", kind: "payroll_input" },
  },
  {
    counterparty: {
      type: "account",
      id: seededAccounts.find(({ name }) => name === "Acme Construction")!.id,
    },
    legalEntityId: legalEntity("Acme Construction Ltd"),
    person: someone("Paula Grant", "paulagrant@recipher.co.uk"),
    in: { title: "Hours and overtime", kind: "payroll_input" },
    out: { title: "Payroll report", kind: "payroll_result" },
  },
  {
    ...worker("Callum Reid"),
    legalEntityId: legalEntity("Recipher Ltd"),
    in: { title: "Signed contract", kind: "contract" },
    out: { title: "Payslip", kind: "payslip" },
  },
];

/**
 * How one comes to each status, in days ago. What we sent is about to expire
 * uncollected; what we were sent is new.
 */
const lives: Record<
  TransferStatus,
  Record<TransferDirection, SeededTransfer["moves"]>
> = {
  checking: { out: [["checking", 0]], in: [["checking", 0]] },
  available: {
    out: [
      ["checking", 86],
      ["available", 86],
    ],
    in: [
      ["checking", 1],
      ["available", 1],
    ],
  },
  refused: {
    out: [
      ["checking", 3],
      ["refused", 3],
    ],
    in: [
      ["checking", 4],
      ["refused", 4],
    ],
  },
  recalled: {
    out: [
      ["checking", 6],
      ["available", 6],
      ["recalled", 5],
    ],
    in: [
      ["checking", 8],
      ["available", 8],
      ["recalled", 7],
    ],
  },
  expired: {
    out: [
      ["checking", 100],
      ["available", 100],
      ["expired", 9],
    ],
    in: [
      ["checking", 101],
      ["available", 101],
      ["expired", 10],
    ],
  },
  erased: {
    out: [
      ["checking", 21],
      ["available", 21],
      ["erased", 20],
    ],
    in: [
      ["checking", 23],
      ["available", 23],
      ["erased", 22],
    ],
  },
};

/** The `n`th file: its key names nobody, as a real one's doesn't. */
function fileOf(n: string, name: string | null, kind: FileKind): SeededFile {
  return {
    id: `01KJ4M8Z2B3W5Q6R7T8V9TF${n}`,
    name,
    kind,
    storageKey: createHash("sha256")
      .update(`seeded file ${n}`)
      .digest("base64url"),
    contents: `Made up for a test system: file ${n}.\n`,
  };
}

const each = counterparties.flatMap((about) =>
  (Object.keys(lives) as TransferStatus[]).flatMap((status) =>
    (["out", "in"] as const).map((direction) => ({
      about,
      status,
      direction,
    })),
  ),
);

export const seededTransfers: SeededTransfer[] = [
  ...each.map(({ about, status, direction }, i): SeededTransfer => {
    const n = String(i + 1).padStart(3, "0");
    const { counterparty, legalEntityId, person } = about;
    const { title, kind } = about[direction];
    // Nothing that names anything is left of one that's Erased.
    const erased = status === "erased";
    return {
      id: `01KJ4M8Z2B3W5Q6R7T8V9TR${n}`,
      direction,
      counterparty,
      legalEntityId,
      person,
      title: erased ? null : title,
      moves: lives[status][direction],
      collected: status === "expired" || status === "erased",
      file: fileOf(
        n,
        erased ? null : `${title.toLowerCase().replaceAll(" ", "-")}.txt`,
        kind,
      ),
    };
  }),
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9TR900",
    direction: "in",
    ...worker("Hannah Price"),
    legalEntityId: null,
    title: "Proof of address",
    moves: lives.available.in,
    collected: false,
    file: fileOf("900", "proof-of-address.txt", "identity_document"),
  },
];

/** The status a seeded Transfer ends in. */
export const statusOf = ({ moves }: Pick<SeededTransfer, "moves">) =>
  moves.at(-1)![0];
