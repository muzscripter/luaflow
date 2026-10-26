/**
 * Builds Roblox XML place files for tests and fixtures. Output mirrors what Studio writes for
 * .rbxlx files closely enough for the parser (Item/Properties/ProtectedString with CDATA).
 */

export interface FixtureScript {
  className: 'Script' | 'LocalScript' | 'ModuleScript';
  /** Dot path including the script name, e.g. `ServerScriptService.Shop`. */
  path: string;
  source: string;
  disabled?: boolean;
  runContext?: number;
}

export interface FixtureInstance {
  className: string;
  path: string;
}

interface Node {
  className: string;
  name: string;
  children: Map<string, Node>;
  script?: FixtureScript;
}

const SERVICES: Record<string, string> = {
  Workspace: 'Workspace',
  ServerScriptService: 'ServerScriptService',
  ServerStorage: 'ServerStorage',
  ReplicatedStorage: 'ReplicatedStorage',
  ReplicatedFirst: 'ReplicatedFirst',
  StarterPlayer: 'StarterPlayer',
  StarterPlayerScripts: 'StarterPlayerScripts',
  StarterCharacterScripts: 'StarterCharacterScripts',
  StarterGui: 'StarterGui',
  StarterPack: 'StarterPack',
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cdata(value: string): string {
  return `<![CDATA[${value.replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;
}

export function buildPlaceXml(scripts: FixtureScript[], extra: FixtureInstance[] = []): string {
  const root: Node = { className: 'DataModel', name: 'game', children: new Map() };
  let referent = 0;

  const ensure = (segments: string[], leafClass: string): Node => {
    let node = root;
    segments.forEach((segment, index) => {
      let child = node.children.get(segment);
      if (!child) {
        const isLeaf = index === segments.length - 1;
        child = {
          className: isLeaf ? leafClass : (SERVICES[segment] ?? 'Folder'),
          name: segment,
          children: new Map(),
        };
        node.children.set(segment, child);
      }
      node = child;
    });
    return node;
  };

  for (const instance of extra) {
    ensure(instance.path.split('.'), instance.className);
  }
  for (const script of scripts) {
    const node = ensure(script.path.split('.'), script.className);
    node.className = script.className;
    node.script = script;
  }

  const render = (node: Node, indent: string): string => {
    const props = [`${indent}\t\t<string name="Name">${escapeXml(node.name)}</string>`];
    if (node.script) {
      props.push(
        `${indent}\t\t<bool name="Disabled">${node.script.disabled ? 'true' : 'false'}</bool>`,
      );
      if (node.script.runContext !== undefined) {
        props.push(`${indent}\t\t<token name="RunContext">${node.script.runContext}</token>`);
      }
      props.push(
        `${indent}\t\t<ProtectedString name="Source">${cdata(node.script.source)}</ProtectedString>`,
      );
    }
    const children = [...node.children.values()]
      .map((child) => render(child, `${indent}\t`))
      .join('\n');
    return [
      `${indent}<Item class="${escapeXml(node.className)}" referent="RBX${(++referent).toString(16).toUpperCase().padStart(8, '0')}">`,
      `${indent}\t<Properties>`,
      ...props,
      `${indent}\t</Properties>`,
      ...(children ? [children] : []),
      `${indent}</Item>`,
    ].join('\n');
  };

  const body = [...root.children.values()].map((child) => render(child, '\t')).join('\n');
  return `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
\t<Meta name="ExplicitAutoJoints">true</Meta>
${body}
</roblox>
`;
}
