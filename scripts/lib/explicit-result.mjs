import ts from 'typescript';

export function missingExplicitResults(source, filename) {
  const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const findings = [];
  for (const node of ast.statements) {
    if (!ts.isFunctionDeclaration(node) || node.name?.text !== 'run' || !node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    const resultVariables = new Set();
    for (const statement of node.body?.statements ?? []) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && declaration.initializer && ts.isObjectLiteralExpression(declaration.initializer) && declaration.initializer.properties.some((p) => p.name?.getText(ast) === 'ok')) {
          resultVariables.add(declaration.name.text);
        }
      }
    }
    let returns = 0;
    const visit = (child) => {
      if (ts.isFunctionLike(child)) return;
      if (ts.isReturnStatement(child)) {
        returns++;
        const value = child.expression;
        const explicit = value && ((ts.isObjectLiteralExpression(value) && value.properties.some((p) => p.name?.getText(ast) === 'ok')) || (ts.isIdentifier(value) && resultVariables.has(value.text)));
        if (!explicit) {
          findings.push(ast.getLineAndCharacterOfPosition(child.getStart(ast)).line + 1);
        }
      }
      ts.forEachChild(child, visit);
    };
    if (node.body) ts.forEachChild(node.body, visit);
    if (returns === 0) findings.push(ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1);
  }
  return findings;
}
