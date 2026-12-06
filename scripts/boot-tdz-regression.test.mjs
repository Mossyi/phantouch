import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

function walkTsFiles(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkTsFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(ent.name)) {
      out.push(full);
    }
  }
  return out;
}

function collectBindingNames(nameNode, out) {
  if (!nameNode) return;
  if (ts.isIdentifier(nameNode)) {
    out.add(nameNode.text);
  } else if (ts.isObjectBindingPattern(nameNode) || ts.isArrayBindingPattern(nameNode)) {
    for (const el of nameNode.elements) {
      if (ts.isBindingElement(el)) collectBindingNames(el.name, out);
    }
  }
}

function isNonValueIdentifier(node) {
  const parent = node.parent;
  if (!parent) return false;
  if (ts.isPropertyAccessExpression(parent) && parent.name === node) return true;
  if (ts.isPropertyAssignment(parent) && parent.name === node) return true;
  if (ts.isPropertySignature(parent) && parent.name === node) return true;
  if (ts.isMethodSignature(parent) && parent.name === node) return true;
  if (ts.isMethodDeclaration(parent) && parent.name === node) return true;
  if (ts.isGetAccessorDeclaration(parent) && parent.name === node) return true;
  if (ts.isSetAccessorDeclaration(parent) && parent.name === node) return true;
  if (ts.isPropertyDeclaration(parent) && parent.name === node) return true;
  if (ts.isBindingElement(parent) && parent.propertyName === node) return true;
  if (ts.isVariableDeclaration(parent) && parent.name === node) return true;
  if (ts.isParameter(parent) && parent.name === node) return true;
  if (ts.isEnumMember(parent) && parent.name === node) return true;
  if (ts.isLabeledStatement(parent) && parent.label === node) return true;
  if ((ts.isBreakStatement(parent) || ts.isContinueStatement(parent)) && parent.label === node) return true;
  if (ts.isJsxAttribute(parent) && parent.name === node) return true;
  if (ts.isImportSpecifier(parent) || ts.isImportClause(parent) || ts.isNamespaceImport(parent)) return true;
  if (ts.isExportSpecifier(parent)) return true;
  if (ts.isTypeNode(parent) || ts.isTypeReferenceNode(parent) || ts.isTypeQueryNode(parent)) return true;
  if (ts.isInterfaceDeclaration(parent) || ts.isTypeAliasDeclaration(parent) || ts.isTypeParameterDeclaration(parent)) return true;
  // Walk up to ignore identifiers anywhere inside pure type syntax
  let cur = parent;
  while (cur) {
    if (ts.isTypeNode(cur) || ts.isTypeParameterDeclaration(cur) || ts.isInterfaceDeclaration(cur) || ts.isTypeAliasDeclaration(cur)) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

function scanBlockForSyncTdz(sf, filePath, block, findings) {
  if (!block || !block.statements) return;
  const decls = new Map();
  const funcHelpers = new Map();

  block.statements.forEach((stmt, idx) => {
    if (!ts.isVariableStatement(stmt)) return;
    const flags = stmt.declarationList.flags;
    const isLexical = Boolean((flags & ts.NodeFlags.Const) || (flags & ts.NodeFlags.Let));
    if (!isLexical) return;
    for (const decl of stmt.declarationList.declarations) {
      const names = new Set();
      collectBindingNames(decl.name, names);
      const line = sf.getLineAndCharacterOfPosition(decl.name.getStart(sf)).line + 1;
      for (const name of names) {
        decls.set(name, { idx, line });
      }
      if (
        ts.isIdentifier(decl.name)
        && decl.initializer
        && (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer))
      ) {
        funcHelpers.set(decl.name.text, { fn: decl.initializer, idx });
      }
    }
  });

  if (decls.size === 0) return;

  function isSyncCallArg(callExpr, argIdx) {
    if (!ts.isCallExpression(callExpr)) return false;
    const exprText = callExpr.expression.getText(sf);
    if (argIdx === 0 && /^(useMemo|useState|useReducer)$/.test(exprText)) return true;
    if (argIdx === 0 && /\.(map|filter|forEach|find|some|every|reduce|flatMap|sort)$/.test(exprText)) return true;
    return false;
  }

  function collectSyncReads(node, stmtIdx, shadowed, visitedHelpers, via) {
    if (!node) return;
    if (ts.isTypeNode(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) return;

    if (ts.isFunctionLike(node)) {
      const parent = node.parent;
      let isSync = false;
      if (parent && ts.isCallExpression(parent)) {
        const argIdx = parent.arguments.indexOf(node);
        if (argIdx >= 0 && isSyncCallArg(parent, argIdx)) isSync = true;
        if (parent.expression === node) isSync = true;
      }
      if (
        parent
        && ts.isParenthesizedExpression(parent)
        && parent.parent
        && ts.isCallExpression(parent.parent)
        && parent.parent.expression === parent
      ) {
        isSync = true;
      }
      if (!isSync) return;
      const nextShadow = new Set(shadowed);
      for (const p of node.parameters || []) collectBindingNames(p.name, nextShadow);
      if (node.body) collectSyncReads(node.body, stmtIdx, nextShadow, visitedHelpers, via);
      return;
    }

    if (ts.isBlock(node) && node !== block) {
      const nextShadow = new Set(shadowed);
      for (const st of node.statements) {
        if (ts.isVariableStatement(st)) {
          for (const d of st.declarationList.declarations) collectBindingNames(d.name, nextShadow);
        } else if (ts.isFunctionDeclaration(st) && st.name) {
          nextShadow.add(st.name.text);
        }
      }
      for (const st of node.statements) collectSyncReads(st, stmtIdx, nextShadow, visitedHelpers, via);
      return;
    }

    if (ts.isForStatement(node) || ts.isForOfStatement(node) || ts.isForInStatement(node)) {
      const nextShadow = new Set(shadowed);
      if (node.initializer && ts.isVariableDeclarationList(node.initializer)) {
        for (const d of node.initializer.declarations) collectBindingNames(d.name, nextShadow);
      }
      ts.forEachChild(node, (c) => collectSyncReads(c, stmtIdx, nextShadow, visitedHelpers, via));
      return;
    }

    if (ts.isCatchClause(node)) {
      const nextShadow = new Set(shadowed);
      if (node.variableDeclaration) collectBindingNames(node.variableDeclaration.name, nextShadow);
      ts.forEachChild(node, (c) => collectSyncReads(c, stmtIdx, nextShadow, visitedHelpers, via));
      return;
    }

    if (ts.isIdentifier(node)) {
      if (!isNonValueIdentifier(node) && !shadowed.has(node.text)) {
        const info = decls.get(node.text);
        if (info && info.idx > stmtIdx) {
          const useLine = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
          findings.push(`${filePath}:${useLine} synchronously reads '${node.text}' before its declaration at line ${info.line}${via ? ` (via ${via})` : ''}`);
        }
        const parent = node.parent;
        if (
          parent
          && ts.isCallExpression(parent)
          && parent.expression === node
          && funcHelpers.has(node.text)
          && !visitedHelpers.has(node.text)
        ) {
          const h = funcHelpers.get(node.text);
          if (h.idx < stmtIdx) {
            const nextVisited = new Set(visitedHelpers);
            nextVisited.add(node.text);
            const helperShadow = new Set();
            for (const p of h.fn.parameters || []) collectBindingNames(p.name, helperShadow);
            if (h.fn.body) {
              collectSyncReads(h.fn.body, stmtIdx, helperShadow, nextVisited, via ? `${via}->${node.text}` : node.text);
            }
          }
        }
      }
    }

    ts.forEachChild(node, (child) => collectSyncReads(child, stmtIdx, shadowed, visitedHelpers, via));
  }

  block.statements.forEach((stmt, idx) => {
    collectSyncReads(stmt, idx, new Set(), new Set(), '');
  });
}

test('No synchronous TDZ reads before lexical declaration across src/**/*.{ts,tsx}', () => {
  const files = walkTsFiles(path.resolve('src'));
  const findings = [];

  for (const file of files) {
    const rel = path.relative(process.cwd(), file);
    const src = fs.readFileSync(file, 'utf8');
    const sf = ts.createSourceFile(
      rel,
      src,
      ts.ScriptTarget.Latest,
      true,
      file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const visit = (node) => {
      if (ts.isSourceFile(node) || ts.isBlock(node)) {
        scanBlockForSyncTdz(sf, rel, node, findings);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }

  assert.deepEqual(
    findings,
    [],
    `Detected synchronous TDZ reads before initialization:\n${findings.join('\n')}`,
  );
});

test('TavernChatTab declares core session refs before chapterMarks useMemo and early helpers', () => {
  const src = fs.readFileSync(path.resolve('src/components/tavern/TavernChatTab.tsx'), 'utf8');
  const chapterHelperIdx = src.indexOf('const chapterMarks = useMemo');
  assert.ok(chapterHelperIdx > 0, 'chapterMarks memo should exist');
  const branchKeyIdx = src.indexOf('const toolBranchId = memoryState.sessionId');
  assert.ok(branchKeyIdx > 0 && branchKeyIdx < chapterHelperIdx, 'The chapter memo must use a previously declared reactive branch key');
  for (const refName of ['activeCardIdRef', 'branchLibraryRef', 'memoryEpochRef', 'messagesRef']) {
    const declIdx = src.indexOf(`const ${refName} = useRef`);
    assert.ok(declIdx > 0, `${refName} should be declared with useRef`);
    assert.ok(
      declIdx < chapterHelperIdx,
      `${refName} (pos ${declIdx}) must be declared before the chapter memo (pos ${chapterHelperIdx}) to prevent render-time TDZ`,
    );
  }
});
