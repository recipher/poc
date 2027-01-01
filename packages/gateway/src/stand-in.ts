import { FgaUnavailable } from "@poc/fga";
import { defineTool, notFound, searchText } from "@poc/tools";
import { fakeAppTools } from "@poc/tools/testing";
import { z } from "zod";

const slug = "stand-in";

const records = ["First", "Second", "Third"].map((nth, index) => ({
  name: `${nth} stand-in record`,
  link: `/${slug}/records/${index + 1}`,
}));

const madeUp =
  "A stand-in for trying the gateway locally: everything it answers is made up.";

const tools = [
  defineTool({
    name: "find_records",
    description: `Finds stand-in records by name, each with a link that opens no page. ${madeUp}`,
    kind: "reads",
    input: z.object({
      query: searchText.describe(
        "Text a stand-in record's name contains, such as “second”. Every record without it.",
      ),
    }),
    output: z.object({
      total: z.number(),
      records: z.array(z.object({ name: z.string(), link: z.string() })),
    }),
    run: async ({ query = "" }) => {
      const found = records.filter(({ name }) =>
        name.toLowerCase().includes(query.toLowerCase()),
      );
      return { total: found.length, records: found };
    },
  }),
  defineTool({
    name: "get_missing_record",
    description: `Always answers that the stand-in record wasn't found. ${madeUp}`,
    kind: "reads",
    input: z.object({}),
    output: z.object({}),
    run: async () => notFound("stand-in record"),
  }),
  defineTool({
    name: "fail",
    description: `Always fails, as an App that can't answer does. ${madeUp}`,
    kind: "reads",
    input: z.object({}),
    output: z.object({}),
    run: async () => {
      // The one error of a Tool that reads which `fakeAppTools` answers as an
      // App's endpoint does. It throws any other at the gateway.
      throw new FgaUnavailable("The stand-in's raw error");
    },
  }),
  // The gateway leaves it out and refuses it, so it never runs.
  defineTool({
    name: "change_record",
    description: `Changes a stand-in record. ${madeUp}`,
    kind: "acts",
    action: "Change",
    input: z.object({}),
    output: z.object({}),
    propose: async () => ({ summary: "A change", fingerprint: "1" }),
    done: async () => undefined,
    do: async () => ({}),
  }),
];

/**
 * An App in this process for the local gateway to offer, with a Tool for
 * each kind of answer. It checks neither the gateway's credential nor who
 * may use its Tools.
 */
export const standIn = () => ({
  apps: [slug],
  client: fakeAppTools({ [slug]: { tools } }),
});
