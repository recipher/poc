// What the rules on elements read from JSX.

/** A lone name's text: `Button`, but nothing for `Dialog.Close`. */
export function nameOf({ openingElement: { name } }) {
  return name.type === "JSXIdentifier" ? name.name : undefined;
}

export function attribute({ openingElement }, name) {
  return openingElement.attributes.find(
    (one) => one.type === "JSXAttribute" && one.name.name === name,
  );
}

/**
 * The expressions a value may turn out to be: both sides of a condition, and
 * what `&&` guards.
 */
export function outcomes(node) {
  switch (node?.type) {
    case "JSXExpressionContainer":
      return outcomes(node.expression);
    case "ConditionalExpression":
      return [...outcomes(node.consequent), ...outcomes(node.alternate)];
    case "LogicalExpression":
      return node.operator === "&&"
        ? outcomes(node.right)
        : [...outcomes(node.left), ...outcomes(node.right)];
    default:
      return node ? [node] : [];
  }
}

/** A string written out, or nothing for what only running it would tell. */
export function text(node) {
  if (node.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0].value.cooked;
  }
  return undefined;
}
