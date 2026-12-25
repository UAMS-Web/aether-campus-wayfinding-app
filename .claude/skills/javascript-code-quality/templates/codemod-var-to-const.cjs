// A jscodeshift codemod template: rewrite `var` to `const` only where the meaning cannot change.
// Run it over the sources with: npm run codemod -- -t codemods/var-to-const.cjs src
// Add --dry --print to read the result before writing it.
//
// `var` is hoisted to the whole function and may be declared twice; `const` is neither. A `var` is
// rewritten only when its name is written once in the file and every other use of the name comes
// after it, inside the same block. Names are matched without scope analysis, so a shadowed or
// reused name is left alone rather than guessed at, and so is one a function declaration reads,
// because that function can be called before the line that declares the name. A top-level `var` is rewritten only in a
// module: in a classic script it is also a property of the global object. A `var` inside a loop is
// left alone: closures made in the loop share one `var`, and would each get their own `const`.
const PATTERNS = new Set([
    'ArrayPattern',
    'AssignmentPattern',
    'ObjectPattern',
    'ObjectProperty',
    'Property',
    'RestElement',
]);

// Whether this use of a name declares or assigns it.
function binds(path) {
    let current = path;
    while (PATTERNS.has(current.parent.node.type)) current = current.parent;
    const { node } = current;
    const parent = current.parent.node;
    switch (parent.type) {
        case 'AssignmentExpression':
        case 'ForInStatement':
        case 'ForOfStatement': {
            return parent.left === node;
        }
        case 'UpdateExpression': {
            return true;
        }
        case 'VariableDeclarator':
        case 'ClassDeclaration': {
            return parent.id === node;
        }
        default: {
            if (parent.type === 'CatchClause') return parent.param === node;
            return (
                Array.isArray(parent.params) && (parent.id === node || parent.params.includes(node))
            );
        }
    }
}

// A function declaration can be called before the line it is written on, so a use inside one may
// run before the `const` exists.
function inHoistedFunction(path, block) {
    for (let current = path; current && current.node !== block; current = current.parent) {
        if (current.node.type === 'FunctionDeclaration') return true;
    }
    return false;
}

// Whether the line can run more than once within one run of its function.
function inLoop(path) {
    for (let current = path.parent; current; current = current.parent) {
        const { type } = current.node;
        if (/(Function(Declaration|Expression)|Method)$/.test(type)) {
            return false;
        }
        if (/^(For|ForIn|ForOf|While|DoWhile)Statement$/.test(type)) return true;
    }
    return false;
}

module.exports = function transform(file, api) {
    const j = api.jscodeshift;
    const root = j(file.source);
    const identifiers = root.find(j.Identifier).paths();
    // `eval` and `with` reach names in ways the source does not show.
    if (identifiers.some((path) => path.node.name === 'eval')) return file.source;
    if (root.find(j.WithStatement).size() > 0) return file.source;
    const isModule = root
        .find(j.Node)
        .paths()
        .some((path) => /^(Import|Export)/.test(path.node.type));

    root.find(j.VariableDeclaration, { kind: 'var' })
        .filter((path) => {
            let holder = path.parent;
            if (holder.node.type === 'ExportNamedDeclaration') holder = holder.parent;
            const block = holder.node;
            if (block.type !== 'BlockStatement' && !(block.type === 'Program' && isModule)) {
                return false;
            }
            if (inLoop(path)) return false;
            return path.node.declarations.every((declaration) => {
                const { id, init } = declaration;
                if (id.type !== 'Identifier' || !init) return false;
                return identifiers
                    .filter((use) => use.node.name === id.name && use.node !== id)
                    .every(
                        (use) =>
                            use.node.start >= declaration.end &&
                            use.node.end <= block.end &&
                            !binds(use) &&
                            !inHoistedFunction(use, block),
                    );
            });
        })
        .forEach((path) => {
            path.node.kind = 'const';
        });
    return root.toSource();
};
