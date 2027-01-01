import { attribute, nameOf, outcomes, text } from "./jsx.js";

/** What draws a plain `<button>` and adds no name of its own. */
const buttons = new Set([
  "button",
  "Button",
  "InputGroupButton",
  "DialogClose",
  "DialogTrigger",
  "DropdownMenuTrigger",
  "PopoverTrigger",
  "SheetTrigger",
  "TooltipTrigger",
]);

/** Whether an attribute may hold something: only an empty one is sure not to. */
function filled(element, name) {
  const found = attribute(element, name);
  return Boolean(found) && outcomes(found.value).some(mayShowText);
}

/** Whether an expression may draw text. What can't be told from here may. */
function mayShowText(node) {
  const string = text(node);
  if (string !== undefined) return string.trim() !== "";
  if (node.type === "Identifier") return node.name !== "undefined";
  return node.type !== "JSXEmptyExpression" && node.type !== "Literal";
}

const spreads = ({ openingElement }) =>
  openingElement.attributes.some(({ type }) => type === "JSXSpreadAttribute");

/** Whether its own tag may name it: props spread into it may hold a name. */
const named = (element) =>
  spreads(element) ||
  ["aria-label", "aria-labelledby", "title"].some((name) =>
    filled(element, name),
  );

function hidden(element) {
  const found = attribute(element, "aria-hidden");
  if (!found) return false;
  return (
    !found.value ||
    outcomes(found.value).every(
      ({ value }) => value === true || value === "true",
    )
  );
}

const asChild = (element) => Boolean(attribute(element, "asChild"));

/** @type {import("eslint").Rule.RuleModule} */
export const nameIconButton = {
  meta: {
    type: "problem",
    docs: { description: "An icon-only button has a name." },
    messages: {
      nameless:
        "A button that shows only an icon needs a name: give it an `aria-label` saying what it does and to what, such as “Remove Ana Silva”.",
    },
    schema: [],
  },
  create(context) {
    const icons = new Set();

    const isIcon = (name) =>
      name === "svg" || name === "img" || icons.has(name) || /Icon$/.test(name);

    /** What a button's contents come to: a name, only an icon, or neither. */
    function contents(children) {
      const all = children.flatMap(outcomes).map(content);
      return all.find((one) => one === "name") ?? all.find(Boolean);
    }

    function content(node) {
      if (node.type === "JSXText") return node.value.trim() && "name";
      if (node.type === "JSXFragment") return contents(node.children);
      if (node.type !== "JSXElement") return mayShowText(node) && "name";

      const name = nameOf(node);
      const inside = contents(node.children);
      const icon = isIcon(name) || inside === "icon" ? "icon" : undefined;
      if (hidden(node)) return icon;
      if (named(node) || filled(node, "alt") || inside === "name") {
        return "name";
      }
      // A component may draw a name of its own, unless it's an icon.
      return icon ?? (/^[a-z]/.test(name ?? "") ? undefined : "name");
    }

    /** With `asChild`, its one child is the button and the two share props. */
    function nameless(element) {
      if (named(element)) return false;
      if (!asChild(element)) return contents(element.children) === "icon";
      const child = element.children.find(({ type }) => type === "JSXElement");
      return Boolean(child) && nameless(child);
    }

    return {
      ImportDeclaration({ source, specifiers }) {
        if (!source.value.startsWith("@heroicons/react/")) return;
        for (const { local } of specifiers) icons.add(local.name);
      },
      JSXElement(node) {
        // A button inside `asChild` is checked with the one around it.
        const { parent } = node;
        if (!buttons.has(nameOf(node))) return;
        if (
          parent.type === "JSXElement" &&
          asChild(parent) &&
          buttons.has(nameOf(parent))
        ) {
          return;
        }
        if (nameless(node)) {
          context.report({
            node: node.openingElement,
            messageId: "nameless",
          });
        }
      },
    };
  },
};
