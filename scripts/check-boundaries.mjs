import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ts = createRequire(path.resolve("package.json"))("typescript");

function routeOwner(file) {
	if (!file.startsWith("routes/")) {
		return undefined;
	}
	const privateFolder = file.search(/\/(?:lib|\+types)\//);
	return privateFolder >= 0
		? file.slice(0, privateFolder)
		: path.posix.dirname(file);
}

// Paths are relative to the app's source root. Both supported aliases and
// relative imports resolve to the same logical capability in the two examples.
export function checkFile(file, code, reference = false) {
	const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
	const findings = [];
	function report(node, message) {
		const { line } = source.getLineAndCharacterOfPosition(
			node.getStart(source),
		);
		findings.push(`${file}:${line + 1} ${message}`);
	}
	const store = /^routes\/.*\.(?:store|slice)\.ts$/.test(file);
	function checkImport(node, value) {
		const local = value.startsWith("~/")
			? value.slice(2)
			: value.startsWith(".")
				? path.posix.join(path.posix.dirname(file), value)
				: "";
		const appDependency =
			/^(?:react-router(?:-dom)?|zustand|@tanstack\/[^/]+)(?:\/|$)/.test(value);
		if (
			file.startsWith("lib/ui/") &&
			(appDependency || (local && !local.startsWith("lib/ui/")))
		) {
			report(node, "UI primitives import only their own capability.");
		}
		if (
			file.startsWith("routes/") &&
			value === "zustand" &&
			ts.isImportDeclaration(node)
		) {
			const imports = node.importClause?.namedBindings;
			if (
				imports &&
				(ts.isNamespaceImport(imports) ||
					imports.elements.some(
						(binding) =>
							(binding.propertyName ?? binding.name).text === "create",
					))
			) {
				report(node, "Build route stores with a vanilla store factory.");
			}
		}
		const owner = routeOwner(local);
		const registered =
			file === "routes.ts" && /(?:\.route|\/routes)(?:\.ts)?$/.test(local);
		if (owner && owner !== routeOwner(file) && !registered) {
			report(node, "Share route-private code through a named lib capability.");
		}
		if (
			reference &&
			local.startsWith("lib/preferences/") &&
			local.endsWith(".store") &&
			!file.startsWith("lib/preferences/")
		) {
			report(node, "Use the settings hooks and ports.");
		}
		if (/\.service(?:\.[jt]sx?)?$/.test(local) && file !== "services.ts") {
			report(
				node,
				"Import service getters from the composition root and domain types from their schema.",
			);
		}
		if (/\.tsx$/.test(file) && /^services(?:\.ts)?$/.test(local)) {
			report(node, "Bind services in a feature hook or dependency factory.");
		}
		if (
			store &&
			(value.startsWith("@tanstack/react-query") ||
				local === "services" ||
				local.startsWith("lib/query/") ||
				local === "lib/ui/media-query" ||
				(local.startsWith("lib/") && local.endsWith(".store")))
		) {
			report(node, "Supply route store dependencies through ports.");
		}
		if (file.endsWith(".slice.ts") && local.endsWith(".slice")) {
			report(node, "Wire sibling slices in the store factory.");
		}
		if (
			value === "@react-router/dev/routes" &&
			path.posix.basename(file) !== "routes.ts"
		) {
			report(node, "Keep route configuration imports in routes.ts.");
		}
	}

	const mutationHooks = new Set();
	for (const statement of source.statements) {
		if (
			!ts.isImportDeclaration(statement) ||
			statement.moduleSpecifier.text !== "@tanstack/react-query"
		) {
			continue;
		}
		const bindings = statement.importClause?.namedBindings;
		if (!bindings) {
			continue;
		}
		if (ts.isNamespaceImport(bindings)) {
			mutationHooks.add(`${bindings.name.text}.useMutation`);
		} else {
			for (const binding of bindings.elements) {
				if ((binding.propertyName ?? binding.name).text === "useMutation") {
					mutationHooks.add(binding.name.text);
				}
			}
		}
	}

	function visit(node) {
		if (
			ts.isCallExpression(node) &&
			mutationHooks.has(node.expression.getText(source))
		) {
			const options = node.arguments[0];
			if (options && ts.isObjectLiteralExpression(options)) {
				report(node, "Build mutation options in a named module-level factory.");
			}
		}
		if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
			if (node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
				checkImport(node, node.moduleSpecifier.text);
			}
		} else if (
			ts.isCallExpression(node) &&
			node.expression.kind === ts.SyntaxKind.ImportKeyword
		) {
			if (node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
				checkImport(node, node.arguments[0].text);
			}
		} else if (
			store &&
			ts.isTypeReferenceNode(node) &&
			/^(?:HTMLElement|HTML\w+Element|Element|Node|RefObject|React\.RefObject)$/.test(
				node.typeName.getText(source),
			)
		) {
			report(node, "Keep DOM references in the focus scope.");
		} else if (reference && ts.isIdentifier(node)) {
			if (
				["localStorage", "sessionStorage"].includes(node.text) &&
				!file.startsWith("lib/preferences/")
			) {
				report(node, "Access storage through the preferences adapter.");
			}
			if (node.text === "matchMedia" && file !== "lib/ui/media-query.ts") {
				report(node, "Use the media query adapter.");
			}
		}
		ts.forEachChild(node, visit);
	}
	visit(source);
	return findings;
}

if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(process.argv[1]).href
) {
	const reference = process.argv.includes("--reference");
	const roots = reference ? ["src", "framework/src"] : ["src"];
	for (const root of roots) {
		const files = ts.sys.readDirectory(
			root,
			[".ts", ".tsx"],
			["**/*.test.*", "**/__tests__/**"],
		);
		if (!files.length) {
			throw new Error(`No application sources under ${root}`);
		}
		for (const file of files) {
			const findings = checkFile(
				path.relative(root, file).split(path.sep).join("/"),
				readFileSync(file, "utf8"),
				reference,
			);
			for (const message of findings) {
				console.error(`${root}/${message}`);
			}
			if (findings.length) {
				process.exitCode = 1;
			}
		}
	}
}
