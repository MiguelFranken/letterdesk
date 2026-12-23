// Oxfmt preserves blank lines, so insert them at statement boundaries first.
function isSection(statement) {
  const node = statement.declaration ?? statement;
  if (node.type === "FunctionDeclaration" || node.type === "ClassDeclaration") {
    return true;
  }

  const callee = node.expression?.callee;

  return callee?.name === "test" || callee?.name === "describe";
}

function needsSpace(previous, current) {
  if (previous.directive) {
    return true;
  }

  if (previous.type === "IfStatement" && current.type !== "IfStatement") {
    return true;
  }

  if (previous.type === "ImportDeclaration") {
    return current.type !== "ImportDeclaration";
  }

  if (isSection(previous) || isSection(current)) {
    return true;
  }

  if (current.type === "ReturnStatement") {
    return true;
  }

  // Separate multi-line queries and control flow from the next operation.
  return (
    previous.loc.end.line > previous.loc.start.line &&
    previous.type !== "ImportDeclaration" &&
    current.type !== "ImportDeclaration"
  );
}

function create(context) {
  const source = context.sourceCode;

  function check({ body }) {
    for (let index = 1; index < body.length; index++) {
      const current = body[index];
      const previous = body[index - 1];

      if (!needsSpace(previous, current)) {
        continue;
      }

      if (current.loc.start.line === previous.loc.end.line) {
        continue;
      }

      // Keep leading documentation attached to its declaration.
      const comments = source.getCommentsBefore(current);
      const start =
        comments.find(
          (comment) => comment.loc.start.line > previous.loc.end.line,
        ) ?? current;

      if (start.loc.start.line > previous.loc.end.line + 1) {
        continue;
      }

      context.report({
        node: current,
        message: "Separate logical sections with a blank line.",
        fix: (fixer) => fixer.insertTextBefore(start, "\n"),
      });
    }
  }

  return { Program: check, BlockStatement: check };
}

export default {
  meta: { name: "letterdesk" },
  rules: {
    "module-spacing": {
      meta: { type: "layout", fixable: "whitespace", schema: [] },
      create,
    },
  },
};
