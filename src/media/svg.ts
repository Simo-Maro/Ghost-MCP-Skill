interface XmlElement {
  rawName: string;
  localName: string;
  prefix: string | null;
  attrs: Array<{ rawName: string; prefix: string | null; localName: string; value: string }>;
  children: Array<XmlElement | string>;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';

const STRIPPABLE_METADATA_ELEMENTS = new Set(['metadata', 'title', 'desc']);
const STRIPPABLE_EDITOR_PREFIXES = new Set([
  'inkscape',
  'sodipodi',
  'rdf',
  'cc',
  'dc',
  'i',
  'x',
  'sketch',
  'figma',
  'serif',
]);
const STRIPPABLE_EDITOR_NS_URIS = new Set([
  'http://www.inkscape.org/namespaces/inkscape',
  'http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd',
  'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
  'http://creativecommons.org/ns#',
  'http://purl.org/dc/elements/1.1/',
  'http://ns.adobe.com/AdobeIllustrator/10.0/',
  'http://ns.adobe.com/AdobeSVGViewerExtensions/3.0/',
  'http://ns.adobe.com/Extensibility/1.0/',
  'http://ns.adobe.com/Graphs/1.0/',
  'http://ns.adobe.com/Variables/1.0/',
  'http://ns.adobe.com/SaveForWeb/1.0/',
  'http://ns.adobe.com/XPath/1.0/',
  'http://www.bohemiancoding.com/sketch/ns',
  'http://www.serif.com/',
]);

const FORBIDDEN_ELEMENTS = new Set([
  'script',
  'style',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'applet',
  'audio',
  'video',
  'handler',
  'listener',
  'set',
  'animate',
  'animatecolor',
  'animatemotion',
  'animatetransform',
  'discard',
  'mpath',
  'feimage',
  'image',
  'a',
]);

const ALLOWED_SVG_ELEMENTS = new Set([
  'svg',
  'g',
  'defs',
  'symbol',
  'use',
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'textpath',
  'lineargradient',
  'radialgradient',
  'stop',
  'clippath',
  'mask',
  'pattern',
  'marker',
  'filter',
  'fegaussianblur',
  'feoffset',
  'feblend',
  'fecolormatrix',
  'fecomponenttransfer',
  'fefuncr',
  'fefuncg',
  'fefuncb',
  'fefunca',
  'fecomposite',
  'feconvolvematrix',
  'fediffuselighting',
  'fedisplacementmap',
  'fedropshadow',
  'feflood',
  'femerge',
  'femergenode',
  'femorphology',
  'fespecularlighting',
  'fetile',
  'feturbulence',
  'fedistantlight',
  'fepointlight',
  'fespotlight',
  'switch',
]);

const TEXT_CONTAINER_ELEMENTS = new Set(['text', 'tspan', 'textpath']);

const ALLOWED_SVG_ATTRS = new Set([
  'id',
  'class',
  'viewbox',
  'width',
  'height',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'dx',
  'dy',
  'd',
  'points',
  'pathlength',
  'transform',
  'transform-origin',
  'preserveaspectratio',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'stroke-dashoffset',
  'opacity',
  'color',
  'display',
  'visibility',
  'overflow',
  'clip-path',
  'clip-rule',
  'mask',
  'filter',
  'marker-start',
  'marker-mid',
  'marker-end',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'font-variant',
  'letter-spacing',
  'word-spacing',
  'text-anchor',
  'text-decoration',
  'dominant-baseline',
  'alignment-baseline',
  'baseline-shift',
  'direction',
  'writing-mode',
  'startoffset',
  'offset',
  'stop-color',
  'stop-opacity',
  'gradientunits',
  'gradienttransform',
  'spreadmethod',
  'fx',
  'fy',
  'fr',
  'patternunits',
  'patterncontentunits',
  'patterntransform',
  'clippathunits',
  'maskunits',
  'maskcontentunits',
  'filterunits',
  'primitiveunits',
  'markerwidth',
  'markerheight',
  'markerunits',
  'refx',
  'refy',
  'orient',
  'stddeviation',
  'in',
  'in2',
  'result',
  'mode',
  'type',
  'values',
  'operator',
  'k1',
  'k2',
  'k3',
  'k4',
  'flood-color',
  'flood-opacity',
  'lighting-color',
  'surfacescale',
  'diffuseconstant',
  'specularconstant',
  'specularexponent',
  'basefrequency',
  'numoctaves',
  'seed',
  'stitchtiles',
  'scale',
  'xchannelselector',
  'ychannelselector',
  'radius',
  'edgeMode',
  'edgemode',
  'color-interpolation',
  'color-interpolation-filters',
  'shape-rendering',
  'text-rendering',
  'image-rendering',
  'vector-effect',
  'paint-order',
  'mix-blend-mode',
  'isolation',
  'role',
  'aria-label',
  'aria-hidden',
  'focusable',
  'version',
  'href',
  'style',
]);

const FRAGMENT_ID_REGEX = /^#[A-Za-z_][A-Za-z0-9_.:-]*$/;
const XML_NAME_REGEX = /^[A-Za-z_][A-Za-z0-9_.:-]*$/;
const MAX_XML_DEPTH = 128;

const NAMED_XML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decodeXmlEntities(raw: string, createError: (msg: string) => Error): string {
  return raw.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9._-]*);/g, (_match, ref: string) => {
    if (ref.startsWith('#x') || ref.startsWith('#X')) {
      const codePoint = Number.parseInt(ref.slice(2), 16);
      if (!Number.isFinite(codePoint) || codePoint <= 0 || codePoint > 0x10ffff) {
        throw createError('SVG rejected: contains invalid hexadecimal character reference.');
      }
      return String.fromCodePoint(codePoint);
    }
    if (ref.startsWith('#')) {
      const codePoint = Number.parseInt(ref.slice(1), 10);
      if (!Number.isFinite(codePoint) || codePoint <= 0 || codePoint > 0x10ffff) {
        throw createError('SVG rejected: contains invalid decimal character reference.');
      }
      return String.fromCodePoint(codePoint);
    }
    const named = NAMED_XML_ENTITIES[ref];
    if (named === undefined) {
      throw createError(`SVG rejected for security: contains unsupported XML entity "&${ref};".`);
    }
    return named;
  });
}

function escapeXmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeXmlAttr(value: string): string {
  return escapeXmlText(value).replace(/"/g, '&quot;');
}

function splitQName(name: string): { prefix: string | null; localName: string } {
  const idx = name.indexOf(':');
  if (idx === -1) {
    return { prefix: null, localName: name };
  }
  return {
    prefix: name.slice(0, idx),
    localName: name.slice(idx + 1),
  };
}

class StrictXmlParser {
  private pos = 0;

  constructor(
    private readonly src: string,
    private readonly createError: (msg: string) => Error,
  ) {}

  parseDocument(): XmlElement {
    // Strip optional UTF-8 BOM
    if (this.src.charCodeAt(0) === 0xfeff) {
      this.pos = 1;
    }

    this.skipProlog();
    const root = this.parseElement(0);
    this.skipTrailingMisc();

    if (this.pos !== this.src.length) {
      throw this.createError('SVG rejected: unexpected trailing content after root <svg> element.');
    }
    return root;
  }

  private skipWhitespace(): void {
    while (this.pos < this.src.length && /\s/.test(this.src[this.pos]!)) {
      this.pos += 1;
    }
  }

  private skipProlog(): void {
    while (this.pos < this.src.length) {
      this.skipWhitespace();
      if (this.src.startsWith('<!--', this.pos)) {
        this.skipComment();
      } else if (this.src.startsWith('<?', this.pos)) {
        this.skipProcessingInstruction(true);
      } else if (this.src.startsWith('<!', this.pos)) {
        throw this.createError(
          'SVG rejected for security: <!DOCTYPE>, <!ENTITY>, and <!declarations> are disallowed.',
        );
      } else {
        break;
      }
    }
  }

  private skipTrailingMisc(): void {
    while (this.pos < this.src.length) {
      this.skipWhitespace();
      if (this.src.startsWith('<!--', this.pos)) {
        this.skipComment();
      } else if (this.src.startsWith('<?', this.pos)) {
        this.skipProcessingInstruction(false);
      } else {
        break;
      }
    }
  }

  private skipComment(): void {
    const end = this.src.indexOf('-->', this.pos + 4);
    if (end === -1) {
      throw this.createError('SVG rejected: malformed XML comment.');
    }
    this.pos = end + 3;
  }

  private skipProcessingInstruction(allowXmlDecl: boolean): void {
    const end = this.src.indexOf('?>', this.pos + 2);
    if (end === -1) {
      throw this.createError('SVG rejected: malformed XML processing instruction.');
    }
    const content = this.src.slice(this.pos + 2, end).trim();
    const target = content.split(/\s/, 1)[0]?.toLowerCase() ?? '';
    if (target === 'xml-stylesheet') {
      // Stripped cleanly (matches ADR-0003 metadata/stylesheet stripping)
      this.pos = end + 2;
      return;
    }
    if (allowXmlDecl && target === 'xml') {
      this.pos = end + 2;
      return;
    }
    throw this.createError(
      `SVG rejected for security: disallowed XML processing instruction "<?${target}?>".`,
    );
  }

  private readName(): string {
    const start = this.pos;
    while (this.pos < this.src.length && /[A-Za-z0-9_.:-]/.test(this.src[this.pos]!)) {
      this.pos += 1;
    }
    const name = this.src.slice(start, this.pos);
    if (!name || !XML_NAME_REGEX.test(name)) {
      throw this.createError('SVG rejected: malformed XML element or attribute name.');
    }
    return name;
  }

  private parseElement(depth: number): XmlElement {
    if (depth > MAX_XML_DEPTH) {
      throw this.createError('SVG rejected: XML nesting depth exceeds safe limit.');
    }
    if (this.src[this.pos] !== '<') {
      throw this.createError('SVG rejected: expected XML element.');
    }
    this.pos += 1;

    const rawName = this.readName();
    const { prefix, localName } = splitQName(rawName);
    const attrs: XmlElement['attrs'] = [];
    const seenAttrNames = new Set<string>();

    while (this.pos < this.src.length) {
      this.skipWhitespace();
      if (this.src.startsWith('/>', this.pos)) {
        this.pos += 2;
        return { rawName, prefix, localName, attrs, children: [] };
      }
      if (this.src[this.pos] === '>') {
        this.pos += 1;
        break;
      }

      const attrRawName = this.readName();
      const attrKey = attrRawName.toLowerCase();
      if (seenAttrNames.has(attrKey)) {
        throw this.createError(`SVG rejected: duplicate attribute "${attrRawName}".`);
      }
      seenAttrNames.add(attrKey);

      this.skipWhitespace();
      if (this.src[this.pos] !== '=') {
        throw this.createError(`SVG rejected: expected "=" after attribute "${attrRawName}".`);
      }
      this.pos += 1;
      this.skipWhitespace();

      const quote = this.src[this.pos];
      if (quote !== '"' && quote !== "'") {
        throw this.createError(`SVG rejected: attribute "${attrRawName}" must be quoted.`);
      }
      this.pos += 1;
      const valStart = this.pos;
      const valEnd = this.src.indexOf(quote, valStart);
      if (valEnd === -1) {
        throw this.createError(`SVG rejected: unterminated attribute value for "${attrRawName}".`);
      }
      const rawVal = this.src.slice(valStart, valEnd);
      if (rawVal.includes('<')) {
        throw this.createError(`SVG rejected: unescaped "<" inside attribute "${attrRawName}".`);
      }
      this.pos = valEnd + 1;

      const decodedValue = decodeXmlEntities(rawVal, this.createError);
      const attrParts = splitQName(attrRawName);
      attrs.push({
        rawName: attrRawName,
        prefix: attrParts.prefix,
        localName: attrParts.localName,
        value: decodedValue,
      });
    }

    const children: Array<XmlElement | string> = [];
    while (this.pos < this.src.length) {
      if (this.src.startsWith('</', this.pos)) {
        this.pos += 2;
        const closeName = this.readName();
        this.skipWhitespace();
        if (this.src[this.pos] !== '>') {
          throw this.createError(`SVG rejected: malformed closing tag "</${closeName}".`);
        }
        this.pos += 1;
        if (closeName !== rawName) {
          throw this.createError(
            `SVG rejected: mismatched closing tag "</${closeName}>" for "<${rawName}>".`,
          );
        }
        return { rawName, prefix, localName, attrs, children };
      }

      if (this.src.startsWith('<!--', this.pos)) {
        this.skipComment();
      } else if (this.src.startsWith('<![CDATA[', this.pos)) {
        throw this.createError('SVG rejected for security: <![CDATA[ sections are disallowed.');
      } else if (this.src.startsWith('<!', this.pos)) {
        throw this.createError('SVG rejected for security: XML declarations inside SVG are disallowed.');
      } else if (this.src.startsWith('<?', this.pos)) {
        this.skipProcessingInstruction(false);
      } else if (this.src[this.pos] === '<') {
        children.push(this.parseElement(depth + 1));
      } else {
        const nextTag = this.src.indexOf('<', this.pos);
        if (nextTag === -1) {
          throw this.createError(`SVG rejected: unclosed element "<${rawName}>".`);
        }
        const rawText = this.src.slice(this.pos, nextTag);
        this.pos = nextTag;
        if (rawText.includes(']]>')) {
          throw this.createError('SVG rejected: unexpected "]]>" sequence in text content.');
        }
        children.push(decodeXmlEntities(rawText, this.createError));
      }
    }

    throw this.createError(`SVG rejected: unclosed element "<${rawName}>".`);
  }
}

function normalizeCssForInspection(value: string): string {
  // Decode CSS hex escapes (\6a or \00006a ) and strip CSS comments and control/whitespace
  const withoutComments = value.replace(/\/\*[\s\S]*?\*\//g, '');
  const decodedEscapes = withoutComments.replace(
    /\\([0-9a-fA-F]{1,6})\s?/g,
    (_m, hex: string) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    },
  );
  return decodedEscapes.replace(/\\(.)/g, '$1');
}

function stripAsciiControlAndSpace(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) > 0x20) {
      out += value[i];
    }
  }
  return out;
}

function assertSafeStyleOrUrlValue(
  attrName: string,
  value: string,
  createError: (msg: string) => Error,
): void {
  const normalized = normalizeCssForInspection(value);
  const compact = stripAsciiControlAndSpace(normalized).toLowerCase();

  if (
    compact.includes('javascript:') ||
    compact.includes('vbscript:') ||
    compact.includes('data:') ||
    compact.includes('@import') ||
    compact.includes('expression(') ||
    compact.includes('-moz-binding') ||
    compact.includes('behavior:')
  ) {
    throw createError(
      `SVG rejected for security: disallowed active or external construct in "${attrName}" attribute.`,
    );
  }

  // Validate every url(...) reference: only internal #fragment IDs are allowed
  const urlRegex = /url\s*\(([^)]*)\)/gi;
  for (const match of normalized.matchAll(urlRegex)) {
    const inner = (match[1] ?? '').trim().replace(/^["']|["']$/g, '').trim();
    if (!FRAGMENT_ID_REGEX.test(inner)) {
      throw createError(
        `SVG rejected for security: non-fragment url() reference in "${attrName}" attribute. Only internal "#id" references are permitted.`,
      );
    }
  }
}

function assertSafeHrefValue(value: string, createError: (msg: string) => Error): void {
  const trimmed = value.trim();
  const compact = stripAsciiControlAndSpace(trimmed).toLowerCase();

  if (compact.startsWith('javascript:') || compact.startsWith('vbscript:') || compact.startsWith('data:')) {
    throw createError(
      'SVG rejected for security: disallowed URL scheme in href/xlink:href. Only internal "#id" fragment references are permitted.',
    );
  }

  if (!FRAGMENT_ID_REGEX.test(trimmed)) {
    throw createError(
      'SVG rejected for security: non-fragment href/xlink:href is disallowed (external, relative, and data: URLs are blocked). Inline referenced elements or rasterize the graphic before uploading.',
    );
  }
}

function sanitizeNode(
  node: XmlElement,
  inheritedNs: Map<string, string>,
  createError: (msg: string) => Error,
): XmlElement | null {
  // Build namespace map for this element scope
  const nsMap = new Map(inheritedNs);
  for (const attr of node.attrs) {
    if (attr.rawName === 'xmlns') {
      nsMap.set('', attr.value.trim());
    } else if (attr.prefix === 'xmlns') {
      nsMap.set(attr.localName, attr.value.trim());
    }
  }

  const elementNs = node.prefix ? nsMap.get(node.prefix) : (nsMap.get('') ?? SVG_NS);
  const localLower = node.localName.toLowerCase();

  // Always reject forbidden active/scripting/embedding/SMIL elements regardless of namespace or prefix
  if (FORBIDDEN_ELEMENTS.has(localLower)) {
    throw createError(
      `SVG rejected for security: contains disallowed active/unsafe element "<${node.rawName}>". Remove active markup or rasterize the graphic to PNG/WebP before uploading.`,
    );
  }

  // Strip known metadata elements (<metadata>, <title>, <desc>) and editor-namespace elements
  if (
    STRIPPABLE_METADATA_ELEMENTS.has(localLower) ||
    (node.prefix !== null && STRIPPABLE_EDITOR_PREFIXES.has(node.prefix.toLowerCase())) ||
    (elementNs !== undefined && STRIPPABLE_EDITOR_NS_URIS.has(elementNs))
  ) {
    return null;
  }

  // Only allow elements in the SVG namespace and the strict SVG element allowlist
  if (elementNs !== SVG_NS) {
    throw createError(
      `SVG rejected for security: disallowed XML namespace on element "<${node.rawName}>".`,
    );
  }

  if (!ALLOWED_SVG_ELEMENTS.has(localLower)) {
    throw createError(
      `SVG rejected for security: element "<${node.rawName}>" is not in the safe SVG allowlist. Rasterize complex graphics to PNG/WebP before uploading.`,
    );
  }

  const cleanAttrs: XmlElement['attrs'] = [];
  let usesXlinkHref = false;

  for (const attr of node.attrs) {
    const attrLocalLower = attr.localName.toLowerCase();
    const attrPrefixLower = attr.prefix?.toLowerCase() ?? null;

    // Handle xmlns declarations
    if (attr.rawName === 'xmlns') {
      if (attr.value.trim() !== SVG_NS) {
        throw createError('SVG rejected for security: unexpected default XML namespace.');
      }
      cleanAttrs.push({
        rawName: 'xmlns',
        prefix: null,
        localName: 'xmlns',
        value: SVG_NS,
      });
      continue;
    }

    if (attrPrefixLower === 'xmlns') {
      const uri = attr.value.trim();
      // Drop editor/metadata namespace declarations
      if (STRIPPABLE_EDITOR_PREFIXES.has(attrLocalLower) || STRIPPABLE_EDITOR_NS_URIS.has(uri)) {
        continue;
      }
      // Allow xlink namespace declaration (kept if needed) and SVG prefix declarations
      if (uri === XLINK_NS || uri === SVG_NS) {
        if (uri === XLINK_NS && attr.localName === 'xlink') {
          cleanAttrs.push({
            rawName: 'xmlns:xlink',
            prefix: 'xmlns',
            localName: 'xlink',
            value: XLINK_NS,
          });
        }
        continue;
      }
      // Drop unused unknown namespace declarations unless an element tries to use them (checked above)
      continue;
    }

    // Reject all event handlers regardless of namespace prefix
    if (attrLocalLower.startsWith('on')) {
      throw createError(
        `SVG rejected for security: contains inline event handler attribute "${attr.rawName}".`,
      );
    }

    // Strip data-* attributes (may leak prompts, IDs, or hidden metadata)
    if (attrPrefixLower === null && attrLocalLower.startsWith('data-')) {
      continue;
    }

    // Strip editor-namespace attributes (e.g. inkscape:label, sodipodi:docname)
    if (attrPrefixLower !== null) {
      const attrNs = nsMap.get(attr.prefix!);
      if (
        STRIPPABLE_EDITOR_PREFIXES.has(attrPrefixLower) ||
        (attrNs !== undefined && STRIPPABLE_EDITOR_NS_URIS.has(attrNs))
      ) {
        continue;
      }

      // Allow xml:space and xml:lang
      if (attrPrefixLower === 'xml' || attrNs === XML_NS) {
        if (attrLocalLower === 'space' || attrLocalLower === 'lang') {
          cleanAttrs.push({
            rawName: `xml:${attrLocalLower}`,
            prefix: 'xml',
            localName: attrLocalLower,
            value: attr.value,
          });
        }
        continue;
      }

      // Allow xlink:href strictly with internal #fragment references
      if (attrNs === XLINK_NS && attrLocalLower === 'href') {
        assertSafeHrefValue(attr.value, createError);
        usesXlinkHref = true;
        cleanAttrs.push({
          rawName: 'xlink:href',
          prefix: 'xlink',
          localName: 'href',
          value: attr.value.trim(),
        });
        continue;
      }

      throw createError(
        `SVG rejected for security: disallowed namespaced attribute "${attr.rawName}".`,
      );
    }

    // Unprefixed attributes: enforce strict allowlist
    if (!ALLOWED_SVG_ATTRS.has(attrLocalLower)) {
      throw createError(
        `SVG rejected for security: attribute "${attr.rawName}" is not in the safe SVG allowlist.`,
      );
    }

    if (attrLocalLower === 'href') {
      assertSafeHrefValue(attr.value, createError);
      cleanAttrs.push({
        rawName: 'href',
        prefix: null,
        localName: 'href',
        value: attr.value.trim(),
      });
      continue;
    }

    assertSafeStyleOrUrlValue(attr.rawName, attr.value, createError);

    cleanAttrs.push({
      rawName: attr.localName,
      prefix: null,
      localName: attr.localName,
      value: attr.value,
    });
  }

  // Ensure canonical unprefixed SVG element names on output
  const cleanChildren: Array<XmlElement | string> = [];
  for (const child of node.children) {
    if (typeof child === 'string') {
      if (TEXT_CONTAINER_ELEMENTS.has(localLower)) {
        cleanChildren.push(child);
      }
      continue;
    }
    const sanitizedChild = sanitizeNode(child, nsMap, createError);
    if (sanitizedChild !== null) {
      cleanChildren.push(sanitizedChild);
    }
  }

  // Preserve xmlns:xlink if any xlink:href survived inside this node
  if (usesXlinkHref && !cleanAttrs.some((a) => a.rawName === 'xmlns:xlink') && !inheritedNs.has('xlink')) {
    cleanAttrs.push({
      rawName: 'xmlns:xlink',
      prefix: 'xmlns',
      localName: 'xlink',
      value: XLINK_NS,
    });
  }

  return {
    rawName: node.localName,
    prefix: null,
    localName: node.localName,
    attrs: cleanAttrs,
    children: cleanChildren,
  };
}

function serializeElement(node: XmlElement): string {
  const attrStr = node.attrs
    .map((a) => ` ${a.rawName}="${escapeXmlAttr(a.value)}"`)
    .join('');

  if (node.children.length === 0) {
    return `<${node.localName}${attrStr}/>`;
  }

  const inner = node.children
    .map((child) => (typeof child === 'string' ? escapeXmlText(child) : serializeElement(child)))
    .join('');

  return `<${node.localName}${attrStr}>${inner}</${node.localName}>`;
}

export function sanitizeSvgBuffer(
  rawBuffer: Buffer,
  createError: (message: string) => Error,
): Buffer {
  if (rawBuffer.includes(0x00)) {
    throw createError('SVG rejected for security: contains null bytes.');
  }

  const source = rawBuffer.toString('utf8');
  const parser = new StrictXmlParser(source, createError);
  const parsedRoot = parser.parseDocument();

  const rootNs =
    parsedRoot.attrs.find((a) => a.rawName === 'xmlns')?.value.trim() ??
    (parsedRoot.prefix
      ? parsedRoot.attrs.find((a) => a.rawName === `xmlns:${parsedRoot.prefix}`)?.value.trim()
      : SVG_NS);

  if (parsedRoot.localName.toLowerCase() !== 'svg' || rootNs !== SVG_NS) {
    throw createError(
      'SVG rejected: root element must be <svg> in the "http://www.w3.org/2000/svg" namespace.',
    );
  }

  const sanitizedRoot = sanitizeNode(parsedRoot, new Map(), createError);
  if (!sanitizedRoot) {
    throw createError('SVG rejected: empty document after sanitization.');
  }

  // Ensure root <svg> always carries the canonical SVG xmlns
  if (!sanitizedRoot.attrs.some((a) => a.rawName === 'xmlns')) {
    sanitizedRoot.attrs.unshift({
      rawName: 'xmlns',
      prefix: null,
      localName: 'xmlns',
      value: SVG_NS,
    });
  }

  // Ensure root carries xmlns:xlink if any descendant kept xlink:href
  const serialized = serializeElement(sanitizedRoot);
  if (serialized.includes('xlink:href=') && !sanitizedRoot.attrs.some((a) => a.rawName === 'xmlns:xlink')) {
    sanitizedRoot.attrs.push({
      rawName: 'xmlns:xlink',
      prefix: 'xmlns',
      localName: 'xlink',
      value: XLINK_NS,
    });
    return Buffer.from(serializeElement(sanitizedRoot), 'utf8');
  }

  return Buffer.from(serialized, 'utf8');
}
