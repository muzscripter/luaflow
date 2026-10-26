import { XMLParser } from 'fast-xml-parser';
import {
  LIMITS,
  sideFor,
  UnsupportedProjectError,
  type InstanceNode,
  type ProjectSnapshot,
  type ScriptClass,
  type SourceScript,
} from '../model.js';

/**
 * Reads Roblox XML place (.rbxlx) and model (.rbxmx) files. Binary .rbxl/.rbxm files are
 * rejected with a message explaining how to export XML from Studio.
 */

const SCRIPT_CLASSES = new Set<ScriptClass>(['Script', 'LocalScript', 'ModuleScript']);
const ARRAY_TAGS = new Set([
  'Item',
  'string',
  'ProtectedString',
  'bool',
  'token',
  'int',
  'int64',
  'float',
  'double',
  'BinaryString',
  'Content',
  'Ref',
]);

interface XmlProperty {
  '@_name'?: string;
  '#text'?: string | number | boolean;
  __cdata?: string | string[];
}

interface XmlItem {
  '@_class'?: string;
  '@_referent'?: string;
  Properties?: Record<string, XmlProperty[] | undefined>;
  Item?: XmlItem[];
}

function propertyText(prop: XmlProperty | undefined): string | undefined {
  if (!prop) {
    return undefined;
  }
  if (prop.__cdata !== undefined) {
    return Array.isArray(prop.__cdata) ? prop.__cdata.join('') : prop.__cdata;
  }
  const text = prop['#text'];
  return text === undefined ? '' : String(text);
}

function findProperty(item: XmlItem, tag: string, name: string): XmlProperty | undefined {
  return item.Properties?.[tag]?.find((prop) => prop['@_name'] === name);
}

export function looksLikeBinaryRoblox(input: Buffer): boolean {
  return input.subarray(0, 8).toString('latin1') === '<roblox!';
}

export function parseRobloxXml(input: Buffer, format: 'rbxlx' | 'rbxmx'): ProjectSnapshot {
  if (input.length > LIMITS.maxInputBytes) {
    throw new UnsupportedProjectError('too_large', 'The file is larger than the 50 MB limit.');
  }
  if (looksLikeBinaryRoblox(input)) {
    throw new UnsupportedProjectError(
      'binary_place_file',
      'This is a binary place file. In Roblox Studio use File → Save to File As and choose the XML format (.rbxlx), then upload that file.',
    );
  }
  const text = input.toString('utf8');
  const head = text.slice(0, 4096);
  if (!/<roblox[\s>]/.test(head)) {
    throw new UnsupportedProjectError(
      'unrecognized_format',
      'This does not look like a Roblox XML place or model file.',
    );
  }
  // Roblox never emits DTDs; refusing them rules out entity-expansion tricks entirely.
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) {
    throw new UnsupportedProjectError('malformed', 'Files with DTD declarations are not accepted.');
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    cdataPropName: '__cdata',
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: false,
    processEntities: true,
    htmlEntities: false,
    isArray: (tagName) => ARRAY_TAGS.has(tagName),
    // Each instance level nests two tags (Item and Properties). Real places stay far below this.
    maxNestedTags: 1000,
  });

  let document: { roblox?: { Item?: XmlItem[] } };
  try {
    document = parser.parse(text) as typeof document;
  } catch {
    throw new UnsupportedProjectError('malformed', 'The XML in this file could not be read.');
  }
  const roots = document.roblox?.Item ?? [];
  if (roots.length === 0) {
    throw new UnsupportedProjectError('empty', 'The file does not contain any instances.');
  }

  const instances: InstanceNode[] = [];
  const scripts: SourceScript[] = [];
  const warnings: string[] = [];
  let oversized = 0;
  let counter = 0;

  // Iterative walk: deeply nested models must not overflow the stack.
  const stack: { item: XmlItem; parentId: string | null; parentPath: string }[] = roots
    .slice()
    .reverse()
    .map((item) => ({ item, parentId: null, parentPath: '' }));

  while (stack.length > 0) {
    const entry = stack.pop();
    if (!entry) {
      break;
    }
    const { item, parentId, parentPath } = entry;
    if (instances.length >= LIMITS.maxInstances) {
      throw new UnsupportedProjectError(
        'too_many_instances',
        `The file has more than ${LIMITS.maxInstances.toLocaleString('en-US')} instances.`,
      );
    }
    const className = item['@_class'] ?? 'Unknown';
    const name = propertyText(findProperty(item, 'string', 'Name')) ?? className;
    const id = item['@_referent'] ?? `node-${++counter}`;
    const path = parentPath ? `${parentPath}.${name}` : name;
    instances.push({ id, className, name, path, parentId });

    if (SCRIPT_CLASSES.has(className as ScriptClass)) {
      const scriptClass = className as ScriptClass;
      const source =
        propertyText(findProperty(item, 'ProtectedString', 'Source')) ??
        propertyText(findProperty(item, 'string', 'Source')) ??
        '';
      const disabledProp = propertyText(findProperty(item, 'bool', 'Disabled'));
      const enabledProp = propertyText(findProperty(item, 'bool', 'Enabled'));
      const runContextText = propertyText(findProperty(item, 'token', 'RunContext'));
      const disabled = disabledProp === 'true' || enabledProp === 'false';
      if (Buffer.byteLength(source, 'utf8') > LIMITS.maxScriptBytes) {
        oversized++;
      }
      if (scripts.length < LIMITS.maxScripts) {
        scripts.push({
          id,
          className: scriptClass,
          name,
          path,
          side: sideFor(
            scriptClass,
            path,
            runContextText === undefined ? undefined : Number(runContextText),
          ),
          disabled,
          source: Buffer.byteLength(source, 'utf8') > LIMITS.maxScriptBytes ? '' : source,
        });
      }
    }

    const children = item.Item ?? [];
    for (let i = children.length - 1; i >= 0; i--) {
      const child = children[i];
      if (child) {
        stack.push({ item: child, parentId: id, parentPath: path });
      }
    }
  }

  if (oversized > 0) {
    warnings.push(
      `${oversized} script${oversized === 1 ? ' is' : 's are'} larger than 2 MB and ${oversized === 1 ? 'was' : 'were'} not analyzed.`,
    );
  }
  if (scripts.length >= LIMITS.maxScripts) {
    warnings.push(
      `Only the first ${LIMITS.maxScripts.toLocaleString('en-US')} scripts were analyzed.`,
    );
  }
  return { format, instances, scripts, warnings };
}
