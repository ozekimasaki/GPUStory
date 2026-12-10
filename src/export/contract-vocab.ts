/**
 * Contract（expo/exact @ 32f7aa2）の語彙。生成器はここで認めた名前だけを出す。
 *
 * 根拠:
 *   contract/lower/src/style_names.rs  … STYLE_NAMES
 *   contract/lower/src/tags.rs          … 組み込みタグと attr()
 *   docs/contract-grammar.md            … Lexical rules / Declarations / Views / Authored tests
 *   contract/corpus/*.contract, docs/patterns/one-screen/app.contract, app.test.contract
 *
 * 構文検証は contract/syntax の parse_source_all、語彙はこの表との突き合わせで行う。
 * lowering（contract build）までの検証はしていない。
 */

/** 組み込みタグ。表にない HTML 名は受理されない。 */
export const CONTRACT_TAGS: ReadonlySet<string> = new Set([
  "view", "box", "column", "flex", "spacer", "row", "dialog", "absolute", "hr", "main", "header",
 "nav", "section", "footer", "p", "strong", "em", "blockquote", "ul", "ol", "li", "article",
 "aside", "list", "scroll", "time", "text", "button", "center", "link", "textarea", "input",
 "canvas", "iframe", "video", "audio", "image", "svg", "hidden", "symbol", "marker", "mask",
 "pattern", "foreignObject", "filter", "feBlend", "feColorMatrix", "feComponentTransfer",
 "feComposite", "feConvolveMatrix", "feDiffuseLighting", "feDisplacementMap", "feDropShadow",
 "feFlood", "feFuncR", "feFuncG", "feFuncB", "feFuncA", "feGaussianBlur", "feMerge",
 "feMergeNode", "feMorphology", "feOffset", "feSpecularLighting", "feTile", "feTurbulence",
 "feDistantLight", "fePointLight", "feSpotLight", "tspan", "defs", "linearGradient",
 "radialGradient", "stop", "use", "clipPath", "g", "path", "polyline", "polygon", "circle",
 "ellipse", "line", "rect", "select", "combobox", "progress", "progressbar", "option", "none",
 "head", "table", "caption", "thead", "tbody", "tfoot", "tr", "th", "td", "dl", "dt", "dd",
]);

/** style 行として受理される名前。 */
export const CONTRACT_STYLE_ROWS: ReadonlySet<string> = new Set([
  "-exact-control-size", "-exact-corner-style", "filter", "mix-blend-mode", "isolation",
 "flood-color", "flood-opacity", "lighting-color", "color-interpolation-filters", "mask",
 "mask-type", "marker-start", "marker-mid", "marker-end", "marker", "text-anchor",
 "dominant-baseline", "pointer-events", "clip-rule", "stop-color", "stop-opacity", "paint-order",
 "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-miterlimit",
 "stroke-dasharray", "stroke-dashoffset", "fill-opacity", "stroke-opacity", "fill-rule", "x", "y",
 "rx", "ry", "transform", "transform-origin", "transform-box", "vector-effect", "visibility",
 "cx", "cy", "r", "list-style-type", "list-style", "white-space", "text-wrap-style", "text-wrap",
 "::placeholder color", "::backdrop background-color", "::view-transition-new animation",
 "::view-transition-old animation", "overflow-wrap", "field-sizing", "scroll-snap-type",
 "scrollbar-width", "app-region", "touch-action", "clip-path", "wrap-flow", "shape-outside",
 "shape-margin", "scroll-snap-align", "scroll-snap-stop", "line-clamp", "text-overflow",
 "font-variant-numeric", "font-variant-ligatures", "font-feature-settings", "column-width",
 "column-fill", "column-rule-style", "column-rule-color", "widows", "orphans", "break-before",
 "break-after", "break-inside", "box-decoration-break", "resize", "user-select",
 "position-try-fallbacks", "position-area", "text-decoration-line", "text-decoration-style",
 "text-decoration-color", "text-decoration-thickness", "text-underline-offset", "text-transform",
 "font-size", "font-weight", "font-style", "font-stretch", "font-variation-settings",
 "font-optical-sizing", "zoom", "font-family", "color", "background-color", "background-image",
 "background-attachment", "mask-image", "text-shadow", "corner-shape", "background-clip",
 "-webkit-text-stroke", "-webkit-text-stroke-width", "-webkit-text-stroke-color",
 "-webkit-font-smoothing", "caret-color", "accent-color", "appearance", "outline-style",
 "outline", "-exact-tint-color", "opacity", "box-shadow", "backdrop-filter", "letter-spacing",
 "text-indent", "border-spacing", "hyphens", "line-height", "text-align", "gap", "row-gap",
 "column-gap", "padding", "padding-top", "padding-right", "padding-bottom", "padding-left",
 "margin", "margin-top", "margin-right", "margin-bottom", "margin-left", "padding-inline",
 "padding-inline-start", "padding-inline-end", "margin-inline", "margin-inline-start",
 "margin-inline-end", "border-radius", "border-top-left-radius", "border-top-right-radius",
 "border-bottom-left-radius", "border-bottom-right-radius", "border-width", "border-top-width",
 "border-right-width", "border-bottom-width", "border-left-width", "border-style",
 "border-top-style", "border-right-style", "border-bottom-style", "border-left-style",
 "border-color", "border-top-color", "border-right-color", "border-bottom-color",
 "border-left-color", "width", "height", "min-width", "min-height", "max-width", "max-height",
 "cursor", "flex", "flex-grow", "flex-shrink", "flex-basis", "flex-wrap", "flex-direction",
 "direction", "aspect-ratio", "-exact-drag-timeline", "animation-timeline", "animation-range",
 "-exact-animation-trigger", "timeline-scope", "scroll-timeline-name", "scroll-timeline-axis",
 "view-timeline-name", "view-timeline-axis", "view-timeline-inset", "display", "grid-auto-flow",
 "grid-template-columns", "grid-template-rows", "grid-column", "grid-row", "align-items",
 "align-content", "align-self", "box-sizing", "image-rendering", "object-position", "object-fit",
 "justify-content", "justify-items", "position", "inset", "top", "left", "right", "bottom",
 "inset-inline", "inset-inline-start", "inset-inline-end", "overflow", "overflow-x", "overflow-y",
 "overscroll-behavior", "overscroll-behavior-x", "overscroll-behavior-y", "scroll-behavior",
 "scroll-padding", "scroll-padding-top", "scroll-padding-right", "scroll-padding-bottom",
 "scroll-padding-left", "scroll-margin", "scroll-margin-top", "scroll-margin-right",
 "scroll-margin-bottom", "scroll-margin-left", "-exact-min-zoom", "-exact-max-zoom",
 "-exact-hit-slop", "-exact-hit-slop-top", "-exact-hit-slop-right", "-exact-hit-slop-bottom",
 "-exact-hit-slop-left", "-exact-safe-area-ignore", "-exact-safe-area-bar",
 "-exact-additional-safe-area", "-exact-safe-area-padding", "-exact-safe-area-reach",
 "-exact-safe-area-extend", "-exact-safe-area-extend-bounds", "-exact-scroll-content-inset",
 "-exact-scroll-inset-adjustment", "-exact-list-insets-reference",
 "-exact-list-section-insets-reference", "-exact-list-supplementary-insets-reference",
 "-exact-list-cell-margins", "-exact-list-background-insets",
 "-exact-list-insets-content-to-safe-area", "-exact-list-cell-margins-follow-readable-width",
 "-exact-keyboard-dismiss-padding", "-exact-safe-area-track", "-exact-safe-area-aspect-fit",
 "-exact-scroll-vertical-indicator-insets", "-exact-scroll-horizontal-indicator-insets",
 "-exact-scroll-indicator-adjustment", "-exact-scroll-edge-effect-style",
 "-exact-scroll-edge-effect-hidden", "-exact-layout-margins", "-exact-directional-layout-margins",
 "-exact-preserves-superview-layout-margins", "-exact-insets-layout-margins-from-safe-area",
 "-exact-respects-system-minimum-layout-margins", "z-index", "order", "transition",
 "-exact-exit-animation", "-exact-layout-transition", "interpolate-size", "translate", "scale",
 "rotate", "perspective", "perspective-origin", "backface-visibility", "-exact-symbol-rendering",
 "-exact-tint-adjustment", "-exact-mode", "-exact-symbol-palette", "-exact-symbol-value",
 "-exact-symbol-effect", "-exact-press-haptic", "-exact-content-transition",
 "-exact-hover-effect", "-exact-lift-shape", "-exact-lift-background", "-exact-glass-tint",
 "-exact-smart-invert", "-exact-fit", "dynamic-range-limit", "color-scheme",
 "-exact-translate-velocity", "-exact-press-scale", "-exact-press-opacity",
 "-exact-press-opacity-to", "animation", "animation-name", "animation-duration",
 "animation-timing-function", "animation-delay", "animation-iteration-count",
 "animation-direction", "animation-fill-mode", "animation-play-state", "text-decoration",
 "border", "border-top", "border-right", "border-bottom", "border-left", "columns",
 "column-count", "column-rule", "column-rule-width", "font", "text-box-trim", "text-box-edge",
 "vertical-align", "text-box", "scroll-timeline", "view-timeline", "tint-color", "exit-animation",
 "layout-transition", "press-scale", "drag-timeline", "symbol-rendering", "symbol-palette",
 "symbol-value", "symbol-effect", "press-haptic", "content-transition", "scroll-edge-effect",
 "hover-effect", "smart-invert", "spring(", "-apple-continuous", "-apple-system-fill",
 "platform-color(", "underline-line-through", "clock(",
]);

/** 要素の属性として受理される名前（DOM から移すものだけ）。 */
export const CONTRACT_ATTRS: ReadonlySet<string> = new Set([
  "alt", "aria-actions", "aria-activedescendant", "aria-atomic", "aria-busy", "aria-checked",
 "aria-controls", "aria-current", "aria-describedby", "aria-description", "aria-disabled",
 "aria-expanded", "aria-haspopup", "aria-hidden", "aria-invalid", "aria-keyshortcuts",
 "aria-label", "aria-labelledby", "aria-level", "aria-live", "aria-modal", "aria-multiselectable",
 "aria-orientation", "aria-posinset", "aria-pressed", "aria-readonly", "aria-required",
 "aria-roledescription", "aria-rowcount", "aria-rowindex", "aria-selected", "aria-setsize",
 "aria-sort", "aria-valuemax", "aria-valuemin", "aria-valuenow", "aria-valuetext", "autofocus",
 "checked", "colspan", "disabled", "download", "href", "id", "lang", "max", "min", "multiple",
 "name", "placeholder", "poster", "readonly", "rel", "role", "rows", "rowspan", "src", "step",
 "target", "testId", "title", "type", "value",
]);

/** Contract は class と data-* を受理しないため、data-testid は testId に写す。 */
export const CONTRACT_ATTR_ALIAS: Record<string, string> = { 'data-testid': 'testId' };

/** HTML タグ → Contract タグ。表にないものは box に落とす。 */
export const HTML_TO_CONTRACT_TAG: Record<string, string> = {
  div: 'box',
  span: 'box',
  p: 'p',
  strong: 'strong',
  b: 'strong',
  em: 'em',
  i: 'em',
  blockquote: 'blockquote',
  ul: 'ul',
  ol: 'ol',
  li: 'li',
  a: 'link',
  img: 'image',
  picture: 'box',
  button: 'button',
  input: 'input',
  textarea: 'textarea',
  select: 'select',
  option: 'option',
  label: 'box',
  form: 'box',
  fieldset: 'box',
  legend: 'box',
  figure: 'box',
  figcaption: 'box',
  code: 'box',
  pre: 'box',
  small: 'box',
  h1: 'box',
  h2: 'box',
  h3: 'box',
  h4: 'box',
  h5: 'box',
  h6: 'box',
  table: 'table',
  caption: 'caption',
  thead: 'thead',
  tbody: 'tbody',
  tfoot: 'tfoot',
  tr: 'tr',
  th: 'th',
  td: 'td',
  dl: 'dl',
  dt: 'dt',
  dd: 'dd',
  main: 'main',
  header: 'header',
  nav: 'nav',
  section: 'section',
  footer: 'footer',
  article: 'article',
  aside: 'aside',
  dialog: 'dialog',
  hr: 'hr',
  time: 'time',
  video: 'video',
  audio: 'audio',
  iframe: 'iframe',
  canvas: 'box',
  progress: 'progress',
  details: 'box',
  summary: 'box',
};

/** 出力しないタグ（Contract に対応物がなく、レイアウト上の意味も持たない）。 */
export const CONTRACT_SKIP_TAGS: ReadonlySet<string> = new Set([
  'br', 'wbr', 'source', 'track', 'area', 'col', 'colgroup', 'embed', 'param', 'meta', 'link', 'base',
]);

/** 数値のまま書く属性。 */
export const CONTRACT_NUMERIC_ATTRS: ReadonlySet<string> = new Set([
  'aria-level', 'rows', 'cols', 'colspan', 'rowspan', 'min', 'max', 'step',
]);

/** 真偽値として書く属性。 */
export const CONTRACT_BOOL_ATTRS: ReadonlySet<string> = new Set([
  'disabled', 'checked', 'selected', 'required', 'readonly', 'multiple', 'hidden', 'open',
]);

/** Contract の名前規則（英字/下線で始まり、ハイフンは直後に英字が続くときだけ）。 */
export function isContractName(name: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*(-[A-Za-z][A-Za-z0-9_]*)*$/.test(name);
}
