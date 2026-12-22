"""Accept only declarative pytest assertions against the selected sample function."""

import ast
import sys
from pathlib import Path


def literal(node):
    return (
        isinstance(node, ast.Constant)
        and type(node.value) in (int, bool)
        or isinstance(node, ast.UnaryOp)
        and isinstance(node.op, ast.USub)
        and isinstance(node.operand, ast.Constant)
        and type(node.operand.value) is int
    )


def sample_call(node, target):
    return (
        isinstance(node, ast.Call)
        and isinstance(node.func, ast.Name)
        and node.func.id == target
        and all(literal(arg) for arg in node.args)
        and all(kw.arg == "remote" and literal(kw.value) for kw in node.keywords)
    )


def assertion(node, target):
    if isinstance(node, ast.Assert):
        expr = node.test
        return (
            node.msg is None
            and isinstance(expr, ast.Compare)
            and sample_call(expr.left, target)
            and len(expr.ops) == 1
            and isinstance(expr.ops[0], ast.Eq)
            and literal(expr.comparators[0])
        )
    if not isinstance(node, ast.With) or len(node.items) != 1 or len(node.body) != 1:
        return False
    item = node.items[0]
    ctx = item.context_expr
    stmt = node.body[0]
    return (
        item.optional_vars is None
        and isinstance(ctx, ast.Call)
        and isinstance(ctx.func, ast.Attribute)
        and isinstance(ctx.func.value, ast.Name)
        and ctx.func.value.id == "pytest"
        and ctx.func.attr == "raises"
        and not ctx.keywords
        and len(ctx.args) == 1
        and isinstance(ctx.args[0], ast.Name)
        and ctx.args[0].id == "ValueError"
        and isinstance(stmt, ast.Expr)
        and sample_call(stmt.value, target)
    )


def check(path, target):
    source = Path(path).read_text()
    if len(source) > 6000 or "\x00" in source:
        return False
    imports = []
    tests = set()
    for node in ast.parse(source).body:
        if isinstance(node, ast.Import) and all(
            alias.name == "pytest" and alias.asname is None for alias in node.names
        ):
            continue
        if isinstance(node, ast.ImportFrom) and node.module == "sample.parcel" and node.level == 0:
            imports.extend((alias.name, alias.asname) for alias in node.names)
            continue
        if (
            not isinstance(node, ast.FunctionDef)
            or not node.name.startswith("test_")
            or node.name in tests
            or node.decorator_list
            or node.returns
            or node.args.posonlyargs
            or node.args.args
            or node.args.kwonlyargs
            or node.args.vararg
            or node.args.kwarg
            or node.type_params
            or not all(assertion(stmt, target) for stmt in node.body)
        ):
            return False
        tests.add(node.name)
    return bool(tests) and imports == [(target, None)]


if __name__ == "__main__":
    try:
        valid = check(*sys.argv[1:])
    except (SyntaxError, ValueError):
        valid = False
    sys.exit(0 if valid else "Candidate must contain only test functions with approved assertions.")
