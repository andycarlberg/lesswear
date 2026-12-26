import { join, resolve } from "node:path";
import { parseSync } from "vite";

const ROOT_DIR = resolve(".");
const SRC_DIR = join(ROOT_DIR, "src");

export interface ModuleBoundaryReference {
  readonly statement: string;
  readonly specifier: string | null;
  readonly dynamicPrefix?: string | null;
  readonly isReExport: boolean;
  readonly isTypeOnly: boolean;
  readonly isDynamicImport: boolean;
  readonly isGlobImport?: boolean;
}

export interface PurifiedDataSyntaxFlags {
  readonly hasDynamicImport: boolean;
  readonly hasExportedFunction: boolean;
  readonly hasDeclaredFunction: boolean;
  readonly hasExportedClass: boolean;
  readonly hasDeclaredClass: boolean;
  readonly hasArrowFunction: boolean;
  readonly hasMutableExport: boolean;
  readonly hasDisallowedCallOrConstructor: boolean;
}

export function collectPatternBindingNames(
  pattern: unknown,
  out: Set<string>,
): void {
  if (pattern === null || typeof pattern !== "object") {
    return;
  }
  const record = pattern as Record<string, unknown>;
  switch (record.type) {
    case "Identifier":
      if (typeof record.name === "string") {
        out.add(record.name);
      }
      break;
    case "ObjectPattern":
      if (Array.isArray(record.properties)) {
        for (const prop of record.properties) {
          if (prop !== null && typeof prop === "object") {
            const propRec = prop as Record<string, unknown>;
            collectPatternBindingNames(
              propRec.type === "RestElement" ? propRec.argument : propRec.value,
              out,
            );
          }
        }
      }
      break;
    case "ArrayPattern":
      if (Array.isArray(record.elements)) {
        for (const elem of record.elements) {
          collectPatternBindingNames(elem, out);
        }
      }
      break;
    case "RestElement":
      collectPatternBindingNames(record.argument, out);
      break;
    case "AssignmentPattern":
      collectPatternBindingNames(record.left, out);
      break;
  }
}

export function collectPurifiedDataSyntaxFlags(
  filename: string,
  rawSource: string,
): PurifiedDataSyntaxFlags {
  const { program, errors } = parseSync(filename, rawSource);
  if (errors.length > 0) {
    throw new Error(
      `Failed to parse ${filename} for data purity check: ${errors[0]?.message ?? "unknown parse error"}`,
    );
  }

  let hasDynamicImport = false;
  let hasExportedFunction = false;
  let hasDeclaredFunction = false;
  let hasExportedClass = false;
  let hasDeclaredClass = false;
  let hasArrowFunction = false;
  let hasMutableExport = false;
  let hasDisallowedCallOrConstructor = false;
  const ALLOWED_PURE_OBJECT_METHODS = new Set([
    "values",
    "keys",
    "entries",
    "freeze",
    "fromEntries",
  ]);

  const isImportMetaGlobCallee = (callee: unknown): boolean => {
    if (callee === null || typeof callee !== "object") {
      return false;
    }
    const calleeRec = callee as Record<string, unknown>;
    if (calleeRec.type !== "MemberExpression") {
      return false;
    }
    const obj = calleeRec.object as Record<string, unknown> | undefined;
    const prop = calleeRec.property as Record<string, unknown> | undefined;
    const meta = obj?.meta as Record<string, unknown> | undefined;
    const metaProp = obj?.property as Record<string, unknown> | undefined;
    return (
      obj?.type === "MetaProperty" &&
      meta?.type === "Identifier" &&
      meta.name === "import" &&
      metaProp?.type === "Identifier" &&
      metaProp.name === "meta" &&
      prop?.type === "Identifier" &&
      prop.name === "glob"
    );
  };

  const isAllowedPureObjectCall = (callee: unknown): boolean => {
    if (callee === null || typeof callee !== "object") {
      return false;
    }
    const calleeRec = callee as Record<string, unknown>;
    if (calleeRec.type !== "MemberExpression" || calleeRec.computed === true) {
      return false;
    }
    const obj = calleeRec.object as Record<string, unknown> | undefined;
    const prop = calleeRec.property as Record<string, unknown> | undefined;
    return (
      obj?.type === "Identifier" &&
      obj.name === "Object" &&
      prop?.type === "Identifier" &&
      typeof prop.name === "string" &&
      ALLOWED_PURE_OBJECT_METHODS.has(prop.name)
    );
  };

  const mutableTopLevelBindings = new Set<string>();
  const programBody = (program as unknown as Record<string, unknown>).body;
  if (Array.isArray(programBody)) {
    for (const stmt of programBody) {
      if (stmt !== null && typeof stmt === "object") {
        const stmtRec = stmt as Record<string, unknown>;
        if (
          stmtRec.type === "VariableDeclaration" &&
          (stmtRec.kind === "let" || stmtRec.kind === "var") &&
          Array.isArray(stmtRec.declarations)
        ) {
          for (const decl of stmtRec.declarations) {
            if (decl !== null && typeof decl === "object") {
              collectPatternBindingNames(
                (decl as Record<string, unknown>).id,
                mutableTopLevelBindings,
              );
            }
          }
        }
      }
    }
  }

  const visit = (node: unknown, parentType: string | null): void => {
    if (node === null || typeof node !== "object") {
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        visit(item, parentType);
      }
      return;
    }
    const record = node as Record<string, unknown>;
    const nodeType = typeof record.type === "string" ? record.type : null;
    const isDirectExport =
      parentType === "ExportNamedDeclaration" ||
      parentType === "ExportDefaultDeclaration";

    if (nodeType === "ImportExpression") {
      hasDynamicImport = true;
    } else if (nodeType === "NewExpression") {
      const callee = record.callee as Record<string, unknown> | undefined;
      if (!(callee?.type === "Identifier" && callee.name === "Set")) {
        hasDisallowedCallOrConstructor = true;
      }
    } else if (nodeType === "CallExpression") {
      if (
        !isImportMetaGlobCallee(record.callee) &&
        !isAllowedPureObjectCall(record.callee)
      ) {
        hasDisallowedCallOrConstructor = true;
      }
    } else if (
      nodeType === "FunctionDeclaration" ||
      nodeType === "FunctionExpression"
    ) {
      if (isDirectExport) {
        hasExportedFunction = true;
      } else {
        hasDeclaredFunction = true;
      }
    } else if (
      nodeType === "ClassDeclaration" ||
      nodeType === "ClassExpression"
    ) {
      if (isDirectExport) {
        hasExportedClass = true;
      } else {
        hasDeclaredClass = true;
      }
    } else if (nodeType === "ArrowFunctionExpression") {
      hasArrowFunction = true;
    } else if (
      nodeType === "VariableDeclaration" &&
      parentType === "ExportNamedDeclaration" &&
      (record.kind === "let" || record.kind === "var")
    ) {
      hasMutableExport = true;
    } else if (
      nodeType === "ExportNamedDeclaration" &&
      record.source == null &&
      Array.isArray(record.specifiers)
    ) {
      for (const spec of record.specifiers) {
        if (spec !== null && typeof spec === "object") {
          const local = (spec as Record<string, unknown>).local as
            | Record<string, unknown>
            | undefined;
          if (
            local?.type === "Identifier" &&
            typeof local.name === "string" &&
            mutableTopLevelBindings.has(local.name)
          ) {
            hasMutableExport = true;
          }
        }
      }
    } else if (
      nodeType === "ExportDefaultDeclaration" &&
      record.declaration !== null &&
      typeof record.declaration === "object"
    ) {
      const decl = record.declaration as Record<string, unknown>;
      if (
        decl.type === "Identifier" &&
        typeof decl.name === "string" &&
        mutableTopLevelBindings.has(decl.name)
      ) {
        hasMutableExport = true;
      }
    }

    for (const value of Object.values(record)) {
      visit(value, nodeType);
    }
  };

  visit(program, null);
  return {
    hasDynamicImport,
    hasExportedFunction,
    hasDeclaredFunction,
    hasExportedClass,
    hasDeclaredClass,
    hasArrowFunction,
    hasMutableExport,
    hasDisallowedCallOrConstructor,
  };
}

export function extractStaticModuleSpecifier(node: unknown): string | null {
  if (node === null || typeof node !== "object") {
    return null;
  }
  const record = node as Record<string, unknown>;
  if (record.type === "Literal" && typeof record.value === "string") {
    return record.value;
  }
  if (
    record.type === "TemplateLiteral" &&
    Array.isArray(record.expressions) &&
    record.expressions.length === 0 &&
    Array.isArray(record.quasis) &&
    record.quasis.length === 1
  ) {
    const quasi = record.quasis[0] as Record<string, unknown> | undefined;
    const value = quasi?.value as Record<string, unknown> | undefined;
    if (typeof value?.cooked === "string") {
      return value.cooked;
    }
    if (typeof value?.raw === "string") {
      return value.raw;
    }
  }
  return null;
}

export function sliceAstNode(
  rawSource: string,
  record: Record<string, unknown>,
): string {
  if (typeof record.start === "number" && typeof record.end === "number") {
    return rawSource.slice(record.start, record.end).trim();
  }
  return "";
}

export function areAllExportSpecifiersTypeOnly(specifiers: unknown): boolean {
  if (!Array.isArray(specifiers) || specifiers.length === 0) {
    return false;
  }
  return specifiers.every(
    (entry) =>
      entry !== null &&
      typeof entry === "object" &&
      (entry as Record<string, unknown>).type === "ExportSpecifier" &&
      (entry as Record<string, unknown>).exportKind === "type",
  );
}

export function isImportMetaGlobCall(callee: unknown): boolean {
  if (callee === null || typeof callee !== "object") {
    return false;
  }
  const member = callee as Record<string, unknown>;
  if (member.type !== "MemberExpression") {
    return false;
  }
  const obj = member.object as Record<string, unknown> | undefined;
  if (obj?.type !== "MetaProperty") {
    return false;
  }
  const meta = obj.meta as Record<string, unknown> | undefined;
  const metaProp = obj.property as Record<string, unknown> | undefined;
  if (meta?.name !== "import" || metaProp?.name !== "meta") {
    return false;
  }
  const prop = member.property as Record<string, unknown> | undefined;
  if (member.computed === true) {
    return prop?.type === "Literal" && prop.value === "glob";
  }
  return prop?.type === "Identifier" && prop.name === "glob";
}

export function extractStaticGlobPatterns(arg: unknown): string[] | null {
  const single = extractStaticModuleSpecifier(arg);
  if (single !== null) {
    return [single];
  }
  if (arg === null || typeof arg !== "object") {
    return null;
  }
  const record = arg as Record<string, unknown>;
  if (
    record.type !== "ArrayExpression" ||
    !Array.isArray(record.elements) ||
    record.elements.length === 0
  ) {
    return null;
  }
  const patterns: string[] = [];
  for (const elem of record.elements) {
    const pattern = extractStaticModuleSpecifier(elem);
    if (pattern === null) {
      return null;
    }
    patterns.push(pattern);
  }
  return patterns;
}

export function getGlobStaticPrefix(pattern: string): string {
  const wildcardMatch = pattern.search(/[*?[{]/);
  if (wildcardMatch === -1) {
    return pattern;
  }
  const rawPrefix = pattern.slice(0, wildcardMatch);
  const lastSlash = rawPrefix.lastIndexOf("/");
  if (lastSlash === -1) {
    return ".";
  }
  return rawPrefix.slice(0, lastSlash + 1);
}

export function collectModuleBoundaryReferences(
  filename: string,
  rawSource: string,
): ModuleBoundaryReference[] {
  const { program, errors } = parseSync(filename, rawSource);
  if (errors.length > 0) {
    throw new Error(
      `Failed to parse ${filename} for module boundary check: ${errors[0]?.message ?? "unknown parse error"}`,
    );
  }
  const refs: ModuleBoundaryReference[] = [];

  const visit = (node: unknown): void => {
    if (node === null || typeof node !== "object") {
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        visit(item);
      }
      return;
    }
    const record = node as Record<string, unknown>;

    if (record.type === "ImportDeclaration") {
      const specifier = extractStaticModuleSpecifier(record.source);
      if (specifier) {
        refs.push({
          statement: sliceAstNode(rawSource, record),
          specifier,
          isReExport: false,
          isTypeOnly: record.importKind === "type",
          isDynamicImport: false,
        });
      }
    } else if (record.type === "ExportNamedDeclaration" && record.source) {
      const specifier = extractStaticModuleSpecifier(record.source);
      if (specifier) {
        refs.push({
          statement: sliceAstNode(rawSource, record),
          specifier,
          isReExport: true,
          isTypeOnly:
            record.exportKind === "type" ||
            areAllExportSpecifiersTypeOnly(record.specifiers),
          isDynamicImport: false,
        });
      }
    } else if (record.type === "ExportAllDeclaration") {
      const specifier = extractStaticModuleSpecifier(record.source);
      if (specifier) {
        refs.push({
          statement: sliceAstNode(rawSource, record),
          specifier,
          isReExport: true,
          isTypeOnly: record.exportKind === "type",
          isDynamicImport: false,
        });
      }
    } else if (record.type === "ImportExpression") {
      const specifier = extractStaticModuleSpecifier(record.source);
      let dynamicPrefix: string | null = null;
      if (
        specifier === null &&
        record.source !== null &&
        typeof record.source === "object"
      ) {
        const src = record.source as Record<string, unknown>;
        if (
          src.type === "TemplateLiteral" &&
          Array.isArray(src.quasis) &&
          src.quasis.length > 0
        ) {
          const firstQuasi = src.quasis[0] as
            | Record<string, unknown>
            | undefined;
          const value = firstQuasi?.value as
            | Record<string, unknown>
            | undefined;
          const prefix =
            typeof value?.cooked === "string"
              ? value.cooked
              : typeof value?.raw === "string"
                ? value.raw
                : null;
          if (prefix && prefix.length > 0) {
            dynamicPrefix = prefix;
          }
        }
      }
      refs.push({
        statement: sliceAstNode(rawSource, record),
        specifier,
        dynamicPrefix,
        isReExport: false,
        isTypeOnly: false,
        isDynamicImport: true,
      });
    } else if (
      record.type === "CallExpression" &&
      isImportMetaGlobCall(record.callee)
    ) {
      const args = Array.isArray(record.arguments) ? record.arguments : [];
      const patterns = extractStaticGlobPatterns(args[0]);
      if (patterns === null) {
        refs.push({
          statement: sliceAstNode(rawSource, record),
          specifier: null,
          isReExport: false,
          isTypeOnly: false,
          isDynamicImport: true,
          isGlobImport: true,
        });
      } else {
        for (const pattern of patterns) {
          if (pattern.startsWith("!")) {
            continue;
          }
          refs.push({
            statement: sliceAstNode(rawSource, record),
            specifier: pattern,
            isReExport: false,
            isTypeOnly: false,
            isDynamicImport: false,
            isGlobImport: true,
          });
        }
      }
    } else if (record.type === "TSImportType") {
      const specifier = extractStaticModuleSpecifier(record.source);
      if (specifier) {
        refs.push({
          statement: sliceAstNode(rawSource, record),
          specifier,
          isReExport: false,
          isTypeOnly: true,
          isDynamicImport: false,
        });
      }
    } else if (
      record.type === "TSImportEqualsDeclaration" &&
      record.moduleReference !== null &&
      typeof record.moduleReference === "object" &&
      (record.moduleReference as Record<string, unknown>).type ===
        "TSExternalModuleReference"
    ) {
      const specifier = extractStaticModuleSpecifier(
        (record.moduleReference as Record<string, unknown>).expression,
      );
      if (specifier) {
        refs.push({
          statement: sliceAstNode(rawSource, record),
          specifier,
          isReExport: false,
          isTypeOnly: record.importKind === "type",
          isDynamicImport: false,
        });
      }
    }

    for (const value of Object.values(record)) {
      visit(value);
    }
  };

  visit(program);
  return refs;
}

export function resolveSrcImportTarget(
  fromFile: string,
  specifier: string,
): string | null {
  if (specifier.startsWith("@/")) {
    return resolve(SRC_DIR, specifier.slice(2));
  }
  if (
    specifier === "." ||
    specifier === ".." ||
    specifier.startsWith("./") ||
    specifier.startsWith("../")
  ) {
    return resolve(fromFile, "..", specifier);
  }
  return null;
}

export function getRelativePathWithin(
  targetPath: string,
  dirPath: string,
): string | null {
  const normalizedTarget = targetPath.replace(/\\/g, "/");
  const normalizedDir = dirPath.replace(/\\/g, "/").replace(/\/+$/, "");
  if (normalizedTarget === normalizedDir) {
    return "";
  }
  if (normalizedTarget.startsWith(`${normalizedDir}/`)) {
    return normalizedTarget.slice(normalizedDir.length + 1);
  }
  return null;
}

export function isWithinOrEqualDir(
  targetPath: string,
  dirPath: string,
): boolean {
  return getRelativePathWithin(targetPath, dirPath) !== null;
}

export function normalizeTsSubpath(
  targetPath: string,
  dirPath: string,
): string {
  const rel = getRelativePathWithin(targetPath, dirPath);
  return (rel ?? "").replace(/\.(?:[cm]?[jt]s|tsx)$/, "");
}

export function collectStorageProviderBoundaryViolations(
  fromFile: string,
  rawSource: string,
  providerDir: string,
  syncSeamFiles: readonly string[],
): string[] {
  if (syncSeamFiles.includes(fromFile)) {
    return [];
  }
  const violations: string[] = [];
  for (const ref of collectModuleBoundaryReferences(fromFile, rawSource)) {
    if (ref.isGlobImport) {
      if (ref.specifier === null) {
        violations.push(
          `storageProviders import found in ${fromFile}; unverifiable import.meta.glob() is disallowed: ${ref.statement}`,
        );
        continue;
      }
      const prefix = getGlobStaticPrefix(ref.specifier);
      const hasWildcard = prefix !== ref.specifier;
      const resolvedPrefix = resolveSrcImportTarget(fromFile, prefix);
      const targetsProvider =
        /(?:^|\/)storageProviders(?:\/|$)/.test(ref.specifier) ||
        (resolvedPrefix !== null &&
          (isWithinOrEqualDir(resolvedPrefix, providerDir) ||
            (hasWildcard && isWithinOrEqualDir(providerDir, resolvedPrefix))));
      if (targetsProvider) {
        violations.push(
          `storageProviders import found in ${fromFile}; only storageProviders/index.ts and useStorageSync.ts may import it: ${ref.specifier}`,
        );
      }
      continue;
    }
    const candidateSpecifier = ref.specifier ?? ref.dynamicPrefix ?? null;
    if (candidateSpecifier === null) {
      continue;
    }
    const resolvedTarget = resolveSrcImportTarget(fromFile, candidateSpecifier);
    const targetsProvider =
      (resolvedTarget !== null &&
        isWithinOrEqualDir(resolvedTarget, providerDir)) ||
      /(?:^|\/)storageProviders(?:\/|$)/.test(candidateSpecifier);
    if (targetsProvider) {
      violations.push(
        `storageProviders import found in ${fromFile}; only storageProviders/index.ts and useStorageSync.ts may import it: ${candidateSpecifier}`,
      );
    }
  }
  return violations;
}

export function collectPurifiedDataViolations(
  relPath: string,
  fromFile: string,
  rawSource: string,
  dataDir: string,
): string[] {
  const violations: string[] = [];
  const syntaxFlags = collectPurifiedDataSyntaxFlags(relPath, rawSource);
  const refs = collectModuleBoundaryReferences(relPath, rawSource);

  if (syntaxFlags.hasDynamicImport || refs.some((ref) => ref.isDynamicImport)) {
    violations.push(`${relPath}: must not use dynamic import()`);
  }

  for (const ref of refs) {
    if (ref.isGlobImport) {
      violations.push(`${relPath}: must not use import.meta.glob()`);
      if (ref.specifier === null) {
        continue;
      }
    }
    if (ref.specifier === null) {
      continue;
    }
    const { statement, specifier, isTypeOnly } = ref;
    const resolvedTarget = resolveSrcImportTarget(fromFile, specifier);

    if (
      /(?:@\/|\.\.\/)+(?:lib|hooks|components)(?:\/|$)/.test(specifier) ||
      (resolvedTarget !== null &&
        (["lib", "hooks", "components"] as const).some((dir) =>
          isWithinOrEqualDir(resolvedTarget, join(SRC_DIR, dir)),
        ))
    ) {
      violations.push(
        `${relPath}: must not import or re-export from lib/, hooks/, or components/: ${specifier}`,
      );
    }

    const isSiblingDataModule =
      resolvedTarget !== null && isWithinOrEqualDir(resolvedTarget, dataDir);

    if (!isSiblingDataModule && !isTypeOnly) {
      violations.push(
        `${relPath}: non-data import or re-export must be type-only: ${statement}`,
      );
    }
  }

  if (syntaxFlags.hasExportedFunction) {
    violations.push(`${relPath}: must not export functions`);
  } else if (syntaxFlags.hasDeclaredFunction) {
    violations.push(`${relPath}: must not declare functions`);
  }
  if (syntaxFlags.hasExportedClass) {
    violations.push(`${relPath}: must not export classes`);
  } else if (syntaxFlags.hasDeclaredClass) {
    violations.push(`${relPath}: must not declare classes`);
  }
  if (syntaxFlags.hasArrowFunction) {
    violations.push(`${relPath}: must not contain arrow functions`);
  }
  if (syntaxFlags.hasMutableExport) {
    violations.push(`${relPath}: must export const data, not mutable let/var`);
  }
  if (syntaxFlags.hasDisallowedCallOrConstructor) {
    violations.push(
      `${relPath}: must not call non-pure runtime functions or constructors`,
    );
  }

  return violations;
}

export function collectSeedingBoundaryViolations(
  relFile: string,
  fromFile: string,
  rawSource: string,
  seedingDir: string,
  dataDir: string,
): string[] {
  const violations: string[] = [];
  const insideSeeding = isWithinOrEqualDir(fromFile, seedingDir);
  const sourceSubpath = insideSeeding
    ? normalizeTsSubpath(fromFile, seedingDir)
    : null;

  for (const ref of collectModuleBoundaryReferences(relFile, rawSource)) {
    const { statement, specifier, isReExport, isTypeOnly, isGlobImport } = ref;
    if (isGlobImport) {
      if (insideSeeding) {
        violations.push(
          `${relFile}: seeding modules must not use import.meta.glob(): ${statement}`,
        );
        continue;
      }
      if (specifier === null) {
        violations.push(
          `${relFile}: unverifiable import.meta.glob() is disallowed: ${statement}`,
        );
        continue;
      }
      const prefix = getGlobStaticPrefix(specifier);
      const hasWildcard = prefix !== specifier;
      const resolvedPrefix = resolveSrcImportTarget(fromFile, prefix);
      if (
        resolvedPrefix !== null &&
        (isWithinOrEqualDir(resolvedPrefix, seedingDir) ||
          (hasWildcard && isWithinOrEqualDir(seedingDir, resolvedPrefix)))
      ) {
        const subpath = normalizeTsSubpath(resolvedPrefix, seedingDir);
        if (hasWildcard || (subpath !== "" && subpath !== "index")) {
          violations.push(
            `${relFile}: must import from the seeding façade (@/lib/seeding) instead of internal module ${specifier}`,
          );
        }
      }
      continue;
    }
    if (specifier === null) {
      if (insideSeeding) {
        violations.push(
          `${relFile}: seeding modules must not use non-static dynamic import(): ${statement}`,
        );
      } else if (ref.dynamicPrefix) {
        const resolvedPrefix = resolveSrcImportTarget(
          fromFile,
          ref.dynamicPrefix,
        );
        if (
          resolvedPrefix !== null &&
          isWithinOrEqualDir(resolvedPrefix, seedingDir)
        ) {
          violations.push(
            `${relFile}: must import from the seeding façade (@/lib/seeding) instead of dynamic internal module ${ref.dynamicPrefix}`,
          );
        }
      }
      continue;
    }
    const resolvedTarget = resolveSrcImportTarget(fromFile, specifier);
    if (!resolvedTarget) {
      if (insideSeeding) {
        if (sourceSubpath === "index") {
          violations.push(
            `${relFile}: seeding façade index.ts must only export from internal seeding modules: ${specifier}`,
          );
        } else {
          violations.push(
            `${relFile}: seeding modules must not import or re-export external packages: ${specifier}`,
          );
        }
      }
      continue;
    }

    if (!insideSeeding) {
      if (isWithinOrEqualDir(resolvedTarget, seedingDir)) {
        const subpath = normalizeTsSubpath(resolvedTarget, seedingDir);
        if (subpath !== "" && subpath !== "index") {
          violations.push(
            `${relFile}: must import from the seeding façade (@/lib/seeding) instead of internal module ${specifier}`,
          );
        }
      }
      continue;
    }

    let isRestrictedDir = false;
    for (const restrictedDir of [
      ["hooks", join(SRC_DIR, "hooks")],
      ["components", join(SRC_DIR, "components")],
      ["storageProviders", join(SRC_DIR, "lib", "storageProviders")],
    ] as const) {
      if (isWithinOrEqualDir(resolvedTarget, restrictedDir[1])) {
        isRestrictedDir = true;
        violations.push(
          `${relFile}: seeding modules must not import or re-export from ${restrictedDir[0]}/: ${specifier}`,
        );
      }
    }

    if (
      isReExport &&
      !isTypeOnly &&
      (isWithinOrEqualDir(resolvedTarget, dataDir) ||
        isWithinOrEqualDir(resolvedTarget, join(SRC_DIR, "types")))
    ) {
      violations.push(
        `${relFile}: seeding modules must not runtime-re-export from data/ or types/: ${specifier}`,
      );
    }

    let isFacadeImport = false;
    if (
      sourceSubpath !== "index" &&
      isWithinOrEqualDir(resolvedTarget, seedingDir)
    ) {
      const targetSubpath = normalizeTsSubpath(resolvedTarget, seedingDir);
      if (targetSubpath === "" || targetSubpath === "index") {
        isFacadeImport = true;
        violations.push(
          `${relFile}: internal seeding modules must not import or re-export the seeding façade: ${specifier}`,
        );
      }
    }

    const inData = isWithinOrEqualDir(resolvedTarget, dataDir);
    const inSeeding = isWithinOrEqualDir(resolvedTarget, seedingDir);
    const inLib = isWithinOrEqualDir(resolvedTarget, join(SRC_DIR, "lib"));
    const inTypes = isWithinOrEqualDir(resolvedTarget, join(SRC_DIR, "types"));
    const dataSubpath = inData
      ? normalizeTsSubpath(resolvedTarget, dataDir)
      : null;
    const seedingSubpath = inSeeding
      ? normalizeTsSubpath(resolvedTarget, seedingDir)
      : null;
    const libSubpath = inLib
      ? normalizeTsSubpath(resolvedTarget, join(SRC_DIR, "lib"))
      : null;
    const typesSubpath = inTypes
      ? normalizeTsSubpath(resolvedTarget, join(SRC_DIR, "types"))
      : null;

    if (
      sourceSubpath === "index" &&
      !inSeeding &&
      !(
        isTypeOnly && isWithinOrEqualDir(resolvedTarget, join(SRC_DIR, "types"))
      ) &&
      !(
        isReExport &&
        !isTypeOnly &&
        (inData || isWithinOrEqualDir(resolvedTarget, join(SRC_DIR, "types")))
      )
    ) {
      violations.push(
        `${relFile}: seeding façade index.ts must only export from internal seeding modules: ${specifier}`,
      );
    }

    if (sourceSubpath === "idAllocation") {
      // idAllocation is a LEAF: it may import only the wardrobe types module.
      // Any runtime import from it (e.g. back into capsuleAssembly) would
      // recreate the cycle the extraction removed.
      if (!inTypes || typesSubpath !== "wardrobe" || !isTypeOnly) {
        violations.push(
          `${relFile}: Stage 1 idAllocation must import only types from @/types/wardrobe: ${specifier}`,
        );
      }
    }

    if (sourceSubpath === "scheduleSizing") {
      if (dataSubpath === "garmentCoaching") {
        violations.push(
          `${relFile}: Stage 1 scheduleSizing must not import or re-export from Stage 2 garmentCoaching: ${specifier}`,
        );
      } else if (
        dataSubpath === "silhouetteCoachingTables" ||
        dataSubpath === "starterCapsule" ||
        seedingSubpath === "silhouetteCoaching" ||
        seedingSubpath === "pipeline" ||
        libSubpath === "styleCoach"
      ) {
        violations.push(
          `${relFile}: Stage 1 scheduleSizing must not import or re-export from Stage 2/3: ${specifier}`,
        );
      } else if (
        (inData &&
          dataSubpath !== "routineOptions" &&
          dataSubpath !== "scheduleSizingTables") ||
        (inLib && !inSeeding) ||
        (inSeeding &&
          seedingSubpath !== "" &&
          seedingSubpath !== "index" &&
          seedingSubpath !== "scheduleSizing") ||
        (!isFacadeImport &&
          !isRestrictedDir &&
          !inData &&
          !inLib &&
          !inSeeding &&
          !(inTypes && typesSubpath === "wardrobe"))
      ) {
        violations.push(
          `${relFile}: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: ${specifier}`,
        );
      }
    }

    if (sourceSubpath === "options" || sourceSubpath === "paletteRecommender") {
      if (
        (sourceSubpath === "options" &&
          ((inData && dataSubpath !== "routineOptions") ||
            (inSeeding &&
              seedingSubpath !== "" &&
              seedingSubpath !== "index" &&
              seedingSubpath !== "options") ||
            (inLib && !inSeeding) ||
            (!isFacadeImport &&
              !isRestrictedDir &&
              !inData &&
              !inLib &&
              !inSeeding &&
              !(inTypes && typesSubpath === "wardrobe")))) ||
        dataSubpath === "scheduleSizingTables" ||
        dataSubpath === "silhouetteCoachingTables" ||
        dataSubpath === "garmentCoaching" ||
        dataSubpath === "garmentMaterials" ||
        dataSubpath === "garmentShoppability" ||
        dataSubpath === "garmentStyling" ||
        dataSubpath === "starterCapsule" ||
        seedingSubpath === "scheduleSizing" ||
        seedingSubpath === "silhouetteCoaching" ||
        seedingSubpath === "pipeline" ||
        (inSeeding &&
          seedingSubpath !== "" &&
          seedingSubpath !== "index" &&
          seedingSubpath !== "options" &&
          seedingSubpath !== "paletteRecommender" &&
          !(
            sourceSubpath === "paletteRecommender" &&
            seedingSubpath === "palettes"
          )) ||
        libSubpath === "styleCoach" ||
        libSubpath === "paletteCohesion" ||
        libSubpath === "seedDrift" ||
        libSubpath === "itemDefaults" ||
        libSubpath === "wardrobeOrder"
      ) {
        violations.push(
          `${relFile}: Stage 0 ${sourceSubpath} must not import or re-export from Stage 1/2/3: ${specifier}`,
        );
      } else if (
        sourceSubpath === "paletteRecommender" &&
        !isFacadeImport &&
        !isRestrictedDir &&
        !(
          (inData && dataSubpath === "paletteRecommenderOptions") ||
          (inLib && !inSeeding && libSubpath === "paletteTuning") ||
          (inSeeding &&
            (seedingSubpath === "options" ||
              seedingSubpath === "paletteRecommender" ||
              seedingSubpath === "palettes")) ||
          (inTypes && typesSubpath === "wardrobe")
        )
      ) {
        violations.push(
          `${relFile}: Stage 0 paletteRecommender must not import or re-export outside Stage 0 allowlist: ${specifier}`,
        );
      }
    }

    if (sourceSubpath === "palettes") {
      const allowed =
        isFacadeImport ||
        isRestrictedDir ||
        (inData &&
          (dataSubpath === "palettes" || dataSubpath === "swatchCatalog")) ||
        (inLib && !inSeeding && libSubpath === "paletteTuning") ||
        (inTypes && typesSubpath === "wardrobe");
      if (!allowed) {
        violations.push(
          `${relFile}: palettes must only import from its color-core allowlist: ${specifier}`,
        );
      }
    }

    if (sourceSubpath === "pipeline") {
      const allowed =
        isFacadeImport ||
        isRestrictedDir ||
        (inData && dataSubpath === "routineOptions") ||
        (inSeeding &&
          (seedingSubpath === "scheduleSizing" ||
            seedingSubpath === "silhouetteCoaching")) ||
        (inTypes && typesSubpath === "wardrobe");
      if (!allowed) {
        violations.push(
          `${relFile}: pipeline must remain color-blind and only import from Stage 1/2 allowlist: ${specifier}`,
        );
      }
    }

    if (sourceSubpath === "silhouetteCoaching") {
      const allowedDataSubpath =
        dataSubpath === "scheduleSizingTables" ||
        dataSubpath === "silhouetteCoachingTables" ||
        dataSubpath === "routineOptions";
      const allowedSeedingSubpath =
        seedingSubpath === "" ||
        seedingSubpath === "index" ||
        seedingSubpath === "scheduleSizing" ||
        seedingSubpath === "silhouetteCoaching";
      if (
        (inData && !allowedDataSubpath) ||
        (inLib && !inSeeding) ||
        (inSeeding && !allowedSeedingSubpath) ||
        (!isFacadeImport &&
          !isRestrictedDir &&
          !inData &&
          !inLib &&
          !inSeeding &&
          !(inTypes && typesSubpath === "wardrobe"))
      ) {
        violations.push(
          `${relFile}: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: ${specifier}`,
        );
      }
    }

    if (sourceSubpath === "swatchIndex") {
      const allowed =
        isFacadeImport ||
        isRestrictedDir ||
        (inData && dataSubpath === "swatchCatalog") ||
        (inTypes && typesSubpath === "wardrobe");
      if (!allowed) {
        violations.push(
          `${relFile}: swatchIndex must only import from @/data/swatchCatalog and @/types/wardrobe: ${specifier}`,
        );
      }
    }

    if (sourceSubpath === "gamutReduction") {
      const allowed =
        isFacadeImport ||
        isRestrictedDir ||
        (inLib && !inSeeding && libSubpath === "color") ||
        (inSeeding &&
          (seedingSubpath === "shoppability" ||
            seedingSubpath === "swatchIndex")) ||
        (inTypes && typesSubpath === "wardrobe") ||
        (isTypeOnly &&
          inData &&
          (dataSubpath === "garmentShoppability" ||
            dataSubpath === "swatchCatalog"));
      if (!allowed) {
        violations.push(
          `${relFile}: Stage 3 gamutReduction must not import or re-export module outside its allowlist: ${specifier}`,
        );
      }
    }

    if (
      sourceSubpath === "shoppability" ||
      sourceSubpath === "stylingRules" ||
      sourceSubpath === "styleCoach" ||
      sourceSubpath === "rackLedger" ||
      sourceSubpath === "slotScoring" ||
      sourceSubpath === "needColors"
    ) {
      const allowedDataSubpath =
        sourceSubpath === "shoppability"
          ? dataSubpath === "garmentCoaching" ||
            dataSubpath === "garmentMaterials" ||
            dataSubpath === "garmentShoppability"
          : sourceSubpath === "stylingRules"
            ? dataSubpath === "garmentCoaching" ||
              dataSubpath === "garmentMaterials" ||
              dataSubpath === "garmentStyling"
            : sourceSubpath === "styleCoach" || sourceSubpath === "needColors"
              ? dataSubpath === "garmentCoaching" ||
                dataSubpath === "garmentMaterials" ||
                dataSubpath === "palettes" ||
                dataSubpath === "scheduleSizingTables" ||
                dataSubpath === "silhouetteCoachingTables" ||
                dataSubpath === "swatchCatalog"
              : dataSubpath === "garmentCoaching" ||
                dataSubpath === "garmentMaterials" ||
                dataSubpath === "scheduleSizingTables" ||
                dataSubpath === "silhouetteCoachingTables";
      const allowedTypeOnlyDataSubpath =
        isTypeOnly &&
        (sourceSubpath === "styleCoach" ||
          sourceSubpath === "slotScoring" ||
          sourceSubpath === "needColors") &&
        dataSubpath === "garmentStyling";
      const allowedLibSubpath =
        sourceSubpath === "slotScoring" || sourceSubpath === "needColors"
          ? libSubpath === "color"
          : (sourceSubpath === "styleCoach" ||
              sourceSubpath === "rackLedger") &&
            (libSubpath === "color" || libSubpath === "garmentPurpose");
      const allowedSeedingSubpath =
        seedingSubpath === "" ||
        seedingSubpath === "index" ||
        seedingSubpath === "shoppability" ||
        (sourceSubpath === "shoppability" &&
          seedingSubpath === "swatchIndex") ||
        (sourceSubpath === "stylingRules" &&
          (seedingSubpath === "stylingRules" ||
            seedingSubpath === "swatchIndex")) ||
        ((sourceSubpath === "slotScoring" ||
          sourceSubpath === "styleCoach" ||
          sourceSubpath === "needColors") &&
          seedingSubpath === "stylingRules") ||
        (sourceSubpath === "styleCoach" &&
          (seedingSubpath === "silhouetteCoaching" ||
            seedingSubpath === "styleCoach" ||
            seedingSubpath === "rackLedger" ||
            seedingSubpath === "slotScoring" ||
            seedingSubpath === "needColors" ||
            seedingSubpath === "gamutReduction")) ||
        (sourceSubpath === "rackLedger" &&
          (seedingSubpath === "silhouetteCoaching" ||
            seedingSubpath === "swatchIndex" ||
            seedingSubpath === "gamutReduction")) ||
        (sourceSubpath === "slotScoring" &&
          (seedingSubpath === "rackLedger" ||
            seedingSubpath === "silhouetteCoaching" ||
            seedingSubpath === "gamutReduction")) ||
        // Issue #155: need-color planning + rotation sits between styleCoach
        // and the rackLedger/slotScoring seams — never upward (no styleCoach,
        // no capsuleAssembly) and styleCoach imports it, never the reverse.
        (sourceSubpath === "needColors" &&
          (seedingSubpath === "rackLedger" ||
            seedingSubpath === "slotScoring" ||
            seedingSubpath === "swatchIndex" ||
            seedingSubpath === "gamutReduction"));

      if (
        dataSubpath === "starterCapsule" ||
        dataSubpath === "paletteRecommenderOptions" ||
        seedingSubpath === "pipeline" ||
        seedingSubpath === "capsuleAssembly" ||
        seedingSubpath === "options" ||
        seedingSubpath === "paletteRecommender" ||
        libSubpath === "paletteCohesion" ||
        libSubpath === "seedDrift" ||
        libSubpath === "itemDefaults" ||
        libSubpath === "wardrobeOrder"
      ) {
        violations.push(
          `${relFile}: Stage 3 ${sourceSubpath} must not import or re-export Stage 0/4 or downstream module: ${specifier}`,
        );
      } else if (
        sourceSubpath === "shoppability" &&
        seedingSubpath === "styleCoach"
      ) {
        violations.push(
          `${relFile}: Stage 3 shoppability must not import or re-export styleCoach: ${specifier}`,
        );
      } else if (
        sourceSubpath === "stylingRules" &&
        seedingSubpath === "styleCoach"
      ) {
        violations.push(
          `${relFile}: Stage 3 stylingRules must not import or re-export styleCoach: ${specifier}`,
        );
      } else if (
        sourceSubpath === "rackLedger" &&
        seedingSubpath === "styleCoach"
      ) {
        violations.push(
          `${relFile}: Stage 3 rackLedger must not import or re-export styleCoach: ${specifier}`,
        );
      } else if (
        sourceSubpath === "slotScoring" &&
        seedingSubpath === "styleCoach"
      ) {
        violations.push(
          `${relFile}: Stage 3 slotScoring must not import or re-export styleCoach: ${specifier}`,
        );
      } else if (
        sourceSubpath === "needColors" &&
        seedingSubpath === "styleCoach"
      ) {
        violations.push(
          `${relFile}: Stage 3 needColors must not import or re-export styleCoach: ${specifier}`,
        );
      } else if (
        (inData && !allowedDataSubpath && !allowedTypeOnlyDataSubpath) ||
        (inLib && !inSeeding && !allowedLibSubpath) ||
        (inSeeding && !allowedSeedingSubpath) ||
        (!inData && !inLib && !inSeeding && !inTypes)
      ) {
        violations.push(
          `${relFile}: Stage 3 ${sourceSubpath} must not import or re-export module outside Stage 3 allowlist: ${specifier}`,
        );
      }
    }

    if (sourceSubpath === "capsuleAssembly") {
      const allowedDataSubpath =
        dataSubpath === "garmentMaterials" ||
        dataSubpath === "palettes" ||
        dataSubpath === "routineOptions" ||
        dataSubpath === "starterCapsule";
      const allowedSeedingSubpath =
        seedingSubpath === "idAllocation" ||
        seedingSubpath === "palettes" ||
        seedingSubpath === "pipeline" ||
        // Issue #145: the CoachSlotRequest slot type is single-homed in the RackLedger seam.
        seedingSubpath === "rackLedger" ||
        seedingSubpath === "scheduleSizing" ||
        seedingSubpath === "silhouetteCoaching" ||
        seedingSubpath === "shoppability" ||
        seedingSubpath === "styleCoach" ||
        // Issue #109: capsuleAssembly mints the dedicated sock pass through
        // the sockItems helper module.
        seedingSubpath === "sockItems" ||
        // Issue #140: the sock reconciliation pass lives in sockSync.
        seedingSubpath === "sockSync";
      const allowed =
        isFacadeImport ||
        isRestrictedDir ||
        (inData && allowedDataSubpath) ||
        (inSeeding && allowedSeedingSubpath) ||
        (inTypes && typesSubpath === "wardrobe");
      if (!allowed) {
        violations.push(
          `${relFile}: Stage 4 capsuleAssembly must not import or re-export module outside Stage 4 allowlist: ${specifier}`,
        );
      }
    }

    if (sourceSubpath === "sockItems") {
      // Issue #109/#157: sockItems may read the schedule sizing coverage
      // table, its own data-only sock tables, the derived swatchIndex
      // lookups, wardrobe types, and capsuleAssembly's id allocator only.
      const allowedDataSubpath =
        dataSubpath === "scheduleSizingTables" ||
        dataSubpath === "sockSeedingTables";
      // Issue #109: sockItems must NOT import capsuleAssembly — the id
      // allocator lives in the lower-level idAllocation module so the
      // seeding dependency graph stays downward-only (no cycle through
      // capsuleAssembly's sock pass).
      const allowedSeedingSubpath =
        seedingSubpath === "idAllocation" || seedingSubpath === "swatchIndex";
      const allowed =
        isFacadeImport ||
        isRestrictedDir ||
        (inData && allowedDataSubpath) ||
        (inSeeding && allowedSeedingSubpath) ||
        (inTypes && typesSubpath === "wardrobe");
      if (!allowed) {
        violations.push(
          `${relFile}: Stage 4 sockItems must not import or re-export module outside the sock seeding allowlist: ${specifier}`,
        );
      }
    }

    if (sourceSubpath === "sockSync") {
      // Issue #140: the sock reconciliation pass reads the sock seeding
      // helpers, the id allocator, and the quantity contract's
      // untouched-group predicate — never capsuleAssembly (the seeding
      // graph stays downward-only through idAllocation, ADR-0003).
      const allowedSeedingSubpath =
        seedingSubpath === "idAllocation" || seedingSubpath === "sockItems";
      const allowedLibSubpath = libSubpath === "sockContract";
      const allowed =
        isFacadeImport ||
        isRestrictedDir ||
        (inSeeding && allowedSeedingSubpath) ||
        (inTypes && typesSubpath === "wardrobe") ||
        (inLib && !inSeeding && allowedLibSubpath);
      if (!allowed) {
        violations.push(
          `${relFile}: Stage 4 sockSync must not import or re-export module outside the sock sync allowlist: ${specifier}`,
        );
      }
    }
  }

  return violations;
}
