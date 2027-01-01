import { basename, extname } from "node:path";
import ts from "typescript";

const pascal = (name: string) =>
  name.replace(/(?:^|-)(\w)/g, (_, letter: string) => letter.toUpperCase());

const isPart = (name: string) =>
  /^[A-Z].*[a-z]/.test(name) || /^use[A-Z]/.test(name);

const isFunction = (value: ts.Expression | undefined) =>
  value !== undefined &&
  (ts.isArrowFunction(value) ||
    ts.isFunctionExpression(value) ||
    ts.isCallExpression(value));

const hasDocComment = (node: ts.Node) =>
  ts
    .getJSDocCommentsAndTags(node)
    .some(
      (doc) => ts.isJSDoc(doc) && ts.getTextOfJSDocComment(doc.comment)?.trim(),
    );

/**
 * The components and hooks a file exports with no doc comment of their own.
 * One named after the file's own component, as `AlertTitle` is in `alert.tsx`,
 * is part of it, and that one's comment covers both.
 */
export function undocumented(file: string, source: string): string[] {
  const tree = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const exported = new Set<string>();
  const declared = new Map<string, boolean>();

  for (const statement of tree.statements) {
    if (ts.isExportDeclaration(statement)) {
      const { exportClause, isTypeOnly } = statement;
      if (isTypeOnly || !exportClause || !ts.isNamedExports(exportClause))
        continue;
      for (const { name, propertyName, isTypeOnly } of exportClause.elements)
        if (!isTypeOnly) exported.add((propertyName ?? name).text);
      continue;
    }
    const names: string[] = [];
    if (ts.isFunctionDeclaration(statement) && statement.name) {
      names.push(statement.name.text);
    } else if (ts.isVariableStatement(statement)) {
      for (const { name, initializer } of statement.declarationList
        .declarations)
        if (ts.isIdentifier(name) && isFunction(initializer))
          names.push(name.text);
    }
    for (const name of names) {
      declared.set(name, hasDocComment(statement));
      if (
        ts.canHaveModifiers(statement) &&
        ts
          .getModifiers(statement)
          ?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword)
      )
        exported.add(name);
    }
  }

  const own = pascal(basename(file, extname(file)));
  return [...exported].filter(
    (name) =>
      isPart(name) &&
      declared.get(name) === false &&
      !(exported.has(own) && name !== own && name.startsWith(own)),
  );
}
